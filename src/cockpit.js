import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { seats, driverInterior } from './driver-view.js';
import { instruments, mediaScreen } from './instruments.js';

// These cars have no open interior mesh. Build their controls around the
// driver's eye, with a different fascia, steering hub and vents for each.
function buildInterior(spec,screen,media) {
  const group=new T.Group();
  const suv=spec.id==='g500',mini=spec.id==='mini';
  const mat=color=>new T.MeshStandardMaterial({color,roughness:.65});
  const dash=mat(spec.dash),black=mat('#0c1016'),leather=mat('#1a1d23'),chrome=mat('#adb5bc');
  const gloss=mat('#080b10'),paint=mat(spec.color);
  const accent=new T.MeshBasicMaterial({color:suv?'#54c3ff':mini?'#f98132':'#456ee0'});
  const mesh=(parent,geometry,material,x,y,z)=>{
    const m=new T.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;
  };
  const box=(parent,material,x,y,z,w,h,d,r=.008)=>mesh(parent,new RoundedBoxGeometry(w,h,d,2,r),material,x,y,z);
  const ring=(parent,material,x,y,z,r,t)=>mesh(parent,new T.TorusGeometry(r,t,10,56),material,x,y,z);
  const disc=(parent,material,x,y,z,r)=>mesh(parent,new T.CircleGeometry(r,56),material,x,y,z);
  const panel=(material,x,y,z,w,h)=>mesh(group,new T.PlaneGeometry(w,h),material,x,y,z);
  const hood=box(group,paint,.375,suv?-.48:-.459,-1.68,spec.width*.88,.15,suv?1.86:1.49,.065);
  hood.rotation.x=suv?-.018:-.12;
  box(group,dash,.36,-.574,-.86,1.79,.54,.57,.1);
  box(group,leather,.36,-.373,-.855,1.78,.129,.52,.056);
  box(group,chrome,.36,-.427,-.57,1.75,.016,.015);
  box(group,accent,.36,-.437,-.564,1.75,.004,.007);
  box(group,black,.35,.43,-.39,1.83,.16,1.21,.032);
  for(const side of [-1,1]){
    const x=.36+side*spec.width*.446;
    box(group,leather,x,.012,-.789,.084,1.13,.12,.032).rotation.x=suv?.18:.58;
    box(group,dash,x,-.57,-.12,.137,.55,1.8,.046);
    box(group,chrome,x-side*.07,-.362,-.12,.018,.018,1.8);
    if(suv)box(group,paint,x-side*.09,-.368,-1.71,.16,.12,1.48,.038);
  }
  if(suv){
    box(group,black,.17,-.26,-.69,.746,.167,.058,.018);
    panel(screen,0,-.26,-.659,.36,.136);
    panel(media,.355,-.26,-.659,.318,.136);
    box(group,leather,.808,-.361,-.55,.362,.057,.072,.021);
    for(const x of [-.33,.294,.441,.997]){
      disc(group,black,x,-.372,-.555,.064);
      ring(group,chrome,x,-.372,-.548,.058,.007);
      ring(group,accent,x,-.372,-.547,.049,.002);
      for(let j=0;j<4;j++)box(group,chrome,x,-.372,-.543,.086,.005,.006).rotation.z=j*Math.PI/4;
    }
  }else if(mini){
    box(group,black,0,-.27,-.682,.305,.138,.06,.054);
    panel(screen,0,-.269,-.65,.285,.107);
    disc(group,black,.391,-.313,-.575,.148);
    ring(group,chrome,.391,-.313,-.568,.15,.007);
    ring(group,accent,.391,-.313,-.56,.14,.005);
    panel(media,.391,-.312,-.556,.232,.108);
    for(const x of [-.32,.193,.588]) {
      disc(group,black,x,-.325,-.551,.047);
      ring(group,chrome,x,-.325,-.549,.047,.005);
    }
  }else{
    box(group,black,0,-.254,-.701,.387,.165,.053,.02);
    panel(screen,0,-.254,-.67,.354,.136);
  }
  const wheel=new T.Group();group.add(wheel);wheel.position.set(0,-.396,-.475);wheel.rotation.x=-.32;
  ring(wheel,leather,0,0,0,.179,.018);
  box(wheel,chrome,0,-.025,0,.359,.045,.03,.019);
  box(wheel,leather,0,-.013,.014,.34,.049,.024,.018);
  box(wheel,chrome,0,-.113,0,.053,.149,.025);
  for(const s of [-1,1]) {
    box(wheel,gloss,.109*s,-.015,.032,.065,.034,.011);
    for(let i=-1;i<=1;i++)box(wheel,chrome,.11*s+i*.016,-.015,.039,.008,.005,.002);
  }
  disc(wheel,black,0,0,.042,.078);
  ring(wheel,chrome,0,0,.044,.075,.003);
  ring(wheel,chrome,0,0,.047,.034,.002);
  if(suv){
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3;
      box(wheel,chrome,Math.sin(a)*.016,Math.cos(a)*.016,.049,.004,.034,.004).rotation.z=-a;
    }
  }else if(mini)box(wheel,chrome,0,0,.05,.116,.013,.004);
  else for(let i=0;i<4;i++)mesh(wheel,new T.CircleGeometry(.029,20,i*Math.PI/2,Math.PI/2),i%2?chrome:accent,0,0,.05);
  return {group,steer(angle){wheel.rotation.z=angle;}};
}

export function makeCockpit(scene,renderer,software,miniMap) {
  const shell=new T.Group();scene.add(shell);shell.visible=false;
  const screen=instruments(),media=mediaScreen(miniMap);
  const cluster=new T.Mesh(new T.PlaneGeometry(),screen.material);
  const info=new T.Mesh(new T.PlaneGeometry(),media.material);
  shell.add(cluster,info);
  const cabinCache=new Map();
  const eye=new T.Vector3();
  const blades=[-.43,.29].map(x=>{
    const arm=new T.Group();shell.add(arm);arm.position.set(x,-.3,-1.15);
    const blade=new T.Mesh(new T.BoxGeometry(.64,.011,.015),new T.MeshBasicMaterial({color:'#131417'}));
    blade.position.x=.35;arm.add(blade);return arm;
  });
  const mirror=new T.PerspectiveCamera(26,3.55,.5,1300);
  const target=new T.WebGLRenderTarget(320,90);
  target.texture.repeat.x=-1;target.texture.offset.x=1;
  const frame=new T.Mesh(new RoundedBoxGeometry(1,.32,.075,2,.04),new T.MeshBasicMaterial({color:'#0a0f14'}));
  const glass=new T.Mesh(new T.PlaneGeometry(.94,.267),new T.MeshBasicMaterial({map:target.texture}));
  frame.add(glass);glass.position.z=.04;shell.add(frame);frame.visible=!software;
  // Reuse part of the rear-view render for the left wing mirror.
  const wing=new T.Mesh(new RoundedBoxGeometry(.169,.114,.035,3,.017),glass.material);
  const uv=wing.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*.47);
  wing.rotation.y=.56;wing.visible=false;shell.add(wing);
  const headlight=software?null:new T.SpotLight('#ffffe4',78,55,.48,.73,1.25);
  if(headlight){headlight.visible=false;scene.add(headlight,headlight.target);}
  let active,layout,lastReflection=-1;
  function place(display,pos){
    display.visible=!!pos;
    if(!pos)return;
    const [x,y,z,w,h]=pos;
    display.position.set(x,y,z).sub(eye);
    display.scale.set(w,h,1);display.rotation.x=-.24;
  }
  function select(spec,asset){
    layout=asset && seats[spec.id];
    const key=layout?spec.id:'base-'+spec.id;
    if(!cabinCache.has(key)){
      const cabin=layout?driverInterior(asset,spec.id):buildInterior(spec,screen.material,media.material);
      cabinCache.set(key,cabin);
    }
    if(active) shell.remove(active.group);
    active=cabinCache.get(key);shell.add(active.group);
    if(layout)eye.fromArray(layout.eye);
    else eye.set(-.34,spec.eye-.21,0);
    place(cluster,layout?.cluster);place(info,layout?.media);
    const [x,y,z,w]=layout?.mirror || [.38,.16,-.7,.31];
    frame.position.set(x,y,z);if(layout)frame.position.sub(eye);
    frame.scale.setScalar(w);
    wing.visible=!software && layout && spec.id==='911';
    wing.position.set(-.805,.968,-.222).sub(eye);
    lastReflection=-1;
  }
  return {
    shell,
    headlights(on,user){
      if(!headlight)return;
      headlight.visible=on;
      if(!on)return;
      const dx=-Math.sin(user.yaw),dz=-Math.cos(user.yaw);
      headlight.position.set(user.x+dx*2.35,1.02,user.z+dz*2.35);
      headlight.target.position.set(user.x+dx*19,.18,user.z+dz*19);
    },
    update(car,user,camera,time,raining,asset){
      if(!active || active.spec!==car.spec || active.source!==asset){
        select(car.spec,asset);active.spec=car.spec;active.source=asset;
      }
      const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw);
      shell.rotation.set(car.pitch,car.yaw,car.roll,'YXZ');
      shell.position.set(user.x+cos*eye.x+sin*eye.z,.21+eye.y+(car.lift||0),user.z-sin*eye.x+cos*eye.z);
      camera.position.copy(shell.position);
      camera.rotation.set(-.165+car.tilt+car.pitch*.58,car.yaw+car.look,car.roll*.7,'YXZ');
      active.steer(-car.steering*2.28);
      screen.paint(car);
      if(!layout||layout.media)media.paint(car,time);
      for(const blade of blades){
        blade.visible=raining;blade.rotation.z=.04+.91*(1-Math.cos(time*5.8));
      }
      if(!software && time-lastReflection>.075){
        lastReflection=time;
        mirror.position.copy(camera.position);mirror.rotation.y=car.yaw+Math.PI;
        shell.visible=false;
        renderer.setRenderTarget(target);renderer.render(scene,mirror);renderer.setRenderTarget(null);
        shell.visible=true;
      }
    },
  };
}
