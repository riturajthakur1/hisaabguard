import Image from "next/image";

interface PakkaLoonLogoProps {
  size?: number;
  className?: string;
  label?: string;
}

/**
 * PakkaLoon official logomark (generated with Nano Banana).
 * Symmetrical cusped jharokha gateway arch framing a 3-bar voice soundwave
 * and threshold diamond dot ("Stop & ask before you pay").
 * Uses mix-blend-multiply so the #FFFFFF plate disappears seamlessly on
 * both pure-white and light neutral surfaces.
 */
export default function PakkaLoonLogo({
  size = 24,
  className = "",
  label = "PakkaLoon",
}: PakkaLoonLogoProps) {
  return (
    <Image
      src="/pakkaloon-logo.jpg"
      alt={label}
      width={size}
      height={size}
      priority
      className={`shrink-0 object-contain mix-blend-multiply ${className}`}
    />
  );
}
