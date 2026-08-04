#!/usr/bin/env bash
# Post a release note to Slack. Used by local `make`; CI can call the same script.
#
# Auth (pick one):
#   SLACK_USER_TOKEN  + SLACK_CHANNEL   ← posts as YOU (xoxp- user token)
#   SLACK_BOT_TOKEN   + SLACK_CHANNEL   ← posts as the bot app
#   SLACK_WEBHOOK_URL                   ← Incoming Webhook (simplest)
#
# Optional config file: {{SLACK_CONFIG_DIR}}/slack.env
#
# Usage:
#   scripts/slack_notify_release.sh --platform ios --env staging --lane beta --notes "otp fix"
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="{{APP_NAME}}"

# Prefer explicit override, then ~/.config/<app>/slack.env
SLACK_ENV_FILE="${SLACK_ENV_FILE:-$HOME/.config/${APP_NAME}/slack.env}"
SLACK_ENV_FILE="${SLACK_ENV_FILE/#\~/$HOME}"

if [[ -f "$SLACK_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a
  # shellcheck source=/dev/null
  source "$SLACK_ENV_FILE"
  set +a
fi

PLATFORM=""
APP_ENV=""
LANE=""
NOTES=""
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --platform) PLATFORM="$2"; shift 2 ;;
    --env)      APP_ENV="$2"; shift 2 ;;
    --lane)     LANE="$2"; shift 2 ;;
    --notes)    NOTES="$2"; shift 2 ;;
    --dry-run)  DRY_RUN=1; shift ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

PLATFORM="${PLATFORM:-unknown}"
APP_ENV="${APP_ENV:-staging}"
LANE="${LANE:-beta}"

VERSION="$(
  awk '/^version:/ {print $2; exit}' "$ROOT/pubspec.yaml" 2>/dev/null | cut -d+ -f1
)"
VERSION="${VERSION:-unknown}"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo "?")"
COMMIT_MSG="$(git -C "$ROOT" log -1 --pretty=%s 2>/dev/null || echo "")"
ACTOR="${SLACK_NOTIFY_AS:-${GITLAB_USER_NAME:-${USER:-dev}}}"
BRANCH="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo "?")"

NOTES_LINE="${NOTES:-$COMMIT_MSG}"
case "$PLATFORM" in
  android) DEST="Firebase App Distribution" ;;
  ios)     DEST="TestFlight" ;;
  both)    DEST="Firebase + TestFlight" ;;
  *)       DEST="distribution" ;;
esac

TEXT=$(cat <<EOF
🚀 *New build released* by ${ACTOR}
• *App:* ${APP_NAME} \`${VERSION}\`
• *Platform:* ${PLATFORM}
• *ENV:* \`${APP_ENV}\`
• *Lane:* ${LANE} → ${DEST}
• *Branch:* \`${BRANCH}\` (\`${COMMIT}\`)
• *Notes:* ${NOTES_LINE}
EOF
)

if (( DRY_RUN )); then
  echo "[dry-run] would post:"
  echo "$TEXT"
  exit 0
fi

json_payload_api() {
  CHANNEL="$1" TEXT="$2" python3 - <<'PY'
import json, os
print(json.dumps({
    "channel": os.environ["CHANNEL"],
    "text": os.environ["TEXT"],
    "unfurl_links": False,
}))
PY
}

json_payload_webhook() {
  TEXT="$1" python3 - <<'PY'
import json, os
print(json.dumps({"text": os.environ["TEXT"]}))
PY
}

if [[ -n "${SLACK_BOT_TOKEN:-}${SLACK_USER_TOKEN:-}" ]]; then
  TOKEN="${SLACK_USER_TOKEN:-$SLACK_BOT_TOKEN}"
  CHANNEL="${SLACK_CHANNEL:-}"
  if [[ -z "$CHANNEL" ]]; then
    echo "SLACK_CHANNEL required when using a Slack token" >&2
    exit 1
  fi
  PAYLOAD="$(json_payload_api "$CHANNEL" "$TEXT")"
  RESP="$(curl -fsS -X POST https://slack.com/api/chat.postMessage \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-type: application/json; charset=utf-8" \
    --data "$PAYLOAD")"
  OK="$(python3 -c "import json,sys; print(json.load(sys.stdin).get('ok'))" <<<"$RESP")"
  if [[ "$OK" != "True" ]]; then
    echo "Slack API error: $RESP" >&2
    exit 1
  fi
  echo "→ Slack notified (API → $CHANNEL)"
  exit 0
fi

if [[ -n "${SLACK_WEBHOOK_URL:-}" ]]; then
  PAYLOAD="$(json_payload_webhook "$TEXT")"
  curl -fsS -X POST -H "Content-type: application/json" \
    --data "$PAYLOAD" "$SLACK_WEBHOOK_URL" >/dev/null
  echo "→ Slack notified (webhook)"
  exit 0
fi

echo "Slack skipped — configure $SLACK_ENV_FILE (see scripts/slack.env.example)." >&2
exit 0
