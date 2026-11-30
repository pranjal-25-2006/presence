import fs from "node:fs";
import type { Browser } from "playwright-core";
import { SLIDE_SIZE, type SlideAspect } from "@/lib/slides";

// Renders slide HTML to PNG/PDF with a headless browser. Uses an installed Edge or Chrome
// (no browser download needed); set BROWSER_PATH to point at a specific executable.
// On Vercel (no Chrome installed) it uses @sparticuz/chromium, a Chromium built for serverless.
const CANDIDATES = [
  process.env.BROWSER_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean) as string[];

const g = globalThis as unknown as { __presenceBrowser?: Promise<Browser> };

export function browserPath() {
  return CANDIDATES.find((p) => fs.existsSync(p));
}

/** True when exports can run here: a local Chrome/Edge, or the serverless Chromium on Vercel. */
export const rendererReady = () => !!browserPath() || serverless();
export const serverless = () => !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

async function launchOptions() {
  const executablePath = browserPath();
  if (executablePath) return { executablePath, headless: true };
  if (serverless()) {
    const chromium = (await import("@sparticuz/chromium")).default;
    return { executablePath: await chromium.executablePath(), args: chromium.args, headless: true };
  }
  throw new Error("Exporting images and PDFs isn't available on this server yet.");
}

async function browser() {
  if (!g.__presenceBrowser) {
    const opts = await launchOptions();
    // loaded at runtime, never bundled (it drives a real browser)
    const { chromium } = (await import(/* webpackIgnore: true */ "playwright-core")) as typeof import("playwright-core");
    g.__presenceBrowser = chromium.launch(opts);
    g.__presenceBrowser.catch(() => { g.__presenceBrowser = undefined; });
  }
  const b = await g.__presenceBrowser;
  if (!b.isConnected()) { g.__presenceBrowser = undefined; return browser(); }
  return b;
}

async function page(html: string, aspect: SlideAspect) {
  const { w, h } = SLIDE_SIZE[aspect];
  const ctx = await (await browser()).newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.setContent(html, { waitUntil: "networkidle", timeout: 30000 }).catch(() => p.setContent(html, { waitUntil: "load" }));
  await p.evaluate(() => document.fonts.ready);
  return { p, ctx };
}

/** One PNG per <section class="s">. */
export async function renderPngs(html: string, aspect: SlideAspect): Promise<Buffer[]> {
  const { p, ctx } = await page(html, aspect);
  try {
    const els = await p.$$("section.s");
    const out: Buffer[] = [];
    for (const el of els) out.push(Buffer.from(await el.screenshot({ type: "png" })));
    return out;
  } finally {
    await ctx.close();
  }
}

/** All sections as pages of one PDF (LinkedIn document posts). */
export async function renderPdf(html: string, aspect: SlideAspect): Promise<Buffer> {
  const { w, h } = SLIDE_SIZE[aspect];
  const { p, ctx } = await page(html, aspect);
  try {
    return Buffer.from(await p.pdf({ width: `${w}px`, height: `${h}px`, printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } }));
  } finally {
    await ctx.close();
  }
}

/** Any HTML at an exact size to one PNG (covers, thumbnails). */
export async function renderHtmlPng(html: string, w: number, h: number): Promise<Buffer> {
  const ctx = await (await browser()).newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  try {
    await p.setContent(html, { waitUntil: "networkidle", timeout: 30000 }).catch(() => p.setContent(html, { waitUntil: "load" }));
    await p.evaluate(() => document.fonts.ready);
    return Buffer.from(await p.screenshot({ type: "png", clip: { x: 0, y: 0, width: w, height: h } }));
  } finally {
    await ctx.close();
  }
}
