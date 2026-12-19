/**
 * The shared score stream. Game code reports plain facts here and never decides points; score-rules.ts turns the
 * facts into points. New kinds (a drift, airtime, a near miss, a broken prop) are new `kind` strings and new rows in
 * the rules' tables. A kind whose points depend on how big it was carries its own facts (a drift: `drift`). In normal mail
 * play the stream records and nobody listens.
 */
import type { DriftFacts } from './drift-rules';
import type { JumpFacts, NearMissFacts } from './stunt-score-rules';
import type { MailCannonFacts } from './mail-cannon-rules';
import type { RolloverFacts } from './rollover-rules';
import type { CattleFacts } from './cattle-rules';

export interface ScoreEvent {
  /** What happened: a complaint kind ('lawnMail', 'boxDown'...), a mailbox grade ('box:rock'...'box:down'), 'rut', 'schoolBus'. */
  readonly kind: string;
  /** Where: 'route' for ordinary ground, or a protected place: 'cemetery', 'church', 'busStop'. */
  readonly place: string;
  /** Speed of the player's vehicle when it happened, m/s (0 when it is not known). */
  readonly speed: number;
  /** Play seconds since the run began; paused time does not count. */
  readonly time: number;
  /** Who or what was involved, when that matters: an 'animal' or a 'person' never scores. */
  readonly subject?: string;
  /** A finished drift (kind 'drift'): its angle, length, seconds, surface and whether it ended without a hit. */
  readonly drift?: DriftFacts;
  /** A finished jump (kind 'airtime'): airtime seconds, ground length, peak clearance and whether it landed cleanly. */
  readonly jump?: JumpFacts;
  /** A close pass past traffic or a parked car without contact (kind 'nearMiss'). */
  readonly nearMiss?: NearMissFacts;
  /** A Mail Cannon throw (kind 'mailCannon'): throw distance, launch speed, hit quality and target box. */
  readonly mailCannon?: MailCannonFacts;
  /** A car rollover (kind 'rollover'): resting pose (side or roof), cause and entry speed. */
  readonly rollover?: RolloverFacts;
  /** Cattle moved and set down unhurt (kind 'cattleRustle'): straight-line metres, animal and carrier. */
  readonly cattle?: CattleFacts;
  /** Where, in game metres, when it is known (the Boss heads for the newest complaint). */
  readonly x?: number;
  readonly z?: number;
  /** The Boss saw it happen (Get Fired): it scores double. */
  readonly witnessed?: boolean;
}
export type ScoreListener = (event: ScoreEvent) => void;

/** The last events, for a check or a dev console; the stream never grows without bound. */
export const KEEP = 64;

export class ScoreStream {
  readonly recent: ScoreEvent[] = [];
  reported = 0;
  /** Counts clear() calls: a listener knows a new run began even when the last run reported nothing. */
  runs = 0;
  private readonly listeners = new Set<ScoreListener>();
  listen(listener: ScoreListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  report(event: ScoreEvent): void {
    this.reported++;
    this.recent.push(event);
    if (this.recent.length > KEEP) this.recent.shift();
    for (const listener of this.listeners) listener(event);
  }
  /** A new run. Listeners stay. */
  clear(): void { this.recent.length = 0; this.reported = 0; this.runs++; }
}
