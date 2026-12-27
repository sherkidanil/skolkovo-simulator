import { reflectSky, planarUV } from './surfaces.js';
import { panel, lettering } from './landmarks.js';
import * as T from 'three';
import plan from './campus-plan.json' with { type: 'json' };

export const campus = plan;
export const eastGate = [451, -277.5];
export const yard = [317,-245];
export const island = [294,-277,13.4,23];
// Edge along the pedestrian side of the boulevard, measured in local X/Z.
export const forecourt = [[335,-137],[359,-150],[375,-161],[395,-177],[410,-194],[423,-223],
  [469,-185],[419,-163],[397,-153],[377,-143],[357,-136],[335,-130]];
export const onIsland = (x,z) => ((x-island[0])/island[2])**2 + ((z-island[1])/island[3])**2 < 1;
export const center = [287.5, -277.5];
export const radialDistance = (x, z) => Math.hypot(x - center[0], z - center[1]);
export const insideCampus = (x, z) => radialDistance(x, z) <= 147;

export function roofHeight(z) {
  for (let i = 1; i < plan.folds.length; i++) {
    const [b, high] = plan.folds[i];
    if (z > b) continue;
    const [a, low] = plan.folds[i - 1];
    return low + (high - low) * (z - a) / (b - a);
  }
  return 13.5;
}

const clearance = 5.6;

// Cut the parapet and the top window band at exactly the same creases as the roof.
function splitEdge(a, b) {
  const result = [a];
  for (const [z] of plan.folds) {
    if (z <= Math.min(a[1], b[1]) || z >= Math.max(a[1], b[1])) continue;
    const t = (z - a[1]) / (b[1] - a[1]);
    result.push([a[0] + (b[0] - a[0]) * t, z]);
  }
  if (b[1] < a[1]) return [a, ...result.slice(1).reverse(), b];
  return [...result, b];
}

function facadeMaterial(textures, sky) {
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const light = { value: 0 };
  material.onBeforeCompile = shader => {
    reflectSky(shader,sky,'open * (.77 + seed * .23)');
    shader.uniforms.illumination = light;
    shader.uniforms.grainMap = { value: textures.wood };
    shader.vertexShader = 'attribute vec2 section; varying vec4 wall;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nwall = vec4(uv, section);');
    shader.fragmentShader = 'varying vec4 wall; uniform float illumination; uniform sampler2D grainMap;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        float u = wall.x, h = wall.y;
        float wood = step(.5, wall.z);
        float cap = wall.w - h;
        float window = float((h > .56 && h < 3.48) || (h > 7.0 && h < 9.75) ||
                             (h > 12.4 && cap > 2.25));
        float bay = floor(u / 1.58);
        float seed = fract(sin(bay*37.5 + floor(h/5.8)*23.0)*876.76);
        vec3 glass = mix(vec3(.037,.062,.074),vec3(.16,.245,.30),smoothstep(.2, 8., h));
        glass *= .54 + seed * .72;
        glass *= .44 + .56*step(.05,fract(u/1.58));
        vec3 cladding = mix(vec3(.81,.85,.86),vec3(.67,.46,.295),wood);
        ${!sky ? '' : 'cladding *= .82 + texture2D(grainMap,vec2(u*.43,h*.13)).r * .62;'}
        float spacing = u/.34;
        float slat = 1.-smoothstep(.08,.15,abs(fract(spacing)-.5));
        slat = mix(slat,.23,smoothstep(.25,.9,fwidth(spacing)));
        float open = window * (1.-slat);
        vec3 wallColor = mix(cladding * (.69 + .33*slat),glass,open);
        if (cap < .18) wallColor = vec3(.1,.12,.14);
        if (h < .55) wallColor = vec3(.56,.56,.52);
        diffuseColor.rgb = wallColor;
        totalEmissiveRadiance += open * (vec3(.033,.047,.067) +
          illumination * vec3(1.,.68,.33) * (.10 + .90*step(.79,seed)));
      `);
  };
  return { material, light };
}

export function makeCampus(scene, mats, textures, sky, trees) {
  const software = !sky;
  const group = new T.Group();
  scene.add(group);
  const facade = facadeMaterial(textures, sky);
  const walls = [], uv = [], sections = [], roof = [], soffit = [];
  const details = [], fins = [];
  const part = (x, y, z, w, h, depth, color, yaw = 0, pitch = 0) =>
    details.push({ x, y, z, w, h, depth, color, yaw, pitch });

  function skin(loop, upper, outside) {
    let length = 0;
    for (let i = 0; i < loop.length; i++) {
      const edge = splitEdge(loop[i], loop[(i + 1) % loop.length]);
      for (let j = 1; j < edge.length; j++) {
        const [x,z] = edge[j-1], [bx,bz] = edge[j];
        const span = Math.hypot(bx - x, bz - z);
        if (span < .001) continue;
        const base = upper ? clearance : .12;
        const wood = outside || radialDistance((x+bx)/2, (z+bz)/2) > 123 ||
          Math.min(Math.abs(bx-x),Math.abs(bz-z))/span > .09;
        for (const vertex of [0,1,2,2,1,3]) {
          const end = vertex % 2;
          const px = end ? bx : x, pz = end ? bz : z;
          const top = roofHeight(pz);
          const y = vertex < 2 ? base : upper ? top : clearance;
          walls.push(px, y, pz);
          uv.push(length + span * end, y);
          sections.push(+wood, top);
        }
        if (!software) {
          const yaw = Math.atan2(bx-x,bz-z);
          for (let offset = (Math.ceil(length / .34 - .5) + .5)*.34 - length; offset < span; offset += .34) {
            const px = x + (bx-x)*offset/span, pz = z + (bz-z)*offset/span;
            const bottom = upper ? base : .54;
            const height = (upper ? roofHeight(pz) - .18 : clearance) - bottom;
            fins.push({ x:px, y:bottom + height/2, z:pz, w:.39, h:height, depth:.083,
              color:wood ? '#cca27e' : '#e0e5e7', yaw });
          }
        }
        length += span;
      }
    }
  }
  for (const area of plan.ground) {
    skin(area.ring, false, false);
    for (const hole of area.holes || []) skin(hole, false, false);
  }
  skin(plan.upper.ring, true, true);
  for (const hole of plan.upper.holes) skin(hole, true, false);

  function sheet(area, target, height) {
    const loop = ring => ring.map(([x,z]) => new T.Vector2(x,z));
    const border = loop(area.ring), holes = (area.holes || []).map(loop);
    const faces = T.ShapeUtils.triangulateShape(border, holes);
    const points = border.concat(...holes);
    for (const face of faces) for (const i of face) {
      const {x, y:z} = points[i];
      target.push(x, height(z), z);
    }
  }
  for (const panel of plan.roof) sheet(panel,roof,roofHeight);
  sheet(plan.upper,soffit,()=>clearance);
  function surface(points, mat) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return geometry;
  }
  const wallGeometry = surface(walls,facade.material);
  wallGeometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  wallGeometry.setAttribute('section',new T.Float32BufferAttribute(sections,2));
  const zinc = new T.MeshLambertMaterial({color:'#e6e9ed',side:T.DoubleSide});
  if (!software) zinc.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 roofCoord;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nroofCoord = position.xy;');
    shader.fragmentShader = 'varying vec2 roofCoord;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `
        float panel = roofCoord.x / .72;
        float seam = 1. - smoothstep(.01,.04+fwidth(panel)*.4,abs(fract(panel)-.5));
        diffuseColor.rgb *= .96 + .04*fract(sin(floor(panel)*3.23)*768.2)
          - seam*.21*(1.-smoothstep(.32,1.,fwidth(panel))) - .13*(1.-smoothstep(13.5,14.,roofCoord.y));
      `);
  };
  surface(roof, zinc);
  surface(soffit, new T.MeshLambertMaterial({color:'#dddcd3',side:T.DoubleSide}));

  // Skylights on the long laboratory wings. The roof planes run east-west.
  for (const [z, x1, x2] of [[-379,266,313],[-353.5,206,238],[-353.5,336,370],
    [-328,260,313],[-302.5,184,238],[-302.5,341,393],[-251.5,184,238],
    [-251.5,341,393],[-226,260,313],[-200.5,206,238],[-200.5,336,370],[-174.5,266,313]]) {
    for (let x = x1; x < x2; x += 6.8) {
      const y = roofHeight(z+3);
      part(x, y+.12, z+3, 3.8, .25, 1.95, '#9da6ab',0,.472);
      part(x, y+.26, z+3, 3.5, .09, 1.7, '#53687b',0,.472);
    }
    part(x2, roofHeight(z-5)+1, z-5, 1.12, 3.2, 1.12, '#afb5bb');
  }

  // Canopies and soffit lights line the openings, leaving the whole lane free.
  for (const [gx,gz,w] of plan.gates) {
    const yaw = Math.atan2(gx-center[0],gz-center[1]);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    part(center[0]+dx*140,clearance-.15,center[1]+dz*140,w+.55,.32,2.8,'#a58057',yaw);
    for (const r of [127,132,137,140.9]) {
      part(center[0]+dx*r,clearance-.34,center[1]+dz*r,w*.68,.08,.15,'#fff7e6',yaw);
    }
  }

  function grass(x,z,rx,rz) {
    const geo = new T.SphereGeometry(1,24,6,0,Math.PI*2,0,Math.PI/2);
    const mound = new T.Mesh(geo,mats.green);
    const {uv,position} = geo.attributes;
    for (let i=0;i<uv.count;i++) uv.setXY(i, position.getX(i)*rx/2.3, position.getZ(i)*rz/2.3);
    mound.scale.set(rx,.46,rz); mound.position.set(x,.24,z); mound.receiveShadow = true; group.add(mound);
  }
  grass(...island);
  for (let i=0;i<15;i++) {
    const angle=i*Math.PI*2/15;
    trees.push([294+Math.cos(angle)*10.6,-277+Math.sin(angle)*19,.56]);
  }
  for (const [x,z,rx,rz] of [[207,-271,34,2.6],[208,-282,34,2.6],[370,-271,33,2.6],[370,-282.5,33,2.6],
    [370,-222,20,3],[367,-330,20,4],[288,-354,22,7],[276,-199,13,6],[222,-176,7,3]]) {
    grass(x,z,rx,rz);
    for (let p=-rx+3;p<rx;p+=8.5) trees.push([x+p,z,.65]);
  }
  for (const x of [276,312]) for (const z of [-298,-285,-270,-257]) {
    part(x,.45,z,.77,.39,4.6,'#d7d4c9');
    for (let n=-1;n<=1;n++) part(x+n*.25,.67,z,.22,.08,4.58,'#a47043');
  }

  // Broad stone terraces flank the clear central route from the boulevard.
  const yaw = Math.atan2(371.7-center[0],-163.6-center[1]);
  const atGate = (distance,side) => [
    center[0] + Math.sin(yaw)*distance + Math.cos(yaw)*side,
    center[1] + Math.cos(yaw)*distance - Math.sin(yaw)*side,
  ];
  for (const sign of [-1,1]) for (let step=0;step<6;step++) {
    const [x,z] = atGate(142 + step*.94,sign*14);
    const h = 1.09 - step*.15;
    part(x,h/2,z,15.5,h,.96,'#a7a6a0',yaw);
  }
  function pave(ring) {
    const shape = new T.Shape(ring.map(([x,z]) => new T.Vector2(x,-z)));
    const geo = new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,.185,0);
    const paving = new T.Mesh(planarUV(geo,2.3),mats.plaza);
    paving.receiveShadow = true;
    group.add(paving);
  }
  pave(forecourt);
  // Longer, shallow steps parallel to the boulevard. Keep the centre ramp clear.
  const along=-.433;
  for (let j=0;j<10;j++){
    const h=1.81-j*.166;
    part(413+Math.sin(-along)*j*.92,h/2,-175+Math.cos(along)*j*.92,62,h,.95,'#bcb5a4',-along);
  }
  for (const x of [406,426,442])trees.push([x,-179-(x-405)*.46,.66]);
  pave([[430,-284],[458,-284],[457,-271],[430,-271]]);
  if (!software) addCourtShading(group);
  const [sx,sz] = atGate(140.5,0);
  panel(group,sx,6.32,sz,9,1.37,yaw,lettering('СКОЛТЕХ'));
  panel(group,427.93,6.32,-277.5,7,1.15,Math.PI/2,lettering('SKOLTECH'));
  const finBlocks = [];
  function batch(items, fine) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(),items.length);
    const obj = new T.Object3D();
    items.forEach(({x,y,z,w,h,depth,color,yaw,pitch},i)=>{
      obj.position.set(x,y,z); obj.rotation.set(pitch||0,yaw,0,'YXZ');
      obj.scale.set(w,h,depth); obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
      const shade = fine ? .96 + .095*Math.sin(x*32.17+z*7.3) : 1;
      mesh.setColorAt(i,new T.Color(color).multiplyScalar(shade));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = !fine; mesh.receiveShadow = true;
    group.add(mesh);
    if (fine) finBlocks.push(mesh);
  }
  batch(details,false);
  const tiles = new Map();
  for (const fin of fins) {
    const key = Math.floor(fin.x/54)+':'+Math.floor(fin.z/54);
    if (!tiles.has(key)) tiles.set(key,[]);
    tiles.get(key).push(fin);
  }
  for (const items of tiles.values()) batch(items,true);
  return {
    update(camera) {
      group.visible = !software || camera.position.y > 130 || radialDistance(camera.position.x, camera.position.z)<670;
      for (const mesh of finBlocks) mesh.visible = camera.position.distanceTo(mesh.boundingSphere.center)<145;
    },
    light: facade.light,
  };
}

// Bake soft contact shadows once in plan space, including the covered routes.
// This leaves the per-frame cost at a single transparent draw.
function addCourtShading(group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(5,0,0,5,768-center[0]*5,768-center[1]*5);
  ctx.lineJoin = 'round';
  for (const area of [plan.upper,...plan.ground]) {
    ctx.beginPath();
    for (const loop of [area.ring,...(area.holes || [])]) {
      ctx.moveTo(...loop[0]);
      for (let i=1;i<loop.length;i++) ctx.lineTo(...loop[i]);
      ctx.closePath();
    }
    ctx.fillStyle = '#100f1635';
    ctx.fill('evenodd');
    ctx.strokeStyle = '#100f1610';
    for (const width of [1,2,4,7]) { ctx.lineWidth=width; ctx.stroke(); }
  }
  ctx.fillStyle='#1815123d';
  for (const x of [276,312]) for (const z of [-298,-285,-270,-257]) {
    ctx.fillRect(x-.48,z-2.44,.96,4.88);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const shade = new T.Mesh(new T.PlaneGeometry(307.2,307.2).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,
      polygonOffsetUnits:-7,polygonOffsetFactor:-7}));
  shade.position.set(center[0],.226,center[1]);
  group.add(shade);
}
