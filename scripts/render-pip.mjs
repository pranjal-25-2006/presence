// Renders every Pip pose from the 3D model to transparent PNGs in public/pip (used by the app UI).
//   npm run dev   then   node scripts/render-pip.mjs [base url]
import fs from "node:fs";
import { chromium } from "playwright-core";

const base = process.argv[2] || "http://localhost:3100";
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1400 }, deviceScaleFactor: 1 });
await page.goto(`${base}/pip-lab`, { waitUntil: "networkidle", timeout: 120000 });
await page.addStyleTag({ content: "html,body{background:transparent!important} nextjs-portal{display:none!important}" });
await page.waitForFunction(() => document.querySelectorAll("[data-pose] canvas").length >= 5, null, { timeout: 60000 });
await page.waitForTimeout(1500);
fs.mkdirSync("public/pip", { recursive: true });
for (const el of await page.$$("[data-pose]")) {
  const pose = await el.getAttribute("data-pose");
  // crop the empty margin around Pip (the 512px stage) to a 366px square, same box for every pose
  const b = await el.boundingBox();
  await page.screenshot({ path: `public/pip/${pose}.png`, omitBackground: true, clip: { x: b.x + 80, y: b.y + 70, width: 366, height: 366 } });
  console.log("wrote", `public/pip/${pose}.png`);
}
await browser.close();
