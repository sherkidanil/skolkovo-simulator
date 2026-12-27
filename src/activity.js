import { fleet } from './fleet.js';
import { createFleet } from './vehicles.js';
import * as T from 'three';
import { insideCampus } from './campus.js';

const palette = ['#426c63', '#dbb663', '#a26052', '#d9d9c3', '#59687b', '#71845c'];
const carPaint = (color) => new T.MeshStandardMaterial({ color, roughness: .65 });
const lamp = new T.MeshStandardMaterial({ color: '#f6e8c9', emissive: '#f2d599', emissiveIntensity: .55 });
const windowPaint = carPaint('#3c5454');
const tire = carPaint('#323b36');

function box(group, mat, w, h, d, x, y, z) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function vehicle(mode, color) {
  const group = new T.Group();
  const paint = carPaint(color);
  if (mode === 'boat' || mode === 'sail') {
    const hull = new T.Mesh(new T.CylinderGeometry(.95, .55, .50, 6, 1), paint);
    hull.position.y = .30; hull.scale.z = 2.8; group.add(hull);
    box(group, windowPaint, .95, .49, 1.5, 0, .58, .1);
    if (mode === 'sail') {
      box(group, tire, .07, 4.4, .07, 0, 2.2, 0);
      const shape = new T.Shape([new T.Vector2(0, 0), new T.Vector2(0, 4), new T.Vector2(2.8, 0)]);
      const sail = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshStandardMaterial({ color: '#d75d4e', side: T.DoubleSide }));
      sail.position.y = .8; sail.rotation.y = Math.PI / 2; group.add(sail);
    }
    return group;
  }
  const train = mode === 'train', bus = mode === 'shuttle';
  const width = train ? 2.9 : bus ? 2.45 : 1.85;
  const span = train ? 14 : bus ? 7.5 : 4.35;
  const base = train ? 1 : .54;
  box(group, paint, width, train ? .9 : .62, span, 0, base, 0);
  box(group, windowPaint, width * .90, train ? 1.65 : bus ? 1.35 : .64, span * (bus || train ? .94 : .61), 0, base + (train ? 1.20 : bus ? .87 : .60), .2);
  box(group, paint, width * .92, .13, span * (bus || train ? .94 : .60), 0, base + (train ? 2.03 : bus ? 1.56 : .94), .2);
  for (const side of [-1, 1]) {
    box(group, lamp, .30, .18, .12, side * width * .35, base + .15, -span * .50);
    for (const end of [-1, 1]) box(group, tire, .24, .60, .65, side * width * .49, .35, end * span * .32);
  }
  return group;
}

function walker(color) {
  const group = new T.Group();
  const body = carPaint(color), pants = carPaint('#3d4947');
  const skin = carPaint('#be8c6b');
  const torso = new T.Mesh(new T.CapsuleGeometry(.19, .27, 4, 8), body);
  torso.scale.z = .65; torso.position.y = 1.177; group.add(torso);
  const head = new T.Mesh(new T.IcosahedronGeometry(.137, 1), skin);
  head.scale.set(.84, 1.15, .95); head.position.y = 1.61; group.add(head);
  const hair = new T.Mesh(new T.IcosahedronGeometry(.137, 1), carPaint('#483830'));
  hair.scale.set(.91, .73, 1); hair.position.set(0, 1.688, .018); group.add(hair);
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = new T.Group(), arm = new T.Group();
    leg.position.set(side * .098, .92, 0);
    arm.position.set(side * .21, 1.395, 0);
    box(leg, pants, .146, .84, .155, 0, -.41, 0);
    box(leg, tire, .16, .11, .235, 0, -.859, -.037);
    box(arm, body, .11, .49, .132, 0, -.2, 0);
    box(arm, skin, .084, .14, .085, 0, -.503, 0);
    legs.push(leg); arms.push(arm); group.add(leg, arm);
  }
  return { group, legs, arms };
}

function pathCurve(points) {
  const curve = new T.CurvePath();
  for (let i = 1; i < points.length; i++) {
    curve.add(new T.LineCurve3(new T.Vector3(points[i - 1][0], 0, points[i - 1][1]), new T.Vector3(points[i][0], 0, points[i][1])));
  }
  return curve;
}

export function makeActivity(scene, data, software, envMap, selected) {
  const makeCar=createFleet(envMap,software,true);
  const trafficCars=createFleet(null,true);
  const paths = data.roads.filter(([width, line, bridge]) => !bridge && width < 3 && line.length > 3);
  const streets = data.roads.filter(([width, line, bridge]) => !bridge && width >= 4.5 && line.length > 3 && !line.some(([x,z]) => insideCampus(x,z)));
  const center = ([, points]) => points.some(([x, z]) => Math.hypot(x, z) < 750);
  const crowd = paths.filter(center).filter((_, i) => i % 5 === 0).slice(0, 31).map(([, line], i) => {
    const person = walker(palette[i % palette.length]); scene.add(person.group);
    return { ...person, curve: pathCurve(line), bias: i * .193 };
  });
  const traffic = streets.filter(([, , , name]) => name !== 'Большой бульвар').filter(center).filter((_, i) => i % 4 === 0).slice(0, 16).map(([, line], i) => {
    const group = trafficCars(fleet[i%fleet.length]); scene.add(group);
    return { group, spec:fleet[i%fleet.length], curve: pathCurve(line), bias: i * .163 };
  });
  if (!software) {
    for (const [, line] of paths.filter(([, p]) => p.length > 18 && p.some(([x,z]) => Math.hypot(x-365, z+142) < 105))) {
      const curve = pathCurve(line);
      if (curve.getLength() < 290) continue;
      for (let i = 0; i < 12; i++) {
        const person = walker(palette[(i + crowd.length) % palette.length]); scene.add(person.group);
        crowd.push({ ...person, curve, bias: i / 12 + crowd.length * .004 });
      }
    }
  }
  for (const [, line] of streets.filter(([, p, , name]) => name === 'Большой бульвар' && p.length > 10)) {
    const curve = pathCurve(line);
    const count=software?1:4;
    for (let i = 0; i < count; i++) {
      const group = trafficCars(fleet[i]); scene.add(group);
      traffic.push({ group, spec:fleet[i], curve, bias: (i + .19) / count, boulevard: true });
    }
  }
  let currentCar;
  const transport = Object.fromEntries(['boat', 'car', 'shuttle', 'train'].map((type, index) => {
    const group = type === 'car' ? trafficCars(selected) : vehicle(type,palette[index]);
    scene.add(group); group.visible = false;
    return [type, group];
  }));
  const railLine = data.rail
    .filter(line => line.some(([x, z]) => Math.hypot(x + 782, z + 403) < 120))
    .sort((a, b) => pathCurve(b).getLength() - pathCurve(a).getLength())[0];
  const trainTrack = pathCurve(railLine || [[-901,-253],[-782,-403],[-720,-481]]);
  const shuttleTrack = pathCurve([[-429, 420], [-393, 390], [-317, 342], [-215, 285], [-102, 244], [-41, 189], [29, 101], [67, 57], [91, 8], [144, -58], [209, -119], [267, -171]]);
  const scenePoint = new T.Vector3();
  const tangent = new T.Vector3();
  const sails = [vehicle('sail', '#e6d0ae'), vehicle('sail', '#aebdaf')];
  sails.forEach(group => { group.visible = false; scene.add(group); });
  const bridge = new T.Group();
  bridge.position.set(53, .45, 133);
  bridge.rotation.y = .18;
  const bridgeMat = carPaint('#8a7762');
  const decks = [-1, 1].map(sign => {
    const hinge = new T.Group(); hinge.position.z = sign * 13;
    box(hinge, bridgeMat, 3.6, .19, 13, 0, 0, sign * -6.5);
    for (const x of [-1.74, 1.74]) box(hinge, bridgeMat, .06, .65, 13, x, .43, sign * -6.5);
    bridge.add(hinge); return hinge;
  });
  bridge.visible = false; scene.add(bridge);
  const regularCount=traffic.length;
  for(const [i,color] of ['#454e4d','#728b72','#454e4d'].entries()){
    const group=vehicle('car',color);
    scene.add(group);
    traffic.push({group,spec:{length:4.35,width:1.85},convoy:true,curve:shuttleTrack,bias:i*.024});
  }
  // A repeatable rolling start on the straight stretch by Skoltech.
  const lead={bias:0,group:trafficCars(fleet[3]),spec:fleet[3],curve:pathCurve([[592,-237.2],[473.1,-181.9],[397.6,-146.8]]),enabled:false};
  scene.add(lead.group);
  traffic.push(lead);
  for(const entry of traffic){
    entry.target={};
    entry.delay=0;
    entry.group.visible=false;
  }

  let currentEvent = '', eventStart = 0, crowdDensity = 1;
  const fireworks = [];
  const balls = [];
  function firework(x, z) {
    const pieces = 65, points = new Float32Array(pieces * 3), velocities = [];
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(points, 3));
    const particles = new T.Points(geometry, new T.PointsMaterial({ color: palette[Math.floor(Math.random() * palette.length)], size: 2.5, transparent: true }));
    particles.position.set(x, 45 + Math.random() * 36, z);
    for (let i = 0; i < pieces; i++) {
      velocities.push(new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(10 + 13 * Math.random()));
    }
    scene.add(particles); fireworks.push({ particles, velocities, age: 0 });
  }

  function placeOnCurve(group, curve, distance) {
    const phase = distance % 2;
    const t = phase > 1 ? 2 - phase : phase;
    curve.getPoint(t, scenePoint); group.position.copy(scenePoint); group.position.y = .23;
    curve.getTangent(t, tangent);
    group.rotation.y = Math.atan2(-tangent.x, -tangent.z) + (phase > 1 ? Math.PI : 0);
  }

  return {
    traffic,
    trafficStart(){
      placeOnCurve(lead.group,lead.curve,15/lead.curve.getLength());
      lead.group.translateX(1.28);
      return {x:lead.group.position.x,z:lead.group.position.z,yaw:lead.group.rotation.y};
    },
    startTraffic(){
      lead.enabled=true;
      lead.started=null;
      lead.delay=0;
    },
    stopTraffic(){lead.enabled=false;},
    prepareTraffic(t,playerSpeed){
      traffic.forEach((entry,i)=>{
        const {curve,group,convoy,boulevard}=entry;
        const length=curve.getLength();
        let speed=(boulevard?10:6)*Math.min(1,length/40), offset=boulevard?-1.28:1.12;
        let progress=entry.bias+(t-entry.delay)*speed/length;
        entry.active=i<regularCount*crowdDensity;
        if(convoy){
          entry.active=currentEvent==='convoy' && t-eventStart<30;
          progress=entry.bias+(t-eventStart-entry.delay)*.029;
          speed=length*.029;
          offset=0;
        }else if(entry===lead){
          if(lead.enabled && lead.started===null && Math.abs(playerSpeed)>.05)lead.started=t;
          speed=lead.started==null?0:4;
          progress=(35+((t-(lead.started??t))-lead.delay)*speed)/length;
          entry.active=lead.enabled && progress<1;
          offset=1.28;
        }
        if(!entry.active)return;
        entry.lap=boulevard?Math.floor(progress):0;
        placeOnCurve(group,curve,boulevard?progress%1:progress);
        group.translateX(offset);
        Object.assign(entry.target,{x:group.position.x,z:group.position.z,yaw:group.rotation.y,speed});
      });
    },
    shuttleTrack, trainTrack, transport, makeCar,
    changeCar(spec) {
      if(currentCar===spec)return;
      currentCar=spec;
      scene.remove(transport.car);
      transport.car=makeCar(spec);
      transport.car.visible=false;
      scene.add(transport.car);
    },
    firework,
    detail(density) {
      crowdDensity = density;
    },
    ball(origin, direction, snowy) {
      const mesh = new T.Mesh(new T.SphereGeometry(.12, 8, 6), carPaint(snowy ? '#f0f5f4' : '#e4b160'));
      mesh.position.copy(origin).addScaledVector(direction, .55);
      scene.add(mesh); balls.push({ mesh, velocity: direction.clone().multiplyScalar(16).add(new T.Vector3(0, 4, 0)), age: 0 });
    },
    event(type, t) {
      currentEvent = type; eventStart = t;
      if(type==='convoy')for(const entry of traffic)if(entry.convoy)entry.delay=0;
      bridge.visible = type === 'bridge';
      if (type === 'fireworks') firework(72, 148);
    },
    update(t, dt, activeMode, user, frozen, camera) {
      for (const [name, group] of Object.entries(transport)) {
        group.visible = activeMode === name;
        if (!group.visible) continue;
        group.position.set(user.x, activeMode === 'boat' && user.flood ? 1.04 : .19, user.z);
        group.rotation.y = user.yaw;
      }
      const walkerRange = 190 * 190, vehicleRange = 320 * 320;
      crowd.forEach((person, i) => {
        person.group.visible = false;
        if (i >= crowd.length * crowdDensity || camera.position.y > 165) return;
        placeOnCurve(person.group, person.curve, person.bias + t * 1.1 / Math.max(person.curve.getLength(), 20));
        person.group.visible = person.group.position.distanceToSquared(camera.position) < walkerRange;
        if (!person.group.visible) return;
        const stride = Math.sin(t * 5 + person.bias * 18) * .34;
        person.legs[0].rotation.x = person.arms[1].rotation.x = stride;
        person.legs[1].rotation.x = person.arms[0].rotation.x = -stride;
      });
      for(const entry of traffic){
        const {group,active}=entry;
        group.visible=false;
        if(!active || entry.blocked || camera.position.y>225)continue;
        const {x,z,yaw}=entry.pose || entry.target;
        group.position.set(x,.21,z);
        group.rotation.y=yaw;
        group.visible=group.position.distanceToSquared(camera.position)<vehicleRange;
      }
      const elapsed = t - eventStart;
      sails.forEach((group, i) => {
        group.visible = currentEvent === 'sails' && elapsed < 35 && !frozen;
        group.position.set(53 + Math.cos(elapsed * .2 + i * 2) * 13, .20, 143 + Math.sin(elapsed * .2 + i * 2) * 18);
        group.rotation.y = elapsed * .2 + i * 2;
      });
      decks.forEach((deck, i) => { deck.rotation.x = (i ? -1 : 1) * Math.PI * .25 * Math.min(elapsed / 3, 1); });
      if (currentEvent === 'fireworks' && elapsed < 9 && Math.floor(elapsed * 1.7) !== Math.floor((elapsed - dt) * 1.7)) {
        firework(72 + (Math.random() - .5) * 135, 145 + (Math.random() - .5) * 100);
      }
      for (let i = fireworks.length - 1; i >= 0; i--) {
        const { particles, velocities } = fireworks[i];
        const age = fireworks[i].age += dt;
        for (let j = 0; j < velocities.length; j++) {
          const v = velocities[j]; v.y -= dt * 5;
          const p = particles.geometry.attributes.position;
          p.setXYZ(j, p.getX(j) + v.x * dt, p.getY(j) + v.y * dt, p.getZ(j) + v.z * dt);
        }
        particles.geometry.attributes.position.needsUpdate = true;
        particles.material.opacity = Math.max(0, 1 - age * .45);
        if (age > 2.3) { scene.remove(particles); particles.geometry.dispose(); particles.material.dispose(); fireworks.splice(i, 1); }
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i]; ball.age += dt;
        ball.velocity.y -= dt * 12; ball.mesh.position.addScaledVector(ball.velocity, dt);
        if (ball.mesh.position.y < .14) ball.velocity.y = Math.abs(ball.velocity.y) * .39;
        if (ball.age > 2.4) { scene.remove(ball.mesh); ball.mesh.geometry.dispose(); ball.mesh.material.dispose(); balls.splice(i, 1); }
      }
    },
  };
}
