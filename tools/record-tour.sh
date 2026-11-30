#!/usr/bin/env bash
# Record N minutes of Self-Driving Tour Mode (?tour=lights) to a local 1080p 30 fps MP4 under data/work/.
# Uses the real GPU through tools/browser.sh (Edge or Brave on macOS; Metal).
# Local recording only: never uploads, never streams.
#
# Usage:
#   tools/record-tour.sh [--minutes N | --seconds S] [--area mabou] [--date 2026-12-20] [--time 20:30]
#                        [--weather clear|snow|overcast|fog|rain] [--live] [--out data/work/tour-recordings/out.mp4]
#                        [--windowed]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/browser.sh"
ORIG_ARGS=("$@")

MINUTES="10"
SECONDS_ARG=""
AREA="mabou"
TOUR_KIND="lights"
DATE_ARG="2026-12-20"
TIME_ARG="20:30"
WEATHER_ARG=""
LIVE_MODE="0"
OUT_MP4=""
WINDOWED="0"
WIDTH="1920"
HEIGHT="1080"
FPS="30"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --minutes) MINUTES="$2"; shift 2 ;;
    --seconds) SECONDS_ARG="$2"; shift 2 ;;
    --area) AREA="$2"; shift 2 ;;
    --tour) TOUR_KIND="$2"; shift 2 ;;
    --date) DATE_ARG="$2"; shift 2 ;;
    --time) TIME_ARG="$2"; shift 2 ;;
    --weather) WEATHER_ARG="$2"; shift 2 ;;
    --live) LIVE_MODE="1"; shift ;;
    --out) OUT_MP4="$2"; shift 2 ;;
    --windowed) WINDOWED="1"; shift ;;
    --width) WIDTH="$2"; shift 2 ;;
    --height) HEIGHT="$2"; shift 2 ;;
    --fps) FPS="$2"; shift 2 ;;
    -h|--help)
      sed -n '2,10p' "$0"
      exit 0
      ;;
    *)
      echo "record-tour.sh: unknown option $1" >&2
      exit 2
      ;;
  esac
done

if [[ -n "$SECONDS_ARG" ]]; then
  DURATION="$SECONDS_ARG"
else
  DURATION="$(python3 -c 'import sys; print(max(5, int(round(float(sys.argv[1]) * 60))))' "$MINUTES")"
fi

if [[ -z "$OUT_MP4" ]]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  OUT_MP4="$ROOT/data/work/tour-recordings/tour-${AREA}-${STAMP}.mp4"
fi

# Validate output path stays strictly under data/work/ (git-ignored) before creating any directories.
OUT_MP4="$(node -e "import(process.argv[2]).then(m => console.log(m.assertLocalWorkOutput(process.argv[3], process.argv[4])))" validate "$ROOT/tools/record-tour.mjs" "$OUT_MP4" "$ROOT")"
mkdir -p "$(dirname "$OUT_MP4")"

browser_ports "${ORIG_ARGS[@]}"
OUT="$(dirname "$OUT_MP4")"
cd "$ROOT/web"
browser_typecheck

if [[ "$WINDOWED" == "1" ]]; then
  # Windowed real-GPU mode on macOS (Edge or Brave) with the same slot/server lifecycle.
  trap 'finish_check $?' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  BROWSER_LOG_DIR="$(mktemp -d "$OUT/browser-logs-XXXXXX")"
  PROFILE="$(mktemp -d "${TMPDIR:-/tmp}/mmm-shots-XXXXXX")"
  acquire_browser_slot
  start_owned server "$BROWSER_LOG_DIR/vite.log" node "$ROOT/web/node_modules/vite/bin/vite.js" --strictPort --host 127.0.0.1 --port "$WEB"
  SERVER="$OWNED_PID"
  BROWSER_BIN="${CHROMIUM_BIN:-}"
  if [[ -z "$BROWSER_BIN" ]]; then
    for app in "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
               "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
               "/Applications/Chromium.app/Contents/MacOS/Chromium" \
               "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
      if [[ -x "$app" ]]; then BROWSER_BIN="$app"; break; fi
    done
  fi
  if [[ -z "$BROWSER_BIN" ]]; then echo "record-tour.sh: no Chromium-family browser found" >&2; exit 2; fi
  start_owned browser "$BROWSER_LOG_DIR/browser.log" "$BROWSER_BIN" \
    --remote-debugging-port="$CDP" --user-data-dir="$PROFILE" --no-first-run \
    --use-angle=metal --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required \
    --disable-extensions --disable-background-networking --disable-default-apps \
    --window-size="$WIDTH,$HEIGHT" about:blank
  BROWSER_PID="$OWNED_PID"
  for _ in $(seq 1 80); do
    if curl --max-time 1 -fsS -o /dev/null "http://127.0.0.1:$CDP/json/version" 2>/dev/null && \
       curl --max-time 1 -fsS -o /dev/null "http://127.0.0.1:$WEB/" 2>/dev/null; then
      break
    fi
    sleep 0.25
  done
  node "$ROOT/tools/gpu-proof.mjs" "$CDP" "$BROWSER_LOG_DIR/gpu.json"
else
  start_check "$WIDTH" "$HEIGHT"
fi

QUERY="tour=${TOUR_KIND}&area=${AREA}&exag=1.5"
if [[ "$LIVE_MODE" != "1" ]]; then
  QUERY="${QUERY}&res=1&shadows=1&playerDate=${DATE_ARG}&playerTime=${TIME_ARG}"
  if [[ -n "$WEATHER_ARG" ]]; then QUERY="${QUERY}&weather=${WEATHER_ARG}"; fi
fi
URL="http://127.0.0.1:${WEB}/?${QUERY}"

CDP_PORT="$CDP" run_check node "$ROOT/tools/record-tour.mjs" \
  --url "$URL" --out "$OUT_MP4" --seconds "$DURATION" --width "$WIDTH" --height "$HEIGHT" --fps "$FPS" --cdp-port "$CDP"
