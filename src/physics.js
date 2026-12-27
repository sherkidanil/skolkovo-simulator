import { chassis, vehicleMass, trafficPhysics } from './traffic-physics.js';
import R from '@dimforge/rapier3d-compat';
import { Euler, Quaternion } from 'three';
import { approach, updateInstruments } from './driving.js';

let ready;
export function initPhysics() {
  return ready ??= R.init();
}

// A flat collision plane represents the map surface. The city keeps its
// footprint index for buildings, water and the Skoltech courtyard.
export function vehiclePhysics(car,origin={x:0,z:0}) {
  const {spec}=car;
  const world=new R.World({x:0,y:-9.81,z:0});
  world.createCollider(R.ColliderDesc.cuboid(4096,.5,4096).setTranslation(0,-.5,0));
  const mass=vehicleMass(spec);
  const rest=.32, height=spec.radius+rest-9.81/(4*50);
  const orientation=new Euler(0,car.yaw,0,'YXZ');
  const rotation=new Quaternion().setFromEuler(orientation);
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
    .setTranslation(origin.x,height,origin.z).setCcdEnabled(true).setRotation(rotation).setAngularDamping(.35)
    .setLinvel(-Math.sin(car.yaw)*car.speed,0,-Math.cos(car.yaw)*car.speed));
  const collider=world.createCollider(chassis(spec).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),body);
  const traffic=trafficPhysics(world,body,collider,height);
  const vehicle=world.createVehicleController(body);
  vehicle.indexUpAxis=1;
  vehicle.setIndexForwardAxis=2;
  for(let i=0;i<4;i++){
    vehicle.addWheel({x:(i%2?1:-1)*(spec.width/2-.13),y:0,z:(i<2?-1:1)*spec.base/2},
      {x:0,y:-1,z:0},{x:1,y:0,z:0},rest,spec.radius);
    vehicle.setWheelMaxSuspensionForce(i,mass*10);
    vehicle.setWheelSuspensionStiffness(i,50);
    vehicle.setWheelSuspensionCompression(i,5);
    vehicle.setWheelSuspensionRelaxation(i,6);
    vehicle.setWheelMaxSuspensionTravel(i,.19);
  }
  // Establish ground contact before applying the first driving impulse.
  world.step();

  function step(dt, throttle, steer, handbrake, loose, wet, entries=[]) {
    const speed=Math.abs(car.speed);
    const grip=(loose ? .62 : 1)*(wet ? .77 : 1);
    const braking=throttle*car.speed<0 && speed>.085;
    const accelerating=throttle && !braking && !handbrake;
    const acceleration=throttle>0?spec.acceleration:3;
    const force=accelerating ? throttle*mass*acceleration*grip*Math.max(0,1-speed/(throttle>0?spec.top:8)) : 0;
    const resistance=handbrake?10*grip:braking?8.4*grip*Math.abs(throttle):accelerating?0:.48+.0025*speed*speed;
    const impulse=(resistance+(loose ? .34*speed : 0))*mass*dt/4;
    car.steering=approach(car.steering,steer,dt*(steer?2.15:3.25));
    car.wheelAngle=-car.steering*spec.wheel/(1+.017*speed*speed);
    for(let i=0;i<4;i++){
      vehicle.setWheelFrictionSlip(i,2.3*grip);
      vehicle.setWheelSteering(i,i<2?car.wheelAngle:0);
      vehicle.setWheelEngineForce(i,force/4);
      vehicle.setWheelBrake(i,impulse);
    }
    world.timestep=dt;
    const previous=body.translation();
    traffic.prepare(entries,dt);
    vehicle.updateVehicle(dt,R.QueryFilterFlags.EXCLUDE_DYNAMIC);
    const impact=traffic.advance(dt);
    orientation.setFromQuaternion(rotation.copy(body.rotation()),'YXZ');
    car.yaw=orientation.y;
    car.roll=orientation.z;
    car.pitch=orientation.x;
    const center=body.translation();
    car.lift=center.y-height;
    const v=body.linvel();
    if(!accelerating && Math.hypot(v.x,v.z)<.095){
      v.x=v.z=0;
      body.setLinvel(v,true);
      body.setAngvel({x:0,y:0,z:0},true);
    }
    car.speed=-v.x*Math.sin(car.yaw)-v.z*Math.cos(car.yaw);
    car.distance+=car.speed*dt;
    updateInstruments(car,dt,accelerating);
    // Include contact corrections and CCD displacement in the rendered position.
    return {x:(center.x-previous.x)/dt,z:(center.z-previous.z)/dt,impact};
  }
  function stop(position){
    if(position)body.setTranslation({x:position.x,y:height,z:position.z},true);
    body.setLinvel({x:0,y:0,z:0},true);
    body.setAngvel({x:0,y:0,z:0},true);
  }
  return {step,stop,dispose(){traffic.dispose();world.free();}};
}
