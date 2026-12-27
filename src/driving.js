import { fleet } from './fleet.js';
export function newCar(spec = fleet[0]) {
  return { spec, yaw: 0, speed: 0, steering: 0, look: 0, tilt: 0, roll: 0, pitch: 0, signal: 0,
    signalArmed: false, blink: false, gear: 1, rpm: 850, distance: 0, exterior: false };
}

export const approach = (value, target, step) => value + Math.sign(target - value) * Math.min(step, Math.abs(target - value));

// Bicycle model. Speed in m/s, wheelbase in metres, positive steering to the right.
export function stepCar(car, dt, throttle, steer, handbrake, loose, wet) {
  const speed = Math.abs(car.speed);
  const grip = (loose ? .62 : 1) * (wet ? .77 : 1);
  const braking = throttle * car.speed < 0;
  const initial = car.speed;
  if (handbrake || braking) car.speed = approach(initial, 0, dt * grip * (handbrake ? 10 : 8.4 * Math.abs(throttle)));
  else if (throttle) {
    const acceleration = throttle > 0 ? car.spec.acceleration : 3;
    car.speed += throttle * acceleration * grip * Math.max(0, 1 - speed / (throttle > 0 ? car.spec.top : 8)) * dt;
  } else car.speed = approach(initial, 0, dt * (.48 + .0025 * speed * speed));
  if (loose) car.speed = approach(car.speed, 0, speed * .34 * dt);

  car.steering = approach(car.steering, steer, dt * (steer ? 2.15 : 3.25));
  const angle = car.steering * car.spec.wheel / (1 + .017 * speed * speed);
  const turn = car.speed * Math.tan(angle) / car.spec.base * (handbrake ? 1.35 : grip);
  car.yaw -= turn * dt;
  car.distance += car.speed * dt;
  const damping = 1 - Math.exp(-dt * 6);
  car.roll += (turn * car.speed * .004 - car.roll) * damping;
  car.pitch += ((car.speed - initial) / dt * .0028 - car.pitch) * damping;
  updateInstruments(car, dt, throttle && !braking && !handbrake);
}

export function updateInstruments(car, dt, accelerating) {
  const speed=Math.abs(car.speed);
  const damping=1-Math.exp(-dt*6);
  car.gear = car.speed < -.02 ? -1 : Math.min(6, 1 + Math.floor(speed / 6.8));
  const rpm = 850 + speed * 420 / Math.max(1, car.gear * .83) + (accelerating ? 540 : 0);
  car.rpm += (rpm - car.rpm) * damping;
  if (car.signal && car.signal * car.steering > .46) car.signalArmed = true;
  if (car.signalArmed && Math.abs(car.steering) < .08) {
    car.signal = 0;
    car.signalArmed = false;
  }
}
