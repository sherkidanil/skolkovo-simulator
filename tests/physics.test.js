import test from 'node:test';
import assert from 'node:assert/strict';
import { fleet } from '../src/fleet.js';
import { newCar } from '../src/driving.js';
import { initPhysics, vehiclePhysics } from '../src/physics.js';

await initPhysics();

for(const spec of fleet)test('Rapier suspension, acceleration, braking and reverse — '+spec.name,()=>{
  const car=newCar(spec);
  car.yaw=Math.PI/2;
  const simulation=vehiclePhysics(car);
  try {
    for(let i=0;i<180;i++){
      const v=simulation.step(1/90,1,0,false,false,false);
      assert.ok(v.x<0 && Math.abs(v.z)<.01);
      assert.ok(Math.abs(car.lift)<.04 && Math.abs(car.pitch)<.04);
    }
    assert.ok(car.speed>6);
    for(let i=0;i<150;i++)simulation.step(1/90,0,0,true,false,false);
    assert.ok(Math.abs(car.speed)<.01);
    for(let i=0;i<90;i++)simulation.step(1/90,-1,1,false,false,false);
    assert.ok(car.speed<0 && car.gear===-1 && car.yaw>Math.PI/2);
    simulation.stop();
    simulation.step(1/90,0,0,false,false,false);
    assert.ok(Math.abs(car.speed)<.01);
  }finally{simulation.dispose();}
});

test('Rapier right turn and reduced traction in rain',()=>{
  function drive(wet){
    const car=newCar();
    const simulation=vehiclePhysics(car);
    try{
      for(let i=0;i<90;i++)simulation.step(1/90,1,1,false,false,wet);
      return car;
    }finally{simulation.dispose();}
  }
  const dry=drive(false), wet=drive(true);
  assert.ok(dry.yaw<0 && dry.speed>wet.speed);
});
