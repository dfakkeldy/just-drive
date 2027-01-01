# A cab shift in Port Hawkesbury

One shift, two ways to play it: drive the cab, or watch it drive itself. Both use the same passengers, calls, stops and
prices. The player can change between them at any time, also with a passenger in the cab.

| File | What it does |
|---|---|
| `stops.ts` | Where passengers wait and get out |
| `calls.ts` | Who calls, from where to where, and the price (`CallDesk`). Pure rules |
| `scene.ts` | What it looks like: the passengers, the mark at the stop, the door, and the view at a stop |
| `people.ts` | One passenger: one mesh, one draw |
| `index.ts` | The shift in the game: the words of the panel, the summary, the mark on the small map |
| `job.ts` | The shift: pickup, doors, ride, pay, pause, take over, end (`CabJob`). Pure rules. The table at its top says what each event does |

Check it with `node tools/run-node-check.mjs tools/fares-check.mjs`. Add `--real` for the real streets of Port Hawkesbury,
and `--part stops`, `--part watch` or `--part drive` for one part of that. The row `fares-browser` plays both shifts in the
real page.

## Rules that must stay true

- A stop counts only at rest: one second, beside the passenger, along the street, with the passenger on the right of the cab.
- The pedals are locked while a door is open.
- A fare is paid once, when the passenger is out and the door is shut. The price is fixed at the call.
- The cab sees vehicles and not people. So the stop table keeps people out of traffic: every stop, and the whole
  strip where somebody walks, is off every street. `fares-check --real` proves that for each stop.
- `CallDesk.ring` plans one route at most. Ask again in the next frame after null.
- The shift never touches the mail game: no score, no career, no saved data.

## How it joins the game

- The chunk loads when a shift starts, on the Port Hawkesbury map only. `CabRide.work(auto)` starts one (`../index.ts`).
- The ways in: **Cab shift** on the cab's panel, and two lines in Places. From another ride, Places changes to the cab and the
  new page starts the shift (`web/src/cab-shift.ts`). That wish is used once, and it is not in the address.
- While `job.hold` is true the cab brakes, because it has no trip. While `job.locked` is true a door is open.
- The view at a stop is only for a cab that drives itself. It looks for a clear place beside the street and stays away when
  there is none.
- The call object can change during a ride (a closed street gives another stop). Compare `call.id`.
- A shift starts to build every shader that no view has needed yet, because the view at a stop looks in new directions.
- After dark the cabin and the clothes shine a little by themselves (`cabinLight` in `../model.ts`). No lamp is added.

## Add a stop

Add a line to `STOPS`: a public place or a street, never a house, a business name or a person. `stand` is about one metre
off the edge of the street, on the side where the passenger waits. Then run the check with `--real --part stops`.
