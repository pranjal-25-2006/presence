"use client";
import { useEffect, useRef, useState } from "react";

/** Renders slide HTML at full size (1080 wide) in an iframe and scales it to fit, so the preview matches the export. */
export default function SlidePreview({ html, w, h, label }: { html: string; w: number; h: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / w));
    ro.observe(el);
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-xl border border-line" style={{ aspectRatio: `${w} / ${h}` }}>
      <iframe title={label} srcDoc={html} sandbox="allow-same-origin" tabIndex={-1}
        style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, pointerEvents: "none" }} />
    </div>
  );
}
