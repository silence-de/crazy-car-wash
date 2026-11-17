import {avatarURL} from './avatar.js';
import {CREW} from './staff-rogue.js';
import {SPECIAL_TARGET_RADIUS} from './run-rules.js';
import materialsUrl from './art/garage-materials.jpg?inline';

const materials = new Image();
materials.src = materialsUrl;

function material(ctx,index,x,y,width,height,opacity=1){
  if(!materials.naturalWidth||width<=0||height<=0)return false;
  const side=materials.naturalWidth/2;
  ctx.save();ctx.globalAlpha=opacity;
  ctx.drawImage(materials,(index%2)*side+1,Math.floor(index/2)*side+1,side-2,side-2,x,y,width,height);
  ctx.restore();
  return true;
}

const portraits=new Map();
const PALETTES=[
  {wall:'#82523d',cap:'#d19b6a',floor:'#c38b58',tile:'#92765d',light:'#ffd58a',rail:'#ffe1a5',steel:'#517c84'},
  {wall:'#3a6667',cap:'#7ab7ab',floor:'#b19874',tile:'#708b87',light:'#9ef4e0',rail:'#c9ebd6',steel:'#4b8f96'},
  {wall:'#394764',cap:'#829aba',floor:'#b1a18c',tile:'#697d89',light:'#c6f88a',rail:'#d4edb6',steel:'#6a94ae'},
];
const APRONS={
  duck:['#53bdab','#226875'],
  rabbit:['#b99ade','#694e93'],
  dog:['#e6a759','#8b552f'],
};
const COLORS=['#f99172','#67c9ee','#f4ca63','#ab9bee','#70d4a7','#f3ede0'];

export function garageGeometry({W,H},bays,page){
  const rows=bays.length-page*4>2?2:1;
  const road=H-278;
  const height=(road-162)/rows,width=(W-36)/2;
  const rects=bays.map((b,i)=>{
    const left=Math.floor(i/4)===page?14+(i%2)*(width+8):-10000;
    const top=159+Math.floor(i%4/2)*height+49;
    const bottom=159+(Math.floor(i%4/2)+1)*height-3;
    const scale=Math.min((width-39)/(b.model?.cw||270),(bottom-top-8)/(b.model?.ch||510));
    return {left,right:left+width,top,bottom,cx:left+width/2,cy:(top+bottom)/2,scale};
  });
  return {rects,road};
}

function box(ctx,x,y,w,h,color,r=0){
  if(w<=0||h<=0)return;
  ctx.fillStyle=color;
  if(!r){ctx.fillRect(x,y,w,h);return;}
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
}
function label(ctx,text,x,y,size,color='#eff9fa'){
  ctx.font=`bold ${size}px system-ui,sans-serif`;
  ctx.fillStyle=color;ctx.fillText(text,x,y);
}
function stripes(ctx,x,y,w,h,accent){
  box(ctx,x,y,w,h,'#27333e');
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.fillStyle=accent;
  for(let i=-h;i<w;i+=12){
    ctx.beginPath();ctx.moveTo(x+i,y+h);ctx.lineTo(x+i+h,y);
    ctx.lineTo(x+i+h+5,y);ctx.lineTo(x+i+5,y+h);ctx.fill();
  }
  ctx.restore();
}

function polygon(ctx,points,color){
  ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(...points[0]);
  for(const point of points.slice(1))ctx.lineTo(...point);
  ctx.closePath();ctx.fill();
}

function prop(ctx,x,y,w,h,top,front,depth=5){
  box(ctx,x+2,y+3,w+3,h+depth,'#2a1b1855',3);
  box(ctx,x,y+depth,w,h,front,2);
  box(ctx,x,y,w,h,top,2);
  box(ctx,x+2,y+1,w-4,2,'#ffffff45',1);
}

function garageShell(ctx,W,road,p){
  const wallY=126, floorY=160, wallH=road-wallY;
  box(ctx,3,wallY+8,W-6,wallH,'#1e2429',6);
  box(ctx,12,wallY,W-24,wallH,p.floor);
  // Broad light pools and offset joints keep this floor continuous between bays.
  const warmth=ctx.createLinearGradient(0,wallY,0,road);
  warmth.addColorStop(0,'#52352645');warmth.addColorStop(.34,'#ffd99542');
  warmth.addColorStop(.72,'#ffe4aa20');warmth.addColorStop(1,'#4b372c55');
  ctx.save();
  ctx.beginPath();ctx.rect(12,floorY,W-24,road-floorY);ctx.clip();
  for(let y=floorY;y<road;y+=96)material(ctx,2,12,y,W-24,96,.68);
  ctx.restore();
  box(ctx,12,floorY,W-24,road-floorY,warmth);
  for(let y=floorY;y<road;y+=25){
    box(ctx,12,y,W-24,1,'#573f372b');
    for(let x=12+((y-floorY)%50===0?10:0);x<W-16;x+=26){
      box(ctx,x,y,1,Math.min(25,road-y),'#573f3726');
    }
  }
  ctx.save();
  const wall=[[8,wallY],[W-8,wallY],[W-17,floorY],[17,floorY]];
  polygon(ctx,wall,p.wall);
  ctx.clip();
  const wallShade=ctx.createLinearGradient(0,wallY,0,floorY);
  wallShade.addColorStop(0,'#ffcf9b2b');wallShade.addColorStop(1,'#301d1a73');
  const hasBricks=material(ctx,0,8,wallY,W-16,(floorY-wallY)*2,.86);
  for(let row=0;!hasBricks&&row<5;row++){
    for(let x=8-13*(row%2);x<W;x+=26){
      const y=wallY+row*9;
      box(ctx,x+1,y+1,25,8,(row+x)%3===0?'#f0a37c62':'#bd785568',1);
      box(ctx,x+3,y+1,21,1,'#ffd0a643');
    }
  }
  box(ctx,8,wallY,W-16,floorY-wallY,wallShade);
  ctx.restore();
  polygon(ctx,[[8,wallY],[W-8,wallY],[W-12,wallY+7],[12,wallY+7]],p.cap);
  polygon(ctx,[[8,wallY],[17,floorY],[17,road],[7,road+6]],p.wall);
  polygon(ctx,[[W-8,wallY],[W-17,floorY],[W-17,road],[W-7,road+6]],p.wall);
  box(ctx,7,floorY,4,road-floorY,p.cap);
  box(ctx,W-11,floorY,4,road-floorY,p.cap);

  // Garage door, wall lights and shelving read as room furniture at phone size.
  const door=W*.27;
  prop(ctx,(W-door)/2,wallY+6,door,23,'#33424a','#272b2e',4);
  for(let y=wallY+9;y<wallY+27;y+=4)box(ctx,(W-door)/2+3,y,door-6,1,'#617276');
  for(const x of [W*.14,W*.78]){
    const glow=ctx.createRadialGradient(x+12,wallY+21,2,x+12,wallY+21,66);
    glow.addColorStop(0,'#ffe29a99');glow.addColorStop(1,'#ffe29a00');
    box(ctx,x-54,wallY+12,132,80,glow);
    prop(ctx,x,wallY+12,24,7,p.light,'#67412d',3);
  }
}

function bay(ctx,r,b,p,time){
  const {left:x,right,top:y,bottom}=r,w=right-x,h=bottom-y;
  const left=x+19, matW=w-38;
  box(ctx,left+4,y+5,matW,h-6,'#47362970',5);
  const wet=ctx.createLinearGradient(left,y,right,bottom);
  wet.addColorStop(0,'#70858a');wet.addColorStop(.33,'#53646d');
  wet.addColorStop(.48,'#657b82');wet.addColorStop(.55,'#425962');wet.addColorStop(1,'#3a4852');
  box(ctx,left,y,matW,h-8,wet,4);
  material(ctx,1,left+2,y+2,matW-4,h-12,.62);
  for(const [px,py,w,h] of [[.24,.30,23,7],[.75,.54,19,10],[.40,.81,24,8]]){
    const cx=left+matW*px,cy=y+(bottom-y-12)*py;
    ctx.beginPath();ctx.ellipse(cx,cy,w/2,h/2,-.25,0,Math.PI*2);
    ctx.fillStyle='#adcbd148';ctx.fill();
    box(ctx,cx-w/4,cy,w/2,1,'#e5f3f849',1);
  }
  for(let ty=y+4;ty<bottom-9;ty+=13){
    box(ctx,left+2,ty,matW-4,1,'#243f4540');
    box(ctx,left+2,ty+1,matW-4,1,'#ffffff13');
  }
  box(ctx,r.cx-3,y+3,6,h-17,'#3f4548',2);
  for(let dy=y+7;dy<bottom-13;dy+=6)box(ctx,r.cx-2,dy,4,2,'#a1a29a');
  for(const rail of [left+3,right-22]){
    box(ctx,rail,y+4,2,h-17,p.rail);
  }
  stripes(ctx,left+3,bottom-11,matW-6,5,p.light);

  const machine=b.level>=2?'#52c7cd':'#e8a553';
  prop(ctx,x+6,y+9,16,25,'#847b70','#473b37');
  box(ctx,x+7,y+10,14,14,'#332e32',7);
  ctx.strokeStyle='#f2c77d';ctx.lineWidth=2;
  for(const radius of [5,3]){ctx.beginPath();ctx.arc(x+14,y+17,radius,0,Math.PI*2);ctx.stroke();}
  box(ctx,x+13,y+16,2,2,'#fef3bc',1);
  ctx.beginPath();ctx.moveTo(x+14,y+22);ctx.quadraticCurveTo(x+5,y+28,x+17,y+33);ctx.stroke();
  prop(ctx,right-25,y+8,18,27,machine,'#3f4b52');
  box(ctx,right-22,y+13,12,8,'#2e4448',2);
  box(ctx,right-21,y+14,3,2,'#b2faad',1);
  for(let i=0;i<3;i++)box(ctx,right-22,y+23+i*3,11,1,'#624f42',1);
  box(ctx,right-27,y+29,4,7,'#27363c',2);
  box(ctx,right-9,y+29,4,7,'#27363c',2);
  if(h>64){
    prop(ctx,x+4,bottom-43,19,29,'#97634d','#604138');
    for(let i=0;i<3;i++){
      const bottle=x+6+i*5;
      prop(ctx,bottle,bottom-38,4,10,COLORS[i],'#564848',2);
      box(ctx,bottle+1,bottom-40,2,3,'#e7efdd',1);
    }
    box(ctx,x+6,bottom-25,14,5,'#a3d5c5',1);
  }
  if(b.level>=2){
    prop(ctx,left+6,y+4,matW-12,5,p.light,p.steel,3);
    box(ctx,right-19,y+45,3,Math.max(5,h-64),p.light,2);
  }
  if(b.level===3)prop(ctx,x+5,y+48,16,12,'#a7dd9d',p.steel,4);
  if(b.serviceLeft){
    box(ctx,left,y,matW,h-8,'#173741b8',4);
    stripes(ctx,left+3,y+3,matW-6,5,'#7fd7d7');
    label(ctx,'设备保养中',r.cx-30,r.cy,12,'#baf7ef');
  }
  if(b.build){
    box(ctx,x+3,y,w-6,h,'#17232ddb',3);
    stripes(ctx,x+5,y+5,w-10,7,'#fbb849');
    stripes(ctx,x+5,bottom-11,w-10,7,'#fbb849');
    label(ctx,'工位装修中',r.cx-30,r.cy,12,'#ffd27a');
    box(ctx,r.cx-28,r.cy+8,56,4,'#354957',2);
    box(ctx,r.cx-28,r.cy+8,56*(1-b.build/5),4,'#ffd27a',2);
  }
  if(b.completedAt!=null&&time-b.completedAt<1.2){
    ctx.globalAlpha=1-(time-b.completedAt)/1.2;
    box(ctx,x,y,w,h,'#bcf7b15c',5);
    label(ctx,'竣工！',r.cx-18,r.cy,15,'#e0ffa4');
    ctx.globalAlpha=1;
  }
}

function carIcon(ctx,x,y,color){
  box(ctx,x-11,y-15,23,32,'#111b26',6);
  box(ctx,x-9,y-16,18,30,color,6);
  box(ctx,x-6,y-9,12,6,'#233d54',2);
  box(ctx,x-6,y+5,12,4,'#395369',2);
  for(const dx of [-7,4]){
    box(ctx,x+dx,y-14,3,2,'#fff6bd',1);
    box(ctx,x+dx,y+11,3,2,'#a23744',1);
  }
}

export function customerPaint(customer){
  return COLORS[customer.id%COLORS.length];
}

function drawBayCar(ctx,r,b,time,run){
  const sincePaid=time-(b.paidAt??-Infinity);
  const outgoing=!b.car&&sincePaid<.42;
  if(!b.car&&!outgoing)return;
  const slide=b.car?Math.max(0,1-b.age/.32)**2:Math.min(1,sincePaid/.42)**2;
  ctx.save();
  ctx.beginPath();ctx.rect(r.left,r.top,r.right-r.left,r.bottom-r.top);ctx.clip();
  ctx.translate(r.cx,r.cy+slide*(r.bottom-r.top)*.65);
  ctx.beginPath();
  ctx.ellipse(2,4,b.model.cw*r.scale*.36,b.model.ch*r.scale*.43,0,0,Math.PI*2);
  ctx.fillStyle='#14242a77';ctx.fill();
  ctx.scale(r.scale,r.scale);
  if(b.car)b.car.render(ctx,time,'idle');
  else {
    b.model.drawBase(ctx);
    b.model.drawOverlay?.(ctx,time,'happy');
  }
  ctx.restore();
  const task=b.precision;
  if(b.car&&task&&b.age>=.32&&!run.precisionComplete(b)&&time<=task.until){
    const target=task.targets[task.next];
    if(target){
      const x=r.cx+target.x*r.scale,y=r.cy+target.y*r.scale;
      const radius=Math.max(8,SPECIAL_TARGET_RADIUS*r.scale);
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
      ctx.fillStyle='#ffd67430';ctx.fill();ctx.strokeStyle='#ffe789';ctx.lineWidth=1.8;ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,radius,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,target.removed/target.goal));
      ctx.strokeStyle='#89ffd1';ctx.lineWidth=2.8;ctx.stroke();
      label(ctx,String(task.next+1),x-3,y+3,9,'#fef5d5');
      if(Number.isFinite(task.until))label(ctx,`${Math.max(1,Math.ceil(task.until-time))}s`,r.left+7,r.top+16,10,'#ffe08a');
    }
  }
}

function portrait(def){
  if(!portraits.has(def.id)){
    const image=new Image();
    image.src=avatarURL(def.species,def.color,'happy',48);
    portraits.set(def.id,image);
  }
  return portraits.get(def.id);
}

function drawMarketer(ctx,run,road,width){
  const marketer=run.marketer;
  if(!marketer)return;
  const def=CREW.find(c=>c.id===marketer.id), image=portrait(def);
  const x=width/2-47,y=road-28;
  prop(ctx,x,y,94,23,'#264a46','#153033',3);
  if(image.complete&&image.naturalWidth)ctx.drawImage(image,x+3,y+1,20,20);
  label(ctx,`${def.name} 揽客 +${Math.round(run.marketingRate*100)}%`,x+23,y+15,9,'#c2f5d2');
}
function spray(ctx,x,y,fromX,fromY,time,tool){
  const foam=tool==='foam';
  const color=foam?'#fff5e8':tool==='scraper'?'#ffd28b':'#a2ebff';
  const dx=x-fromX,dy=y-fromY,length=Math.hypot(dx,dy)||1;
  const spread=foam?5:4;
  if(tool!=='scraper')polygon(ctx,[[fromX,fromY],[x-dy*spread/length,y+dx*spread/length],[x+dy*spread/length,y-dx*spread/length]],foam?'#fff3dfb0':'#68d9ff8a');
  ctx.strokeStyle=color;ctx.lineWidth=1.2;
  if(tool!=='scraper'){ctx.beginPath();ctx.moveTo(fromX,fromY);ctx.lineTo(x,y);ctx.stroke();}
  for(let j=0;j<7;j++){
    const age=(time*3+j/7)%1,angle=j*2.4;
    const dx=Math.cos(angle)*age*17,dy=Math.sin(angle)*age*12;
    ctx.globalAlpha=(1-age)*.9;
    ctx.beginPath();ctx.arc(x+dx,y+dy,foam?3.6-age:1.7-age*.6,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  ctx.globalAlpha=1;
}

export function drawGarage(ctx,run){
  const {W,H}=run.game;
  const active=run.running||run.mode==='result';
  const p=PALETTES[run.save.shopTier||0];
  box(ctx,0,0,W,H,'#182936');
  if(!active)return;
  const {rects,road}=garageGeometry(run.game,run.bays,run.page);
  garageShell(ctx,W,road,p);
  for(const [i,r] of rects.entries()){
    if(r.right>0)bay(ctx,r,run.bays[i],p,run.time);
  }
  for(const [i,r] of rects.entries())if(r.right>0)drawBayCar(ctx,r,run.bays[i],run.time,run);
  for(const [i,r] of rects.entries()){
    if(r.right<0)continue;
    const b=run.bays[i];
    if(b.worker&&!b.build){
      const def=b.worker.def;
      const image=portrait(def);
      const nozzleX=r.cx+b.worker.x*r.scale,nozzleY=r.cy+b.worker.y*r.scale;
      const x=b.car?Math.max(r.left+8,Math.min(r.right-30,nozzleX+(nozzleX>r.cx?12:-32))):r.right-31;
      const y=b.car?Math.max(r.top+5,Math.min(r.bottom-29,nozzleY+13)):r.bottom-36;
      const wash=b.car&&b.age>=.32&&b.change<=0;
      const bob=wash?Math.sin(run.time*15)*.7:0;
      box(ctx,x-3,y+20,31,10,'#15232972',7);
      box(ctx,x+5,y+20+bob,6,8,def.color,3);
      box(ctx,x+16,y+20-bob,6,8,def.color,3);
      const [apron,shade]=APRONS[def.id]||APRONS.duck;
      prop(ctx,x+4,y+13,19,10,apron,shade,3);
      box(ctx,x+10,y+19,7,4,shade,2);
      box(ctx,x+8,y+13,2,5,'#edf0b9',1);
      box(ctx,x+18,y+13,2,5,'#edf0b9',1);
      if(b.worker.stars>1){
        for(let i=0;i<b.worker.stars-1;i++)box(ctx,x+12+i*4,y+19,3,2,'#ffda70',1);
      }
      if(image.complete&&image.naturalWidth)ctx.drawImage(image,x+1,y-5+bob,25,25);
      if(wash){
        const side=nozzleX>x+13?1:-1;
        const handleX=x+13+side*9,handleY=y+16;
        box(ctx,handleX-4,handleY-2,9,6,b.worker.tool==='foam'?'#c6a5d8':'#233940',2);
        if(b.worker.tool==='scraper')box(ctx,nozzleX-3,nozzleY-1,6,3,'#e8bb76',1);
        spray(ctx,nozzleX,nozzleY,handleX,handleY,run.time,b.worker.tool);
      }
    }
    if(b.car&&b.cleanImpact?.order===b.customer.id){
      const hit=b.cleanImpact, age=(run.time-hit.at)/.23;
      if(age<1){
        ctx.save();
        ctx.globalAlpha=Math.max(0,1-age);
        ctx.beginPath();
        ctx.arc(r.cx+hit.x*r.scale,r.cy+hit.y*r.scale,5+age*13,0,Math.PI*2);
        ctx.strokeStyle=hit.tool==='scraper'?'#ffd494':'#ddf8fa';
        ctx.lineWidth=1.5;ctx.stroke();
        ctx.restore();
      }
    }
    if(b.car&&b.cleanMilestone?.order===b.customer.id){
      const milestone=b.cleanMilestone,age=run.time-milestone.at;
      if(age<.65){
        ctx.save();ctx.globalAlpha=1-age/.65;
        label(ctx,`${milestone.value}%`,r.cx+16,r.cy-17-age*21,15,'#fff2a8');
        ctx.restore();
      }
    }
    if(b.reliefAt!=null&&run.time-b.reliefAt<2){
      label(ctx,b.worker?'替班接手':'等待替班',r.cx-25,r.cy+21,11,'#ffdc8d');
    }
    if(b.paidAt!=null&&run.time-b.paidAt<1.6){
      const age=run.time-b.paidAt;
      ctx.globalAlpha=1-age/1.6;
      if(age<.75){
        for(let j=0;j<8;j++){
          const angle=j*Math.PI/4,dist=18+age*45;
          const x=r.cx+Math.cos(angle)*dist,y=r.cy+Math.sin(angle)*dist;
          box(ctx,x-1,y-4,2,8,'#fff5bd',1);
          box(ctx,x-4,y-1,8,2,'#fff5bd',1);
        }
      }
      label(ctx,`+¥${b.lastPayment||20+run.index*5}${b.specialSuccess?' 精洗':''}`,r.cx-35,r.cy-age*26,17,'#ffe074');
      ctx.globalAlpha=1;
    }
  }
  if(run.pointer){
    const {x,y,bay}=run.pointer,r=rects[bay];
    if(r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){
      spray(ctx,x,y,x+22,y+23,run.time,run.playerWasher.tool);
    }
  }
  drawMarketer(ctx,run,road,W);
  const {level,next}=run.queuePressure();
  const activeWarning=level!=='calm';
  const accent=level==='urgent'?'#ff8f78':'#ffcf76';
  prop(ctx,9,road,W-18,65,activeWarning?'#583c37':'#41484a','#242d32',5);
  box(ctx,14,road+20,W-28,34,'#333b40',4);
  material(ctx,3,14,road+20,W-28,34,.65);
  for(let x=22;x<W-19;x+=22)box(ctx,x,road+33,10,1,'#b7ac8875',1);
  stripes(ctx,12,road+13,W-24,activeWarning?3:2,activeWarning?accent:'#d9b36b');
  label(ctx,`入口  ›  排队 ${run.queue.length}/8`,17,road+10,9);
  if(activeWarning){
    const warning=level==='urgent'?`快走了 · ${Math.ceil(next.wait)} 秒`:run.queue.length===8?'入口已满':'工位忙 · 车辆积压';
    label(ctx,warning,Math.max(110,W-117),road+10,10,accent);
  }
  if(!run.queue.length&&run.time<run.mission.duration){
    const remaining=Math.ceil(run.next);
    label(ctx,`下辆车 ${Math.max(1,remaining)}s`,23,road+40,11,'#dee8df');
  }
  const step=(W-28)/8;
  for(const [i,c] of run.queue.entries()){
    const x=14+(i+.5)*step,y=road+33;
    if(activeWarning&&c===next){
      box(ctx,x-15,y-17,30,46,accent,5);
      box(ctx,x-13,y-15,26,42,'#4c3437',4);
    }
    if(c.id===run.selected)box(ctx,x-12,y-15,24,42,'#5e7887',4);
    if(c.special)box(ctx,x-13,y-16,26,44,'#9c8138',5);
    const age=run.time-c.entered;
    carIcon(ctx,x,y+Math.max(0,1-age*4)*5,customerPaint(c));
    const color=next&&c.wait<=4?'#ff8f78':next&&c.wait<=8?'#ffcf68':'#93e6b9';
    box(ctx,x-12,y+17,24,3,'#101f2b',1);
    box(ctx,x-12,y+17,24*Math.min(1,c.wait/c.patience),3,color,1);
    label(ctx,`${Math.ceil(c.wait)}s`,x-8,y+29,9,color);
  }
  for(const departure of run.departures.slice(-1)){
    const age=run.time-departure.time;
    ctx.globalAlpha=Math.min(1,2.2-age);
    carIcon(ctx,W-18+age*28,road+31,customerPaint(departure.customer));
    if(!activeWarning)label(ctx,'等太久，离开了',W-94,road+11,10,'#ff9a85');
    ctx.globalAlpha=1;
  }
}

export function drawLobby(canvas,tier,team,cafe,facilities={}){
  const ctx=canvas.getContext('2d');
  const p=PALETTES[tier]||PALETTES[0];
  const sky=ctx.createLinearGradient(0,0,0,320);
  sky.addColorStop(0,'#d7eee8');sky.addColorStop(1,'#83b5a9');
  box(ctx,0,0,680,320,sky);
  box(ctx,0,224,680,96,'#526a6d');
  box(ctx,0,215,680,18,'#d3c3a0');
  for(let x=24;x<680;x+=52)box(ctx,x,270,28,3,'#f4dab0',1);
  polygon(ctx,[[144,98],[619,98],[662,128],[662,213],[144,247]],'#243b42');
  polygon(ctx,[[626,115],[662,139],[662,212],[626,227]],p.wall);
  box(ctx,180,100,448,126,p.wall,5);
  box(ctx,173,92,464,23,p.cap,6);
  box(ctx,179,115,449,5,'#182e37');
  box(ctx,388,46,182,43,p.steel,10);
  box(ctx,395,51,168,29,'#173d4e',6);
  label(ctx,'泡 泡 车 行',423,73,21,'#ffebac');
  const doors=Math.min(4,2+tier),doorW=doors===2?94:doors===3?72:58,gap=doors===2?13:9;
  const frontage=doors*doorW+(doors-1)*gap,startX=380+(267-frontage)/2;
  for(let i=0;i<doors;i++){
    const x=startX+i*(doorW+gap);
    box(ctx,x,129,doorW,100,'#263f45',5);
    box(ctx,x+4,134,doorW-8,14,p.steel,3);
    box(ctx,x+7,152,doorW-14,77,p.tile);
    stripes(ctx,x+10,220,doorW-20,6,p.light);
    ctx.save();
    ctx.translate(x+doorW/2,185);ctx.scale(doors===2?1.7:1.35,doors===2?1.7:1.35);
    carIcon(ctx,0,0,i%2===0?'#67c9ee':'#f99172');
    ctx.restore();
    box(ctx,x+doorW*.2,122,doorW*.6,4,p.light,2);
  }
  if(facilities.pump){
    box(ctx,198,147,34,66,'#315b6c',7);box(ctx,203,153,24,46,'#80d7e5',5);
    box(ctx,207,139,16,10,'#273f4b',3);label(ctx,'水',209,182,14,'#173d4e');
  }
  if(facilities.workshop){
    prop(ctx,245,176,43,31,'#d59a55','#5a4234',4);label(ctx,'🔧',253,193,16,'#fff1bd');
  }
  if(facilities.lounge){
    box(ctx,296,181,29,23,'#755d86',5);box(ctx,300,174,21,14,'#c4a9dc',5);
  }
  if(cafe){
    box(ctx,330,147,33,54,'#3b5b58',4);
    box(ctx,334,153,25,25,'#ffda9e',4);
    label(ctx,'☕',336,172,19,'#724634');
    box(ctx,333,186,27,5,p.cap,2);
  }
  for(const x of [375,623]){
    box(ctx,x,206,10,19,'#6c503a',4);
    box(ctx,x-2,194,14,15,'#86aa63',6);
  }
}

export function drawLevelMap(canvas,stops){
  const ctx=canvas.getContext('2d'), {width:w,height:h}=canvas;
  const gradient=ctx.createLinearGradient(0,0,w,h);
  gradient.addColorStop(0,'#dcecc6');gradient.addColorStop(1,'#a9d3a3');
  box(ctx,0,0,w,h,gradient);
  const points=stops.map(([x,y])=>[w*x/100,h*y/100]);
  const route=[[65,h+45],...points,[290,-55]];
  ctx.lineCap='round';
  const trace=()=>{
    ctx.beginPath();ctx.moveTo(...route[0]);
    for(let i=1;i<route.length;i++){
      const [x,y]=route[i], [px,py]=route[i-1], mid=(y+py)/2;
      ctx.bezierCurveTo(px,mid,x,mid,x,y);
    }
  };
  for(const [color,weight] of [['#86a589',69],['#f9edce',57],['#cfb581',3]]){
    ctx.strokeStyle=color;ctx.lineWidth=weight;
    ctx.setLineDash(weight===3?[9,13]:[]);
    trace();ctx.stroke();
  }
  ctx.setLineDash([]);
  for(const [x,y] of [[74,81],[529,85],[79,278],[513,475],[94,402],[388,604],[517,608]]){
    box(ctx,x-20,y+13,45,16,'#60846b42',9);
    box(ctx,x-4,y+2,8,26,'#a27c57',2);
    box(ctx,x-17,y-13,34,29,'#72a477',12);
    box(ctx,x-10,y-10,16,10,'#9fc589',6);
  }
  for(const [x,y,color] of [[395,143,'#5c9897'],[313,369,'#ce814e'],[370,510,'#758aa1']]){
    prop(ctx,x,y,71,50,color,'#4f6d68',7);
    polygon(ctx,[[x-6,y],[x+35,y-26],[x+78,y]],'#f1bf79');
    box(ctx,x+24,y+17,19,31,'#e6eabf',3);
  }
}
