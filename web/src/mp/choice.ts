/** Pure multiplayer arrival-choice resolution shared across Start Here and area crossings. */
export interface MultiplayerChoice { readonly on: boolean; readonly room: string | null }
export interface StoredMultiplayerChoice { readonly choice: MultiplayerChoice | null; readonly at: string | null }

export const sameMultiplayerChoice = (a: MultiplayerChoice | null, b: MultiplayerChoice | null): boolean =>
  a === b || (!!a && !!b && a.on === b.on && a.room === b.room);

export const sameStoredSnapshot = (a: StoredMultiplayerChoice, b: StoredMultiplayerChoice): boolean =>
  sameMultiplayerChoice(a.choice, b.choice) && a.at === b.at;

/**
 * Resolve the multiplayer choice on arrival from this tab's carried choice and the
 * newest saved storage snapshot.
 *
 * Public Open road comes out ONLY when the carried choice is public and either the
 * saved choice is public or storage was already empty or unreadable before leaving.
 */
export function resolveMultiplayerArrival(
  carried: MultiplayerChoice,
  arrived: StoredMultiplayerChoice | null,
  departed?: StoredMultiplayerChoice | null,
  unstartedOverride = false,
): MultiplayerChoice {
  // Off carried by this tab always stays Off, whatever storage holds.
  if (!carried.on) return carried;

  // Storage unreadable on arrival.
  if (!arrived) {
    if (departed === null) return carried;
    if (!carried.room) return { on: false, room: null };
    return carried;
  }

  // Storage readable but empty on arrival.
  if (!arrived.choice) {
    if (departed && departed.choice === null && departed.at === arrived.at) return carried;
    if (!carried.room || departed?.choice) return { on: false, room: null };
    return carried;
  }

  const saved = arrived.choice;
  const unchanged = !!departed && sameStoredSnapshot(departed, arrived);

  // Saved Off wins over any carried On, except an unstarted ?room= over an unchanged older Off.
  if (!saved.on) {
    if (unstartedOverride && carried.room && unchanged) return carried;
    return saved;
  }

  // Both carried and saved are On.
  if (carried.room && !saved.room) return carried;
  if (!carried.room && saved.room) return saved;
  if (carried.room && saved.room) return unchanged ? carried : saved;
  return carried;
}
