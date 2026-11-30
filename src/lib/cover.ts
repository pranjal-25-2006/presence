// Covers and thumbnails for edited videos: a clean frame from the video (no captions) with the hook
// title in the brand's fonts and accent. Rendered with the same headless browser as carousels.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { Kit } from "@/lib/brain";
import { FALLBACK_FONTS, FONT_LINK } from "@/lib/slides";

const run = promisify(execFile);

export const COVER_SIZE: Record<string, { w: number; h: number; label: string }> = {
  "9:16": { w: 1080, h: 1920, label: "Reels / Shorts cover" },
  "4:5": { w: 1080, h: 1350, label: "LinkedIn / Instagram cover" },
  "1:1": { w: 1080, h: 1080, label: "Square cover" },
  "16:9": { w: 1280, h: 720, label: "YouTube thumbnail" },
};

/** A frame at `t` seconds, cropped to fill w×h, as a JPEG data URI. Uses the source (no burned-in captions) when it still exists. */
export async function frameDataUri(file: string, t: number, w: number, h: number) {
  const out = path.join(path.dirname(file), `.cover-${process.pid}-${Date.now()}.jpg`);
  try {
    await run("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(2), "-i", file, "-frames:v", "1",
      "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},eq=contrast=1.05:saturation=1.08`, "-q:v", "3", out], { timeout: 60000 });
    return `data:image/jpeg;base64,${fs.readFileSync(out).toString("base64")}`;
  } finally {
    fs.rmSync(out, { force: true });
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function coverHtml(opts: { frame: string; title: string; kit: Kit; aspect: string; headshot?: string }) {
  const { w, h } = COVER_SIZE[opts.aspect] ?? COVER_SIZE["9:16"];
  const k = opts.kit;
  const wide = w > h;
  const head = k.font === "serif" ? `'Instrument Serif', Georgia,${FALLBACK_FONTS},serif` : k.font === "sans" ? `'Inter Tight', Arial,${FALLBACK_FONTS},sans-serif` : `'Anton', Impact,${FALLBACK_FONTS},sans-serif`;
  const upper = k.font === "condensed";
  const words = opts.title.trim().split(/\s+/);
  // last word (or two for long titles) in the accent colour
  const split = Math.max(1, words.length - (words.length > 5 ? 2 : 1));
  const titleHtml = `${esc(words.slice(0, split).join(" "))} <span style="color:${k.accent}">${esc(words.slice(split).join(" "))}</span>`;
  const len = opts.title.length;
  const size = Math.round((wide ? 118 : 200) * Math.max(0.55, Math.min(1, Math.sqrt(22 / Math.max(1, len)))));
  return `<!doctype html><html><head><meta charset="utf-8">${FONT_LINK}<style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;overflow:hidden;background:#000;font-family:'Inter Tight',Arial,${FALLBACK_FONTS},sans-serif}
.bg{position:absolute;inset:0;background:url(${opts.frame}) center/cover}
.shade{position:absolute;inset:0;background:${wide
    ? "linear-gradient(90deg,rgba(0,0,0,.86) 0%,rgba(0,0,0,.55) 45%,rgba(0,0,0,0) 75%)"
    : "linear-gradient(180deg,rgba(0,0,0,0) 35%,rgba(0,0,0,.78) 72%,rgba(0,0,0,.92) 100%)"}}
.box{position:absolute;${wide ? `left:64px;top:50%;transform:translateY(-50%);width:${Math.round(w * 0.58)}px` : `left:72px;right:72px;bottom:${Math.round(h * 0.12)}px`}}
.t{font-family:${head};font-size:${size}px;line-height:.95;color:#fff;${upper ? "text-transform:uppercase;" : "letter-spacing:-.02em;"}text-shadow:0 6px 30px rgba(0,0,0,.45)}
.who{margin-top:${wide ? 26 : 36}px;display:flex;align-items:center;gap:16px;color:rgba(255,255,255,.85);font-size:${wide ? 26 : 34}px;font-weight:600}
.who img{width:${wide ? 54 : 70}px;height:${wide ? 54 : 70}px;border-radius:50%;object-fit:cover;border:3px solid ${k.accent}}
.bar{width:${wide ? 90 : 120}px;height:${wide ? 10 : 12}px;background:${k.accent};border-radius:6px;margin-bottom:${wide ? 22 : 30}px}
</style></head><body><div class="bg"></div><div class="shade"></div>
<div class="box"><div class="bar"></div><div class="t">${titleHtml}</div>
<div class="who">${opts.headshot ? `<img src="${opts.headshot}">` : ""}<span>${esc(k.name || "")}${k.handle ? ` · ${esc(k.handle)}` : ""}</span></div></div>
</body></html>`;
}
