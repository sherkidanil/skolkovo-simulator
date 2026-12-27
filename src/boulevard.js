// Follow connected westbound OSM ways. The guided ride supplies inputs to
// the same physics and collision checks as manual driving.
export function boulevardRoute(roads) {
  const ways=roads.filter(([,,,name])=>name==='Большой бульвар').map(([,path])=>path);
  const distance=([x,z],[a,b])=>Math.hypot(x-a,z-b);
  let point=[729,-300];
  const path=[];
  while(point[1]<735 && ways.length) {
    const next=ways.findIndex(line=>distance(line[0],point)<1.5);
    if(next<0)return [];
    const line=ways.splice(next,1)[0];
    for(let i=1;i<line.length;i++) {
      const a=line[i-1], b=line[i], n=Math.ceil(distance(a,b)/2);
      for(let j=0;j<n;j++) {
        const pos=[a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n];
        path.push(pos);
        if(pos[1]>=735)return rightLane(path);
      }
    }
    point=line.at(-1);
  }
  return [];
}

// The OSM polylines follow the dashed centre line of each one-way road.
// Smooth the normal across segment joints before moving to the right lane.
function rightLane(path) {
  return path.map(([x,z],i)=>{
    const [a,b]=path[Math.max(i-3,0)], [c,d]=path[Math.min(i+3,path.length-1)];
    const offset=1.26/(Math.hypot(c-a,d-b)||1);
    return [x-(d-b)*offset,z+(c-a)*offset];
  });
}

export function cruiseController(path) {
  let next=0;
  return ({x,z},car,traffic=[])=>{
    while(next<path.length-1 && Math.hypot(path[next][0]-x,path[next][1]-z)<18)next++;
    const [a,b]=path[next], distance=Math.hypot(x-a,z-b);
    const angle=car.yaw-Math.atan2(x-a,z-b);
    const steering=Math.atan2(Math.sin(angle),Math.cos(angle))*1.28;
    const stop=next===path.length-1 || distance>31;
    const viewing=(u,v,r)=>Math.exp(-((x-u)**2+(z-v)**2)/(r*r));
    const look=.98*viewing(635,-256,62)-.59*viewing(411,-153,48)-.93*viewing(-438,127,58)
      -.51*viewing(-421,446,80);
    // Leave room at bends where the next lane cuts across the line of sight.
    let targetSpeed=16;
    const sin=Math.sin(car.yaw), cos=Math.cos(car.yaw);
    for(const entry of traffic){
      if(!entry.active || entry.blocked)continue;
      const p=entry.pose || entry.target;
      const dx=p.x-x,dz=p.z-z, ahead=-dx*sin-dz*cos;
      if(ahead<=0 || ahead>24 || Math.abs(dx*cos-dz*sin)>2.22)continue;
      const gap=ahead-(car.spec.length+entry.spec.length)/2;
      const along=Math.max(0,Math.cos(p.yaw-car.yaw)*entry.target.speed);
      targetSpeed=Math.min(targetSpeed,Math.max(0,along+(gap-5)*.6));
    }
    return {steer:Math.max(-1,Math.min(1,steering)),look,
      throttle:!stop && car.speed<targetSpeed?1:0,brake:stop || car.speed>targetSpeed+.8,done:stop&&car.speed===0};
  };
}
