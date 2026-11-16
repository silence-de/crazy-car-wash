// Fixed scales allow comparison across characters, training levels and stars.
const LIMITS = [420, 570, 400, 75, 85, 3];

function vertices(ratios) {
  return ratios.map((ratio,index) => {
    const angle = index*Math.PI/3-Math.PI/2;
    const radius = 50*Math.min(1,Math.max(0,ratio));
    return [50+radius*Math.cos(angle),50+radius*Math.sin(angle)];
  });
}

function polygon(points) {
  return `polygon(${points.map(([x,y])=>`${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`;
}

function lines(points,close=true) {
  return points.map(([x,y],index)=>{
    const [nextX,nextY]=close?points[(index+1)%points.length]:[50,50];
    return `<i class="crew-radar-line" style="left:${x}%;top:${y}%;width:${Math.hypot(nextX-x,nextY-y)}%;transform:rotate(${Math.atan2(nextY-y,nextX-x)}rad)"></i>`;
  }).join('');
}

function profile(metrics) {
  return vertices(metrics.map(([,value],index) => index===5?LIMITS[index]/value:value/LIMITS[index]));
}

export function crewRadar(current,preview) {
  const outer=vertices(Array(6).fill(1));
  const rings=lines(outer,false)+[1,.75,.5,.25].map(ratio=>lines(vertices(Array(6).fill(ratio)))).join('');
  const outline=(metrics,kind)=>{
    const points=profile(metrics);
    return `<div class="crew-radar-layer ${kind}"><i class="crew-radar-area" style="--shape:${polygon(points)}"></i>${lines(points)}</div>`;
  };
  const labels=current.map(([label,value,suffix],i)=>{
    const next=preview?.[i][1];
    return `<div><dt>${label}</dt><dd>${value}${suffix}${next!=null&&next!==value?` <strong>→ ${next}${suffix}</strong>`:''}</dd></div>`;
  }).join('');
  return `<figure class="crew-radar">
    <div class="crew-radar-plot" aria-hidden="true">
      ${rings}${outline(current,'current')}${preview?outline(preview,'preview'):''}
    </div>
    <dl class="crew-radar-labels">${labels}</dl>
    <figcaption><span class="crew-radar-current">当前能力</span>${preview?'<span class="crew-radar-preview">培训后</span>':''}<span>越向外越强 · 休息越短越好</span></figcaption>
  </figure>`;
}
