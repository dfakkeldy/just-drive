# A cab shift in Port Hawkesbury

One shift, two ways to play it: drive the cab, or watch it drive itself. Both use the same passengers, calls, stops and
prices. The player can change between them at any time, also with a passenger in the cab.

| File | What it does |
|---|---|
| `stops.ts` | Where passengers wait and get out |
| `calls.ts` | Who calls, from where to where, and the price (`CallDesk`). Pure rules |
| `job.ts` | The shift: pickup, doors, ride, pay, pause, take over, end (`CabJob`). Pure rules. The table at its top says what each event does |

Check it with `node tools/run-node-check.mjs tools/fares-check.mjs`. Add `--real` for the real streets of Port Hawkesbury,
and `--part stops`, `--part watch` or `--part drive` for one part of that.

## Rules that must stay true

- A stop counts only at rest: one second, beside the passenger, along the street, with the passenger on the right of the cab.
- The pedals are locked while a door is open.
- A fare is paid once, when the passenger is out and the door is shut. The price is fixed at the call.
- The cab sees vehicles and not people. So the stop table keeps people out of traffic: every stop, and the whole
  strip where somebody walks, is off every street. `fares-check --real` proves that for each stop.
- `CallDesk.ring` plans one route at most. Ask again in the next frame after null.
- The shift never touches the mail game: no score, no career, no saved data.

## Add a stop

Add a line to `STOPS`: a public place or a street, never a house, a business name or a person. `stand` is about one metre
off the edge of the street, on the side where the passenger waits. Then run the check with `--real --part stops`.
