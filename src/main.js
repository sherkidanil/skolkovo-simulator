import { bindJoystick } from './joystick.js';
import { stairHeight } from './district.js';
import { boulevardRoute, cruiseController } from './boulevard.js';
import { carSpec } from './fleet.js';
import { setupGarage } from './garage.js';
import { insideCampus, eastGate, center, yard, onIsland } from './campus.js';
import { newCar, stepCar } from './driving.js';
import { makeCockpit } from './cockpit.js';
import './style.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { icon } from './icons.js';
import { places, discoveries, events, modes, times, weather } from './places.js';
import { makeWorld } from './world.js';
import { makeMap } from './map.js';
import { makeActivity } from './activity.js';
import { ambience } from './audio.js';
import { graphicsSections, loadGraphics, makeEffects } from './graphics.js';
import { rendererBackend, renderBudget } from './render-budget.js';
import { loadSurfaces } from './surfaces.js';

const $ = id => document.getElementById(id);
const app = $('app'), viewport = $('viewport'), mount = $('scene'), mapCanvas = $('map');
const search = $('search'), searchResults = $('places'), menu = $('menu'), locationCard = $('location-card');
let lastFrame = performance.now(), fps = 60;
const forward = new T.Vector3(), cameraTarget = new T.Vector3();
const shadowFocus = new T.Vector2(Infinity, Infinity);
const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
const mini = document.createElement('canvas');
mini.className = 'mini-map';
mini.title = 'Открыть карту';
mini.setAttribute('aria-label', 'Мини-карта. Нажмите, чтобы открыть карту');
mini.setAttribute('role', 'button');
mini.tabIndex = 0;
mini.hidden = true;
viewport.append(mini);
const particles = $('particles');
const fx = particles.getContext('2d');
const audio = ambience();
const visual = loadGraphics();
const state = {
  mode: 'overview', time: 'dusk', weather: 'clear', selected: null, menu: false,
  map: false, mapX: 20, mapZ: 40, mapSpan: 1730, clean: false, photo: false,
  quality: 'balanced', performance: false, cinematic: null, tour: null, sound: true, details: false,
  aspect: 'scene', filter: 'none', exposure: 1.10, fov: 63, frozen: false,
};
const user = { x: 0, z: 0, y: 1.7, yaw: 0, pitch: 0, vy: 0, speed: 0, transit: 0, flood: false };
const AREA_TARGET = new T.Vector3(45, 0, 95);
const AREA_CAMERA = new T.Vector3(605, 880, 1030);
let cruise;
let chosen = carSpec('x5');
try { chosen = carSpec(localStorage.getItem('skolkovo-vehicle') || 'x5'); } catch { /* Storage disabled. */ }
let cockpit, car = newCar(chosen);
let physicsModule, createPhysics, physics;
function loadPhysics() {
  physicsModule ??= import('./physics.js').then(async module=>{
    await module.initPhysics();
    createPhysics=module.vehiclePhysics;
  }).catch(error=>{
    console.warn('Rapier unavailable, using kinematic driving',error);
    physicsModule=null;
  });
}
function resetPhysics(){
  physics?.dispose();
  physics=null;
  car.lift=0;
  car.wheelAngle=null;
}
function nearPassage(x,z){
  return x > -551 && x < -435 && Math.abs(z - 288.6 + .088*(x+482)) < 12.5;
}
const keys = new Set();
const stick=bindJoystick($('joystick'));
function resetInput(){
  keys.clear();
  stick.reset();
  pointer=null;
}
let data, scene, world, renderer, camera, orbit, activity, map, miniMap, renderEffects, budget;
let backend = 'unknown';
let lastPins = 0, miniView = null;
const measure = new URLSearchParams(location.search).has('perf');
let toastTimer = 0, total = 0, lastMapDraw = 0, lastSave = 0, lastUI = 0, lastSun = 0;
let travel = null, recording = null, addressRows = [], displayed = [], rangeDirty = true;
let mapDrag = null, mapSpace = null, pointer = null;
const pinById = new Map();

document.querySelectorAll('[data-icon]').forEach(element => { element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon)); });

const saved = (() => {
  try { return JSON.parse(localStorage.getItem('skolkovo-walk-v1') || 'null'); }
  catch { return null; }
})();

function savePosition() {
  if (state.mode === 'overview' || state.cinematic || state.tour) return;
  try {
    localStorage.setItem('skolkovo-walk-v1', JSON.stringify({
      pos: [user.x, user.z], y: user.y, yaw: user.yaw, pitch: user.pitch, mode: state.mode, time: state.time, weather: state.weather,
      transit: user.transit, selected: state.selected?.id,
    }));
  } catch { /* Private browsing can disable storage. */ }
}

function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3300);
}

function animateTo(position, target, duration = .65) {
  travel = { started: total, duration, from: camera.position.clone(), startTarget: orbit.target.clone(), position, target };
}

function overview(target = null, instant = false) {
  resetPhysics();
  activity.stopTraffic();
  state.mode = 'overview'; user.vy = 0;
  orbit.enabled = !state.map && !state.cinematic && !state.tour;
  camera.fov = 49; camera.near = 7; camera.updateProjectionMatrix();
  setSceneWeather();
  const destination = target ? new T.Vector3(target[0], 0, target[1]) : AREA_TARGET.clone();
  const position = target ? destination.clone().add(new T.Vector3(285, 385, 495)) : AREA_CAMERA.clone();
  if (instant) {
    camera.position.copy(position); orbit.target.copy(destination); orbit.update();
  } else animateTo(position, destination);
  renderHud();
}

function setSceneWeather() {
  const focus = state.mode === 'overview' ? orbit.target : user;
  state.frozen = world.appearance(state.time, state.weather, focus, visual);
  shadowFocus.set(focus.x, focus.z);
  renderer.shadowMap.needsUpdate = true;
  particles.hidden = !['rain', 'storm', 'snow', 'aurora'].includes(state.weather);
  user.flood = state.weather === 'flood';
  const dark = ['night', 'white'].includes(state.time) || state.weather === 'aurora';
  if (state.mode === 'skate' && !state.frozen) enter('walk', [user.x, user.z]);
  if (state.mode === 'boat' && state.frozen) enter('skate', [user.x, user.z]);
  if (dark) renderer.toneMappingExposure = state.exposure * .88;
  else renderer.toneMappingExposure = state.exposure;
  rangeDirty = true;
}

function setTime(name) {
  if (!(name in times)) return;
  state.time = name;
  $('time-pick').textContent = times[name][0];
  setSceneWeather();
  updateMenu();
}

function setWeather(name) {
  if (!(name in weather)) return;
  state.weather = name;
  $('weather-pick').textContent = weather[name];
  if (name === 'aurora') setTime('night');
  setSceneWeather();
  updateMenu();
}

function closestOpen(x, z) {
  if (!world.buildingAt(x, z) && !world.waterAt(x, z)) return [x, z];
  for (const distance of [3, 8, 16, 28, 45, 75, 110]) {
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
      const a = x + Math.cos(angle) * distance, b = z + Math.sin(angle) * distance;
      if (!world.buildingAt(a, b) && !world.waterAt(a, b)) return [a, b];
    }
  }
  return state.selected?.spawn || places[0].spawn;
}

function closestPond(x, z) {
  if (world.waterAt(x, z)) return [x, z];
  let best = [54, 143], distance = Math.hypot(x - 54, z - 143);
  for (const area of data.areas.water) {
    const ring = area.ring;
    if (ring.length < 8) continue;
    const a = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const b = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    const d = Math.hypot(a - x, b - z);
    if (d < distance && world.waterAt(a, b)) { best = [a, b]; distance = d; }
  }
  return best;
}

function enter(requestedMode, point, lookAt, keepHeading = false) {
  if (!world) { notify('Для прогулки нужен WebGL. Сейчас доступна карта.'); return; }
  cruise=null;
  let mode = requestedMode;
  const previous = state.mode;
  let [x, z] = point || (previous === 'overview' ? state.selected?.spawn || places[0].spawn : [user.x, user.z]);
  const [minX, minZ, maxX, maxZ] = data.bounds;
  x = T.MathUtils.clamp(x, minX + 20, maxX - 20);
  z = T.MathUtils.clamp(z, minZ + 20, maxZ - 20);
  if (mode === 'skate' && !state.frozen) setTime('frost');
  if (mode === 'boat' && state.frozen) {
    state.time = 'day'; state.weather = 'clear'; setSceneWeather();
  }
  travel = null;
  orbit.enabled = false;
  if (mode === 'walk') [x, z] = closestOpen(x, z);
  if (mode === 'boat' && state.weather !== 'flood' || mode === 'skate') [x, z] = closestPond(x, z);
  const campusDrive = mode === 'car' && (insideCampus(x,z) || point === eastGate || point === places[0].spawn);
  if (campusDrive && !keepHeading && (point === places[0].spawn || world.buildingAt(x,z))) [x,z] = eastGate;
  if (campusDrive && onIsland(x,z)) [x,z] = [317,-277.5];
  const passage = nearPassage(x,z);
  const road = mode === 'car' && !campusDrive ? world.roadAt(x, z, 5.5, !passage, true) : null;
  if (road && !keepHeading) {
    x = road.x + Math.cos(road.yaw) * 1.32;
    z = road.z - Math.sin(road.yaw) * 1.32;
  }
  const buildingHeight = world.buildingAt(x, z, mode === 'roof')?.height || 0;
  user.x = x; user.z = z; user.vy = 0; user.speed = 0;
  const target = lookAt || state.selected?.point;
  if (!keepHeading && target && Math.hypot(x - target[0], z - target[1]) > 2) {
    user.yaw = Math.atan2(x - target[0], z - target[1]);
  }
  if (road && !keepHeading) user.yaw = road.yaw;
  if (campusDrive && !keepHeading && x === eastGate[0]) user.yaw = Math.PI/2;
  if (!keepHeading) user.pitch = mode === 'fly' || mode === 'wing' ? -.37 : -.04;
  if (mode === 'walk' && !keepHeading) {
    if (point === yard) user.pitch = .17;
    else user.pitch = places.find(place => place.spawn === point)?.pitch ?? user.pitch;
  }
  if (['shuttle', 'train'].includes(mode)) user.transit = 0;
  user.y = (mode === 'roof' ? buildingHeight : 0) + (mode === 'fly' ? 130 : mode === 'wing' ? 90 : mode === 'boat' ? 2.7 : 1.68);
  if (mode === 'roof' && !buildingHeight) {
    const [rx, rz] = target || [x, z];
    const roof = world.roofNear(rx, rz, state.selected?.id);
    if (roof) { user.x = roof.x; user.z = roof.z; user.y = roof.height + 1.68; }
    else { mode = 'walk'; user.y = 1.68; notify('Здесь нет крыши. Выберите здание на карте.'); }
  }
  resetPhysics();
  activity.stopTraffic();
  state.mode = mode;
  resetInput();
  if (mode === 'car') {
    loadPhysics();
    activity.changeCar(chosen);
    car = newCar(chosen);
    car.yaw = user.yaw;
    cockpit ||= makeCockpit(scene, renderer, backend === 'software', mini);
  }
  setSceneWeather();
  if (state.map) toggleMap(false);
  camera.fov = mode === 'car' ? 68 : state.fov;
  camera.near = .13;
  camera.updateProjectionMatrix();
  updateUserCamera();
  renderHud();
  mount.focus({ preventScroll: true });
  savePosition();
}

function updateUserCamera() {
  if (state.mode === 'car' && !car.exterior) {
    cockpit.update(car, user, camera, total, ['rain', 'storm'].includes(state.weather), activity.transport.car.userData.body);
    return;
  }
  const yaw = user.yaw + (state.mode === 'car' ? car.look : 0);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  forward.set(-sin * Math.cos(user.pitch), Math.sin(user.pitch), -cos * Math.cos(user.pitch));
  const external = { car: [8.2, 2.4], boat: [5.6, 2.4], shuttle: [11, 4.3], train: [17, 5.4] }[state.mode];
  if (external) {
    camera.position.set(user.x + sin * external[0], user.y + external[1], user.z + cos * external[0]);
    cameraTarget.set(user.x - sin * 15, user.y + Math.tan(user.pitch + (state.mode === 'car' ? car.tilt : 0)) * 9, user.z - cos * 15);
  } else {
    camera.position.set(user.x, user.y, user.z);
    cameraTarget.copy(camera.position).add(forward);
  }
  camera.lookAt(cameraTarget);
}

let lastImpact=-1;
function updateDrive(dt, throttle, steer, handbrake) {
  if(cruise && (throttle || steer || handbrake)) cruise=null;
  const auto=cruise?.(user,car,activity.traffic);
  if(auto){
    throttle=auto.throttle; steer=auto.steer; handbrake=auto.brake;
    if(auto.done){cruise=null;notify('Поездка завершена. Управление у вас.');}
  }
  const road = world.roadAt(user.x, user.z, 3.5);
  const loose = !insideCampus(user.x,user.z) && (!road || road.distance > road.width / 2 + .2);
  const slick = state.frozen || ['rain', 'storm', 'flood'].includes(state.weather);
  if (!pointer) {
    car.look = T.MathUtils.lerp(car.look,auto?.look || 0,1-Math.exp(-dt*4));
    car.tilt *= Math.exp(-dt * 4);
  }
  const [minX, minZ, maxX, maxZ] = data.bounds;
  if(!physics && createPhysics) physics=createPhysics(car,user);
  let impact=0;
  const steps = Math.ceil(dt * 90);
  for (let i = 0; i < steps; i++) {
    const delta=dt/steps;
    const velocity=physics?.step(delta, throttle, steer, handbrake, loose, slick, activity.traffic);
    impact=Math.max(impact,velocity?.impact || 0);
    if(!physics)stepCar(car, delta, throttle, steer, handbrake, loose, slick);
    const dx = -Math.sin(car.yaw), dz = -Math.cos(car.yaw);
    const x=user.x+(velocity?.x ?? dx*car.speed)*delta;
    const z=user.z+(velocity?.z ?? dz*car.speed)*delta;
    const front = Math.sign(car.speed) * (car.spec.length / 2 - .12);
    const side = car.spec.width / 2 - .065;
    const tx = x + dx * front, tz = z + dz * front;
    if (tx < minX || tz < minZ || tx > maxX || tz > maxZ ||
        onIsland(tx,tz) || stairHeight(tx,tz) > .3 ||
        world.buildingAt(tx, tz) || world.buildingAt(tx - dz * side, tz + dx * side) ||
        world.buildingAt(tx + dz * side, tz - dx * side) || (loose && world.waterAt(tx, tz))) {
      physics?.stop(user);
      car.speed = 0; break;
    }
    user.x = x; user.z = z;
  }
  if(impact>.55 && total-lastImpact>.4){
    lastImpact=total;
    audio.play('impact',impact);
    if(cruise){cruise=null;notify('Столкновение. Управление у вас.');renderHud();}
    else if(impact>1.6)notify('Столкновение · изменение скорости ≈ '+Math.round(impact*3.6)+' км/ч');
  }
  car.accelerating=!!throttle && !handbrake && throttle*car.speed>=0;
  car.braking=handbrake || throttle*car.speed<0;
  const blink = car.signal !== 0 && total % .78 < .39;
  if (blink && !car.blink) audio.play('tick');
  car.blink = blink;
  user.speed = car.speed; user.yaw = car.yaw;
  user.pitch = -.12;
  updateUserCamera();
}

function updateMotion(dt) {
  const mode = state.mode;
  if (['train', 'shuttle'].includes(mode)) {
    const track = mode === 'train' ? activity.trainTrack : activity.shuttleTrack;
    const rate = mode === 'train' ? 17 : 10;
    if (stick.forward>=0 && !keys.has('s') && !keys.has('arrowdown')) user.transit = (user.transit + rate / track.getLength() * dt) % 2;
    const direction = user.transit > 1 ? -1 : 1;
    const progress = direction < 0 ? 2 - user.transit : user.transit;
    const position = track.getPoint(progress), tangent = track.getTangent(progress);
    user.x = position.x; user.z = position.z;
    user.yaw = Math.atan2(-tangent.x, -tangent.z) + (direction < 0 ? Math.PI : 0);
    user.speed = rate;
    if (keys.has(' ')) user.pitch = -.32;
    updateUserCamera(); return;
  }
  const up = +(keys.has('w') || keys.has('arrowup'));
  const down = +(keys.has('s') || keys.has('arrowdown'));
  const left = +(keys.has('a') || keys.has('arrowleft'));
  const right = +(keys.has('d') || keys.has('arrowright'));
  const longitudinal = up-down || stick.forward;
  const lateral = right-left || (mode==='car' ? stick.right*(.55+.45*Math.abs(stick.right)) : stick.right);
  const shift = keys.has('shift');
  const jump = keys.has(' ');
  if (mode === 'car') return updateDrive(dt, longitudinal, lateral, jump || shift);
  const speeds = { walk: 4.3, roof: 4.1, skate: 9, fly: 24, wing: 15, boat: 10 };
  const maxSpeed = speeds[mode] * (shift && !['boat', 'fly', 'wing'].includes(mode) ? 1.85 : 1);
  const steer = ['boat', 'skate'].includes(mode);
  const magnitude=Math.hypot(longitudinal,lateral);
  const moveSpeed=maxSpeed/Math.max(1,magnitude);
  if (steer) {
    user.speed = T.MathUtils.lerp(user.speed, longitudinal * maxSpeed, 1 - Math.exp(-dt * (shift ? 10 : 2.5)));
    if (shift) user.speed *= Math.exp(-dt * 8);
    user.yaw -= lateral * dt * (mode === 'skate' ? 1.85 : 1.10);
  } else {
    user.speed = magnitude*moveSpeed;
  }
  const factor = steer ? user.speed : longitudinal * moveSpeed;
  const stride = steer ? 0 : lateral * moveSpeed;
  const [minX, minZ, maxX, maxZ] = data.bounds;
  const x = T.MathUtils.clamp(user.x + (-Math.sin(user.yaw) * factor + Math.cos(user.yaw) * stride) * dt, minX + 16, maxX - 16);
  const z = T.MathUtils.clamp(user.z + (-Math.cos(user.yaw) * factor - Math.sin(user.yaw) * stride) * dt, minZ + 16, maxZ - 16);
  const air = mode === 'fly' || mode === 'wing';
  const boat = mode === 'boat', skate = mode === 'skate';
  const canCross = (a, b) => {
    const building = world.buildingAt(a, b, air || mode === 'roof');
    if (boat || skate) return !building && (user.flood && boat || world.waterAt(a, b));
    if (air || mode === 'roof') return !building || user.y > building.height + 1.3;
    const road = world.roadAt(a, b);
    return !building && (!world.waterAt(a, b) || road && road.distance < Math.max(1, road.width / 2));
  };
  if (canCross(x, z)) { user.x = x; user.z = z; }
  else {
    if (canCross(x, user.z)) user.x = x;
    if (canCross(user.x, z)) user.z = z;
    if (steer) user.speed *= .68;
  }
  if (air) {
    user.y = T.MathUtils.clamp(user.y + ((jump ? 1 : 0) - (shift ? 1 : 0)) * dt * (mode === 'fly' ? 28 : 12) - (mode === 'wing' ? dt * 1.4 : 0), 3, 360);
    if (mode === 'wing' && !longitudinal) {
      const glideX = user.x - Math.sin(user.yaw) * dt * 8;
      const glideZ = user.z - Math.cos(user.yaw) * dt * 8;
      if (glideX > minX + 16 && glideX < maxX - 16 && glideZ > minZ + 16 && glideZ < maxZ - 16 && canCross(glideX, glideZ)) {
        user.x = glideX; user.z = glideZ;
      }
    }
  } else if (!boat && !skate) {
    const ground = (mode === 'roof' ? world.buildingAt(user.x, user.z, true)?.height || 0 : stairHeight(user.x,user.z)) + 1.68;
    if (jump && user.y <= ground + .03 && user.vy <= 0) user.vy = 5.7;
    user.vy -= dt * 14; user.y = Math.max(ground, user.y + user.vy * dt);
    if (user.y <= ground) user.vy = Math.max(0, user.vy);
  }
  updateUserCamera();
}

function selectPlace(place, move = true) {
  if (move) stopSession(false);
  state.selected = place;
  $('location-name').textContent = place.name;
  $('location-type').textContent = place.type;
  $('location-note').textContent = place.note || place.address || 'Отметка на карте';
  $('location-icon').innerHTML = icon(place.icon || 'pin');
  locationCard.hidden = false;
  if (move) {
    if (state.map) {
      state.mapX = place.point[0]; state.mapZ = place.point[1]; rangeDirty = true;
    } else if (renderer && state.mode !== 'overview') {
      enter(state.mode === 'car' ? 'car' : 'walk', place.spawn || place.point, place.point);
    } else if (renderer) overview(place.point);
  }
  renderResults();
  updatePins();
}

function normalize(value) {
  return value.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function renderResults() {
  const value = normalize(search.value);
  const words = value.split(' ').filter(Boolean);
  const visible = place => words.every(word => place.query.includes(word));
  displayed = places.filter(visible);
  if (words.length) displayed.push(...addressRows.filter(visible).slice(0, 14));
  $('result-count').textContent = displayed.length ? displayed.length : '';
  searchResults.replaceChildren();
  if (displayed.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty'; empty.textContent = 'Место или адрес не найден.';
    searchResults.append(empty);
  }
  displayed.forEach(place => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'place';
    button.setAttribute('aria-pressed', String(place.id === state.selected?.id));
    button.innerHTML = `<span class="place-icon">${icon(place.icon || 'pin')}</span><span class="place-text"><strong></strong><small></small></span>${icon('chevron')}`;
    button.querySelector('strong').textContent = place.name;
    button.querySelector('small').textContent = place.type;
    button.addEventListener('click', () => { selectPlace(place); toggleSidebar(false); });
    searchResults.append(button);
  });
}

function setupPins() {
  for (const place of places) {
    const pin = document.createElement('button');
    pin.type = 'button'; pin.className = 'map-pin';
    pin.innerHTML = `<span>${icon(place.icon)}</span>`;
    pin.append(document.createTextNode(place.name));
    pin.title = place.address || place.type;
    pin.addEventListener('click', () => selectPlace(place));
    $('pins').append(pin);
    pinById.set(place.id, pin);
  }
}

const point = new T.Vector3();
const vector = new T.Vector3();
const pinOffset = new T.Vector3();
function updatePins() {
  if (!camera || !renderer) return;
  if (!$('welcome').hidden || state.mode !== 'overview' || state.map || state.photo || state.clean || state.tour || state.cinematic) {
    $('pins').hidden = true;
    return;
  }
  $('pins').hidden = false;
  const width = mount.clientWidth, height = mount.clientHeight, layouts = [];
  camera.updateMatrixWorld();
  camera.getWorldDirection(vector);
  for (const place of places) {
    const pin = pinById.get(place.id);
    const selected = state.selected?.id === place.id;
    if (pin.getAttribute('aria-pressed') !== String(selected)) pin.setAttribute('aria-pressed', String(selected));
    point.set(place.point[0], place.height + 8, place.point[1]);
    const distance = point.distanceTo(camera.position);
    const inFront = vector.dot(pinOffset.copy(point).sub(camera.position)) > 0;
    point.project(camera);
    const x = (point.x + 1) * width / 2, y = (1 - point.y) * height / 2;
    const hidden = !inFront ||
      (state.mode !== 'overview' && (distance < 11 || distance > 240)) ||
      x < 25 || x > width - 25 || y < 62 || y > height - 32;
    layouts.push({ pin, hidden, x, y, selected });
  }
  layouts.sort((a, b) => Number(b.selected) - Number(a.selected));
  const seen = [];
  layouts.forEach(({ pin, hidden, x, y, selected }) => {
    const overlap = seen.some(p => Math.abs(p.x - x) < 88 && Math.abs(p.y - y) < 22);
    const hide = hidden || overlap && !selected;
    if (pin.hidden !== hide) pin.hidden = hide;
    if (!hide) {
      pin.style.left = Math.round(x) + 'px'; pin.style.top = Math.round(y) + 'px';
      seen.push({ x, y });
    }
  });
}

function toggleMap(show = !state.map) {
  resetInput();
  state.map = show;
  if(show)audio.pause();
  if (!renderer) { state.map = true; $('close-map').hidden = true; }
  if (show && renderer) {
    state.mapX = state.mode === 'overview' ? orbit.target.x : user.x;
    state.mapZ = state.mode === 'overview' ? orbit.target.z : user.z;
    state.mapSpan = state.mode === 'overview' ? 1730 : 550;
  }
  if (orbit) orbit.enabled = state.mode === 'overview' && !state.map && !state.cinematic && !state.tour;
  rangeDirty = true; renderHud();
}

function toggleSidebar(show = !app.classList.contains('sidebar-open')) {
  app.classList.toggle('sidebar-open', show);
  search.setAttribute('aria-expanded', String(show));
}

function toggleMenu(show = !state.menu) {
  if(show)stick.reset();
  state.menu = show;
  menu.hidden = !show;
  $('more').setAttribute('aria-expanded', show);
  if (show) updateMenu();
}

function renderHud() {
  const walking = state.mode !== 'overview' && !state.map;
  app.classList.toggle('walking', walking);
  app.classList.toggle('photo', state.photo);
  app.classList.toggle('cinematic', !!state.cinematic);
  app.classList.toggle('clean', state.clean);
  $('clean-exit').hidden = !state.clean;
  $('overview').setAttribute('aria-pressed', String(!walking));
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(state.mode === button.dataset.mode));
  app.classList.toggle('mapping', state.map);
  app.classList.toggle('touring', !!state.tour);
  $('garage-open').hidden = !walking || state.mode !== 'car';
  $('garage-open').textContent = 'Гараж · ' + chosen.name;
  $('car-buttons').hidden = !walking || state.mode !== 'car';
  $('choices').hidden = true;
  $('time-pick').textContent = times[state.time][0];
  $('weather-pick').textContent = weather[state.weather];
  $('map-toggle').setAttribute('aria-pressed', String(state.map));
  $('walk-help').hidden = !walking || !!state.tour;
  const hints = {
    car: 'W газ   S тормоз и задний ход   A/D руль   Пробел ручник   Q/E поворотники   C гудок   V камера   B гараж   Z выйти',
    walk: 'WASD идти   Shift бег   Пробел прыжок   Q бросить   Z машина   F полёт   M карта   H скрыть меню',
    fly: 'WASD полёт   Пробел выше   Shift ниже   G приземлиться',
    wing: 'WASD полёт   Пробел выше   Shift ниже   G приземлиться',
    train: 'S остановка   Мышь обзор   G выйти', shuttle: 'S остановка   Мышь обзор   G выйти',
  };
  $('walk-help').textContent = hints[state.mode] || 'WASD движение   Мышь обзор   G пешком   M карта';
  if(!walking || state.clean || state.photo)stick.reset();
  $('mobile-controls').hidden = !walking;
  const inCar = state.mode === 'car';
  const up = document.querySelector('[data-key=" "]');
  up.textContent = inCar ? 'P' : '+';
  up.setAttribute('aria-label', inCar ? 'Ручник' : 'Прыгнуть или подняться');
  document.querySelector('[data-key="shift"]').hidden = inCar;
  $('mobile-action').setAttribute('aria-label', inCar ? 'Гудок' : 'Действие');
  mini.hidden = !walking || !!state.tour;
  miniView = null;
  $('walk-position').hidden = !walking || !!state.tour;
  if (cockpit) cockpit.shell.visible = state.mode === 'car' && !car.exterior;
  if (walking) updateWalkPosition();
  mapCanvas.hidden = !state.map;
  updateMenu();
  updatePins();
}

function getCoordinates(x, z) {
  const latitude = 55.6965 - z / 111320;
  const longitude = 37.355 + x / (111320 * Math.cos(55.6965 * Math.PI / 180));
  return `${latitude.toFixed(4)}° N  ${longitude.toFixed(4)}° E`;
}

function updateWalkPosition() {
  const label = $('walk-position');
  const street = world.roadAt(user.x, user.z, 0, true);
  const pos = [user.x, user.z];
  const nearest = places.reduce((old, place) => {
    const distance = Math.hypot(place.point[0] - pos[0], place.point[1] - pos[1]);
    return distance < old.distance ? { place, distance } : old;
  }, { place: null, distance: Infinity });
  const block = world.buildingAt(...pos);
  const selected = state.selected;
  const atPlace = state.mode === 'walk' && selected?.spawn && Math.hypot(selected.spawn[0] - user.x, selected.spawn[1] - user.z) < 40;
  label.firstElementChild.textContent = state.mode === 'car' ? (cruise ? 'Автопрогулка · WASD для управления' : car.exterior ? 'Вид сзади' : 'За рулём') : modes[state.mode];
  const courtyard = insideCampus(...pos);
  label.children[1].textContent = nearPassage(...pos) ? 'Улица Зворыкина' : courtyard ? (Math.hypot(pos[0]-294, pos[1]+277)<42 ? 'Центральный двор Сколтеха' : 'Сколтех') : atPlace ? selected.name : street && street.distance < 72 ? street.name : nearest.place.name;
  label.lastElementChild.textContent = state.mode === 'car'
    ? `${car.gear < 0 ? 'R' : 'D' + car.gear}   ·   ${Math.round(Math.abs(user.speed) * 3.6)} км/ч ${car.blink ? (car.signal > 0 ? ' ➜' : ' ⬅') : ''}`
    : (courtyard && 'Восточное кольцо') || (atPlace && (selected.note || selected.address)) || block?.address || (nearest.distance < 115 && nearest.place.address ? nearest.place.address : getCoordinates(...pos));
}

function updatePositionUI() {
  const mode = state.mode;
  const x = state.map ? state.mapX : mode === 'overview' || state.cinematic || state.tour ? orbit.target.x : user.x;
  const z = state.map ? state.mapZ : mode === 'overview' || state.cinematic || state.tour ? orbit.target.z : user.z;
  $('coordinates').textContent = getCoordinates(x, z);
  if (!$('walk-position').hidden) updateWalkPosition();
  const pixelPerMetre = state.map ? Math.min(viewport.clientWidth, viewport.clientHeight) / state.mapSpan :
    mode === 'overview' ? viewport.clientHeight / (Math.max(100, camera.position.distanceTo(orbit.target)) * 1.03) : .97;
  const size = [5, 10, 20, 50, 100, 200, 500, 1000].find(m => m * pixelPerMetre >= 36) || 1000;
  $('scale').firstElementChild.style.width = Math.min(100, Math.round(size * pixelPerMetre)) + 'px';
  $('scale').lastElementChild.textContent = size + ' м';
  $('north').querySelector('svg').style.transform = `rotate(${state.map ? 0 : mode === 'overview' ? -orbit.getAzimuthalAngle() : user.yaw}rad)`;
}

function mapAt(event) {
  const bounds = mapCanvas.getBoundingClientRect();
  return map.unproject(event.clientX - bounds.left, event.clientY - bounds.top);
}

function landOnMap(event) {
  const pos = mapAt(event);
  const [minX, minZ, maxX, maxZ] = data.bounds;
  if (pos[0] < minX || pos[0] > maxX || pos[1] < minZ || pos[1] > maxZ) { notify('Эта точка за пределами карты.'); return; }
  let nearest = places.find(place => Math.hypot(place.point[0] - pos[0], place.point[1] - pos[1]) < Math.max(12, state.mapSpan / 42));
  if (nearest === places[0] && insideCampus(...pos)) {
    nearest = { ...nearest, spawn: yard, point: [289,-306], name: 'Центральный двор Сколтеха' };
  }
  if (!nearest) nearest = { id: 'pin', name: 'Отметка на карте', type: 'Точка', point: pos, spawn: pos, note: getCoordinates(...pos) };
  selectPlace(nearest, false);
  if (renderer) { stopSession(false); enter(state.mode === 'car' ? 'car' : 'walk', nearest.spawn, nearest.point); }
}

function zoomBy(factor) {
  if (state.map || !renderer) {
    state.mapSpan = T.MathUtils.clamp(state.mapSpan * factor, 95, 4000);
    rangeDirty = true; return;
  }
  if (state.mode !== 'overview') {
    state.fov = T.MathUtils.clamp(state.fov * factor, 28, 84);
    camera.fov = state.fov; camera.updateProjectionMatrix(); return;
  }
  travel = null;
  const offset = camera.position.clone().sub(orbit.target);
  offset.setLength(T.MathUtils.clamp(offset.length() * factor, 100, 3000));
  camera.position.copy(orbit.target).add(offset); orbit.update();
}

function cameraNorth() {
  if (state.map) return;
  if (!renderer) return;
  if (state.mode === 'car') return;
  if (state.mode !== 'overview') { user.yaw = 0; return; }
  const offset = camera.position.clone().sub(orbit.target);
  const horizontal = Math.hypot(offset.x, offset.z);
  animateTo(orbit.target.clone().add(new T.Vector3(0, offset.y, horizontal)), orbit.target.clone(), .45);
}

function chip(label, action, value = '', active = false) {
  const button = document.createElement('button');
  button.className = 'chip'; button.type = 'button';
  button.textContent = label;
  if (value) button.dataset[value] = 'true';
  if (active) button.setAttribute('aria-pressed', 'true');
  button.addEventListener('click', action);
  return button;
}

function updateMenu() {
  if (!state.menu) return;
  const holder = $('menu-content'), scroll = menu.scrollTop;
  holder.replaceChildren();
  if (backend === 'software') {
    const note = document.createElement('p');
    note.className = 'renderer-note';
    note.textContent = 'Программный WebGL. Для большей чёткости включите графическое ускорение в браузере.';
    holder.append(note);
  }
  const groups = [];
  const add = (title, buttons) => groups.push([title, buttons]);
  const closeAnd = action => () => { toggleMenu(false); action(); };
  add('Передвижение', Object.entries(modes).map(([key, label]) =>
    chip(label, closeAnd(() => { stopSession(false); enter(key); }), key, key === state.mode)));
  add('Время и сезон', Object.entries(times).map(([key, [label]]) =>
    chip(label, () => setTime(key), key, key === state.time)));
  add('Погода', Object.entries(weather).map(([key, label]) =>
    chip(label, () => setWeather(key), key, key === state.weather)));
  add('События', Object.entries(events).map(([key, label]) => chip(label, closeAnd(() => triggerEvent(key)), key)));
  const actions = [
    chip('Экскурсия', closeAnd(beginTour)), chip('Кино', closeAnd(beginCinema)),
    chip('Фоторежим', closeAnd(() => photo(true))), chip('Карта', closeAnd(() => toggleMap())),
  ];
  if (saved && Array.isArray(saved.pos)) actions.push(chip('Продолжить прогулку', closeAnd(resumePosition)));
  actions.push(chip('Проезд под Технопарком', closeAnd(()=>startPassage())));
  actions.push(chip('Заезд в потоке', closeAnd(startTraffic)));
  actions.push(chip('По Большому бульвару', closeAnd(startBoulevard)));
  actions.push(chip('Заезд в Сколтех', closeAnd(enterCampus)));
  if (state.mode === 'car') actions.push(chip('Вернуться на дорогу', closeAnd(returnToRoad)));
  if(state.mode!=='overview') actions.push(chip('Панорама Яндекса ↗', () => {
    const point=(37.355+user.x/(111320*Math.cos(55.6965*Math.PI/180))).toFixed(6)+','+
      (55.6965-user.z/111320).toFixed(6);
    const dir=camera.getWorldDirection(new T.Vector3());
    const bearing=(T.MathUtils.radToDeg(Math.atan2(dir.x,-dir.z))+360)%360;
    const pitch=T.MathUtils.clamp(T.MathUtils.radToDeg(Math.asin(dir.y)),-25,45);
    const query=new URLSearchParams({ll:point,'panorama[point]':point,
      'panorama[direction]':bearing.toFixed(2)+','+pitch.toFixed(2),'panorama[full]':'true',z:'18'});
    window.open('https://yandex.ru/maps/213/moscow/?'+query,'_blank','noopener,noreferrer');
  }));
  add('Инструменты', actions);
  add('Графика', [
    ...Object.entries({ fast: 'Быстро', balanced: 'Баланс', high: 'Детально' }).map(([key, label]) =>
      chip(label, () => setQuality(key), key, state.quality === key)),
    chip('Показать FPS', () => { state.performance = !state.performance; updateMenu(); }, 'performance', state.performance),
    chip('Скрыть интерфейс', closeAnd(toggleClean), 'clean', state.clean),
    chip('Детальные настройки', () => { state.details = !state.details; updateMenu(); }, 'graphicdetails', state.details),
  ]);
  for (const [title, buttons] of groups) {
    const group = document.createElement('section'), heading = document.createElement('h3'), list = document.createElement('div');
    group.className = 'menu-section'; list.className = 'menu-items';
    heading.textContent = title; list.append(...buttons); group.append(heading, list); holder.append(group);
  }
  if (state.details) {
    const settings = document.createElement('div');
    settings.className = 'graphics-panel';
    for (const [title, controls] of graphicsSections) {
      const group = document.createElement('section'), heading = document.createElement('h3');
      group.className = 'menu-section';
      heading.textContent = title;
      group.append(heading);
      for (const [key, label, values] of controls) {
        const row = Array.isArray(values) ? rangeChoice(key, label, values) : choice(label, values, visual[key], value => setVisual(key, value));
        row.className = 'graphics-row';
        group.append(row);
      }
      settings.append(group);
    }
    settings.append(chip('Сбросить настройки', () => {
      for (const [, controls] of graphicsSections) {
        for (const [key, , , base] of controls) visual[key] = base;
      }
      changeGraphics();
      updateMenu();
    }));
    holder.append(settings);
  }
  menu.scrollTop = scroll;
}

function rangeChoice(key, label, [min, max, step]) {
  const title = document.createElement('label'), input = document.createElement('input'), value = document.createElement('output');
  const text = document.createElement('span');
  title.append(text, input);
  text.append(label, value);
  input.type = 'range'; input.min = min; input.max = max; input.step = step;
  input.value = visual[key]; input.setAttribute('aria-label', label);
  value.value = visual[key];
  input.addEventListener('input', () => { value.value = input.value; setVisual(key, Number(input.value)); });
  return title;
}

function setVisual(key, value) {
  visual[key] = value;
  changeGraphics();
}

function changeGraphics() {
  try { localStorage.setItem('skolkovo-graphics-v1', JSON.stringify(visual)); } catch { /* Defaults remain usable. */ }
  applyGraphics();
}

function colorFilter() {
  const preset = state.photo ? filters[state.filter][1] : 'none';
  const filtersList = [
    preset === 'none' ? '' : preset,
    visual.warmth ? `sepia(${visual.warmth})` : '',
    visual.saturation === 1 ? '' : `saturate(${visual.saturation})`,
    visual.contrast === 1 ? '' : `contrast(${visual.contrast})`,
  ].filter(Boolean);
  return filtersList.join(' ') || 'none';
}

function applyRenderScale() {
  const ratio = budget.ratio(state.quality, visual.resolution, camera.position.y > 155);
  if (ratio !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(ratio);
    resize();
  }
}

function applyGraphics() {
  if (!renderer) return;
  applyRenderScale();
  const simpleShadows = visual.shadow === 'basic' || backend === 'software' && state.quality !== 'high';
  const shadowType = simpleShadows ? T.BasicShadowMap : T.PCFShadowMap;
  const enableShadows = visual.shadow !== 'off' && state.quality !== 'fast' && (backend !== 'software' || state.quality === 'high');
  if (renderer.shadowMap.type !== shadowType || renderer.shadowMap.enabled !== enableShadows) {
    renderer.shadowMap.type = shadowType;
    renderer.shadowMap.enabled = enableShadows;
    renderer.shadowMap.needsUpdate = true;
  }
  camera.far = 8500 * visual.distance;
  camera.updateProjectionMatrix();
  mount.style.filter = colorFilter();
  world.detail(visual);
  activity.detail(visual.crowd);
  setSceneWeather();
}

function setQuality(value) {
  state.quality = value;
  applyGraphics();
  updateMenu();
}

function toggleClean() {
  state.clean = !state.clean;
  renderHud();
  notify(state.clean ? 'Интерфейс скрыт. H — показать.' : 'Интерфейс показан.');
}

function resumePosition() {
  if (!saved || !Array.isArray(saved.pos) || saved.pos.length !== 2 ||
      !saved.pos.every(Number.isFinite) || !(saved.mode in modes)) return;
  const place = places.find(entry => entry.id === saved.selected);
  if (place) selectPlace(place, false);
  if (saved.time in times) setTime(saved.time);
  if (saved.weather in weather) setWeather(saved.weather);
  enter(saved.mode, saved.pos, null, true);
  if (Number.isFinite(saved.y)) user.y = T.MathUtils.clamp(saved.y, 1.68, 360);
  if (Number.isFinite(saved.yaw)) user.yaw = saved.yaw;
  car.yaw = user.yaw;
  if (Number.isFinite(saved.pitch)) user.pitch = T.MathUtils.clamp(saved.pitch, -1.15, 1.15);
  if (Number.isFinite(saved.transit)) user.transit = saved.transit;
  updateUserCamera();
}

function returnToRoad() {
  enter('car', [user.x, user.z]);
  notify('Машина на дороге.');
}

function triggerEvent(type) {
  if (!world) return;
  stopSession(false);
  if (type === 'nearby') {
    const origin = state.mode === 'overview' ? orbit.target : user;
    const sorted = discoveries.map(item => {
      const place = places.find(p => p.id === item.place);
      return { ...item, entry: place, distance: Math.hypot(place.point[0] - origin.x, place.point[1] - origin.z) };
    }).sort((a, b) => a.distance - b.distance);
    const discovery = sorted[0];
    selectPlace(discovery.entry);
    notify(`${discovery.title}. ${discovery.note}`);
    return;
  }
  if (type === 'sails' && state.frozen) { setTime('day'); setWeather('clear'); }
  if (type === 'fireworks') { setTime('night'); if (state.weather !== 'clear') setWeather('clear'); audio.play('boom'); }
  const focus = type === 'convoy' ? places[3] : places[4];
  selectPlace(focus, false);
  if (state.map) toggleMap(false);
  const target = type === 'convoy' ? focus.point : [56, 145];
  overview(target);
  activity.event(type, total);
  notify(events[type]);
}

function action() {
  if (state.mode === 'overview' || state.map || state.tour || state.cinematic) return;
  if (['car', 'boat', 'train', 'shuttle'].includes(state.mode)) audio.play('horn');
  else {
    activity.ball(camera.position, forward, state.frozen);
    audio.play('step');
  }
}

function stopSession(restore = true) {
  if (!state.cinematic && !state.tour) return;
  if (recording) finishRecording();
  state.cinematic = null; state.tour = null;
  $('session-bar').hidden = true;
  if (restore) overview();
  else renderHud();
}

const sessionBar = $('session-bar');
function cameraAround(place, angle, radius, height) {
  const target = new T.Vector3(place.point[0], place.height * .34, place.point[1]);
  camera.position.set(target.x + Math.cos(angle) * radius, target.y + height, target.z + Math.sin(angle) * radius);
  camera.lookAt(target);
  orbit.target.copy(target);
}

function updateTourBar() {
  const { step } = state.tour;
  const place = places[step];
  sessionBar.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = `${step + 1} / ${places.length} · ${place.name}`;
  const previous = chip('Назад', () => tourStep(step - 1));
  previous.disabled = step === 0;
  sessionBar.append(title, previous,
    chip(step === places.length - 1 ? 'Сначала' : 'Дальше', () => tourStep((step + 1) % places.length)),
    chip('Гулять отсюда', () => { stopSession(false); enter('walk', place.spawn, place.point); }),
    chip('Закрыть', () => stopSession()));
  sessionBar.hidden = false;
}

function tourStep(step) {
  state.tour = { step, since: total };
  selectPlace(places[step], false);
  updateTourBar();
}

function beginTour() {
  if (state.map) toggleMap(false);
  photo(false);
  stopSession(false);
  resetPhysics();activity.stopTraffic();
  state.mode = 'overview'; orbit.enabled = false; travel = null;
  camera.fov = 52; camera.near = 3; camera.updateProjectionMatrix();
  tourStep(0); renderHud();
}

const shots = [
  { id: 'skoltech', angle: .85, radius: 270, height: 154, time: 'dawn' },
  { id: 'hypercube', angle: .21, radius: 115, height: 33, time: 'day' },
  { id: 'park', angle: 1.70, radius: 210, height: 86, time: 'day' },
  { id: 'technopark', angle: .74, radius: 245, height: 58, time: 'dusk' },
  { id: 'matrex', angle: -.3, radius: 126, height: 47, time: 'night' },
];

function updateCinemaBar() {
  const cinema = state.cinematic;
  const title = document.createElement('strong');
  title.textContent = cinema.ended ? 'Сколково · фильм' : `${cinema.step + 1} / ${shots.length} · ${places.find(p => p.id === shots[cinema.step].id).name}`;
  sessionBar.replaceChildren(title);
  if (recording) {
    sessionBar.append(chip('Остановить запись', finishRecording));
  } else {
    sessionBar.append(
      chip(cinema.ended ? 'Ещё раз' : cinema.paused ? 'Продолжить' : 'Пауза', () => {
        if (cinema.ended) beginCinema();
        else { cinema.paused = !cinema.paused; updateCinemaBar(); }
      }),
      chip('16:9 видео', () => startRecording('16:9')),
      chip('9:16 видео', () => startRecording('9:16')),
    );
  }
  sessionBar.append(chip('Гулять отсюда', () => {
    const place = places.find(p => p.id === shots[cinema.step].id);
    stopSession(false); selectPlace(place, false); enter('walk', place.spawn, place.point);
  }), chip('Выйти', () => stopSession()));
  sessionBar.hidden = false;
}

function beginCinema() {
  if (recording) finishRecording();
  if (state.map) toggleMap(false);
  photo(false); stopSession(false);
  resetPhysics();activity.stopTraffic();
  state.mode = 'overview'; state.cinematic = { step: 0, elapsed: 0, paused: false, ended: false };
  orbit.enabled = false; travel = null;
  camera.fov = 47; camera.near = 3; camera.updateProjectionMatrix();
  setTime(shots[0].time);
  setWeather('clear');
  renderHud(); updateCinemaBar();
}

function updateSession(dt) {
  if (state.tour) {
    const { step, since } = state.tour, place = places[step];
    cameraAround(place, .60 + (total - since) * .12, place.id === 'skoltech' ? 272 : place.id === 'park' ? 150 : 136, place.id === 'skoltech' ? 198 : 38 + place.height * .55);
    if (total - since > 17 && step < places.length - 1) tourStep(step + 1);
  }
  if (state.cinematic) {
    const cine = state.cinematic;
    if (!cine.paused && !cine.ended) cine.elapsed += dt;
    const step = Math.min(shots.length - 1, Math.floor(cine.elapsed / 6));
    if (step !== cine.step) { cine.step = step; setTime(shots[step].time); updateCinemaBar(); }
    const shot = shots[step], place = places.find(p => p.id === shot.id);
    const progress = Math.min(1, (cine.elapsed - step * 6) / 6);
    cameraAround(place, shot.angle + progress * .60, shot.radius * (1 - progress * .20), shot.height - progress * 8);
    if (!cine.ended && cine.elapsed >= shots.length * 6) {
      cine.ended = true;
      if (recording) finishRecording();
      updateCinemaBar();
    }
  }
}

function photo(show) {
  if (show && state.map) toggleMap(false);
  if (show) stopSession(false);
  state.photo = show;
  if (show) renderPhotoBar();
  mount.style.filter = colorFilter();
  $('photo-bar').hidden = !show;
  drawPhotoGuide();
  renderHud();
}

function choice(label, values, selected, change) {
  const parent = document.createElement('label'), select = document.createElement('select');
  parent.append(document.createTextNode(label), select);
  for (const [value, title] of Object.entries(values)) {
    const option = document.createElement('option');
    option.value = value; option.textContent = title; select.append(option);
  }
  select.value = selected; select.addEventListener('change', () => change(select.value));
  return parent;
}

const filters = {
  none: ['Обычный', 'none'], monochrome: ['Ч/Б', 'grayscale(1)'], warm: ['Тёплый', 'sepia(.33) saturate(1.11)'],
  cool: ['Холодный', 'saturate(.75) hue-rotate(12deg)'], vivid: ['Яркий', 'saturate(1.40) contrast(1.06)'],
};

function renderPhotoBar() {
  const bar = $('photo-bar');
  const exposure = document.createElement('label'), slider = document.createElement('input');
  exposure.append('Экспозиция', slider);
  slider.type = 'range'; slider.min = '.5'; slider.max = '1.7'; slider.step = '.05'; slider.value = state.exposure;
  slider.addEventListener('input', () => { state.exposure = Number(slider.value); setSceneWeather(); });
  const angle = document.createElement('label'), lens = document.createElement('input');
  angle.append('Угол обзора', lens);
  lens.type = 'range'; lens.min = '28'; lens.max = '84'; lens.step = '1'; lens.value = camera.fov;
  lens.addEventListener('input', () => { state.fov = Number(lens.value); camera.fov = state.fov; camera.updateProjectionMatrix(); });
  bar.replaceChildren(
    choice('Кадр', { scene: 'Как на экране', '16:9': '16:9', '9:16': '9:16', '1:1': '1:1', '4:3': '4:3', '4:5': '4:5' }, state.aspect, value => { state.aspect = value; drawPhotoGuide(); }),
    choice('Цвет', Object.fromEntries(Object.entries(filters).map(([key, [label]]) => [key, label])), state.filter,
      value => { state.filter = value; mount.style.filter = colorFilter(); }),
    exposure, angle, chip('Свет и цвет', () => { state.details = true; toggleMenu(true); }), chip('Снять PNG', takePhoto), chip('Закрыть', () => photo(false)),
  );
  mount.style.filter = colorFilter();
}

function drawPhotoGuide() {
  const guide = $('photo-guide');
  guide.hidden = !state.photo || state.aspect === 'scene';
  if (guide.hidden) return;
  const [a, b] = state.aspect.split(':').map(Number);
  const width = Math.min(viewport.clientWidth, viewport.clientHeight * a / b);
  guide.style.width = width + 'px';
  guide.style.height = width * b / a + 'px';
}

function outputSize(aspect, longest) {
  const [a, b] = aspect === 'scene' ? [renderer.domElement.width, renderer.domElement.height] : aspect.split(':').map(Number);
  return a >= b ? [longest, Math.round(longest * b / a)] : [Math.round(longest * a / b), longest];
}

function composite(canvas, filter = 'none') {
  const out = canvas.getContext('2d'), source = renderer.domElement;
  const ratio = canvas.width / canvas.height;
  const sw = Math.min(source.width, source.height * ratio), sh = Math.min(source.height, source.width / ratio);
  const sx = (source.width - sw) / 2, sy = (source.height - sh) / 2;
  out.filter = filter;
  out.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  if (!particles.hidden && particles.width) out.drawImage(particles, sx / source.width * particles.width, sy / source.height * particles.height,
    sw / source.width * particles.width, sh / source.height * particles.height, 0, 0, canvas.width, canvas.height);
  out.filter = 'none';
}

function download(blob, filename) {
  if (!blob || !blob.size) { notify('Файл не записался.'); return; }
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function takePhoto() {
  if (!renderer) return;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = outputSize(state.aspect, Math.max(renderer.domElement.width, renderer.domElement.height, 1440));
  const size = renderer.getSize(new T.Vector2());
  const previousRatio = renderer.getPixelRatio();
  const captureRatio = Math.max(previousRatio, canvas.width / size.x, canvas.height / size.y);
  if (captureRatio > previousRatio) renderer.setPixelRatio(captureRatio);
  try {
    renderEffects(visual, total, 0);
    composite(canvas, colorFilter());
  } finally {
    if (captureRatio > previousRatio) renderer.setPixelRatio(previousRatio);
  }
  canvas.toBlob(blob => download(blob, 'skolkovo.png'), 'image/png');
  notify('Снимок готов.');
}

function startRecording(aspect) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    notify('Этот браузер не поддерживает запись видео из 3D-сцены.'); return;
  }
  beginCinema();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = outputSize(aspect, 1280);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
  try {
    const stream = canvas.captureStream(25);
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : {});
    const chunks = [];
    recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      stream.getTracks().forEach(track => track.stop());
      const type = recorder.mimeType || mime || 'video/webm';
      download(new Blob(chunks, { type }), `skolkovo-${aspect.replace(':', 'x')}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
    }, { once: true });
    recorder.start(500); recording = { recorder, canvas }; updateCinemaBar();
  } catch {
    notify('Не удалось запустить запись видео в этом браузере.');
  }
}

function finishRecording() {
  if (!recording) return;
  const active = recording;
  recording = null;
  if (active.recorder.state !== 'inactive') active.recorder.stop();
  if (state.cinematic) updateCinemaBar();
}

const seeds = Array.from({ length: 265 }, () => [Math.random(), Math.random(), Math.random()]);
let flashAt = 0;
function paintWeather(dt) {
  const w = particles.width, h = particles.height;
  fx.clearRect(0, 0, w, h);
  const name = state.weather;
  if (name === 'aurora') {
    for (let n = 0; n < 5; n++) {
      const gradient = fx.createLinearGradient(0, 0, 0, h * .46);
      gradient.addColorStop(0, '#81f2c600'); gradient.addColorStop(.48, n % 2 ? '#788be94e' : '#70ecbc54');
      gradient.addColorStop(1, '#82edc500');
      fx.strokeStyle = gradient; fx.lineWidth = 18 + n * 16;
      fx.beginPath();
      for (let x = -15; x < w + 25; x += 18) {
        const y = h * (.13 + .035 * n + .09 * Math.sin(x / w * 4.4 + n * .48 + total * .19) + .025 * Math.cos(x / w * 9));
        if (x === -15) fx.moveTo(x, y); else fx.lineTo(x, y);
      }
      fx.stroke();
    }
  }
  if (name === 'rain' || name === 'storm' || name === 'snow') {
    const snow = name === 'snow';
    fx.beginPath();
    fx.strokeStyle = snow ? '#f3f8f4a9' : '#d9e5e39a';
    fx.fillStyle = '#f4f8f4c0';
    fx.lineWidth = name === 'storm' ? 1.3 : .85;
    const limit = state.quality === 'fast' ? 132 : seeds.length;
    for (let i = 0; i < limit; i++) {
      const [a, b, c] = seeds[i];
      const speed = (snow ? 20 + 42 * c : 450 + 370 * c) * total;
      const y = (b * h + speed) % h;
      const x = ((a * w + (snow ? Math.sin(y / 55 + total * .7 + a * 8) * 20 : y * .27)) + w) % w;
      if (snow) { fx.moveTo(x + 1.2, y); fx.arc(x, y, .65 + c * 1.28, 0, Math.PI * 2); }
      else { fx.moveTo(x, y); fx.lineTo(x + c * 4 + 2, y + 8 + c * 13); }
    }
    if (snow) fx.fill(); else fx.stroke();
  }
  if (name === 'storm') {
    if (total > flashAt + 5.7 && Math.random() < dt * .7) { flashAt = total; audio.play('boom'); }
    const age = total - flashAt;
    if (age < .25 && total > 2) { fx.fillStyle = `rgba(241,248,255,${(.25 - age) * .77})`; fx.fillRect(0, 0, w, h); }
  }
}

function resize() {
  const width = mount.clientWidth, height = mount.clientHeight;
  if (!width || !height) return;
  if (particles.width !== width || particles.height !== height) {
    particles.width = width; particles.height = height;
  }
  miniView = null;
  if (renderer) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  drawPhotoGuide();
  rangeDirty = true;
}

function updateMap() {
  if (state.map && rangeDirty) {
    map.draw(state.mapX, state.mapZ, state.mapSpan, state.mode === 'overview' ? null : user);
    rangeDirty = false;
  }
  if (!state.map && !mini.hidden && total - lastMapDraw > .16 &&
      (!miniView || Math.hypot(user.x - miniView.x, user.z - miniView.z) > 1.8 ||
        Math.abs(user.yaw - miniView.yaw) > .09)) {
    miniMap.draw(user.x, user.z, 200, user, true);
    miniView = { x: user.x, z: user.z, yaw: user.yaw };
    lastMapDraw = total;
  }
}

function animate() {
  if ($('garage').open) { lastFrame=performance.now(); requestAnimationFrame(animate); return; }
  const now = performance.now(), cap = Number(visual.fps);
  if (cap && now - lastFrame < 1000 / cap - 1) { requestAnimationFrame(animate); return; }
  const frame = Math.max(.001, (now - lastFrame) / 1000);
  lastFrame = now;
  fps = T.MathUtils.lerp(fps, 1 / frame, .12);
  const dt = Math.min(.09, frame);
  if(!state.map){
    total+=dt;
    activity.prepareTraffic(total,user.speed);
  }
  if (!$('welcome').hidden) {
    const a = .27 + Math.sin(total * .046) * .21;
    camera.position.set(285 + Math.cos(a) * 299, 98, -202 + Math.sin(a) * 299);
    camera.lookAt(216, 35, -182);
  } else if (!state.map && (state.cinematic || state.tour)) updateSession(dt);
  else if (!state.map && state.mode !== 'overview') updateMotion(dt);
  else if (travel && !state.map) {
    const ratio = Math.min(1, (total - travel.started) / travel.duration);
    const eased = ratio * ratio * (3 - 2 * ratio);
    camera.position.lerpVectors(travel.from, travel.position, eased);
    orbit.target.lerpVectors(travel.startTarget, travel.target, eased);
    orbit.update();
    if (ratio >= 1) travel = null;
  } else if (!state.map) orbit.update();

  if (!state.map) {
    activity.update(total, dt, state.mode, user, state.frozen, camera);
    if (cockpit) cockpit.headlights(state.mode === 'car' && (['dusk', 'night', 'winter', 'dawn'].includes(state.time) ||
      ['rain', 'fog', 'storm'].includes(state.weather)), user);
    if (state.mode === 'car') {
      const model = activity.transport.car;
      model.visible = car.exterior;
      model.position.y = .21+(car.lift || 0);
      if (car.exterior) {
        for(const mat of model.userData.brakes || []) mat.emissive.setHex(car.braking?0xff0800:0x350000);
        model.rotation.set(car.pitch*.65,user.yaw,car.roll,'YXZ');
        for(const wheel of model.userData.wheels) {
          wheel.rotation.set(-car.distance/car.spec.radius,wheel.name==='front'?(car.wheelAngle ?? -car.steering*.46):0,0,'YXZ');
        }
      }
      model.userData.blinkers[0].visible = car.blink && car.signal === -1;
      model.userData.blinkers[1].visible = car.blink && car.signal === 1;
    }
    audio.update(state.weather, state.mode, Math.abs(user.speed), Math.abs(user.speed) > .4 && !state.cinematic && !state.tour, car);
    if (total - lastSun > .45) {
      const focus = state.mode === 'overview' ? orbit.target : user;
      if (Math.hypot(focus.x - shadowFocus.x, focus.z - shadowFocus.y) > 65) setSceneWeather();
      lastSun = total;
    }
    if (!particles.hidden) paintWeather(dt);
    world.update(total, camera, backend === 'software' && state.quality !== 'high');
    if (!recording) applyRenderScale();
    renderEffects(visual, total, dt);
    if (recording) composite(recording.canvas, colorFilter());
    if (total - lastPins > .034) { updatePins(); lastPins = total; }
    if (budget.sample(frame, !document.hidden && !state.photo && !recording && state.quality === 'balanced', camera.position.y > 155)) {
      applyRenderScale();
    }
  }
  if (total - lastUI > .2 || rangeDirty) {
    updatePositionUI(); lastUI = total;
    if (measure) {
      const { calls, triangles } = renderer.info.render;
      renderer.domElement.dataset.render = JSON.stringify({ calls, triangles, scale: renderer.getPixelRatio(), backend });
    }
    app.classList.toggle('show-performance', state.performance);
    if (state.performance) {
      const mode = { software: 'CPU', gpu: 'GPU', unknown: 'WebGL' }[backend];
      $('coordinates').textContent += ` · ${Math.round(fps)} FPS · ${mode}`;
    }
  }
  updateMap();
  if (total - lastSave > 1.8) { lastSave = total; savePosition(); }
  requestAnimationFrame(animate);
}

function inputKey(event) {
  return /^Key[A-Z]$/.test(event.code) ? event.code.slice(3).toLowerCase() : event.key.toLowerCase();
}

function driveAction(key) {
  if (key === 'z') enter('walk', [user.x, user.z], null, true);
  if (key === 'c') action();
  if (key === 'q' || key === 'e') {
    const side = key === 'q' ? -1 : 1;
    car.signal = car.signal === side ? 0 : side;
    car.signalArmed = false;
  }
  if (key === 'v') {
    car.exterior = !car.exterior;
    car.look = car.tilt = 0;
    renderHud();
  }
}

function instrumentKeys(event) {
  if ($('garage').open) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
    if (event.key === 'Escape') { event.target.blur(); toggleSidebar(false); }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = inputKey(event);
  if (!$('welcome').hidden && !['tab', 'enter', ' '].includes(key)) {
    dismissWelcome();
    if (key === 'z') return startDrive();
  }
  if (key === 'b' && !event.repeat && !state.map && state.mode==='car') { $('garage-open').click(); return; }
  if (key === 'escape' && !$('choices').hidden) { $('choices').hidden = true; return; }
  if (key === ' ' && event.target instanceof HTMLButtonElement) return;
  if (key === '/' && !event.repeat) {
    event.preventDefault(); toggleSidebar(true); search.focus(); return;
  }
  if (key === 'escape') {
    if (state.clean) toggleClean();
    else if (state.menu) toggleMenu(false);
    else if (state.photo) photo(false);
    else if (state.cinematic || state.tour) stopSession();
    else if (state.map) toggleMap(false);
    else toggleSidebar(false);
    return;
  }
  if ('wasd'.includes(key) && key.length === 1 || ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(key)) {
    if (state.mode !== 'overview' && !state.map) { event.preventDefault(); keys.add(key); }
    return;
  }
  if (event.repeat || !renderer) return;
  if (state.mode === 'car' && !state.map && ['z', 'c', 'q', 'e', 'v'].includes(key)) return driveAction(key);
  const shortcuts = { g: 'walk', b: 'boat', z: 'car', i: 'skate', f: 'fly', k: 'roof', x: 'wing' };
  if (shortcuts[key]) { stopSession(false); enter(shortcuts[key]); return; }
  const actions = {
    m: () => toggleMap(), o: () => toggleMenu(), q: action, j: beginCinema, p: () => photo(!state.photo),
    r: () => setWeather(state.weather === 'rain' ? 'clear' : 'rain'),
    u: () => setWeather(state.weather === 'flood' ? 'clear' : 'flood'),
    t: () => { const names = Object.keys(times); setTime(names[(names.indexOf(state.time) + 1) % names.length]); },
    v: toggleAudio, n: () => triggerEvent('bridge'), y: () => triggerEvent('fireworks'), h: toggleClean,
  };
  if (actions[key]) actions[key]();
}

async function toggleAudio() {
  state.sound = await audio.toggle();
  $('audio').setAttribute('aria-pressed', String(state.sound));
  $('audio').setAttribute('aria-label', state.sound ? 'Выключить звук' : 'Включить звук');
  $('audio').innerHTML = icon(state.sound ? 'sound' : 'mute');
}

function enterCampus() {
  stopSession(false);
  selectPlace(places[0], false);
  enter('car', eastGate, center);
}

function startTraffic(){
  stopSession(false);
  const start=activity.trafficStart();
  enter('car',[start.x,start.z],null,true);
  activity.startTraffic();
  user.yaw=car.yaw=start.yaw;
  car.exterior=true;
  updateUserCamera();
  renderHud();
  notify($('joystick').offsetWidth?'Потяните джойстик вверх, чтобы догнать MINI':'Удерживайте W, чтобы догнать MINI');
}

function startPassage(eastbound=false) {
  stopSession(false);
  enter('car', eastbound?[-531,298.85]:[-443,279.65], null, true);
  user.yaw=car.yaw=eastbound?Math.atan2(-88,9.2):Math.atan2(117,-12.3);
  user.pitch=-.04;
  updateUserCamera();
  savePosition();
}

function startBoulevard() {
  const path=boulevardRoute(data.roads);
  if(!path.length){notify('Маршрут по бульвару недоступен');return;}
  stopSession(false);
  enter('car',path[0],path[1],true);
  user.yaw=car.yaw=Math.atan2(user.x-path[1][0],user.z-path[1][1]);
  cruise=cruiseController(path);
  updateUserCamera();
  renderHud();
}

function startDrive() {
  enter('car', [480, -185]);
}

function dismissWelcome() {
  app.classList.remove('intro');
  $('welcome').hidden = true;
  orbit.enabled = state.mode === 'overview';
}

function bindInput() {
  // Web Audio needs a trusted interaction on browsers with autoplay restrictions.
  const unlock = () => {
    if(state.sound) audio.unlock().then(active=>{
      if(active) for(const type of ['click','keydown','pointerup'])window.removeEventListener(type,unlock,true);
    });
  };
  for(const type of ['click','keydown','pointerup'])window.addEventListener(type,unlock,true);
  search.addEventListener('input', renderResults);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && displayed[0]) { selectPlace(displayed[0]); search.blur(); toggleSidebar(false); }
  });
  search.addEventListener('focus', () => { toggleSidebar(true); toggleMenu(false); });
  search.addEventListener('click', () => toggleSidebar(true));
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#sidebar')) toggleSidebar(false);
    if (!e.target.closest('#choices, [id$="-pick"]')) $('choices').hidden = true;
  });
  const choices = $('choices');
  for (const [id, options, pick] of [['time', times, setTime], ['weather', weather, setWeather], ['event', events, triggerEvent]]) {
    const button = $(id + '-pick');
    button.addEventListener('click', () => {
      if (!choices.hidden && choices.dataset.kind === id) { choices.hidden = true; return; }
      toggleMenu(false);
      choices.dataset.kind = id;
      choices.replaceChildren(...Object.entries(options).map(([k, label]) =>
        chip(Array.isArray(label) ? label[0] : label, () => {
          choices.hidden = true; pick(k); mount.focus({ preventScroll: true });
        }, k, state[id] === k)));
      choices.hidden = false;
      const r = button.getBoundingClientRect();
      choices.style.left = Math.max(8, Math.min(innerWidth - choices.offsetWidth - 8, r.left)) + 'px';
      choices.style.top = r.bottom + 6 + 'px';
    });
  }
  for (const button of document.querySelectorAll('[data-car]')) button.onclick = () => driveAction(button.dataset.car);
  for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => {
    stopSession(false);
    const mode = button.dataset.mode;
    if (mode === 'car' && state.mode === 'car') driveAction('z');
    else if (mode === 'car' && state.mode === 'overview' && state.selected === places[0]) startDrive();
    else enter(mode);
  };
  $('tour').onclick = beginTour; $('cinema').onclick = beginCinema;
  $('snapshot').onclick = () => photo(true);
  $('close-map').onclick = () => { toggleMap(false); mount.focus({ preventScroll: true }); };
  for (const [name, start] of Object.entries({
    car: startDrive, campus: enterCampus, walk: () => enter('walk', places[0].spawn, places[0].point),
    tour: beginTour, cinema: beginCinema, view: () => overview(),
  })) $('start-' + name).onclick = () => { dismissWelcome(); start(); };
  $('location-action').addEventListener('click', () => { stopSession(false); enter('walk', state.selected?.spawn, state.selected?.point); });
  $('more').addEventListener('click', () => toggleMenu());
  $('menu-close').addEventListener('click', () => toggleMenu(false));
  $('clean-exit').addEventListener('click', toggleClean);
  $('overview').addEventListener('click', () => { if (!renderer) return; stopSession(false); toggleMap(false); overview(); });

  $('map-toggle').addEventListener('click', () => toggleMap());
  $('audio').addEventListener('click', () => { toggleAudio(); mount.focus({ preventScroll: true }); });
  $('zoom-in').addEventListener('click', () => zoomBy(.76));
  $('zoom-out').addEventListener('click', () => zoomBy(1.31));
  $('reset').addEventListener('click', () => {
    if (state.map) { state.mapX = 20; state.mapZ = 40; state.mapSpan = 1730; rangeDirty = true; }
    else if (renderer) { stopSession(false); overview(); }
  });
  $('north').addEventListener('click', cameraNorth);
  mini.addEventListener('click', () => toggleMap(true));
  mini.addEventListener('keydown', event => { if (event.key === 'Enter') toggleMap(true); });
  $('mobile-action').addEventListener('click', action);
  for (const button of document.querySelectorAll('[data-key]')) {
    const key = button.dataset.key;
    button.addEventListener('pointerdown', event => { event.preventDefault(); button.setPointerCapture(event.pointerId); keys.add(key); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => keys.delete(key));
  }
  window.addEventListener('keydown', instrumentKeys);
  window.addEventListener('keyup', event => keys.delete(inputKey(event)));
  window.addEventListener('blur', resetInput);
  window.addEventListener('pagehide', savePosition);
  document.addEventListener('visibilitychange', () => { if (document.hidden) {resetInput(); savePosition();} });

  mount.addEventListener('pointerdown', event => {
    if (!renderer) return;
    travel = null;
    if (state.mode === 'overview' || state.tour || state.cinematic) return;
    mount.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  mount.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    const motion = .004 * visual.sensitivity * (event.pointerType === 'touch' && visual.inverted === 'on' ? -1 : 1);
    if (state.mode === 'car') {
      car.look = T.MathUtils.clamp(car.look - (event.clientX - pointer.x) * motion, -1.65, 1.65);
      car.tilt = T.MathUtils.clamp(car.tilt - (event.clientY - pointer.y) * motion, -.5, .5);
      pointer.x = event.clientX; pointer.y = event.clientY;
      return;
    }
    user.yaw -= (event.clientX - pointer.x) * motion;
    user.pitch = T.MathUtils.clamp(user.pitch - (event.clientY - pointer.y) * motion, -1.15, 1.15);
    pointer.x = event.clientX; pointer.y = event.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) mount.addEventListener(type, () => { pointer = null; });
  mount.addEventListener('dblclick', event => {
    if (state.mode !== 'overview' || !renderer || state.cinematic || state.tour) return;
    const rect = mount.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
    const target = ray.ray.intersectPlane(plane, new T.Vector3());
    if (target) enter('walk', [target.x, target.z]);
  });
  mapCanvas.addEventListener('wheel', event => { event.preventDefault(); zoomBy(event.deltaY > 0 ? 1.18 : .85); }, { passive: false });
  mapCanvas.addEventListener('pointerdown', event => {
    if (!map) return;
    mapCanvas.setPointerCapture(event.pointerId);
    mapDrag = { x: event.clientX, y: event.clientY, moved: false };
    mapSpace = [state.mapX, state.mapZ];
  });
  mapCanvas.addEventListener('pointermove', event => {
    if (!mapDrag) return;
    if (Math.hypot(event.clientX - mapDrag.x, event.clientY - mapDrag.y) > 5) mapDrag.moved = true;
    if (!mapDrag.moved) return;
    const scale = state.mapSpan / Math.min(mapCanvas.clientWidth, mapCanvas.clientHeight);
    state.mapX = mapSpace[0] - (event.clientX - mapDrag.x) * scale;
    state.mapZ = mapSpace[1] - (event.clientY - mapDrag.y) * scale;
    rangeDirty = true;
  });
  mapCanvas.addEventListener('pointerup', event => {
    if (mapDrag && !mapDrag.moved) landOnMap(event);
    mapDrag = null;
  });
  mapCanvas.addEventListener('pointercancel', () => { mapDrag = null; });
  mapCanvas.addEventListener('keydown', event => {
    const offset = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (!offset) return;
    event.preventDefault(); state.mapX += offset[0] * state.mapSpan / 10; state.mapZ += offset[1] * state.mapSpan / 10; rangeDirty = true;
  });
  viewport.addEventListener('click', event => {
    const path = event.composedPath();
    if (state.menu && !path.includes(menu) && !path.includes($('more'))) toggleMenu(false);
  });
}

async function init() {
  const response = await fetch(new URL('data/skolkovo.json', new URL(import.meta.env.BASE_URL, location.href)));
  if (!response.ok) throw new Error('Файл карты недоступен.');
  data = await response.json();
  places.forEach(place => {
    Object.assign(place, data.places[place.id]);
    place.query = normalize([place.name, place.type, place.address, place.words].filter(Boolean).join(' '));
  });
  addressRows = data.addresses.map(([name, point], i) => ({
    id: `address-${i}`, name, point, spawn: point, type: 'Адрес', query: normalize(name), icon: 'pin',
  }));
  setupPins();
  map = makeMap(mapCanvas, data, places);
  miniMap = makeMap(mini, data, places);
  bindInput();
  selectPlace(places[0], false);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(viewport);
  try {
    // MSAA must be chosen before creating the final context.
    const probe = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
    const antialias = probe && rendererBackend({ getContext: () => probe }) === 'gpu';
    probe?.getExtension('WEBGL_lose_context')?.loseContext();
    renderer = new T.WebGLRenderer({ antialias, alpha: false, powerPreference: 'high-performance' });
  } catch {
    $('load').hidden = true;
    $('more').disabled = true; $('walk').disabled = true; $('overview').disabled = true;
    $('location-action').disabled = true; $('audio').disabled = true;
    toggleMap(true);
    function mapLoop() { updateMap(); requestAnimationFrame(mapLoop); }
    requestAnimationFrame(mapLoop);
    notify('WebGL недоступен. Открыта интерактивная 2D-карта.');
    return;
  }
  backend = rendererBackend(renderer);
  budget = renderBudget(backend);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  mount.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault(); savePosition();
    notify('Графический контекст сбросился. Место прогулки сохранено.');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; notify('Графика восстановлена.'); });
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(49, 1, .11, 8500);
  camera.position.copy(AREA_CAMERA);
  orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.copy(AREA_TARGET);
  orbit.enableDamping = true; orbit.dampingFactor = .10;
  orbit.minDistance = 100; orbit.maxDistance = 3000;
  orbit.minPolarAngle = .08; orbit.maxPolarAngle = 1.42;
  orbit.maxTargetRadius = 1900;
  orbit.addEventListener('start', () => { travel = null; });
  const surfaces = await loadSurfaces(renderer, backend);
  world = makeWorld(scene, data, surfaces, backend);
  activity = makeActivity(scene, data, backend === 'software', world.envMap);
  setupGarage(activity.makeCar, audio, () => chosen, resetInput, (spec,route) => {
    if (spec!==chosen) {
      chosen=spec;
      try { localStorage.setItem('skolkovo-vehicle',chosen.id); } catch { /* Storage disabled. */ }
      activity.changeCar(spec);
      resetPhysics();
      car.spec=spec;
    }
    if (route) {dismissWelcome();startBoulevard();}
    else if (!$('welcome').hidden) { dismissWelcome(); startDrive(); }
    else { updateUserCamera(); renderHud(); }
    mount.focus({preventScroll:true});
  });
  renderEffects = makeEffects(renderer, scene, camera);
  setQuality('balanced'); setSceneWeather();
  overview(null, true);
  resize();
  world.update(0, camera, backend === 'software');
  renderer.render(scene, camera);
  $('load').hidden = true;
  function openRoute() {
    const place=places.find(p=>'#'+p.id===location.hash);
    if (!place && !['#campus','#yard','#drive','#traffic','#boulevard','#passage','#passage-east','#garage'].includes(location.hash)) return false;
    if (location.hash==='#garage') {
      stopSession(false);
      if(state.map) toggleMap(false);
      if(state.photo) photo(false);
      if (state.mode!=='car') {dismissWelcome();startDrive();}
      $('garage-open').click();
      return true;
    }
    if ($('garage').open) $('garage').close();
    dismissWelcome();
    if (state.map) toggleMap(false);
    if (state.photo) photo(false);
    stopSession(false);
    if (place) { selectPlace(place,false); enter('walk',place.spawn,place.point); }
    else if (location.hash === '#passage' || location.hash === '#passage-east') startPassage(location.hash==='#passage-east');
    else if (location.hash === '#traffic') startTraffic();
    else if (location.hash === '#boulevard') startBoulevard();
    else if (location.hash === '#campus') enterCampus();
    else if (location.hash === '#yard') {
      selectPlace(places[0], false);
      enter('walk', yard, [289,-306]);
    } else startDrive();
    return true;
  }
  window.addEventListener('hashchange', openRoute);
  if (!openRoute() && !measure) {
    app.classList.add('intro'); $('welcome').hidden = false;
    orbit.enabled = false; camera.fov = 45; camera.updateProjectionMatrix();
  }
  requestAnimationFrame(animate);
}

init().catch(error => {
  console.error(error);
  $('load').querySelector('b').textContent = 'Не удалось загрузить карту';
  $('load').querySelector('span').textContent = error.message;
});
