"use strict";

const fs = require("fs");
const path = require("path");

function findFlutterRoot(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    if (fs.existsSync(path.join(dir, "pubspec.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function readPubspecName(root) {
  try {
    const text = fs.readFileSync(path.join(root, "pubspec.yaml"), "utf8");
    const m = text.match(/^name:\s*(\S+)/m);
    return m ? m[1] : "app";
  } catch {
    return "app";
  }
}

function readAndroidPackage(root) {
  const candidates = [
    path.join(root, "android/app/build.gradle.kts"),
    path.join(root, "android/app/build.gradle"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const m =
      text.match(/applicationId\s*=\s*["']([^"']+)["']/) ||
      text.match(/applicationId\s+["']([^"']+)["']/);
    if (m) return m[1];
  }
  return "";
}

function readIosBundleId(root) {
  const pbx = path.join(root, "ios/Runner.xcodeproj/project.pbxproj");
  if (!fs.existsSync(pbx)) return "";
  const text = fs.readFileSync(pbx, "utf8");
  const matches = [...text.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)]
    .map((m) => m[1].trim())
    .filter((id) => id && !id.includes("RunnerTests") && !id.includes("$"));
  return matches[0] || "";
}

function assertFlutterProject(root) {
  if (!root) {
    throw new Error(
      "No Flutter project found (missing pubspec.yaml). Run from the Flutter project root."
    );
  }
  if (!fs.existsSync(path.join(root, "android"))) {
    throw new Error(`No android/ folder under ${root}`);
  }
  if (!fs.existsSync(path.join(root, "ios"))) {
    throw new Error(`No ios/ folder under ${root}`);
  }
}

module.exports = {
  findFlutterRoot,
  readPubspecName,
  readAndroidPackage,
  readIosBundleId,
  assertFlutterProject,
};
