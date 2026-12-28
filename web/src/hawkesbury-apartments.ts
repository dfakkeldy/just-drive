import type { Kit } from './port-hawkesbury';
import { v } from './site-kit';

const coal = 0x66696e, rust = 0xb57554, ivory = 0xd6d8d3;
const trim = 0x292729, pane = 0x788894, wood = 0xb09267;

/** Four storeys above the gravel court opposite the park. The street wall
 * is the origin. The corners have open decks on the upper three floors. */
export function parkApartments(k: Kit, base: number) {
  const w = 9.45, back = -21.5, top = 12.26;
  // Short front and rear panels sit just proud of the cladding.
  const end = (x: number, y: number, width: number, height: number, lift: number, tint: number, rear = false) => {
    const z = rear ? back - lift : lift, a = x - width / 2, b = x + width / 2;
    const rect = [v(a,y,z),v(b,y,z),v(b,y+height,z),v(a,y+height,z)];
    k.facet(rear ? rect.reverse() : rect, tint);
  };
  const side = (s: number, z: number, y: number, width: number, height: number, lift: number, tint: number) => {
    const x = (w+lift)*s, a = z + width/2, b = z - width/2;
    const rect = [v(x,y,a),v(x,y,b),v(x,y+height,b),v(x,y+height,a)];
    k.facet(s<0 ? rect.reverse() : rect, tint);
  };
  k.box(2*w,.08-base,-back,0,(base+.08)/2,back/2,0x8e8c85);
  k.box(2*w,3-.08,-back,0,1.54,back/2,rust);
  k.box(2*w,top-3,-back,0,(top+3)/2,back/2,coal);
  k.box(2*w+.23,.16,-back+.22,0,top,back/2,trim);
  end(0,3,2.92,top-3,.025,rust);
  end(0,2.92,2*w,.123,.038,trim);
  for (const s of [-1,1]) {
    side(s,-2.18,3,4.32,top-3,.027,ivory);
    side(s,-11.3,3,2.33,top-3,.027,ivory);
    side(s,-19.39,3,4.17,top-3,.027,ivory);
    side(s,-10.75,2.92,-back,.123,.038,trim);
    for (const z of [-6.37,-9.02,-11.29,-14.27,-16.39]) {
      const span = z===-11.29 ? 1.84 : 1.18;
      for (let floor=0; floor<4; floor++) {
        const y = .77+floor*3.02;
        if (!k.low) side(s,z,y,span+.17,1.49,.062,trim);
        side(s,z,y+.081,span,1.32,.082,pane);
        if (!k.low && span>1.22) side(s,z,y+.66,span,.067,.105,trim);
      }
    }
    // Four condenser housings on a pad beside each end bay.
    if (!k.low) {
      k.box(.64,.16,3.9,s*(w+.37),.23,-2.3,ivory);
      for (let i=0; i<4; i++) {
        const z=-.91-.922*i;
        side(s,z,.3,.83,.57,.647,ivory);
        side(s,z,.59,.47,.33,.66,0x818580);
      }
    }
  }
  for (let floor=0; floor<4; floor++) {
    const y = floor*3.02;
    for (const x of [-3.56,0,3.56]) {
      if (floor===0 && x===0) continue;
      const small = x===0 || (floor===0 && x>0);
      const b = small ? 1.11 : .63, h = small ? .81 : 1.54;
      if (!k.low) end(x,y+b,1.66,h,.071,trim);
      end(x,y+b+.093,1.46,h-.19,.09,pane);
      if (!k.low && !small) {
        end(x,y+b+.085,.068,h-.17,.112,trim);
        end(x,y+b+.79,1.47,.065,.112,trim);
      }
    }
    for (const x of [-7,-2.46,2.46,7]) end(x,y+.86,1.43,1.32,.062,pane,true);
  }
  k.box(1.37,.17,2.28,.71,-.055,1.14,0xbbb8ad);
  end(.71,.02,1.4,2.29,.068,ivory);
  end(.71,.02,1.17,2.17,.087,trim);
  end(.71,.64,.94,1.41,.101,pane);
  for (const s of [-1,1]) {
    const centre = 7.81*s;
    for (const u of [6.31,9.34]) k.box(.144,top-base,.142,u*s,(top+base)/2,1.57,wood);
    for(let j=0; j<4; j++) {
      const y = j*3.02;
      end(centre-.81*s,y+.02,1.12,2.32,.059,trim);
      end(centre-.81*s,y+.24,.98,1.97,.077,pane);
      end(centre+.61*s,y+.58,1.13,1.64,.073,pane);
      k.box(3.28,.16,1.75,centre,y+.04,.86,j ? wood : ivory);
      if (!j) continue;
      end(centre,y+1.09,3.25,.082,1.61,trim);
      side(s,.81,y+1.09,1.61,.082,-.064,trim);
      const count = k.low ? 4 : 8;
      for (let i=1; i<count; i++) end(centre-1.52+3.04*i/count,y+.13,.045,.98,1.571,trim);
      for (let i=1; i<(k.low?3:5); i++) side(s,(k.low ? .52 : .307)*i,y+.12,.041,.99,-.105,trim);
    }
    k.box(3.23,.157,.163,centre,top-.29,1.59,wood);
    if (!k.low) for (let i=0; i<4; i++) k.box(.108,.14,1.99,centre-1.54+i*1.022,top-.21,.89,wood);
  }
}
