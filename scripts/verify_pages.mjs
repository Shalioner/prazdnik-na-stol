#!/usr/bin/env node
/**
 * Проверка готовности к публикации на GitHub Pages под префиксом `/x5/`.
 * Поднимает `vite preview --base /x5/` и проверяет в реальном Chromium:
 *   - HTTP 200 на /, ?tour=1, #checklist, fund.html, room.html, holiday.html?embed=1
 *   - 0 console errors, 0 page errors, 0 requestfailed, 0 HTTP >= 400
 *   - 0 утечек за префикс /x5/ и 0 внешних сетевых запросов (100% автономная статика)
 *   - работоспособность тура (?tour=1), картограммы 85 регионов и тестового стенда ОФД на fund.html
 *   - отсутствие горизонтального перелива на 390px по всем 6 маршрутам (включая scroll-контейнеры)
 *
 * Запуск:
 *   npm run verify:pages
 *   npm run verify:pages -- --skip-build
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BASE_PATH = "/x5/";
const SKIP_BUILD = process.argv.includes("--skip-build");
const IS_WIN = process.platform === "win32";

function findCachedChromium() {
  const roots = [
    path.join(os.homedir(), "Library/Caches/ms-playwright"),
    path.join(os.homedir(), ".cache/ms-playwright"),
  ];
  for (const cacheDir of roots) {
    if (!fs.existsSync(cacheDir)) continue;
    const dirs = fs
      .readdirSync(cacheDir)
      .filter((d) => d.startsWith("chromium-"))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidates = [
        path.join(cacheDir, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
        path.join(cacheDir, dir, "chrome-mac", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
        path.join(cacheDir, dir, "chrome-linux", "chrome"),
        path.join(cacheDir, dir, "chrome-win", "chrome.exe"),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return undefined;
  } catch {
    // fallback below
  }
  return findCachedChromium();
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 4173;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHttp200(url, childProc, timeoutMs = 20_000) {
  let exited = false;
  let exitInfo = "";
  const onExit = (code, signal) => {
    exited = true;
    exitInfo = `code=${code}, signal=${signal}`;
  };
  childProc.once("exit", onExit);
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error(`vite preview exited early before ready (${exitInfo})`);
      }
      try {
        const res = await fetch(url);
        if (res.status === 200) return;
      } catch {
        // retry until preview server listens
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`Timed out waiting for HTTP 200 from ${url}`);
  } finally {
    childProc.off("exit", onExit);
  }
}

async function stopChildProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => {
    const onDone = () => {
      clearTimeout(killTimer);
      resolve();
    };
    child.once("exit", onDone);
    child.kill("SIGTERM");
    const killTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
      setTimeout(resolve, 200).unref();
    }, 1500);
    killTimer.unref();
  });
}

async function measureMobileOverflow(page) {
  return page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const containerSelectors = [".ach-scroll-shell", ".fund-scroll-shell", ".games-shell", "main"];
    const containers = [];
    let maxOverflow = Math.max(0, docScrollWidth - innerWidth);
    for (const sel of containerSelectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const st = getComputedStyle(el);
      if (st.display === "none") continue;
      const sw = el.scrollWidth;
      const cw = el.clientWidth;
      containers.push({ sel, scrollWidth: sw, clientWidth: cw });
      maxOverflow = Math.max(maxOverflow, sw - cw);
    }
    return { innerWidth, docScrollWidth, containers, maxOverflow };
  });
}

async function main() {
  if (!SKIP_BUILD || !fs.existsSync(path.join(ROOT, "dist/index.html"))) {
    execFileSync(IS_WIN ? "npm.cmd" : "npm", ["run", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: IS_WIN,
    });
  }

  const port = await getFreePort();
  const origin = `http://127.0.0.1:${port}`;
  const baseUrl = `${origin}${BASE_PATH}`;

  const viteBin = path.join(ROOT, "node_modules", ".bin", IS_WIN ? "vite.cmd" : "vite");
  const preview = spawn(
    viteBin,
    ["preview", "--base", BASE_PATH, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      shell: IS_WIN,
    },
  );

  let previewStderr = "";
  preview.stderr?.on("data", (chunk) => {
    previewStderr += String(chunk);
  });

  let browser;
  let failed = false;
  const handleSignal = () => {
    stopChildProcess(preview).finally(() => process.exit(130));
  };
  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);

  try {
    await waitForHttp200(baseUrl, preview);

    const routes = [
      { key: "root", rel: "" },
      { key: "tour", rel: "?tour=1" },
      { key: "checklist", rel: "#checklist" },
      { key: "fund", rel: "fund.html" },
      { key: "room", rel: "room.html" },
      { key: "embed", rel: "holiday.html?embed=1" },
    ];

    const executablePath = resolveChromiumExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const badResponses = [];
    const requestFailures = [];
    const externalCalls = [];
    const subpathEscapes = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });
    page.on("requestfailed", (req) => {
      const errText = req.failure()?.errorText || "failed";
      if (!/ERR_ABORTED/i.test(errText)) {
        requestFailures.push(`${errText} ${req.url()}`);
      }
    });
    page.on("request", (req) => {
      const url = req.url();
      if (/^https?:\/\//i.test(url)) {
        if (!url.startsWith(origin)) {
          externalCalls.push(url);
        } else if (!url.startsWith(baseUrl)) {
          subpathEscapes.push(url);
        }
      }
    });

    const routeSummary = {};

    for (const r of routes) {
      // Ensure hash-only routes always trigger a full HTTP document navigation
      if (r.rel.startsWith("#")) {
        await page.goto("about:blank");
      }
      const targetUrl = `${baseUrl}${r.rel}`;
      const resp = await page.goto(targetUrl, { waitUntil: "networkidle", timeout: 45_000 });
      const status = resp ? resp.status() : 0;
      if (status !== 200) {
        throw new Error(`Expected HTTP 200 for ${targetUrl}, got ${status}`);
      }

      if (r.key === "root") {
        await page.waitForSelector(".ach-hero", { state: "visible", timeout: 10_000 });
        const heroText = await page.locator(".ach-hero").innerText();
        if (!heroText.includes("3 864") && !heroText.includes("3\u00a0864")) {
          throw new Error("Root hero missing Rosstat regional fairness figures");
        }
      }

      if (r.key === "tour") {
        await page.waitForSelector("#x5-jury-tour-card", { state: "visible", timeout: 10_000 });
        const step1Text = await page.locator("#x5-jury-tour-card").innerText();
        if (!step1Text.includes("Шаг 1 из 5")) {
          throw new Error(`Expected tour Step 1 of 5, got: ${step1Text}`);
        }
        // Walk all 5 steps of the 60s jury tour under /x5/ without any 3D/game auto-redirect
        await Promise.all([
          page.waitForURL(/\/x5\/fund\.html\?tour=1&step=2/i, { timeout: 15_000 }),
          page.click("#x5-tour-next"),
        ]);
        await page.waitForSelector("#fund-region-cartogram.x5-tour-highlight", { state: "visible", timeout: 10_000 });
        await page.click("#x5-tour-next");
        await page.waitForSelector("#fund-topup-calculator.x5-tour-highlight", { state: "visible", timeout: 10_000 });
        await Promise.all([
          page.waitForURL(/\/x5\/index\.html.*step=4/i, { timeout: 15_000 }),
          page.click("#x5-tour-next"),
        ]);
        await page.waitForSelector("#c-store-checklist-panel.open", { state: "visible", timeout: 10_000 });
        await Promise.all([
          page.waitForURL(/\/x5\/fund\.html\?tour=1&step=5/i, { timeout: 15_000 }),
          page.click("#x5-tour-next"),
        ]);
        await page.waitForSelector("#fund-integration-stand.x5-tour-highlight", { state: "visible", timeout: 10_000 });
        await page.click("#x5-tour-action");
        await page.waitForFunction(
          () => (document.getElementById("fund-ofd-stand-output")?.textContent || "").includes("ПРОЙДЕНО 5/5 ШАГОВ"),
          { timeout: 10_000 },
        );
        // Verify Back button on Step 5 returns cleanly to Step 4 on index.html (not Step 3)
        await Promise.all([
          page.waitForURL(/\/x5\/index\.html.*step=4/i, { timeout: 15_000 }),
          page.click("#x5-tour-prev"),
        ]);
        await page.waitForSelector("#c-store-checklist-panel.open", { state: "visible", timeout: 10_000 });
        // Return to Step 5 so routeSummary records final Step 5 cleanly
        await Promise.all([
          page.waitForURL(/\/x5\/fund\.html\?tour=1&step=5/i, { timeout: 15_000 }),
          page.click("#x5-tour-next"),
        ]);
        await page.waitForSelector("#fund-integration-stand.x5-tour-highlight", { state: "visible", timeout: 10_000 });
      }

      if (r.key === "checklist") {
        await page.waitForSelector("#c-store-checklist-panel.open", { state: "visible", timeout: 10_000 });
      }

      if (r.key === "fund") {
        await page.waitForSelector("#fund-region-cartogram [data-cartogram-region]", {
          state: "visible",
          timeout: 10_000,
        });
        const tilesCount = await page.locator("#fund-region-cartogram [data-cartogram-region]").count();
        if (tilesCount !== 85) {
          throw new Error(`Expected 85 cartogram tiles on /x5/fund.html, got ${tilesCount}`);
        }
        await page.click("#btn-run-ofd-stand");
        await page.waitForFunction(
          () => (document.getElementById("fund-ofd-stand-output")?.textContent || "").includes("ПРОЙДЕНО 5/5 ШАГОВ"),
          { timeout: 10_000 },
        );
      }

      if (r.key === "room") {
        await page.waitForSelector("#x5-unified-top", { state: "visible", timeout: 15_000 });
      }

      if (r.key === "embed") {
        await page.waitForSelector("#tab-constructor", { state: "visible", timeout: 10_000 });
        const hasEmbed = await page.evaluate(() => document.documentElement.classList.contains("x5-embed"));
        if (!hasEmbed) throw new Error("holiday.html?embed=1 lost x5-embed class under /x5/ subpath");
      }

      if (!page.url().startsWith(baseUrl)) {
        throw new Error(`Route ${targetUrl} escaped GitHub Pages subpath ${BASE_PATH}: ${page.url()}`);
      }

      routeSummary[r.key] = { status, finalPath: page.url().slice(origin.length) };
    }

    // Mobile 390px overflow check across ALL 6 routes (including scroll containers)
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = {};
    for (const r of routes) {
      if (r.rel.startsWith("#")) await page.goto("about:blank");
      await page.goto(`${baseUrl}${r.rel}`, { waitUntil: "networkidle", timeout: 30_000 });
      const dims = await measureMobileOverflow(page);
      mobileOverflow[r.key] = {
        docScrollWidth: dims.docScrollWidth,
        innerWidth: dims.innerWidth,
        maxOverflow: dims.maxOverflow,
      };
      if (dims.maxOverflow > 1) {
        throw new Error(`Mobile 390px overflow on /x5/${r.rel}: ${JSON.stringify(dims)}`);
      }
    }

    if (
      consoleErrors.length ||
      pageErrors.length ||
      badResponses.length ||
      requestFailures.length ||
      externalCalls.length ||
      subpathEscapes.length
    ) {
      throw new Error(
        `Pages check failed: consoleErrors=${JSON.stringify(consoleErrors)}, pageErrors=${JSON.stringify(pageErrors)}, badResponses=${JSON.stringify(badResponses)}, requestFailures=${JSON.stringify(requestFailures)}, externalCalls=${JSON.stringify(externalCalls)}, subpathEscapes=${JSON.stringify(subpathEscapes)}`,
      );
    }

    console.log(
      "PAGES_VERIFY_OK",
      JSON.stringify({
        basePath: BASE_PATH,
        routes: routeSummary,
        mobileOverflow,
        consoleErrors: 0,
        pageErrors: 0,
        badResponses: 0,
        requestFailures: 0,
        externalCalls: 0,
        subpathEscapes: 0,
      }),
    );
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    process.off("SIGINT", handleSignal);
    process.off("SIGTERM", handleSignal);
    if (browser) await browser.close().catch(() => {});
    await stopChildProcess(preview);
    if (failed && previewStderr) {
      console.error("[vite preview stderr]", previewStderr);
    }
  }
}

main().catch((err) => {
  console.error("PAGES_VERIFY_FAILED:", err);
  process.exit(1);
});
