#!/usr/bin/env node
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
  "judging",
  "art",
  "__pycache__",
]);

const SKIP_FILES = new Set([
  "BULLSEYE.md",
  "package-lock.json",
]);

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

const SECRET_OR_PATH_PATTERNS = [
  { label: "PERSONAL_MACOS_PATH", re: /\/Users\/[A-Za-z0-9._-]+\// },
  { label: "PERSONAL_LINUX_PATH", re: /\/home\/[A-Za-z0-9._-]+\// },
  { label: "PERSONAL_WIN_PATH", re: /[A-Z]:\\Users\\[A-Za-z0-9._-]+\\/ },
  { label: "PRIVATE_KEY_MATERIAL", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: "GITHUB_PAT_SECRET", re: /\bghp_[A-Za-z0-9]{36}\b/ },
  { label: "AWS_ACCESS_KEY", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

const API_URL_ALLOWLIST = new Set([
  "docs/openapi.yaml",
  "src/core/transport.ts",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const SELF_REL = "scripts/check_ip_cleanliness.mjs";
const ENTRY_HTMLS = [
  "index.html",
  "holiday.html",
  "fund.html",
  "learn.html",
  "games.html",
  "deeds.html",
  "bathroom.html",
];
const REQUIRED_LEGAL_FILES = ["LICENSE", "THIRD_PARTY_NOTICES.md"];

const violations = [];

function parseGlbJsonChunk(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") {
    throw new Error("Invalid GLB header");
  }
  const jsonLen = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  // 0x4E4F534A === "JSON" in little-endian
  if (chunkType !== 0x4e4f534a || 20 + jsonLen > buf.length) {
    throw new Error("Invalid GLB JSON chunk");
  }
  const jsonText = buf.slice(20, 20 + jsonLen).toString("utf8");
  JSON.parse(jsonText);
  return jsonText;
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");

    if (entry.isDirectory()) {
      walk(full);
      continue;
    }

    if (SKIP_FILES.has(rel)) continue;
    if (entry.name.startsWith("arena_") && rel.startsWith("scripts/blender/")) {
      continue;
    }

    const stat = fs.statSync(full);
    if (stat.size > MAX_FILE_BYTES) {
      violations.push(`FILE_TOO_LARGE (${(stat.size / 1024 / 1024).toFixed(2)} MB): ${rel}`);
    }

    const ext = path.extname(entry.name).toLowerCase();

    if (ext === ".glb") {
      try {
        parseGlbJsonChunk(full);
      } catch (err) {
        violations.push(`GLB_PARSE_ERROR: ${rel} (${err.message})`);
      }
      continue;
    }

    if (!TEXT_EXTS.has(ext) || rel === SELF_REL) continue;

    const text = fs.readFileSync(full, "utf8");

    for (const { label, re } of SECRET_OR_PATH_PATTERNS) {
      if (re.test(text)) {
        violations.push(`${label}: ${rel}`);
      }
    }

    if (
      !API_URL_ALLOWLIST.has(rel) &&
      (rel.startsWith("src/") || rel.endsWith(".html"))
    ) {
      if (/(?:fetch|axios)\s*\(\s*["'`]https?:\/\//i.test(text)) {
        violations.push(`RUNTIME_EXTERNAL_FETCH: ${rel}`);
      }
      if (/\/api\/v1\//.test(text)) {
        violations.push(`HARDCODED_API_PREFIX: ${rel}`);
      }
    }
  }
}

walk(ROOT);

for (const legalFile of REQUIRED_LEGAL_FILES) {
  if (!fs.existsSync(path.join(ROOT, legalFile))) {
    violations.push(`MISSING_LEGAL_FILE: ${legalFile}`);
  }
}

for (const fav of ["public/favicon.svg", "public/favicon.ico"]) {
  const full = path.join(ROOT, fav);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    violations.push(`MISSING_OR_EMPTY_FAVICON: ${fav}`);
  }
}

for (const htmlFile of ENTRY_HTMLS) {
  const full = path.join(ROOT, htmlFile);
  if (!fs.existsSync(full)) continue;
  const text = fs.readFileSync(full, "utf8");
  if (!text.includes('id="x5-fouc-guard"')) {
    violations.push(`MISSING_FOUC_GUARD: ${htmlFile}`);
  }
  if (!text.includes('href="./favicon.svg"') || !text.includes('href="./favicon.ico"')) {
    violations.push(`MISSING_FAVICON_LINK: ${htmlFile}`);
  }
}

if (violations.length > 0) {
  console.error("COMPLIANCE_GATE_FAILED:");
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log("IP_GATE_OK: 0 violations (licenses, secrets, paths, GLB integrity, offline static checks).");
