#!/usr/bin/env python3
"""Build, verify, install or roll back the Port Hood corridor-shaping delta (#1556).

Replaces 783 L7/L8 height tiles shaped by `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`,
plus the updated `building-foundations.json` and `bridge-decks.bin` under `areas/porthood/`.
Updates only the `height` key in `areas/porthood/manifest.json` so unrelated manifest keys
from other deltas survive install and rollback.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
LATER_RECEIPTS: tuple[Path, ...] = (
    ROOT / 'tools/best-everywhere-delta/hashes.json',
    ROOT / 'tools/shore-road-delta/hashes.json',
    ROOT / 'tools/road-junction-delta/hashes.json',
)

AREA_ID = 'porthood'
PACK = 'areas/porthood'
OWNED_MANIFEST_KEYS = ('height',)

_spec = importlib.util.spec_from_file_location('corridor_delta_base', ROOT / 'tools/corridor-delta/base.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

sha = _base.sha
compact_json = _base.compact_json
pretty_json = _base.pretty_json
assert_safe_stage_output = _base.assert_safe_stage_output


def load_later_receipts() -> list[dict]:
    import json
    out = []
    for p in LATER_RECEIPTS:
        if not p.is_file():
            continue
        doc = json.loads(p.read_text())
        out.append(doc['packs'][AREA_ID] if isinstance(doc.get('packs'), dict) and AREA_ID in doc['packs'] else doc)
    return out


def validate_receipt(receipt: dict):
    return _base.validate_receipt(receipt, area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS)


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT,
         owned_manifest_keys: tuple[str, ...] = OWNED_MANIFEST_KEYS, issue: int | None = 1556) -> dict:
    return _base.make(
        before_baked, after_baked, output,
        area_id=AREA_ID, pack=PACK, owned_manifest_keys=owned_manifest_keys,
        verify=verify, receipt_path=receipt_path, issue=issue,
    )


def land_state(baked: Path, receipt: dict, later: tuple[dict, ...] | list[dict] = ()) -> tuple[str, list[str]]:
    return _base.land_state(
        baked, receipt, area_id=AREA_ID, pack=PACK,
        allowed_manifest_keys=OWNED_MANIFEST_KEYS, later=later,
    )


def installed_receipt(baked: Path, receipt_path: Path = RECEIPT, *, require_pack: bool = False) -> dict | None:
    return _base.installed_receipt(
        baked, receipt_path, area_id=AREA_ID, pack=PACK,
        allowed_manifest_keys=OWNED_MANIFEST_KEYS, later=load_later_receipts(),
        require_pack=require_pack,
    )


def verify_delta(delta: Path, receipt: dict) -> dict[str, bytes]:
    return _base.verify_delta(
        delta, receipt, area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
    )


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None) -> str:
    return _base.install(
        delta, baked, receipt_path=receipt_path,
        area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
        later=(load_later_receipts() if receipt_path == RECEIPT else ()) if later is None else later,
    )


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None) -> str:
    return _base.rollback(
        delta, baked, receipt_path=receipt_path,
        area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
        later=(load_later_receipts() if receipt_path == RECEIPT else ()) if later is None else later,
    )


def main():
    _base.run_cli(
        doc=__doc__,
        area_id=AREA_ID,
        pack=PACK,
        owned_manifest_keys=OWNED_MANIFEST_KEYS,
        receipt_path=RECEIPT,
        load_later_receipts=load_later_receipts,
        issue=1556,
    )


if __name__ == '__main__':
    main()
