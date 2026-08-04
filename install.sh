#!/usr/bin/env bash
# flutter-fastlane-setup — one-shot installer (dev-cleaner style)
#
# Downloads the latest package from GitHub, runs the Node CLI, then exits.
# No npm install / npx required beyond Node 18+.
#
# Usage (from your Flutter project root):
#   curl -fsSL https://raw.githubusercontent.com/sooryx/flutter-fastlane-setup/main/install.sh | bash
#
# Or download and run:
#   curl -fsSL https://raw.githubusercontent.com/sooryx/flutter-fastlane-setup/main/install.sh \
#     -o flutter-fastlane-setup.sh && chmod +x flutter-fastlane-setup.sh && ./flutter-fastlane-setup.sh
#
# Options are passed to the CLI (e.g. --skip-env, --force, --android-only).
#   ./flutter-fastlane-setup.sh --refresh          # re-download package cache
#   ./flutter-fastlane-setup.sh --skip-env --yes   # scaffold files only
#
# Env overrides:
#   FLUTTER_FASTLANE_SETUP_REPO   default: sooryx/flutter-fastlane-setup
#   FLUTTER_FASTLANE_SETUP_BRANCH default: main
#   FLUTTER_FASTLANE_SETUP_CACHE  default: ~/.cache/flutter-fastlane-setup
set -euo pipefail

REPO="${FLUTTER_FASTLANE_SETUP_REPO:-sooryx/flutter-fastlane-setup}"
BRANCH="${FLUTTER_FASTLANE_SETUP_BRANCH:-main}"
CACHE_ROOT="${FLUTTER_FASTLANE_SETUP_CACHE:-${HOME}/.cache/flutter-fastlane-setup}"
PKG_DIR="${CACHE_ROOT}/${BRANCH}"
CLI="${PKG_DIR}/bin/flutter-fastlane-setup.js"
TARBALL_URL="https://codeload.github.com/${REPO}/tar.gz/${BRANCH}"

# Strip installer-only flags before forwarding to Node CLI.
CLI_ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --refresh)
      rm -rf "$PKG_DIR"
      shift
      ;;
    --help|-h)
      cat <<'EOF'
flutter-fastlane-setup installer

  curl -fsSL https://raw.githubusercontent.com/sooryx/flutter-fastlane-setup/main/install.sh | bash

Installer flags:
  --refresh   Re-download package from GitHub (ignores cache)
  -h, --help  This help

All other flags are passed to the setup CLI (--skip-env, --force, --yes, …).
Requires Node.js 18+. Run from a Flutter project root (pubspec.yaml + android/ + ios/).
EOF
      exit 0
      ;;
    *)
      CLI_ARGS+=("$1")
      shift
      ;;
  esac
done

need_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "error: Node.js 18+ is required (https://nodejs.org)" >&2
    exit 1
  fi
  node -e '
    const v = process.versions.node.split(".").map(Number);
    if (v[0] < 18) {
      console.error("error: Node.js 18+ required (found " + process.versions.node + ")");
      process.exit(1);
    }
  '
}

download_package() {
  echo "→ downloading ${REPO}@${BRANCH}"
  mkdir -p "$PKG_DIR"
  if ! curl -fsSL "$TARBALL_URL" | tar -xz -C "$PKG_DIR" --strip-components=1; then
    rm -rf "$PKG_DIR"
    echo "error: failed to download ${TARBALL_URL}" >&2
    exit 1
  fi
  if [[ ! -f "$CLI" ]]; then
    rm -rf "$PKG_DIR"
    echo "error: package missing bin/flutter-fastlane-setup.js after download" >&2
    exit 1
  fi
  echo "→ cached at ${PKG_DIR}"
}

main() {
  need_node

  if [[ ! -f "$CLI" ]]; then
    download_package
  else
    echo "→ using cached package (${PKG_DIR})"
    echo "  (pass --refresh to re-download)"
  fi

  echo ""
  exec node "$CLI" "${CLI_ARGS[@]}"
}

main
