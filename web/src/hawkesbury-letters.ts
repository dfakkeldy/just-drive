import type { Point } from './hawkesbury-survey';

// Straight strokes in an eight by six grid. Widths are in the local wall
// frame. From the back of a roadside board the baseline runs the other way.
const strokes: Record<string,string> = {
  G:'8606 0600 0080 8083 8343', '&':'8024 2425 2536 3656 5665 6564 6402 0201 0110 1040 4083',
  Z:'0686 8600 0080', Q:'0006 0686 8680 8000 4280',
  B:'0006 0666 6685 8584 8463 6303 6382 8281 8160 6000',
  K:'0006 0386 0380', P:'0006 0686 8683 8303',
  A:'0046 4680 2363', C:'8606 0600 0080', D:'0006 0666 6684 8482 8260 6000',
  E:'8606 0600 0080 0363', F:'8606 0600 0363', H:'0006 8086 0383', I:'4640',
  L:'0600 0080', M:'0006 0643 4386 8680', N:'0006 0680 8086', O:'0006 0686 8680 8000',
  R:'0006 0686 8683 8303 4380', S:'8606 0603 0383 8380 8000', T:'0686 4640',
  U:'0600 0080 8086', V:'0640 4086', W:'0620 2044 4460 6086', X:'0680 0086', Y:'0643 8643 4340',
};

export function lettering(word:string, width:number, height:number, weight:number, draw:(points:Point[])=>void) {
  const unit = width / (word.length * 11 - 3);
  for (let k=0;k<word.length;k++) {
    const ch=word[k];
    if (ch===' ') continue;
    const left=k*11*unit-width/2;
    for (const stroke of strokes[ch].split(' ')) {
      const [a,b,c,d]=stroke.split('').map(Number);
      const x=left+a*unit, y=b*height/6, u=left+c*unit, t=d*height/6;
      const scale=weight/(2*Math.hypot(u-x,t-y)), i=(t-y)*scale, j=(x-u)*scale;
      draw([[x+i,y+j],[u+i,t+j],[u-i,t-j],[x-i,y-j]]);
    }
  }
}
