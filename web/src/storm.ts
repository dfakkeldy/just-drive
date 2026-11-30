/**
 * Start-of-shift Storm Day choice in plain mail play (storm-rules.ts).
 * Re-evaluates the live weather / RoadForecast condition at each shift start (and after live refresh).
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

  private readonly getCondition: () => StormCondition;
  private readonly testVisit: boolean;

  constructor(
    private readonly shift: Shift,
    private readonly endings: Endings,
    condition: StormCondition | (() => StormCondition),
    private readonly onDone?: () => void,
    testVisit = false,
  ) {
    this.getCondition = typeof condition === 'function' ? condition : () => condition;
    this.testVisit = testVisit;
  }

  /** Latest evaluated storm condition from the live forecast or forced URL key. */
  get condition(): StormCondition {
    return this.getCondition();
  }

  /** True when the start of the current shift should present the drive-or-stay-home choice. */
  shouldOffer(): boolean {
    if (this.shift.fired || this.shift.ended) return false;
    if (!canOfferStayHome(this.shift.career)) return false;
    if (this.decidedDay === this.shift.career.day) return false;
    const cond = this.getCondition();
    if (!cond.active) return false;
    if (!cond.forced && this.testVisit) return false;
    return true;
  }

  /** Offer the storm choice if due; returns true if the dialog opened, false if play should proceed right away. */
  maybeOffer(after = this.onDone): boolean {
    if (!this.shouldOffer() || this.endings.busy) return false;
    const cond = this.getCondition();
    const day = this.shift.career.day;
    this.decidedDay = day;
    this.pendingDirect = false;
    const copy = stormModalCopy(day, cond.reason);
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
