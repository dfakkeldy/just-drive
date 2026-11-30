/**
 * Start-of-shift Storm Day choice in plain mail play (storm-rules.ts).
 * Uses the shared Endings dialog frame so focus trap, keyboard/touch controls and world pause stay consistent.
 */
import type { Endings } from './ending';
import type { Shift } from './shift';
import { canOfferStayHome, stormModalCopy, type StormCondition } from './storm-rules';

export class StormShift {
  /** Which career day already received a decision (or was skipped), so the prompt never fires twice on one day. */
  decidedDay = 0;
  /** The last decision made in this session ('drive' | 'stay' | null). */
  lastChoice: 'drive' | 'stay' | null = null;
  /** True while waiting for the first settled frame on a direct (title-skipped) storm visit. */
  pendingDirect = false;

  constructor(
    private readonly shift: Shift,
    private readonly endings: Endings,
    readonly condition: StormCondition,
    private readonly onDone?: () => void,
  ) {}

  /** True when the start of the current shift should present the drive-or-stay-home choice. */
  shouldOffer(): boolean {
    if (!this.condition.active || this.shift.fired || this.shift.ended) return false;
    if (!canOfferStayHome(this.shift.career)) return false;
    return this.decidedDay !== this.shift.career.day;
  }

  /** Offer the storm choice if due; returns true if the dialog opened, false if play should proceed right away. */
  maybeOffer(after = this.onDone): boolean {
    if (!this.shouldOffer() || this.endings.busy) return false;
    const day = this.shift.career.day;
    this.decidedDay = day;
    this.pendingDirect = false;
    const copy = stormModalCopy(day, this.condition.reason);
    this.endings.offer(copy.tag, copy.title, copy.lines, [
      {
        label: copy.driveLabel,
        action: () => {
          this.lastChoice = 'drive';
          this.endings.close();
          this.shift.markStormDriven();
          after?.();
        },
      },
      {
        label: copy.stayLabel,
        action: () => {
          this.lastChoice = 'stay';
          this.endings.close();
          this.shift.stayHome();
          // Tomorrow is a storm-carried two-day shift; mark it decided so it starts straight away.
          this.decidedDay = this.shift.career.day;
          after?.();
        },
      },
    ]);
    return true;
  }

  /** Reset decision state on Start over (day 1). */
  reset(): void {
    this.decidedDay = 0;
    this.lastChoice = null;
    this.pendingDirect = false;
  }
}
