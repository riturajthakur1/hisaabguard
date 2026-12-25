"use client";

import Image from "next/image";
import type { ParentPersona } from "@/lib/papapay-types";

interface PersonaAvatarProps {
  persona: ParentPersona;
  speaking?: boolean;
  listening?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  variant?: "circle" | "arch";
  className?: string;
}

const AVATAR_FILES: Record<ParentPersona, { idle: string; speaking: string; alt: string }> = {
  strict_dad: {
    idle: "/avatars/dad-idle.jpg",
    speaking: "/avatars/dad-speaking.jpg",
    alt: "Strict Indian Dad",
  },
  caring_mom: {
    idle: "/avatars/mom-idle.jpg",
    speaking: "/avatars/mom-speaking.jpg",
    alt: "Caring Indian Mom",
  },
  baniya_uncle: {
    idle: "/avatars/uncle-idle.jpg",
    // Falls back gracefully to idle until uncle-speaking.jpg is added
    speaking: "/avatars/uncle-idle.jpg",
    alt: "Marwari Baniya Uncle",
  },
};

const SIZE_CLASSES = {
  sm: "size-6",
  md: "size-10",
  lg: "size-28",
  xl: "size-36",
} as const;

const RING_COLOR: Record<ParentPersona, string> = {
  strict_dad: "ring-[#c1ccf5]",
  caring_mom: "ring-[#b1205f]/40",
  baniya_uncle: "ring-[#febf2b]/70",
};

const PULSE_COLOR: Record<ParentPersona, string> = {
  strict_dad: "border-[#5365b8]",
  caring_mom: "border-[#b1205f]",
  baniya_uncle: "border-[#9e5f0a]",
};

export default function PersonaAvatar({
  persona,
  speaking = false,
  listening = false,
  size = "lg",
  variant = "circle",
  className = "",
}: PersonaAvatarProps) {
  const meta = AVATAR_FILES[persona];
  const hasSeparateSpeaking = meta.speaking !== meta.idle;
  const shapeClass = variant === "arch" ? "pp-gateway-arch" : "rounded-full";
  const px = size === "xl" ? 144 : size === "lg" ? 112 : size === "md" ? 40 : 24;
  const isIdleHero = variant === "arch" && !speaking && !listening && (size === "lg" || size === "xl");

  return (
    <div
      className={`relative inline-flex items-center justify-center ${SIZE_CLASSES[size]} ${
        isIdleHero ? "pp-float" : ""
      } ${className}`}
    >
      {(speaking || listening) && (size === "lg" || size === "xl") && (
        <>
          <span
            aria-hidden="true"
            className={`hg-rec-ring absolute -inset-2 border-2 ${shapeClass} ${
              listening ? "border-[#293a18]" : PULSE_COLOR[persona]
            }`}
          />
          <span
            aria-hidden="true"
            className={`hg-rec-ring hg-rec-ring-delay absolute -inset-2 border ${shapeClass} ${
              listening ? "border-[#293a18]/70" : PULSE_COLOR[persona]
            }`}
          />
        </>
      )}

      <div
        className={`relative h-full w-full overflow-hidden bg-white shadow-[0_12px_32px_-12px_rgba(24,24,27,0.22)] ring-2 transition-[box-shadow,transform,border-color] duration-300 ${shapeClass} ${
          listening
            ? "ring-[#293a18]"
            : speaking
              ? `${RING_COLOR[persona]} pp-speaking`
              : "ring-line"
        }`}
      >
        <Image
          src={meta.idle}
          alt={meta.alt}
          width={px}
          height={px}
          priority={size === "lg" || size === "xl"}
          className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
            speaking && hasSeparateSpeaking ? "opacity-0" : "opacity-100"
          }`}
        />
        {hasSeparateSpeaking && (
          <Image
            src={meta.speaking}
            alt={meta.alt}
            width={px}
            height={px}
            priority={size === "lg" || size === "xl"}
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
              speaking ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
      </div>
    </div>
  );
}
