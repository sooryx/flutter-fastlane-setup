#!/usr/bin/env bash
# Interactive picker for make distribute targets.
# On low-disk build failure: offer cleanup, then rerun the same selection.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

LOG_FILE="$(mktemp -t flutter-distribute.XXXXXX)"
trap 'rm -f "$LOG_FILE"' EXIT

pick() {
  local prompt="$1"
  shift
  local options=("$@")
  local i choice
  echo "" >&2
  echo "$prompt" >&2
  for i in "${!options[@]}"; do
    printf "  %d) %s\n" "$((i + 1))" "${options[$i]}" >&2
  done
  while true; do
    printf "Choice [1-%d]: " "${#options[@]}" >&2
    read -r choice
    if [[ "$choice" =~ ^[0-9]+$ ]] \
      && (( choice >= 1 && choice <= ${#options[@]} )); then
      echo "${options[$((choice - 1))]}"
      return
    fi
    echo "Invalid choice." >&2
  done
}

free_mb() {
  local avail
  avail="$(df -m /System/Volumes/Data 2>/dev/null | awk 'NR==2 {print $4}')"
  if [[ -z "$avail" ]]; then
    avail="$(df -m / | awk 'NR==2 {print $4}')"
  fi
  echo "${avail:-0}"
}

is_low_disk() {
  local mb
  mb="$(free_mb)"
  (( mb < 4096 ))
}

log_looks_like_disk_full() {
  local file="$1"
  grep -Eiq 'no space left|ENOSPC|disk.?full|out of disk|not enough (disk )?space|low disk' "$file" 2>/dev/null
}

warn_disk() {
  local mb
  mb="$(free_mb)"
  echo "Disk free: ${mb} MB" >&2
  if is_low_disk; then
    echo "⚠ Low disk (< 4 GB). iOS/Android release builds often fail." >&2
  fi
}

cleanup_flutter() {
  echo ""
  echo "→ flutter clean"
  (cd "$ROOT" && flutter clean)
  echo "→ done (flutter clean). Free now: $(free_mb) MB"
}

cleanup_dev_cleaner() {
  echo ""
  echo "→ downloading / running jemishavasoya/dev-cleaner"
  local script="$ROOT/dev-cleanup.sh"
  curl -fsSL \
    "https://raw.githubusercontent.com/jemishavasoya/dev-cleaner/main/dev-cleaner.sh" \
    -o "$script"
  chmod +x "$script"
  (cd "$ROOT" && ./dev-cleanup.sh)
  echo "→ done (dev-cleaner). Free now: $(free_mb) MB"
}

offer_disk_recovery() {
  echo ""
  echo "Build failed — likely low disk (free: $(free_mb) MB)."
  local choice
  choice=$(pick "Free space, then retry the same task?" \
    "flutter clean" \
    "dev-cleaner (DerivedData, caches, etc.)" \
    "skip cleanup / abort")
  case "$choice" in
    "flutter clean")
      cleanup_flutter
      return 0
      ;;
    "dev-cleaner (DerivedData, caches, etc.)")
      cleanup_dev_cleaner
      return 0
      ;;
    *)
      echo "Aborted."
      return 1
      ;;
  esac
}

run_android() {
  local lane="$1"
  (cd android && bundle exec fastlane android "$lane")
}

run_ios() {
  local lane="$1"
  (cd ios && bundle exec fastlane ios "$lane")
}

run_selected() {
  local lane="$1"
  case "$PLATFORM" in
    android) run_android "$lane" ;;
    ios)     run_ios "$lane" ;;
    both)
      run_android "$lane"
      run_ios "$lane"
      ;;
  esac
}

ACTION=$(pick "What to run?" \
  "beta (build + upload)" \
  "build_only (no upload)" \
  "verify (credentials only)" \
  "quit")

case "$ACTION" in
  quit) echo "Aborted."; exit 0 ;;
esac

PLATFORM=$(pick "Platform?" android ios both)

APP_ENV="staging"
NOTES=""
if [[ "$ACTION" != "verify (credentials only)" ]]; then
  APP_ENV=$(pick "Backend ENV? (same bundle id; only API host changes)" \
    dev staging uat prod)
  printf "Release notes (Enter = latest commit): " >&2
  read -r NOTES || true
fi

echo ""
warn_disk
echo "→ action=$ACTION  platform=$PLATFORM  ENV=$APP_ENV"
if [[ -n "${NOTES}" ]]; then
  echo "→ notes=$NOTES"
fi
printf "Proceed? [Y/n]: " >&2
read -r confirm || true
confirm="${confirm:-Y}"
case "$confirm" in
  Y|y|yes|YES) ;;
  *) echo "Aborted."; exit 0 ;;
esac

export APP_ENV
export RELEASE_NOTES="${NOTES}"

lane="beta"
case "$ACTION" in
  "beta (build + upload)") lane="beta" ;;
  "build_only (no upload)") lane="build_only" ;;
  "verify (credentials only)") lane="verify" ;;
esac

attempt=1
while true; do
  echo ""
  echo "═══ attempt $attempt ═══"
  set +e
  run_selected "$lane" 2>&1 | tee "$LOG_FILE"
  status=${PIPESTATUS[0]}
  set -e

  if (( status == 0 )); then
    echo "Done."
    if [[ "$lane" == "beta" ]]; then
      printf "Notify Slack about this release? [Y/n]: " >&2
      read -r slack_confirm || true
      slack_confirm="${slack_confirm:-Y}"
      case "$slack_confirm" in
        Y|y|yes|YES)
          bash "$ROOT/scripts/slack_notify_release.sh" \
            --platform "$PLATFORM" \
            --env "$APP_ENV" \
            --lane "$lane" \
            --notes "${NOTES}"
          ;;
        *)
          echo "Slack notify skipped."
          ;;
      esac
    fi
    exit 0
  fi

  if is_low_disk || log_looks_like_disk_full "$LOG_FILE"; then
    if offer_disk_recovery; then
      attempt=$((attempt + 1))
      continue
    fi
    exit "$status"
  fi

  echo ""
  echo "Failed (exit $status) — not treated as low-disk. Free: $(free_mb) MB"
  exit "$status"
done
