import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, rateLimit } from "@storefront/_lib/server/integrations";
import { quoteCheckoutShipping } from "@storefront/_lib/server/shipping";

const schema = z.object({
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit Indian PIN code"),
  state: z.string().trim().optional(),
  subtotal: z.coerce.number().min(0).default(0),
  cod: z.boolean().optional().default(false),
  courierId: z.coerce.number().int().positive().optional(),
  weightKg: z.coerce.number().positive().max(200).optional(),
  items: z
    .array(
      z.object({
        size: z.string().optional(),
        variant_label: z.string().optional(),
        qty: z.coerce.number().int().min(1).optional(),
        quantity: z.coerce.number().int().min(1).optional(),
      }),
    )
    .optional(),
});

/**
 * Checks PIN code deliverability, estimated delivery window, and live shipping rate
 * (via Shiprocket when configured, or store delivery rules as fallback).
 */
export async function POST(req: Request) {
  if (!rateLimit(`ship_check:${clientIp(req)}`, 40, 10 * 60 * 1000)) {
    return NextResponse.json({ ok: false, error: "Too many delivery checks. Please wait a minute." }, { status: 429 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid PIN code." },
      { status: 400 },
    );
  }

  try {
    const quote = await quoteCheckoutShipping(parsed.data);
    return NextResponse.json({ ok: true, quote });
  } catch (err) {
    console.error("[shipping/serviceability] error", err);
    return NextResponse.json({ ok: false, error: "Could not check delivery availability." }, { status: 500 });
  }
}
