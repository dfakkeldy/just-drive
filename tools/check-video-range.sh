#!/usr/bin/env bash
# Local workerd check for /video/*.mp4 byte-range responses using deploy/wrangler.jsonc
# and a small synthetic site folder (no data/ needed). Never installs Wrangler, logs in or deploys.
#   VIDEO_RANGE_PORT=5394 tools/check-video-range.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${VIDEO_RANGE_PORT:-5394}"
source "$ROOT/tools/wrangler.sh"
mmm_select_wrangler --require-origin-flag || exit $?
WORK="$(mktemp -d "${TMPDIR:-/tmp}/mmm-video-range-XXXXXX")"
SERVED=""
cleanup() {
  [[ -z "$SERVED" ]] || { kill "$SERVED" 2>/dev/null || true; wait "$SERVED" 2>/dev/null || true; }
  rm -rf "$WORK" || true
}
trap cleanup EXIT

# Build a small synthetic site folder with _headers, manifests and synthetic MP4 files.
mkdir -p "$WORK/site/video"
cp "$ROOT/deploy/_headers" "$WORK/site/_headers"
printf '<!doctype html><title>Test</title>\n' > "$WORK/site/index.html"
node -e '
const fs = require("node:fs");
const dir = process.argv[1];
const makeBytes = (n, seed) => {
  const b = Buffer.allocUnsafe(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 0xff;
  return b;
};
const sample = makeBytes(262144, 17);
const unlisted = makeBytes(4096, 53);
fs.writeFileSync(dir + "/sample.mp4", sample);
fs.writeFileSync(dir + "/unlisted.mp4", unlisted);
fs.writeFileSync(dir + "/empty.mp4", Buffer.alloc(0));
const manifest = JSON.stringify({ catalogueHash: "test", films: [{ id: "sample", file: "sample.mp4", bytes: sample.length }] }, null, 2) + "\n";
fs.writeFileSync(dir + "/videos.json", manifest);
fs.writeFileSync(dir + "/videos-just.json", manifest);
' "$WORK/site/video"

(cd "$ROOT" && exec env WRANGLER_SEND_METRICS=false "$WRANGLER" dev -c deploy/wrangler.jsonc \
  --assets "$WORK/site" --local --infer-origin-from-routes=false --ip 127.0.0.1 --port "$PORT" \
  --persist-to "$WORK/state") > "$WORK/server.log" 2>&1 &
SERVED=$!
for _ in $(seq 1 120); do
  grep -q "Ready on" "$WORK/server.log" && break
  kill -0 "$SERVED" 2>/dev/null || { cat "$WORK/server.log" >&2; exit 2; }
  perl -e 'select(undef, undef, undef, 0.25)'
done
grep -q "Ready on" "$WORK/server.log" || { cat "$WORK/server.log" >&2; echo "The local site server did not start." >&2; exit 2; }

node "$ROOT/tools/video-range-worker-check.mjs" "http://127.0.0.1:$PORT" "$WORK/site"

kill "$SERVED" 2>/dev/null || true; wait "$SERVED" 2>/dev/null || true; SERVED=""
if grep -E "Uncaught|Error:" "$WORK/server.log" | grep -v -E "^\s*$"; then
  echo "FAIL the local site server logged errors" >&2
  exit 1
fi
echo "PASS /video/*.mp4 byte-range integration on local workerd"
