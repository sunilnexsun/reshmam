import "server-only";
import { getDocData } from "@storefront/_lib/server/firestore-store";
import { shippingFee as staticShippingFee } from "@storefront/_lib/pricing";
import { site } from "@storefront/_lib/site";
import {
  checkServiceability,
  estimatePackageMetrics,
  resolveShiprocketConfig,
  type CourierRateOption,
} from "@/lib/shiprocket";

export interface DynamicShippingSettings {
  freeThreshold: number;
  tamilNaduFee: number;
  restOfIndiaFee: number;
  dispatchDays: string;
  homeState: string;
  shiprocket: {
    enabled: boolean;
    pickupLocation: string;
    pickupPincode: string;
    defaultWeightKg: number;
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    useLiveRatesAtCheckout: boolean;
    autoSyncTracking: boolean;
  };
}

export async function getDynamicShippingSettings(): Promise<DynamicShippingSettings> {
  const srEnv = await resolveShiprocketConfig();
  let shipping: Record<string, unknown> = {};
  let shiprocket: Record<string, unknown> = {};
  let company: Record<string, unknown> = {};

  try {
    const snap = await getDocData("configs", "settings");
    if (snap.exists && snap.data) {
      shipping = (snap.data.shipping as Record<string, unknown>) || {};
      shiprocket = (snap.data.shiprocket as Record<string, unknown>) || {};
      company = (snap.data.company as Record<string, unknown>) || {};
    }
  } catch {
    // Fall back gracefully to built-in store rules
  }

  return {
    freeThreshold: Number(shipping.freeThreshold ?? site.shipping.freeThreshold),
    tamilNaduFee: Number(shipping.tamilNaduFee ?? site.shipping.tamilNaduFee),
    restOfIndiaFee: Number(shipping.restOfIndiaFee ?? site.shipping.restOfIndiaFee),
    dispatchDays: String(shipping.dispatchDays || "1–2 working days"),
    homeState: String(site.shipping.homeState),
    shiprocket: {
      enabled: shiprocket.enabled !== false,
      pickupLocation: String(shiprocket.pickupLocation || srEnv.pickupLocation || "Primary"),
      pickupPincode: String(shiprocket.pickupPincode || company.pincode || "628502"),
      defaultWeightKg: Number(shiprocket.defaultWeightKg || 1.2),
      lengthCm: Number(shiprocket.lengthCm || 20),
      breadthCm: Number(shiprocket.breadthCm || 15),
      heightCm: Number(shiprocket.heightCm || 12),
      useLiveRatesAtCheckout: shiprocket.useLiveRatesAtCheckout !== false,
      autoSyncTracking: shiprocket.autoSyncTracking !== false,
    },
  };
}

export function ruleBasedShippingFee(
  subtotal: number,
  state: string | undefined,
  settings: DynamicShippingSettings,
): number {
  if (subtotal <= 0) return 0;
  const inHomeState = !state || state.trim().toLowerCase() === settings.homeState.toLowerCase();
  if (inHomeState && subtotal >= settings.freeThreshold) return 0;
  return inHomeState ? settings.tamilNaduFee : settings.restOfIndiaFee;
}

export interface ShippingQuote {
  serviceable: boolean;
  source: "shiprocket" | "store_rules";
  shippingFee: number;
  freeShippingApplied: boolean;
  freeThreshold: number;
  estimatedDelivery: string;
  courierId?: number;
  courierName?: string;
  codAvailable: boolean;
  weightKg: number;
  packageMetrics?: {
    weightKg: number;
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    boxes: number;
  };
  couriers?: CourierRateOption[];
}

export async function quoteCheckoutShipping(params: {
  pincode?: string;
  state?: string;
  subtotal: number;
  cod?: boolean;
  courierId?: number;
  items?: { size?: string; variant_label?: string; qty?: number; quantity?: number }[];
  weightKg?: number;
}): Promise<ShippingQuote> {
  const settings = await getDynamicShippingSettings();
  const baseFee = ruleBasedShippingFee(params.subtotal, params.state, settings);
  const pkg = estimatePackageMetrics(params.items, {
    weightKg: params.weightKg ?? settings.shiprocket.defaultWeightKg,
    lengthCm: settings.shiprocket.lengthCm,
    breadthCm: settings.shiprocket.breadthCm,
    heightCm: settings.shiprocket.heightCm,
  });
  const srEnv = await resolveShiprocketConfig();
  const cleanPin = (params.pincode || "").replace(/\D/g, "");
  const freeShippingApplied = params.subtotal >= settings.freeThreshold && params.subtotal > 0;

  if (
    srEnv.isConfigured &&
    settings.shiprocket.enabled &&
    /^[1-9]\d{5}$/.test(cleanPin)
  ) {
    try {
      const sr = await checkServiceability({
        pickupPincode: settings.shiprocket.pickupPincode,
        deliveryPincode: cleanPin,
        weightKg: pkg.weightKg,
        lengthCm: pkg.lengthCm,
        breadthCm: pkg.breadthCm,
        heightCm: pkg.heightCm,
        cod: Boolean(params.cod),
        declaredValue: params.subtotal,
      });

      if (!sr.serviceable) {
        return {
          serviceable: false,
          source: "shiprocket",
          shippingFee: freeShippingApplied ? 0 : baseFee,
          freeShippingApplied,
          freeThreshold: settings.freeThreshold,
          estimatedDelivery: "Not serviceable",
          codAvailable: false,
          weightKg: pkg.weightKg,
          packageMetrics: pkg,
          couriers: [],
        };
      }

      const chosen =
        (params.courierId && sr.couriers.find((c) => c.courierId === params.courierId)) ||
        sr.recommendedCourier ||
        sr.cheapestCourier;
      const liveFee = chosen ? chosen.totalCharge : baseFee;
      const shippingFee = freeShippingApplied
        ? 0
        : settings.shiprocket.useLiveRatesAtCheckout
          ? liveFee
          : baseFee;

      const etdText = chosen?.estimatedDays
        ? `${chosen.estimatedDays} days${chosen.etd ? ` (by ${chosen.etd})` : ""}`
        : settings.dispatchDays;

      return {
        serviceable: true,
        source: "shiprocket",
        shippingFee,
        freeShippingApplied,
        freeThreshold: settings.freeThreshold,
        estimatedDelivery: etdText,
        courierId: chosen?.courierId,
        courierName: chosen?.name,
        codAvailable: sr.couriers.some((c) => c.codAvailable),
        weightKg: pkg.weightKg,
        packageMetrics: pkg,
        couriers: sr.couriers,
      };
    } catch (err) {
      console.warn("Shiprocket serviceability lookup failed, using store rules:", err);
    }
  }

  return {
    serviceable: true,
    source: "store_rules",
    shippingFee: freeShippingApplied
      ? 0
      : (baseFee ?? staticShippingFee(params.subtotal, params.state)),
    freeShippingApplied,
    freeThreshold: settings.freeThreshold,
    estimatedDelivery: settings.dispatchDays,
    codAvailable: true,
    weightKg: pkg.weightKg,
    packageMetrics: pkg,
  };
}
