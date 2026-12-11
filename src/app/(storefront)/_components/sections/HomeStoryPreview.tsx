"use client";

import Image from "next/image";
import Link from "next/link";
import { Play } from "lucide-react";
import type { StoryVideo } from "@storefront/_lib/server/content";
import { firstFrameSrc } from "@storefront/_lib/video-preview";

export function HomeStoryPreview({ video }: { video: StoryVideo | null }) {
  if (!video || !video.videoUrl) {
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

  const isEmbed = /youtube\.com\/embed|player\.vimeo\.com/.test(video.videoUrl);

  return (
    <div className="relative min-h-72 overflow-hidden bg-forest-950 lg:min-h-[440px]">
      {isEmbed ? (
        <iframe
          src={video.videoUrl}
          title={video.title || "Home Page – Our Story"}
          className="h-full min-h-72 w-full lg:min-h-[440px]"
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <video
          src={video.posterUrl ? video.videoUrl : firstFrameSrc(video.videoUrl)}
          poster={video.posterUrl}
          controls
          playsInline
          preload="metadata"
          aria-label={video.title || "Home Page – Our Story"}
          className="h-full min-h-72 w-full object-cover lg:min-h-[440px]"
        >
          Your browser does not support embedded video.
        </video>
      )}
    </div>
  );
}
