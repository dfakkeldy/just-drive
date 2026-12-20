# Reeves Street land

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
The check with `--delta` uses the game loader to compare building ids and
confirm that the old companion gives no foundations on the new land.
Trees stay more than 2 m beyond the corrected road edge.
The road survey replaces poles on the split street. It also drops the
guessed first pole of Sydney Road, which stands too near a real one. Heights stay separate.

The builder clips the installed pavement instead of replacing it with a
full bake. A full bake also changes 183_196 and drops 184_196, away from
Reeves Street. Only cells centred inside changed road ribbons lose their
lot class. The four tiles lose 238 cells, including nine within 10 cm of
the edge. The index and all other tiles keep their bytes. The index still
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
same manifest bounds. Only Point Tupper waits for roads. The wide street
requests a URL keyed by the companion hash. A wrong length or digest skips
the layer.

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
data after the other land checks and sidewalk variants accept this revision.
