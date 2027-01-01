import { CAR_SPEC, deepFreeze, type VehicleSpec } from '../vehicle-spec';

/**
 * The electric sports car. It pulls hardest from rest and through the middle speeds, because all four wheels drive and
 * there are no gears. The racing car is faster over 150 km/h. A lifted pedal slows the car, so a bend needs less brake.
 */
export const EV_SPEC: VehicleSpec = deepFreeze({
  ...CAR_SPEC,
  wheelbase: 2.78, track: 1.64, wheelRadius: .36, halfLength: 2.27, halfWidth: .96, height: 1.24,
  engineAcceleration: 12.4, enginePower: 400, tractionShare: 1.22, aeroDrag: .0016,
  electric: { regen: 3, regenPower: 92, crawl: 1.2, crawlSpeed: 5, hold: 2.6, launch: .42, launchSpeed: 2.4 },
  brake: 10.6, handbrake: 7, reverseSpeed: 7,
  // Less outright grip than the racing car, and no power slides: the body keeps its momentum and the front runs wide first.
  lateralInertia: 1, cornering: 1.52, gripLock: 1, hardSteerDrag: .9,
  maxSteer: .66, steerBaseRate: .5, steerSpeedRate: 3.1, steerSpeedScale: 7, steerReturnRate: 3.4,
  // The batteries lie in the floor: it hardly leans in a bend, but it sits down and dips with the pedal.
  pitchGain: .0036, pitchLimit: .04, rollGain: .0022, rollLimit: .03, leanRate: 9,
  shakePitch: .012, shakeRoll: .018, shakeHeight: .026,
  // Only the handbrake or a flick swings it, and it gathers itself up again early.
  drift: { angle: .3, maxAngle: .52, rotate: 3, carve: 1.22, scrub: .75, looseSpeed: 9, firmSpeed: 13, liftSpeed: 17, towed: .5 },
  chase: { back: 6.5, height: 2.25, lookAhead: 5.2, lookHeight: .82, speedBack: .045, maxSpeedBack: 2.1 },
});
