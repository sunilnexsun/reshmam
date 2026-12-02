import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminBucket } from "@/lib/firebase-admin";
import { requireStaff } from "@/lib/staff-auth";
import { canAccess } from "@/lib/staff-permissions";

const ALLOWED_PREFIXES = new Map([
  ["products", "products"],
  ["categories", "categories"],
  ["brands", "brands"],
  ["banners", "banners"],
  ["storyvideos", "storyVideos"],
  ["marketplaces", "marketplaces"],
  ["blogs", "blogs"],
  ["testimonials", "testimonials"],
  ["avatars", "avatars"],
]);

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const ALLOWED_VIDEO_MIME = new Set([
  "video/mp4",
  "video/webm",
]);

const VIDEO_ENABLED_PREFIXES = new Set(["banners", "storyVideos"]);
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // Matches storage.rules 2 MB image limit
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // Matches storage.rules 50 MB video limit
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

export async function POST(req: Request) {
  const ctx = await requireStaff(req);
  if (ctx instanceof Response) return ctx;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const rawKey = String(formData.get("pathPrefix") || "products").trim().toLowerCase();
    const prefix = ALLOWED_PREFIXES.get(rawKey);

    if (!prefix) {
      return NextResponse.json({ ok: false, error: `Invalid upload path: ${rawKey}` }, { status: 400, headers: NO_STORE });
    }

    if (
      prefix !== "avatars" &&
      !canAccess({ role: ctx.staff.role, roles: ctx.roles, col: prefix, op: "write" })
    ) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403, headers: NO_STORE });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Media file is required" }, { status: 400, headers: NO_STORE });
    }

    const isImage = ALLOWED_IMAGE_MIME.has(file.type);
    const isVideo = VIDEO_ENABLED_PREFIXES.has(prefix) && ALLOWED_VIDEO_MIME.has(file.type);

    if (!isImage && !isVideo) {
      const msg = VIDEO_ENABLED_PREFIXES.has(prefix)
        ? "Unsupported file type. Upload JPG, PNG, WebP, GIF, MP4, or WebM."
        : "Unsupported image type. Please upload JPG, PNG, WebP, or GIF.";
      return NextResponse.json({ ok: false, error: msg }, { status: 400, headers: NO_STORE });
    }

    const maxBytes = isVideo ? MAX_VIDEO_SIZE_BYTES : MAX_IMAGE_SIZE_BYTES;
    if (file.size > maxBytes) {
      const limitLabel = isVideo ? "50 MB" : "2 MB";
      return NextResponse.json(
        { ok: false, error: `File "${file.name}" exceeds the ${limitLabel} size limit.` },
        { status: 400, headers: NO_STORE }
      );
    }

    const cleanName = (file.name || (isVideo ? "video.mp4" : "image.webp")).replace(/[^a-zA-Z0-9._-]/g, "_");
    const uniqueId = randomUUID().slice(0, 8);
    const objectPath = `${prefix}/${Date.now()}_${uniqueId}_${cleanName}`;
    const token = randomUUID();
    const buffer = Buffer.from(await file.arrayBuffer());

    const bucket = adminBucket();
    const fileRef = bucket.file(objectPath);
    await fileRef.save(buffer, {
      resumable: false,
      metadata: {
        contentType: file.type,
        metadata: {
          firebaseStorageDownloadTokens: token,
          uploadedBy: ctx.uid,
          uploadedAt: new Date().toISOString(),
        },
      },
    });

    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
      objectPath
    )}?alt=media&token=${token}`;

    return NextResponse.json({ ok: true, url, path: objectPath }, { headers: NO_STORE });
  } catch (err) {
    console.error("[Admin Upload API] error:", err);
    const message = err instanceof Error ? err.message : "Failed to upload image to Firebase Storage";
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_STORE });
  }
}
