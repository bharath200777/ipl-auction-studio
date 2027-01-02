import React, { useEffect, useRef, useState } from "react";

const FALLBACK_SILHOUETTE = "/players/default-silhouette.png";

/**
 * Always renders player photos with `object-cover object-top` so faces are never cropped,
 * displays a GPU-only monochrome skeleton shimmer while loading, and gracefully falls back
 * to the local silhouette PNG on any broken URL.
 */
export function PlayerPhoto({ src, alt, className = "", accentColor = null, priority = false }) {
  const targetSrc = src || FALLBACK_SILHOUETTE;
  const imgRef = useRef(null);
  const [imgSrc, setImgSrc] = useState(targetSrc);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setImgSrc(targetSrc);
    // Avoid flashing the skeleton if the image is already cached/preloaded
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && el.getAttribute("src") === targetSrc) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [targetSrc]);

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
      {!loaded && <div className="photo-skeleton" aria-hidden="true" />}
      <img
        ref={imgRef}
        src={imgSrc}
        alt={alt || "IPL player"}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "low"}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (imgSrc !== FALLBACK_SILHOUETTE) {
            setImgSrc(FALLBACK_SILHOUETTE);
          }
          setLoaded(true);
        }}
        className={`relative h-full w-full object-cover object-top transition-opacity duration-200 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
