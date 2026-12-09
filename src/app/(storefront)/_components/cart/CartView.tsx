"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, MapPin, Minus, Package, Plus, ShoppingBag, Trash2, Truck } from "lucide-react";
import { useCartLines } from "./useCartLines";
import { cart } from "@storefront/_lib/store";
import { formatINR, shippingFee } from "@storefront/_lib/pricing";
import { site } from "@storefront/_lib/site";
import { variantImage } from "@storefront/_lib/products";
import { estimatePackageMetrics, type PackageMetrics } from "@/lib/packaging";
import { ButtonLink, cn } from "@storefront/_components/ui/primitives";
import { toast } from "@storefront/_components/ui/Toaster";
import { useCustomer } from "@storefront/_lib/customer-auth";
import { useSignInDialog } from "@storefront/_components/account/SignInDialogProvider";

export type CourierOptionView = {
  courierId: number;
  name: string;
  freightCharge: number;
  codCharges: number;
  totalCharge: number;
  estimatedDays: string;
  etd: string;
  isSurface: boolean;
  codAvailable: boolean;
};

export function OrderSummary({
  subtotal,
  state,
  discount = 0,
  couponCode,
  shippingOverride,
  shippingEta,
  courierName,
  freeThreshold,
  packageMetrics,
  children,
}: {
  subtotal: number;
  state?: string;
  discount?: number;
  couponCode?: string;
  shippingOverride?: number;
  shippingEta?: string;
  courierName?: string;
  freeThreshold?: number;
  packageMetrics?: PackageMetrics;
  children?: React.ReactNode;
}) {
  const threshold = freeThreshold ?? site.shipping.freeThreshold;
  const freeEligible = subtotal >= threshold && subtotal > 0;
  const shipping = freeEligible ? 0 : (shippingOverride ?? shippingFee(subtotal, state));
  const remaining = threshold - subtotal;
  const total = Math.max(0, subtotal - discount + shipping);
  return (
    <aside aria-label="Order summary" className="h-fit rounded-xl border border-beige-300/80 bg-white p-6 shadow-card lg:sticky lg:top-28">
      <h2 className="font-serif text-2xl font-bold text-forest-800">Order Summary</h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-ink-soft">Subtotal</dt>
          <dd className="font-medium">{formatINR(subtotal)}</dd>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-leaf-600 font-medium">
            <dt>Coupon {couponCode ? `(${couponCode})` : ""}</dt>
            <dd>−{formatINR(discount)}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-ink-soft">
            Delivery{state ? ` (${state})` : freeEligible ? " (Free)" : ""}
          </dt>
          <dd className="font-medium">{shipping === 0 ? "Free" : formatINR(shipping)}</dd>
        </div>
        {shippingEta && (
          <div className="flex justify-between text-xs text-ink-soft">
            <dt>Estimated delivery</dt>
            <dd className="text-right font-medium text-forest-900">
              {shippingEta}{courierName ? ` · ${courierName}` : ""}
            </dd>
          </div>
        )}
        {packageMetrics && (
          <div className="flex justify-between gap-2 text-xs text-ink-soft">
            <dt className="inline-flex items-center gap-1">
              <Package className="h-3.5 w-3.5 shrink-0" aria-hidden /> Parcel
            </dt>
            <dd className="text-right">
              {packageMetrics.weightKg.toFixed(2).replace(/\.00$/, "")} kg · {packageMetrics.lengthCm}×{packageMetrics.breadthCm}×{packageMetrics.heightCm} cm ({packageMetrics.boxes} box)
            </dd>
          </div>
        )}
        <div className="flex justify-between border-t border-beige-300 pt-3 text-base">
          <dt className="font-semibold">Total</dt>
          <dd className="font-bold">{formatINR(total)}</dd>
        </div>
      </dl>
      {remaining > 0 && subtotal > 0 ? (
        <p className="mt-3 rounded-md bg-leaf-100 px-3 py-2 text-xs text-forest-900">
          Add {formatINR(remaining)} more for free delivery on orders of {formatINR(threshold)}+.
        </p>
      ) : freeEligible ? (
        <p className="mt-3 rounded-md bg-leaf-100 px-3 py-2 text-xs font-medium text-forest-900">
          Free delivery applied on your order of {formatINR(threshold)}+.
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-soft">
        Prices include taxes. Final delivery charges are confirmed by PIN code at checkout.
      </p>
      {children}
    </aside>
  );
}

export function CartView() {
  const { lines, subtotal } = useCartLines();
  const { user, loading } = useCustomer();
  const { open: openSignIn } = useSignInDialog();
  const [pinInput, setPinInput] = useState("");
  const [checkingPin, setCheckingPin] = useState(false);
  const [selectedCourierId, setSelectedCourierId] = useState<number | null>(null);
  const [pinQuote, setPinQuote] = useState<{
    checkedPin: string;
    serviceable?: boolean;
    shippingFee?: number;
    freeThreshold?: number;
    freeShippingApplied?: boolean;
    estimatedDelivery?: string;
    courierId?: number;
    courierName?: string;
    couriers?: CourierOptionView[];
    error?: string;
  } | null>(null);

  const packageMetrics = useMemo(
    () => estimatePackageMetrics(lines.map((l) => ({ variant_label: l.variant.label, quantity: l.quantity }))),
    [lines],
  );

  const activeCourier = useMemo(() => {
    const list = pinQuote?.couriers || [];
    if (!list.length) return null;
    const chosenId = selectedCourierId ?? pinQuote?.courierId;
    return (chosenId ? list.find((c) => c.courierId === chosenId) : null) || list[0];
  }, [pinQuote, selectedCourierId]);

  const activeFee = pinQuote?.serviceable
    ? pinQuote.freeShippingApplied
      ? 0
      : (activeCourier?.totalCharge ?? pinQuote.shippingFee)
    : undefined;
  const activeEta = activeCourier?.estimatedDays
    ? `${activeCourier.estimatedDays} days${activeCourier.etd ? ` (by ${activeCourier.etd})` : ""}`
    : pinQuote?.estimatedDelivery;

  async function checkPinDelivery(e?: React.FormEvent) {
    e?.preventDefault();
    const clean = pinInput.replace(/\D/g, "").slice(0, 6);
    if (!/^[1-9]\d{5}$/.test(clean)) {
      setPinQuote({ checkedPin: clean, error: "Enter a valid 6-digit Indian PIN code." });
      return;
    }
    setCheckingPin(true);
    try {
      const res = await fetch("/api/shipping/serviceability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pincode: clean,
          subtotal,
          cod: false,
          items: lines.map((l) => ({ variant_label: l.variant.label, quantity: l.quantity })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.quote) {
        const q = data.quote;
        setPinQuote({ checkedPin: clean, ...q });
        const defId = q.courierId || q.couriers?.[0]?.courierId || null;
        setSelectedCourierId(defId);
        try {
          sessionStorage.setItem("reshmam_pin", clean);
          if (defId) sessionStorage.setItem("reshmam_courier", String(defId));
        } catch {
          // Ignore storage error
        }
      } else {
        setPinQuote({ checkedPin: clean, error: data.error || "Could not check delivery for this PIN code." });
      }
    } catch {
      setPinQuote({ checkedPin: clean, error: "Could not reach delivery calculator. Please try again." });
    } finally {
      setCheckingPin(false);
    }
  }

  if (!loading && !user && !lines.length) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-beige-300 bg-white/70 p-10 text-center">
        <ShoppingBag className="mx-auto h-12 w-12 text-leaf-600" aria-hidden />
        <h2 className="mt-4 font-serif text-2xl font-bold text-forest-800">Log in to view your cart</h2>
        <p className="mt-2 text-ink-soft">
          Sign in to your Reshmam account to add products and sync your cart across devices.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => openSignIn("login")}
            className="inline-flex min-h-12 items-center justify-center rounded-md bg-forest-800 px-6 font-semibold text-white hover:bg-forest-950"
          >
            Log In / Sign Up
          </button>
          <ButtonLink href="/products" variant="outline">
            Shop Our Oils
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (!lines.length) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-beige-300 bg-white/70 p-10 text-center">
        <ShoppingBag className="mx-auto h-12 w-12 text-leaf-600" aria-hidden />
        <h2 className="mt-4 font-serif text-2xl font-bold text-forest-800">Your cart is empty</h2>
        <p className="mt-2 text-ink-soft">Browse our cold pressed oils and add your favourites.</p>
        <ButtonLink href="/products" className="mt-6">
          Shop Our Oils
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div>
        <ul className="divide-y divide-beige-300 rounded-xl border border-beige-300/80 bg-white">
          {lines.map(({ product, variant, quantity, lineTotal, variantId }) => (
            <li key={variantId} className="flex gap-3 p-4 sm:gap-4 sm:p-5">
              <Link href={`/products/${product.slug}`} className="shrink-0">
                <Image src={variantImage(product, variant)} alt={`${product.imageAlt}, ${variant.label}`} width={120} height={84} className={product.imageFit === "contain" ? "h-16 w-16 rounded-lg bg-white object-contain sm:h-20 sm:w-28" : "h-16 w-16 rounded-lg object-cover sm:h-20 sm:w-28"} />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-sans text-base font-semibold text-forest-900">
                    <Link href={`/products/${product.slug}`} className="hover:underline">
                      {product.name}
                    </Link>
                  </h3>
                  <p className="text-sm text-ink-soft">
                    Size: {variant.label} · {formatINR(variant.price)} each
                  </p>
                  {variant.stock < quantity && (
                    <p className="text-xs font-medium text-red-700">Only {variant.stock} available</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                  <div className="inline-flex items-center rounded-md border border-beige-300">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${product.shortName} ${variant.label}`}
                      onClick={() => cart.setQuantity(variantId, quantity - 1)}
                      className="inline-flex h-9 w-9 items-center justify-center sm:h-10 sm:w-10 text-forest-800"
                    >
                      <Minus className="h-4 w-4" aria-hidden />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold" aria-live="polite">
                      <span className="sr-only">Quantity </span>
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${product.shortName} ${variant.label}`}
                      disabled={quantity >= Math.min(50, variant.stock)}
                      onClick={() => cart.setQuantity(variantId, quantity + 1)}
                      className="inline-flex h-9 w-9 items-center justify-center sm:h-10 sm:w-10 text-forest-800 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <p className="ml-auto text-right font-semibold sm:ml-0 sm:w-20">{formatINR(lineTotal)}</p>
                  <button
                    type="button"
                    aria-label={`Remove ${product.shortName} ${variant.label} from cart`}
                    onClick={() => cart.remove(variantId)}
                    className="inline-flex h-9 w-9 items-center justify-center sm:h-10 sm:w-10 rounded-full text-ink-soft hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-between text-sm">
          <Link href="/products" className="font-semibold text-forest-800 hover:underline">
            ← Continue shopping
          </Link>
          <button type="button" onClick={() => cart.clear()} className="text-ink-soft hover:text-red-700 hover:underline">
            Clear cart
          </button>
        </div>
      </div>
      <OrderSummary
        subtotal={subtotal}
        shippingOverride={activeFee}
        shippingEta={activeEta}
        courierName={activeCourier?.name || pinQuote?.courierName}
        freeThreshold={pinQuote?.freeThreshold}
        packageMetrics={packageMetrics}
      >
        <div className="mt-4 border-t border-beige-300 pt-4">
          <label htmlFor="cart-pincode" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-forest-800">
            <MapPin className="h-3.5 w-3.5" aria-hidden /> Check Delivery by PIN Code
          </label>
          <form onSubmit={checkPinDelivery} className="mt-2 flex gap-2">
            <input
              id="cart-pincode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => {
                const clean = e.target.value.replace(/\D/g, "").slice(0, 6);
                setPinInput(clean);
                if (clean.length < 6 && pinQuote) setPinQuote(null);
              }}
              placeholder="Enter 6-digit PIN"
              className="min-w-0 flex-1 rounded-md border border-beige-300 bg-white px-3 py-2 text-sm focus:border-forest-800 focus:outline-none"
            />
            <button
              type="submit"
              disabled={checkingPin}
              className="inline-flex items-center gap-1 rounded-md bg-forest-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-forest-950 disabled:opacity-50"
            >
              {checkingPin ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Check"}
            </button>
          </form>

          {pinQuote?.error && (
            <p role="alert" className="mt-2 text-xs font-medium text-red-700">{pinQuote.error}</p>
          )}
          {pinQuote && !pinQuote.error && pinQuote.serviceable === false && (
            <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700">
              <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Delivery unavailable for PIN {pinQuote.checkedPin}.
            </p>
          )}
          {pinQuote && !pinQuote.error && pinQuote.serviceable && (
            <div className="mt-2.5 space-y-2">
              {pinQuote.couriers && pinQuote.couriers.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                    Delivery Options for PIN {pinQuote.checkedPin} ({pinQuote.couriers.length})
                  </p>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                    {pinQuote.couriers.map((c) => {
                      const chosen = activeCourier?.courierId === c.courierId;
                      return (
                        <label
                          key={c.courierId}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition",
                            chosen ? "border-forest-800 bg-leaf-100/60" : "border-beige-300 bg-white hover:bg-beige-100/40",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="radio"
                              name="cartCourier"
                              checked={chosen}
                              onChange={() => {
                                setSelectedCourierId(c.courierId);
                                try { sessionStorage.setItem("reshmam_courier", String(c.courierId)); } catch {}
                              }}
                              className="accent-forest-800"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-forest-900">{c.name}</span>
                              <span className="text-[11px] text-ink-soft">
                                {c.estimatedDays ? `${c.estimatedDays} days` : "Standard"}{c.etd ? ` · by ${c.etd}` : ""}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 font-bold text-forest-900">
                            {pinQuote.freeShippingApplied ? (
                              <span className="text-leaf-700">Free</span>
                            ) : (
                              formatINR(c.totalCharge)
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="flex items-start gap-1.5 text-xs font-medium text-forest-800">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf-600" aria-hidden />
                  <span>
                    Deliverable to {pinQuote.checkedPin} · {pinQuote.freeShippingApplied ? "Free delivery" : formatINR(pinQuote.shippingFee || 0)}
                    {pinQuote.estimatedDelivery ? ` · ${pinQuote.estimatedDelivery}` : ""}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
        {!loading && !user ? (
          <button
            type="button"
            onClick={() => {
              toast.error("Please log in to purchase products.");
              openSignIn("login");
            }}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-md bg-forest-800 px-6 font-semibold text-white hover:bg-forest-950"
          >
            Log In to Checkout
          </button>
        ) : (
          <ButtonLink href="/checkout" className="mt-5 w-full">
            Proceed to Checkout
          </ButtonLink>
        )}
      </OrderSummary>
    </div>
  );
}
