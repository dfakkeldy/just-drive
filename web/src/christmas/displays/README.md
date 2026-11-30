# Per-house Christmas displays

Put one JSON file per hand-designed house here, named `<area>-<buildingId>.json`:

- `mabou-<id>.json` (Mabou village Highway 19, Mabou Harbour Road)
- `porthood-<id>.json` (Port Hood Main Street)
- `pointtupper-<id>.json` (Port Hawkesbury Granville Street)

Files in this folder are loaded automatically by `web/src/christmas/presets.ts` and validated by `tools/christmas-check.mjs`.

## Schema (version 1)

Write **intent**, not raw coordinates. Placement helpers read the building's footprint, roof, windows, door and porch.

```json
{
  "version": 1,
  "area": "mabou",
  "buildingId": 92,
  "title": "Warm Village Gable",
  "eaves": { "palette": "warm-white", "faces": "all", "icicles": true, "pattern": "twinkle", "speed": 0.8 },
  "roofline": { "palette": "warm-white", "rakes": true, "ridge": true, "pattern": "steady" },
  "windows": { "palette": "warm-white", "faces": "front", "candles": true },
  "porch": { "palette": "red-green", "rail": true, "posts": true, "eave": true, "pattern": "chase", "speed": 1.1 },
  "wreaths": [{ "target": "door", "lit": true }, { "target": "gable", "lit": true, "size": 1.2 }],
  "garlands": [{ "target": "porch-rail", "lit": true, "bows": true }],
  "yardTrees": [{ "placement": "flank-door", "palette": "multicolour", "height": 2.9, "star": true, "pattern": "twinkle" }],
  "figures": [{ "kind": "snowman", "placement": "front-left", "lit": true, "animate": "sway" }],
  "toppers": [{ "kind": "star", "placement": "gable-peak", "palette": "warm-white" }],
  "pathLights": { "palette": "candy-cane", "stakeKind": "candy-cane", "length": 5 },
  "lightPools": [{ "placement": "front-wall", "color": "#ffcf86", "intensity": 1.0 }]
}
```

## Palettes, patterns and figures

- **Palettes**: `warm-white`, `cool-white`, `red-green`, `multicolour`, `blue-white`, `gold-red`, `candy-cane`, `nordic`, or 1–6 `#rrggbb` hex strings.
- **Patterns**: `steady`, `twinkle`, `chase`, `fade`, `wave`, `sparkle`.
- **Figures** (generic, no trademarks): `snowman`, `reindeer`, `deer-pair`, `nutcracker`, `present-stack`, `candy-canes`, `snow-globe`, `tree-cone`.
- **Animations** (music-free): `none`, `sway`, `bob`, `nod`.
- **Toppers**: `star`, `snowflake`, `sign` (short generic greeting, 1–18 chars, no business names or addresses).

## Hard budgets (enforced by check)

- Per house: at most **320 bulbs**, **48 prop instances**, **2 night light pools**, **1,800 triangles**, **0 extra draw calls**.
- Showcase street (any 250 m window): at most **4,000 bulbs / 360 props** (desktop) and **1,800 bulbs / 200 props** (phone).
- Review any house at night with `?xmas=gallery&area=<area>&house=<id>&view=chase` or `&view=seat`.
