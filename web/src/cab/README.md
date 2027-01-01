# The self-driving cab

The cab drives itself to the curb by any point that its streets reach. The regular driver uses the same pedals, steering and handbrake as the player.

| File | What it does |
|---|---|
| `route.ts` | The road graph, the curb by a point, and the quickest route. Pure rules |
| `line.ts` | The driving line for a route: lanes, corners, speeds, where to give way. Pure rules |
| `crazy.ts` | The fixed-speed path, passing and map connectors for Crazy Cab |
| `driver.ts` | The driver and its trips (`CabDriver`). Pure rules |
| `index.ts` | The cab in the game: what is on the road, who has the wheel, the screen |
| `ui.ts`, `screen.ts` | The panel, the "Where to?" list, the screen on the shelf |
| `model.ts`, `spec.ts` | The cab and its numbers |
| `fares/` | A cab shift in Port Hawkesbury ([fares/README.md](fares/README.md)) |

Check it with `node tools/run-node-check.mjs tools/cab-check.mjs`. Add `--real` for the real streets of Port Hawkesbury.

## Plan a ride

In the cab, press **J** or tap **Where to?**. Choose **Plan a ride**.
Leave **From** at your current position or pick a first curb. The cab drives to that pickup too.
Choose **To**. Use **Add stop** to put a point before it. Tap any point to edit it.
The arrows move a stop and × removes it.

Search all maps by default. Include the community to narrow down an address.
For a pin, choose the map, tap **Pick on map**, then tap a road. Zoom in with +.
Arrow keys move the pin. The preview shows the road distance and time for each leg.
If a road is missing, change that point. Your current ride stays intact until **Start ride** succeeds.
Use **Stop** to pause or steer to take over, then **Resume** or **End trip**.

## Trips across maps

Use `await cab.startTrip(stops, mode)` with a list of `TripStop` values from `trip.ts`.
Each has an area ID, label and x/z in that map. Optional east/north check the world position.
The picker and preview try the original map first for a street, junction or pin.
On an overlap they can try the same world point on another map, including when a later leg fails.
A junction needs both roads at that point. The ride keeps the chosen map and curb across transfers.
West Bay lists the two distant sections of Cameron Mountain Road separately.
At the Mabou Harbour wharf lane and Sugar Camp the cab stops beside the entrance.
The panel shows the straight-line distance from the curb to the site.
A civic target uses the road frontage for steering and the address point for the offset.
Pass `cab.selectedMode` to use the choice in **Where to?**, or pass `'regular'` or `'crazy'` explicitly.
Omitting the mode starts a regular ride. Check `answer.ok` before replacing a planner preview.

```ts
const answer = await cab.startTrip([pickup, ...via, dropoff], cab.selectedMode);
if (!answer.ok) show(answer.text);
```

`cab.go` and `cab.toPoint` use the picker choice. Each accepted leg carries its own mode.
Stopping holds Crazy Cab in place. Taking over on the road releases the guide.
Resume replans from the player’s position. Direct three-argument `driver.request` calls,
including the fare driver, always use ordinary controls.

Crazy Cab follows the lane samples at 200 km/h. Each 120 Hz step moves up to 0.463 m
in three dimensions. The last fraction ends on the curb or the next map’s entry point.
The vehicle still tests contacts on each step. A hit can move another car but cannot shove
the cab off its path. For a gap with no playable land, a curve joins the two road headings.
The crossing display tracks the cab along that curve. Steering there hands over on the
next playable road. Loading a page pauses the simulation.

`cab.itinerary` holds the current stop index, mode, directed gates and planned curb in world metres.
The next map consumes the ordinary crossing handoff once. It plans its own local leg.
The existing seam crossing can span a strip between maps. The cab counts only metres it drove.
Run `node tools/run-node-check.mjs tools/cab-trips.mjs` for all the road pairs.
Use `tools/check-all.sh --only cab-trips-browser` to drive across two borders and back.

## Trips for another mode

`main.ts` holds the cab as `cab` (null for every other ride). All calls are in `cab.driver`, a `CabDriver`. Points are world
metres: `x = east - village[0]`, `z = village[1] - north`.

```ts
const d = cab.driver, v = vehicle;
const answer = d.request(v, { x, z, side: 'same', reach: 40 }, 'Granville Green');
if (!answer.ok) show(answer.text);            // answer.reason: see the table
else meter(answer.metres, answer.seconds);

const off = d.onResult(r => {                 // once for each trip, at its end
  if (r.end === 'arrived') openDoors(r);      // the same car then waits for the next request
});
```

| Call | What it does |
|---|---|
| `request(at, want, label)` | Starts a trip. A good request replaces a running trip. A refused request changes nothing |
| `stop(at)` | Pulls over soon and keeps the destination |
| `resume(at)` | Goes on to the kept destination from where the cab is now |
| `takeOver()` | Gives the wheel to the player and keeps the destination |
| `cancel(at)` | Ends the trip |
| `state`, `doing`, `left` | The state, a few words for the screen, and the metres to go |
| `result` | The last result |

`side: 'same'` stops only on the point's own side of the street, so a passenger does not cross. Without it, the cab prefers
that side but can stop across the street. `reach` is how far the curb may be from the point (150 m when left out).

Call `cab.go(x, z, label)` instead of `request` for a player's own choice. It also refuses during a room race or game, and
during a cab shift. The shift in [fares/](fares/README.md) is the first user of these calls.

### An actual stop

`arrived` comes only after the cab stood still for one second (`REST_TIME`) at the end of its line. The result has the pose
(`x`, `z`, `heading`), the metres to the requested point (`distance`) and to the planned curb (`curbError`, about 0.3 m), the
side (`sameSide`) and the street. A listener may call `request` at once, so one stop can lead to the next. A request for
a curb where the cab stands already is an arrival after that second. The cab then holds its parking brake in the state `arrived` until the next call.

### What can go wrong

| What | Answer or result |
|---|---|
| The cab is not on a street (a field, a lot, a runway) | `off-road` |
| No street within `reach` | `no-street` |
| Streets there, but no way to them | `not-connected` |
| Something stands in the lane | It waits 6 s, then goes past it where the street is wide enough and nobody comes |
| Somebody stands at the chosen curb | It stops right behind them when that is within `reach`, and `distance` tells how far that is |
| Cars come without a gap at a junction | It waits. After a minute it looks for another way |
| The street is closed | After about 14 s it turns round and goes another way (`reroutes`) |
| No other way | The state `blocked` after about 50 s. The trip stays. It looks again every 8 s, and `resume` also tries again |
| The player steers, brakes or accelerates | The state `manual`. The trip stays, and `resume` goes on |
| A reset, a jump to a place, a tow from the water | The result `moved`, also while the player drives. It is never an arrival |
| `request` while a trip runs | The old trip gives the result `replaced` |

### What the cab does not do

- It skips ramps and divided roads whose direction is unknown. The Port Hastings rotary has a directed route.
- It skips tracks and private lanes (kind 4) except for measured approaches. These serve Troy Drive,
  Ballams Point Lane, Golden Shore Lane, Cape Mabou Road, Rosedale Road, eastern Cameron Mountain Road,
  Walkerville Road and Orion Cres. The Canso map also connects the two parts of General Line Road and
  MacIntyre Mountain Road. Only the existing crossings carry a ride between maps.
  The regular cab follows the centre of an approach at up to 4 m/s. Neither cab turns round or
  takes passengers on the narrow section.
- It gives way by the shape of a junction, not by the drawn stop signs.
- It sees vehicles. A person or a prop on the road is not in `bodies`. When something solid stops it, it backs up
  and takes a wider line, and after four tries it looks for another street.

## Speed limits

The modern road signs and the regular cab share a network. Each direction has a list of speeds in km/h,
with distances in metres from the start of that edge. The travel time covers just the part of each zone the
route uses. It includes turn costs. It cannot predict traffic, braking or the wait at a light.
A turn keeps its approach speed limit until the first board on the new street. The driver can always go
slower for a bend, a stop, rough ground or another vehicle. Manual driving has no new speed cap.

These are **game limits**. The actual extent of each zone is uncertain.

* `posted` marks the position of a speed board in the game catalogue. The town and Judique have extra
  fitted boards. A warning with a curve speed, an advance warning and a school plaque do not set the limit.
  The board facing the driver wins over a nearby mapped change. For example, the two signs on Industrial
  Park Road are about 32 m apart. The northbound cab meets 60 and the southbound cab meets 70.
* `osm` means a nearby named way has a numeric speed tag for this direction. The profile keeps the way ID.
  [Way 626390420](https://www.openstreetmap.org/way/626390420) and
  [way 295033946](https://www.openstreetmap.org/way/295033946) cover different parts of Reeves Street.
  The [town study, sections 2.1.1 and 2.1.2](https://townofporthawkesbury.ca/wp-content/uploads/2023/11/1438272316Reeves-St.-Report.pdf#page=5)
  also describes a 70 approach and a 50 urban section.
  [Table 6.38 in the Bear Head study](https://www.novascotia.ca/nse/ea/bearHeadLNGTerminal/Section_6_Pg_33-110.pdf#page=79)
  describes the change from 60 to 70 south of Point Tupper Road. Both studies are historical.
  The game uses the fitted board positions for the two directions.
* `inferred` carries a local speed through a gap, or aligns a zone with the sign on that approach.
  In particular the south end of Industrial Park Road lacks continuous tag coverage.
* `fallback` means a game choice of 70 on a highway, 50 on other pavement, 35 on gravel and
  15 on narrow access lanes. The driver and travel time also use the lower handling
  caps of 4 m/s on those lanes and 7 m/s on washboard.
  The [provincial network](https://data.novascotia.ca/api/views/484g-adjn) has road classes and directions.
  It has no speed column. A national road segment speed of −1 means unknown.

The tagged lines are © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).
The public extract URL and its SHA-256 are in [speed-ways.json](../speed-ways.json).
To refresh, select road ways that intersect a playable box or extension and have `maxspeed`,
`maxspeed:forward` or `maxspeed:backward`. Export a gzipped GeoJSON FeatureCollection with
`source`, `source_sha256`, `attribution` and `licence`. Each feature has a numeric way ID,
`properties.tags` and a LineString in original order. Run
`node tools/run-node-check.mjs tools/speed-ways.mjs ways.geojson.gz` at the repository root.
The 31 December selection had speed tags on 454 of 1,720 ways. The converter kept the 447 named
ways and skipped seven unnamed lines. It rounds the projected vertices to metres and stores the
first point followed by metre offsets. Zero in a speed column means no value for that direction.
For example [way 626391257](https://www.openstreetmap.org/way/626391257) has 70 westbound
and 50 eastbound. The rotary exit keeps 50 up to the westbound 70 board as a game estimate.
The matcher checks name, distance and heading in intervals up to 6 m long.
Run `tools/check-all.sh --only speed-profile speed-profile-land speed-profile-drive speed-signs-browser`.
The land check counts both directions, including each area's share of overlaps. It reports the distance
without a matching tag. A point observation alone does not prove a length of surveyed road.
