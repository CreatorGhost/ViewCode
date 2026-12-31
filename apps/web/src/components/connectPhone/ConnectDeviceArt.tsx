import type { ReactNode, SVGProps } from "react";

/** The pictures on the Connect device tiles. Drawn in `currentColor` so the theme colours them. */
function DeviceArt({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 56"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {children}
    </svg>
  );
}

function Laptop() {
  return (
    <>
      <rect x="14" y="6" width="46" height="30" rx="3.5" />
      <path d="M6 42h62l-4 6H10z" fill="currentColor" stroke="none" opacity={0.9} />
    </>
  );
}

export function PhoneArt(props: SVGProps<SVGSVGElement>) {
  return (
    <DeviceArt {...props}>
      <rect x="26" y="4" width="22" height="46" rx="5" />
      <rect x="33" y="43" width="8" height="2" rx="1" fill="currentColor" stroke="none" />
    </DeviceArt>
  );
}

/** A laptop you go into: Another computer. */
export function JoinComputerArt(props: SVGProps<SVGSVGElement>) {
  return (
    <DeviceArt {...props}>
      <Laptop />
      <path d="M30 21h14m-5-5 5 5-5 5" strokeWidth={2.2} />
    </DeviceArt>
  );
}

/** A laptop that broadcasts: This computer. */
export function ShareComputerArt(props: SVGProps<SVGSVGElement>) {
  return (
    <DeviceArt {...props}>
      <Laptop />
      <path d="M31 26a8 8 0 0 1 12 0M27.5 22a13 13 0 0 1 19 0" />
      <circle cx="37" cy="29.5" r="1.8" fill="currentColor" stroke="none" />
    </DeviceArt>
  );
}
