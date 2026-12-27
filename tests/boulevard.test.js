import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/skolkovo.json' with { type:'json' };
import { fleet, carSpec } from '../src/fleet.js';
import { createFleet } from '../src/vehicles.js';
import { newCar, stepCar } from '../src/driving.js';
import { boulevardRoute, cruiseController } from '../src/boulevard.js';
import { covers } from '../src/world.js';
import { places } from '../src/places.js';
import { Box3 } from 'three';

test('all named locations have a clear pedestrian start',()=>{
  for(const {id} of places){
    const {spawn} = data.places[id];
    for(const building of data.areas.building) {
      if (!building.base) assert.ok(!covers(building,...spawn),id+' intersects '+building.address);
    }
    assert.ok(!data.areas.water.some(water=>covers(water,...spawn)),id+' in water');
  }
  assert.equal(data.areas.building.filter(b=>b.style==='innovation').length,24);
  assert.ok(data.rail.some(line=>line.some(([x,z])=>Math.hypot(x+782,z+403)<14)));
});

test('the garage uses the selected body, wheelbase and running gear',()=>{
  const make=createFleet(null,false);
  assert.ok(!fleet.some(spec=>carSpec(spec.id)!==spec));
  assert.equal(carSpec('unknown'),fleet[0]);
  for(const spec of fleet){
    const model=make(spec);
    const {wheels,blinkers}=model.userData;
    assert.equal(wheels.length,4);
    assert.equal(blinkers.length,2);
    assert.equal(wheels[2].position.z-wheels[0].position.z,spec.base);
    const bounds=new Box3().setFromObject(model);
    assert.ok(Math.abs(bounds.max.y-spec.height)<.07,spec.id+' roof');
    assert.ok(Math.abs(bounds.min.y)<.02,spec.id+' tyres');
    assert.ok(!wheels.includes(make(spec).userData.wheels[0]));
  }
});

for(const spec of fleet) test('complete the boulevard and stop near the gymnasium in '+spec.name,()=>{
  const route=boulevardRoute(data.roads);
  assert.ok(route.length>950);
  const control=cruiseController(route);
  const user={x:route[0][0],z:route[0][1]},car=newCar(spec);
  car.yaw=Math.atan2(user.x-route[1][0],user.z-route[1][1]);
  for(let i=0;i<150*30;i++){
    const {throttle,steer,brake,done}=control(user,car);
    if(done) break;
    for(let j=0;j<3;j++){
      stepCar(car,1/90,throttle,steer,brake,false,false);
      user.x-=Math.sin(car.yaw)*car.speed/90;
      user.z-=Math.cos(car.yaw)*car.speed/90;
    }
    if(i%10===0)assert.ok(route.some(([x,z])=>(x-user.x)**2+(z-user.z)**2<12),'leaving the carriageway');
  }
  assert.ok(user.z>710 && user.z<745,'missed terminus '+user.z);
  assert.equal(car.speed,0);
});
