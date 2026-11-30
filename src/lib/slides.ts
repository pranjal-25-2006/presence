// HTML/CSS templates for carousel slides and quote cards. The same HTML is shown in the editor
// (iframe) and rendered to PNG/PDF by a headless browser, so exports match the preview exactly.
import type { Kit } from "@/lib/brain";
import type { Slide } from "@/db/schema";

export const SLIDE_SIZE = { "4:5": { w: 1080, h: 1350 }, "1:1": { w: 1080, h: 1080 } } as const;
export type SlideAspect = keyof typeof SLIDE_SIZE;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nl = (s: string) => esc(s).replace(/\n/g, "<br>");

function lum(hex: string) {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Fallbacks for arrows, ticks, emoji and Hindi: the hosted site's built-in Chrome has almost no fonts of its own.
export const FALLBACK_FONTS = `'Noto Sans Devanagari','Noto Sans Math','Noto Sans Symbols 2','Noto Color Emoji'`;
export const FONT_LINK = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Anton&family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600;800&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+Math&family=Noto+Sans+Symbols+2&family=Noto+Color+Emoji&display=swap" rel="stylesheet">`;

function css(kit: Kit, w: number, h: number) {
  const dark = lum(kit.background) < 0.4;
  const fg = dark ? "#F4F4F6" : "#111114";
  const muted = dark ? "rgba(244,244,246,.62)" : "rgba(17,17,20,.6)";
  const accentFg = lum(kit.accent) > 0.45 ? "#0D0D10" : "#FFFFFF";
  const head = kit.font === "serif" ? `'Instrument Serif', Georgia,${FALLBACK_FONTS},serif` : kit.font === "sans" ? `'Inter Tight', Arial,${FALLBACK_FONTS},sans-serif` : `'Anton', Impact,${FALLBACK_FONTS},sans-serif`;
  const headCase = kit.font === "condensed" ? "uppercase" : "none";
  const headWeight = kit.font === "sans" ? 800 : 400;
  return `*{box-sizing:border-box;margin:0;padding:0}
html,body{background:${kit.background}}
.s{width:${w}px;height:${h}px;position:relative;overflow:hidden;background:${kit.background};color:${fg};font-family:'Inter Tight',Arial,${FALLBACK_FONTS},sans-serif;padding:96px 92px;display:flex;flex-direction:column;break-after:page;page-break-after:always}
.s:last-child{break-after:auto;page-break-after:auto}
.s::after{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 70% 50% at 85% 0%, ${kit.accent}22, transparent 70%)}
.k{font:600 26px/1 'Inter Tight',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:${kit.accent};margin-bottom:34px}
.t{font-family:${head};font-weight:${headWeight};text-transform:${headCase};line-height:.98;letter-spacing:${kit.font === "condensed" ? ".005em" : "-.02em"};font-size:${kit.font === "condensed" ? 104 : 96}px}
.t em,.t .a{color:${kit.accent};font-style:normal}
.b{font-size:40px;line-height:1.32;color:${muted};margin-top:36px;max-width:880px}
.foot{position:absolute;left:92px;right:92px;bottom:64px;display:flex;justify-content:space-between;align-items:center;font:500 24px/1 'Inter Tight',sans-serif;color:${muted};z-index:2}
.who{display:flex;align-items:center;gap:16px}
.av{width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid ${kit.accent}}
.dots{display:flex;gap:8px}.dots i{width:10px;height:10px;border-radius:50%;background:${muted};opacity:.5}.dots i.on{background:${kit.accent};opacity:1;width:28px;border-radius:6px}
.cover{justify-content:center}.cover .t{font-size:${kit.font === "condensed" ? 138 : 120}px}
.cover .b{color:${kit.accent};font-weight:600;font-size:34px}
.num{font-family:${head};font-size:220px;line-height:.8;color:${kit.accent};margin-bottom:40px}
.ba{display:grid;gap:28px;margin-top:48px}.ba div{border-radius:28px;padding:40px 44px;font-size:40px;line-height:1.3}
.ba .x{background:${dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.05)"};color:${muted}}.ba .y{background:${kit.accent};color:${accentFg}}
.ba b{display:block;font:700 22px/1 'Inter Tight';letter-spacing:.16em;text-transform:uppercase;margin-bottom:16px;opacity:.75}
.fw{margin-top:52px;display:grid;gap:22px;counter-reset:f}.fw div{display:flex;gap:28px;align-items:center;font-size:42px;line-height:1.2;padding:30px 36px;border-radius:24px;border:2px solid ${dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.12)"}}
.fw div::before{counter-increment:f;content:counter(f);flex:none;width:64px;height:64px;border-radius:50%;background:${kit.accent};color:${accentFg};font:800 32px/64px 'Inter Tight';text-align:center}
.q{justify-content:center}.q .mark{font-family:'Instrument Serif',serif;font-size:260px;line-height:.6;color:${kit.accent};height:120px}
.q .t{font-family:'Instrument Serif',Georgia,${FALLBACK_FONTS},serif;text-transform:none;font-size:92px;line-height:1.08;letter-spacing:-.01em}
.stat .big{font-family:${head};font-size:300px;line-height:.85;color:${kit.accent}}
.cta{justify-content:center;align-items:flex-start}.cta .ph{width:220px;height:220px;border-radius:50%;object-fit:cover;border:6px solid ${kit.accent};margin-bottom:56px}
.cta .pill{margin-top:52px;display:inline-block;background:${kit.accent};color:${accentFg};font:700 36px/1 'Inter Tight';padding:28px 44px;border-radius:999px}
.card{justify-content:flex-end;padding-bottom:180px}.card .t{font-family:'Instrument Serif',Georgia,${FALLBACK_FONTS},serif;text-transform:none;font-size:96px;line-height:1.06}
.card .ph{position:absolute;top:92px;left:92px;width:150px;height:150px;border-radius:50%;object-fit:cover;border:5px solid ${kit.accent}}
.big1{justify-content:center}.big1 .t{font-size:${kit.font === "condensed" ? 150 : 128}px}
.logo{height:44px;width:auto}`;
}

type Opts = { headshot?: string; logo?: string; aspect?: SlideAspect };

function footer(kit: Kit, i: number, total: number, o: Opts, showWho = true) {
  const dots = total > 1 ? `<div class="dots">${Array.from({ length: Math.min(total, 12) }, (_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>` : "";
  const who = showWho ? `<div class="who">${o.headshot ? `<img class="av" src="${o.headshot}">` : ""}<span>${esc(kit.name || "")}${kit.handle ? ` · ${esc(kit.handle)}` : ""}</span></div>` : "<div></div>";
  return `<div class="foot">${who}${o.logo ? `<img class="logo" src="${o.logo}">` : dots}</div>`;
}

/** Shrink long titles so they always fit the slide. */
function fit(text: string, base: number) {
  const len = text.replace(/\*\*/g, "").length;
  return Math.round(base * Math.max(0.5, Math.min(1, Math.sqrt(28 / Math.max(1, len)))));
}

/** Wrap **word** in the accent colour. */
const accent = (s: string) => nl(s).replace(/\*\*(.+?)\*\*/g, '<span class="a">$1</span>');

export function slideBody(s: Slide, i: number, total: number, kit: Kit, o: Opts): string {
  const k = s.kicker ? `<div class="k">${esc(s.kicker)}</div>` : "";
  const cond = kit.font === "condensed";
  const fs = (base: number) => `style="font-size:${fit(s.title, base)}px"`;
  switch (s.layout) {
    case "cover":
      return `<section class="s cover">${k}<h1 class="t" ${fs(cond ? 138 : 120)}>${accent(s.title)}</h1>${s.body ? `<p class="b">${nl(s.body)}</p>` : ""}${footer(kit, i, total, o)}</section>`;
    case "beforeafter": {
      const [bef, aft] = s.body.split("||").map((x) => x.trim().replace(/^(before|after):\s*/i, ""));
      return `<section class="s">${k}<h2 class="t" ${fs(cond ? 96 : 88)}>${accent(s.title)}</h2><div class="ba"><div class="x"><b>Before</b>${nl(bef ?? "")}</div><div class="y"><b>After</b>${nl(aft ?? "")}</div></div>${footer(kit, i, total, o)}</section>`;
    }
    case "framework": {
      const steps = s.body.split("||").map((x) => x.trim()).filter(Boolean);
      return `<section class="s">${k}<h2 class="t" ${fs(cond ? 96 : 88)}>${accent(s.title)}</h2><div class="fw">${steps.map((x) => `<div>${nl(x)}</div>`).join("")}</div>${footer(kit, i, total, o)}</section>`;
    }
    case "quote":
      return `<section class="s q">${k}<div class="mark">“</div><h2 class="t" ${fs(110)}>${accent(s.title)}</h2>${s.body ? `<p class="b">${nl(s.body)}</p>` : ""}${footer(kit, i, total, o)}</section>`;
    case "stat":
      return `<section class="s stat">${k}<div class="big">${esc(s.title)}</div><p class="b">${nl(s.body)}</p>${footer(kit, i, total, o)}</section>`;
    case "cta":
      return `<section class="s cta">${o.headshot ? `<img class="ph" src="${o.headshot}">` : ""}${k}<h2 class="t" ${fs(cond ? 104 : 96)}>${accent(s.title)}</h2>${s.body ? `<p class="b">${nl(s.body)}</p>` : ""}${kit.handle ? `<span class="pill">Follow ${esc(kit.handle)}</span>` : ""}${footer(kit, i, total, o, false)}</section>`;
    default: {
      const num = /^\d{1,2}$/.test(s.kicker ?? "") ? `<div class="num">${esc(s.kicker!)}</div>` : k;
      return `<section class="s">${num}<h2 class="t" ${fs(cond ? 104 : 96)}>${accent(s.title)}</h2>${s.body ? `<p class="b">${nl(s.body)}</p>` : ""}${footer(kit, i, total, o)}</section>`;
    }
  }
}

export function quoteBody(q: { text: string; attribution?: string; layout?: "headshot" | "bigidea" }, kit: Kit, o: Opts) {
  const by = q.attribution || [kit.name, kit.title].filter(Boolean).join(", ");
  if (q.layout === "bigidea") {
    return `<section class="s big1"><h1 class="t" style="font-size:${fit(q.text, kit.font === "condensed" ? 170 : 140)}px">${accent(q.text)}</h1>${footer(kit, 0, 1, o)}</section>`;
  }
  return `<section class="s card">${o.headshot ? `<img class="ph" src="${o.headshot}">` : ""}<div class="mark" style="font-family:'Instrument Serif';font-size:200px;line-height:.5;color:${kit.accent};height:90px">“</div><h1 class="t" style="font-size:${fit(q.text, 120)}px">${accent(q.text)}</h1><p class="b" style="margin-top:44px">${esc(by ? "— " + by : "")}</p>${footer(kit, 0, 1, { ...o, headshot: undefined }, !!kit.handle)}</section>`;
}

export function documentHtml(sections: string[], kit: Kit, aspect: SlideAspect = "4:5", fonts = true) {
  const { w, h } = SLIDE_SIZE[aspect];
  return `<!doctype html><html><head><meta charset="utf-8">${fonts ? FONT_LINK : ""}<style>${css(kit, w, h)}@page{size:${w}px ${h}px;margin:0}</style></head><body>${sections.join("")}</body></html>`;
}

export function deckHtml(slides: Slide[], kit: Kit, o: Opts) {
  return documentHtml(slides.map((s, i) => slideBody(s, i, slides.length, kit, o)), kit, o.aspect ?? "4:5");
}
