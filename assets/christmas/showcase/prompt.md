# Christmas Lights Showcase Designer Brief

Design a show-stopping winter-night Christmas lights and yard display for one Cape Breton house in Mabou Mail Madness / Just Drive.

**Target house**: `<AREA>-<BUILDING_ID>` (`area`: `"<AREA>"`, `buildingId`: `<BUILDING_ID>`, surveyed anchor `at`: `[<EASTING>, <NORTHING>]`).

## Your goal

Go all out within the showcase budget. Make this house unforgettable from the road at winter night — cohesive, bold, layered, and unmistakable in the gallery shot.

## Hard rules

1. **Write ONLY one file**: `assets/christmas/showcase/<AREA>-<BUILDING_ID>.json`. Do not edit any code, other JSON files, or documentation.
2. **Do not inspect other showcase JSON files** in `assets/christmas/showcase/`. Design strictly from this brief and the kit schema.
3. **Invented generic decorations only**: no civic numbers, no resident names, no real business names, no trademarks or copyrighted characters (no Canada Post, Coca-Cola, Disney, Grinch, Snoopy, Tim Hortons, etc.).
4. **Stay strictly within `SHOWCASE_BUDGET`** (every metric is audited without clamping; exceeding any limit fails the check):
   - `tier`: must be `"showcase"`
   - **Triangles**: at most **15,000** (solid + glowing prop geometry + sign quads)
   - **Bulbs**: at most **2,500** glowing `Points` vertices
   - **Props / primitives**: at most **400** total logical prop + primitive instances
   - **Night light pools**: at most **4**
   - **Draw calls**: batched automatically into at most **4** shared draws (`christmas-bulbs`, `christmas-props-solid`, `christmas-props-glow`, optional `christmas-signs`)
5. **Validate your JSON before finishing**:
   Run:
   ```bash
   export PATH="/opt/homebrew/bin:$PATH"
   node tools/run-node-check.mjs tools/christmas-check.mjs
   ```
   Fix any schema or budget error reported for your file until the check exits 0.

## Schema reference (`version: 1`, `tier: "showcase"`)

Root keys allowed:
- `version`: `1` (required)
- `tier`: `"showcase"` (required)
- `area`: `"<AREA>"` (required)
- `buildingId`: `<BUILDING_ID>` (required)
- `at`: `[<EASTING>, <NORTHING>]` (required — locks display to this building)
- `title`: short generic title (1–64 chars, no digits/brands/addresses)
- `preset`: optional base preset (`"classic-warm" | "village-festive" | "winter-icicle" | "cottage-glow" | "jolly-yard" | "maritime-pine"`)

### Palettes & light styles
- **Named palettes**: `"warm-white"`, `"cool-white"`, `"red-green"`, `"multicolour"`, `"blue-white"`, `"gold-red"`, `"candy-cane"`, `"nordic"`, OR an array of 1–6 `"#rrggbb"` hex strings.
- **Patterns**: `"steady"`, `"twinkle"`, `"chase"`, `"fade"`, `"wave"`, `"sparkle"`.
- **Animations** (on figures and primitives): `"none"`, `"sway"`, `"bob"`, `"nod"`.
- **LightStyle fields**: `{ palette, pattern?, speed?: [0.1..4.0], spacing?: [0.12..1.5], size?: [0.5..2.2], droop?: [0..0.8] }`.

### Semantic house-anchored sections
Placement helpers automatically read this house's real roof, eaves, windows, door, porch and front yard:
- `eaves`: `{ ...LightStyle, faces?: "front"|"back"|"left"|"right"|"all"|"gables"|"eaves", icicles?: boolean }`
- `roofline`: `{ ...LightStyle, ridge?: boolean, rakes?: boolean, faces?: "front"|"all" }`
- `windows`: `{ ...LightStyle, faces?: "front"|"sides"|"all", storeys?: "ground"|"upper"|"all", candles?: boolean }`
- `porch`: `{ ...LightStyle, rail?: boolean, posts?: boolean, eave?: boolean }`
- `wreaths` (0..24): `[{ target: "door"|"gable"|"windows"|"porch", bow?: "#rrggbb", lit?: boolean, palette?, size?: [0.7..1.5] }]`
- `garlands` (0..16): `[{ target: "door"|"porch-rail"|"porch-eave"|"front-eave", lit?: boolean, palette?, pattern?, bows?: boolean }]`
- `yardTrees` (0..24): `[{ ...LightStyle, placement: "front-left"|"front-right"|"flank-door"|"side-left"|"side-right", height?: [1.8..4.5], distance?: [1.2..5.5], star?: boolean }]`
- `figures` (0..32): `[{ kind: "snowman"|"reindeer"|"deer-pair"|"nutcracker"|"present-stack"|"candy-canes"|"snow-globe"|"tree-cone", placement: "front-left"|"front-right"|"front-center"|"porch-left"|"porch-right"|"side-left"|"side-right", distance?: [0.8..6.0], scale?: [0.6..1.6], lit?: boolean, palette?, animate? }]`
- `toppers` (0..12): `[{ kind: "star"|"snowflake"|"sign", placement: "gable-peak"|"front-roof"|"porch-peak"|"yard-front", text?: <approved greeting>, palette?, pattern?, scale?: [0.7..1.6] }]`
  - Approved sign greetings only: `"MERRY CHRISTMAS"`, `"MERRY CHRISTMAS!"`, `"HAPPY HOLIDAYS"`, `"HAPPY HOLIDAYS!"`, `"SEASON'S GREETINGS"`, `"HAPPY NEW YEAR"`, `"HAPPY NEW YEAR!"`, `"JOY"`, `"JOY TO THE WORLD"`, `"PEACE"`, `"PEACE ON EARTH"`, `"NOEL"`, `"HO HO HO"`, `"WELCOME"`, `"WARM WISHES"`, `"LET IT SNOW"`, `"BELIEVE"`, `"WINTER WONDERLAND"`.
- `pathLights`: `{ ...LightStyle, side?: "both"|"left"|"right", length?: [2..10], stakeKind?: "orb"|"candy-cane"|"lantern" }`
- `lightPools` (0..4): `[{ placement: "front-wall"|"porch"|"yard-left"|"yard-right"|"roof", color: "#rrggbb", intensity?: [0.3..2.0] }]`

### Showcase custom local-coordinate sections
Local house coordinates `[u, v, y]` in metres:
- `u`: along the front facade (`0` = house centre, `+u` = right when facing the house from the road, `-u` = left). Range `[-22, 22]`.
- `v`: outward from the front wall (`0` = front wall surface, `+v` = out into the front yard toward the road, `-v` = back over the roof/sides). Range `[-16, 18]`. Keep yard props at `v <= 12` so nothing spills onto the road.
- `y`: metres above house base (or above terrain ground when `groundRelative: true`!). Range `[-0.2, 14]`. Always set `groundRelative: true` on yard objects so they sit cleanly on sloped Cape Breton terrain.

1. `lightStrings` (0..64): custom 3D light polylines
   `{ points: [[u,v,y], ... (2..48)], palette, pattern?, speed?, spacing?: [0.12..1.5], size?: [0.5..2.2], droop?: [0..0.8], icicles?: boolean, groundRelative?: boolean }`
2. `lightArches` (0..24): glowing yard/walkway arches (automatically grounded at endpoints)
   `{ from: [u, v], to: [u, v], height: [1.0..7.0], palette, pattern?, speed?, spacing?: [0.12..1.5], size?: [0.5..2.2], frame?: boolean, frameColor?: "#rrggbb", frameRadius?: [0.02..0.12], glowFrame?: boolean }`
3. `lightNets` (0..16): 2D light curtains, roof grids, or pixel-art light matrices
   `{ origin: [u,v,y], right: [du,dv,dy], up: [du,dv,dy], cols: [2..40], rows: [2..32], palette, pattern?, speed?, size?: [0.5..2.2], groundRelative?: boolean, mask?: ["..#..", ...] }`
   - In `mask`, each row string has length `cols`. `"."` or `" "` skips the bulb; `"#"` uses sequential palette color; `"1"`..`"6"` picks that 1-based color from `palette`.
4. `primitives` (0..360): custom 3D sculpted props (compiled into shared solid or glowing batched meshes — 0 extra draw calls!)
   - `{ kind: "box", at: [u,v,y], size: [sx,sy,sz], rot?: [rx,ry,rz], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (12 tris)
   - `{ kind: "cylinder", at: [u,v,y], rBottom: [0.02..5], rTop: [0..5], height: [0.05..12], segs?: [3..20], rot?: [rx,ry,rz], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (~2–4 × `segs` tris)
   - `{ kind: "sphere", at: [u,v,y], radius: number | [rx,ry,rz], segs?: [6..16], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (~`segs * segs` tris)
   - `{ kind: "torus", at: [u,v,y], radius: [0.08..5], tube: [0.02..1.0], arc?: [15..360], segs?: [6..24], tubeSegs?: [4..10], rot?: [rx,ry,rz], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (`2 * segs * tubeSegs` tris)
   - `{ kind: "star", at: [u,v,y], points?: [4..12], rOuter: [0.1..4], rInner: [0.05..3], depth?: [0.04..1.0], rot?: [rx,ry,rz], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (`8 * points` tris)
   - `{ kind: "tube", points: [[u,v,y], ... (2..32)], radius: [0.02..0.6], segs?: [4..10], color: "#rrggbb", glow?: boolean, animate?, phase?, groundRelative? }` (`2 * (points.length - 1) * segs` tris)

Note: `rot` is `[rx, ry, rz]` in degrees. Set `glow: true` for self-lit night sculptures, neon wireframes, glowing stars, lanterns, and inflatables; `glow: false` (default) for shaded solid evergreen/wood/snow geometry.
