import { CAR_SPEC, deepFreeze, type VehicleSpec } from '../vehicle-spec';

/**
 * The self-driving cab: smooth, quiet and quick enough for town. Its rear wheels steer too, so it turns in a small
 * space, like a city taxi: `maxSteer` is the sum of both axles, and the model shows the share of each.
 */
export const CAB_SPEC: VehicleSpec = deepFreeze({
  ...CAR_SPEC,
  wheelbase: 2.56, track: 1.58, wheelRadius: .36,
  halfLength: 2.1, halfWidth: .93, height: 1.98, mass: 1750,
  envelope: { circles: [-1.18, 0, 1.18], radius: .93, reach: 3.3, sweepHalfWidth: .95, sweepHalfLength: 2.12, overhead: 1.5, grassHalfWidth: 1.3, grassHalfLength: 2.6, nose: 3 },
  // Electric pull from rest, gentle at the top: about 130 km/h on pavement.
  engineAcceleration: 4.4, enginePower: 74, tractionShare: .8, aeroDrag: .0011,
  reverseSpeed: 6, reverseAcceleration: 2.6, brake: 9.5, handbrake: 6,
  cornering: 1.6, gripLock: 1, maxSteer: .74, steerBaseRate: .8, steerSpeedRate: 2.4, steerSpeedScale: 7, steerReturnRate: 3.4,
  // A heavy floor full of batteries: it hardly leans.
  pitchGain: .003, pitchLimit: .02, rollGain: .0035, rollLimit: .03, leanRate: 5,
  shakePitch: .008, shakeRoll: .01, shakeHeight: .014, hardSteerDrag: 2.4,
  drift: undefined,
  chase: { back: 7.1, height: 2.9, lookAhead: 4.2, lookHeight: 1.2, speedBack: .05, maxSpeedBack: 2.2 },
});
