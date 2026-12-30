import { BoxGeometry } from 'three';
import { parkApartments } from './hawkesbury-apartments';
import type { Kit } from './port-hawkesbury';
import type { waterfrontHouses } from './hawkesbury-waterfront-data';
import { v } from './site-kit';

const white = 0xe9e7dd, cream = 0xd6d3c7, slate = 0x414549, blue = 0x516a83;
const sash = 0xf2f1ea, pane = 0x384f59, stoneGrey = 0x857f76;
// Two stacked boxes share a hidden pair of faces. Keep every outer
// triangle in its original position, including the bottom on slopes.
function joinedBox(k: Kit, width:number, height:number, depth:number,
    x:number, y:number, z:number, colour:number, seam:'top'|'bottom') {
  const g=new BoxGeometry(width,height,depth);
  const normal=seam==='top'?1:-1;
  g.setIndex(Array.from(g.index!.array).filter(i=>g.attributes.normal.getY(i)!==normal));
  g.clearGroups();
  k.add(g,colour,null,k.matrix(x,y,z,{}));
}

export function granvilleHouses(k: Kit, houses: ReturnType<typeof waterfrontHouses>, exag: number, sea: number) {
  if (!Number.isFinite(exag + sea)) return;
  const panel = (x: number, bottom: number, z: number, w: number, h: number, colour: number) =>
    k.facet([v(x-w/2,bottom,z),v(x+w/2,bottom,z),v(x+w/2,bottom+h,z),v(x-w/2,bottom+h,z)],colour);
  function window(x: number, y: number, z: number, w: number, h: number) {
    panel(x,y-.075,z+.04,w+.15,h+.15,sash);
    panel(x,y,z+.075,w,h,pane);
    panel(x,y+h*.52,z+.105,w,.049,sash);
    if (k.low) return;
    panel(x,y+h*.56,z+.105,w,h*.44,0x79929c);
    panel(x,y+h*.55,z+.132,.043,h*.45,sash);
    panel(x,y-.12,z+.13,w+.23,.09,white);
  }
  function door(x: number, z: number, colour: number) {
    panel(x,.04,z+.03,1.18,2.25,sash);
    panel(x,.04,z+.06,1,2.16,colour);
    panel(x,.89,z+.105,.74,1.05,pane);
    if (!k.low) panel(x+.37,.72,z+.14,.066,.21,0xd1be8b);
  }
  function sideWindows(width: number, positions: number[], ys: number[], hip: boolean) {
    for (const side of [-1,1]) for (const z of positions) for (const y of ys) {
      const x = width*side;
      // Two panes on the wall. The back and sides of a solid insert
      // would be hidden behind the surround at street level.
      const paneAt = (depth: number, w: number, h: number, tint: number) => {
        const p = x + side*depth;
        k.facet([v(p,y-h,z-w),v(p,y-h,z+w),v(p,y+h,z+w),v(p,y+h,z-w)],tint);
      };
      paneAt(.067,.54,.72,sash);
      paneAt(.092,.455,.63,pane);
      if (!k.low && !hip) k.box(.55,.07,1.31,x+side*.24,y+.83,z,slate,{rz:-side*.32});
    }
  }
  for (const house of houses) {
    const hip = house.style === 'bay';
    const floor = sea + (house.floor - sea) * exag, base = (house.bottom - house.floor) * exag - .2;
    k.atFloor(house, floor);
    // The main wall and each lower wing extend to the slope on all four sides.
    const [body, wing, porch] = house.rects;
    const wall = (r: number[], h: number, colour: number) => {
      const [a,b,c,d] = r;
      joinedBox(k,b-a,.12-base,d-c,(a+b)/2,(base+.12)/2,(c+d)/2,0x817e76,'top');
      joinedBox(k,b-a,h-.12,d-c,(a+b)/2,(h+.12)/2,(c+d)/2,colour,'bottom');
    };
    if (house.style==='chiavari') {
      // A recessed, stepped entrance between a double garage and a window bay.
      const trim=0x39383a, granite=0xb1a491, grey=0xb9b9b6;
      // The fourth footprint covers the open steps. Only the house
      // and its two wings have walls down to the foundation.
      for (const r of house.rects.slice(0,3)) {
        const [left,right,back,front]=r;
        const centre=r===body, eave=centre?5.2:4.12;
        wall(r,eave,grey);
        k.roof({a0:back,a1:front,c:(left+right)/2,w:(right-left)/2,eave,
          rise:centre?1.36:1.66,alongX:false,hip0:true,hip1:true,over:.27,color:0x333337,tex:null,fascia:trim});
      }
      for (const x of [-8.73,-5.31]) {
        panel(x,.03,6.83,3.03,2.57,trim);
        panel(x,.06,6.86,2.88,2.43,0x696668);
        for (const dx of [-.65,.65]) panel(x+dx,1.76,6.9,1.05,.34,0x242326);
        if(!k.low)for(let i=1;i<=3;i++)panel(x,.56*i,6.9,2.8,.03,trim);
      }
      for(const x of [-10.51,-3.46])panel(x,.12,6.84,.57,3.95,granite);
      for(const x of [3.27,6.82])panel(x,.12,5.57,.5,3.96,granite);
      for(const [x,z,h] of [[.57,4.66,3.14],[2.13,4.66,3.14],[4.43,5.54,1.94],[5.83,5.54,1.94]]) {
        panel(x,.38,z,.95,.65,pane);
        panel(x,1.95,z,.96,h,pane);
        panel(x,2.51,z+.04,.96,.055,trim);
        if(h>2)panel(x,4.38,z+.04,.96,.066,trim);
      }
      panel(-1.5,4.35,4.66,1.61,.64,pane);
      panel(-1.5,.76,4.67,1.41,2.29,trim);
      panel(-1.5,2.32,4.71,.66,.42,pane);
      const [left,right,back,front]=house.rects[3];
      k.roof({a0:back,a1:front,c:(left+right)/2,w:(right-left)/2,eave:3.74,rise:.43,
        alongX:false,hip1:true,over:.13,color:0x333337,tex:null,fascia:trim});
      k.box(right-left,.14,front-back,(left+right)/2,3.59,(back+front)/2,trim);
      for(let i=0;i<4;i++) k.box(2.87,.2*(i+1)-base,.41,-1.57,.1*(i+1)+base/2,6.05-.41*i,cream);
      continue;
    }
    if (house.style==='maclean') {
      // Separate lower garage, recessed doorway and projecting grey gable.
      const grey=0x959595, oak=0x968877, dark=0x575a5a, trim=0xe8e9e8;
      wall(body,5.91,0xbbbdba);
      k.roof({a0:-8.43,a1:8.43,w:5.785,c:-.165,eave:5.91,rise:2.26,
        hip0:true,hip1:true,alongX:true,over:.31,color:dark,tex:null,fascia:trim});
      wall(wing,2.93,grey);
      k.roof({a0:-7.67,a1:.22,w:.94,c:6.29,eave:2.93,rise:.56,hip0:true,
        alongX:true,over:.26,color:dark,tex:null,fascia:trim});
      panel(-3.72,.09,7.25,6.81,2.54,trim);
      panel(-3.72,.09,7.28,6.48,2.38,0xd7d9db);
      if(!k.low)for(let i=1;i<5;i++)panel(-3.72,.08+i*.48,7.3,6.48,.025,0x9b9c9c);
      wall(porch,5.94,0x848480);
      const front=porch[3];
      k.facet([v(.27,5.94,front),v(4.37,5.94,front),v(2.32,8.36,front)],grey);
      k.roof({a0:2.7,a1:front,c:2.32,w:2.05,eave:5.94,rise:2.42,
        alongX:false,over:.22,color:dark,tex:null,fascia:trim});
      door(1.78,front,oak);
      window(2.28,3.94,front,1.32,1.35);
      window(6.28,.81,5.62,2.08,1.46);
      for(const x of [-5.81,-2.18,6.28])window(x,3.94,5.62,1.75,1.35);
      k.box(3.38,.15-base,.69,2.27,(base+.15)/2,front+.345,stoneGrey);
      k.box(3.61,.18,.89,2.34,2.58,front+.43,dark);
      for(const x of [.73,3.98])k.box(.16,2.34,.16,x,1.32,front+.61,trim);
      if(!k.low)sideWindows(8.43,[-2.31,1.03],[1.53,4.63],true);
      continue;
    }
    if (house.style==='doubleGarage') {
      wall(body,2.89,0x969591);
      k.roof({a0:-4.55,a1:4.55,w:3.91,eave:2.89,rise:1.9,hip0:true,hip1:true,
        alongX:false,over:.28,color:0x817b72,tex:null,fascia:sash});
      for(const x of [-1.8,1.8]) {
        panel(x,.03,4.59,3.29,2.52,sash);
        panel(x,.04,4.63,3.07,2.39,0xe6e8e5);
        if(!k.low)for(let i=1;i<5;i++)panel(x,.04+.48*i,4.65,3.07,.019,0x9e9f9e);
      }
      continue;
    }
    if (house.style==='tupper') {
      // Red gambrel shed just beyond the short court.
      const red=0x83392e, roof=0x4b4845;
      wall(body,3.03,red);
      for(const sign of [-1,1]) {
        const edge=3.48*sign, knee=2.27*sign, z=5.06*sign;
        k.facet([v(-3.48,3.03,z),v(3.48,3.03,z),v(2.27,4.82,z),v(-2.27,4.82,z)],red);
        k.facet([v(-2.27,4.82,z),v(2.27,4.82,z),v(0,5.78,z)],red);
        for(const [a,h,b,t] of [[edge,3.03,knee,4.82],[knee,4.82,0,5.78]]) {
          k.facet([v(a,h,-5.19),v(b,t,-5.19),v(b,t,5.19),v(a,h,5.19)],roof);
          k.facet([v(a,h,5.21),v(b,t,5.21),v(b,t-.16,5.21),v(a,h-.16,5.21)],sash);
        }
        panel(3.35*sign,.03,5.09,.19,3.01,sash);
      }
      panel(0,.05,5.1,3.94,2.63,sash);
      panel(0,.05,5.13,3.68,2.49,0x312b2a);
      window(0,3.68,5.07,.87,.89);
      continue;
    }
    if (house.style==='spruce' || house.style==='aspen' || house.style==='garden') {
      const shed=house.style==='garden', bungalow=house.style==='spruce';
      const w=body[1], d=body[3], eave=shed?2.38:bungalow?3.22:3.64;
      const peak=shed?3.55:bungalow?5.98:6.44;
      const siding=shed?0x646361:bungalow?0xa3a394:0x555a5a;
      const shingle=bungalow?0x535759:0x42474c;
      wall(body,eave,siding);
      for (const x of [-w,w]) {
        k.facet([v(x,eave,-d),v(x,eave,d),v(x,peak,0)],siding);
      }
      k.roof({a0:-w,a1:w,w:d,eave,rise:peak-eave,alongX:true,
        over:.28,color:shingle,tex:null,fascia:sash});
      if (shed) {
        panel(.2,.08,d+.04,3.42,2.12,white);
        if(!k.low)panel(.2,.08,d+.07,.07,2.12,slate);
        continue;
      }
      const gable=(x:number,z:number,half:number,y:number,rise:number)=>{
        k.facet([v(x-half,y,z),v(x+half,y,z),v(x,y+rise,z)],siding);
        k.roof({a0:1.78,a1:z,w:half,c:x,eave:y,rise,alongX:false,over:.25,
          color:shingle,tex:null,fascia:sash});
      };
      if (bungalow) {
        // Recessed entry beneath a second gable. Raised steps follow
        // the front lawn while the back foundation faces downhill.
        const z=wing[3];
        gable(0,z,3.64,3.07,2.52);
        door(.15,d,0x4b5151);
        k.box(7.32,.23-base,1.76,0,(base+.23)/2,d+.88,stoneGrey);
        for(const side of [-1,1]){
          window(5.54*side,.96,d,1.83,1.49);
          window(1.93*side,1.03,d,1.21,1.39);
          k.box(.2,2.98,.2,side*3.41,1.69,z-.13,sash);
          k.box(.17,2.98,.17,side*1.08,1.69,z-.13,sash);
          k.box(2.19,.095,.12,side*2.25,1.1,z-.11,sash);
          // Each spindle ends inside the handrail above it.
          if(!k.low)for(let j=0;j<9;j++)
            joinedBox(k,.047,.83,.057,side*(1.32+j*.228),.65,z-.11,sash,'top');
        }
        for(let j=0;j<3;j++){
          const step=.16-j*.118;
          k.box(2.56,step-base,.41,.11,(base+step)/2,z+.21+j*.4,stoneGrey);
        }
        if(!k.low)sideWindows(w,[-2.34,1.54],[1.52],true);
      } else {
        const x=(wing[0]+wing[1])/2;
        wall(wing,3.42,siding);
        gable(x,wing[3],2.705,3.42,1.92);
        panel(x,.09,wing[3]+.035,4.47,2.69,0xcfcfc9);
        for(const u of [-4.31,2.88,6.62,9.81])window(u,1.08,d,1.42,1.66);
        door(-.9,d,0x4d5150);
        gable(-.9,d+.15,3.3,3.64,2.24);
        if(!k.low)sideWindows(w,[-3.22,1.95],[1.81],true);
      }
      continue;
    }
    if (house.style === 'office') {
      // Service Canada on Sydney Road. A low stone skirt runs under
      // six tall windows and a projecting entrance with a metal hip.
      const zinc=0x4a5056, frame=0x292f32, stucco=0xbebeb6, glass=0x334044;
      wall(body,3.9,stucco);
      k.box(25.1,.86,15.4,0,.49,0,0x777878);
      k.roof({a0:-12.52,a1:12.52,w:7.67,eave:3.9,rise:2.81,over:.46,hip0:true,hip1:true,
        alongX:true,color:zinc,tex:null,fascia:frame});
      k.roof({a0:5.53,a1:9.24,w:2.4,eave:3.75,rise:1.04,over:.2,hip1:true,
        alongX:false,color:zinc,tex:null,fascia:frame});
      for (const side of [-1,1]) {
        k.box(.24,3.75-base,.24,side*2.19,(3.75+base)/2,8.97,frame);
        for (const along of [4.08,7.14,10.18]) {
          const x=side*along;
          panel(x,.98,7.72,1.84,2.05,frame);
          panel(x,1.1,7.75,1.56,1.82,glass);
          panel(x,2.37,7.78,1.58,.07,frame);
          if (!k.low) panel(x,2.47,7.79,1.53,.42,0x5e6970);
        }
        for (const z of [-4.91,-1.63,1.63,4.91]) {
          const x=side*12.57;
          k.facet([v(x,1.06,z-.75),v(x,3,z-.75),v(x,3,z+.75),v(x,1.06,z+.75)],frame);
          if (!k.low) {
            const u=x+.05*side;
            k.facet([v(u,1.18,z-.64),v(u,2.88,z-.64),v(u,2.88,z+.64),v(u,1.18,z+.64)],0x8c9599);
          }
        }
      }
      k.box(4.69,.14-base,1.46,0,(base+.14)/2,8.4,0xb6b2a8);
      panel(0,.115,7.72,3.41,2.73,frame);
      for (const x of [-1.27,-.45,.45,1.27]) panel(x,.28,7.75,.72,2.02,glass);
      panel(0,2.48,7.77,3.17,.26,0x83898a);
      continue;
    }
    if (house.style === 'flats') {
      parkApartments(k, base);
      continue;
    }
    if (house.style === 'tower') {
      // The brick fins at Pitt and Bernard are separate from the church.
      for (const side of [-1, 1]) {
        const x = side * .825;
        k.box(.97, 9.77 - base, 2.32, x, (9.77 + base) / 2, 0, 0xc1a17c);
        k.box(1.04, .12, 2.38, x, 9.83, 0, 0x5b5347);
        if (!k.low) for (const y of [1.41, 3.86, 6.31, 8.76]) k.box(.98, .048, 2.34, x, y, 0, 0xa0886a);
      }
      k.box(3.07, .4, .48, 0, 7.67, 1.2, 0x302f36);
      k.box(.29, 5.42, .36, 0, 7.35, 1.22, 0x302f36);
      continue;
    }
    if (house.style === 'birch') {
      const red = 0x87352a, rust = 0x9c4639, ink = 0x302c2a, wood = 0xad9784;
      // A narrow two-storey structure with an open corner on the upper deck.
      // The downhill face is above grade on piers. Cut the bottom boards
      // long enough for the current terrain exaggeration.
      const front = 6.1;
      k.box(6.94,2.58,8.36,0,1.42,1.92,red);
      k.box(4.68,2.58,12.2,-1.13,4.02,0,rust);
      for (const x of [-3.27,3.27]) {
        for (const z of [-1.8,5.8]) {
          k.box(.28,.23-base,.32,x,(.23+base)/2,z,stoneGrey);
        }
      }
      for (const x of [-3.22,.94]) k.box(.16,2.87-base,.2,x,(2.87+base)/2,-5.87,ink);
      panel(-1.24,.14,front+.014,4.38,2.51,0x88382b);
      for (const x of [-3.28,-2.31,-1.11,.01,1.09,2.46]) panel(x,.14,front+.046,.074,2.52,0x63291f);
      for (const x of [.1,2.57]) {
        panel(x,.91,front+.075,.65,1.04,ink);
        panel(x,1.04,front+.086,.47,.82,pane);
      }
      panel(-.17,3.69,front+.07,.77,1.13,ink);
      panel(-.17,3.82,front+.09,.59,.91,pane);
      panel(-1.12,5.25,front+.071,4.98,.17,ink);
      // Floor and the pale rails wrap around the side facing the Strait.
      k.box(2.34,.14,8.39,2.3,2.79,1.92,wood);
      const side = (x: number, y: number, z: number, w: number, h: number, tint: number) =>
        k.facet([v(x,y,z-w/2),v(x,y,z+w/2),v(x,y+h,z+w/2),v(x,y+h,z-w/2)],tint);
      side(1.249,3.44,-.24,10.73,1.29,ink);
      side(1.26,3.56,-.24,10.48,1,pane);
      side(3.51,.95,2.31,5.11,.99,ink);
      side(3.53,1.06,2.31,4.88,.73,pane);
      for (const y of [2.95,3.82]) {
        panel(2.32,y,front+.033,2.36,.1,wood);
        side(3.51,y,1.91,8.43,.1,wood);
      }
      const pickets = k.low ? 12 : 29;
      for (let i=0; i<=pickets; i++) side(3.54,2.97,-2.28+i*8.35/pickets,.063,.87,wood);
      for (let i=0;i<=8;i++) panel(1.24+i*.277,2.96,front+.06,.058,.87,wood);
      if (!k.low) {
        for(const x of [-2.82,-2.07,-1.55,-.84]) {
          panel(x,2.34,front+.07,.18,.22,cream);
          panel(x,.43,front+.07,.18,.22,cream);
        }
        for(let i=0;i<19;i++)panel(-3.27+i*.227,2.87,front+.025,.058,2.4,red);
      }
      continue;
    }
    if (house.style === 'pier' || house.style === 'utility') {
      const pier = house.style === 'pier', front = body[3], half = body[1], y = pier ? 2.47 : 2.87;
      wall(body, y, pier ? 0xaeb4b2 : 0xe1dfdf);
      if (pier) {
        k.box(half*2+.38,.15,front*2+.41,0,y+.07,0,0x4a877c,{rx:.046});
        panel(-.62,.12,front+.061,1.16,2.11,0x87bbbd);
        // Freestanding board above the shallow green roof.
        k.box(4.34,1.17,.13,0,y+.74,front-.12,sash);
        for (const z of [front-.047,front-.196]) {
          panel(-1.53,y+.46,z,.76,.52,0x35485c);
          panel(.43,y+.71,z,2.44,.16,0x253b51);
          panel(-.34,y+.44,z,.85,.13,0x253b51);
        }
      } else {
        const width = half + .19, back = -front - .25, face = front + .25;
        for (const side of [-1,1]) {
          const x = width*side;
          k.facet([v(0,y+.79,back),v(0,y+.79,face),v(x,y,face),v(x,y,back)],slate);
          const z = side*front;
          k.facet([v(-half,y,z),v(half,y,z),v(0,y+.79,z)],white);
          panel(side*.66,.12,front+.049,1.28,2.28,0xbec5cd);
        }
        panel(0,2.32,front+.074,3,.14,white);
      }
      continue;
    }
    if (house.style === 'store' || house.style === 'hill') {
      const shop = house.style === 'store', height = shop ? 3.92 : 5.65;
      const w = body[1], front = body[3], line = wing[3], reach = w+.29;
      const colour = shop ? 0x46517a : 0xc6c3b6;
      wall(body,height,colour);
      const a=v(-reach,height,body[2]-.27), b=v(reach,height,body[2]-.27);
      const c=v(reach,height,front+.28), d=v(-reach,height,front+.28);
      if (shop) {
        const peak = 9.22, e=v(0,peak,body[2]-.27), f=v(0,peak,front+.28);
        for(const z of [body[2],front]) {
          k.facet([v(-w,height,z),v(w,height,z),v(0,peak,z)],colour);
          k.facet([v(-3.57,5.52,z+.04),v(3.57,5.52,z+.04),v(0,peak,z+.04)],0xa2a2a0);
        }
        k.facet([a,e,f,d],slate);k.facet([b,c,f,e],slate);
        for (const sign of [-1,1])
          k.box(7.86,.22,.16,sign*reach*.5,6.55,front+.31,white,{rz:-sign*.775});
        for (const x of [-.45,.45])window(x,3.98,front+.044,.73,1.32);
        panel(0,3.12,front+.17,2.45,.62,0x5e3d32);
        door(0,front,white);
        for(const x of [-2.1,2.1])window(x,.89,front,.9,1.19);
      } else {
        const tip = v(0,7.73,-.72);
        k.facet([a,tip,b],slate);k.facet([b,tip,c],slate);
        k.facet([c,tip,d],slate);k.facet([d,tip,a],slate);
        k.box(.54,1.46,.51,.19,7.5,-1,0x76514b);
        for(const sign of [-1,1])window(sign*1.75,3.52,front,.94,1.55);
        for(const x of [.76,2.12])window(x,.77,front,1.08,1.53);
        door(-2.05,front,white);
      }
      const rail = shop ? 0x9b8063 : 0x56614b;
      k.box(2*w+.56,.21,2.14,0,2.91,line-.61,slate,{rx:.16});
      k.box(2*w+.6,.18,.14,0,2.76,line+.46,white);
      k.box(w*2,.2-base,line-front,0,(.2+base)/2,(line+front)*.5,0x81796e);
      const posts = shop ? [-4.9,-1.29,1.29,4.9] : [-3.91,-.73,3.91];
      for(const x of posts)k.box(.126,2.68,.126,x,1.49,line-.08,shop?0xae956b:white);
      for (const [left,right] of shop ? [[-4.9,-1.29],[1.29,4.9]] : [[-3.91,3.91]]) {
        panel((left+right)/2,1.12,line+.032,right-left,.102,rail);
        panel((left+right)/2,.28,line+.032,right-left,.074,rail);
        const count = Math.max(3,Math.round((right-left)/(k.low ? .47 : .24)));
        for(let i=1;i<count;i++)panel(left+i*(right-left)/count,.35,line+.04,.068,.77,rail);
      }
      for(const sign of [-1,1])for(const z of [-3,.89])for(const y of shop?[1]:[1,3.63]){
        const p=sign*w;
        k.facet([v(p+sign*.056,y,z-.49),v(p+sign*.056,y,z+.49),
          v(p+sign*.056,y+1.18,z+.49),v(p+sign*.056,y+1.18,z-.49)],pane);
      }
      continue;
    }
    if (hip) {
      wall(body,5.62,cream); wall(wing,2.47,white);
      const a=v(-4.55,5.66,-5.1),b=v(4.55,5.66,-5.1),c=v(4.55,5.66,5.1),d=v(-4.55,5.66,5.1);
      const e=v(0,7.21,-.62),f=v(0,7.21,.62);
      k.facet([a,e,b],slate);k.facet([b,e,f,c],slate);
      k.facet([c,f,d],slate);k.facet([d,f,e,a],slate);
      k.box(9.1,.17,10.2,0,5.58,0,white);
      k.box(8.6,.14,2.47,0,2.67,5.65,0x656760,{rx:.23});
      for(const x of [-2.36,2.36])window(x,3.34,4.75,1.06,1.74);
      for(const x of [-2.97,-1.65,1.65,2.97])window(x,.82,6.55,1.03,1.28);
      door(.06,6.55,0x736b58);
      sideWindows(4.2,[-2.22,2.36],[1.58,4.17],true);
      for(const x of [-4.16,4.16])k.box(.15,5.49,.17,x,2.87,4.76,white);
    } else {
      wall(body,4.82,blue);wall(wing,3.38,blue);
      for(const z of [-5.45,5.45])k.facet([v(-4.5,4.82,z),v(4.5,4.82,z),v(0,8.23,z)],blue);
      const roof = (x: number, y: number, z: number, half: number, height: number, depth: number) => {
        const angle = Math.atan2(height, half), length = Math.hypot(half,height)+.38;
        for (const side of [-1,1]) {
          const u=x+side*(half/2+.09), rot=-side*angle;
          k.box(length,.17,depth,u,y+height/2-.09,z,slate,{rz:rot});
          k.box(length,.2,.14,u,y+height/2-.09,z+depth/2,white,{rz:rot});
        }
      };
      roof(0,4.82,0,4.5,3.41,11.53);
      for(const z of [-3.15,4.7])k.facet([v(-10.3,3.38,z),v(-4.5,3.38,z),v(-7.4,4.85,z)],blue);
      roof(-7.4,3.38,.77,2.9,1.47,8.48);
      for(const x of [-1.12,1.12]){
        window(x,4.42,5.45,1.16,1.83);
        k.box(1.62,.1,.63,x,6.57,5.66,slate,{rx:.31});
      }
      for(const x of [-8.71,-6.47])window(x,.77,4.7,1.12,1.73);
      sideWindows(4.5,[-3.72,.69],[1.69],false);
      // The inset entry is under the porch. The street window is boarded.
      wall([.1,porch[1],porch[2],porch[3]],2.87,blue);
      k.box(9.62,.18,2.31,0,3.21,6.36,slate,{rx:.27});
      k.box(9.62,.23,.15,0,2.88,7.47,white);
      k.box(4.62,.2-base,1.82,-2.18,(base+.2)/2,6.36,0xaca190);
      for(const x of [-4.42,-.03])k.box(.16,2.78,.16,x,1.49,7.02,0xbb976e);
      door(-2.28,5.45,cream);
      panel(2.22,.78,7.19,3.3,1.77,white);
      for(let j=0;j<9;j++)panel(2.22,.866+.18*j,7.24,3.13,.174,j%3?0xb99771:0xc2a785);
      if(!k.low)for(const x of [-4.42,4.42])k.box(.18,4.79,.14,x,2.49,5.47,white);
    }
  }
}
