# Traffic at one point on the road

Stand west of MacSween Street in Port Hawkesbury. The September 2025 survey
on Reeves Street gives 4,150 vehicles east and 4,200 west per average day.
At 4 pm the model gives 330 east and 368 west in an hour. That works out
to one vehicle passing either way about every five seconds. At 2 am it
falls to 17 an hour. At the same afternoon hour on Big Brook Road just
north of Cenotaph Road in West Bay, expect about five in an hour. Its
October 2025 count gives 60 per day.

Those are average rates. They say how often vehicles pass a point.
Queues and gaps change what a driver sees. The number in view also
depends on speed, sight lines and how long each vehicle stays nearby.

## Using the lookup

Build once per modern map with the world-space objects in `Roads.roads`.
Use the original road piece even if a driving path joins or reverses pieces.

```ts
import { createTrafficDemand } from './traffic-demand';
const demand = createTrafficDemand(area.id, roads.roads);
const flow = demand.at(road, metres, 1, 16.5);
const expectedPasses = flow.vehiclesPerHour * seconds / 3600;
```

* `metres` starts at the first vertex in either direction. +1 follows the
  vertices and −1 travels back. `breaks(road)` lists span starts in metres.
  The last span runs to the end. Rebuild on a map or geometry change.
* `aadt` is annual average daily traffic for the whole cross-section.
  `daily` and `vehiclesPerHour` cover all lanes in the requested direction.
  Divide between lanes. Never sum successive spans, repeated observations,
  the two copies of a border or the AADT of separate carriageways.
* `status` describes the AADT. Measured means a published survey for the
  local section or approach. Public Works expands short counts to AADT.
  Estimated covers extensions, clipped sections whose counter is outside
  the map or unconfirmed, and roads with no match. `source`, `location`,
  `year` and `date` retain the evidence, or are null for the fallback.
  The suffix a distinguishes a second station in the same census section.
* `directionStatus` distinguishes a measured pair from a modelled half
  split. `truckStatus` describes the reported truck fraction for the
  survey's denominator. For a two-way survey both directions use that
  same fraction. `passengerShare`, `workShare` (pickups and light work
  vehicles) and `truckShare` are mutually exclusive. Work share is modelled.
* Unavailable returns zero flow and shares. It includes railways, tracks,
  trails, closed or ambiguous ramps and the wrong way on a known split.
  The caller still checks legal movements, speed, vehicle choice and space.
  Demand neither spawns cars nor sets speed limits.

## Coverage on 1 January 2027

The audit uses public road pieces and the town's fitted streets. Matched
counts include estimates tied to a dated station. Local and estimated
columns count pieces with any such length, so a piece can be in both.
Lengths count each physical line once per map. The two sides of a divided
road have separate lengths. Maps overlap. Skip counts include non-road
lines. Years refer to local count evidence.

| Map | Matched | Local | Local km | Estimated | Estimated km | Skipped | Years |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Mabou | 11 | 9 | 29.64 | 91 | 128.95 | 925 | 2017, 2023, 2025 |
| Port Hood | 11 | 10 | 22.51 | 68 | 98.54 | 756 | 2023, 2024 |
| Glencoe | 0 | 0 | 0 | 24 | 47.43 | 372 | none |
| Judique | 17 | 13 | 21.49 | 73 | 71.72 | 930 | 2023, 2024 |
| Canso Causeway | 22 | 15 | 39.58 | 65 | 58.40 | 728 | 2020, 2023, 2025 |
| Point Tupper and Port Hawkesbury | 65 | 62 | 61.89 | 231 | 141.58 | 1,249 | 2018, 2020, 2023, 2025 |
| West Bay | 12 | 9 | 22.77 | 122 | 164.33 | 1,581 | 2020, 2023, 2025 |

## Evidence and choices

Contains information licensed under the
[Nova Scotia Open Government Licence](https://novascotia.ca/opendata/licence.asp).
Nova Scotia Public Works provides the
[primary counts](https://data.novascotia.ca/d/8524-ec3n),
[2024 section lines](https://data.novascotia.ca/d/vg5n-eehf),
[primary book](https://novascotia.ca/tran/publications/Primary_Roads_-_Traffic_Volume_Data.pdf)
and [secondary book](https://novascotia.ca/tran/publications/Secondary_Roads_-_Traffic_Volume_Data.pdf).
We also checked names, authority numbers and directions against the
[Nova Scotia Road Network](https://data.novascotia.ca/d/484g-adjn).

The generator selects 32 primary surveys from 11,721 records dated
2005–2025. Numeric section keys remove leading zeroes. We checked
descriptions, lengths and count locations on the 28 sections that touch
the seven map boxes and Mabou extension. Each five-metre interval goes
to the nearest line of the same route. The name check includes Main Street
in Mulgrave and Reeves Street. The importer separates the forks of 4, 19
and 105 at Port Hastings. A single counter on 105 serves both legs.
Section 104330 has a zero table length. Its line agrees with the 8.13 km
historical description. Its 2011 loop count is an estimate here.

We split 4110 at Industrial Park Road and 4115 near Old Barberton Road.
The 2020 turn-lane count of 14,390 does not replace the MacSween pair.
On 19030 and 19035 we split between nearby surveys. That keeps the
2,340 south of Mabou separate from the 3,160 at the bridge. A section
may cross a map edge without its counter. For example, the 5.5 km
Creignish location falls about 54 m south of Judique's map edge.
No primary section reaches Glencoe. Highway 105 through the east of the
Judique map is paved class 2 there, even though it is class 1 in West Bay.

Secondary book PDF pages 67–68 and 110–111 supply the local review.
The nine selected rows or pairs in `SECONDARY` use published AADT and
truck percentages, with east or north first. Use the July 2020 Granville
pair once, with the pandemic caveat in the book, instead of adding the
two May 2019 pairs. Keep the first 500 m from the named approach and
label the rest of the piece estimated. County Line has a section description
between 4 and West Bay, so only the full West Bay line gets local status.
Cemetery Road at Port Hastings has authority IN0861, not IN0534.
West Bay Road's Cedar Drive and Nature Dream Boulevard references lie
too far east. We could not pin down the repaving references or Crowdis
Bridge within the map. These roads use estimates.

For hourly shape we used WSP Canada's [Reeves Street Safety Study](https://townofporthawkesbury.ca/wp-content/uploads/2023/11/1438272316Reeves-St.-Report.pdf),
Appendix B, tables B-11E and B-11W. The weekly means for June 3–10,
2014 sum to 6,526 east and 6,480 west. For example, the eastbound
4 pm rate is 4,150 × 519 / 6,526. The local hour wraps at midnight.
We pool both curves elsewhere and mix in 12% uniform flow on 104 and
105 for overnight freight. Each direction sums to its daily volume.
This is an average day, with no weekday or seasonal forecast. The
study's fibre deliveries and [town transportation plan](https://townofporthawkesbury.ca/wp-content/uploads/2023/11/transportation-plan.pdf)
support a freight corridor. The 2034 projections and speed percentiles
are excluded.

On a new map, nearby named street ends approximate settlement density.
Two connected ends or a long road suggest through traffic. Paved local
roads start near Big Brook's 60 or East Street's 140 and rise toward the
busy Granville and Mabou Harbour examples. Gravel uses 20–105 vehicles
per day. Main roads start at 1,700. Industrial Park uses 1,700 and 16%
trucks as a model assumption. Missing truck observations use 4% locally,
6% on main roads or 15% on 104 and 105. We assign 19–36% of non-trucks
to light work vehicles. These are game estimates. No classification count
distinguishes the purpose of every pickup trip.

## Rebuild in scratch space

Use Python with NumPy, Shapely 2.1 or later and pyproj. The secondary
transcription and hourly means are in the generator and TypeScript file.
Public sources can change. Review new rows and map bounds before updating
the selected surveys. From the repository root run the following in Bash.

```bash
set -e
scratch=$(mktemp -d)
curl -fsSL 'https://data.novascotia.ca/resource/8524-ec3n.json?$limit=15000' -o "$scratch/counts.json"
curl -fsSL 'https://data.novascotia.ca/resource/vg5n-eehf.geojson?$where=intersects(the_geom,%27POLYGON((-61.7%2045.45,-61.7%2046.2,-60.8%2046.2,-60.8%2045.45,-61.7%2045.45))%27)' -o "$scratch/lines.json"
for map in terrain areas/{judique,porthood,glencoe,pointtupper,westbay,cansocauseway}; do
  mkdir -p "$scratch/$map"
  for name in roads manifest; do
    curl -fsSL "https://justdrive.fakkeldy.ca/$map/$name.json" -o "$scratch/$map/$name.json"
  done
done
python3 tools/traffic-demand.py "$scratch" "$scratch/traffic-demand.json"
cmp "$scratch/traffic-demand.json" web/src/traffic-demand.json
node tools/run-node-check.mjs tools/traffic-demand-check.mjs
node tools/run-node-check.mjs tools/traffic-demand-real.mjs "$scratch"
```
