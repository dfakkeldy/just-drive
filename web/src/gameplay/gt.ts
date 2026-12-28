import * as THREE from 'three';
import { Mesher, type RGB } from '../yard-kit';
import { CAR_SPEC, deepFreeze, type Rig, type VehicleSpec } from '../vehicle-spec';
import { artTag } from '../art-tags';
export { cockpit } from './cabin';

// Keep the measured wheelbase and contact envelope. Power is watts per kg,
// rolling drag comes from the actual ground and the rear tyres limit acceleration.
export const GT_SPEC: VehicleSpec = deepFreeze({
  ...CAR_SPEC, height: 1.32, engineAcceleration: 9.2, enginePower: 345, tractionShare: .92,
  brake: 11.5, handbrake: 7, aeroDrag: .00073, lateralInertia: 1,
  // Race tyres. Match the steering limit to the force available, so full lock
  // turns the velocity with the nose instead of accumulating a sideways skid.
  cornering: 1.65, gripLock: 1, hardSteerDrag: .32,
  maxSteer: .56, steerBaseRate: .37, steerSpeedRate: 2.9, steerSpeedScale: 5.5, steerReturnRate: 2.65,
  pitchGain: .0028, rollGain: .0036, leanRate: 8,
  drift: { rearDrive: true, angle: .49, maxAngle: .84, rotate: 4, carve: 1.12, scrub: .61,
    looseSpeed: 7, firmSpeed: 10, liftSpeed: 12, towed: .5 },
  chase: { back: 6.65, height: 2.02, lookAhead: 5.8, lookHeight: .88, speedBack: .032, maxSpeedBack: 1.6 },
});

const carbon: RGB = [.016, .018, .021], steel: RGB = [.22, .24, .26], ivory: RGB = [.8, .81, .78];
const red: RGB = [.63, .025, .012];

// A fastback, facing local -Z. Cross sections run from the splitter to the rear valance.
// The bends at the shoulders and roof catch a long moving reflection at sunset.
export function buildGT(low: boolean): Rig {
  const root = new THREE.Group(), body = new THREE.Group(), driverEye = new THREE.Object3D();
  root.name = 'Mabou GT'; root.rotation.order = 'YXZ'; root.add(body);
  driverEye.position.set(-.4, 1.08, .08); body.add(driverEye);
  const shell = new Mesher(), glazing = new Mesher(), trim = new Mesher(), lamps = new Mesher(), headlamps = new Mesher();
  // z, half-width, belt, top, top half-width
  const sections = [
    [-2.22,.76,.37,.49,.65],[-2.1,.87,.52,.6,.69],[-1.8,.92,.65,.71,.72],
    [-1.33,.94,.74,.775,.73],[-1.05,.916,.76,.789,.78],[-.58,.9,.78,1.08,.704],
    [-.29,.9,.792,1.238,.65],[.05,.9,.8,1.295,.628],[.48,.91,.82,1.30,.626],
    [.73,.925,.84,1.26,.65],[1.18,.945,.88,1.095,.69],[1.73,.93,.86,.925,.754],
    [2.04,.9,.824,.876,.76],[2.18,.825,.762,.80,.745],
  ];
  // Form the centre pillars in the slope of the side windows. The arches
  // follow the same axles as the suspension.
  const cuts = [...sections.map(row => row[0]), .35, .44];
  for (const side of [-1, 1]) {
    for (const offset of [-.427,-.4,-.37,-.295,-.19,0,.19,.295,.37,.4,.427])
      cuts.push(side * GT_SPEC.wheelbase / 2 + offset);
  }
  cuts.sort((a,b) => a-b);
  for (const s of [-1, 1]) {
    const rows = cuts.map(z => {
      const i = Math.max(1, sections.findIndex(row => row[0] >= z));
      const a = sections[i-1], b = sections[i], f = (z - a[0]) / (b[0] - a[0]);
      const [,w,belt,top,roof] = a.map((v,k) => v + (b[k] - v) * f);
      const arch = Math.abs(Math.abs(z) - GT_SPEC.wheelbase / 2);
      const bottom = arch > .401 ? .185 : .35 + Math.sqrt(Math.max(0, .386 ** 2 - arch ** 2));
      return [[s*(w-.013),bottom,z],[s*w,Math.max(bottom+.003,belt-.065),z],[s*(w-.028),Math.max(bottom+.006,belt),z],
        [s*(w-.095),belt+.018,z],[s*roof,top-.029,z],[s*(roof-.085),top,z],[0,top+.018,z]];
    });
    for (let i=1;i<rows.length;i++) {
      const a=rows[i-1], b=rows[i];
      for (let j=0;j<a.length-1;j++) {
        const z = cuts[i];
        const window = (j===3 && (z> -1.05 && z<=.35 || z>.44 && z<=1.18)) ||
          (j===5 && (z> -1.05 && z<=-.29 || z>.73 && z<=1.73));
        const q=[a[j],b[j],b[j+1],a[j+1]];
        (window ? glazing : shell).quad(s===1 ? q.reverse() : q, window ? ivory : red);
      }
    }
    for (const row of [rows[0], rows[rows.length-1]]) {
      for (let i=0;i<row.length-1;i++) {
        const [x,y,z] = row[i], [u,v] = row[i+1];
        if (s*z > 0) shell.tri(x,y,z, u,v,z, 0,.185,z, red);
        else shell.tri(u,v,z, x,y,z, 0,.185,z, red);
      }
    }
    // Seat backs and headrests seen through the windows from outside.
    trim.box(s*.38,.69,.35,.49,.55,.13,carbon,false);
    trim.box(s*.38,1.03,.39,.29,.19,.12,carbon,false);
    trim.box(s*.85,.173,0,.15,.074,1.86,carbon,false);
    trim.box(s*.879,.818,-.59,.14,.039,.045,carbon);
    trim.box(s*.955,.849,-.59,.143,.082,.175,red,false);
    trim.box(s*.916,.705,.49,.018,.025,.16,steel);
    trim.box(s*.919,.293,.632,.025,.086,.39,carbon,false);
    trim.box(s*.916,.356,.70,.022,.022,.23,steel,false);
    // A dark liner behind the tyres keeps daylight out of the arches.
    for (const end of [-1,1]) trim.box(s*.612,.425,end*GT_SPEC.wheelbase/2,.034,.54,.91,carbon,false);
    trim.box(s*.6,.94,1.89,.055,.19,.072,carbon);
    trim.box(s*.85,1.044,1.925,.024,.107,.29,carbon,false);
    lamps.box(s*.51,.69,2.192,.65,.048,.026,ivory,false);
    headlamps.box(s*.56,.436,-2.227,.338,.045,.022,ivory);
    for(const x of [.531,.68]){
      trim.cyl(s*x,.263,2.166,.067,.126,steel,'z',14);
      trim.cyl(s*x,.263,2.188,.051,.09,carbon,'z',14);
    }
  }
  trim.box(0,1.023,1.925,1.72,.042,.217,carbon,false);
  trim.box(0,.16,-2.158,1.755,.06,.19,carbon,false);
  trim.box(0,.3,-2.222,1.194,.14,.028,carbon);
  trim.box(0,.684,2.181,1.665,.134,.018,carbon,false);
  trim.box(0,.475,2.19,.437,.141,.018,carbon);
  const plate = document.createElement('canvas');
  plate.width = 384; plate.height = 112;
  const ink = plate.getContext('2d')!;
  ink.fillStyle = '#fff9e5'; ink.fillRect(0,0,384,112);
  ink.fillStyle = '#173146'; ink.textAlign = 'center'; ink.font = 'bold 78px monospace';
  ink.fillText('GT  19',192,84);
  const map = new THREE.CanvasTexture(plate);
  map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(.416,.121),new THREE.MeshBasicMaterial({map}));
  tag.position.set(0,.475,2.202);
  body.add(tag);
  trim.box(0,.24,2.15,1.645,.18,.075,carbon,false);
  trim.box(0,.205,0,1.46,.08,4.28,carbon,false);
  for(let j=-2;j<=2;j++) trim.box(j*.156,.183,2.121,.025,.141,.202,carbon,false);
  const paint = new THREE.MeshStandardMaterial({vertexColors:true, metalness:.24, roughness:.29, side:THREE.DoubleSide});
  artTag(paint,'car');
  const satin = new THREE.MeshStandardMaterial({vertexColors:true,metalness:.17,roughness:.52,side:THREE.DoubleSide});
  const tail = new THREE.Mesh(lamps.geometry(), new THREE.MeshStandardMaterial({color:0xc90a06,emissive:0xff1204,emissiveIntensity:.5}));
  // night.ts finds the head lamps by this material name. It aims the beams from them and lights the lens after dark.
  const lens = new THREE.MeshStandardMaterial({vertexColors:true,metalness:.17,roughness:.3});
  lens.name = 'Head lamp';
  const glass = new THREE.Mesh(glazing.geometry(),new THREE.MeshStandardMaterial({
    color:0x82a9ba, roughness:.17, transparent:true, opacity:.24, depthWrite:false,
    side:THREE.DoubleSide, forceSinglePass:true,
  }));
  glass.name = 'GT glass';
  body.add(new THREE.Mesh(shell.geometry(),paint), new THREE.Mesh(trim.geometry(),satin),tail,new THREE.Mesh(headlamps.geometry(),lens),glass);
  const rim = new Mesher(), n = low ? 16 : 28;
  rim.cyl(0,0,0,.35,.272,carbon,'x',n);
  for(const s of [-1,1]){
    rim.cyl(s*.127,0,0,.256,.022,steel,'x',n);
    rim.cyl(s*.137,0,0,.235,.01,carbon,'x',n);
    rim.cyl(s*.145,0,0,.064,.013,steel,'x',12);
    for(let j=0;j<5;j++){
      const a=j*Math.PI/5;
      rim.at(s*.144,0,0,0,a); rim.box(0,0,0,.012,.032,.464,steel,false);
    }
    rim.at(0,0,0);
  }
  const wheelGeometry=rim.geometry();
  const axle = (s:number, z:number) => {
    const pivot=new THREE.Group(), wheel=new THREE.Mesh(wheelGeometry,satin);
    pivot.position.set(s*GT_SPEC.track/2,GT_SPEC.wheelRadius,z*GT_SPEC.wheelbase/2);
    pivot.add(wheel); root.add(pivot);
    return {pivot,wheel};
  };
  const fl=axle(-1,-1),fr=axle(1,-1),rl=axle(-1,1),rr=axle(1,1);
  return { root, body, driverEye, wheels:{fl:fl.wheel,fr:fr.wheel,rl:rl.wheel,rr:rr.wheel},
    steer:{fl:fl.pivot,fr:fr.pivot}, brakeLights:[tail] };
}
