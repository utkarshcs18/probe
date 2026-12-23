import React from "react";

interface BrandLogoProps {
  className?: string;
}

export default function BrandLogo({ className = "h-8 w-8" }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="orbitOuter" x1="10" y1="50" x2="52" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBCFE8" />
          <stop offset="50%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#DB2777" />
        </linearGradient>
        <linearGradient id="orbitInner" x1="14" y1="18" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#BE185D" />
          <stop offset="55%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#F9A8D4" />
        </linearGradient>
        <radialGradient id="orbGlow" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FBCFE8" />
          <stop offset="45%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#9D174D" />
        </radialGradient>
        <linearGradient id="centerStar" x1="24" y1="24" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#9D174D" />
        </linearGradient>
      </defs>

      {/* Outer tilted orbital ribbon */}
      <ellipse
        cx="31"
        cy="34"
        rx="22"
        ry="12"
        transform="rotate(-28 31 34)"
        stroke="url(#orbitOuter)"
        strokeWidth="5.5"
        fill="none"
      />
      {/* Inner crossing orbital ribbon */}
      <ellipse
        cx="31"
        cy="34"
        rx="16"
        ry="8.5"
        transform="rotate(24 31 34)"
        stroke="url(#orbitInner)"
        strokeWidth="3.5"
        fill="none"
        opacity="0.85"
      />

      {/* Center 4-point sparkle */}
      <path
        d="M31 23C31.7 28.8 34.2 31.3 40 32C34.2 32.7 31.7 35.2 31 41C30.3 35.2 27.8 32.7 22 32C27.8 31.3 30.3 28.8 31 23Z"
        fill="url(#centerStar)"
      />

      {/* Top-right floating orb */}
      <circle cx="51" cy="13" r="5.5" fill="url(#orbGlow)" />
    </svg>
  );
}
