import "server-only";
import { cacheLife } from "next/cache";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { parseBlogContent, sanitizeBlogHtml, type BlogPost, type BlogSection } from "../blog";

export type Testimonial = {
  id: string;
  name: string;
  rating: number;
  quote: string;
  product?: string;
  avatar?: string;
  order?: number;
};

export type HeroSlide = {
  id: string;
  mediaType: "image" | "video";
  image: string;
  videoUrl?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  ctaLabel?: string;
  link?: string;
  showOverlay?: boolean;
  useDefaultButton?: boolean;
  order: number;
};

export type StoryVideoSlot = "home-story" | "story-process" | "story-main";

export type StoryVideo = {
  id: string;
  slot: StoryVideoSlot;
  title: string;
  description?: string;
  videoUrl: string;
  posterUrl?: string;
  order: number;
};

export type MarketplaceItem = {
  id?: string;
  name: string;
  url: string;
  logo: string | null;
  width?: number;
  label?: string;
  order?: number;
};

// Cache lifetime for the Firestore content fetchers below. Keep this at
// "minutes" (like the catalogue fetchers), not "seconds": the built-in cache
// handler drops entries once `revalidate` passes, and the "seconds" profile's
// 1s revalidate let entries vanish between the cache-warming and final
// prerender passes on slow CI runners. That made `next build` fail at random
// with "Unexpected cache miss after cache warming phase" (/blog, /testimonials)
// and "A "use cache" function took too long" (/blog/[slug]). Admin edits still
// show up immediately because the admin API calls revalidatePath for these
// routes.
const DEFAULT_BLOG_IMAGE = "/images/blog-hero.webp";

function normalizeBlogImage(raw: unknown): string {
  const src = String(raw || "").trim();
  if (!src || src.startsWith("/images/blog/")) return DEFAULT_BLOG_IMAGE;
  return src;
}

function normalizeBody(rawBody: unknown, rawContent: unknown, excerpt: string): BlogSection[] {
  if (Array.isArray(rawBody) && rawBody.length > 0) {
    return rawBody
      .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
      .map((s) => ({
        ...(typeof s.heading === "string" && s.heading.trim() ? { heading: s.heading.trim() } : {}),
        ...(Array.isArray(s.paragraphs) && s.paragraphs.length
          ? { paragraphs: s.paragraphs.map(String).filter(Boolean) }
          : {}),
        ...(Array.isArray(s.list) && s.list.length
          ? { list: s.list.map(String).filter(Boolean) }
          : {}),
      }))
      .filter((s) => s.heading || s.paragraphs?.length || s.list?.length);
  }
  const parsed = parseBlogContent(String(rawContent || excerpt || ""));
  if (parsed.length > 0) return parsed;
  return excerpt ? [{ paragraphs: [excerpt] }] : [];
}

/**
 * Fetches published blog articles directly from Firestore (`blogs` collection).
 * Draft/Inactive articles are excluded from storefront rendering.
 */
export async function fetchDynamicBlogs(): Promise<BlogPost[]> {
  "use cache";
  cacheLife("minutes");
  try {
    const snap = await getDocs(collection(db, "blogs"));
    const items: BlogPost[] = [];

    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {};
      const status = String(d.status || "Published").toLowerCase();
      if (status !== "published") continue;

      const title = String(d.title || "").trim();
      if (!title) continue;

      const slug = String(d.slug || docSnap.id).trim();
      const excerpt = String(d.excerpt || "").trim();
      const dateRaw = String(d.date || d.createdAt || new Date().toISOString().slice(0, 10));
      const date = dateRaw.length >= 10 ? dateRaw.slice(0, 10) : dateRaw;

      const tags = Array.isArray(d.tags)
        ? d.tags.map((t) => String(t || "").trim()).filter(Boolean)
        : [];
      const rawHtml = typeof d.htmlContent === "string" ? sanitizeBlogHtml(d.htmlContent) : "";
      const seoObj = d.seo && typeof d.seo === "object" ? (d.seo as Record<string, unknown>) : null;

      items.push({
        slug,
        title,
        category: String(d.category || "Oil Education"),
        ...(tags.length ? { tags } : {}),
        date,
        excerpt,
        image: normalizeBlogImage(d.image || d.coverImage),
        imageAlt: String(d.imageAlt || title),
        author: d.author ? String(d.author) : undefined,
        ...(rawHtml ? { htmlContent: rawHtml } : {}),
        body: normalizeBody(d.body, d.content, excerpt),
        ...(seoObj
          ? {
              seo: {
                metaTitle: seoObj.metaTitle ? String(seoObj.metaTitle) : undefined,
                metaDescription: seoObj.metaDescription ? String(seoObj.metaDescription) : undefined,
                focusKeyword: seoObj.focusKeyword ? String(seoObj.focusKeyword) : undefined,
              },
            }
          : {}),
        sample: d.sample === true ? true : undefined,
      });
    }

    return items.sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    console.error("[Storefront] fetchDynamicBlogs error:", err);
    return [];
  }
}

export async function fetchDynamicBlogBySlug(slug: string): Promise<BlogPost | null> {
  "use cache";
  cacheLife("minutes");
  const all = await fetchDynamicBlogs();
  return all.find((p) => p.slug === slug) || null;
}

/**
 * Fetches active customer testimonials from Firestore (`testimonials` collection).
 */
export async function fetchDynamicTestimonials(): Promise<Testimonial[]> {
  "use cache";
  cacheLife("minutes");
  try {
    const snap = await getDocs(collection(db, "testimonials"));
    const items: Testimonial[] = [];

    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {};
      const status = String(d.status || "Active").toLowerCase();
      if (status !== "active") continue;

      const quote = String(d.quote || d.text || "").trim();
      if (!quote) continue;

      const ratingNum = Number(d.rating ?? 5);
      const rating = Number.isFinite(ratingNum) ? Math.min(5, Math.max(1, Math.round(ratingNum))) : 5;
      const orderNum = Number(d.order ?? 99);

      items.push({
        id: docSnap.id,
        name: String(d.name || "Customer").trim(),
        rating,
        quote,
        product: d.product ? String(d.product).trim() : undefined,
        avatar: d.avatar ? String(d.avatar).trim() : undefined,
        order: Number.isFinite(orderNum) ? orderNum : 99,
      });
    }

    return items.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  } catch (err) {
    console.error("[Storefront] fetchDynamicTestimonials error:", err);
    return [];
  }
}

/**
 * Fetches active Home Hero slides (images and/or videos) from Firestore (`banners` collection).
 */
export async function fetchDynamicHeroBanners(): Promise<HeroSlide[]> {
  "use cache";
  cacheLife("minutes");
  try {
    const snap = await getDocs(collection(db, "banners"));
    const items: HeroSlide[] = [];

    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {};
      const status = String(d.status || "Active").toLowerCase();
      if (status !== "active") continue;

      const position = String(d.position || "Home – Hero").trim();
      if (position && position !== "Home – Hero") continue;

      const videoUrl = String(d.videoUrl || "").trim();
      const mediaType: "image" | "video" = d.mediaType === "video" && videoUrl ? "video" : "image";
      const image = String(d.image || "").trim();

      if (mediaType === "image" && !image) continue;
      if (mediaType === "video" && !videoUrl) continue;

      const orderNum = Number(d.order ?? 99);
      items.push({
        id: docSnap.id,
        mediaType,
        image,
        ...(videoUrl ? { videoUrl } : {}),
        ...(d.eyebrow ? { eyebrow: String(d.eyebrow).trim() } : {}),
        title: String(d.title || "RESHMAM").trim(),
        ...(d.subtitle ? { subtitle: String(d.subtitle).trim() } : {}),
        ...(d.ctaLabel ? { ctaLabel: String(d.ctaLabel).trim() } : {}),
        ...(d.link ? { link: String(d.link).trim() } : {}),
        showOverlay: d.showOverlay !== false,
        useDefaultButton: d.useDefaultButton === true,
        order: Number.isFinite(orderNum) ? orderNum : 99,
      });
    }

    return items.sort((a, b) => a.order - b.order);
  } catch (err) {
    console.error("[Storefront] fetchDynamicHeroBanners error:", err);
    return [];
  }
}

export type DynamicStoryVideos = {
  homeStory: StoryVideo | null;
  storyProcess: StoryVideo | null;
  storyMain: StoryVideo | null;
};

function resolveStorySlot(rawSlot: unknown, order: number): StoryVideoSlot {
  if (rawSlot === "home-story" || rawSlot === "story-process" || rawSlot === "story-main") return rawSlot;
  if (order === 2) return "story-process";
  if (order === 3) return "story-main";
  return "home-story";
}

/**
 * Fetches active Our Story videos mapped to their 3 placements:
 * home-story (Home Page), story-process (Our Process), and story-main (Our Story).
 */
export async function fetchDynamicStoryVideos(): Promise<DynamicStoryVideos> {
  "use cache";
  cacheLife("minutes");
  const out: DynamicStoryVideos = { homeStory: null, storyProcess: null, storyMain: null };
  try {
    const snap = await getDocs(collection(db, "storyVideos"));
    const items: StoryVideo[] = [];

    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {};
      const status = String(d.status || "Active").toLowerCase();
      if (status !== "active") continue;

      const videoUrl = String(d.videoUrl || "").trim();
      if (!videoUrl) continue;

      const orderNum = Number(d.order ?? 1);
      const order = Number.isFinite(orderNum) ? orderNum : 1;
      items.push({
        id: docSnap.id,
        slot: resolveStorySlot(d.slot, order),
        title: String(d.title || "Our Story").trim(),
        ...(d.description ? { description: String(d.description).trim() } : {}),
        videoUrl,
        ...(d.posterUrl ? { posterUrl: String(d.posterUrl).trim() } : {}),
        order,
      });
    }

    items.sort((a, b) => a.order - b.order);
    out.homeStory = items.find((v) => v.slot === "home-story") ?? null;
    out.storyProcess = items.find((v) => v.slot === "story-process") ?? null;
    out.storyMain = items.find((v) => v.slot === "story-main") ?? null;
    return out;
  } catch (err) {
    console.error("[Storefront] fetchDynamicStoryVideos error:", err);
    return out;
  }
}

/**
 * Fetches marketplaces from Firestore (`marketplaces` collection).
 * Returns `null` when the collection has no documents yet so callers can fall back to `site.marketplaces`.
 */
export async function fetchDynamicMarketplaces(): Promise<MarketplaceItem[] | null> {
  "use cache";
  cacheLife("minutes");
  try {
    const snap = await getDocs(collection(db, "marketplaces"));
    if (snap.empty) return null;

    const items: MarketplaceItem[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {};
      const status = String(d.status || "Active").toLowerCase();
      if (status !== "active") continue;

      const name = String(d.name || "").trim();
      if (!name) continue;

      const orderNum = Number(d.order ?? 99);
      const widthNum = Number(d.width ?? 120);
      items.push({
        id: docSnap.id,
        name,
        url: String(d.url || "#").trim() || "#",
        logo: d.logo ? String(d.logo).trim() : null,
        width: Number.isFinite(widthNum) && widthNum > 0 ? widthNum : 120,
        ...(d.label ? { label: String(d.label).trim() } : {}),
        order: Number.isFinite(orderNum) ? orderNum : 99,
      });
    }

    return items.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  } catch (err) {
    console.error("[Storefront] fetchDynamicMarketplaces error:", err);
    return null;
  }
}
