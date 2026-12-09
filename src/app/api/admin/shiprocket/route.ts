import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { requireStaff } from "@/lib/staff-auth";
import { canAccess } from "@/lib/staff-permissions";
import {
  assignAwb,
  authenticateShiprocket,
  cancelShiprocketOrders,
  checkServiceability,
  clearShiprocketTokenCache,
  createShiprocketOrder,
  estimatePackageMetrics,
  generateLabel,
  generateManifest,
  generatePickup,
  listPickupLocations,
  mapShiprocketStatus,
  resolveShiprocketConfig,
  ShiprocketError,
  trackByAwb,
} from "@/lib/shiprocket";
import { ADMIN_ROLE } from "@/lib/staff-permissions";

function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!user || !domain) return email ? "***" : "";
  return `${user.slice(0, 2)}***@${domain}`;
}

export async function GET(req: Request) {
  const ctx = await requireStaff(req);
  if (ctx instanceof Response) return ctx;

  const allowRead =
    canAccess({ role: ctx.staff.role, roles: ctx.roles, col: "orders", op: "read" }) ||
    canAccess({ role: ctx.staff.role, roles: ctx.roles, col: "configs", docId: "settings", op: "read" });
  if (!allowRead) {
    return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
  }

  const cfg = await resolveShiprocketConfig();
  const url = new URL(req.url);
  const check = url.searchParams.get("check") === "1";

  if (!cfg.isConfigured || !check) {
    return NextResponse.json({
      ok: true,
      configured: cfg.isConfigured,
      source: cfg.source,
      emailMasked: cfg.isConfigured ? maskEmail(cfg.email) : "",
      defaultPickupLocation: cfg.pickupLocation,
      channelId: cfg.channelId,
      webhookSecretConfigured: Boolean(cfg.webhookToken),
    });
  }

  try {
    const pickupLocations = await listPickupLocations();
    return NextResponse.json({
      ok: true,
      configured: true,
      connected: true,
      source: cfg.source,
      emailMasked: maskEmail(cfg.email),
      defaultPickupLocation: cfg.pickupLocation,
      channelId: cfg.channelId,
      webhookSecretConfigured: Boolean(cfg.webhookToken),
      pickupLocations,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not connect to Shiprocket.";
    return NextResponse.json({
      ok: true,
      configured: true,
      connected: false,
      source: cfg.source,
      error: message,
      emailMasked: maskEmail(cfg.email),
      defaultPickupLocation: cfg.pickupLocation,
      channelId: cfg.channelId,
      webhookSecretConfigured: Boolean(cfg.webhookToken),
      pickupLocations: [],
    });
  }
}

export async function POST(req: Request) {
  const ctx = await requireStaff(req);
  if (ctx instanceof Response) return ctx;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const action = body.action;
  const needsOrderManage = [
    "serviceability",
    "create_shipment",
    "assign_awb",
    "request_pickup",
    "generate_label",
    "generate_manifest",
    "sync_tracking",
    "cancel_shipment",
  ].includes(action);

  if (needsOrderManage) {
    const ok = canAccess({ role: ctx.staff.role, roles: ctx.roles, col: "orders", op: "write" });
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Your role cannot manage order shipments." }, { status: 403 });
    }
  } else if (["save_credentials", "clear_credentials"].includes(action)) {
    if (ctx.staff.role !== ADMIN_ROLE) {
      return NextResponse.json({ ok: false, error: "Only Admins can update Shiprocket API credentials." }, { status: 403 });
    }
  } else {
    const ok = canAccess({ role: ctx.staff.role, roles: ctx.roles, col: "configs", docId: "settings", op: "read" });
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
    }
  }

  if (action === "save_credentials") {
    const email = String(body.email || "").trim();
    const passwordInput = String(body.password || "").trim();
    const webhookToken = body.webhookToken !== undefined ? String(body.webhookToken || "").trim() : undefined;
    const channelId = body.channelId !== undefined ? String(body.channelId || "").trim() : undefined;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "Enter a valid Shiprocket API User email address." }, { status: 400 });
    }

    const db = adminDb();
    const existingSnap = await db.collection("configs").doc("shiprocketSecrets").get();
    const existing = (existingSnap.exists ? existingSnap.data() : {}) as Record<string, unknown>;
    const password = passwordInput || String(existing.password || "").trim();

    if (!password) {
      return NextResponse.json({ ok: false, error: "Enter the Shiprocket API User password." }, { status: 400 });
    }

    try {
      await authenticateShiprocket(email, password);
      const now = new Date().toISOString();
      await db.collection("configs").doc("shiprocketSecrets").set(
        {
          email,
          password,
          ...(webhookToken !== undefined ? { webhookToken } : {}),
          ...(channelId !== undefined ? { channelId } : {}),
          updatedAt: now,
          updatedBy: ctx.staff.email || ctx.uid,
        },
        { merge: true },
      );
      clearShiprocketTokenCache();
      const pickupLocations = await listPickupLocations().catch(() => []);
      return NextResponse.json({
        ok: true,
        configured: true,
        connected: true,
        source: "admin_panel",
        emailMasked: maskEmail(email),
        webhookSecretConfigured: Boolean(webhookToken !== undefined ? webhookToken : existing.webhookToken),
        channelId: channelId !== undefined ? channelId : String(existing.channelId || ""),
        pickupLocations,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not authenticate with Shiprocket.";
      return NextResponse.json({ ok: false, error: msg }, { status: 401 });
    }
  }

  if (action === "clear_credentials") {
    await adminDb().collection("configs").doc("shiprocketSecrets").delete();
    clearShiprocketTokenCache();
    const cfg = await resolveShiprocketConfig(true);
    return NextResponse.json({
      ok: true,
      configured: cfg.isConfigured,
      source: cfg.source,
      emailMasked: cfg.isConfigured ? maskEmail(cfg.email) : "",
    });
  }

  const cfg = await resolveShiprocketConfig();
  if (!cfg.isConfigured) {
    return NextResponse.json(
      {
        ok: false,
        code: "shiprocket_not_configured",
        error: "Shiprocket credentials are missing. Save your API User email & password in Settings → Shiprocket (or set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in .env.local).",
      },
      { status: 503 },
    );
  }

  try {
    if (action === "test") {
      const pickupLocations = await listPickupLocations();
      return NextResponse.json({
        ok: true,
        connected: true,
        pickupLocations,
      });
    }

    const db = adminDb();
    const settingsSnap = await db.collection("configs").doc("settings").get();
    const settingsData = (settingsSnap.data() || {}) as Record<string, unknown>;
    const srSettings = (settingsData.shiprocket || {}) as Record<string, unknown>;
    const companySettings = (settingsData.company || {}) as Record<string, unknown>;

    const orderId = typeof body.orderId === "string" ? body.orderId : "";
    const orderSnap = orderId ? await db.collection("orders").doc(orderId).get() : null;
    const orderData = (orderSnap?.exists ? orderSnap.data() : body.order) as Record<string, unknown> | undefined;

    if (action === "serviceability") {
      const addr = (orderData?.shippingAddress || {}) as Record<string, unknown>;
      const deliveryPincode = String(body.deliveryPincode || addr.pincode || "").replace(/\D/g, "").slice(0, 6);
      const pickupPincode = String(
        body.pickupPincode || srSettings.pickupPincode || companySettings.pincode || "628502",
      )
        .replace(/\D/g, "")
        .slice(0, 6);

      if (!/^[1-9]\d{5}$/.test(deliveryPincode)) {
        return NextResponse.json({ ok: false, error: "Order has an invalid delivery PIN code." }, { status: 400 });
      }

      const items = Array.isArray(orderData?.items) ? (orderData.items as Array<Record<string, unknown>>) : [];
      const pkg = estimatePackageMetrics(items, {
        weightKg: Number(body.weightKg || srSettings.defaultWeightKg || 1),
        lengthCm: Number(body.lengthCm || srSettings.lengthCm || 18),
        breadthCm: Number(body.breadthCm || srSettings.breadthCm || 14),
        heightCm: Number(body.heightCm || srSettings.heightCm || 12),
      });

      const isCod =
        body.cod !== undefined
          ? Boolean(body.cod)
          : String(orderData?.paymentMethod || orderData?.payment_method || "") === "Cash on Delivery";

      const result = await checkServiceability({
        pickupPincode,
        deliveryPincode,
        weightKg: Number(body.weightKg || pkg.weightKg),
        cod: isCod,
        declaredValue: Number(orderData?.total || 0),
      });

      return NextResponse.json({ ok: true, result, packageMetrics: pkg });
    }

    if (!orderData || !orderId) {
      return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const orderNumber = String(orderData.number || orderData.order_number || orderId);
    const prevSr = (orderData.shiprocket && typeof orderData.shiprocket === "object"
      ? orderData.shiprocket
      : {}) as Record<string, unknown>;
    const existingTimeline = Array.isArray(orderData.timeline)
      ? (orderData.timeline as Array<Record<string, unknown>>)
      : [];

    if (action === "create_shipment") {
      const paymentMethodRaw = String(orderData.paymentMethod || orderData.payment_method || "");
      const paymentStatusRaw = String(orderData.paymentStatus || orderData.payment_status || "Pending");
      const isCod = paymentMethodRaw === "Cash on Delivery";
      const isBulk = Boolean(orderData.isBulk || orderData.orderType === "bulk");
      if (!isCod && !isBulk && ["Pending", "Failed"].includes(paymentStatusRaw)) {
        return NextResponse.json(
          { ok: false, error: "Online payment is still pending. Confirm payment before shipping." },
          { status: 400 },
        );
      }

      const addr = (orderData.shippingAddress || {}) as Record<string, unknown>;
      const deliveryPin = String(addr.pincode || "").replace(/\D/g, "").slice(0, 6);
      if (!/^[1-9]\d{5}$/.test(deliveryPin)) {
        return NextResponse.json(
          { ok: false, error: "Order shipping address needs a valid 6-digit Indian PIN code." },
          { status: 400 },
        );
      }

      const items = Array.isArray(orderData.items) ? (orderData.items as Array<Record<string, unknown>>) : [];
      const defaults = estimatePackageMetrics(items, {
        weightKg: Number(srSettings.defaultWeightKg || 1),
        lengthCm: Number(srSettings.lengthCm || 18),
        breadthCm: Number(srSettings.breadthCm || 14),
        heightCm: Number(srSettings.heightCm || 12),
      });

      const weightKg = Number(body.weightKg || defaults.weightKg);
      const lengthCm = Number(body.lengthCm || defaults.lengthCm);
      const breadthCm = Number(body.breadthCm || defaults.breadthCm);
      const heightCm = Number(body.heightCm || defaults.heightCm);
      let pickupLocation = String(
        body.pickupLocation || srSettings.pickupLocation || cfg.pickupLocation || "Primary",
      );

      let srOrderId = Number(prevSr.shiprocketOrderId || 0);
      let shipmentId = Number(prevSr.shipmentId || 0);
      let shipmentStatus = String(prevSr.shipmentStatus || "NEW");
      let awbCode = String(prevSr.awbCode || "");
      let courierName = String(prevSr.courierName || orderData.courier || "");
      let courierId = Number(prevSr.courierId || 0) || null;

      if (!shipmentId) {
        const created = await createShiprocketOrder({
          orderNumber,
          orderDateIso: String(orderData.createdAt || now),
          pickupLocation,
          customerName: String(orderData.customerName || "Customer"),
          customerEmail: String(orderData.customerEmail || "orders@reshmam.com"),
          customerPhone: String(orderData.customerPhone || "9876543210"),
          addressLine1: String(addr.line1 || addr.street || "Address"),
          addressLine2: String(addr.line2 || ""),
          city: String(addr.city || "Kovilpatti"),
          pincode: deliveryPin,
          state: String(addr.state || "Tamil Nadu"),
          paymentMethod: isCod ? "COD" : "Prepaid",
          subtotal: Number(orderData.subtotal || orderData.total || 1),
          discount: Number(orderData.discount || 0),
          shippingCharges: Number(orderData.shipping || 0),
          lengthCm,
          breadthCm,
          heightCm,
          weightKg,
          items: items.map((it, idx) => ({
            name: `${String(it.name || "Product")}${it.size ? ` (${String(it.size)})` : ""}`,
            sku: String(it.sku || it.variantId || `RSH-${idx + 1}`),
            units: Number(it.qty || it.quantity || 1),
            sellingPrice: Number(it.price || 0),
          })),
        });
        srOrderId = created.shiprocketOrderId;
        shipmentId = created.shipmentId;
        shipmentStatus = created.shipmentStatus;
        if (created.pickupLocation) pickupLocation = created.pickupLocation;
        if (created.awbCode) awbCode = created.awbCode;
        if (created.courierName) courierName = created.courierName;
        if (created.courierId) courierId = created.courierId;
      }

      let awbWarning = "";
      const selectedCourierId = body.courierId ? Number(body.courierId) : undefined;
      if (!awbCode && body.autoAssignAwb !== false && shipmentId) {
        try {
          const awbRes = await assignAwb(shipmentId, selectedCourierId);
          awbCode = awbRes.awbCode;
          courierName = awbRes.courierName;
          courierId = awbRes.courierId;
          shipmentStatus = "AWB ASSIGNED";
        } catch (awbErr) {
          awbWarning =
            awbErr instanceof Error
              ? awbErr.message
              : "Order created in Shiprocket, but courier AWB assignment failed.";
        }
      }

      const trackUrl = awbCode ? `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}` : "";
      const nextStatus = awbCode && body.markShipped !== false ? "Shipped" : String(orderData.status || "Processing");

      const timelineNote = awbCode
        ? `Shipped via ${courierName || "Shiprocket"} · AWB ${awbCode}`
        : `Shiprocket shipment #${shipmentId} created`;

      const nextSr = {
        ...prevSr,
        shiprocketOrderId: srOrderId,
        shipmentId,
        pickupLocation,
        weightKg,
        lengthCm,
        breadthCm,
        heightCm,
        shipmentStatus,
        ...(awbCode ? { awbCode } : {}),
        ...(courierName ? { courierName } : {}),
        ...(courierId ? { courierId } : {}),
        ...(trackUrl ? { trackUrl } : {}),
        createdAt: prevSr.createdAt || now,
        lastSyncedAt: now,
      };

      const orderPatch: Record<string, unknown> = {
        status: nextStatus,
        ...(courierName ? { courier: courierName } : {}),
        ...(awbCode ? { trackingNumber: awbCode } : {}),
        shiprocket: nextSr,
        timeline: [
          ...existingTimeline,
          {
            status: nextStatus,
            note: timelineNote,
            at: now,
            by: ctx.staff.name || "Admin",
          },
        ],
        updatedAt: now,
      };

      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }

      return NextResponse.json({
        ok: true,
        orderPatch,
        ...(awbWarning ? { warning: awbWarning } : {}),
      });
    }

    if (action === "assign_awb") {
      const shipmentId = Number(body.shipmentId || prevSr.shipmentId || 0);
      if (!shipmentId) {
        return NextResponse.json({ ok: false, error: "Shipment ID is missing. Create the shipment first." }, { status: 400 });
      }
      const courierId = body.courierId ? Number(body.courierId) : undefined;
      const awbRes = await assignAwb(shipmentId, courierId);
      const trackUrl = `https://shiprocket.co/tracking/${encodeURIComponent(awbRes.awbCode)}`;
      const nextSr = {
        ...prevSr,
        shipmentId,
        awbCode: awbRes.awbCode,
        courierName: awbRes.courierName,
        courierId: awbRes.courierId,
        shipmentStatus: "AWB ASSIGNED",
        trackUrl,
        lastSyncedAt: now,
      };
      const orderPatch: Record<string, unknown> = {
        status: "Shipped",
        courier: awbRes.courierName,
        trackingNumber: awbRes.awbCode,
        shiprocket: nextSr,
        timeline: [
          ...existingTimeline,
          {
            status: "Shipped",
            note: `Shipped via ${awbRes.courierName} · AWB ${awbRes.awbCode}`,
            at: now,
            by: ctx.staff.name || "Admin",
          },
        ],
        updatedAt: now,
      };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, orderPatch });
    }

    if (action === "request_pickup") {
      const shipmentId = Number(body.shipmentId || prevSr.shipmentId || 0);
      if (!shipmentId) {
        return NextResponse.json({ ok: false, error: "Shipment ID is required." }, { status: 400 });
      }
      await generatePickup(shipmentId);
      const nextSr = {
        ...prevSr,
        pickupRequestedAt: now,
        shipmentStatus: "PICKUP SCHEDULED",
        lastSyncedAt: now,
      };
      const orderPatch: Record<string, unknown> = {
        shiprocket: nextSr,
        timeline: [
          ...existingTimeline,
          {
            status: String(orderData.status || "Shipped"),
            note: `Courier pickup requested for Shiprocket shipment #${shipmentId}`,
            at: now,
            by: ctx.staff.name || "Admin",
          },
        ],
        updatedAt: now,
      };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, orderPatch });
    }

    if (action === "generate_label") {
      const shipmentId = Number(body.shipmentId || prevSr.shipmentId || 0);
      if (!shipmentId) {
        return NextResponse.json({ ok: false, error: "Shipment ID is required." }, { status: 400 });
      }
      const labelUrl = await generateLabel(shipmentId);
      const nextSr = { ...prevSr, labelUrl, lastSyncedAt: now };
      const orderPatch = { shiprocket: nextSr, updatedAt: now };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, labelUrl, orderPatch });
    }

    if (action === "generate_manifest") {
      const shipmentId = Number(body.shipmentId || prevSr.shipmentId || 0);
      if (!shipmentId) {
        return NextResponse.json({ ok: false, error: "Shipment ID is required." }, { status: 400 });
      }
      const manifestUrl = await generateManifest(shipmentId);
      const nextSr = { ...prevSr, ...(manifestUrl ? { manifestUrl } : {}), lastSyncedAt: now };
      const orderPatch = { shiprocket: nextSr, updatedAt: now };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, manifestUrl, orderPatch });
    }

    if (action === "sync_tracking") {
      const awb = String(body.awb || prevSr.awbCode || orderData.trackingNumber || "").trim();
      if (!awb) {
        return NextResponse.json({ ok: false, error: "No AWB tracking number assigned to this order yet." }, { status: 400 });
      }
      const info = await trackByAwb(awb);
      const mapped = mapShiprocketStatus(info.currentStatus);
      const currentOrderStatus = String(orderData.status || "Shipped");
      const nextOrderStatus =
        mapped && !["Cancelled", "Returned"].includes(currentOrderStatus) ? mapped : currentOrderStatus;
      const nextSr = {
        ...prevSr,
        awbCode: info.awbCode || awb,
        courierName: info.courierName || prevSr.courierName || orderData.courier || "",
        currentStatus: info.currentStatus || prevSr.currentStatus || "",
        etd: info.etd || prevSr.etd || "",
        trackUrl: info.trackUrl || prevSr.trackUrl || "",
        scans: info.scans,
        lastSyncedAt: now,
      };
      const codDelivered =
        nextOrderStatus === "Delivered" &&
        String(orderData.paymentMethod || orderData.payment_method || "") === "Cash on Delivery";

      const orderPatch: Record<string, unknown> = {
        status: nextOrderStatus,
        ...(codDelivered ? { paymentStatus: "Paid", payment_status: "Paid" } : {}),
        ...(nextSr.courierName ? { courier: nextSr.courierName } : {}),
        shiprocket: nextSr,
        updatedAt: now,
      };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, tracking: info, orderPatch });
    }

    if (action === "cancel_shipment") {
      const srOrderId = Number(body.shiprocketOrderId || prevSr.shiprocketOrderId || 0);
      if (!srOrderId) {
        return NextResponse.json({ ok: false, error: "Shiprocket Order ID not found." }, { status: 400 });
      }
      await cancelShiprocketOrders([srOrderId]);
      const nextSr = { ...prevSr, shipmentStatus: "CANCELED", currentStatus: "Canceled", lastSyncedAt: now };
      const orderPatch: Record<string, unknown> = {
        shiprocket: nextSr,
        timeline: [
          ...existingTimeline,
          {
            status: String(orderData.status || "Processing"),
            note: `Shiprocket shipment #${srOrderId} cancelled`,
            at: now,
            by: ctx.staff.name || "Admin",
          },
        ],
        updatedAt: now,
      };
      if (orderSnap?.exists) {
        await db.collection("orders").doc(orderId).set(orderPatch, { merge: true });
      }
      return NextResponse.json({ ok: true, orderPatch });
    }

    return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    if (err instanceof ShiprocketError) {
      return NextResponse.json({ ok: false, error: err.message, details: err.details }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Shiprocket operation failed.";
    console.error("[admin/shiprocket] error", err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
