import { useBrandName } from "../opendesigns/_shared/brand";
import { cn } from "@/lib/utils";
import type { SVGProps } from "react";

/**
 * The mark's letters: a W and an A on one shared stroke, parted by a slit. The same paths as `public/logo.svg` and
 * `brand/mark-*.svg` (see brand/README.md).
 */
const LETTERS_PATH =
  "M0.83 1.95A1.4 1.4 0 0 1 2.12 0L12.65 0A1.4 1.4 0 0 1 13.94 0.85L33.13 46.05A1.4 1.4 0 0 1 31.84 48L21.3 48A1.4 1.4 0 0 1 20.01 47.15ZM40.39 0.85A1.4 1.4 0 0 1 41.68 0L52.21 0A1.4 1.4 0 0 1 53.5 1.95L34.32 47.15A1.4 1.4 0 0 1 33.03 48L22.49 48A1.4 1.4 0 0 1 21.2 46.05ZM41.58 1.95A1.4 1.4 0 0 1 42.86 0L53.4 0A1.4 1.4 0 0 1 54.69 0.85L70.33 37.69A1.4 1.4 0 0 1 70.33 38.78L66.78 47.15A1.4 1.4 0 0 1 65.49 48L62.05 48A1.4 1.4 0 0 1 60.76 47.15ZM82.41 9.22A1.4 1.4 0 0 1 82.41 10.31L66.78 47.15A1.4 1.4 0 0 1 65.49 48L63.24 48A1.4 1.4 0 0 1 61.95 46.05L78.71 6.57A1.4 1.4 0 0 1 81.29 6.57ZM89.43 0.85A1.4 1.4 0 0 1 90.72 0L92.96 0A1.4 1.4 0 0 1 94.25 1.95L75.07 47.15A1.4 1.4 0 0 1 73.78 48L71.53 48A1.4 1.4 0 0 1 70.24 46.05ZM82.33 1.95A1.4 1.4 0 0 1 83.61 0L94.15 0A1.4 1.4 0 0 1 95.44 0.85L114.63 46.05A1.4 1.4 0 0 1 113.34 48L102.8 48A1.4 1.4 0 0 1 101.51 47.15ZM79.9 28.69A1.4 1.4 0 0 1 81.19 27.84L95.39 27.84A1.4 1.4 0 0 1 96.68 28.69L99.31 34.89A1.4 1.4 0 0 1 98.02 36.84L78.56 36.84A1.4 1.4 0 0 1 77.27 34.89Z";
/** The agent cursor's arrow (the path core draws), leaning on the A's leg across the same slit. */
const CURSOR_PATH =
  "M111.51 23.1L134.16 32.25c1.2 0.45 1.2 2.1 0 2.55l-9.45 3.75l-3.75 9.45c-0.45 1.2 -2.1 1.2 -2.55 0L108.96 25.65c-0.45 -1.35 1.2 -3 2.55 -2.55Z";

export const BrandMark = ({ className, ...props }: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 135.07 48.91" width="50" height="18" aria-hidden="true" className={cn("brand-mark", className)} {...props}>
    <path d={LETTERS_PATH} />
    <path className="brand-cursor" d={CURSOR_PATH} />
  </svg>
);

export const OpenDesignsLogo = ({
  className,
  name,
}: {
  className?: string;
  name?: string;
}) => {
  const liveName = useBrandName();
  return (
    // The mark beside the wordmark: W, A, and the cursor the library draws on a page.
    <span className={cn("brand inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <BrandMark />
      <span className="brand-name">{name ?? liveName}</span>
    </span>
  );
};
