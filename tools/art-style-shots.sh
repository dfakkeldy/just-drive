#!/usr/bin/env bash
# Pictures of the same real places (tools/art-style-places.json) in each art style, next to today's look.
# Usage: OUT=<folder> tools/art-style-shots.sh desktop|phone [styles] [places]
#   OUT=/tmp/looks tools/art-style-shots.sh phone "today poster" "road night"
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
case "${1:-}" in
  desktop) W=1600 H=900 DEVICE="" ;;
  phone) W=844 H=390 DEVICE="q=low&touch=1" ;;
  *) echo "usage: OUT=<folder> tools/art-style-shots.sh desktop|phone [styles] [places]" >&2; exit 2 ;;
esac
export VIEWS
VIEWS="$(python3 - "$ROOT/tools/art-style-places.json" "$1" "${2:-today poster tide village vivid playdoh topo}" "${3:-}" <<'PY'
import json, sys
places = json.load(open(sys.argv[1]))
wanted = sys.argv[4].split() or list(places)
print(' '.join(f'{sys.argv[2]}-{p}-{s}|mode=explore&radio=0&style={s}&{places[p]}' for p in wanted for s in sys.argv[3].split()))
PY
)"
"$ROOT/tools/yard-shots.sh" "$W" "$H" "$DEVICE"
