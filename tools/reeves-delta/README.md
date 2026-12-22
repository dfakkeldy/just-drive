# Reeves Street land

## Roadside update on the tapered street

Use a disposable copy of the tapered street. The small package replaces
two sidewalk files and five pavement tiles. It keeps the manifest intact.

```sh
python3 tools/reeves-delta/roadside.py build "$DELTA" "$COPY"
python3 tools/reeves-delta/roadside.py install "$DELTA" "$COPY"
python3 tools/reeves-delta/roadside.py verify "$DELTA" "$COPY"
python3 tools/reeves-delta-check.py --land-root "$COPY"
python3 tools/reeves-delta/roadside.py rollback "$DELTA" "$COPY"
```

Keep the backup with the package. Verify checks all seven originals after
install. The roadside receipt pins the pavement index, origin and paved
fields. It lists added and removed cells by row-major index. Each polygon in roadside.json uses metres along
the surveyed centre line and signed metres across it, positive northeast.
The first polygon to cover an empty cell centre gets credit for it.
The removal polygon clears only the 14 cells in the planted bands.
Roads, buildings, tree beds and both sidewalk meshes exclude cells.
The service drive alone can cover its two track sections (759 and 883).

The joint table in sections.json fits the two walks to the terrain. Each
range gives the start, end and cuts in metres along the original walk.
Each cut gives the distance on the inner edge, the distance on the outer
edge and an optional lateral shift. Short joints follow changes of slope.
The southwest kerb drops to 8 cm near the steep east end. The sidewalk
check runs the game solver on both files and checks both long edges
where they cross each terrain triangle.

## Full delta from the narrow street

Use the Point Tupper survey data, GDAL, NumPy, Shapely and Pillow.
Run from the repository root. Give the builder a new directory outside
the baked land. It checks the result against the committed receipt.

```sh
python3 tools/reeves-delta/patch.py build "$BEFORE" "$DELTA"
python3 tools/reeves-delta/patch.py verify "$DELTA" "$BEFORE"
python3 tools/reeves-delta-check.py --land-root "$BEFORE" --delta "$DELTA"
```

Only the props and tree counts change in the manifest. The staged manifest patch
travels with the roads, buildings, poles, house wires, tree tiles and 18 road fields.
The new road ids change the hash of buildings.json. The builder updates
the source hash in building-foundations.json and keeps every row intact.
The check runs the game loader on installed and staged foundations.
The cemetery file holds a hash of the road file too. The builder works out
every gate, wall and road link again on the old and the new roads. All 15 rows
must stay the same on both. Then it renews only the hash.
A bridge deck names the roads beside it. The builder bakes the decks again
and stops if another area changes. The game accepts the old and the new file,
so its code can land before the land does.
With `--delta` it also compares building ids against the old land.
A failed build leaves no output folder.

The survey line and its tapers get 2 m of tree clearance. The outer
pieces keep 0.7 m. All pieces keep the width tag for pole placement.
The survey gives the exact middle line. Each taper segment has two points.
The splitter marks two-point outer pieces so the tree bake can tell them
apart from tapers without the old roads. This keeps the road file unchanged
here. The west piece has 208 points. The cut removes 107 trees in eight tiles.
Without land, the check still tests the tree margins and receipt.

Two guessed poles outside the wide part stood too close to surveyed ones.
The first on Sydney Road and the last on the west piece of Reeves Street
both go. Heights stay separate.

The builder clips the installed pavement instead of replacing it with a
full bake. A full bake also changes 183_196 and drops 184_196, away from
Reeves Street. Only cells centred inside changed road ribbons lose their
lot class. The four tiles lose 238 cells, including nine within 10 cm of
the edge. The builder then applies the roadside additions above.
The index and all other tiles keep their bytes. The index still
describes the original bake. The Reeves receipt pins the clip, the changed
road, building and tree files, and the new pavement lattice hash.
The pavement check uses those pins only after the Cleveland chain verifies
the whole installation.

With `--delta`, the check compares the old classes against the corrected
road lines. It counts removed centres and checks each connected cut for
contact between the road and a remaining 2 m lot cell, across tile edges
too. It rejects gaps over 0.5 m. This tests the class grid before shading.

The delta includes both Point Tupper sidewalk companions. The game checks
the width correction tag on the roads it just loaded. Both lands have the
same manifest bounds. The sidewalk download starts alongside the manifest.
If the bytes do not match the wide street, the game retries once with the
expected hash in the URL. It skips any unverified layer.

To reproduce the sidewalk files, select a disposable copy with this delta
installed as the worktree's baked land. Run the recipe in tools/sidewalks.md
twice in fresh output directories. Compare the Point Tupper plan and packed
files under web/src and both companions under data/baked/areas/pointtupper.
The packed file doubles as the desktop companion. Compression can differ
between Node versions. Keep the other towns' original bytes.

Use a disposable copy for the following commands. Keep the delta with
its before directory for rollback. Stop other writers first.

```sh
python3 tools/reeves-delta/patch.py install "$DELTA" "$COPY"
python3 tools/reeves-delta/patch.py verify "$COPY"
python3 tools/reeves-delta-check.py --land-root "$COPY"
python3 tools/reeves-delta/patch.py rollback "$DELTA" "$COPY"
python3 tools/reeves-delta/patch.py verify "$COPY"
```

Verify refuses mixed land. The install and rollback commands use the
Cleveland backup and recovery code. Only the land owner installs live
data. Run the other land checks separately. This check covers Reeves Street
and does not establish that every other check accepts the new land.
