"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Play } from "lucide-react";
import type { StoryVideo } from "@storefront/_lib/server/content";

export function HomeStoryPreview({ video }: { video: StoryVideo | null }) {
  const [playing, setPlaying] = useState(false);

  if (!video) {
    return (
      <Link href="/our-story" className="group relative block min-h-72 lg:min-h-[440px]">
        <Image
          src="/images/story-hero.webp"
          alt="Traditional wooden chekku oil press filled with sesame seeds"
          fill
          sizes="(min-width:1024px) 40vw, 100vw"
          className="object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" aria-hidden />
        <span className="absolute bottom-6 left-6 flex items-center gap-3 rounded-xl bg-black/45 p-3 pr-5 text-white backdrop-blur-sm">
          <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white">
            <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden />
          </span>
          <span>
            <span className="block font-semibold">Discover Our Story</span>
            <span className="text-xs text-white/85">How we bring nature&apos;s goodness to your home</span>
          </span>
        </span>
      </Link>
    );
  }

  const poster = video.posterUrl || "/images/story-hero.webp";

  return (
    <div className="relative min-h-72 bg-forest-950 lg:min-h-[440px]">
      {playing ? (
        <video
          src={video.videoUrl}
          poster={poster}
          controls
          autoPlay
          playsInline
          className="h-full min-h-72 w-full object-cover lg:min-h-[440px]"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play story video: ${video.title}`}
          className="group relative block h-full min-h-72 w-full text-left lg:min-h-[440px]"
        >
          <Image
            src={poster}
            alt={video.title}
            fill
            sizes="(min-width:1024px) 40vw, 100vw"
            unoptimized={poster.startsWith("data:") || poster.startsWith("http")}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
          <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent" aria-hidden />
          <span className="absolute bottom-6 left-6 right-6 flex items-center gap-3 rounded-xl bg-black/50 p-3 pr-5 text-white backdrop-blur-sm">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white transition group-hover:scale-105">
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{video.title}</span>
              <span className="block truncate text-xs text-white/85">
                {video.description || "How we bring nature's goodness to your home"}
              </span>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
