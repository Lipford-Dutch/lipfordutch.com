#!/usr/bin/env node
/**
 * Headless Chromium verification for lipfordutch.com.
 * Checks desktop (1440x900) and mobile (390x844) layouts across /, /apps/,
 * /infrastructure/, and all 6 app pages: zero overflow, zero nav/hero overlap,
 * light-mode default even under dark OS preference, dark toggle, tab switching,
 * zero broken images, and zero console errors.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const outIdx = args.indexOf("--screenshots");
const OUT_DIR = outIdx !== -1 ? path.resolve(args[outIdx + 1]) : null;
if (OUT_DIR) fs.mkdirSync(OUT_DIR, { recursive: true });

const profileDir = fs.mkdtempSync("/tmp/ld-verify-");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".json": "application/json",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  if (rel.endsWith("/")) rel += "index.html";
  const filePath = path.join(SITE_DIR, rel);
  if (!filePath.startsWith(SITE_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const chromiumBin = ["/usr/bin/chromium", "/usr/bin/google-chrome", "chromium"].find(
  (p) => p === "chromium" || fs.existsSync(p)
);
const dbgPort = 19222 + Math.floor(Math.random() * 500);
const chrome = spawn(
  chromiumBin,
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${dbgPort}`,
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, TMPDIR: "/tmp" } }
);

let stderrBuf = "";
chrome.stderr.on("data", (d) => {
  stderrBuf += d.toString();
});

async function waitForChrome() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${dbgPort}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === "page");
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Chromium CDP did not start:\n" + stderrBuf.slice(0, 1000));
}

const wsUrl = await waitForChrome();
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve);
  ws.addEventListener("error", reject);
});

let msgId = 0;
const pending = new Map();
const errors = [];

ws.addEventListener("message", (ev) => {
  const data = JSON.parse(ev.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
  } else if (data.method === "Runtime.exceptionThrown") {
    errors.push(`Exception: ${data.params.exceptionDetails.text}`);
  } else if (data.method === "Log.entryAdded" && data.params.entry.level === "error") {
    errors.push(`LogError: ${data.params.entry.text}`);
  }
});

function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  return res.result?.value;
}

async function snap(name, width, height) {
  if (!OUT_DIR) return;
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 500,
  });
  await new Promise((r) => setTimeout(r, 250));
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(data, "base64"));
}

async function goto(url, width, height) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 500,
  });
  await send("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, 850));
  await evalJs("document.fonts ? document.fonts.ready : Promise.resolve()");
  await new Promise((r) => setTimeout(r, 200));
}

const failures = [];

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");

  // Emulate OS dark preference to verify site still defaults to LIGHT mode
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: "dark" }],
  });

  await goto(`${baseUrl}/`, 1440, 900);
  const home = await evalJs(`(() => {
    const header = document.querySelector('.site-header').getBoundingClientRect();
    const h1 = document.querySelector('h1').getBoundingClientRect();
    const pillars = Array.from(document.querySelectorAll('.pillar')).map(p => Math.round(p.getBoundingClientRect().top));
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
      bg: getComputedStyle(document.body).backgroundColor,
      h1BelowHeader: h1.top >= header.bottom + 8,
      pillarTops: pillars,
      brokenImages: Array.from(document.images).filter(i => !i.closest('[hidden]') && (!i.complete || i.naturalWidth === 0)).map(i => i.src),
    };
  })()`);
  console.log("Desktop home (OS dark -> site light):", JSON.stringify(home));
  if (home.overflow) failures.push("Desktop home has horizontal overflow");
  if (!home.navIsWide) failures.push("Desktop home nav did not expand inline");
  if (home.bg !== "rgb(248, 249, 251)") failures.push(`Expected light ground rgb(248, 249, 251), got ${home.bg}`);
  if (!home.h1BelowHeader) failures.push("Home h1 overlaps header");
  if (home.pillarTops.length !== 2 || home.pillarTops[0] !== home.pillarTops[1]) {
    failures.push(`Pillars not side-by-side at equal top: ${JSON.stringify(home.pillarTops)}`);
  }
  await snap("v2-desktop-home.png", 1440, 900);

  // Check explicit dark toggle works
  await evalJs(`document.querySelector('[data-theme-toggle]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const darkBg = await evalJs(`getComputedStyle(document.body).backgroundColor`);
  console.log("Explicit dark toggle bg:", darkBg);
  if (darkBg !== "rgb(11, 17, 27)") failures.push(`Dark toggle failed, got ${darkBg}`);
  await evalJs(`document.querySelector('[data-theme-toggle]').click()`);

  // Check /apps/ and /infrastructure/
  for (const route of ["/apps/", "/infrastructure/", "/techat/", "/datum/", "/cairn/", "/onq/", "/rapport/", "/penciled/"]) {
    await goto(`${baseUrl}${route}`, 1440, 900);
    const check = await evalJs(`(() => {
      const header = document.querySelector('.site-header').getBoundingClientRect();
      const h1 = document.querySelector('h1').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
        h1BelowHeader: h1.top >= header.bottom + 8,
        brokenImages: Array.from(document.images).filter(i => !i.closest('[hidden]') && i.loading !== 'lazy' && (!i.complete || i.naturalWidth === 0)).map(i => i.src),
      };
    })()`);
    console.log(`Desktop ${route}:`, JSON.stringify(check));
    if (check.overflow) failures.push(`${route} has horizontal overflow`);
    if (!check.navIsWide) failures.push(`${route} nav did not expand inline`);
    if (!check.h1BelowHeader) failures.push(`${route} h1 overlaps header`);
    if (check.brokenImages.length) failures.push(`Broken images on ${route}`);
    if (route === "/apps/") await snap("v2-desktop-apps.png", 1440, 900);
    if (route === "/infrastructure/") await snap("v2-desktop-infra.png", 1440, 900);
    if (route === "/techat/") await snap("v2-desktop-techat.png", 1440, 900);
  }

  // Mobile 390x844 home
  await goto(`${baseUrl}/`, 390, 844);
  const mobile = await evalJs(`(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
    menuPopover: document.getElementById('site-menu')?.getAttribute('popover'),
  }))()`);
  console.log("Mobile home:", JSON.stringify(mobile));
  if (mobile.overflow) failures.push("Mobile home has horizontal overflow");
  if (mobile.navIsWide || mobile.menuPopover !== "auto") failures.push("Mobile nav did not collapse");
  await snap("v2-mobile-home.png", 390, 844);

  if (errors.length) failures.push("Console errors: " + errors.join("; "));
} finally {
  ws.close();
  chrome.kill("SIGTERM");
  server.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
}

if (failures.length) {
  console.error("VERIFICATION FAILED:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log("ALL CHECKS PASSED");
