/**
 * MINPOP smoke verification (OPERATION GENESIS; Phase 7).
 *
 * Drives the real app in headless Chromium (SwiftShader) and asserts the
 * dashboard mounts: HTTP 200, WebGL canvas present, key DOM landmarks
 * rendered, and NO page errors / console errors. Exits non-zero on failure so
 * it can gate a release.
 *
 * Usage:
 *   node minpop-verify.js            # against http://localhost:3000
 *   MINPOP_URL=... node minpop-verify.js
 */
const { chromium } = require("playwright-core");

const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\user\\AppData\\Local\\ms-playwright\\chromium-1248\\chrome-win64\\chrome.exe";
const URL = process.env.MINPOP_URL || "http://localhost:3000/";

async function main() {
  const checks = [];
  const fail = (name, detail) => {
    checks.push({ name, ok: false, detail });
  };
  const pass = (name, detail) => {
    checks.push({ name, ok: true, detail });
  };

  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--no-sandbox",
      "--disable-gpu-sandbox",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const response = await page.goto(URL, { waitUntil: "networkidle", timeout: 60000 });
  response && response.status() === 200
    ? pass("http-200", `status ${response.status()}`)
    : fail("http-200", `status ${response && response.status()}`);

  // Let the R3F scene initialize.
  await page.waitForTimeout(4000);

  const canvas = await page.$("canvas");
  canvas ? pass("webgl-canvas", "canvas present") : fail("webgl-canvas", "no canvas");

  const title = await page.textContent("h1").catch(() => null);
  (title && /office/i.test(title))
    ? pass("brand", `h1 "${title}"`)
    : fail("brand", `h1 "${title}"`);

  const header = await page.$("header");
  header ? pass("header", "header present") : fail("header", "missing");

  // A WebGL-rendered scene allocates a backing store; confirm the canvas is
  // actually sized (r3f sets backing size on mount).
  const dims = await page
    .$eval("canvas", (c) => ({ w: c.width, h: c.height }))
    .catch(() => null);
  dims && dims.w > 0 && dims.h > 0
    ? pass("canvas-sized", `${dims.w}x${dims.h}`)
    : fail("canvas-sized", JSON.stringify(dims));

  // Quality HUD (Phase 5) should exist and expose a render tier.
  const tier = await page.$("[data-quality-tier]");
  tier ? pass("quality-hud", "render tier shown") : fail("quality-hud", "missing");

  pageErrors.length === 0
    ? pass("no-page-errors", "0 page errors")
    : fail("no-page-errors", pageErrors.join(" | "));
  consoleErrors.length === 0
    ? pass("no-console-errors", "0 console errors")
    : fail("no-console-errors", consoleErrors.slice(0, 5).join(" | "));

  console.log("=== MINPOP VERIFY ===");
  for (const c of checks) {
    console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}  (${c.detail})`);
  }
  const failed = checks.filter((c) => !c.ok).length;
  console.log(`--- ${checks.length - failed}/${checks.length} passed ---`);

  await browser.close();
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error("MINPOP VERIFY ERROR:", e.message);
  process.exit(1);
});
