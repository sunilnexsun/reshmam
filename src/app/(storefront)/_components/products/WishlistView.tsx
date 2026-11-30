"use client";

import { useEffect, useState } from "react";
import { Heart, Loader2, LogIn } from "lucide-react";
import type { Product } from "@storefront/_lib/products";
import { useWishlist } from "@storefront/_lib/store";
import { useCustomer } from "@storefront/_lib/customer-auth";
import { useSignInDialog } from "@storefront/_components/account/SignInDialogProvider";
import { ProductGrid } from "./ProductCatalog";
import { ButtonLink } from "@storefront/_components/ui/primitives";

export function WishlistView() {
  const slugs = useWishlist();
  const { user, loading: authLoading } = useCustomer();
  const { open: openSignIn } = useSignInDialog();
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    fetch("/api/products")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && Array.isArray(d.products)) {
          setAllProducts(d.products);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingProducts(false));
  }, []);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-beige-300 bg-white/70 p-10 text-center">
        <Heart className="mx-auto h-12 w-12 text-rust" aria-hidden />
        <h2 className="mt-4 font-serif text-2xl font-bold text-forest-800">Log in to view your wishlist</h2>
        <p className="mt-2 text-ink-soft">
          Your saved favourites are synced with your Reshmam account across all your devices.
        </p>
        <button
          type="button"
          onClick={() => openSignIn("login")}
          className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-forest-800 px-6 font-semibold text-white hover:bg-forest-950"
        >
          <LogIn className="h-4 w-4" aria-hidden /> Log In / Sign Up
        </button>
      </div>
    );
  }

  if (authLoading || loadingProducts) {
    return (
      <p className="flex items-center justify-center gap-2 py-12 text-ink-soft">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading your wishlist…
      </p>
    );
  }

  const saved = allProducts.filter((p) => slugs.includes(p.slug) || (p.id && slugs.includes(p.id)));

  if (!saved.length) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-beige-300 bg-white/70 p-10 text-center">
        <Heart className="mx-auto h-12 w-12 text-rust" aria-hidden />
        <h2 className="mt-4 font-serif text-2xl font-bold text-forest-800">No saved products yet</h2>
        <p className="mt-2 text-ink-soft">Tap the heart on any product to save it here.</p>
        <ButtonLink href="/products" className="mt-6">
          Browse Products
        </ButtonLink>
      </div>
    );
  }
  return <ProductGrid products={saved} />;
}
