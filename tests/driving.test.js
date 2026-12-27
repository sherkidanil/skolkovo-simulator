import test from 'node:test';
import assert from 'node:assert/strict';
import { newCar, stepCar } from '../src/driving.js';

function simulate(seconds, throttle, steer = 0, brake = false, fps = 60, car = newCar()) {
  for (let i = 0; i < seconds * fps; i++) stepCar(car, 1 / fps, throttle, steer, brake, false, false);
  return car;
}
test('steering at rest, in motion and in reverse', () => {
  assert.equal(simulate(1, 0, 1).yaw, 0);
  assert.ok(simulate(1, 1, 1).yaw < 0);
  assert.ok(simulate(1, -1, 1).yaw > 0);
});
test('coasting, handbrake and reverse', () => {
  const car = simulate(3, 1);
  const speed = car.speed;
  simulate(1, 0, 0, false, 60, car);
  assert.ok(car.speed < speed && car.speed > .7 * speed);
  simulate(2, 1, 0, true, 60, car);
  assert.equal(car.speed, 0);
  assert.ok(simulate(1, -1, 0, false, 60, car).speed < 0);
});
test('consistent handling at 30 and 120 fps', () => {
  const a = simulate(3, 1, 1, false, 30), b = simulate(3, 1, 1, false, 120);
  assert.ok(Math.abs(a.yaw - b.yaw) < .04);
  assert.ok(Math.abs(a.speed - b.speed) < .1);
});
test('the turn signal cancels only after turning toward it and straightening out', () => {
  const car = newCar();
  car.signal = -1;
  simulate(1, 1, 1, false, 60, car);
  simulate(1, 1, 0, false, 60, car);
  assert.equal(car.signal, -1);
  simulate(1, 1, -1, false, 60, car);
  simulate(1, 1, 0, false, 60, car);
  assert.equal(car.signal, 0);
});
test('longer braking distance in rain and slower acceleration off-road', () => {
  const dry = newCar(), wet = newCar(), dirt = newCar();
  for (let i = 0; i < 120; i++) {
    stepCar(dry, 1/60, 1, 0, false, false, false);
    stepCar(dirt, 1/60, 1, 0, false, true, false);
  }
  assert.ok(dry.speed > dirt.speed);
  wet.speed = dry.speed;
  stepCar(dry, .1, -1, 0, false, false, false);
  stepCar(wet, .1, -1, 0, false, false, true);
  assert.ok(wet.speed > dry.speed);
});
