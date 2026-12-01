"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

// Soft tints that read on white and on the dark cards.
const PALETTE = [
  "bg-[#e9f7c4] text-[#3d5500]",
  "bg-[#dcebfa] text-[#16446e]",
  "bg-[#f8dcea] text-[#6e1745]",
  "bg-[#fbe6cc] text-[#6b3c05]",
  "bg-[#d6f3e6] text-[#0f553a]",
  "bg-[#e7ddfa] text-[#3f2470]",
];

function paletteFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0]!;
}

interface AvatarProps {
  name: string;
  /** Photo URL; initials show when it's missing or fails to load. */
  src?: string | null;
  /** Stable seed for the initials colour (e.g. the record ID). Defaults to the name. */
  seed?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZES = {
  xs: { box: "size-6 text-[10px]", px: 24 },
  sm: { box: "size-8 text-xs", px: 32 },
  md: { box: "size-10 text-sm", px: 40 },
  lg: { box: "size-12 text-base", px: 48 },
};

/** Photo or initials. Decorative: the name is always shown as text next to it. */
export function Avatar({ name, src, seed, size = "md", className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showPhoto = Boolean(src) && failedSrc !== src;
  const { box, px } = SIZES[size];

  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium select-none",
        showPhoto ? "bg-surface-3" : paletteFor(seed ?? name),
        box,
        className,
      )}
    >
      {showPhoto ? (
        <Image
          src={src!}
          alt=""
          width={px}
          height={px}
          // Already small (160px WebP); also lets backend URLs work without remotePatterns.
          unoptimized
          className="size-full object-cover"
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
