import "server-only";
import { getDocData } from "@storefront/_lib/server/firestore-store";

export interface DynamicPaymentSettings {
  cashfreeEnabled: boolean;
  codEnabled: boolean;
  codMaxOrder: number;
}

const DEFAULTS: DynamicPaymentSettings = {
  cashfreeEnabled: true,
  codEnabled: true,
  codMaxOrder: 5000,
};

export async function getDynamicPaymentSettings(): Promise<DynamicPaymentSettings> {
  try {
    const snap = await getDocData("configs", "settings");
    if (!snap.exists || !snap.data) return DEFAULTS;
    const raw = (snap.data.payment as Record<string, unknown>) || {};
    const parsedMax = Number(raw.codMaxOrder);
    return {
      cashfreeEnabled: raw.cashfreeEnabled !== false,
      codEnabled: raw.codEnabled !== false,
      codMaxOrder: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULTS.codMaxOrder,
    };
  } catch {
    return DEFAULTS;
  }
}
