import { district, districtMaterials, modules, districtVolume } from './district.js';
import { landmarks } from './landmarks.js';
import { campus, makeCampus, insideCampus, roofHeight, center, radialDistance } from './campus.js';
import { streets } from './streets.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { times } from './places.js';
import { makeVegetation } from './vegetation.js';
import { fadeTerrainDetail, planarUV, wallMaterials } from './surfaces.js';

export const normalColors = {
  soil: '#96bb77', green: '#99ba71', wood: '#728753', water: '#729795', plaza: '#d6d2bb',
  parking: '#9098a4', pitch: '#5b9673', sand: '#d7c59f', lane: '#aeb7c0', path: '#d7d1be', rail: '#8b8a7d', bark: '#7b6952', tree: '#a4bc7c',
};
const winterColors = {
  soil: '#e3e7e2', green: '#dce6e1', wood: '#bbcfc7', water: '#accacf',
  plaza: '#d6dfdb', lane: '#dce2dd', path: '#d0dad5', bark: '#776e59', tree: '#b7c9bd',
};
const autumnColors = { green: '#b6ab83', wood: '#9d9860', tree: '#c6a361', soil: '#cecab0' };

export function inRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export function covers(area, x, z) {
  return inRing(x, z, area.ring) && !area.holes?.some(ring => inRing(x, z, ring));
}

function extent(ring) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of ring) {
    bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], z);
    bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], z);
  }
  return bounds;
}

function material(color, extra = {}) {
  return new T.MeshStandardMaterial({ color, roughness: 0.92, ...extra });
}

function flatShape(area) {
  const loop = ring => ring.map(([x, z]) => new T.Vector2(x, -z));
  const shape = new T.Shape(loop(area.ring));
  shape.holes = (area.holes || []).map(ring => new T.Path(loop(ring)));
  return shape;
}

function surface(area, height) {
  const geometry = new T.ShapeGeometry(flatShape(area));
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, height, 0);
  return planarUV(geometry, 2.6);
}

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function boundsIndex(items, getBounds) {
  const cells = new Map();
  const size = 72;
  const key = (x, z) => x + ':' + z;
  for (const item of items) {
    const [minX, minZ, maxX, maxZ] = getBounds(item);
    for (let x = Math.floor(minX / size); x <= Math.floor(maxX / size); x++) {
      for (let z = Math.floor(minZ / size); z <= Math.floor(maxZ / size); z++) {
        const slot = key(x, z);
        if (!cells.has(slot)) cells.set(slot, []);
        cells.get(slot).push(item);
      }
    }
  }
  return (x, z) => cells.get(key(Math.floor(x / size), Math.floor(z / size))) || [];
}

function strip(path, width, height) {
  const points = [], indices = [];
  for (let i = 0; i < path.length; i++) {
    const [x, z] = path[i];
    const left = path[Math.max(0, i - 1)], right = path[Math.min(path.length - 1, i + 1)];
    const dx = right[0] - left[0], dz = right[1] - left[1];
    const length = Math.hypot(dx, dz) || 1;
    const a = -dz / length * width / 2, b = dx / length * width / 2;
    points.push(x + a, height, z + b, x - a, height, z - b);
    if (i > 0) {
      const v = i * 2;
      indices.push(v - 2, v, v - 1, v - 1, v, v + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return planarUV(geometry, 2.05);
}

function addDashes(vertices, path, height) {
  const repeat = 9, length = 3.1;
  let distance = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i];
    const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz);
    if (!span) continue;
    const first = Math.floor(distance / repeat) * repeat;
    for (let mark = first; mark < distance + span; mark += repeat) {
      const start = Math.max(0, mark - distance);
      const end = Math.min(span, mark + length - distance);
      if (end - start < .1) continue;
      const sx = ax + dx * start / span, sz = az + dz * start / span;
      const ex = ax + dx * end / span, ez = az + dz * end / span;
      const ox = -dz * .08 / span, oz = dx * .08 / span;
      vertices.push(
        sx + ox, height, sz + oz, ex + ox, height, ez + oz, sx - ox, height, sz - oz,
        sx - ox, height, sz - oz, ex + ox, height, ez + oz, ex - ox, height, ez - oz,
      );
    }
    distance += span;
  }
}

function buildMesh(geometries, mat, scene, cast = false) {
  if (geometries.length === 0) return;
  const combined = mergeGeometries(geometries);
  geometries.forEach(geometry => geometry.dispose());
  const mesh = new T.Mesh(combined, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = cast;
  scene.add(mesh);
}

function meshSection(source, group) {
  const result = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const start = group.start * attribute.itemSize;
    const end = (group.start + group.count) * attribute.itemSize;
    result.setAttribute(name, new T.BufferAttribute(attribute.array.slice(start, end), attribute.itemSize));
  }
  return result;
}

function addBuilding(batches, area, index) {
  const { ring, height, place } = area;
  const group = place || (area.style === 'innovation' ? 'innovation' : area.style === 'modern' ? 'modern' : 'generic' + index % 4);
  const geometry = new T.ExtrudeGeometry(flatShape(area), { depth: height - (area.base || 0), bevelEnabled: false, curveSegments: 1 });
  if (place === 'matrex') {
    const p = geometry.attributes.position;
    const [minX, minZ, maxX, maxZ] = extent(ring);
    const cx = (minX + maxX) / 2, cy = -(minZ + maxZ) / 2;
    for (let i = 0; i < p.count; i++) {
      const scale = 1 - p.getZ(i) / height * 0.53;
      p.setXY(i, cx + (p.getX(i) - cx) * scale, cy + (p.getY(i) - cy) * scale);
    }
    geometry.computeVertexNormals();
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, .06 + (area.base || 0), 0);
  const caps = geometry.groups[0];
  const topCount = caps.count / 2;
  if (area.base) batches.push('roof', planarUV(meshSection(geometry, { start: caps.start, count: topCount }), 5));
  const roof = meshSection(geometry, { start: caps.start + topCount, count: topCount });
  const walls = meshSection(geometry, geometry.groups[1]);
  geometry.dispose();
  const uv = walls.attributes.uv;
  const floorHeight = modules[group]?.[1] || (place === 'hypercube' ? 29/7 : 3.25);
  const bay = modules[group]?.[0] || (place === 'hypercube' ? 3.16 : 3.45);
  const p = walls.attributes.position;
  const floors = Math.max(1, Math.round(height / floorHeight));
  let offset = 0;
  for (let i = 0; i < uv.count; i += 6) {
    const length = Math.hypot(p.getX(i + 1) - p.getX(i), p.getZ(i + 1) - p.getZ(i));
    const bays = Math.max(1, Math.round(length / bay));
    for (let j = 0; j < 6; j++) {
      const end = j === 1 || j === 3 || j === 4;
      uv.setXY(i + j, offset + (end ? bays : 0), (p.getY(i + j) - .06) * floors / height);
    }
    offset += bays;
  }
  batches.push(group, walls);
  batches.push('roof', planarUV(roof, 5));
}

function skyDome(scene, photo) {
  const sky = new T.Mesh(new T.SphereGeometry(6000, 20, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: new T.Color('#7fadb8') }, horizon: { value: new T.Color('#d7e0d2') },
      haze: { value: 0.2 }, skyPhoto: { value: photo }, daylight: { value: 0.0 }, blueSky: { value: 0 },
      sunDirection: { value: new T.Vector3(-.8, .4, .12).normalize() },
      sunColor: { value: new T.Color('#ffe4b9') },
    },
    vertexShader: 'varying vec3 direction; void main(){ direction=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w; }',
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 zenith, horizon, sunDirection, sunColor;
      uniform float haze, daylight, blueSky;
      uniform sampler2D skyPhoto;
      void main() {
        vec3 d = normalize(direction);
        float h = max(d.y, 0.0);
        vec3 color = mix(horizon, zenith, pow(h, .62));
        if (daylight > .0) {
          float azimuth = atan(d.z * sunDirection.x - d.x * sunDirection.z, dot(d.xz, sunDirection.xz));
          vec2 uv = vec2(azimuth * .159155 + .67, asin(clamp(d.y, -.999, .999)) * .31831 + .5);
          vec3 cloudLight = texture2D(skyPhoto, uv).rgb;
          if (blueSky>0.) {
            float cloud = smoothstep(-.15,.12,cloudLight.r-cloudLight.b*.93);
            vec3 clear = mix(vec3(.38,.61,.82),vec3(.022,.139,.39),smoothstep(0.,.53,h));
            vec3 white = vec3(.94,.975,1.) * (.32+cloudLight.g*1.25);
            cloudLight=mix(clear,white,cloud);
          } else cloudLight*=mix(vec3(1.),vec3(1.55,.85,.68),1.-sunDirection.y);
          color = mix(color, cloudLight, daylight * smoothstep(.0, .105, d.y));
        }
        float halo = pow(max(dot(d, sunDirection), 0.0), 18.0);
        float a = clamp(dot(d, sunDirection), 0., 1.);
        color += sunColor * smoothstep(-.02,.05,d.y) * (halo * .33 + pow(a, 250.) * .88 + pow(a, 15500.) * 12.) * (1. - haze);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        gl_FragColor.rgb = mix(horizon, gl_FragColor.rgb, smoothstep(-.015, .06, d.y));
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = 1000;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

export function makeWorld(scene, data, textures, backend) {
  const software = backend === 'software';
  const opaque = software ? T.MeshLambertMaterial : T.MeshStandardMaterial;
  const mats = Object.fromEntries(Object.entries(normalColors).map(([k, color]) => [
    k, k === 'water' ? material(color) : new opaque({ color }),
  ]));
  const sky = skyDome(scene, textures.sky);
  const reflections = software ? null : sky.material.uniforms;
  const facades = { ...wallMaterials(textures.concrete, reflections), ...districtMaterials(reflections) };
  Object.assign(mats, facades, { roof: new opaque({ color: '#aaa99e', map: textures.concrete }) });
  for (const key of ['soil', 'green', 'wood']) mats[key].map = textures.grass;
  for (const key of ['path', 'plaza']) {
    mats[key].map = textures.paving;
    if (!software) {
      mats[key].normalMap = textures['paving-normal'];
      mats[key].normalScale.set(.43, .43);
    }
  }
  mats.lane.map = textures.asphalt;
  mats.parking.map = textures.asphalt;
  if (!software) {
    mats.lane.normalMap = textures['asphalt-normal'];
    mats.lane.normalScale.set(.38, .38);
  }
  const terrainDetail = Object.fromEntries(
    ['soil', 'green', 'wood', 'path', 'plaza', 'lane', 'roof'].map(key => [key, fadeTerrainDetail(mats[key])]),
  );
  if (textures.sky && backend !== 'software') {
    const reflection = textures.sky.clone();
    reflection.mapping = T.EquirectangularReflectionMapping;
    reflection.needsUpdate = true;
    mats.water.envMap = reflection;
    mats.water.envMapIntensity = .52;

  }
  const updateDistrict = district(scene,mats);
  const updateLandmarks = landmarks(scene, mats, reflections);
  mats.water.roughness = 0.35;
  const ripples = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4;
      ripples.set([128 + 18 * Math.cos(x * Math.PI / 4 + y * Math.PI / 8),
        128 + 22 * Math.sin(y * Math.PI / 4 - x * Math.PI / 4), 250, 255], i);
    }
  }
  const waterNormals = new T.DataTexture(ripples, 32, 32);
  waterNormals.wrapS = waterNormals.wrapT = T.RepeatWrapping;
  waterNormals.magFilter = waterNormals.minFilter = T.LinearFilter;
  waterNormals.repeat.set(.10, .12);
  waterNormals.needsUpdate = true;
  mats.water.normalMap = waterNormals;
  mats.water.normalScale.set(.31, .31);
  const groundGeometry = new T.PlaneGeometry(11000, 11000).rotateX(-Math.PI / 2);
  const ground = new T.Mesh(planarUV(groundGeometry, 2.6), mats.soil);
  ground.receiveShadow = true;
  scene.add(ground);

  for (const [x,z,width,depth] of [[353,-38,87,89],[57,-8,68,69],[-461,466,99,337],[-460,643,76,54],[-600,-204,124,97],[-486,157,79,292],[-242,564,88,63],[-559,-221,58,49]]) {
    const paving = new T.PlaneGeometry(width, depth).rotateX(-Math.PI/2);
    if (x<-400 && z>0) paving.rotateY(.058);
    if (x===-600) paving.rotateY(.66);
    paving.translate(x,.166,z);
    buildMesh([planarUV(paving,2.3)],mats.plaza,scene);
  }
  const court = new T.CircleGeometry(147, 128).rotateX(-Math.PI/2);
  court.translate(center[0], .185, center[1]);
  buildMesh([planarUV(court, 2.3)], mats.plaza, scene);
  const layers = [['green', .05], ['wood', .08], ['plaza', .11], ['water', .14], ['parking', .115], ['pitch', .12], ['sand', .105]];
  for (const [kind, height] of layers) {
    buildMesh((data.areas[kind] || []).map(area => surface(area, height)), mats[kind], scene);
  }
  const roadGeometries = { lane: [], path: [], rail: [] };
  const markings = [];
  const segments = [];
  data.roads.forEach(([width, path, bridge, name]) => {
    const courtRoad = path.every(([x,z]) => radialDistance(x,z) < 151);
    const group = width > 3.4 && !courtRoad ? 'lane' : 'path';
    roadGeometries[group].push(strip(path, width, bridge ? .26 : .21));
    if (name && width >= 6 && (!software || name === 'Большой бульвар')) addDashes(markings, path, bridge ? .275 : .225);
    for (let i = 1; i < path.length; i++) segments.push({ a: path[i - 1], b: path[i], width, name });
  });
  data.rail.forEach(path => roadGeometries.rail.push(strip(path, 3.0, .24)));
  Object.entries(roadGeometries).forEach(([key, geometry]) => buildMesh(geometry, mats[key], scene));
  if (markings.length) {
    const mesh = new T.BufferGeometry();
    mesh.setAttribute('position', new T.Float32BufferAttribute(markings, 3));
    mesh.computeVertexNormals();
    buildMesh([mesh], material('#d8d4be', { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), scene);
  }
  const nearRoads = boundsIndex(segments, ({ a, b }) => [
    Math.min(a[0], b[0]) - 20, Math.min(a[1], b[1]) - 20, Math.max(a[0], b[0]) + 20, Math.max(a[1], b[1]) + 20,
  ]);

  const buildings = data.areas.building;
  const buildingBatches = new Map();
  const batches = { push(key, geometry) {
    if (!buildingBatches.has(key)) buildingBatches.set(key, []);
    buildingBatches.get(key).push(geometry);
  } };
  buildings.forEach((area, i) => {
    if (area.place !== 'skoltech') addBuilding(batches, area, i);
  });
  for (const [key, geometries] of buildingBatches) buildMesh(geometries, mats[key], scene, true);

  const nearBuildings = boundsIndex(buildings, area => extent(area.ring));
  const nearWater = boundsIndex(data.areas.water, area => extent(area.ring));
  const buildingAt = (x, z, elevated = false) => {
    if (insideCampus(x,z)) {
      if (elevated && covers(campus.upper,x,z)) return { height: roofHeight(z), place: 'skoltech' };
      if (!elevated && campus.ground.some(area => covers(area,x,z))) return { height: roofHeight(z), place: 'skoltech' };
    }
    return districtVolume(x,z) || nearBuildings(x,z).find(area => area.place !== 'skoltech' && (elevated || !area.base) && covers(area,x,z));
  };
  const waterAt = (x, z) => nearWater(x, z).some(area => covers(area, x, z));
  function roofNear(x, z, landmark = '') {
    const direct = buildingAt(x, z, true);
    if (direct) return { x, z, height: direct.height };
    const area = landmark && buildings.find(building => building.place === landmark);
    if (area) {
      const [a, b, c, d] = extent(area.ring);
      const points = [];
      for (let px = a + 1.5; px < c; px += 3) {
        for (let pz = b + 1.5; pz < d; pz += 3) {
          if (covers(area, px, pz)) points.push({ x: px, z: pz, height: area.place === 'skoltech' ? roofHeight(pz) : area.height, distance: Math.hypot(px - x, pz - z) });
        }
      }
      points.sort((first, second) => first.distance - second.distance);
      if (points.length) return points[0];
    }
    for (const radius of [3, 8, 15, 25, 40]) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const px = x + radius * Math.cos(angle), pz = z + radius * Math.sin(angle);
        const building = buildingAt(px, pz, true);
        if (building) return { x: px, z: pz, height: building.height };
      }
    }
    return null;
  }
  const roadAt = (x, z, minimumWidth = 0, namedOnly = false, global = false) => {
    let nearest = null;
    for (const segment of global ? segments : nearRoads(x, z)) {
      if (segment.width < minimumWidth || namedOnly && !segment.name) continue;
      const { a, b } = segment;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const t = T.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const px = a[0] + dx * t, pz = a[1] + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (!nearest || d < nearest.distance) nearest = { x: px, z: pz, distance: d, width: segment.width, name: segment.name, yaw: Math.atan2(-dx, -dz) };
    }
    return nearest;
  };

  const rand = randomGenerator(1957);
  const trees = [...data.trees];
  for (const kind of ['wood', 'green']) {
    for (const feature of data.areas[kind] || []) {
      const [a, b, c, d] = extent(feature.ring);
      const count = Math.min(480, Math.ceil((c - a) * (d - b) / (kind === 'wood' ? 160 : 650)));
      for (let n = 0; n < count; n++) {
        const x = a + rand() * (c - a), z = b + rand() * (d - b);
        if (insideCampus(x,z) || !covers(feature, x, z) || buildingAt(x, z) || waterAt(x, z)) continue;
        const road = roadAt(x, z);
        if (!road || road.distance > road.width / 2 + 3) trees.push([x, z]);
      }
    }
  }
  const streetDetail = streets(scene, data, { roadAt, waterAt, buildingAt }, trees, rand, software);
  // Keep procedurally planted trees clear of the photographed entrance
  // plazas and the gymnasium. Preserve the individually surveyed trees.
  const forecourts = [[598,-202,579,-242,15],[-474,171,-399,153,10],[-751,-276,-655,-200,20],
    [-560,-219,-522,-175,17],[-462,592,-458,672,27],[-236,563,-286,567,18]];
  for(let i=trees.length-1;i>=data.trees.length;i--) {
    const [x,z]=trees[i];
    if((x>245 && x<480 && z>-205 && z<-85 && !insideCampus(x,z)) ||
      (x<-425 && x>-480 && z>22 && z<615) || forecourts.some(([a,b,c,d,r])=>{
      const t=T.MathUtils.clamp(((x-a)*(c-a)+(z-b)*(d-b))/((c-a)**2+(d-b)**2),0,1);
      return (x-a-t*(c-a))**2+(z-b-t*(d-b))**2<r*r;
    })) trees.splice(i,1);
  }
  const eastRing = makeCampus(scene, mats, textures, reflections, trees);
  const vegetation = makeVegetation(scene, trees, mats.tree, mats.bark, rand);

  const hemi = new T.HemisphereLight('#eaf1f0', '#807758', 2.0);
  const sun = new T.DirectionalLight('#ffeed6', 2.25);
  const shadowSize = backend === 'software' ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -540, right: 540, top: 540, bottom: -540, near: 5, far: 2100 });
  sun.shadow.normalBias = .09;
  sun.shadow.bias = -.00012;
  sun.castShadow = true;
  scene.add(hemi, sun, sun.target);
  const fog = new T.FogExp2('#cbd9d3', .00019);
  scene.fog = fog;

  // Dedicated depth offsets keep overlapping land-use and path geometry stable in the aerial view.
  for (const [key, offset] of Object.entries({ green: 1, wood: 2, plaza: 3, water: 4, path: 5, lane: 6, rail: 7 })) {
    mats[key].polygonOffset = true;
    mats[key].polygonOffsetFactor = -offset;
    mats[key].polygonOffsetUnits = -offset;
  }

  const flood = new T.Mesh(new T.PlaneGeometry(3700, 3250), new T.MeshStandardMaterial({
    color: '#729ca5', roughness: .30, transparent: true, opacity: .68, depthWrite: false,
  }));
  flood.rotation.x = -Math.PI / 2;
  flood.position.y = 1.1;
  flood.visible = false;
  flood.renderOrder = 2;
  scene.add(flood);

  let lightsOn = false;
  function detail(settings) {
    vegetation.detail(settings.trees);
    const waves = { off: 0, light: .31, strong: .85 }[settings.waves];
    mats.water.normalScale.set(waves, waves);
  }

  function update(t, camera, software) {
    updateLandmarks(camera);
    updateDistrict(camera);
    eastRing.update(camera);
    streetDetail(camera, lightsOn);
    vegetation.update(camera, software);
    sky.position.copy(camera.position);
    fog.density = fog.baseDensity * Math.max(.19, 1 / (1 + camera.position.y * .0026));
    waterNormals.offset.set(t * .019 % 1, t * .029 % 1);
  }

  function appearance(time, weather, focus, settings) {
    const [, horizon, light, strength, sunHeight] = times[time];
    const frozen = time === 'winter' || time === 'frost' || weather === 'snow';
    const season = frozen ? winterColors : time === 'autumn' ? autumnColors : {};
    for (const [key, base] of Object.entries(normalColors)) mats[key].color.set(season[key] || base);
    for (const key of ['soil', 'green', 'wood', 'roof']) terrainDetail[key].value = frozen ? .15 : 1;
    const dark = time === 'night' || weather === 'aurora';
    const luminance = time === 'night' ? .32 : time === 'white' || time === 'dusk' || time === 'winter' ? .16 : 0;
    eastRing.light.value = luminance;
    mats.matrex.emissiveIntensity = dark ? 1.35 : time === 'dusk' || time === 'winter' ? .085 : .006;
    for (const k in facades) {
      if (k === 'matrex') continue;
      facades[k].emissive.set('#f0c27e');
      facades[k].emissiveIntensity = luminance * (k === 'hypercube' ? 1.18 : .64);
    }
    const clouds = ['cloud', 'rain', 'snow', 'fog', 'storm'].includes(weather);
    const wet = weather === 'rain' || weather === 'storm' || weather === 'flood';
    if (!software) {
      mats.lane.roughness = wet ? .38 : .92;
      mats.path.roughness = wet ? .48 : .92;
    }
    if (wet) { mats.lane.color.multiplyScalar(.76); mats.path.color.multiplyScalar(.75); }
    lightsOn = dark || time === 'winter';
    const skyColor = weather === 'aurora' ? '#223b52' : weather === 'storm' ? '#61707a' : clouds ? '#bcc7c3' : horizon;
    sky.material.uniforms.horizon.value.set(skyColor);
    sky.material.uniforms.zenith.value.set(dark ? '#172431' : clouds ? '#899b9c' : '#7eabb4');
    const skyUniforms = sky.material.uniforms;
    skyUniforms.haze.value = Math.min(1, (clouds ? .85 : .18) * settings.clouds);
    const golden = time === 'dusk' || time === 'dawn';
    skyUniforms.blueSky.value = !clouds && !golden && textures.sunset ? 1 : 0;
    skyUniforms.skyPhoto.value = (golden || skyUniforms.blueSky.value) && textures.sunset ? textures.sunset : textures.sky;
    skyUniforms.daylight.value = skyUniforms.skyPhoto.value && !dark ? (clouds ? .16 : golden ? .93 : .87) : 0;
    const sunY = golden ? 138 : sunHeight * 950 + 95;
    skyUniforms.sunDirection.value.set(-770, sunY, 125).normalize();
    skyUniforms.sunColor.value.set(light).multiplyScalar(dark ? 0.1 : 1);
    mats.water.envMapIntensity = dark ? .12 : .52;
    fog.color.set(skyColor);
    fog.baseDensity = (weather === 'fog' ? .005 : weather === 'storm' ? .0012 : clouds ? .00145 : golden ? .00136 : .00098) * settings.haze;
    sun.color.set(light);
    sun.intensity = strength * (clouds ? .36 : 1);
    sun.position.set(focus.x - 770, sunY, focus.z + 125);
    const span = focus.y !== undefined && focus.y > 0 && focus.y < 55 ? 158 : 600;
    const camera = sun.shadow.camera;
    if (camera.right !== span) {
      Object.assign(camera, { left: -span, right: span, top: span, bottom: -span });
      camera.updateProjectionMatrix();
    }
    sun.target.position.set(focus.x, 0, focus.z);
    hemi.intensity = (dark ? .63 : clouds ? 1.8 : golden ? 1.62 : 1.83) * settings.ambient;
    hemi.color.set(dark ? '#8da7bd' : golden ? '#c3d1f0' : '#e8eeeb');
    flood.visible = weather === 'flood';
    return frozen;
  }
  return { buildingAt, waterAt, roofNear, roadAt, appearance, detail, update, envMap: mats.water.envMap };
}
