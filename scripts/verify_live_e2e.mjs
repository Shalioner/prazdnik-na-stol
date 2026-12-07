import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT_DIR, ".playwright-verify");
const BASE_URL = "http://127.0.0.1:4173";
const API_V1_PREFIX = "/api/" + "v1";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const customMod = process.env.PLAYWRIGHT_MODULE;
    if (customMod) {
      const req = createRequire(import.meta.url);
      return req(customMod);
    }
    throw new Error(
      "Playwright is not installed. Run `npm install -D playwright && npx playwright install chromium` or set PLAYWRIGHT_MODULE.",
    );
  }
}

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

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not become ready within ${timeoutMs}ms: ${url}`);
}

async function measureRafFps(page, durationMs = 1200) {
  return page.evaluate((dur) => {
    return new Promise((resolve) => {
      const deltas = [];
      let prev = performance.now();
      const start = prev;
      function tick(now) {
        deltas.push(now - prev);
        prev = now;
        if (now - start >= dur) {
          const valid = deltas.slice(1);
          const avg = valid.length
            ? valid.reduce((s, d) => s + d, 0) / valid.length
            : 16.7;
          resolve({
            frames: valid.length,
            avgFrameMs: Number(avg.toFixed(2)),
            fpsSwiftShader: Number((1000 / Math.max(1, avg)).toFixed(1)),
          });
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }, durationMs);
}

async function checkMobileNoOverflow(page, label) {
  const dims = await page.evaluate(() => {
    const selectors = [".ach-scroll-shell", ".fund-scroll-shell", ".games-shell", "main"];
    const seen = new Set();
    const containers = [];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (seen.has(el)) continue;
        seen.add(el);
        const scrollWidth = Math.ceil(el.scrollWidth);
        const clientWidth = el.clientWidth;
        containers.push({
          selector: sel,
          id: el.id || undefined,
          scrollWidth,
          clientWidth,
        });
      }
    }
    const fixedSelectors = [".mini-status-pill", "#x5-unified-top", "#holiday-hero-card"];
    const seenFixed = new Set();
    const fixedElements = [];
    for (const sel of fixedSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (seenFixed.has(el)) continue;
        seenFixed.add(el);
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (
          style.position !== "fixed" ||
          style.display === "none" ||
          style.visibility === "hidden" ||
          Number(style.opacity || "1") === 0 ||
          rect.width <= 0 ||
          rect.height <= 0
        ) {
          continue;
        }
        fixedElements.push({
          selector: sel,
          id: el.id || undefined,
          right: Number(rect.right.toFixed(2)),
          width: Number(rect.width.toFixed(2)),
        });
      }
    }
    return {
      scrollWidth: Math.ceil(document.documentElement.scrollWidth),
      innerWidth: window.innerWidth,
      containers,
      fixedElements,
    };
  });
  if (dims.scrollWidth > dims.innerWidth + 1) {
    throw new Error(`Horizontal overflow on mobile ${label}: scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`);
  }
  for (const c of dims.containers) {
    if (c.clientWidth > 0 && c.scrollWidth > c.clientWidth + 1) {
      throw new Error(
        `Container horizontal overflow on mobile ${label} (${c.selector}${c.id ? `#${c.id}` : ""}): scrollWidth=${c.scrollWidth} > clientWidth=${c.clientWidth}`,
      );
    }
  }
  for (const f of dims.fixedElements) {
    if (f.right > dims.innerWidth + 1) {
      throw new Error(
        `Fixed element horizontal overflow on mobile ${label} (${f.selector}${f.id ? `#${f.id}` : ""}): right=${f.right} > innerWidth=${dims.innerWidth}`,
      );
    }
  }
  return dims;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { chromium } = await loadPlaywright();
  const executablePath = findCachedChromium();

  const previewProc = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"],
    { cwd: ROOT_DIR, stdio: ["ignore", "pipe", "pipe"] },
  );

  let browser;
  let noWebglBrowser;
  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  const apiCalls = [];
  const externalCalls = [];

  try {
    await waitForServer(`${BASE_URL}/index.html`, 15000);
    browser = await chromium.launch({
      executablePath,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl"],
    });

    // 0. Check favicons & zero-FOUC BEFORE JS executes across HTML head
    const icoRes = await fetch(`${BASE_URL}/favicon.ico`);
    const svgRes = await fetch(`${BASE_URL}/favicon.svg`);
    if (!icoRes.ok || !svgRes.ok) {
      throw new Error(`Favicon HTTP failure: ico=${icoRes.status} svg=${svgRes.status}`);
    }
    const icoBuf = Buffer.from(await icoRes.arrayBuffer());
    if (icoBuf.length === 0) {
      throw new Error("Served favicon.ico is empty!");
    }
    const icoSha = crypto.createHash("sha256").update(icoBuf).digest("hex");

    const foucCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const foucPage = await foucCtx.newPage();
    await foucPage.route("**/*.js", (route) => route.abort());
    await foucPage.goto(`${BASE_URL}/room.html`, { waitUntil: "domcontentloaded" });
    const foucState = await foucPage.evaluate(() => ({
      cookModalDisplay: getComputedStyle(document.getElementById("cook-modal")).display,
      drawerDisplay: getComputedStyle(document.getElementById("room-drawer")).display,
      hasIconLink: Boolean(document.querySelector('head link[rel="icon"]')),
      hasCssHeadLink: Boolean(document.querySelector('head link[rel="stylesheet"]')),
    }));
    if (
      foucState.cookModalDisplay !== "none" ||
      foucState.drawerDisplay !== "none" ||
      !foucState.hasIconLink ||
      !foucState.hasCssHeadLink
    ) {
      throw new Error(`FOUC / head guard failure before JS: ${JSON.stringify(foucState)}`);
    }
    await foucCtx.close();

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    await context.addInitScript(() => {
      window.__x5ForceHour = 13;
    });

    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`${page.url()}: ${msg.text()}`);
    });
    page.on("pageerror", (err) => pageErrors.push(`${page.url()}: ${err}`));
    page.on("response", (res) => {
      if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
    });
    page.on("request", (req) => {
      const u = req.url();
      if (u.includes(API_V1_PREFIX)) apiCalls.push(u);
      if ((u.startsWith("http://") || u.startsWith("https://")) && !u.startsWith(BASE_URL)) {
        externalCalls.push(u);
      }
    });

    // 1. Desktop 1440x900 room.html -> perf, Male & Female waist/chest closeups, donation persistence
    const navStart = Date.now();
    await page.goto(`${BASE_URL}/room.html`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    const firstFrameMs = Date.now() - navStart;
    await page.waitForTimeout(550);

    // Close-up of Male mascot chest ("X5", not mirrored "2X") and waist/pelvis
    await page.screenshot({
      path: path.join(OUT_DIR, "qa-male-closeup.png"),
      clip: { x: 460, y: 270, width: 520, height: 470 },
    });

    const initialTransferKB = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation");
      const res = performance.getEntriesByType("resource");
      const bytes = [...nav, ...res].reduce((s, e) => s + Number(e.transferSize || 0), 0);
      return Number((bytes / 1024).toFixed(1));
    });

    const perfNormal = await measureRafFps(page, 1200);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const perfCpu4x = await measureRafFps(page, 1200);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await cdp.detach();

    const isCollapsedDesktop = await page.locator("#holiday-hero-card").evaluate((el) => el.classList.contains("collapsed"));
    if (!isCollapsedDesktop) {
      throw new Error("Expected #holiday-hero-card collapsed by default on desktop 1440x900");
    }

    const beforeRub = await page.locator("#hh-progress-rub").innerText();
    await page.click("#btn-holiday-card-toggle");
    await page.waitForTimeout(250);
    await page.click('[data-hh-chain="chizhik"]');
    await page.click('[data-hh-step="100"]');
    await page.click("#btn-quick-round-donate");
    await page.waitForFunction(
      (prev) => document.querySelector("#hh-progress-rub")?.textContent !== prev,
      beforeRub,
      { timeout: 5000 },
    );
    const afterRub = await page.locator("#hh-progress-rub").innerText();
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    const persistedRub = await page.locator("#hh-progress-rub").innerText();
    if (persistedRub !== afterRub) {
      throw new Error(`Reload persistence mismatch on index.html: ${persistedRub} !== ${afterRub}`);
    }

    // Switch to Female mascot via Wardrobe drawer -> verify clean waist & hair bangs, capture closeup
    await page.click('#x5-dock-wardrobe');
    await page.waitForTimeout(350);
    await page.click("#dw-female");
    await page.waitForTimeout(900);
    await page.click('#x5-dock-wardrobe');
    await page.waitForTimeout(450);
    await page.screenshot({
      path: path.join(OUT_DIR, "qa-female-closeup.png"),
      clip: { x: 460, y: 240, width: 520, height: 500 },
    });
    // Switch back to male & close drawer
    await page.click('#x5-dock-wardrobe');
    await page.waitForTimeout(300);
    await page.click("#dw-male");
    await page.waitForTimeout(550);
    await page.click('#x5-dock-wardrobe');
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, "e2e-room-desktop.png") });

    // Round-2 QA (1): Profile exact campaign dates + unified sound toggle + multi-campaign selection -> live sync on #hh-active-campaigns
    await page.click("#x5-btn-profile");
    await page.waitForSelector("#x5-profile-modal.open", { timeout: 5000 });
    await page.click("#x5-sound-toggle");
    const soundOffVal = await page.evaluate(() => localStorage.getItem("x5.sound.enabled"));
    if (soundOffVal !== "0") throw new Error(`Expected x5.sound.enabled="0" after toggle off, got: ${soundOffVal}`);
    await page.click("#x5-sound-toggle");
    const soundOnVal = await page.evaluate(() => localStorage.getItem("x5.sound.enabled"));
    if (soundOnVal !== "1") throw new Error(`Expected x5.sound.enabled="1" after toggle on, got: ${soundOnVal}`);

    const profDatesTxt = await page.locator("#x5-profile-campaigns").innerText();
    if (!profDatesTxt.includes("01.12.2026") || !profDatesTxt.includes("01.01.2026")) {
      throw new Error(`Profile missing exact campaign calendar dates: ${profDatesTxt}`);
    }
    const elderlyCb = page.locator('[data-prof-camp="elderly"]');
    if (!(await elderlyCb.isChecked())) {
      await elderlyCb.click();
      await page.waitForTimeout(350);
    }
    await page.click("#x5-prof-close");
    await page.waitForTimeout(250);
    if (await page.locator("#holiday-hero-card").evaluate((el) => el.classList.contains("collapsed"))) {
      await page.click("#btn-holiday-card-toggle");
      await page.waitForTimeout(250);
    }
    const activeCampsHud = await page.locator("#hh-active-campaigns").innerText();
    if (!/Праздник/i.test(activeCampsHud) || !/пожилым/i.test(activeCampsHud)) {
      throw new Error(`#hh-active-campaigns did not sync both selected campaigns: ${activeCampsHud}`);
    }
    await page.click("#btn-holiday-card-toggle");
    await page.waitForTimeout(200);

    // Round-2 QA (2): Decor buy -> IMMEDIATE card label & apt-prog-fill update without reload + TV Easel & Lamps 3D geometry
    await page.click("#x5-dock-wardrobe");
    await page.waitForSelector("#room-drawer.open", { timeout: 5000 });
    await page.click("#mode-decor");
    await page.waitForTimeout(250);

    // Click Пуфик tab -> buy pouf_knit -> assert immediate "Стоит" + card0 "Убрать" + #apt-prog-fill width > 0 without reload
    await page.locator("#cat-tabs .cat-tab", { hasText: /Пуф/i }).click();
    await page.waitForTimeout(200);
    const poufCard = page.locator("#variants-row .var-card", { hasText: /Вязаный/i });
    await poufCard.click();
    await page.waitForTimeout(450);
    const poufImmediate = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("#variants-row .var-card"));
      const firstPrice = cards[0]?.querySelector(".var-price")?.textContent?.trim() || "";
      const knitCard = cards.find((c) => /Вязаный/i.test(c.textContent || ""));
      const knitPrice = knitCard?.querySelector(".var-price")?.textContent?.trim() || "";
      const progWidth = parseFloat(document.getElementById("apt-prog-fill")?.style.width || "0");
      return { firstPrice, knitPrice, progWidth };
    });
    if (poufImmediate.knitPrice !== "Стоит" || poufImmediate.firstPrice !== "Убрать" || !(poufImmediate.progWidth > 0)) {
      throw new Error(`Decor purchase did not immediately update UI without reload: ${JSON.stringify(poufImmediate)}`);
    }

    // Buy/equip Frame TV на мольберте -> capture qa-decor-easel.png
    await page.locator("#cat-tabs .cat-tab", { hasText: /Телевизор/i }).click();
    await page.waitForTimeout(200);
    await page.locator("#variants-row .var-card", { hasText: /мольберт/i }).click();
    await page.waitForTimeout(450);
    await page.click("#x5-dock-wardrobe");
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-decor-easel.png") });

    // Re-open Decor drawer -> equip Арк floor lamp + Sputnik/Ring LED chandelier -> capture qa-decor-lamps.png
    await page.click("#x5-dock-wardrobe");
    await page.waitForSelector("#room-drawer.open", { timeout: 5000 });
    await page.click("#mode-decor");
    await page.waitForTimeout(200);
    await page.locator("#cat-tabs .cat-tab", { hasText: /Светильник/i }).click();
    await page.waitForTimeout(200);
    await page.locator("#variants-row .var-card", { hasText: /брасс-арк|тренога/i }).first().click();
    await page.waitForTimeout(400);
    await page.locator("#cat-tabs .cat-tab", { hasText: /Люстр/i }).click();
    await page.waitForTimeout(200);
    await page.locator("#variants-row .var-card", { hasText: /LED-кольцо|Спутник/i }).first().click();
    await page.waitForTimeout(450);
    await page.click("#x5-dock-wardrobe");
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-decor-lamps.png") });

    // Kitchen optical loupe QA: verify real 2.35x zoom on defect hotspot + interactive loupe element
    await page.click("#btn-open-kitchen");
    await page.waitForSelector("#cook-modal.open [data-cook-id]:not([disabled])", { timeout: 5000 });
    await page.locator("#cook-modal.open [data-cook-id]:not([disabled])").first().click();
    await page.waitForSelector("#btn-peel-pack", { timeout: 5000 });
    await page.click("#btn-peel-pack");
    await page.waitForSelector("#btn-defect-hotspot", { timeout: 5000 });
    await page.click("#btn-defect-hotspot");
    await page.waitForSelector("#tray-viewport.zoomed", { timeout: 5000 });
    await page.waitForTimeout(420);
    const kitchenLoupeAudit = await page.evaluate(() => {
      const photo = document.querySelector("#tray-viewport .tray-photo");
      const tf = photo ? getComputedStyle(photo).transform : "";
      const m = tf.match(/matrix\(([^,]+)/);
      const scaleX = m ? parseFloat(m[1]) : 1;
      const hasLoupe = Boolean(document.getElementById("tray-loupe"));
      const hasToggle = Boolean(document.getElementById("btn-toggle-tray-zoom"));
      return { scaleX, hasLoupe, hasToggle };
    });
    if (!(kitchenLoupeAudit.scaleX > 2.0) || !kitchenLoupeAudit.hasLoupe || !kitchenLoupeAudit.hasToggle) {
      throw new Error(`Kitchen optical loupe zoom failed: ${JSON.stringify(kitchenLoupeAudit)}`);
    }
    await page.locator("#cook-modal .modal-box").screenshot({ path: path.join(OUT_DIR, "qa-room-kitchen-loupe.png") });
    await page.click("#cook-close");
    await page.waitForTimeout(200);

    // 2. Mobile 390x844 room.html + index.html (Holiday main screen + ?tour=1 + #checklist)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/room.html`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    await page.waitForTimeout(700);
    const isCollapsedMobile = await page.locator("#holiday-hero-card").evaluate((el) => el.classList.contains("collapsed"));
    if (!isCollapsedMobile) throw new Error("Expected #holiday-hero-card collapsed on 390px mobile");
    const roomMobileOverflow = await checkMobileNoOverflow(page, "room.html");
    await page.screenshot({ path: path.join(OUT_DIR, "e2e-room-mobile.png") });

    // 2b. Verify root index.html opens Holiday Constructor immediately with Regional Fairness hero, compact coverage bar, expandable Before/After, #checklist & ?tour=1
    await page.goto(`${BASE_URL}/index.html?r=sa&b=5000&h=family_kids&tour=1#checklist`, { waitUntil: "networkidle" });
    await page.waitForSelector("#c-nut-compact-headline", { state: "visible", timeout: 10000 });
    await page.click("#c-nut-details summary");
    await page.waitForSelector("#c-nut-before-after", { state: "visible", timeout: 5000 });
    await page.waitForSelector("#c-meal-planner [data-meal-slot][data-meal-id]", { state: "visible", timeout: 5000 });
    const indexHubAudit = await page.evaluate(() => {
      const regBtn = document.getElementById("x5-btn-region");
      const regHidden = !regBtn || getComputedStyle(regBtn).display === "none";
      const donLink = document.getElementById("x5-hud-donations")?.closest("a");
      const donHidden = !donLink || getComputedStyle(donLink).display === "none";
      const heroGapTxt = document.getElementById("hero-regional-gap")?.innerText || "";
      const heroLinksHasRoom = Array.from(document.querySelectorAll(".hero-quick-links a")).some((a) =>
        (a.getAttribute("href") || "").includes("room.html"),
      );
      const ctxRegionTxt = document.getElementById("x5-hud-context-region")?.innerText || "";
      return {
        hasCompactDays: (document.getElementById("c-nut-compact-headline")?.innerText || "").includes("дн."),
        hasBeforeAfter: (document.getElementById("c-nut-before-after")?.innerText || "").includes("До / После"),
        hasMicronutrients:
          /микронутриентов/i.test(document.getElementById("c-nut-before-after")?.innerText || "") &&
          /Кальций/i.test(document.getElementById("c-nut-before-after")?.innerText || ""),
        mealSlotsCount: document.querySelectorAll("#c-meal-planner .meal-slot-row").length,
        storePanelOpen: Boolean(document.getElementById("c-store-checklist-panel")?.classList.contains("open")),
        tourVisible: Boolean(document.getElementById("x5-jury-tour-card")),
        gamingRegionHidden: regHidden,
        hudDonationsHidden: donHidden,
        noHeroGamingKpis: document.querySelectorAll(".ach-kpis, #mascot-guide-card").length === 0,
        hasRoomInHeroLinks: heroLinksHasRoom,
        heroGapHasThreeRegions:
          /3[\s\u00a0]864/.test(heroGapTxt) && /6[\s\u00a0]242/.test(heroGapTxt) && /7[\s\u00a0]357/.test(heroGapTxt),
        contextRegionMatchesYakutsk: /Якутск/i.test(ctxRegionTxt),
      };
    });
    await page.locator("#c-nut-details").screenshot({ path: path.join(OUT_DIR, "qa-holiday-nutrition-expanded.png") });
    if (
      !indexHubAudit.hasCompactDays ||
      !indexHubAudit.hasBeforeAfter ||
      !indexHubAudit.hasMicronutrients ||
      indexHubAudit.mealSlotsCount !== 4 ||
      !indexHubAudit.storePanelOpen ||
      !indexHubAudit.tourVisible ||
      !indexHubAudit.gamingRegionHidden ||
      !indexHubAudit.hudDonationsHidden ||
      !indexHubAudit.noHeroGamingKpis ||
      !indexHubAudit.hasRoomInHeroLinks ||
      !indexHubAudit.heroGapHasThreeRegions ||
      !indexHubAudit.contextRegionMatchesYakutsk
    ) {
      throw new Error(`index.html main hub check failed: ${JSON.stringify(indexHubAudit)}`);
    }
    const indexMobileOverflow = await checkMobileNoOverflow(page, "index.html");
    if (indexMobileOverflow.overflowX) {
      throw new Error(`index.html mobile overflow: ${JSON.stringify(indexMobileOverflow)}`);
    }

    // 3. Holiday Hub: Regional fairness hero click, Interactive meal planner (Завтрак/Обед/Ужин/К чаю), clean screenshot, Searchable settlements, Font Stepper 130% 1-col, 500k cert, Diet Bubble, Equal Split
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/holiday.html`, { waitUntil: "networkidle" });
    await page.waitForSelector("#c-qr-wrap svg rect");
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-hero-desktop.png") });
    await page.click('[data-hero-region="pri"]');
    await page.waitForTimeout(150);
    const priCtx = await page.locator("#x5-hud-context-region").innerText();
    if (!/Владивосток|Примор/i.test(priCtx)) {
      throw new Error(`Expected Primorsky region after hero card click, got: ${priCtx}`);
    }
    await page.click('[data-hero-region="mo"]');
    await page.waitForTimeout(150);
    const qrRectCount = await page.locator("#c-qr-wrap svg rect").count();
    if (qrRectCount <= 100) throw new Error(`Expected >100 QR SVG rects, got ${qrRectCount}`);

    // Test dynamic switching in #c-meal-planner on clean constructor (no ?tour=1 overlay) & capture QA screenshot
    await page.click("#c-nut-details summary");
    await page.waitForSelector("#c-meal-planner [data-meal-slot][data-meal-id]", { state: "visible", timeout: 5000 });
    const kcalBeforeMealSwitch = await page.locator("#c-nut-person-kcal").innerText();
    await page.locator('#c-meal-planner [data-meal-slot="breakfast"]:not(.active)').first().click();
    const kcalAfterMealSwitch = await page.locator("#c-nut-person-kcal").innerText();
    if (kcalBeforeMealSwitch === kcalAfterMealSwitch) {
      throw new Error(`Expected #c-nut-person-kcal to change after meal switch, remained: ${kcalBeforeMealSwitch}`);
    }
    await page.evaluate(() => document.getElementById("c-nut-details")?.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(150);
    await page.locator("#c-nut-details").screenshot({ path: path.join(OUT_DIR, "qa-holiday-meal-planner.png") });
    await page.click("#c-nut-details summary");

    // Assert settlement-type pills are completely gone
    const settlementCheck = await page.evaluate(() => ({
      pillsCount: document.querySelectorAll("#c-settlement-pills").length,
      hasLegacyLabel: /Тип населённого пункта/i.test(document.body.innerText || ""),
    }));
    if (settlementCheck.pillsCount !== 0 || settlementCheck.hasLegacyLabel) {
      throw new Error(`Legacy settlement type pills still present: ${JSON.stringify(settlementCheck)}`);
    }

    // Test searchable settlement autocomplete on "Мо" -> pick Krasnodar Krai с. Моревка
    await page.click("#c-location-input");
    await page.fill("#c-location-input", "Мо");
    await page.waitForSelector("#c-location-dropdown.open .loc-opt", { timeout: 5000 });
    const morevkaOpt = page.locator("#c-location-dropdown .loc-opt", { hasText: /Моревка/i }).first();
    await morevkaOpt.click();
    await page.waitForTimeout(200);
    const locMetaTxt = await page.locator("#c-location-meta").innerText();
    if (!/Краснодарский край/i.test(locMetaTxt)) {
      throw new Error(`Expected Krasnodar Krai settlement meta after picking Моревка, got: ${locMetaTxt}`);
    }

    // Test Yakutia vs Krasnodar contrast using quick location pills inside #donor-info-details
    await page.click("#donor-info-details summary");
    await page.click('[data-quick-location="stl_kda_morevka"]');
    const kdaSum = await page.locator("#c-card-summary").innerText();
    await page.click('[data-quick-location="stl_sa_yakutsk"]');
    const saSum = await page.locator("#c-card-summary").innerText();
    if (kdaSum === saSum) throw new Error("Yakutia vs Krasnodar summary did not differ");
    await page.click('[data-quick-location="stl_mow"]');
    await page.click("#donor-info-details summary");

    // Test A+/A- proportional font scaling: 100% -> 130% single-column layout -> qa-holiday-largefont.png -> reset to 100%
    await page.click("#btn-font-inc");
    await page.click("#btn-font-inc");
    const fontScale130 = await page.locator("#font-scale-val").innerText();
    const largeLayoutCheck = await page.evaluate(() => {
      const shellEl = document.getElementById("holiday-main-shell");
      const gridEl = document.querySelector(".constructor-grid");
      const cols = gridEl ? getComputedStyle(gridEl).gridTemplateColumns.trim().split(/\s+/) : [];
      return {
        hasScaleHigh: Boolean(shellEl?.classList.contains("holiday-scale-high")),
        gridTracks: cols.length,
      };
    });
    if (fontScale130 !== "130%" || !largeLayoutCheck.hasScaleHigh || largeLayoutCheck.gridTracks !== 1) {
      throw new Error(`Large font 130% layout check failed (${fontScale130}): ${JSON.stringify(largeLayoutCheck)}`);
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-largefont.png") });
    await page.click("#btn-font-dec");
    await page.click("#btn-font-dec");
    const fontScaleTxt = await page.locator("#font-scale-val").innerText();
    if (fontScaleTxt !== "100%") throw new Error(`Font scale reset mismatch: ${fontScaleTxt}`);

    // Test collapsible diet & allergy bubble (nuts + citrus)
    await page.click("#btn-diet-bubble");
    await page.click('[data-allergy="nuts"]');
    await page.click('[data-allergy="citrus"]');
    const dietCount = await page.locator("#diet-active-count").innerText();
    const checklistHtml = await page.locator("#c-checklist-wrap").innerText();
    if (dietCount !== "2" || /Мандарины|конфет/i.test(checklistHtml)) {
      throw new Error(`Allergy bubble filtering failed: count=${dietCount}`);
    }

    // Test 3-channel delivery: push-button phone SMS mode & zero-burn 4 990 -> 10 RUB -> 5 010 RUB (strict 0-PII, no phone input)
    await page.click('[data-qr-mode="sms"]');
    await page.waitForSelector("#c-sms-phone-panel.active", { state: "visible", timeout: 4000 });
    const telInputsCount = await page.locator('input[type="tel"]').count();
    if (telInputsCount !== 0) {
      throw new Error(`Expected 0 phone inputs for 152-FZ 0-PII compliance, found ${telInputsCount}`);
    }
    await page.click("#btn-sms-partial-buy");
    await page.waitForTimeout(100);
    const balAfterBuy = await page.locator("#c-sms-balance-pill").innerText();
    const smsThreadText = await page.locator("#c-sms-thread").innerText();
    if (!/10\s*₽/.test(balAfterBuy) || !/НЕ сгорает/.test(smsThreadText)) {
      throw new Error(`Expected 10 RUB zero-burn SMS after 4 990 buy, got bal="${balAfterBuy}", thread="${smsThreadText}"`);
    }
    await page.click("#btn-sms-combine-cert");
    await page.waitForTimeout(100);
    const balAfterCombine = await page.locator("#c-sms-balance-pill").innerText();
    if (!/5[\s\u00a0]010\s*₽/.test(balAfterCombine)) {
      throw new Error(`Expected 5 010 RUB combined balance after adding next certificate, got "${balAfterCombine}"`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-sms-seniors.png") });
    await page.click('[data-qr-mode="checklist"]');

    // Test 500 000 RUB unrestricted certificate amount & equal split across Profile-selected campaigns
    await page.fill("#c-budget-input", "500000");
    await page.waitForTimeout(200);
    const multiText = await page.locator("#c-multi-basket-banner").innerText();
    if (!/набор/i.test(multiText)) throw new Error(`Expected multi-basket banner for 500k, got ${multiText}`);
    const remSplitText = await page.locator("#c-remainder-print-note").innerText();
    if (!/Праздник/i.test(remSplitText) || !/пожилым/i.test(remSplitText)) {
      throw new Error(`Expected equal split remainder summary mentioning selected campaigns, got: ${remSplitText}`);
    }
    await page.evaluate(() => window.scrollTo(0, 210));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-constructor.png") });

    // Switch to Tab 2: Redesigned X5 Challenges & Achievements + smooth in-place .ch-deck collapse
    await page.click('[data-tab="achievements"]');
    await page.waitForSelector(".ch-deck");
    const smoothDeckToggle = await page.evaluate(async () => {
      const deck = document.querySelector(".ch-deck");
      const head = deck?.querySelector("[data-toggle-deck]");
      if (!deck || !(head instanceof HTMLElement)) return { ok: false, reason: "missing deck" };
      deck.__sameNodeMarker = "round2-same-node";
      const beforeCollapsed = deck.classList.contains("collapsed");
      head.click();
      await new Promise((r) => setTimeout(r, 120));
      const sameAfter1 = deck.__sameNodeMarker === "round2-same-node";
      const midCollapsed = deck.classList.contains("collapsed");
      head.click();
      await new Promise((r) => setTimeout(r, 120));
      const sameAfter2 = deck.__sameNodeMarker === "round2-same-node";
      const endCollapsed = deck.classList.contains("collapsed");
      return { ok: sameAfter1 && sameAfter2 && midCollapsed !== beforeCollapsed && endCollapsed === beforeCollapsed };
    });
    if (!smoothDeckToggle.ok) {
      throw new Error(`Challenge deck collapse tore down DOM or failed class toggle: ${JSON.stringify(smoothDeckToggle)}`);
    }
    await page.click('[data-task-id="ch_quiz_holiday"]');
    await page.fill("#quiz-inp-ch_quiz_holiday", "5");
    await page.click('[data-quiz-id="ch_quiz_holiday"]');
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-challenges.png") });

    await page.click('[data-ch-sub="achievements"]');
    await page.waitForSelector(".ach-trophy-card");
    await page.waitForTimeout(220);
    const subToggleState = await page.evaluate(() => ({
      achActive: document.querySelector('[data-ch-sub="achievements"]')?.classList.contains("active"),
      chActive: document.querySelector('[data-ch-sub="challenges"]')?.classList.contains("active"),
    }));
    if (!subToggleState.achActive || subToggleState.chActive) {
      throw new Error(`Challenge/Achievements sub-toggle state mismatch: ${JSON.stringify(subToggleState)}`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "qa-holiday-achievements.png") });

    // Verify 0-PII JSON/CSV Ledger + no digit prefix / no manual play button on #events-bridge-grid & Fund tab
    await page.click('[data-tab="ledger"]');
    await page.waitForSelector("#ledger-tbody tr");
    const bridgeAudit = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("#events-bridge-grid > *"));
      const titles = cards.map((c) => c.textContent?.trim() || "");
      const hasDigitPrefix = titles.some((t) => /^(500|1|3)\s/.test(t));
      const hasPlayBtn = /Запустить 3D-выезд/i.test(document.getElementById("events-bridge-grid")?.innerText || "");
      return { count: cards.length, hasDigitPrefix, hasPlayBtn };
    });
    if (bridgeAudit.count < 4 || bridgeAudit.hasDigitPrefix || bridgeAudit.hasPlayBtn) {
      throw new Error(`Ledger events-bridge audit failed: ${JSON.stringify(bridgeAudit)}`);
    }

    // Verify double-click on #btn-ledger-donate does not create duplicate ledger rows (via state, not DOM)
    // AND verify reload -> click DOES add a new entry (opId session nonce regression test)
    const readLedgerState = () =>
      page.evaluate(() => {
        const raw = localStorage.getItem("x5_vyruchaem_state_v2");
        const parsed = raw ? JSON.parse(raw) : null;
        return {
          len: parsed?.x5?.charityLedger?.length ?? 0,
          rub: parsed?.x5?.donationsRub ?? 0,
        };
      });
    const ledgerStateBefore = await readLedgerState();
    await page.click("#btn-ledger-donate");
    await page.waitForFunction(
      (prev) => {
        const raw = localStorage.getItem("x5_vyruchaem_state_v2");
        const parsed = raw ? JSON.parse(raw) : null;
        const len = parsed?.x5?.charityLedger?.length ?? 0;
        const rub = parsed?.x5?.donationsRub ?? 0;
        return len > prev.len && rub > prev.rub && !document.getElementById("btn-ledger-donate")?.hasAttribute("disabled");
      },
      ledgerStateBefore,
      { timeout: 5000 },
    );
    const ledgerStateAfter1 = await readLedgerState();
    await page.click("#btn-ledger-donate");
    await page.waitForFunction(
      () => !document.getElementById("btn-ledger-donate")?.hasAttribute("disabled"),
      { timeout: 5000 },
    );
    const ledgerStateAfter2 = await readLedgerState();
    if (
      ledgerStateAfter1.len <= ledgerStateBefore.len ||
      ledgerStateAfter1.rub <= ledgerStateBefore.rub ||
      ledgerStateAfter2.len !== ledgerStateAfter1.len ||
      ledgerStateAfter2.rub !== ledgerStateAfter1.rub
    ) {
      throw new Error(
        `Ledger donate dedup check failed: before=${JSON.stringify(ledgerStateBefore)}, after1=${JSON.stringify(ledgerStateAfter1)}, after2=${JSON.stringify(ledgerStateAfter2)}`,
      );
    }

    // Reload holiday.html and click #btn-ledger-donate again — must create a new entry in state
    await page.reload({ waitUntil: "networkidle" });
    await page.click('[data-tab="ledger"]');
    await page.waitForSelector("#btn-ledger-donate");
    await page.click("#btn-ledger-donate");
    await page.waitForFunction(
      (prev) => {
        const raw = localStorage.getItem("x5_vyruchaem_state_v2");
        const parsed = raw ? JSON.parse(raw) : null;
        const len = parsed?.x5?.charityLedger?.length ?? 0;
        const rub = parsed?.x5?.donationsRub ?? 0;
        return len > prev.len && rub > prev.rub;
      },
      ledgerStateAfter2,
      { timeout: 5000 },
    );

    // Verify donor 0-PII Impact Trail panel (#donor-impact-panel) & simulate step progression
    await page.waitForSelector("#donor-impact-panel", { state: "visible", timeout: 5000 });
    const donorImpactBefore = await page.locator("#donor-impact-panel").innerText();
    if (!/X5F-[A-Z0-9-]+/.test(donorImpactBefore) || !/0-PII/i.test(donorImpactBefore)) {
      throw new Error(`Donor impact panel missing X5F-* case code or 0-PII marker: "${donorImpactBefore}"`);
    }
    const advanceBtn = page.locator("#btn-donor-advance-impact");
    if ((await advanceBtn.count()) > 0 && (await advanceBtn.isVisible())) {
      await advanceBtn.click();
      await page.waitForTimeout(150);
      const donorImpactAfter = await page.locator("#donor-impact-panel").innerText();
      if (donorImpactAfter === donorImpactBefore) {
        throw new Error("Clicking #btn-donor-advance-impact did not update donor impact trail status");
      }
    }

    const [dlJson] = await Promise.all([page.waitForEvent("download"), page.click("#btn-dl-json")]);
    const jsonText = fs.readFileSync(await dlJson.path(), "utf8");
    const parsedJson = JSON.parse(jsonText);
    if (!Array.isArray(parsedJson.entries) || !parsedJson.entries.length) throw new Error("JSON export missing entries");
    if (!/^X5D-/i.test(parsedJson.entries[0]?.receiptHash || "")) throw new Error("JSON export missing X5D-* hash");
    if (/@|\+7\d{9}|8\d{10}|4\d{15}/.test(jsonText)) throw new Error("JSON export matched PII pattern");

    const [dlCsv] = await Promise.all([page.waitForEvent("download"), page.click("#btn-dl-csv")]);
    const csvText = fs.readFileSync(await dlCsv.path(), "utf8");
    if (!csvText.startsWith("\uFEFFКод квитанции (0-PII);Дата (МСК);Сеть;Источник;Сумма (₽);Наборов (300 ₽);Город")) {
      throw new Error(`CSV export header mismatch: ${csvText.split(/\r?\n/)[0] || ""}`);
    }
    if (/^\uFEFF?#/m.test(csvText)) {
      throw new Error("CSV export must not contain raw '#' comment lines");
    }
    if (/@|\+7\d{9}|8\d{10}|4\d{15}/.test(csvText)) {
      throw new Error("CSV export matched PII pattern");
    }
    const totalRow = csvText
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split(/\r?\n/)
      .find((line) => line.startsWith("ИТОГО;"));
    if (!totalRow) {
      throw new Error("CSV export missing ИТОГО summary row");
    }
    const csvTotalRub = Number((totalRow.split(";")[4] || "").replace(",", "."));
    if (csvTotalRub !== parsedJson.donationsRubTotal) {
      throw new Error(
        `CSV total (${csvTotalRub}) does not match JSON donationsRubTotal (${parsedJson.donationsRubTotal})`,
      );
    }
    const fundTabOnHoliday = await page.locator('#ach-tabs-nav [data-tab="fund"]').count();
    if (fundTabOnHoliday !== 0) throw new Error("Expected 'Для фонда' tab removed from holiday.html game tabs");
    const hasRouletteOnHoliday = await page.evaluate(() => /рулетк/i.test(document.body.innerText || ""));
    if (hasRouletteOnHoliday) throw new Error("Found banned 'рулетк*' wording on holiday.html");

    // Check 390x844 mobile width on holiday.html BEFORE triggering auto-milestone redirect
    await page.click('[data-tab="constructor"]');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const holidayMobileOverflow = await checkMobileNoOverflow(page, "holiday.html");

    // Verify holiday.html?tab=fund redirects to standalone fund.html + CSV override + demo card linking & auto-receipt simulation
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/holiday.html?tab=fund`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/fund\.html/i, { timeout: 10000 });
    await page.waitForSelector("#fund-iframe-code");
    await page.waitForSelector("#fund-integration-schema");
    await page.waitForSelector("#fund-region-cartogram [data-cartogram-region]");
    const cartogramAboveFold = await page.evaluate(() => {
      const shell = document.querySelector(".fund-scroll-shell");
      const shellRect = shell ? shell.getBoundingClientRect() : null;
      const tiles = Array.from(document.querySelectorAll("#fund-region-cartogram [data-cartogram-region]"));
      const clipped = tiles.filter((t) => {
        const r = t.getBoundingClientRect();
        return !shellRect || r.top < shellRect.top - 1 || r.bottom > shellRect.bottom + 1;
      }).length;
      return { total: tiles.length, clipped };
    });
    if (cartogramAboveFold.total !== 85 || cartogramAboveFold.clipped !== 0) {
      throw new Error(`85-region cartogram above-fold check failed at 1440x900: ${JSON.stringify(cartogramAboveFold)}`);
    }
    await page.waitForSelector("#btn-load-demo-csv");
    await page.click("#btn-load-demo-csv");
    await page.waitForTimeout(150);
    const csvLoadedStatus = await page.locator("#fund-csv-status").innerText();
    if (!/Активен.*прайс/i.test(csvLoadedStatus)) {
      throw new Error(`Expected active CSV status after demo CSV load, got: "${csvLoadedStatus}"`);
    }
    // Critical regression check: with store CSV active BEFORE reset, 85-region Rosstat affordable vs expensive MUST remain distinct
    const impactWhileCsvActive = await page.evaluate(() => ({
      affordable: document.getElementById("fund-impact-affordable")?.innerText?.trim() || "",
      expensive: document.getElementById("fund-impact-expensive")?.innerText?.trim() || "",
    }));
    if (
      !impactWhileCsvActive.affordable ||
      !impactWhileCsvActive.expensive ||
      impactWhileCsvActive.affordable === impactWhileCsvActive.expensive
    ) {
      throw new Error(`CSV isolation check failed on Section 5b: ${JSON.stringify(impactWhileCsvActive)}`);
    }
    await page.click("#btn-reset-custom-csv");
    await page.waitForTimeout(150);
    const csvResetStatus = await page.locator("#fund-csv-status").innerText();
    if (!/Росстат/i.test(csvResetStatus)) {
      throw new Error(`Expected Rosstat status after CSV reset, got: "${csvResetStatus}"`);
    }
    // Verify Section 5b Regional Top-Up Calculator (default Yakutia +2 357 RUB -> switch to Chukotka +6 302 RUB)
    const topUpYakutia = await page.locator("#fund-topup-with").innerText();
    if (!/7[\s\u00a0]357.*2[\s\u00a0]357/s.test(topUpYakutia)) {
      throw new Error(`Expected Yakutia top-up 7 357 - 5 000 = +2 357 RUB, got: "${topUpYakutia}"`);
    }
    await page.locator("#fund-topup-calculator").screenshot({ path: path.join(OUT_DIR, "qa-fund-topup.png") });
    await page.selectOption("#fund-topup-region", "chu");
    await page.click('[data-topup-families="50"]');
    await page.waitForTimeout(100);
    const topUpChukotka = await page.locator("#fund-topup-with").innerText();
    if (!/11[\s\u00a0]302.*6[\s\u00a0]302.*315[\s\u00a0]100/s.test(topUpChukotka)) {
      throw new Error(`Expected Chukotka 50-family top-up +315 100 RUB, got: "${topUpChukotka}"`);
    }
    await page.selectOption("#fund-topup-region", "sa");
    await page.click('[data-topup-families="100"]');
    // Verify offline price-shock & SKU-substitution stress-test in fund.html
    await page.click('[data-stress-preset="shock20"]');
    await page.waitForTimeout(80);
    const stressShockTxt = await page.locator("#fund-stress-result").innerText();
    if (!/дополнительно/i.test(stressShockTxt)) {
      throw new Error(`Expected stress-test shock20 output, got: "${stressShockTxt}"`);
    }
    await page.click('[data-stress-preset="no_chicken"]');
    await page.waitForTimeout(80);
    const stressSubTxt = await page.locator("#fund-stress-result").innerText();
    if (!/Курица недоступна/i.test(stressSubTxt)) {
      throw new Error(`Expected stress-test no_chicken output, got: "${stressSubTxt}"`);
    }
    await page.click('[data-stress-preset="base"]');
    await page.click('#fund-card-link-mount [data-cl-preset="75555555555"]');
    await page.waitForSelector("#fund-card-link-mount [data-cl-state='linked']", { timeout: 5000 });
    const cardMaskAndStorage = await page.evaluate(() => ({
      masked: document.querySelector("#fund-card-link-mount #cl-masked-val")?.textContent?.trim() || "",
      rawStorage: localStorage.getItem("x5.cardLink.demo") || "",
    }));
    if (
      cardMaskAndStorage.masked !== "+7 *** ***-**-55" ||
      cardMaskAndStorage.rawStorage.includes("75555555555") ||
      !/[0-9a-f]{64}/.test(cardMaskAndStorage.rawStorage)
    ) {
      throw new Error(`Card masking/hashing verification failed: ${JSON.stringify(cardMaskAndStorage)}`);
    }
    const fundDonHidden = await page.evaluate(() => {
      const link = document.getElementById("x5-hud-donations")?.closest("a");
      return !link || getComputedStyle(link).display === "none";
    });
    if (!fundDonHidden) {
      throw new Error("Expected seeded #x5-hud-donations wallet badge hidden on fund.html");
    }
    const simStateBefore = await readLedgerState();
    const fundBeforeSim = (await page.locator("#x5-hud-donations").textContent()) || "";
    await page.click("#fund-card-link-mount [data-cl-simulate]");
    await page.waitForSelector("#fund-card-link-mount [data-cl-receipt]", { timeout: 5000 });
    const simStateAfter = await readLedgerState();
    const fundAfterSim = (await page.locator("#x5-hud-donations").textContent()) || "";
    if (fundAfterSim === fundBeforeSim) {
      throw new Error(`Simulated auto-receipt did not credit fund counter: ${fundBeforeSim} -> ${fundAfterSim}`);
    }
    const simStatusText = await page.locator("#fund-card-link-mount .cl-status").innerText();
    const simAmountMatch = simStatusText.match(/\+(\d+(?:[\s\u00a0]\d+)*)\s*₽/);
    if (!simAmountMatch) {
      throw new Error(`Simulated auto-receipt status missing '+N ₽' amount: "${simStatusText}"`);
    }
    const simDisplayedRub = Number(simAmountMatch[1].replace(/[\s\u00a0]/g, ""));
    const simDeltaRub = Number((simStateAfter.rub - simStateBefore.rub).toFixed(2));
    if (simStateAfter.len <= simStateBefore.len || simDeltaRub !== simDisplayedRub) {
      throw new Error(
        `Simulated auto-receipt UI amount mismatch: status=+${simDisplayedRub} RUB, donationsRub delta=${simDeltaRub} (before=${JSON.stringify(simStateBefore)}, after=${JSON.stringify(simStateAfter)}, status="${simStatusText}")`,
      );
    }

    // Verify Section 0 Two-Tab Organizer Monitoring Dashboard (Fund View -> Pilot Sim -> Analyst Methodology -> 0-backend Coordinator Merge)
    await page.waitForSelector("#fund-admin-monitor", { timeout: 5000 });
    await page.waitForSelector("#admin-kpi-donated", { timeout: 5000 });

    const fundViewVisibleByDefault = await page.locator("#admin-view-fund").isVisible();
    const analystViewHiddenByDefault = !(await page.locator("#admin-view-analyst").isVisible());
    const liveChecklistCount = await page.locator("#admin-fund-primary-mount .admin-check-step").count();
    const liveKpiSparklineCount = await page.locator("#admin-kpi-grid svg").count();
    if (!fundViewVisibleByDefault || !analystViewHiddenByDefault || liveChecklistCount < 5 || liveKpiSparklineCount !== 0) {
      throw new Error(
        `Live fund view initial check failed: fundVisible=${fundViewVisibleByDefault}, analystHidden=${analystViewHiddenByDefault}, checklist=${liveChecklistCount}, sparklinesOnLive=${liveKpiSparklineCount}`,
      );
    }

    // Verify collapsible Tamagotchi & Games details block starts collapsed and opens cleanly
    const tamCollapsedInitial = await page.evaluate(() => {
      const d = document.getElementById("admin-tamagotchi-details");
      return Boolean(d && d instanceof HTMLDetailsElement && !d.open);
    });
    if (!tamCollapsedInitial) {
      throw new Error("Expected #admin-tamagotchi-details to start collapsed by default");
    }
    await page.click("#admin-tamagotchi-details > summary");
    await page.waitForSelector("#admin-kpi-tamagotchi", { state: "visible", timeout: 3000 });
    await page.click("#admin-tamagotchi-details > summary");
    await page.waitForTimeout(80);

    const adminDonatedBefore = await page.locator("#admin-kpi-donated").innerText();
    await page.click("#btn-admin-sim-rounding");
    await page.waitForTimeout(150);
    const adminDonatedAfter = await page.locator("#admin-kpi-donated").innerText();
    if (adminDonatedAfter === adminDonatedBefore) {
      throw new Error(`Admin live rounding did not update KPI donated counter: "${adminDonatedBefore}" -> "${adminDonatedAfter}"`);
    }

    await page.click('[data-admin-mode="pilot_sim"]');
    await page.waitForTimeout(200);
    const pilotBannerText = await page.locator("#admin-source-banner").innerText();
    const dailyTrendPaths = await page.locator("#admin-fund-primary-mount svg path").count();
    const tiersRects = await page.locator("#admin-tiers-mount svg rect").count();
    if (!/СИМУЛЯЦИЯ/i.test(pilotBannerText) || dailyTrendPaths < 2 || tiersRects < 8) {
      throw new Error(
        `Pilot Fund-tab charts incomplete: banner="${pilotBannerText}", trendPaths=${dailyTrendPaths}, tierRects=${tiersRects}`,
      );
    }

    // Verify 9 presets + custom MSK date picker work on Pilot Simulation
    for (const preset of ["1h", "24h", "7d", "1y", "1m"]) {
      await page.click(`[data-admin-preset="${preset}"]`);
      await page.waitForTimeout(80);
      const hasPaths = await page.locator("#admin-fund-primary-mount svg path").count();
      const dateVals = await page.evaluate(() => ({
        from: document.getElementById("admin-date-from")?.value || "",
        to: document.getElementById("admin-date-to")?.value || "",
      }));
      if (hasPaths < 2 || !dateVals.from || !dateVals.to) {
        throw new Error(`Preset "${preset}" failed to render trend or sync date inputs: paths=${hasPaths}, dates=${JSON.stringify(dateVals)}`);
      }
    }
    await page.fill("#admin-date-from", "2026-11-15");
    await page.fill("#admin-date-to", "2026-12-01");
    await page.locator("#admin-date-to").dispatchEvent("change");
    await page.waitForTimeout(100);
    const activePresetInCustom = await page.locator(".admin-period-btn.active").count();
    if (activePresetInCustom !== 0) {
      throw new Error(`Expected no active preset button when custom date range active, got ${activePresetInCustom}`);
    }
    await page.click('[data-admin-preset="1m"]');
    await page.waitForTimeout(100);

    // Verify clickable chain cross-filter + reset chip
    await page.click('#admin-breakdown-mount [data-cross-chain="perekrestok"]');
    await page.waitForTimeout(100);
    const filteredChainVal = await page.locator("#admin-filter-chain").inputValue();
    const filterChipVisible = await page.locator("#admin-active-filter-chip").isVisible();
    if (filteredChainVal !== "perekrestok" || !filterChipVisible) {
      throw new Error(`Cross-filter click did not set perekrestok or show reset chip: val="${filteredChainVal}", chip=${filterChipVisible}`);
    }
    await page.click("#admin-active-filter-chip");
    await page.waitForTimeout(100);
    await page.locator("#fund-admin-monitor").screenshot({
      path: path.join(OUT_DIR, "e2e-fund-monitor-pilot.png"),
    });

    // Switch to Executive Summary & Analytics Tab 2 -> verify 4 boardroom charts on 1y, then expand X5 Tech methodology
    await page.click('[data-admin-view="analyst"]');
    await page.waitForTimeout(200);
    const analystVisible = await page.locator("#admin-view-analyst").isVisible();
    await page.click('[data-admin-preset="1y"]');
    await page.waitForTimeout(200);
    const execChartCounts = await page.evaluate(() => ({
      cumSvg: document.querySelectorAll("#admin-exec-cumulative-mount svg").length,
      barsRects: document.querySelectorAll("#admin-exec-bars-mount svg .admin-tip-target").length,
      rosstatExecBars: document.querySelectorAll("#admin-exec-rosstat-mount svg .admin-tip-target").length,
      impactExecBars: document.querySelectorAll("#admin-exec-impact-mount svg .admin-tip-target").length,
      execKpis: document.querySelectorAll("#admin-exec-kpi-grid .admin-kpi-card").length,
    }));
    if (
      !analystVisible ||
      execChartCounts.cumSvg !== 1 ||
      execChartCounts.barsRects !== 12 ||
      execChartCounts.rosstatExecBars < 5 ||
      execChartCounts.impactExecBars < 3 ||
      execChartCounts.execKpis !== 4
    ) {
      throw new Error(`Executive boardroom 1y view incomplete: ${JSON.stringify(execChartCounts)}`);
    }
    await page.locator("#fund-admin-monitor").screenshot({
      path: path.join(OUT_DIR, "e2e-fund-executive-1y.png"),
    });
    await page.locator("#admin-exec-rosstat-mount").scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    await page.locator("#admin-view-analyst > .admin-viz-grid").nth(1).screenshot({
      path: path.join(OUT_DIR, "e2e-fund-executive-1y-bottom.png"),
    });

    await page.click('[data-admin-preset="1m"]');
    await page.waitForTimeout(150);
    await page.click("#admin-tech-methodology summary");
    await page.waitForSelector("#admin-spc-mount svg", { state: "visible", timeout: 5000 });
    const rosstatDotCount = await page.locator("#admin-rosstat-comp-mount svg circle").count();
    const spcPathCount = await page.locator("#admin-spc-mount svg path").count();
    const cohortPathCount = await page.locator("#admin-cohort-mount svg path").count();
    const cohortTipCount = await page.locator("#admin-cohort-mount svg .admin-tip-target").count();
    if (!analystVisible || rosstatDotCount !== 85 || spcPathCount < 2 || cohortPathCount < 4 || cohortTipCount < 13) {
      throw new Error(
        `Analyst tab charts incomplete: visible=${analystVisible}, rosstatDots=${rosstatDotCount}, spcPaths=${spcPathCount}, cohortPaths=${cohortPathCount}, cohortTips=${cohortTipCount}`,
      );
    }

    // Verify interactive CUPED slider updates sample size
    const cupedBefore = await page.locator("#admin-cuped-result").innerText();
    await page.locator("#cuped-rho-slider").fill("0.80");
    await page.locator("#cuped-rho-slider").dispatchEvent("input");
    await page.waitForTimeout(100);
    const cupedAfter = await page.locator("#admin-cuped-result").innerText();
    if (cupedAfter === cupedBefore || !/64/.test(cupedAfter)) {
      throw new Error(`CUPED slider did not update variance reduction (expected 64% at rho=0.80): "${cupedBefore}" -> "${cupedAfter}"`);
    }
    await page.locator("#fund-admin-monitor").screenshot({
      path: path.join(OUT_DIR, "e2e-fund-analyst-pilot.png"),
    });

    // Return to Fund view and verify 0-backend JSON import deduplication
    await page.click('[data-admin-view="fund"]');
    await page.waitForTimeout(120);
    await page.click('[data-admin-mode="imported"]');
    await page.waitForSelector("#btn-admin-load-demo-pack", { state: "visible", timeout: 5000 });
    await page.click("#btn-admin-load-demo-pack");
    await page.waitForTimeout(150);
    const importStatusText = await page.locator("#admin-import-status").innerText();
    if (!/отсеяно дублей.*1/i.test(importStatusText)) {
      throw new Error(`Expected 1 deduplicated X5D record in coordinator JSON merge, got: "${importStatusText}"`);
    }
    // Verify donorsCount <= userOperationsCount on imported KPI Card 3 and interactive 0-PII trace panel
    const importedDonorsOps = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("#admin-kpi-grid .admin-kpi-card"));
      const card = cards.find((c) => /Доноры и операции/i.test(c.textContent || ""));
      const valText = card?.querySelector(".admin-kpi-val")?.textContent || "";
      const m = valText.replace(/\u00a0|\s/g, "").match(/^(\d+)\/(\d+)$/);
      return m ? { donors: Number(m[1]), ops: Number(m[2]), raw: valText } : { donors: -1, ops: -1, raw: valText };
    });
    if (
      importedDonorsOps.ops <= 0 ||
      importedDonorsOps.donors <= 0 ||
      importedDonorsOps.donors > importedDonorsOps.ops
    ) {
      throw new Error(`Imported donorsCount > opsCount invariant failed: ${JSON.stringify(importedDonorsOps)}`);
    }
    await page.click('#admin-ledger-tbody tr[data-trace-hash]');
    await page.waitForSelector("#admin-trace-panel", { state: "visible", timeout: 4000 });
    const adminTraceText = await page.locator("#admin-trace-panel").innerText();
    if (!/X5F-[A-Z0-9-]+/.test(adminTraceText)) {
      throw new Error(`Admin trace panel missing X5F-* case code: "${adminTraceText}"`);
    }
    await page.click('[data-admin-mode="live"]');
    await page.waitForTimeout(150);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const fundMobileOverflow = await checkMobileNoOverflow(page, "fund.html (fund view)");
    await page.click('[data-admin-view="analyst"]');
    await page.waitForTimeout(150);
    await checkMobileNoOverflow(page, "fund.html (analyst view)");
    await page.click('[data-admin-view="fund"]');
    await page.waitForTimeout(100);

    // Return to holiday.html (redirects to index.html) to test interactive features, idempotent dblclick, and no forced 3D redirect off utility page
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/holiday.html`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/index\.html/i, { timeout: 10000 });
    await page.waitForSelector("#c-dishes-details summary", { state: "visible", timeout: 5000 });
    await page.click("#c-dishes-details summary");
    await page.waitForSelector(".recipe-card summary", { state: "visible", timeout: 5000 });

    // Verify expandable recipe card, inline replacement, and persisted store checklist
    await page.locator(".recipe-card summary").first().click();
    const firstRecipeOpen = await page.locator(".recipe-card").first().evaluate((el) => el.hasAttribute("open"));
    if (!firstRecipeOpen) throw new Error("Expected first .recipe-card to expand on click");

    await page.locator('#c-checklist-wrap [data-toggle-replace]').first().click();
    await page.waitForSelector('#c-checklist-wrap [data-apply-replace]', { state: "visible", timeout: 5000 });
    await page.locator('#c-checklist-wrap [data-apply-replace]').first().click();
    await page.waitForTimeout(150);
    const restoreVisible = await page.locator("#btn-restore-excluded").isVisible();
    if (!restoreVisible) throw new Error("Expected #btn-restore-excluded visible after inline replacement");
    await page.click("#btn-restore-excluded");

    // Verify store checklist persistence across reload
    await page.click("#btn-open-store-checklist");
    await page.waitForSelector('#c-store-items-wrap input[data-store-check]', { state: "visible", timeout: 5000 });
    const firstCheckId = await page.locator('#c-store-items-wrap input[data-store-check]').first().getAttribute("data-store-check");
    await page.locator('#c-store-items-wrap input[data-store-check]').first().check();
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#btn-open-store-checklist");
    const persistedChecked = await page.locator(`#c-store-items-wrap input[data-store-check="${firstCheckId}"]`).isChecked();
    if (!persistedChecked) throw new Error(`Expected store checklist item "${firstCheckId}" to persist across reload`);
    await page.click("#btn-close-store-checklist");

    await page.click('[data-budget="5000"]');
    await page.waitForTimeout(150);
    const donateBefore = await readLedgerState();
    await page.locator("#btn-donate-holiday-basket").dblclick();
    await page.waitForTimeout(900);
    if (/deeds\.html/i.test(page.url())) {
      throw new Error(`Utility page index.html must not auto-redirect to 3D deeds.html after donation, got: ${page.url()}`);
    }
    const donateAfter = await readLedgerState();
    if (donateAfter.rub - donateBefore.rub !== 5000 || donateAfter.len <= donateBefore.len) {
      throw new Error(
        `Expected idempotent dblclick donation (+5000 RUB total, not +10000 RUB), got before=${JSON.stringify(donateBefore)}, after=${JSON.stringify(donateAfter)}`,
      );
    }

    // 3b. Verify holiday.html?embed=1 redirects to index.html?embed=1 (HUD/dock hidden, constructor visible)
    await page.goto(`${BASE_URL}/holiday.html?embed=1`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/index\.html\?embed=1/i, { timeout: 10000 });
    await page.waitForSelector("#tab-constructor", { state: "visible", timeout: 5000 });
    const embedAudit = await page.evaluate(() => {
      const top = document.getElementById("x5-unified-top");
      const dock = document.getElementById("x5-unified-dock-wrap");
      const ctor = document.getElementById("tab-constructor");
      const quickLinks = document.querySelector(".hero-quick-links");
      const proof3d = document.getElementById("c-secondary-3d-proof");
      const tabsNav = document.getElementById("ach-tabs-nav");
      return {
        hasEmbedClass: document.documentElement.classList.contains("x5-embed"),
        topHidden: !top || getComputedStyle(top).display === "none",
        dockHidden: !dock || getComputedStyle(dock).display === "none",
        quickLinksHidden: !quickLinks || getComputedStyle(quickLinks).display === "none",
        proof3dHidden: !proof3d || getComputedStyle(proof3d).display === "none",
        tabsHidden: !tabsNav || getComputedStyle(tabsNav).display === "none",
        noGamingKpis: document.querySelectorAll(".ach-kpis, #mascot-guide-card").length === 0,
        ctorVisible: Boolean(ctor && getComputedStyle(ctor).display !== "none" && ctor.getBoundingClientRect().height > 100),
      };
    });
    if (
      !embedAudit.hasEmbedClass ||
      !embedAudit.topHidden ||
      !embedAudit.dockHidden ||
      !embedAudit.quickLinksHidden ||
      !embedAudit.proof3dHidden ||
      !embedAudit.tabsHidden ||
      !embedAudit.noGamingKpis ||
      !embedAudit.ctorVisible
    ) {
      throw new Error(`holiday.html?embed=1 check failed: ${JSON.stringify(embedAudit)}`);
    }

    // 3c. 500 000 RUB Меценат preset submit honesty: if ledger did not grow, no fake success toast may appear
    const mecenatBefore = await readLedgerState();
    await page.click('[data-budget="500000"]');
    await page.waitForTimeout(150);
    await page.click("#btn-donate-holiday-basket");
    await page.waitForFunction(
      () => !document.getElementById("btn-donate-holiday-basket")?.hasAttribute("disabled"),
      { timeout: 5000 },
    );
    await page.waitForTimeout(250);
    const mecenatAfter = await readLedgerState();
    const mecenatToastText = await page.evaluate(
      () => document.getElementById("ach-toast")?.textContent?.trim() || "",
    );
    const mecenatLedgerGrew = mecenatAfter.len > mecenatBefore.len || mecenatAfter.rub > mecenatBefore.rub;
    if (mecenatLedgerGrew) {
      throw new Error(
        `500 000 RUB Меценат submit must be rejected by 100 000 RUB demo limit, but ledger grew: before=${JSON.stringify(mecenatBefore)}, after=${JSON.stringify(mecenatAfter)}`,
      );
    }
    if (/записан[ао]?\s+в\s+демо-реестр/i.test(mecenatToastText)) {
      throw new Error(
        `Fake success toast on 500 000 RUB Меценат submit without ledger growth: toast="${mecenatToastText}"`,
      );
    }
    if (!/100[\s\u00a0]?000/.test(mecenatToastText)) {
      throw new Error(
        `Expected honest 100 000 RUB limit toast on 500 000 RUB Меценат submit without ledger growth: toast="${mecenatToastText}"`,
      );
    }

    // 4. Desktop & Mobile games.html (clean header without mute/week-countdown, Grants terminology, zero "рулетк*", vote -> Weekly News Digest)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/games.html`, { waitUntil: "networkidle" });
    const gamesHeaderAudit = await page.evaluate(() => ({
      hasMuteBtn: Boolean(document.getElementById("btn-mute")),
      hasWeekPill: Boolean(document.getElementById("week-countdown")),
      hasOldSub: /Очки из игр идут в лигу вашего города/i.test(document.body.innerText || ""),
    }));
    if (gamesHeaderAudit.hasMuteBtn || gamesHeaderAudit.hasWeekPill || gamesHeaderAudit.hasOldSub) {
      throw new Error(`Unexpected legacy header elements on games.html: ${JSON.stringify(gamesHeaderAudit)}`);
    }
    await page.click("#tab-city");
    await page.waitForSelector("#roulette-svg path");
    const gamesHasRoulette = await page.evaluate(() => /рулетк/i.test(document.body.innerText || ""));
    if (gamesHasRoulette) throw new Error("Found forbidden 'рулетк*' wording on games.html");
    await page.click("#btn-spin-roulette");
    await page.waitForFunction(() => Boolean(window.__x5LastSpin), { timeout: 6000 });
    const lastSpin = await page.evaluate(() => window.__x5LastSpin);
    if (!lastSpin?.winnerId || lastSpin.winnerId !== lastSpin.landedSliceId) {
      throw new Error(`Grant winner pointer mismatch: ${JSON.stringify(lastSpin)}`);
    }
    // Vote on a city project -> close modal -> filter "Мои голоса" -> capture qa-games-grants-news.png
    await page.click("#btn-inspect-winner-proj");
    await page.waitForSelector("#city-projects-modal.open", { timeout: 5000 });
    await page.locator('#city-projects-modal [data-vote-proj]:not([disabled])').first().click();
    await page.waitForTimeout(300);
    await page.click("#proj-modal-close");
    await page.waitForSelector('#city-news-feed .news-feed-card', { timeout: 5000 });
    await page.click('[data-news-filter="voted"]');
    await page.waitForTimeout(250);
    const votedFeedCount = await page.locator("#city-news-feed .news-feed-card").count();
    if (votedFeedCount < 1) throw new Error("Expected at least 1 weekly news digest card after voting on a project");
    await page.evaluate(() => window.scrollTo(0, 320));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-games-grants-news.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const gamesMobileOverflow = await checkMobileNoOverflow(page, "games.html");

    // 5. Desktop & Mobile deeds.html (autoEvent banner & no manual "Запустить" buttons)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/deeds.html?autoEvent=festive&returnTo=%2Fholiday.html`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    const deedsHasManualPlay = await page.evaluate(() => /Запустить/i.test(document.getElementById("events-row")?.innerText || ""));
    if (deedsHasManualPlay) throw new Error("Found manual 'Запустить' button on deeds.html #events-row");
    await page.waitForTimeout(1800);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const deedsMobileOverflow = await checkMobileNoOverflow(page, "deeds.html");

    // 5b. Verify deeds.html?returnTo=javascript:alert(1) sanitizes back button to ./index.html (visible after JS) and has no inline scripts
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/deeds.html?returnTo=javascript:alert(1)`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("#btn-deeds-back", { state: "visible", timeout: 15000 });
    const deedsReturnToAudit = await page.evaluate(() => ({
      href: document.getElementById("btn-deeds-back")?.getAttribute("href") || "",
      inlineScripts: document.querySelectorAll("script:not([src])").length,
    }));
    if (deedsReturnToAudit.href !== "./index.html" || deedsReturnToAudit.inlineScripts !== 0) {
      throw new Error(`deeds.html returnTo/inline-script security check failed: ${JSON.stringify(deedsReturnToAudit)}`);
    }

    // 5c. Verify valid deeds.html?returnTo=%2Fholiday.html preserves allowlisted ./holiday.html link
    await page.goto(`${BASE_URL}/deeds.html?returnTo=%2Fholiday.html`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("#btn-deeds-back", { state: "visible", timeout: 15000 });
    const deedsValidReturnHref = await page.evaluate(
      () => document.getElementById("btn-deeds-back")?.getAttribute("href") || "",
    );
    if (deedsValidReturnHref !== "./holiday.html") {
      throw new Error(
        `deeds.html valid returnTo check failed: expected "./holiday.html", got "${deedsValidReturnHref}"`,
      );
    }

    // 6. Desktop & Mobile bathroom.html -> Verify teeth-brushing geometry + close-up + 3D-projected emojis in shower!
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/bathroom.html`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    await page.click("#btn-toggle-care");
    await page.click("#act-teeth");
    await page.waitForFunction(() => window.__x5BathDebug?.().phase === "perform", null, { timeout: 60000 });
    await page.waitForTimeout(550);
    const teethDebug = await page.evaluate(() => window.__x5TeethDebug);
    await page.screenshot({ path: path.join(OUT_DIR, "qa-bath-teeth.png") });
    await page.screenshot({
      path: path.join(OUT_DIR, "qa-bath-teeth-closeup.png"),
      clip: {
        x: Math.max(0, Math.min(1440 - 360, (teethDebug?.screenX || 720) - 180)),
        y: Math.max(0, Math.min(900 - 320, (teethDebug?.screenY || 450) - 160)),
        width: 360,
        height: 320,
      },
    });
    if (
      !teethDebug ||
      !(teethDebug.rearCapDistToPalm < 0.055) ||
      !(teethDebug.bristleY < teethDebug.eyeY - 0.06) ||
      !(teethDebug.bristleDistToMouth < 0.05)
    ) {
      throw new Error(`Toothbrush grip/mouth geometry check failed: ${JSON.stringify(teethDebug)}`);
    }

    // Wait / reload cleanly to test #act-shower & projected emoji X position (over shower right, NOT center/toilet!)
    await page.goto(`${BASE_URL}/bathroom.html`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    await page.click("#btn-toggle-care");
    await page.click("#act-shower");
    await page.waitForFunction(() => window.__x5BathDebug?.().phase === "perform", null, { timeout: 60000 });
    await page.waitForSelector(".float-fx", { state: "attached", timeout: 15000 });
    await page.waitForTimeout(320);
    const showerDebug = await page.evaluate(() => window.__x5ShowerDebug);
    const fxBox = await page.locator(".float-fx").first().boundingBox();
    await page.screenshot({ path: path.join(OUT_DIR, "qa-bath-shower.png") });
    await page.screenshot({
      path: path.join(OUT_DIR, "qa-bath-shower-closeup.png"),
      clip: {
        x: Math.max(0, Math.min(1440 - 360, (showerDebug?.screenX || 1050) - 180)),
        y: Math.max(0, Math.min(900 - 400, (showerDebug?.screenY || 460) - 200)),
        width: 360,
        height: 400,
      },
    });
    if (!showerDebug || !showerDebug.handsVisibleOutsideHead) {
      throw new Error(`Bathroom shower arms clipped inside head: ${JSON.stringify(showerDebug)}`);
    }
    if (!fxBox || fxBox.x < 1440 * 0.56) {
      throw new Error(`Bathroom shower emoji spawned off-target (not over right-side shower mascot): ${JSON.stringify(fxBox)}`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const bathroomMobileOverflow = await checkMobileNoOverflow(page, "bathroom.html");

    // 6b. Mobile 390x844 bathroom.html -> verify compact portrait layout + chibi-tracking action camera
    await page.goto(`${BASE_URL}/bathroom.html`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    await page.click("#btn-toggle-care");
    await page.click("#act-teeth");
    await page.waitForFunction(() => window.__x5BathDebug?.().phase === "perform", null, { timeout: 60000 });
    await page.waitForTimeout(650);
    const mobileTeethDebug = await page.evaluate(() => window.__x5TeethDebug);
    if (
      !mobileTeethDebug ||
      !(mobileTeethDebug.rearCapDistToPalm < 0.055) ||
      !(mobileTeethDebug.bristleY < mobileTeethDebug.eyeY - 0.06) ||
      !(mobileTeethDebug.bristleDistToMouth < 0.05) ||
      !(mobileTeethDebug.screenX >= 70 && mobileTeethDebug.screenX <= 330)
    ) {
      throw new Error(`Mobile bathroom teeth tracking/geometry check failed: ${JSON.stringify(mobileTeethDebug)}`);
    }

    await page.goto(`${BASE_URL}/bathroom.html`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForFunction(() => typeof window.__x5Ready === "function" && window.__x5Ready(), null, { timeout: 60000 });
    await page.click("#btn-toggle-care");
    await page.click("#act-shower");
    await page.waitForFunction(() => window.__x5BathDebug?.().phase === "perform", null, { timeout: 60000 });
    await page.waitForTimeout(650);
    const mobileShowerDebug = await page.evaluate(() => window.__x5ShowerDebug);
    if (
      !mobileShowerDebug ||
      !mobileShowerDebug.handsVisibleOutsideHead ||
      !(mobileShowerDebug.screenX >= 80 && mobileShowerDebug.screenX <= 310)
    ) {
      throw new Error(`Mobile bathroom shower tracking/geometry check failed: ${JSON.stringify(mobileShowerDebug)}`);
    }

    // 7. Real browser XSS test: inject payload into city project and family member in state, open games.html & profile/family modals
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      const payload = '<img src=x onerror="window.__xss=1">';
      const raw = localStorage.getItem("x5_vyruchaem_state_v2");
      const st = raw ? JSON.parse(raw) : null;
      if (st?.x5) {
        st.x5.cityProjects = st.x5.cityProjects || {};
        st.x5.cityProjects.c_kzn = [
          {
            id: "proj_xss_test",
            title: payload,
            summary: payload,
            category: "Двор и спорт",
            beneficiaries: "жители",
            budgetRub: 950000,
            author: payload,
            source: "community",
            votes: 1,
            news: [],
          },
          ...(st.x5.cityProjects.c_kzn || []),
        ];
        st.x5.family = st.x5.family || { members: [], gifts: [], pools: [] };
        st.x5.family.members = [
          { id: "fam_xss_test", name: payload, relation: payload, cityId: "c_kzn", gender: "female" },
          ...(st.x5.family.members || []),
        ];
        localStorage.setItem("x5_vyruchaem_state_v2", JSON.stringify(st));
      }
    });
    await page.goto(`${BASE_URL}/games.html?tab=city`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-open-proj="c_kzn"]');
    await page.click('[data-open-proj="c_kzn"]');
    await page.waitForSelector("#proj-modal-list .proj-card");
    const xssGamesCheck = await page.evaluate(() => ({
      xssFlag: window.__xss,
      injectedImgs: document.querySelectorAll('img[src="x"]').length,
    }));
    if (xssGamesCheck.xssFlag !== undefined || xssGamesCheck.injectedImgs !== 0) {
      throw new Error(`Real XSS check failed on games.html city projects modal: ${JSON.stringify(xssGamesCheck)}`);
    }
    await page.click("#proj-modal-close");
    await page.click("#x5-btn-profile");
    await page.waitForSelector("#x5-profile-modal.open");
    const xssProfileCheck = await page.evaluate(() => ({
      xssFlag: window.__xss,
      injectedImgs: document.querySelectorAll('img[src="x"]').length,
    }));
    if (xssProfileCheck.xssFlag !== undefined || xssProfileCheck.injectedImgs !== 0) {
      throw new Error(`Real XSS check failed on profile modal: ${JSON.stringify(xssProfileCheck)}`);
    }
    await page.click("#x5-prof-close");
    await page.click("#x5-btn-family");
    await page.waitForSelector("#x5-family-modal.open");
    const xssFamilyCheck = await page.evaluate(() => ({
      xssFlag: window.__xss,
      injectedImgs: document.querySelectorAll('img[src="x"]').length,
    }));
    if (xssFamilyCheck.xssFlag !== undefined || xssFamilyCheck.injectedImgs !== 0) {
      throw new Error(`Real XSS check failed on family modal: ${JSON.stringify(xssFamilyCheck)}`);
    }
    await page.click("#x5-fam-close");

    // 8. learn.html — complete 1 interactive lesson step + mobile overflow check
    let learnMobileOverflow = null;
    let learnStepCompleted = false;
    if (fs.existsSync(path.join(ROOT_DIR, "learn.html"))) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${BASE_URL}/learn.html`, { waitUntil: "networkidle" });
      await page.waitForSelector('[data-open-module="nutrition"]', { timeout: 5000 });
      const modulesCount = await page.locator("[data-open-module]").count();
      if (modulesCount !== 4) {
        throw new Error(`Expected 4 learn modules, got ${modulesCount}`);
      }
      await page.click('[data-open-module="nutrition"]');
      await page.waitForSelector('[data-fact-opt="b"]', { timeout: 5000 });
      await page.click('[data-fact-opt="b"]');
      await page.waitForTimeout(200);
      learnStepCompleted = await page.evaluate(() => {
        const btn = document.querySelector('[data-fact-opt="b"]');
        const raw = localStorage.getItem("x5.learn.v1") || "";
        return Boolean(btn?.classList.contains("correct")) && raw.includes("nut-1-kbju");
      });
      if (!learnStepCompleted) {
        throw new Error("learn.html step 1 (nut-1-kbju) completion check failed");
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(250);
      learnMobileOverflow = await checkMobileNoOverflow(page, "learn.html");

      // Rescue basket regional game & A4 cheat-sheet checks
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.click("#lesson-back-home");
      await page.waitForSelector("#learn-open-rescue-btn", { timeout: 5000 });
      await page.click("#learn-open-rescue-btn");
      await page.waitForSelector("[data-apply-rescue-opt]", { timeout: 5000 });
      await page.locator("[data-apply-rescue-opt]").first().click();
      await page.waitForTimeout(150);
      const rescueHudTxt = await page.locator(".rescue-hud").innerText();
      if (!/1\s*\/\s*5/.test(rescueHudTxt)) {
        throw new Error(`Expected Rescue Basket HUD 1 / 5 after first swap, got: "${rescueHudTxt}"`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      await checkMobileNoOverflow(page, "learn.html#rescue");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.click("#learn-cheatsheet-btn");
      await page.waitForSelector(".cheatsheet-a4", { timeout: 5000 });
      const csText = await page.locator(".cheatsheet-a4").innerText();
      if (!/Памятка осознанной покупки/i.test(csText)) {
        throw new Error(`Expected A4 cheat-sheet heading, got: "${csText.slice(0, 120)}"`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      await checkMobileNoOverflow(page, "learn.html#cheatsheet");
    }

    // 9. No-WebGL fallback verification (index.html, bathroom.html, deeds.html)
    noWebglBrowser = await chromium.launch({
      executablePath,
      args: ["--disable-3d-apis", "--disable-webgl", "--disable-webgl2"],
    });
    const noWebglCtx = await noWebglBrowser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const noWebglPage = await noWebglCtx.newPage();
    const noWebglPageErrors = [];
    noWebglPage.on("pageerror", (err) => noWebglPageErrors.push(`${noWebglPage.url()}: ${err}`));

    const noWebglPages = ["room.html", "bathroom.html", "deeds.html"];
    const noWebglFallback = {};
    for (const rel of noWebglPages) {
      await noWebglPage.goto(`${BASE_URL}/${rel}`, { waitUntil: "load" });
      await noWebglPage.waitForFunction(
        () => typeof window.__x5Ready === "function" && window.__x5Ready(),
        { timeout: 15000 },
      );
      await noWebglPage.waitForTimeout(250);
      const check = await noWebglPage.evaluate(() => {
        const fb = document.querySelector(".x5-webgl-fallback");
        const fbRect = fb ? fb.getBoundingClientRect() : null;
        const fbStyle = fb ? getComputedStyle(fb) : null;
        const fallbackVisible = Boolean(
          fb &&
            fbStyle &&
            fbStyle.display !== "none" &&
            fbStyle.visibility !== "hidden" &&
            fbRect &&
            fbRect.width > 0 &&
            fbRect.height > 0,
        );
        const dock = document.querySelector("#x5-unified-dock-wrap nav.bottom-dock");
        const dockRect = dock ? dock.getBoundingClientRect() : null;
        const dockButtons = dock ? dock.querySelectorAll("button[data-dock]").length : 0;
        const dockVisible = Boolean(dock && dockRect && dockRect.width > 0 && dockRect.height > 0 && dockButtons >= 4);
        const ready = typeof window.__x5Ready === "function" && Boolean(window.__x5Ready());
        return { fallbackVisible, dockVisible, dockButtons, ready };
      });
      if (!check.fallbackVisible || !check.dockVisible || !check.ready) {
        throw new Error(`No-WebGL fallback check failed on ${rel}: ${JSON.stringify(check)}`);
      }
      noWebglFallback[rel] = check;
    }

    // Verify bottom dock navigation works without WebGL (deeds.html -> room.html via #x5-dock-home)
    await noWebglPage.click("#x5-dock-home");
    await noWebglPage.waitForURL(/\/room\.html(\?.*)?$/, { timeout: 10000 });
    await noWebglPage.waitForFunction(
      () => typeof window.__x5Ready === "function" && window.__x5Ready(),
      { timeout: 15000 },
    );
    noWebglFallback.dockNavWorked = true;
    noWebglFallback.pageErrors = noWebglPageErrors.length;
    if (noWebglPageErrors.length) {
      throw new Error(`No-WebGL pageerror detected: ${JSON.stringify(noWebglPageErrors)}`);
    }
    await noWebglCtx.close();

    const report = {
      icoSha256: icoSha.slice(0, 12),
      foucState,
      firstFrameMs,
      initialTransferKB,
      avgFrameMs: perfNormal.avgFrameMs,
      fpsSwiftShader: perfNormal.fpsSwiftShader,
      cpu4xAvgFrameMs: perfCpu4x.avgFrameMs,
      cpu4xFpsSwiftShader: perfCpu4x.fpsSwiftShader,
      beforeRub,
      afterRub,
      persistedRub,
      isCollapsedDesktop,
      isCollapsedMobile,
      qrRectCount,
      fontScaleTxt,
      showerEmojiX: Math.round(fxBox.x),
      fundCardLinkedMask: cardMaskAndStorage.masked,
      fundSimCredited: `${fundBeforeSim} -> ${fundAfterSim}`,
      embedAudit,
      mecenatLedgerGrew,
      deedsReturnToAudit,
      learnStepCompleted,
      rouletteWinner: {
        winnerId: lastSpin.winnerId,
        landedSliceId: lastSpin.landedSliceId,
        pointerDeg: lastSpin.pointerDeg,
        targetAngleDeg: lastSpin.targetAngleDeg,
      },
      mobileWidths: {
        room: roomMobileOverflow,
        holiday: holidayMobileOverflow,
        fund: fundMobileOverflow,
        games: gamesMobileOverflow,
        deeds: deedsMobileOverflow,
        bathroom: bathroomMobileOverflow,
        ...(learnMobileOverflow ? { learn: learnMobileOverflow } : {}),
      },
      noWebglFallback,
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      badResponses: badResponses.length,
      apiCalls: apiCalls.length,
      externalCalls: externalCalls.length,
    };

    console.log("E2E_VERIFY_OK", JSON.stringify(report));

    if (consoleErrors.length || pageErrors.length || badResponses.length || apiCalls.length || externalCalls.length) {
      throw new Error(`Runtime errors detected: ${JSON.stringify({ consoleErrors, pageErrors, badResponses, apiCalls, externalCalls })}`);
    }
  } finally {
    if (noWebglBrowser) await noWebglBrowser.close();
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("E2E_VERIFY_FAILED:", err);
  process.exit(1);
});
