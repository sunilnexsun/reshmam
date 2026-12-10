import "server-only";
import { adminDb } from "@/lib/firebase-admin";
import {
  estimatePackageMetrics,
  parseUnitWeightKg,
  type PackageDefaults,
  type PackageMetrics,
  type PackagingItemInput,
} from "@/lib/packaging";

export {
  estimatePackageMetrics,
  parseUnitWeightKg,
  type PackageDefaults,
  type PackageMetrics,
  type PackagingItemInput,
};

const SHIPROCKET_BASE_URL = "https://apiv2.shiprocket.in/v1/external";

/** Shiprocket JWT tokens remain valid for 10 days (240 hours); refresh slightly early at 9 days. */
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000;
const CONFIG_TTL_MS = 60 * 1000;

let cachedToken: { token: string; email: string; expiresAt: number } | null = null;
let cachedConfig: { cfg: ShiprocketEnvConfig; expiresAt: number } | null = null;

export interface ShiprocketEnvConfig {
  email: string;
  password: string;
  pickupLocation: string;
  channelId: string;
  webhookToken: string;
  isConfigured: boolean;
  source: "env" | "admin_panel" | "none";
}

export function getShiprocketConfig(): ShiprocketEnvConfig {
  const email = process.env.SHIPROCKET_EMAIL?.trim() || "";
  const password = process.env.SHIPROCKET_PASSWORD?.trim() || "";
  const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || "Primary";
  const channelId = process.env.SHIPROCKET_CHANNEL_ID?.trim() || "";
  const webhookToken = process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim() || "";
  const isConfigured = Boolean(email && password);

  return {
    email,
    password,
    pickupLocation,
    channelId,
    webhookToken,
    isConfigured,
    source: isConfigured ? "env" : "none",
  };
}

/**
 * Resolves Shiprocket credentials from environment variables first (.env.local / Vercel),
 * falling back to admin-saved server credentials in Firestore (`configs/shiprocketSecrets`).
 */
export async function resolveShiprocketConfig(forceRefresh = false): Promise<ShiprocketEnvConfig> {
  const envCfg = getShiprocketConfig();
  if (envCfg.isConfigured) return envCfg;

  if (!forceRefresh && cachedConfig && Date.now() < cachedConfig.expiresAt) {
    return cachedConfig.cfg;
  }

  const hasAdmin =
    Boolean(process.env.FIREBASE_SERVICE_ACCOUNT) ||
    (process.env.NODE_ENV !== "production" &&
      Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST));

  if (!hasAdmin || process.env.VITEST) {
    return envCfg;
  }

  try {
    const snap = await adminDb().collection("configs").doc("shiprocketSecrets").get();
    if (snap.exists) {
      const d = (snap.data() || {}) as Record<string, unknown>;
      const email = String(d.email || "").trim();
      const password = String(d.password || "").trim();
      const channelId = String(d.channelId || envCfg.channelId || "").trim();
      const webhookToken = String(d.webhookToken || envCfg.webhookToken || "").trim();
      const pickupLocation = String(d.pickupLocation || envCfg.pickupLocation || "Primary").trim();
      if (email && password) {
        const cfg: ShiprocketEnvConfig = {
          email,
          password,
          pickupLocation,
          channelId,
          webhookToken,
          isConfigured: true,
          source: "admin_panel",
        };
        cachedConfig = { cfg, expiresAt: Date.now() + CONFIG_TTL_MS };
        return cfg;
      }
    }
  } catch {
    // Fall back silently if Firestore admin is unavailable
  }

  cachedConfig = { cfg: envCfg, expiresAt: Date.now() + CONFIG_TTL_MS };
  return envCfg;
}

export class ShiprocketError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status = 500, details?: unknown) {
    super(message);
    this.name = "ShiprocketError";
    this.status = status;
    this.details = details;
  }
}

export function clearShiprocketTokenCache() {
  cachedToken = null;
  cachedConfig = null;
}

/** Authenticates raw Shiprocket API User credentials without saving them. */
export async function authenticateShiprocket(email: string, password: string): Promise<string> {
  const res = await fetch(`${SHIPROCKET_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim(), password: password.trim() }),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    message?: string;
  };

  if (!res.ok || !data.token) {
    throw new ShiprocketError(
      data.message || `Shiprocket login failed (HTTP ${res.status}). Check your API User email and password.`,
      res.status || 401,
      data,
    );
  }
  return data.token;
}

export async function getShiprocketToken(forceRefresh = false): Promise<string> {
  const cfg = await resolveShiprocketConfig(forceRefresh);
  if (!cfg.isConfigured) {
    throw new ShiprocketError(
      "Shiprocket is not configured. Enter your API User email and password in Settings -> Shiprocket or in .env.local.",
      503,
    );
  }

  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.email === cfg.email &&
    Date.now() < cachedToken.expiresAt
  ) {
    return cachedToken.token;
  }

  const token = await authenticateShiprocket(cfg.email, cfg.password);
  cachedToken = {
    token,
    email: cfg.email,
    expiresAt: Date.now() + TOKEN_TTL_MS,
  };
  return token;
}

async function srFetch<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; body?: unknown; retryAuth?: boolean } = {},
): Promise<T> {
  const token = await getShiprocketToken(false);
  const res = await fetch(`${SHIPROCKET_BASE_URL}${path}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
  });

  if (res.status === 401 && options.retryAuth !== false) {
    clearShiprocketTokenCache();
    const freshToken = await getShiprocketToken(true);
    const retryRes = await fetch(`${SHIPROCKET_BASE_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freshToken}`,
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      cache: "no-store",
    });
    const retryData = (await retryRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!retryRes.ok) {
      throw new ShiprocketError(
        extractSrError(retryData, `Shiprocket request failed (HTTP ${retryRes.status})`),
        retryRes.status,
        retryData,
      );
    }
    return retryData as T;
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ShiprocketError(
      extractSrError(data, `Shiprocket request failed (HTTP ${res.status})`),
      res.status,
      data,
    );
  }
  return data as T;
}

function extractSrError(data: Record<string, unknown>, fallback: string): string {
  if (typeof data.message === "string" && data.message.trim()) {
    if (data.errors && typeof data.errors === "object") {
      const firstErr = Object.values(data.errors as Record<string, unknown>)[0];
      if (Array.isArray(firstErr) && firstErr[0]) return `${data.message}: ${String(firstErr[0])}`;
      if (typeof firstErr === "string" && firstErr) return `${data.message}: ${firstErr}`;
    }
    return data.message;
  }
  if (data.errors && typeof data.errors === "object") {
    const firstErr = Object.values(data.errors as Record<string, unknown>)[0];
    if (Array.isArray(firstErr) && firstErr[0]) return String(firstErr[0]);
    if (typeof firstErr === "string" && firstErr) return firstErr;
  }
  if (typeof data.error === "string" && data.error.trim()) return data.error;
  return fallback;
}

export interface PickupLocation {
  id: number;
  pickupLocation: string;
  name: string;
  city: string;
  state: string;
  pinCode: string;
  address: string;
  phone: string;
  isPrimary: boolean;
}

export async function listPickupLocations(): Promise<PickupLocation[]> {
  const res = await srFetch<{ data?: { shipping_address?: Array<Record<string, unknown>> } }>(
    "/settings/company/pickup",
  );
  const rows = res?.data?.shipping_address ?? [];
  return rows.map((r) => ({
    id: Number(r.id || 0),
    pickupLocation: String(r.pickup_location || ""),
    name: String(r.name || ""),
    city: String(r.city || ""),
    state: String(r.state || ""),
    pinCode: String(r.pin_code || ""),
    address: [r.address, r.address_2].filter(Boolean).join(", "),
    phone: String(r.phone || ""),
    isPrimary: Number(r.is_primary_location || 0) === 1,
  }));
}

export interface CourierRateOption {
  courierId: number;
  name: string;
  freightCharge: number;
  codCharges: number;
  totalCharge: number;
  estimatedDays: string;
  etd: string;
  rating: number;
  isSurface: boolean;
  codAvailable: boolean;
}

export interface ServiceabilityResult {
  serviceable: boolean;
  recommendedCourierId: number | null;
  recommendedCourier: CourierRateOption | null;
  cheapestCourier: CourierRateOption | null;
  couriers: CourierRateOption[];
  city?: string;
  state?: string;
}

function titleCase(str: string): string {
  const clean = str.trim();
  if (!clean) return "";
  if (clean === clean.toUpperCase() || clean === clean.toLowerCase()) {
    return clean.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return clean;
}

export async function lookupIndianPincodeLocation(
  pincode: string,
): Promise<{ city?: string; state?: string } | null> {
  const cleanPin = pincode.replace(/\D/g, "").slice(0, 6);
  if (!/^[1-9]\d{5}$/.test(cleanPin)) return null;
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`, {
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      | Array<{ Status?: string; PostOffice?: Array<{ District?: string; Block?: string; State?: string }> }>
      | null;
    const po = data?.[0]?.Status === "Success" ? data[0].PostOffice?.[0] : undefined;
    if (!po) return null;
    return {
      city: po.District ? titleCase(po.District) : po.Block ? titleCase(po.Block) : undefined,
      state: po.State ? titleCase(po.State) : undefined,
    };
  } catch {
    return null;
  }
}

export async function checkServiceability(params: {
  pickupPincode: string;
  deliveryPincode: string;
  weightKg: number;
  lengthCm?: number;
  breadthCm?: number;
  heightCm?: number;
  cod?: boolean;
  declaredValue?: number;
}): Promise<ServiceabilityResult> {
  const qs = new URLSearchParams({
    pickup_postcode: params.pickupPincode.replace(/\D/g, "").slice(0, 6),
    delivery_postcode: params.deliveryPincode.replace(/\D/g, "").slice(0, 6),
    weight: String(Math.max(0.1, Number(params.weightKg || 0.5))),
    cod: params.cod ? "1" : "0",
  });
  if (params.lengthCm) qs.set("length", String(Math.round(params.lengthCm)));
  if (params.breadthCm) qs.set("breadth", String(Math.round(params.breadthCm)));
  if (params.heightCm) qs.set("height", String(Math.round(params.heightCm)));
  if (params.declaredValue && params.declaredValue > 0) {
    qs.set("declared_value", String(Math.round(params.declaredValue)));
  }

  const res = await srFetch<{
    status?: number;
    data?: {
      recommended_courier_company_id?: number;
      available_courier_companies?: Array<Record<string, unknown>>;
    };
  }>(`/courier/serviceability/?${qs.toString()}`);

  const list = res?.data?.available_courier_companies ?? [];
  const recId = Number(res?.data?.recommended_courier_company_id || 0) || null;

  const couriers: CourierRateOption[] = list
    .map((c) => {
      const freightCharge = Number(c.freight_charge ?? c.rate ?? 0);
      const codCharges = Number(c.cod_charges ?? 0);
      return {
        courierId: Number(c.courier_company_id || c.id || 0),
        name: String(c.courier_name || "Courier"),
        freightCharge: Math.round(freightCharge),
        codCharges: Math.round(codCharges),
        totalCharge: Math.round(freightCharge + (params.cod ? codCharges : 0)),
        estimatedDays: String(c.estimated_delivery_days || ""),
        etd: String(c.etd || ""),
        rating: Number(c.rating || 0),
        isSurface: String(c.is_surface || "0") === "1",
        codAvailable: Number(c.cod ?? 1) === 1,
      };
    })
    .filter((c) => c.courierId > 0)
    .sort((a, b) => a.totalCharge - b.totalCharge);

  const recommendedCourier = (recId && couriers.find((c) => c.courierId === recId)) || couriers[0] || null;
  const cheapestCourier = couriers[0] || null;
  const firstRow = list[0];
  const rawCity = typeof firstRow?.city === "string" ? titleCase(firstRow.city) : "";
  const rawState = typeof firstRow?.state === "string" ? titleCase(firstRow.state) : "";

  return {
    serviceable: couriers.length > 0,
    recommendedCourierId: recId,
    recommendedCourier,
    cheapestCourier,
    couriers,
    ...(rawCity ? { city: rawCity } : {}),
    ...(rawState ? { state: rawState } : {}),
  };
}

export interface CreateShiprocketOrderParams {
  orderNumber: string;
  orderDateIso?: string;
  pickupLocation: string;
  channelId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  pincode: string;
  state: string;
  paymentMethod: "COD" | "Prepaid";
  subtotal: number;
  discount?: number;
  shippingCharges?: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  weightKg: number;
  items: Array<{
    name: string;
    sku: string;
    units: number;
    sellingPrice: number;
    taxPct?: number;
    hsn?: string;
  }>;
}

export async function resolveValidPickupLocation(requested?: string): Promise<string> {
  const wanted = String(requested || "").trim();
  let locations: PickupLocation[] = [];
  try {
    locations = await listPickupLocations();
  } catch {
    return wanted || "Primary";
  }
  if (!locations.length) {
    throw new ShiprocketError(
      "No pickup address is configured in Shiprocket. Add one in Shiprocket (Settings -> Pickup Addresses) first.",
      400,
    );
  }
  if (wanted) {
    const match = locations.find((p) => p.pickupLocation.toLowerCase() === wanted.toLowerCase());
    if (match) return match.pickupLocation;
    if (wanted.toLowerCase() !== "primary" && locations.length > 1) {
      throw new ShiprocketError(
        `Pickup location "${wanted}" was not found in Shiprocket. Available locations: ${locations.map((p) => p.pickupLocation).join(", ")}.`,
        400,
      );
    }
  }
  return (locations.find((p) => p.isPrimary) || locations[0]).pickupLocation;
}

export async function createShiprocketOrder(params: CreateShiprocketOrderParams) {
  const cfg = await resolveShiprocketConfig();
  const pickupLocation = await resolveValidPickupLocation(params.pickupLocation || cfg.pickupLocation);
  const digits = params.customerPhone.replace(/\D/g, "");
  const cleanPhone = digits.length >= 10 ? digits.slice(-10) : "9876543210";
  const d = params.orderDateIso ? new Date(params.orderDateIso) : new Date();
  const orderDate = Number.isNaN(d.getTime())
    ? new Date().toISOString().slice(0, 16).replace("T", " ")
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  const payload: Record<string, unknown> = {
    order_id: params.orderNumber,
    order_date: orderDate,
    pickup_location: pickupLocation,
    billing_customer_name: params.customerName || "Customer",
    billing_last_name: "",
    billing_address: (params.addressLine1 || "Address").slice(0, 180),
    billing_address_2: (params.addressLine2 || "").slice(0, 180),
    billing_city: params.city || "Chennai",
    billing_pincode: params.pincode.replace(/\D/g, "").slice(0, 6),
    billing_state: params.state || "Tamil Nadu",
    billing_country: "India",
    billing_email: params.customerEmail || "orders@reshmam.com",
    billing_phone: cleanPhone,
    shipping_is_billing: true,
    order_items: params.items.map((it, idx) => ({
      name: (it.name || `Item ${idx + 1}`).slice(0, 120),
      sku: (it.sku || `SKU-${idx + 1}`).slice(0, 50),
      units: Math.max(1, Math.round(it.units || 1)),
      selling_price: Math.max(0, Number(it.sellingPrice || 0)),
      discount: 0,
      tax: Number(it.taxPct || 0),
      ...(it.hsn ? { hsn: it.hsn } : {}),
    })),
    payment_method: params.paymentMethod,
    shipping_charges: Math.max(0, Number(params.shippingCharges || 0)),
    total_discount: Math.max(0, Number(params.discount || 0)),
    sub_total: Math.max(1, Number(params.subtotal || 1)),
    length: Math.max(1, Number(params.lengthCm || 18)),
    breadth: Math.max(1, Number(params.breadthCm || 14)),
    height: Math.max(1, Number(params.heightCm || 12)),
    weight: Math.max(0.1, Number(params.weightKg || 0.5)),
  };

  if (params.channelId || cfg.channelId) {
    payload.channel_id = params.channelId || cfg.channelId;
  }

  const res = await srFetch<{
    order_id?: number;
    shipment_id?: number;
    status?: string;
    status_code?: number;
    awb_code?: string;
    courier_company_id?: number | string;
    courier_name?: string;
    onboarding_completed_now?: number;
    payload?: { order_id?: number; shipment_id?: number; status?: string; awb_code?: string; courier_company_id?: number | string; courier_name?: string };
    data?: { order_id?: number; shipment_id?: number; status?: string; awb_code?: string; courier_company_id?: number | string; courier_name?: string };
  }>("/orders/create/adhoc", {
    method: "POST",
    body: payload,
  });

  const orderId = res.order_id ?? res.payload?.order_id ?? res.data?.order_id;
  const shipmentId = res.shipment_id ?? res.payload?.shipment_id ?? res.data?.shipment_id;

  if (!orderId && !shipmentId) {
    throw new ShiprocketError(
      extractSrError(res as unknown as Record<string, unknown>, "Shiprocket did not return an order_id or shipment_id."),
      502,
      res,
    );
  }

  return {
    shiprocketOrderId: Number(orderId || 0),
    shipmentId: Number(shipmentId || 0),
    shipmentStatus: String(res.status || res.payload?.status || res.data?.status || "NEW"),
    awbCode: res.awb_code ? String(res.awb_code) : res.payload?.awb_code ? String(res.payload.awb_code) : "",
    courierName: res.courier_name ? String(res.courier_name) : res.payload?.courier_name ? String(res.payload.courier_name) : "",
    courierId: (res.courier_company_id || res.payload?.courier_company_id) ? Number(res.courier_company_id || res.payload?.courier_company_id) : null,
    pickupLocation,
  };
}

export async function assignAwb(shipmentId: number, courierId?: number) {
  const body: Record<string, unknown> = { shipment_id: shipmentId };
  if (courierId) body.courier_id = courierId;

  const res = await srFetch<{
    awb_assign_status?: number;
    response?: {
      data?: {
        awb_code?: string;
        courier_company_id?: number;
        courier_name?: string;
        assigned_date_time?: { date?: string };
        routing_code?: string;
      };
      message?: string;
    };
    message?: string;
  }>("/courier/assign/awb", {
    method: "POST",
    body,
  });

  const d = res?.response?.data;
  if (!d?.awb_code) {
    throw new ShiprocketError(
      res?.response?.message || res?.message || "Shiprocket could not assign an AWB for this shipment.",
      422,
      res,
    );
  }

  return {
    awbCode: String(d.awb_code),
    courierId: Number(d.courier_company_id || 0) || null,
    courierName: String(d.courier_name || "Shiprocket Courier"),
    assignedAt: d.assigned_date_time?.date || new Date().toISOString(),
  };
}

export async function generatePickup(shipmentId: number) {
  return srFetch<{ pickup_status?: number; response?: Record<string, unknown> }>("/courier/generate/pickup", {
    method: "POST",
    body: { shipment_id: [shipmentId] },
  });
}

export async function generateLabel(shipmentId: number) {
  const res = await srFetch<{ label_url?: string; label_created?: number; response?: string }>(
    "/courier/generate/label",
    {
      method: "POST",
      body: { shipment_id: [shipmentId] },
    },
  );
  if (!res.label_url) {
    throw new ShiprocketError(res.response || "Shipping label URL was not returned by Shiprocket.", 502, res);
  }
  return res.label_url;
}

export async function generateManifest(shipmentId: number) {
  const res = await srFetch<{ manifest_url?: string; status?: number; message?: string }>(
    "/manifests/generate",
    {
      method: "POST",
      body: { shipment_id: [shipmentId] },
    },
  );
  return res.manifest_url || null;
}

export interface TrackingScan {
  date: string;
  status: string;
  activity: string;
  location: string;
}

export interface ShiprocketTrackingInfo {
  awbCode: string;
  courierName: string;
  currentStatus: string;
  shipmentStatusCode: number | null;
  etd: string;
  trackUrl: string;
  scans: TrackingScan[];
}

export async function trackByAwb(awb: string): Promise<ShiprocketTrackingInfo> {
  const cleanAwb = awb.trim();
  const res = await srFetch<{
    tracking_data?: {
      track_status?: number;
      shipment_status?: number;
      track_url?: string;
      etd?: string;
      shipment_track?: Array<Record<string, unknown>>;
      shipment_track_activities?: Array<Record<string, unknown>>;
    };
  }>(`/courier/track/awb/${encodeURIComponent(cleanAwb)}`);

  const td = res?.tracking_data;
  const track = td?.shipment_track?.[0] ?? {};
  const rawScans = td?.shipment_track_activities ?? [];

  const scans: TrackingScan[] = rawScans.map((s) => ({
    date: String(s.date || ""),
    status: String(s["sr-status-label"] || s.status || ""),
    activity: String(s.activity || s["sr-status-label"] || ""),
    location: String(s.location || ""),
  }));

  return {
    awbCode: String(track.awb_code || cleanAwb),
    courierName: String(track.courier_name || ""),
    currentStatus: String(track.current_status || scans[0]?.status || ""),
    shipmentStatusCode: td?.shipment_status ?? null,
    etd: String(td?.etd || track.edd || ""),
    trackUrl: String(td?.track_url || `https://shiprocket.co/tracking/${encodeURIComponent(cleanAwb)}`),
    scans,
  };
}

export async function cancelShiprocketOrders(shiprocketOrderIds: number[]) {
  return srFetch("/orders/cancel", {
    method: "POST",
    body: { ids: shiprocketOrderIds },
  });
}

/** Maps a Shiprocket status string into Reshmam admin order status when a clear transition applies. */
export function mapShiprocketStatus(
  srStatus: string,
): "Shipped" | "Delivered" | "Cancelled" | "Returned" | null {
  const s = srStatus.trim().toUpperCase();
  if (!s) return null;
  if (s.includes("DELIVERED") && (s.includes("RTO") || s.includes("RETURN"))) return "Returned";
  if (s === "DELIVERED" || s.includes("DELIVERED")) return "Delivered";
  if (s.includes("RTO")) return "Returned";
  if (s === "CANCELED" || s === "CANCELLED") return "Cancelled";
  if (
    s.includes("OUT FOR DELIVERY") ||
    s.includes("IN TRANSIT") ||
    s.includes("PICKED UP") ||
    s.includes("DISPATCHED") ||
    s.includes("SHIPPED") ||
    s.includes("REACHED") ||
    s.includes("MANIFESTED")
  ) {
    return "Shipped";
  }
  return null;
}
