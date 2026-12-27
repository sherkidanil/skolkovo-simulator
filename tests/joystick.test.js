import test from 'node:test';
import assert from 'node:assert/strict';
import { joystickAxes } from '../src/joystick.js';

test('the joystick ignores drift and applies proportional throttle and steering',()=>{
  const stick=(x,y)=>joystickAxes(x,y,40);
  assert.equal(stick(4,4).forward,0);
  assert.equal(stick(4,4).right,0);
  assert.equal(stick(3,-42).right,0);
  assert.equal(stick(0,-65).forward,1);
  assert.equal(stick(0,60).forward,-1);
  assert.equal(stick(-65,0).right,-1);
  assert.ok(stick(0,-22).forward>.3 && stick(0,-22).forward<.6);
  const diagonal=stick(90,-90);
  assert.ok(diagonal.forward>.5 && diagonal.right>.5);
  assert.ok(Math.hypot(diagonal.x,diagonal.y)<=1.00001);
  assert.ok(Math.hypot(diagonal.forward,diagonal.right)<=1);
});
