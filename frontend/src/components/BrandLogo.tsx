import React from "react";

interface BrandLogoProps {
  className?: string;
}

export default function BrandLogo({ className = "h-8 w-8" }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="probeSparkle" x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#DB2777" />
        </linearGradient>
      </defs>
      <path
        d="M20 4C20.9 13.4 26.6 19.1 36 20C26.6 20.9 20.9 26.6 20 36C19.1 26.6 13.4 20.9 4 20C13.4 19.1 19.1 13.4 20 4Z"
        fill="url(#probeSparkle)"
      />
    </svg>
  );
}
