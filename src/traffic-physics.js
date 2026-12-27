import R from '@dimforge/rapier3d-compat';

const masses={classic:690,f80:1610,mini:1260,m3:1730,m4:1730,'911':1510,g500:2450,x5:2150};
export const vehicleMass=spec=>masses[spec.id] ?? 1550;
export const chassis=spec=>R.ColliderDesc.cuboid(spec.width*.49,.26,spec.length*.49)
  .setMass(vehicleMass(spec)).setRestitution(.12).setFriction(.42);
const clamp=(x,n)=>Math.max(-n,Math.min(n,x));
const heading=q=>2*Math.atan2(q.y,q.w);

// Only nearby cars need rigid bodies. Keep the route as a steering target,
// never overwrite the position solved by Rapier while the car is nearby.
export function trafficPhysics(world,player,playerCollider,height) {
  const nearby=new Map(), byHandle=new Map(), blocked=new Set();
  const events=new R.EventQueue(true);
  function spawn(entry){
    const {x,z,yaw,speed}=entry.target;
    const rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
    const shape=chassis(entry.spec);
    // A car can already occupy the spawn point when switching modes.
    if(playerCollider.intersectsShape(shape.shape,{x,y:height,z},rotation)){
      entry.blocked=true;
      blocked.add(entry);
      return;
    }
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(x,height,z).setRotation(rotation)
      .setLinvel(-Math.sin(yaw)*speed,0,-Math.cos(yaw)*speed)
      .setGravityScale(0).enabledTranslations(true,false,true).enabledRotations(false,true,false)
      .setAngularDamping(1.8).setCcdEnabled(true));
    const collider=world.createCollider(shape,body);
    const actor={body,collider,entry,recover:0,lap:entry.lap};
    entry.pose={x,z,yaw};
    nearby.set(entry,actor);
    byHandle.set(collider.handle,actor);
    return actor;
  }
  function remove(actor){
    actor.entry.pose=null;
    nearby.delete(actor.entry);
    byHandle.delete(actor.collider.handle);
    world.removeRigidBody(actor.body);
  }
  function follow(actor,dt){
    const {body,entry}=actor;
    const v=body.linvel();
    const {x,z,yaw,speed}=entry.target;
    if(actor.recover>0){
      actor.recover-=dt;
      // Carry the route forward with the displaced car rather than reversing
      // it back into the player when control resumes.
      const forward=-Math.sin(yaw)*v.x-Math.cos(yaw)*v.z;
      if(speed>0)entry.delay=(entry.delay||0)+dt*(1-Math.max(0,forward)/speed);
      const drag=Math.exp(-dt*.8);
      body.setLinvel({x:v.x*drag,y:0,z:v.z*drag},true);
      return;
    }
    const p=body.translation(), dx=x-p.x, dz=z-p.z;
    const correction=Math.min(2.8,6/(Math.hypot(dx,dz)||1));
    const ax=dx*correction-Math.sin(yaw)*speed-v.x;
    const az=dz*correction-Math.cos(yaw)*speed-v.z;
    const gain=Math.min(dt*6,dt*7/(Math.hypot(ax,az)||1));
    body.setLinvel({x:v.x+ax*gain,y:0,z:v.z+az*gain},true);
    const angle=yaw-heading(body.rotation());
    const steer=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*5,2.4);
    const spin=body.angvel().y;
    body.setAngvel({x:0,y:spin+clamp(steer-spin,dt*9),z:0},true);
  }
  function prepare(entries,dt){
    const p=player.translation();
    for(const entry of blocked){
      entry.blocked=false;
      if(entry.active && Math.hypot(entry.target.x-p.x,entry.target.z-p.z)<6)entry.blocked=true;
      else blocked.delete(entry);
    }
    for(const actor of nearby.values()){
      const {entry,body}=actor, q=body.translation();
      if(!entry.active || !entries.includes(entry) || actor.lap!==entry.lap ||
        Math.hypot(q.x-p.x,q.z-p.z)>58)remove(actor);
    }
    for(const entry of entries){
      if(!entry.active || entry.blocked)continue;
      let actor=nearby.get(entry);
      if(!actor){
        const d=Math.hypot(entry.target.x-p.x,entry.target.z-p.z);
        if(d>48)continue;
        actor=spawn(entry);
        if(!actor)continue;
      }
      follow(actor,dt);
    }
  }
  function advance(dt){
    world.step(events);
    let impact=0;
    events.drainContactForceEvents(event=>{
      const a=event.collider1(), b=event.collider2();
      const other=byHandle.get(a===playerCollider.handle?b:a);
      if(!other)return;
      const impulse=event.totalForceMagnitude()*dt;
      if(impulse>300)other.recover=.65;
      impact=Math.max(impact,impulse/player.mass());
    });
    for(const {entry,body} of nearby.values()){
      const p=body.translation();
      Object.assign(entry.pose,{x:p.x,z:p.z,yaw:heading(body.rotation())});
    }
    return impact;
  }
  function dispose(){
    for(const {entry} of nearby.values())entry.pose=null;
    for(const entry of blocked)entry.blocked=false;
    events.free();
  }
  return {prepare,advance,dispose};
}
