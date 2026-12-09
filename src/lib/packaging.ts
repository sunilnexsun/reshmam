export interface PackagingItemInput {
  size?: string;
  variant_label?: string;
  qty?: number;
  quantity?: number;
}

export interface PackageMetrics {
  weightKg: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  boxes: number;
}

export interface PackageDefaults {
  weightKg?: number;
  lengthCm?: number;
  breadthCm?: number;
  heightCm?: number;
}

function parseRawMeasure(sizeLabel?: string): { value: number; unit: string } | null {
  const raw = String(sizeLabel || "").trim().toLowerCase();
  const match = raw.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|ltr)\b/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, unit: match[2] };
}

/**
 * Single-unit bottle/pack weight in kg from size labels such as "500 ml", "1 L", "5 L", "50 kg", "250 g".
 * Based on physical bottle + oil weights (500 ml = 0.5 kg bottle, 1 L = 1.1 kg bottle).
 */
export function parseUnitWeightKg(sizeLabel?: string): number {
  const m = parseRawMeasure(sizeLabel);
  if (!m) return 0.5;
  if (m.unit === "kg") return m.value;
  if (m.unit === "g") return m.value / 1000;
  if (m.unit === "ml") {
    if (m.value >= 450 && m.value <= 550) return 0.5;
    return Math.round((m.value / 1000) * 1.05 * 1000) / 1000;
  }
  if (m.unit === "l" || m.unit === "ltr") {
    if (m.value >= 0.9 && m.value <= 1.1) return 1.1;
    return Math.round(m.value * 1.1 * 1000) / 1000;
  }
  return 0.5;
}

/**
 * Estimates packed carton weight (kg), box dimensions (cm), and number of boxes from order/cart items.
 * Matches RESHMAM's exact packaging chart:
 * - 1 × 500 ml            -> 0.6 kg  (20 × 15 × 12 cm, 1 box)
 * - 2 × 500 ml            -> 1.2 kg  (20 × 15 × 12 cm, 1 box)
 * - 1 × 1 L               -> 1.2 kg  (20 × 15 × 12 cm, 1 box)
 * - 2 × 1 L               -> 2.5 kg  (25 × 18 × 30 cm, 1 box)
 * - 2 × 500 ml + 2 × 1 L  -> 3.5 kg  (25 × 20 × 30 cm, 1 box)
 */
export function estimatePackageMetrics(
  items: PackagingItemInput[] = [],
  defaults?: PackageDefaults,
): PackageMetrics {
  let small500Count = 0;
  let litre1Count = 0;
  let otherKg = 0;
  let totalUnits = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.round(Number(item.qty ?? item.quantity ?? 1) || 1));
    totalUnits += qty;
    const m = parseRawMeasure(item.size || item.variant_label);
    if (m && m.unit === "ml" && m.value >= 450 && m.value <= 550) {
      small500Count += qty;
    } else if (
      m &&
      ((m.unit === "l" || m.unit === "ltr") && m.value >= 0.9 && m.value <= 1.1) ||
      (m && m.unit === "ml" && m.value >= 950 && m.value <= 1050)
    ) {
      litre1Count += qty;
    } else {
      otherKg += parseUnitWeightKg(item.size || item.variant_label) * qty;
    }
  }

  if (totalUnits === 0) {
    return {
      weightKg: Math.max(0.25, Number(defaults?.weightKg || 1)),
      lengthCm: Math.max(10, Number(defaults?.lengthCm || 20)),
      breadthCm: Math.max(10, Number(defaults?.breadthCm || 15)),
      heightCm: Math.max(5, Number(defaults?.heightCm || 12)),
      boxes: 1,
    };
  }

  if (otherKg === 0) {
    if (small500Count === 1 && litre1Count === 0) {
      return { weightKg: 0.6, lengthCm: 20, breadthCm: 15, heightCm: 12, boxes: 1 };
    }
    if (small500Count === 2 && litre1Count === 0) {
      return { weightKg: 1.2, lengthCm: 20, breadthCm: 15, heightCm: 12, boxes: 1 };
    }
    if (small500Count === 0 && litre1Count === 1) {
      return { weightKg: 1.2, lengthCm: 20, breadthCm: 15, heightCm: 12, boxes: 1 };
    }
    if (small500Count === 0 && litre1Count === 2) {
      return { weightKg: 2.5, lengthCm: 25, breadthCm: 18, heightCm: 30, boxes: 1 };
    }
    if (small500Count === 2 && litre1Count === 2) {
      return { weightKg: 3.5, lengthCm: 25, breadthCm: 20, heightCm: 30, boxes: 1 };
    }
  }

  const rawWeight = small500Count * 0.55 + litre1Count * 1.15 + otherKg + 0.2;
  const weightKg = Math.max(0.5, Math.round(rawWeight * 100) / 100);

  if (weightKg <= 1.3 && litre1Count <= 1 && otherKg <= 1.2) {
    return { weightKg, lengthCm: 20, breadthCm: 15, heightCm: 12, boxes: 1 };
  }
  if (weightKg <= 2.6 && small500Count === 0 && litre1Count <= 2) {
    return { weightKg, lengthCm: 25, breadthCm: 18, heightCm: 30, boxes: 1 };
  }
  return {
    weightKg,
    lengthCm: Math.max(25, Number(defaults?.lengthCm || 25)),
    breadthCm: Math.max(20, Number(defaults?.breadthCm || 20)),
    heightCm: Math.max(30, Number(defaults?.heightCm || 30)),
    boxes: 1,
  };
}
