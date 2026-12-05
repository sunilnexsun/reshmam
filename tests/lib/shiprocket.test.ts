import { describe, expect, it, vi } from "vitest";
import {
  clearShiprocketTokenCache,
  estimatePackageMetrics,
  mapShiprocketStatus,
  parseUnitWeightKg,
} from "@/lib/shiprocket";
import { stepIndex, statusLabel } from "@storefront/_lib/order-status";
import { toOrderView } from "@storefront/_lib/order-view";

vi.mock("server-only", () => ({}));

describe("Shiprocket helpers", () => {
  it("parses package weight from bottle/bag size labels", () => {
    expect(parseUnitWeightKg("500 ml")).toBeCloseTo(0.525);
    expect(parseUnitWeightKg("1 L")).toBeCloseTo(1.05);
    expect(parseUnitWeightKg("5 L")).toBeCloseTo(5.25);
    expect(parseUnitWeightKg("50 kg")).toBe(50);
    expect(parseUnitWeightKg("250 g")).toBe(0.25);
    expect(parseUnitWeightKg("Combo Pack")).toBe(0.5);
  });

  it("estimates total shipment weight and dimensions from order items", () => {
    const pkg = estimatePackageMetrics([
      { size: "1 L", qty: 2 },
      { size: "500 ml", qty: 1 },
    ]);
    expect(pkg.weightKg).toBeCloseTo(2.63, 2);
    expect(pkg.lengthCm).toBeGreaterThanOrEqual(18);
    expect(pkg.heightCm).toBeGreaterThanOrEqual(12);
  });

  it("maps Shiprocket tracking statuses cleanly", () => {
    expect(mapShiprocketStatus("PICKED UP")).toBe("Shipped");
    expect(mapShiprocketStatus("In Transit")).toBe("Shipped");
    expect(mapShiprocketStatus("Out for Delivery")).toBe("Shipped");
    expect(mapShiprocketStatus("DELIVERED")).toBe("Delivered");
    expect(mapShiprocketStatus("RTO Delivered")).toBe("Returned");
    expect(mapShiprocketStatus("CANCELED")).toBe("Cancelled");
    expect(mapShiprocketStatus("NEW")).toBeNull();
    clearShiprocketTokenCache();
  });
});

describe("Storefront order tracking mapping", () => {
  it("handles both uppercase admin statuses and snake_case statuses", () => {
    expect(stepIndex("Pending")).toBe(0);
    expect(stepIndex("Processing")).toBe(1);
    expect(stepIndex("Shipped")).toBe(3);
    expect(stepIndex("Out for Delivery")).toBe(4);
    expect(stepIndex("Delivered")).toBe(5);
    expect(statusLabel("Delivered")).toBe("Delivered");
    expect(statusLabel("Cancelled")).toBe("Cancelled");
  });

  it("includes Shiprocket courier and AWB scans in OrderView", () => {
    const view = toOrderView({
      number: "RSH-10001",
      status: "Shipped",
      courier: "Delhivery Surface",
      trackingNumber: "DLV123456789",
      shiprocket: {
        awbCode: "DLV123456789",
        courierName: "Delhivery Surface",
        etd: "2026-12-08",
        trackUrl: "https://shiprocket.co/tracking/DLV123456789",
        scans: [{ date: "2026-12-04 18:00", status: "IN TRANSIT", activity: "Bagged at Madurai Hub", location: "Madurai" }],
      },
      items: [{ name: "Gingelly Oil", size: "1 L", qty: 1, total: 600 }],
    });
    expect(view.courier).toBe("Delhivery Surface");
    expect(view.trackingNumber).toBe("DLV123456789");
    expect(view.trackingUrl).toBe("https://shiprocket.co/tracking/DLV123456789");
    expect(view.shiprocket?.scans).toHaveLength(1);
  });
});
