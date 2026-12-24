import React, { useEffect, useState } from "react";

const FALLBACK_SILHOUETTE = "/players/default-silhouette.png";

/**
 * Always renders player photos with `object-cover object-top` so faces are never cropped,
 * and gracefully falls back to the local silhouette PNG on any broken URL.
 */
export function PlayerPhoto({ src, alt, className = "", accentColor = null }) {
  const [imgSrc, setImgSrc] = useState(src || FALLBACK_SILHOUETTE);

  useEffect(() => {
    setImgSrc(src || FALLBACK_SILHOUETTE);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden bg-stadium-900 ${className}`}
      style={
        accentColor
          ? {
              boxShadow: `inset 0 0 0 1px ${accentColor}55, 0 12px 32px -12px ${accentColor}40`,
            }
          : undefined
      }
    >
      <img
        src={imgSrc}
        alt={alt || "IPL player"}
        loading="eager"
        onError={() => {
          if (imgSrc !== FALLBACK_SILHOUETTE) {
            setImgSrc(FALLBACK_SILHOUETTE);
          }
        }}
        className="h-full w-full object-cover object-top transition-opacity duration-300"
      />
    </div>
  );
}
