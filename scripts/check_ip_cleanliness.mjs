#!/usr/bin/env node
import crypto from "crypto";
import fs from "fs";
import path from "path";

const ROOT = path.resolve(import.meta.dirname, "..");

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".playwright-cli",
  ".playwright-verify",
  "x5-grechka-submission",
]);

const FORBIDDEN_PATH_TOKENS = [
  "goldapple",
  "gold_apple",
  "birkholz",
  "/elf.glb",
  "tamagotchi-prototype",
  "tamagotchi-clone",
  "building_ref",
  "furniture_ref",
  "graphiklcg",
  "drukcyr",
  "drukwide",
  "neuemontreal",
  "/_next",
  "\\_next",
  "original.html",
  "patch_mascot_skin_glb",
];

const TEXT_EXTS = new Set([
  ".js",
  ".mjs",
  ".ts",
  ".tsx",
  ".html",
  ".css",
  ".json",
  ".md",
  ".py",
  ".sh",
  ".yaml",
  ".yml",
]);

const FORBIDDEN_TEXT_REGEXES = [
  /gold\s*apple/i,
  /goldapple/i,
  /tcdn\.goldapple/i,
  /birkholz/i,
  /золот(?:ое|ого|ому|ым|ом)\s+яблок/i,
  /beauties-balance/i,
  /beautyelf/i,
  /GraphikLCG/i,
  /Druk\s*Cyr/i,
  /DrukWide/i,
  /NeueMontreal/i,
  /tamagotchi-clone/i,
  /tamagotchi-prototype/i,
  /room-3d\.html/i,
  /(?:^|[-_\W])zya(?:$|[-_\W])/i,
  /plekhanov|плеханов/i,
  /(?:^|[\s(«"'])рэу(?:$|[\s)»"'.,!?])/i,
  /спа-маск|act-mask|tier-spa|spaMaskGroup|createSpaSheetMaskGeometry/i,
];

const API_URL_ALLOWLIST = new Set([
  "docs/openapi.yaml",
  "src/core/transport.ts",
]);

const FORBIDDEN_GLB_TOKENS = [
  "elf-rig",
  "beauty-perfume",
  "beauty-cream",
  "beauty-patches",
  "beauty-mask",
  "beauty-serum",
  "birkholz",
  "buku1",
  "hair-base",
  "head-base",
  "outerwear-base",
  "pants-1-1",
  "bath-foam",
  "bath-done",
  "interaction-01",
  "interaction-02",
  "\"idle-01\"",
  "\"idle-02\"",
  "\"idle-03\"",
  "\"idle-04\"",
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const SELF_REL = "scripts/check_ip_cleanliness.mjs";
const FORBIDDEN_ICO_SHA256 = new Set([
  "418e7f2e7a3696b4ac3b84f4d7585df2e8872d40e141cbc2ce2da59f8e702057",
]);
const ENTRY_HTMLS = ["index.html", "holiday.html", "fund.html", "learn.html", "games.html", "deeds.html", "bathroom.html"];

const violations = [];

function parseGlbJsonChunk(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") {
    throw new Error("Invalid GLB header");
  }
  const jsonLen = buf.readUInt32LE(12);
  const chunkType = buf.toString("ascii", 16, 20);
  if (chunkType !== "JSON" || 20 + jsonLen > buf.length) {
    throw new Error("Invalid GLB JSON chunk");
  }
  return buf.slice(20, 20 + jsonLen).toString("utf8");
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");

    for (const tok of FORBIDDEN_PATH_TOKENS) {
      if (rel.toLowerCase().includes(tok.toLowerCase())) {
        violations.push(`FORBIDDEN_PATH [${tok}]: ${rel}`);
      }
    }

    if (entry.isDirectory()) {
      walk(full);
      continue;
    }

    const stat = fs.statSync(full);
    if (stat.size > MAX_FILE_BYTES) {
      violations.push(
        `FILE_TOO_LARGE (${(stat.size / 1024 / 1024).toFixed(2)} MB > 5 MB): ${rel}`,
      );
    }

    if (rel === SELF_REL || rel === "THIRD_PARTY_NOTICES.md") {
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (TEXT_EXTS.has(ext)) {
      const text = fs.readFileSync(full, "utf8");
      for (const re of FORBIDDEN_TEXT_REGEXES) {
        if (re.test(text)) {
          violations.push(`FORBIDDEN_TEXT [${re}]: ${rel}`);
        }
      }
      if (!API_URL_ALLOWLIST.has(rel)) {
        if (/\/api\/v1\b/i.test(text) || /fetch\s*\(\s*["'`]\/api\/v1/i.test(text)) {
          violations.push(`FORBIDDEN_RAW_API_URL: ${rel}`);
        }
      }
    }

    if (ext === ".ico") {
      const sha = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
      if (FORBIDDEN_ICO_SHA256.has(sha)) {
        violations.push(`FORBIDDEN_LEGACY_ICON_HASH: ${rel}`);
      }
    }

    if (ext === ".glb") {
      try {
        const jsonChunk = parseGlbJsonChunk(full).toLowerCase();
        for (const tok of FORBIDDEN_GLB_TOKENS) {
          if (jsonChunk.includes(tok)) {
            violations.push(`FORBIDDEN_GLB_CHUNK [${tok}]: ${rel}`);
          }
        }
      } catch (err) {
        violations.push(`INVALID_GLB (${err.message}): ${rel}`);
      }
    }
  }
}

walk(ROOT);

if (!fs.existsSync(path.join(ROOT, "public/favicon.svg"))) {
  violations.push("MISSING_X5_FAVICON_SVG: public/favicon.svg");
}
for (const htmlFile of ENTRY_HTMLS) {
  const htmlPath = path.join(ROOT, htmlFile);
  if (!fs.existsSync(htmlPath)) {
    violations.push(`MISSING_ENTRY_HTML: ${htmlFile}`);
    continue;
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  if (!html.includes('<link rel="icon"')) {
    violations.push(`MISSING_ICON_LINK_TAG: ${htmlFile}`);
  }
  if (!html.includes('href="/src/styles/x5-ui.css"')) {
    violations.push(`MISSING_HEAD_CSS_LINK (FOUC guard): ${htmlFile}`);
  }
}

if (violations.length > 0) {
  console.error(`IP_GATE_FAILED (${violations.length} violations):`);
  for (const v of violations) {
    console.error("  -", v);
  }
  process.exit(1);
}

console.log("IP_GATE_OK");
