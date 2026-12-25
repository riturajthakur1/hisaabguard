interface PakkaLoonLogoProps {
  size?: number;
  className?: string;
  label?: string;
}

/**
 * PakkaLoon geometric logomark ("The Questioning Gateway").
 * Constructed on a strict 40×40 symmetry grid inspired by Indian mandala
 * geometry and cusped gateway arches:
 *  - Four interlocking orbital loops form a balanced lotus-portal silhouette
 *  - Crisp diamond negative-space dot at center evokes "?" ("Pakka loon?")
 * Strictly monochrome via currentColor — no gradients or shadows inside mark.
 */
export default function PakkaLoonLogo({
  size = 24,
  className = "",
  label = "PakkaLoon",
}: PakkaLoonLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      className={className}
    >
      {/* Four interlocking geometric gateway-petal loops */}
      <circle cx="20" cy="11.5" r="7.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="28.5" cy="20" r="7.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="20" cy="28.5" r="7.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="11.5" cy="20" r="7.5" stroke="currentColor" strokeWidth="2.4" />
      {/* Center diamond seal — the pause dot of "Pakka loon?" */}
      <rect
        x="17.2"
        y="17.2"
        width="5.6"
        height="5.6"
        rx="1.2"
        transform="rotate(45 20 20)"
        fill="currentColor"
      />
    </svg>
  );
}
