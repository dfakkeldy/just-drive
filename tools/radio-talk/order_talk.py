#!/usr/bin/env python3
"""
Puts the talk station's tracks in order in tools/radio_stations.json.

    python3 tools/radio-talk/order_talk.py            # write the order
    python3 tools/radio-talk/order_talk.py --check    # only test the order that is in the catalogue

A segment is in the station when it is already in the catalogue, or when it has a title below AND its audio and its
record exist (data/audio/src/<stem>.mp3, data/audio/make/talk/<stem>.json). So a segment that is not recorded yet is
left out, and running this again after it is recorded puts it in. Entries already in the catalogue are kept as they are.
A segment in HELD is never added, recorded or not: it waits for the owner's yes. Take its stem out of HELD only then.
A new entry's credit names the take's request and the request of each line that was made again alone (the record's 'retakes').

The rules of the order (the station plays its tracks in this order, round and round):
  1. Two segments of the same kind never follow each other. An invented ad and a real ad count as the same kind here.
  2. Call-ins alternate between round 1 and round 2, as far as their numbers allow.
  3. Each kind is spread evenly over the hour, and promos for the same station are kept apart.
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
CATALOGUE = ROOT / 'tools/radio_stations.json'
MAKE = ROOT / 'data/audio/make/talk'
SRC = ROOT / 'data/audio/src'
DIAL = '94.9'

# Round 2 titles, by source stem. (Round 1 entries are already in the catalogue.)
TITLES = {
    'talk-call-mother': 'Mail Madness: An Ordinary Listener',
    'talk-call-parcel-in-hand': 'Mail Madness: The Missing Parcel',
    'talk-call-marks': 'Mail Madness: Marks out of Ten',
    'talk-call-fast-and-slow': 'Mail Madness: Too Fast, Too Slow',
    'talk-call-dog-evidence': 'Mail Madness: The Dog Has Evidence',
    'talk-call-kid': 'Mail Madness: Tessa Wants the Job',
    'talk-call-letters': 'Mail Madness: The Mailbag',
    'talk-call-wave': 'Mail Madness: He Waved Back',
    'talk-call-missed-you': 'Mail Madness: Sorry We Missed You',
    'talk-call-grader': 'Mail Madness: The Grader',
    'talk-call-tour': 'Mail Madness: The Tour',
    'talk-news-on-the-hour': 'News on the Hour',
    'talk-weather-washboard': 'The Washboard Forecast',
    'talk-sports-room-races': 'Sports: Room Races',
    'talk-lost-and-found': 'Lost and Found',
    'talk-quiz-mailbox': 'Quiz: Box or Ditch',
    'talk-road-report-swap-shop-2': 'Road Report and Swap Shop, Again',
    'talk-interview-traffic': 'The Developer: Traffic',
    'talk-interview-races': 'The Developer: Room Races',
    'talk-interview-beyond': 'The Developer: Beyond Mabou',
    **{f'talk-ident-{n}': 'Station ident' for n in range(6, 11)},
    'talk-ad-lawyer-2': 'Ad: Turfwell and Sodd, a New Case',
    'talk-ad-dog-school': 'Ad: Sit, Stay, Suspect',
    'talk-ad-flyers': 'Ad: Inkwater and Sons',
    'talk-ad-signs': 'Ad: Plain Words Signs',
    'talk-ad-puzzles': 'Ad: Shook Puzzles',
    'talk-ad-tea': 'Ad: Culvert Blend',
    'talk-tip-hill-height': 'Tip: Hill Height',
    'talk-tip-small-map': 'Tip: The Small Map',
    'talk-tip-reset': 'Tip: Back on the Road',
    'talk-tip-driver-seat': 'Tip: The Driver’s Seat',
    'talk-tip-picture': 'Tip: A Faster Picture',
    'talk-tip-haul': 'Tip: Haul to Sugar Camp',
    'talk-tip-room-race': 'Tip: Room Race',
    **{f'talk-promo-{name}-{n}': f'On the dial: {dial}' for name, dial in (
        ('flag-up', '88.3'), ('shoulder', '92.5'), ('washboard', '96.1'), ('please-hold', '99.1'),
        ('long-way-round', '103.5'), ('second-delivery', '107.3')) for n in (2, 3)},
    'talk-real-ns-marks-the-spot-2': 'Ad: NS Marks The Spot',
    'talk-real-echo-2': 'Ad: Echo',
    'talk-real-donate-c': 'A Coffee for the Developer',
    # Part 17: Judique parcel mix-up story arc (Christmas season, 1 Dec to 6 Jan)
    'talk-call-mixup-fruitcake': 'Mail Madness: Wrong Village, Wrong Fruitcake',
    'talk-call-mixup-empty': 'Mail Madness: Nothing in Mabou',
    'talk-call-mixup-moo': 'Mail Madness: The Box That Moos',
    'talk-call-mixup-mines': 'Mail Madness: Quiet on the Washboard',
    'talk-call-mixup-driver': 'Mail Madness: Live on the Line with the Carrier',
    'talk-road-mixup-swap-shop': 'Swap Shop: The Parcel Trade-Back',
    'talk-news-mixup': 'News on the Hour: The Parcel Mix-Up',
}
# Ordered Christmas story arc (Part 17): each stem sits immediately after its anchor in the year-round order,
# forming a ~15 min chronological block after talk-call-soaked ("the carrier doesn't go to Judique").
ARC_SETUP = 'talk-call-soaked'
ARC_AFTER = (
    ('talk-ident-4', 'talk-call-mixup-fruitcake'),
    ('talk-ad-hedges', 'talk-call-mixup-empty'),
    ('talk-ident-9', 'talk-call-mixup-moo'),
    ('talk-quiz-mailbox', 'talk-call-mixup-mines'),
    ('talk-promo-long-way-round-3', 'talk-call-mixup-driver'),
    ('talk-real-donate-c', 'talk-road-mixup-swap-shop'),
    ('talk-promo-please-hold-3', 'talk-news-mixup'),
)
ARC_STEMS = tuple(stem for _, stem in ARC_AFTER)
SEASONAL = {stem: 'christmas' for stem in ARC_STEMS}
# On hold: pieces that wait for the owner's yes. This script never adds a held piece. Remove a stem here only when he
# has said yes. The three pieces with Bernadette, who is clearly the carrier's mother, were here from 16 Nov 2026; the
# owner said "Yes to the mother" on 17 Nov 2026.
HELD = ()
SHOW = {'road', 'news', 'weather', 'sports', 'lost', 'quiz'}   # the small formats of the show
LONG = ('call', 'show', 'interview')


def kind(stem: str) -> str:
    word = stem.split('-')[1]
    return 'show' if word in SHOW else word


def clash(a: str, b: str) -> bool:
    """Rule 1: the same kind, or two ads."""
    ka, kb = kind(a), kind(b)
    return ka == kb or {ka, kb} == {'ad', 'real'}


def spread(*lists: list) -> list:
    """One list from several, each spread evenly over the whole (item i of n sits at (i + 0.5) / n)."""
    placed = [((i + .5) / len(items), n, i, item) for n, items in enumerate(lists) for i, item in enumerate(items)]
    return [item for *_, item in sorted(placed)]


def station_of(stem: str) -> str:
    return stem.removeprefix('talk-promo-').rstrip('-23')


def _can_insert(out: list, i: int, stem: str) -> bool:
    prev_s = out[i - 1] if i > 0 else out[-1]
    next_s = out[i] if i < len(out) else out[0]
    return not clash(prev_s, stem) and not clash(stem, next_s)


def _call_excess(stems: list) -> int:
    calls = [s in TITLES for s in stems if kind(s) == 'call']
    if not calls:
        return 0
    spare = abs(calls.count(True) - calls.count(False))
    runs = sum(1 for i, c in enumerate(calls) if c == calls[(i + 1) % len(calls)])
    return max(0, runs - spare)


def place_arc(base: list, arc: list) -> list:
    """Places recorded seasonal arc pieces in chronological order without disturbing the year-round order."""
    if not arc:
        return list(base)
    want = [s for s in ARC_STEMS if s in arc]
    anchor_of = {stem: anchor for anchor, stem in ARC_AFTER}
    if all(anchor_of[s] in base for s in want):
        anchored = list(base)
        for s in want:
            anchored.insert(anchored.index(anchor_of[s]) + 1, s)
        if not _base_faults(anchored):
            positions = [anchored.index(s) for s in want]
            if positions == sorted(positions) and (ARC_SETUP not in anchored or anchored.index(ARC_SETUP) < positions[0]):
                return anchored
    # Fallback when an anchor moved, is missing, or clashes: backtrack across valid slots in story order.
    start_cursor = base.index(ARC_SETUP) + 1 if ARC_SETUP in base else 0
    budget = [2000]

    def search(out: list, k: int, cursor: int):
        if k == len(want):
            return out if not _base_faults(out) else None
        if budget[0] <= 0:
            return None
        budget[0] -= 1
        stem = want[k]
        anchor = anchor_of[stem]
        pref = max(cursor, out.index(anchor) + 1) if anchor in out else cursor
        cands = [i for i in range(pref, len(out) + 1) if _can_insert(out, i, stem)]
        cands += [i for i in range(cursor, pref) if _can_insert(out, i, stem)]
        if kind(stem) == 'call':
            cands.sort(key=lambda i: _call_excess(out[:i] + [stem] + out[i:]))
        for i in cands:
            got = search(out[:i] + [stem] + out[i:], k + 1, i + 1)
            if got is not None:
                return got
        return None

    found = search(list(base), 0, start_cursor)
    if found is None:
        raise SystemExit('no non-clashing chronological placement for parcel mix-up arc')
    return found


def order(old: list, new: list) -> list:
    """`old` is the catalogue's order of the entries it has; `new` are the stems to add, in the order of TITLES."""
    arc = [s for s in ARC_STEMS if s in new]
    regular_new = [s for s in new if s not in SEASONAL]
    if not regular_new and old and not faults(old):
        return place_arc(old, arc)
    by = lambda stems, k: [s for s in stems if kind(s) == k]
    calls = spread(by(regular_new, 'call'), by(old, 'call'))
    others = spread(spread(by(old, 'show'), by(regular_new, 'show')), spread(by(old, 'interview'), by(regular_new, 'interview')))
    long = spread(calls, others)
    promos = sorted(by(old + regular_new, 'promo'), key=lambda s: (s[-1] if s[-1] in '23' else '1', station_of(s)))
    short = spread(spread(by(old, 'ident'), by(regular_new, 'ident')), spread(by(old, 'ad'), by(regular_new, 'ad')),
                   spread(by(old, 'tip'), by(regular_new, 'tip')), promos, spread(by(old, 'real'), by(regular_new, 'real')))
    # Deal the short pieces into the gaps after the long ones, as evenly as their number allows.
    out, at = [], 0
    for n, piece in enumerate(long):
        upto = round((n + 1) * len(short) / len(long))
        out += [piece, *short[at:upto]]
        at = upto
    # Repair rule 1 by moving one short piece at a time to the nearest place where it clashes with neither neighbour.
    size = len(out)
    for _ in range(size * size):
        bad = next((i for i in range(size) if clash(out[i], out[(i + 1) % size])), None)
        if bad is None:
            break
        i = bad if kind(out[bad]) not in LONG else (bad + 1) % size
        if kind(out[i]) in LONG:
            raise SystemExit(f'two long segments of one kind meet: {out[bad]}, {out[(bad + 1) % size]}')
        piece = out.pop(i)
        for step in range(1, size):
            for j in ((i + step) % (size - 1), (i - step) % (size - 1)):
                if not clash(out[j - 1], piece) and not clash(piece, out[j % (size - 1)]) and j != i:
                    out.insert(j, piece)
                    break
            else:
                continue
            break
        else:
            raise SystemExit(f'no place for {piece}')
    first = next(i for i, s in enumerate(out) if kind(s) == 'ident')   # the list starts with an ident, as before
    return place_arc(out[first:] + out[:first], arc)


def _base_faults(stems: list) -> list:
    size, out = len(stems), []
    for stem in sorted(set(stems)):
        if stems.count(stem) > 1:
            out.append(f'{stem} is in the station {stems.count(stem)} times')
        if stem in HELD:
            out.append(f'{stem} is on hold (HELD) and is in the station')
    for i, stem in enumerate(stems):
        if clash(stem, stems[(i + 1) % size]):
            out.append(f'same kind in a row: {stem}, {stems[(i + 1) % size]}')
    calls = [s in TITLES for s in stems if kind(s) == 'call']
    spare = abs(calls.count(True) - calls.count(False))
    runs = sum(1 for i, c in enumerate(calls) if c == calls[(i + 1) % len(calls)])
    if runs > spare:
        out.append(f'call-ins do not alternate: {runs} pairs from one round follow each other, {spare} cannot be helped')
    return out


def faults(stems: list, tracks: list = None) -> list:
    out = _base_faults(stems)
    present_arc = [s for s in ARC_STEMS if s in stems]
    if present_arc:
        missing_arc = [s for s in ARC_STEMS if s not in stems]
        if missing_arc:
            out.append('incomplete parcel mix-up arc; missing: ' + ', '.join(missing_arc))
        positions = [stems.index(s) for s in present_arc]
        if positions != sorted(positions):
            out.append('parcel mix-up arc is out of chronological order')
        if ARC_SETUP not in stems:
            out.append(f'{ARC_SETUP} is missing ahead of the parcel mix-up arc')
        elif stems.index(ARC_SETUP) > positions[0]:
            out.append(f'{ARC_SETUP} must stay ahead of the parcel mix-up arc')
        off = [s for s in stems if s not in SEASONAL]
        out += [f'off-season: {f}' for f in _base_faults(off)]
    if tracks is not None:
        for t in tracks:
            want_season = SEASONAL.get(t['source'])
            if want_season and t.get('season') != want_season:
                out.append(f'{t["source"]} must have season "{want_season}"')
        off_tracks = [t['source'] for t in tracks if not t.get('season')]
        if len(off_tracks) != len(stems):
            for f in _base_faults(off_tracks):
                msg = f'off-season: {f}'
                if msg not in out:
                    out.append(msg)
    return out


def made(record: dict) -> str:
    """The credit's `source` for a take: its request, and the requests of the lines that were made again alone."""
    source = f'ElevenLabs text-to-dialogue API, model {record["model"]}, request {record["request_id"]}'
    again = record.get('retakes', [])
    if not again:
        return source
    count = 'one line' if len(again) == 1 else f'{len(again)} lines'
    days = ' and '.join(sorted({r['date'] for r in again}))
    return f'{source}; {count} made again on {days}, request{"s" * (len(again) > 1)} {", ".join(r["request_id"] for r in again)}'


def entry(stem: str) -> dict:
    record = json.loads((MAKE / f'{stem}.json').read_text())
    out = {'source': stem, 'title': TITLES[stem], 'public': True}
    if stem in SEASONAL:
        out['season'] = SEASONAL[stem]
    out['credit'] = 'talk'
    out['credit_overrides'] = {'source': made(record), 'date': record['date']}
    return out


def unbuilt(stems) -> list:
    """The stems whose record had its line times moved (make_talk.py --move-line-times) and was not built again since."""
    records = [(s, MAKE / f'{s}.json') for s in stems]
    return [s for s, p in records if p.exists() and 'line_times_moved' in (r := json.loads(p.read_text())) and 'final_sha256' not in r]


def main() -> int:
    catalogue = json.loads(CATALOGUE.read_text())
    station = next(s for s in catalogue['stations'] if s['dial'] == DIAL)
    listed = [t['source'] for t in station['tracks']]   # the list as it is: a dict would hide a track that is there twice
    waiting = unbuilt(dict.fromkeys(listed + list(TITLES)))   # every talk track, round 1 too
    if waiting:   # its mp3 was cut at the old line times
        raise SystemExit('line times moved but not built again: ' + ', '.join(waiting) + '; run make_talk.py for each first')
    if '--check' in sys.argv:
        wrong = faults(listed, station['tracks'])
        print('\n'.join(wrong) or f'{len(listed)} tracks in order')
        return 1 if wrong else 0
    twice = sorted({s for s in listed if listed.count(s) > 1})
    if twice:
        raise SystemExit('in the station more than once: ' + ', '.join(twice))
    have = {t['source']: t for t in station['tracks']}
    old = [s for s in have if s not in TITLES]
    new = [s for s in TITLES if s not in HELD and (s in have or ((SRC / f'{s}.mp3').exists() and (MAKE / f'{s}.json').exists()))]
    if set(old + new) == set(have) and not faults(listed, station['tracks']):
        print(f'{len(listed)} tracks in order; nothing to add, so the order stays as it is'
              + (f'; on hold: {", ".join(HELD)}' if HELD else ''))
        return 0
    base = [s for s in listed if s not in SEASONAL]
    if set(base) == set(old + [s for s in new if s not in SEASONAL]) and not faults(base):
        stems = place_arc(base, [s for s in new if s in SEASONAL])
    else:
        stems = order(old, new)
    built_tracks = [have.get(s) or entry(s) for s in stems]
    wrong = faults(stems, built_tracks)
    if wrong:
        raise SystemExit('\n'.join(wrong))
    station['tracks'] = built_tracks
    CATALOGUE.write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + '\n')
    left = [s for s in TITLES if s not in stems and s not in HELD]
    print(f'{len(stems)} tracks in order ({len(new)} from round 2)' + (f'; not recorded yet: {", ".join(left)}' if left else '')
          + (f'; on hold: {", ".join(HELD)}' if HELD else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
