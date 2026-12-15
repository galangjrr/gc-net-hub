"use client";

interface GcIconProps {
  src: string;
  size?: number;
  className?: string;
  title?: string;
}

/**
 * Renders crisp vector monochrome SVG icons from /gcnet/icons/ via CSS mask
 * so they inherit currentColor cleanly across Tokyo Light & Tokyo Night with zero jaggies.
 */
export default function GcIcon({ src, size = 18, className = "", title }: GcIconProps) {
  return (
    <span
      aria-hidden="true"
      title={title}
      className={`gc-icon-mask shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        WebkitMaskImage: `url("${src}")`,
        maskImage: `url("${src}")`,
      }}
    />
  );
}
