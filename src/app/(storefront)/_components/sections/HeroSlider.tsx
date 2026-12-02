"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { HeroSlide } from "@storefront/_lib/server/content";

export function HeroSlider({ slides }: { slides: HeroSlide[] }) {
  const banner = slides[0];
  if (!banner || !banner.image) return null;

  const href = (banner.link || "/products").trim() || "/products";
  const isExternal = /^https?:\/\//i.test(href);
  const isDefaultArtwork = banner.image === "/images/home-banner.webp" || banner.useDefaultButton;

  const content = (
    <div className="relative">
      <Image
        src={banner.image}
        alt={banner.title || "RESHMAM hero banner"}
        width={1600}
        height={666}
        priority
        sizes="100vw"
        unoptimized={banner.image.startsWith("data:") || banner.image.startsWith("http")}
        className="h-auto w-full"
      />
      {isDefaultArtwork && (
        // The built-in artwork banner leaves clear space under its icon row for the CTA button.
        <div className="pointer-events-none absolute left-[32.3%] top-[78%] origin-top -translate-x-1/2 scale-[0.45] sm:scale-[0.65] md:scale-[0.8] lg:scale-100">
          <span className="inline-flex min-h-11 items-center gap-2 rounded-md bg-forest-800 px-6 text-sm font-semibold text-white shadow-md transition group-hover:bg-forest-950">
            Shop Our Oils <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
        </div>
      )}
    </div>
  );

  return (
    <section aria-label={banner.title || "Hero banner"} className="relative overflow-hidden bg-cream">
      <div className="sr-only">
        {banner.eyebrow && <p>{banner.eyebrow}</p>}
        <h1>{banner.title || "Tradition in Every Drop"}</h1>
        {banner.subtitle && <p>{banner.subtitle}</p>}
      </div>
      {isExternal ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={banner.title || "Explore products"}
          className="group block cursor-pointer"
        >
          {content}
        </a>
      ) : (
        <Link href={href} aria-label={banner.title || "Explore products"} className="group block cursor-pointer">
          {content}
        </Link>
      )}
    </section>
  );
}
