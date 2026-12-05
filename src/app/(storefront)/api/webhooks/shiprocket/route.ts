import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { findDocByField, setDocData, updateDocData } from "@storefront/_lib/server/firestore-store";
import { safeEqual } from "@storefront/_lib/server/orders";
import { resolveShiprocketConfig, mapShiprocketStatus, type TrackingScan } from "@/lib/shiprocket";

/**
 * Shiprocket Webhook Endpoint
 * Configure in Shiprocket -> Settings -> API -> Webhooks:
 *   URL: https://www.reshmam.com/api/webhooks/shiprocket
 *   Optional header token (x-api-key): matches SHIPROCKET_WEBHOOK_TOKEN in .env.local
 */
export async function POST(req: Request) {
  const cfg = await resolveShiprocketConfig();
  if (cfg.webhookToken) {
    const provided = req.headers.get("x-api-key") || "";
    if (!provided || !safeEqual(provided, cfg.webhookToken)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ ok: false, error: "Invalid webhook payload" }, { status: 400 });
  }

  const awb = String(payload.awb || payload.awb_code || "").trim();
  const orderRef = String(payload.order_id || payload.channel_order_id || "").trim();
  const srStatus = String(payload.current_status || payload.shipment_status || "").trim();
  const etd = String(payload.etd || payload.edd || "").trim();
  const courierName = String(payload.courier_name || "").trim();
  const scansRaw = Array.isArray(payload.scans) ? payload.scans : [];

  try {
    let found = awb ? await findDocByField("orders", "trackingNumber", awb) : null;
    if (!found && awb) {
      found = await findDocByField("orders", "shiprocket.awbCode", awb);
    }
    if (!found && orderRef) {
      found = await findDocByField("orders", "number", orderRef.toUpperCase());
      if (!found) found = await findDocByField("orders", "order_number", orderRef.toUpperCase());
    }

    if (!found) {
      return NextResponse.json({ ok: true, matched: false });
    }

    const now = new Date().toISOString();
    const order = found.data;
    const prevSr = (order.shiprocket && typeof order.shiprocket === "object"
      ? order.shiprocket
      : {}) as Record<string, unknown>;

    const scans: TrackingScan[] = scansRaw.length
      ? scansRaw.map((s: Record<string, unknown>) => ({
          date: String(s.date || ""),
          status: String(s["sr-status-label"] || s.status || ""),
          activity: String(s.activity || s["sr-status-label"] || ""),
          location: String(s.location || ""),
        }))
      : Array.isArray(prevSr.scans)
        ? (prevSr.scans as TrackingScan[])
        : [];

    const mappedStatus = mapShiprocketStatus(srStatus);
    const currentStatus = String(order.status || "Pending");
    const nextStatus =
      mappedStatus && !["Cancelled", "Returned"].includes(currentStatus)
        ? mappedStatus
        : currentStatus;

    const existingTimeline = Array.isArray(order.timeline)
      ? (order.timeline as Array<Record<string, unknown>>)
      : [];
    const lastNote = String(existingTimeline[existingTimeline.length - 1]?.note || "");
    const statusNote = srStatus
      ? `Shiprocket: ${srStatus}${courierName ? ` (${courierName})` : ""}${awb ? ` · AWB ${awb}` : ""}`
      : "";

    const timeline =
      statusNote && lastNote !== statusNote
        ? [
            ...existingTimeline,
            {
              status: nextStatus,
              note: statusNote,
              at: now,
              by: "Shiprocket",
            },
          ]
        : existingTimeline;

    const codDelivered =
      nextStatus === "Delivered" &&
      String(order.paymentMethod || order.payment_method || "") === "Cash on Delivery";

    await updateDocData("orders", found.id, {
      status: nextStatus,
      ...(codDelivered ? { paymentStatus: "Paid", payment_status: "Paid" } : {}),
      ...(courierName ? { courier: courierName } : {}),
      ...(awb ? { trackingNumber: awb } : {}),
      shiprocket: {
        ...prevSr,
        ...(awb ? { awbCode: awb } : {}),
        ...(courierName ? { courierName } : {}),
        ...(srStatus ? { currentStatus: srStatus } : {}),
        ...(etd ? { etd } : {}),
        trackUrl: prevSr.trackUrl || (awb ? `https://shiprocket.co/tracking/${encodeURIComponent(awb)}` : ""),
        scans,
        lastSyncedAt: now,
      },
      timeline,
      updatedAt: now,
    });

    if (nextStatus !== currentStatus) {
      const actId = `ac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDocData("activities", actId, {
        id: actId,
        type: "order",
        message: `Shiprocket updated ${order.number || order.order_number || found.id} -> ${srStatus || nextStatus}`,
        user: "Shiprocket",
        at: now,
      }).catch(() => {});
    }

    try {
      revalidatePath("/track-order");
      revalidatePath("/account");
    } catch {
      // Ignore outside Next runtime
    }

    return NextResponse.json({ ok: true, matched: true, status: nextStatus });
  } catch (err) {
    console.error("[webhooks/shiprocket] error", err);
    return NextResponse.json({ ok: false, error: "Webhook processing failed" }, { status: 500 });
  }
}
