#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const BLOCKED_PATH_RULES = [
  { label: ".research/", test: (p) => p === ".research" || p.startsWith(".research/") },
  { label: ".context/", test: (p) => p === ".context" || p.startsWith(".context/") },
  { label: ".brand-work/", test: (p) => p === ".brand-work" || p.startsWith(".brand-work/") },
  { label: "WORK/", test: (p) => p === "WORK" || p.startsWith("WORK/") },
  { label: "AGENTS.md", test: (p) => path.basename(p) === "AGENTS.md" },
  { label: "CLAUDE.md", test: (p) => path.basename(p) === "CLAUDE.md" },
  { label: "GEMINI.md", test: (p) => path.basename(p) === "GEMINI.md" },
  { label: ".cursorrules", test: (p) => path.basename(p) === ".cursorrules" },
  {
    label: ".env.local / .env",
    test: (p) => {
      const base = path.basename(p);
      return (base === ".env" || base.startsWith(".env.")) && base !== ".env.example";
    },
  },
  { label: "*.db / *.sqlite", test: (p) => /\.(db|sqlite|sqlite3)$/i.test(p) },
  { label: "target/", test: (p) => p === "target" || p.startsWith("target/") },
  { label: "node_modules/", test: (p) => p.includes("node_modules/") },
  { label: ".next/", test: (p) => p.includes(".next/") },
];

const STELLAR_SECRET_RE = /\bS[A-Z2-7]{55}\b/g;

const DOC_LEAK_PATTERNS = [
  ".research/",
  ".context/",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "(verified against",
  "verified on 20",
];

const SKIP_CONTENT_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".wasm",
  ".woff",
  ".woff2",
  ".lock",
]);

function main() {
  const raw = execSync("git ls-files", { cwd: ROOT, encoding: "utf8" });
  const files = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const violations = [];

  for (const relPath of files) {
    for (const rule of BLOCKED_PATH_RULES) {
      if (rule.test(relPath)) {
        violations.push(`Blocked tracked path (${rule.label}): ${relPath}`);
      }
    }

    const ext = path.extname(relPath).toLowerCase();
    if (SKIP_CONTENT_EXTS.has(ext) || path.basename(relPath) === "package-lock.json") {
      continue;
    }

    const fullPath = path.join(ROOT, relPath);
    let content;
    try {
      content = readFileSync(fullPath, "utf8");
    } catch {
      continue;
    }

    // Check for leaked Stellar secret keys (S + 55 base32 chars)
    const secretMatches = content.match(STELLAR_SECRET_RE);
    if (secretMatches && secretMatches.length > 0) {
      violations.push(
        `Potential Stellar secret key detected (${secretMatches.length} match(es)) in: ${relPath}`,
      );
    }

    // Check public markdown docs for private kitchen references
    if (relPath === "README.md" || relPath === "AI_USAGE.md" || relPath.startsWith("docs/")) {
      for (const pattern of DOC_LEAK_PATTERNS) {
        if (content.includes(pattern)) {
          violations.push(`Private working reference "${pattern}" leaked in public doc: ${relPath}`);
        }
      }
    }
  }

  if (violations.length > 0) {
    console.error("HYGIENE CHECK FAILED:");
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(`HYGIENE CHECK PASSED: ${files.length} tracked files scanned, 0 violations.`);
}

main();
