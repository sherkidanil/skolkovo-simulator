import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fleet } from './fleet.js';

// Body stations: longitudinal position, half-width fraction and shoulder height.
// The second profile is the glazing from the windscreen to the tailgate.
const profiles = {
  m3: {
    body:[[-1,.77,.73],[-.96,.9,.79],[-.81,.98,.84],[-.59,1,.875],[-.3,.99,.906],[.24,.985,.967],[.64,1,1.01],[.93,.94,.975],[1,.806,.939]],
    roof:[[-.56,.925,.92],[-.39,.84,1.166],[-.201,.75,1.35],[.01,.729,1.41],[.295,.721,1.39],[.47,.76,1.318],[.788,.918,1.006]],
  },
  '911': {
    body:[[-1,.67,.52],[-.96,.87,.615],[-.79,.975,.74],[-.62,1,.82],[-.3,.955,.843],[.11,.945,.86],[.58,1,.939],[.876,.97,.914],[1,.802,.84]],
    roof:[[-.59,.87,.824],[-.41,.799,1.04],[-.205,.727,1.224],[.008,.7,1.274],[.18,.72,1.252],[.42,.77,1.16],[.768,.87,.935]],
  },
  g500: {
    body:[[-1,.88,1.11],[-.962,.96,1.16],[-.64,.965,1.19],[-.36,.949,1.21],[.64,.946,1.205],[.983,.953,1.19],[1,.91,1.155]],
    roof:[[-.383,.945,1.2],[-.229,.887,1.877],[-.185,.887,1.926],[.917,.893,1.93],[.972,.9,1.908],[.988,.929,1.182]],
  },
  mini: {
    body:[[-1,.77,.638],[-.94,.933,.782],[-.72,.997,.845],[-.475,.993,.87],[.2,.975,.892],[.76,.99,.916],[.953,.956,.908],[1,.806,.85]],
    roof:[[-.495,.94,.865],[-.30,.854,1.334],[-.245,.837,1.376],[.696,.82,1.378],[.843,.875,1.335],[.972,.932,.877]],
  },
};

function sample(rows,t) {
  const j=rows.findIndex(row=>row[0]>=t);
  if(j<=0) return rows[j===0?0:rows.length-1].slice(1);
  const a=rows[j-1], b=rows[j], k=(t-a[0])/(b[0]-a[0]);
  return [T.MathUtils.lerp(a[1],b[1],k),T.MathUtils.lerp(a[2],b[2],k)];
}

function shell(sections) {
  const data=sections.flat(2), indices=[], size=sections[0].length;
  for(let i=1;i<sections.length;i++) for(let j=0;j<size;j++){
    const a=i*size+j, b=i*size+(j+1)%size;
    indices.push(a-size,a,b,a-size,b,b-size);
  }
  const end=(sections.length-1)*size;
  for(let i=1;i<size-1;i++)indices.push(0,i,i+1,end,end+i+1,end+i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(data,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Assemble static details into a few draws per car. All instances of a
// model share geometry, including the turnable wheels and garage preview.
function build(spec,envMap,simple) {
  const {width,height,base,radius:r}=spec;
  const id=spec.proxy || spec.id;
  const suv=id==='g500',mini=id==='mini',sport=id==='911',bmw=id==='m3';
  const L=(spec.length-(suv?.29:0))/2, W=width/2, axle=base/2;
  const group=new T.Group(), profile=profiles[id];
  function finish(color,metalness=.18,roughness=.31){
    return simple?new T.MeshLambertMaterial({color,side:T.DoubleSide}):
      new T.MeshStandardMaterial({color,roughness,metalness,envMap,envMapIntensity:1.1,side:T.DoubleSide});
  }
  const paint=finish(spec.color,.48,.23), glass=finish('#182431',.68,.125), steel=finish('#d1d7db',.74,.23);
  const trim=finish('#14181c',.18,.55);
  const lights=new T.MeshBasicMaterial({color:'#f9fbff'});
  const red=new T.MeshBasicMaterial({color:'#f42328'});
  const parts=new Map();
  function add(mat,g){
    if(!parts.has(mat))parts.set(mat,[]);
    if(g.attributes.uv)g.deleteAttribute('uv');
    parts.get(mat).push(g.index?g.toNonIndexed():g);
  }
  const box=(mat,x,y,z,w,h,d,c=.0)=>add(mat,(c&&!simple?new RoundedBoxGeometry(w,h,d,1,c):new T.BoxGeometry(w,h,d)).translate(x,y,z));
  function oval(mat,x,y,z,w,h,d) {
    add(mat,new T.SphereGeometry(1,16,10).scale(w,h,d).translate(x,y,z));
  }
  function line(mat,radius,...points) {
    const path = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    add(mat,new T.TubeGeometry(path,points.length*3,radius,6,false));
  }
  const body=[],canopy=[],top=[];
  const samples=simple?48:112;
  for(let i=0;i<=samples;i++){
    const t=i*2/samples-1,z=t*L;
    const [widthFactor,belt]=sample(profile.body,t),w=W*widthFactor;
    const edge=Math.abs(z)-axle,opening=r+.054;
    const lip=suv?.32:.164;
    const floor=Math.abs(edge)<opening? r+Math.sqrt(opening**2-edge**2):lip+.088*Math.max(0,Math.abs(t)-.86)/.14;
    const y=Math.max(belt,floor+.04);
    const side=[[w*.87,floor,z],[w*.975,floor+.025,z],[w*.991,y*.26+floor*.74,z],
      [w*.975,y*.59+floor*.41,z],[w,y*.8+floor*.2,z],[w*.992,y-.05,z],[w*.945,y,z],[w*.8,y+.016,z]];
    body.push([...side,[0,y+.035-(sport&&t<-.42?.084:0),z],...side.toReversed().map(([x,y,z])=>[-x,y,z])]);
  }
  const hull=shell(body);
  add(paint,hull);
  // Dark wheel wells behind the tyres, visible between spokes and fenders.
  for(const end of [-1,1])add(trim,new T.CylinderGeometry(r,r,W*1.78,28).rotateZ(Math.PI/2).translate(0,r+.026,end*axle));
  const roofLength=profile.roof.at(-1)[0]-profile.roof[0][0];
  for(let i=0;i<=42;i++){
    const t=profile.roof[0][0]+i/42*roofLength, z=t*L;
    const [factor,y]=sample(profile.roof,t), [bw,belt]=sample(profile.body,t);
    const w=factor*W,bottom=bw*W*.94;
    canopy.push([[bottom,belt-.036,z],[w,y-.038,z],[w*.94,y,z],[0,y+.01,z],[-w*.94,y,z],[-w,y-.038,z],[-bottom,belt-.036,z]]);
    if(y>height-(suv||mini?.115:.135)){
      top.push([[w,y-.034,z],[w*.96,y+.013,z],[0,y+.036,z],[-w*.96,y+.013,z],[-w,y-.034,z],[-w*.94,y-.046,z],[w*.94,y-.046,z]]);
    }
  }
  add(glass,shell(canopy));add(mini?trim:paint,shell(top));
  for(const s of [-1,1]){
    // A, B and rear pillars, sills, mirrors, door hardware and flares.
    const roofEdge=top[0][0], rear=top.at(-1)[0];
    const [f,fy,fz]=canopy[0][0],[a,ay,az]=canopy.at(-1)[0];
    line(paint,.039,[s*f,fy+.03,fz],[s*roofEdge[0],roofEdge[1]+.028,roofEdge[2]]);
    const pillar=canopy.filter(c=>c[1][2]>=rear[2]).map(c=>[s*c[1][0],c[1][1]+.023,c[1][2]]);
    pillar.push([s*a,ay+.04,az]);
    line(mini?trim:paint,sport?.046:.054,...pillar);
    if(!simple){
      const belt=canopy.filter((_,i)=>i%3===0).map(c=>[s*c[0][0],c[0][1]+.048,c[0][2]]);
      line(mini?steel:trim,.013,...belt);
      for (const t of (suv||bmw?[-.298,.09,.48]:[-.32,mini?.32:.19])){
        const [w,h]=sample(profile.body,t);
        const x=s*w*W;
        line(trim,.006,[x*.954,h,t*L],[x,h*.85,t*L],[x*.981,h*.596,t*L+.01],[x*.99,suv?.4:.235,t*L+.028]);
      }
    }
    for(const t of suv?[.142,.56]:[mini?.29:.095]){
      const [w,h]=sample(profile.roof,t), [b,y]=sample(profile.body,t);
      line(suv?paint:trim,.052,[s*w*W,h-.01,L*t],[s*b*W*.94,y,L*(t+.014)]);
    }
    const mirrorZ=(suv?-.278:-.35)*L,mirrorY=suv?1.28:1.012;
    box(trim,s*W*.96,mirrorY-.04,mirrorZ,.225,.051,.073);
    box(mini?trim:paint,s*W*1.072,mirrorY,mirrorZ,.226,.13,.173,.045);
    box(steel,s*W*1.075,mirrorY,mirrorZ+.086,.178,.088,.01);
    for(const t of (suv||bmw?[.035,.46]:[.146])){
      const [w,y]=sample(profile.body,t);
      box(suv?trim:steel,s*W*w,y-.115,t*L,.032,.029,.17,.012);
    }
    box(trim,s*W*.962,suv?.343:.176,0,.106,.084,base-2*r,.026);
    if(suv)box(trim,s*W*.944,.892,.128,.05,.068,3.85);
    for(const end of [-1,1]){
      const arc=[];
      for(let i=0;i<=18;i++){
        const theta=i/18*Math.PI, z=end*axle+Math.cos(theta)*(r+.04);
        const [w]=sample(profile.body,z/L);
        arc.push([s*W*w,r+Math.sin(theta)*(r+.04),z]);
      }
      line(suv?paint:mini?trim:paint,suv?.066:mini?.037:.019,...arc);
    }
  }
  box(trim,0,suv?.453:.238,L-.05,W*1.7,.19,.155,.058);
  box(trim,0,suv?.444:.255,-L+.015,W*1.64,.18,.123,.044);
  box(steel,0,suv?.616:.506,L+.014,.495,.118,.026,.012);
  if(bmw){
    for(const s of [-1,1]){
      box(trim,s*.17,.464,-L-.022,.32,.529,.104,.046);
      for(let j=0;j<6;j++)box(steel,s*.17,.27+j*.081,-L-.08,.277,.009,.013);
      box(trim,s*.556,.646,-L+.005,.417,.136,.105,.041);
      for(const x of [.455,.622])line(lights,.015,[s*x,.686,-L-.047],[s*(x+.048),.625,-L-.06],[s*(x+.114),.639,-L-.049]);
      line(red,.035,[s*.334,.803,L+.015],[s*.692,.823,L+.008],[s*.822,.86,L-.195]);
      box(red,s*.64,.763,L+.01,.254,.032,.04);
    }
    box(trim,0,.973,L-.03,1.48,.049,.136,.018);
  }else if(sport){
    box(trim,0,.774,L+.01,1.46,.115,.038,.025);
    box(red,0,.794,L+.036,1.47,.038,.026);
    box(trim,0,.348,-L,1.38,.133,.065,.025);
    for(let i=-9;i<=9;i++)box(trim,i*.048,.956,L*.829,.026,.017,.13);
    for(const side of [-1,1])box(trim,side*.663,.322,-L+.014,.237,.12,.102,.025);
  }else if(mini){
    box(steel,0,.461,-L,.894,.307,.077,.068);
    box(trim,0,.463,-L-.04,.833,.261,.076,.065);
    box(trim,0,1.372,1.61,1.44,.065,.236,.022);
    box(steel,0,.756,L,.54,.062,.139);
  }else {
    box(trim,0,.907,-L,.96,.464,.085,.061);
    for(let j=0;j<3;j++)box(steel,0,.784+j*.116,-L-.045,.925,.022,.028);
    oval(steel,0,.89,-L-.084,.127,.127,.032);
    oval(trim,0,1.024,L+.078,.418,.418,.165);
    oval(paint,0,1.024,L+.167,.366,.366,.117);
    add(steel,new T.TorusGeometry(.363,.021,6,40).translate(0,1.024,L+.204));
    box(red,0,1.823,L,.32,.041,.06);
  }
  for (const s of [-1,1]){
    if(!bmw){
      const x=s*(suv?.677:sport?.615:.587), y=suv?.916:sport?.644:.668, z=-L+(suv?0:.172);
      if(suv)box(paint,x,.918,-L-.044,.384,.411,.211,.044);
      const rake=suv?0:sport?.79:.58;
      const center=new T.Vector3(x,y+(suv?0:sport?-.01:.025),suv?z:z+.082);
      const lamp=(mat,width,depth,dist)=>{
        const g=new T.SphereGeometry(1,20,10).scale(width,width,depth);
        g.translate(0,0,-dist).rotateX(rake).translate(...center);
        add(mat,g);
      };
      lamp(paint,.173,.139,0);
      lamp(trim,.151,.047,.097);
      lamp(lights,.129,.026,.125);
      lamp(glass,.097,.022,.137);
      if(!suv)box(trim,s*.571,.35,-L+.012,.22,.079,.082,.024);
    }
    if(mini){
      box(steel,s*.57,.695,L,.234,.334,.055,.04);
      box(red,s*.57,.695,L+.031,.197,.292,.056,.044);
    }
    if(suv)box(red,s*.713,.57,L,.289,.104,.09,.024);
    if(sport)line(red,.035,[s*.56,.794,L+.028],[s*.763,.788,L-.043],[s*.857,.779,L-.155]);
    if(!suv)for(let i=0;i<(bmw?2:1);i++){
      const x=s*(mini?.065:.515+.131*i);
      add(steel,new T.CylinderGeometry(.062,.062,.2,16).rotateX(Math.PI/2).translate(x,.221,L));
      add(trim,new T.CylinderGeometry(.052,.052,.207,16).rotateX(Math.PI/2).translate(x,.221,L));
    }
  }
  for(const [material,batch] of parts){
    const mesh=new T.Mesh(mergeGeometries(batch),material); mesh.castShadow=true;group.add(mesh);
  }
  const wheel=new T.Group();
  function round(mat,radius,depth){
    wheel.add(new T.Mesh(new T.CylinderGeometry(radius,radius,depth,28).rotateZ(Math.PI/2),mat));
  }
  round(trim,r,.227);round(steel,r*.712,.234);round(trim,r*.633,.241);round(steel,r*.18,.258);
  const spokes=[];
  for(let i=0;i<10;i++)spokes.push(new T.BoxGeometry(.248,.023,r*.57).translate(0,0,r*.36).rotateX(i*Math.PI/5));
  wheel.add(new T.Mesh(mergeGeometries(spokes),steel));
  // Merge wheel spokes, rim and tyre into one vertex-coloured draw.
  const pieces=wheel.children.map(mesh=>{
    const g=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
    g.deleteAttribute('uv');
    const colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)mesh.material.color.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    return g;
  });
  wheel.clear();
  wheel.add(new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true})));
  for(const end of [-1,1])for(const side of [-1,1]){
    const w=wheel.clone();w.name=end<0?'front':'rear';
    w.position.set(side*(W-.109),r,end*axle);group.add(w);
  }
  if(spec.proxy) {
    const scale=height/(suv?1.969:mini?1.414:1.433);
    for (const mesh of group.children) if(!mesh.name) mesh.scale.y=scale;
  }
  const blink=new T.MeshBasicMaterial({color:'#ff9f12'});
  for(const side of [-1,1]){
    const lamp=new T.Mesh(new T.BoxGeometry(.174,.054,.04),blink);
    lamp.name='blink';lamp.visible=false;lamp.position.set(side*(mini?.575:.669),suv?.577:mini?.71:.795,L+.076);group.add(lamp);
  }
  group.add(contactShadow(spec));
  return group;
}

function contactShadow({width,length,id,proxy}){
  const suv=(proxy || id)==='g500';
  const shadowMaterial=new T.MeshBasicMaterial({color:'#0a0b0f',transparent:true,opacity:.76,depthWrite:false});
  shadowMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 st;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nst=uv;');
    shader.fragmentShader='varying vec2 st;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 v=abs(st*2.-1.);
      diffuseColor.a*=1.-smoothstep(.59,1.,pow(pow(v.x,4.)+pow(v.y,4.),.25));
    `);
  };
  const contact=new T.Mesh(new T.PlaneGeometry(width*1.38,(length-(suv?.29:0))*1.225),shadowMaterial);
  contact.name='shadow';
  contact.rotation.x=-Math.PI/2;contact.position.y=.042;
  return contact;
}

// One decoded template per model and level of detail, shared with the garage.
export function carLibrary(envMap){
  const cache=new Map();
  return (spec,compact=false)=>{
    const key=compact?'traffic/'+spec.id:spec.id;
    if(!cache.has(key)){
      const load=import('./car-assets.js').then(m=>m.loadCar(spec,envMap,compact)).catch(error=>{
        console.warn('Vehicle model unavailable',key,error);
        cache.delete(key);
        return null;
      });
      cache.set(key,load);
    }
    return cache.get(key);
  };
}

export function createFleet(envMap,simple,loadAsset) {
  const models=new Map();
  return (spec=fleet[0])=>{
    if(!models.has(spec.id))models.set(spec.id,build(spec,envMap,simple));
    const group=models.get(spec.id).clone();
    group.userData.blinkers=group.children.filter(m=>m.name==='blink');
    group.userData.wheels=group.children.filter(m=>['front','rear'].includes(m.name));
    if(loadAsset && spec.author) {
      group.userData.ready=loadAsset(spec).then(asset=>{
        if(!asset)return false;
        group.userData.body=asset;
        const shadow=group.getObjectByName('shadow');
        group.clear().add(shadow,...group.userData.blinkers,...asset.clone().children.slice());
        group.userData.wheels=group.children.filter(m=>m.name==='front'||m.name==='rear');
        const brakes=new Map();
        group.traverse(mesh=>{
          const mat=mesh.material;
          if(!['brake','Meshesredlight1Mtl'].includes(mat?.name))return;
          // Only this driver's brake lights change when the pedal is pressed.
          if(!brakes.has(mat))brakes.set(mat,mat.clone());
          mesh.material=brakes.get(mat);
        });
        group.userData.brakes=[...brakes.values()];
        for(const lamp of group.userData.blinkers) {
          lamp.position.y=({m3:.87,mini:.745,x5:1.09,classic:.56,g500:.57,'911':.81,f80:.872,m4:.88})[spec.id];
          lamp.position.z=spec.length/2-.08;
        }
        return true;
      });
    }
    return group;
  };
}

// Keep the physics transform on the parent when a higher resolution model arrives.
export function trafficModels(loadAsset,software){
  const shadows=new Map();
  const fallback=createFleet(null,true);
  const near=software?16:42;
  function request(entry,level){
    if(entry[level]!==undefined)return;
    entry[level]=null;
    loadAsset(entry.spec,level==='compact').then(asset=>{
      if(!asset){
        if(level==='compact')entry.compact=fallback(entry.spec);
        return;
      }
      const model=asset.clone();
      model.userData.wheels=model.children.filter(node=>node.name==='front'||node.name==='rear');
      entry[level]=model;
    });
  }
  return (entry,distance,dt)=>{
    const {group,spec,target,pose}=entry;
    const p=pose || target;
    const prev=entry.lastPose;
    const dx=prev?p.x-prev.x:0, dz=prev?p.z-prev.z:0;
    const moving=prev && Math.hypot(dx,dz)<4;
    if(moving){
      const travel=-dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw);
      entry.spin=(entry.spin-travel/spec.radius)%(2*Math.PI);
      const angle=p.yaw-prev.yaw;
      const steer=Math.atan(spec.base*Math.sin(angle)/Math.max(.05,Math.abs(travel)));
      entry.steer+= (T.MathUtils.clamp(steer,-spec.wheel,spec.wheel)-entry.steer)*(1-Math.exp(-dt*9));
    }else{
      entry.spin=entry.steer=0;
    }
    entry.lastPose ??= {};
    Object.assign(entry.lastPose,{x:p.x,z:p.z,yaw:p.yaw});
    request(entry,'compact');
    if(distance<near+10)request(entry,'full');
    const limit=near+(entry.model===entry.full?6:0);
    let model=distance<limit && entry.full || entry.compact;
    if(!model && distance<16){
      // Never let a slow or failed request leave an invisible obstacle.
      model=entry.full || (entry.placeholder ??= fallback(spec));
    }
    if(!model)return;
    if(model!==entry.model){
      if(!shadows.has(spec.id))shadows.set(spec.id,contactShadow(spec));
      group.clear().add(model);
      if(!model.getObjectByName('shadow'))group.add(shadows.get(spec.id).clone());
      entry.model=model;
      entry.placeholder=null;
    }
    for(const wheel of model.userData.wheels){
      wheel.rotation.set(entry.spin,wheel.name==='front'?entry.steer:0,0,'YXZ');
    }
  };
}
