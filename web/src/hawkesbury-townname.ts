import type { Kit } from './port-hawkesbury';
import { v } from './site-kit';

// Blue capitals on the end facing Sydney Road. Each piece meets the
// next at a shared edge so the shallow returns do not flicker from Reeves.
export function townName(k:Kit) {
  const blue=0x1b3672;
  function panel(a:number,b:number,y:number,h:number,depth:number,colour:number) {
    k.facet([v(a,y,depth),v(b,y,depth),v(b,y+h,depth),v(a,y+h,depth)],colour);
  }
  function row(text:string,span:number,base:number,height:number) {
    const unit=span/(text.length*13-3);
    for(const [i,char] of Array.from(text).entries()){
      const left=i*13*unit-span/2;
      const p=(x:number,y:number)=>v(left+x*unit,base+height*y/12,.476);
      function bar(x:number,w:number,y:number,h:number,shift=0) {
        k.facet([p(x,y),p(x+w,y),p(x+w+shift,y+h),p(x+shift,y+h)],blue);
      }
      switch(char){
        case 'T': bar(0,10,9,3); bar(3.5,3,0,9); break;
        case 'O': case 'C': case 'E':
          bar(0,10,9,3); bar(0,10,0,3); bar(0,2.9,3,6);
          if(char==='O')bar(7.1,2.9,3,6);
          if(char==='E')bar(2.9,6.1,4.86,2.28);
          break;
        case 'W':
          bar(1.37,2.22,0,12,-1.37); bar(6.41,2.22,0,12,1.37);
          bar(3.59,1.18,0,8.66,.23); bar(5.23,1.18,0,8.66,-.23);
          break;
        case 'N':
          bar(0,2.65,0,12); bar(7.35,2.65,0,12);
          k.facet([p(7.35,0),p(7.35,5.32),p(2.65,12),p(2.65,6.68)],blue);
          break;
        case 'R':
          bar(0,2.75,0,12); bar(2.75,7.25,9.45,2.55); bar(2.75,7.25,4.6,2.46);
          bar(7.25,2.75,7.06,2.39); bar(7.05,2.95,0,4.6,-3.37);
          break;
        case 'V':
          bar(3.1,1.9,0,12,-3.1); bar(5,1.9,0,12,3.1); break;
        case 'S':
          bar(0,10,9.5,2.5); bar(0,2.76,7.21,2.29); bar(0,10,4.79,2.42);
          bar(7.24,2.76,2.5,2.29); bar(0,10,0,2.5); break;
      }
    }
  }
  k.withSnow('none',()=>{
    panel(-13.85,13.85,4.55,2.86,.37,0x838995);
    panel(-13.77,13.77,4.63,2.7,.42,0xe0dfd7);
    panel(-12.48,-5.32,5.96,.218,.476,blue);
    panel(5.32,12.48,5.96,.218,.476,blue);
    row('TOWN CENTRE',9.35,6.045,1.029);
    row('REEVES STREET',6.31,5.19,.55);
  });
}


// White letters between the two service windows. Cut each join flush
// so the shading of one stroke cannot flicker over the next.
export function restaurantName(k: Kit) {
  const ink = 0xfffdf4;
  k.withSnow('none', () => {
    for (const [i, letter] of Array.from("MCDONALD'S").entries()) {
      const x = -5.39 + i * .57;
      const pt = (u: number, h: number) => v(x + u * .055, 4.11 + h * .059, .51);
      function bar(a: number, b: number, c: number, d: number) {
        k.facet([pt(a,c), pt(b,c), pt(b,d), pt(a,d)], ink);
      }
      if (letter === "'") { bar(1, 3, 7.5, 11); continue; }
      if (letter === 'M' || letter === 'N') {
        bar(0, 1.75, 0, 11); bar(6.25, 8, 0, 11);
        if (letter === 'M') {
          k.facet([pt(1.75,7.6), pt(4,3), pt(4,6.4), pt(1.75,11)], ink);
          k.facet([pt(4,3), pt(6.25,7.6), pt(6.25,11), pt(4,6.4)], ink);
        } else k.facet([pt(1.75,7), pt(6.25,0), pt(6.25,4), pt(1.75,11)], ink);
      } else if (letter === 'A') {
        bar(0, 1.75, 0, 9); bar(6.25, 8, 0, 9);
        bar(.65, 7.35, 9, 11); bar(1.75, 6.25, 4, 6);
      } else {
        const end = letter === 'D' ? 6.8 : 8;
        bar(0, end, 0, 2);
        if (letter !== 'L') bar(0, end, 9, 11);
        if (letter === 'S') {
          bar(0, 1.75, 6.5, 9); bar(0, 8, 4.5, 6.5); bar(6.25, 8, 2, 4.5);
        } else {
          bar(0, 1.75, 2, letter === 'L' ? 11 : 9);
          if (letter === 'D' || letter === 'O') bar(6.25, 8, 2, 9);
        }
      }
    }
  });
}
