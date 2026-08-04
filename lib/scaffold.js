"use strict";

const fs = require("fs");
const path = require("path");

function walkFiles(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, base));
    } else {
      out.push({ abs: full, rel: path.relative(base, full) });
    }
  }
  return out;
}

function render(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) return `{{${key}}}`;
    const val = vars[key];
    return val == null ? "" : String(val);
  });
}

function copyTemplateTree(srcDir, destDir, vars, { force = false } = {}) {
  const files = walkFiles(srcDir);
  const written = [];
  const skipped = [];

  for (const { abs, rel } of files) {
    const dest = path.join(destDir, rel);
    if (fs.existsSync(dest) && !force) {
      skipped.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const raw = fs.readFileSync(abs, "utf8");
    const isBinary = /\.(png|jpg|jpeg|gif|webp|jks|p8|p12)$/i.test(rel);
    if (isBinary) {
      fs.copyFileSync(abs, dest);
    } else {
      fs.writeFileSync(dest, render(raw, vars), "utf8");
    }
    if (/\.(sh)$/i.test(rel) || /(^|\/)distribute_menu\.sh$/.test(rel)) {
      try {
        fs.chmodSync(dest, 0o755);
      } catch {
        /* ignore on platforms without chmod */
      }
    }
    written.push(rel);
  }

  return { written, skipped };
}

function writeEnvFile(filePath, lines, { force = false } = {}) {
  if (fs.existsSync(filePath) && !force) {
    return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lines.filter((l) => l != null).join("\n") + "\n", "utf8");
  return true;
}

const GITIGNORE_BLOCK = `
# Fastlane (added by flutter-fastlane-setup)
**/fastlane/.env
**/fastlane/report.xml
**/fastlane/Preview.html
**/fastlane/screenshots/**/*.png
**/fastlane/test_output
**/fastlane/README.md
**/vendor/bundle/
android/key.properties
**/*.jks
**/*.keystore
**/*.p8
**/*.p12
**/*.mobileprovision
**/*.cer
firebase-service-account*.json
play-service-account*.json
`.trim();

function ensureGitignore(root) {
  const gi = path.join(root, ".gitignore");
  let existing = "";
  if (fs.existsSync(gi)) {
    existing = fs.readFileSync(gi, "utf8");
  }
  if (existing.includes("**/fastlane/.env")) {
    return false;
  }
  const next =
    (existing.trimEnd() ? existing.trimEnd() + "\n\n" : "") +
    GITIGNORE_BLOCK +
    "\n";
  fs.writeFileSync(gi, next, "utf8");
  return true;
}

module.exports = {
  walkFiles,
  render,
  copyTemplateTree,
  writeEnvFile,
  ensureGitignore,
};
