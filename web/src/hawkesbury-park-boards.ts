// Both roadside boards use the existing sign atlas. The field panel
// faces both ends of Pine Ridge, the trail directory faces its approach.
export type ParkBoard='baseball'|'trail';

export function timberFrame(board:ParkBoard,width:number,bottom:number,height:number) {
  const trail=board==='trail',top=bottom+height;
  const post=width*.5+.062;
  const head=top+(trail ? .24 : .226);
  const beam=trail ? post+.36 : width/2;
  const foot=trail ? .46 : .075;
  return {post,head,beam,foot,half:trail ? .25 : .075,halfWidth:post+foot};
}

export function paintParkBoard(c:CanvasRenderingContext2D,board:ParkBoard,title:string,span:number) {
  c.save();
  c.scale(span/160,span/160);
  const fill=(ink:string,x:number,y:number,w:number,h:number)=>{
    c.fillStyle=ink;
    c.fillRect(x,y,w,h);
  };
  const stroke=(ink:string,width:number,...points:[number,number][])=>{
    c.lineWidth=width;
    c.strokeStyle=ink;
    c.beginPath();
    c.moveTo(...points[0]);
    for(const p of points.slice(1))c.lineTo(...p);
    c.stroke();
  };
  c.lineJoin='round';
  c.lineCap='round';
  if(board==='baseball'){
    fill('#202632',3,3,154,154);
    for(let i=0;i<8;i++)fill(['#303b3b','#354b40','#486046','#4e6946','#556d42','#62804e','#739155','#7b9959'][i],
      3,44+14*i,154,15);
    c.textAlign='center';
    c.textBaseline='middle';
    c.font='italic bold 21px Georgia, serif';
    c.fillStyle='#fbf8e9';
    c.fillText(title,80,26,143);

    const ellipse=(ink:string,x:number,y:number,w:number,h:number,angle=0)=>{
      c.fillStyle=ink;
      c.beginPath();
      c.ellipse(x,y,w,h,angle,0,Math.PI*2);
      c.fill();
    };
    // Bat, webbing and the light ball in the pocket of the mitt.
    ellipse('#425836',83,137,57,8);
    stroke('#6d462e',11,[23,129],[140,89]);
    stroke('#c59863',7,[23,127],[140,87]);
    stroke('#e3bd88',12,[110,97],[139,86]);
    ellipse('#33281f',81,106,44,34,.18);
    for(const [x,y,h,a]of [[56,89,31,.31],[69,79,32,.12],[83,79,30,-.17],[96,84,28,-.42],[111,104,28,.36]]){
      ellipse('#392920',x,y,12,h+3,a);
      ellipse('#966139',x,y,9,h,a);
      ellipse('#ce9657',x-1,y-5,5,h-7,a);
    }
    ellipse('#58331d',79,99,28,30);
    ellipse('#eee5cf',77,99,16.3,25.8);
    ellipse('#fffbee',75,95,13.3,20.5);
    stroke('#b3302b',1.6,[74,75],[69,83],[69,94],[72,105],[76,114],[77,123]);
    stroke('#b3302b',1.6,[90,85],[83,94],[82,103],[87,117]);
    stroke('#cb9150',8,[47,119],[64,130],[91,133],[107,127]);
    for(let i=0;i<7;i++)stroke('#44312a',2,[59+i*6,127+i],[60+i*6,134+i]);
  }else{
    // A simplified trail diagram. Keep the small inset and blue legend
    // distinct even at the far end of the crossing.
    fill('#ecede6',3,3,154,154);
    fill('#233f78',4,5,70,121);
    fill('#244737',3,126,154,31);
    fill('#f1efdf',24,49,44,72);
    c.font='bold 12px Arial, sans-serif';
    c.textBaseline='middle';
    c.textAlign='left';
    c.fillStyle='#fffce8';
    c.fillText(title,9,32,61);
    for(const y of [12,17,41])fill('#a6c1d1',9,y,y===17?41:25,2);
    for(let i=0;i<8;i++)fill('#9dacae',80,11+i*5,21-i%3*2,1.7);
    stroke('#9cac76',3,[29,98],[38,83],[51,93],[63,72]);
    stroke('#92adbc',3,[82,113],[96,105],[118,113],[142,90],[153,94]);
    stroke('#a4a387',2,[119,8],[129,31],[111,58],[125,93],[136,114]);
    stroke('#b96c44',2.5,[83,79],[103,75],[111,58],[122,51],[134,65],[147,62]);
    fill('#26486a',68,128,24,27);
    for(let i=0;i<3;i++)stroke('#e7eac3',2,[75-i,138+i*4],[80,133+i*4],[85+i,138+i*4]);
  }
  c.restore();
}
