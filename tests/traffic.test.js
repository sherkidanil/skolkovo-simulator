import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/skolkovo.json' with {type:'json'};
import { makeActivity } from '../src/activity.js';
import { carSpec, fleet } from '../src/fleet.js';
import { newCar } from '../src/driving.js';
import { initPhysics, vehiclePhysics } from '../src/physics.js';
import { boulevardRoute, cruiseController } from '../src/boulevard.js';

await initPhysics();
const dt=1/90;

function drive({id='m3',offset=0,speed=17,otherSpeed=0,active=true}={}){
  const car=newCar();
  car.speed=speed;
  const physics=vehiclePhysics(car);
  const entry={spec:carSpec(id),active,target:{x:offset,z:-14,yaw:otherSpeed<0?Math.PI:0,speed:Math.abs(otherSpeed)}};
  let peak=0,z=0;
  try{
    for(let i=0;i<180;i++){
      entry.target.z=-14-otherSpeed*(i*dt-(entry.delay||0));
      const v=physics.step(dt,0,0,false,false,false,[entry]);
      z+=v.z*dt;
      peak=Math.max(peak,v.impact);
    }
    return {peak,z,car,pose:entry.pose};
  }finally{
    physics.dispose();
    assert.ok(!entry.pose);
  }
}

test('rear impact transfers momentum and depends on the other vehicle mass',()=>{
  const light=drive({id:'classic'}),heavy=drive({id:'g500'});
  assert.ok(light.peak>2 && heavy.peak>light.peak);
  assert.ok(light.car.speed>heavy.car.speed);
  assert.ok(light.pose.z<heavy.pose.z && heavy.pose.z < -16);
});

test('glancing contact changes heading, a near miss and disabled traffic do not',()=>{
  assert.ok(Math.abs(drive({offset:1.3,speed:21,id:'g500'}).car.yaw)>.05);
  assert.equal(drive({offset:2.2}).peak,0);
  assert.equal(drive({active:false}).peak,0);
});

test('an oncoming vehicle pushes a stopped player and cannot tunnel at high closing speed',()=>{
  const parked=drive({speed:0,otherSpeed:-10});
  assert.ok(parked.z>1 && parked.car.speed<0);
  const fast=drive({speed:42,otherSpeed:-10,id:'g500'});
  assert.ok(fast.peak>10 && fast.z-fast.pose.z>4);
});

test('changing density, spawning inside traffic and leaving range produce no ghost impacts',()=>{
  const physics=vehiclePhysics(newCar());
  const entry={spec:carSpec('mini'),active:true,target:{x:0,z:-1,speed:0,yaw:0}};
  const step=()=>physics.step(dt,0,0,false,false,false,[entry]);
  try{
    assert.equal(step().impact,0);
    assert.ok(entry.blocked);
    entry.target.z=-9;
    step();
    assert.ok(entry.pose && !entry.blocked);
    entry.active=false;
    step();
    assert.ok(!entry.pose);
    entry.active=true;
    entry.target.z=-110;
    step();
    assert.ok(!entry.pose);
  }finally{physics.dispose();}
});

test('traffic start on the actual boulevard reaches the moving MINI and transfers speed',()=>{
  const activity=makeActivity({add(){}},data,true,null);
  const start=activity.trafficStart(),car=newCar(carSpec('x5'));
  car.yaw=start.yaw;
  activity.startTraffic();
  const physics=vehiclePhysics(car,start);
  try{
    let peak=0;
    for(let i=0;i<135;i++){
      activity.prepareTraffic(i/30,car.speed);
      for(let j=0;j<3;j++){
        const v=physics.step(dt,1,0,false,false,false,activity.traffic);
        peak=Math.max(peak,v.impact);
      }
    }
    assert.ok(peak>1);
    assert.ok(activity.traffic.some(entry=>entry.spec.id==='mini' && entry.pose && entry.delay<0));
  }finally{physics.dispose();}
});

test('cruise brakes for a slower vehicle ahead but leaves the adjacent lane alone',()=>{
  const path=boulevardRoute(data.roads);
  const [[x,z],[x2,z2]]=path;
  const car=newCar();
  car.yaw=Math.atan2(x-x2,z-z2);
  car.speed=14;
  const control=cruiseController(path);
  const target={x:x-9*Math.sin(car.yaw),z:z-9*Math.cos(car.yaw),speed:5,yaw:car.yaw};
  const traffic=[{target,active:true,spec:carSpec('mini')}];
  assert.ok(control({x,z},car,traffic).brake);
  target.x+=3*Math.cos(car.yaw);
  target.z-=3*Math.sin(car.yaw);
  assert.ok(control({x,z},car,traffic).throttle);
});

test('boulevard and convoy use the same vehicle specs as the garage',()=>{
  for(const software of [true,false]){
    const {traffic}=makeActivity({add(){}},data,software,null);
    assert.ok(traffic.every(entry=>fleet.includes(entry.spec)));
    assert.deepEqual(new Set(traffic.filter(entry=>entry.boulevard).map(entry=>entry.spec)),new Set(fleet));
  }
});
