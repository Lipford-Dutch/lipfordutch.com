#!/usr/bin/env node
/**
 * Headless Chromium verification for lipfordutch.com.
 * Checks desktop (1440x900) and mobile (390x844) layouts, zero horizontal
 * overflow, zero broken images, tab switching, color-scheme toggling, and
 * zero console errors. Pass --screenshots <dir> to save PNGs.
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

  await goto(`${baseUrl}/`, 1440, 900);
  const home = await evalJs(`(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
    brokenImages: Array.from(document.images).filter(i => !i.closest('[hidden]') && (!i.complete || i.naturalWidth === 0)).map(i => i.src),
    h1Lines: Math.round(document.querySelector('h1').getBoundingClientRect().height / parseFloat(getComputedStyle(document.querySelector('h1')).lineHeight)),
    workbenchBottom: Math.round(document.querySelector('.workbench').getBoundingClientRect().bottom),
  }))()`);
  console.log("Desktop home:", JSON.stringify(home));
  if (home.overflow) failures.push("Desktop home has horizontal overflow");
  if (!home.navIsWide) failures.push("Desktop home nav did not expand inline");
  if (home.brokenImages.length) failures.push("Broken images on home: " + home.brokenImages.join(", "));
  await snap("desktop-hero.png", 1440, 900);

  // Interactive tab & theme toggle verification
  await evalJs(`document.getElementById('tab-onq').click(); document.querySelector('[data-theme-toggle]').click();`);
  await new Promise((r) => setTimeout(r, 350));
  const interactive = await evalJs(`(() => ({
    meta: document.querySelector('meta[name="color-scheme"]')?.content,
    onqSelected: document.getElementById('tab-onq')?.getAttribute('aria-selected') === 'true',
    onqVisible: !document.querySelector('[aria-labelledby="tab-onq"]')?.hasAttribute('hidden'),
  }))()`);
  console.log("Interactive check:", JSON.stringify(interactive));
  if (interactive.meta !== "dark") failures.push("Dark toggle did not update meta color-scheme");
  if (!interactive.onqSelected || !interactive.onqVisible) failures.push("Tab switch to OnQ failed");

  await evalJs(`localStorage.removeItem('color-scheme'); document.querySelector('meta[name="color-scheme"]').content = 'light dark';`);
  await goto(`${baseUrl}/design-system/`, 1440, 900);
  const ds = await evalJs(`(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
    brokenImages: Array.from(document.images).filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src),
  }))()`);
  console.log("Desktop design system:", JSON.stringify(ds));
  if (ds.overflow) failures.push("Design system page has horizontal overflow");
  if (ds.brokenImages.length) failures.push("Broken images on design-system");
  await snap("desktop-ds.png", 1440, 900);

  for (const app of ["techat", "datum", "cairn", "onq", "rapport", "penciled"]) {
    await goto(`${baseUrl}/${app}/`, 1440, 900);
    const appCheck = await evalJs(`(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
      brokenImages: Array.from(document.images).filter(i => !i.loading || i.loading !== 'lazy').filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src),
    }))()`);
    console.log(`Desktop /${app}/:`, JSON.stringify(appCheck));
    if (appCheck.overflow) failures.push(`/${app}/ has horizontal overflow`);
    if (!appCheck.navIsWide) failures.push(`/${app}/ nav did not expand inline`);
    if (appCheck.brokenImages.length) failures.push(`Broken images on /${app}/: ` + appCheck.brokenImages.join(", "));
    if (app === "onq") {
      await snap("desktop-onq-hero.png", 1440, 900);
      await evalJs(`document.querySelector('.band').scrollIntoView({ behavior: 'instant', block: 'start' })`);
      await snap("desktop-onq-quickstart.png", 1440, 900);
    }
  }

  await goto(`${baseUrl}/penciled/`, 390, 844);
  const mobileApp = await evalJs(`(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
  }))()`);
  console.log("Mobile /penciled/:", JSON.stringify(mobileApp));
  if (mobileApp.overflow) failures.push("Mobile /penciled/ has horizontal overflow");
  await snap("mobile-penciled.png", 390, 844);

  await goto(`${baseUrl}/`, 390, 844);
  const mobile = await evalJs(`(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    navIsWide: document.querySelector('.site-header')?.classList.contains('is-wide'),
    menuPopover: document.getElementById('site-menu')?.getAttribute('popover'),
  }))()`);
  console.log("Mobile home:", JSON.stringify(mobile));
  if (mobile.overflow) failures.push("Mobile home has horizontal overflow");
  if (mobile.navIsWide || mobile.menuPopover !== "auto") failures.push("Mobile nav did not collapse to popover");
  await evalJs(`document.querySelector('#infrastructure').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await snap("mobile-infra.png", 390, 844);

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
