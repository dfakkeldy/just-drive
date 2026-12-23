import assert from 'node:assert/strict';
import { CrushCage, collide, breach } from '../web/src/gameplay/impact.ts';
import { contact, cutWall, walls } from '../web/src/gameplay/contact.ts';
import { allowsCrashDrive } from '../web/src/gameplay/drive-mode.ts';
import { AREAS } from '../web/src/area.ts';
import { GT_SPEC } from '../web/src/gameplay/gt.ts';
import { bindShiftWear } from '../web/src/mail/vehicle-wear.ts';
import { Damage } from '../web/src/damage-rules.ts';

for (const {id} of AREAS) {
  const q = new URLSearchParams({ area:id, crash:'1' });
  assert.ok(allowsCrashDrive(q,true,false,false));
  for(const flags of [[false,false,false],[true,true,false],[true,false,true]])
    assert.equal(allowsCrashDrive(q,...flags),false);
  for(const key of ['room','mp','trip','trailer','demo','daily']){
    q.set(key,'1');
    assert.equal(allowsCrashDrive(q,true,false,false),false);
    q.delete(key);
  }
  q.set('mp','0'); assert.ok(allowsCrashDrive(q,true,false,false));
}
const a={vx:-27,vz:6}, b={vx:7,vz:-5};
const energy=()=>a.vx**2+a.vz**2+1.12*(b.vx**2+b.vz**2);
const before=energy(), momentum=a.vx+1.12*b.vx;
assert.equal(collide(a,b,1,0),34);
assert.ok(energy()<before && Math.abs(a.vx+1.12*b.vx-momentum)<1e-9);
assert.equal(a.vz,6); assert.equal(b.vz,-5);
assert.equal(collide(a,b,1,0),0,'separating cars receive no second impulse');
const slide={vx:-7,vz:43};
assert.equal(breach(slide,1,0),0,'a glancing blow is not a breach');
slide.vx=-32;assert.equal(breach(slide,1,0),32);
assert.ok(slide.vx<0 && Math.abs(slide.vx**2-(32*32-120))<1e-9 && slide.vz===43);
const cage=new CrushCage();
cage.hit(0,-2,0,1,2.8);
assert.equal(cage.damage,0);
cage.hit(.9,-2.1,0,1,23);
for(let i=0;i<120;i++)cage.step(1/120);
assert.ok(cage.nodes[4].dz>.25 && cage.nodes[4].dz>cage.nodes[0].dz*2);
assert.ok(Math.abs(cage.nodes.at(-1).dz)<.01,'an impact at the nose leaves the tail intact');
assert.equal(cage.step(1/120),false,'dormant after settling');
for(let i=0;i<40;i++){ cage.hit(.9,-2.1,0,1,100); for(let j=0;j<120;j++)cage.step(1/120); }
assert.ok(cage.damage<=.921 && cage.nodes.every(p=>Math.hypot(p.dx,p.dz)<1));
for(const heading of [0,1.5,Math.PI,-.7]){
  const home={x:10,z:-5,half:7,halfWidth:5,heading};
  for(const wall of walls(home)){
    const car={x:wall.x,z:wall.z,spec:GT_SPEC,heading:wall.heading+Math.PI/2};
    assert.ok(contact(car,wall));
    const sides=cutWall(wall,0,1.9);
    assert.equal(sides.length,2);
    assert.ok(sides.every(s=>!contact(car,s)),'the opening admits a car');
    car.x+=3*Math.sin(wall.heading);car.z-=3*Math.cos(wall.heading);
    assert.ok(sides.some(s=>contact(car,s)),'the neighbouring boards remain solid');
  }
}
const shift=new Damage(), vehicle={};
bindShiftWear(vehicle,shift,false,true);
assert.equal(vehicle.damage,shift);assert.ok(vehicle.desktopPull);
shift.hit('impact',12);assert.ok(shift.total>0);
bindShiftWear(vehicle,shift,true,false);assert.equal(shift.total,0);assert.equal(vehicle.damage,null);
console.log('PASS shared drive policy, momentum, panel deformation, breakable walls and separate mail repairs');
