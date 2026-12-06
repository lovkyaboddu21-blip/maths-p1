import React, { useId } from 'react';

export default function BrandMark({ className = 'w-8 h-8' }) {
  const uid = useId().replace(/:/g, '');
  const darkGradId = `mv-slate-${uid}`;
  const prismGradId = `mv-prism-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={darkGradId} x1="6" y1="7" x2="16" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={prismGradId} x1="16" y1="8" x2="26" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>

      {/* Porcelain Liquid Glass Squircle Container */}
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="9.5"
        fill="#FFFFFF"
        fillOpacity="0.92"
        stroke="#0F172A"
        strokeOpacity="0.08"
        strokeWidth="1"
      />

      {/* Left Slate Wing */}
      <path
        d="M7 23.5V9.8C7 8.7 8.3 8.15 9.1 8.95L15.65 15.5V20.5L10.7 15.55V23.5H7Z"
        fill={`url(#${darkGradId})`}
      />

      {/* Right Refractive Violet Wing */}
      <path
        d="M25 23.5V9.8C25 8.7 23.7 8.15 22.9 8.95L16.35 15.5V20.5L21.3 15.55V23.5H25Z"
        fill={`url(#${prismGradId})`}
      />

      {/* Subtle Optical Split Dot Above Center Vertex */}
      <circle cx="16" cy="9.6" r="1.45" fill="#7C3AED" />
    </svg>
  );
}
