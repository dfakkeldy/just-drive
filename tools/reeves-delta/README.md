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
guessed first pole of Sydney Road, which stands too near a real one. Heights and sidewalk companions stay separate.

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
