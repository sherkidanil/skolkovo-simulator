import { reflectSky } from './surfaces.js';
import * as T from 'three';

// A freestanding surface in local metres, facing positive Z before rotation.
export function panel(parent, x,y,z, w,h, yaw, paint, lit = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = Math.max(64, Math.round(1024*h/w));
  paint(canvas.getContext('2d'), canvas.width, canvas.height);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:!lit});
  const mesh = new T.Mesh(new T.PlaneGeometry(w,h),mat);
  mesh.position.set(x,y,z); mesh.rotation.y = yaw;
  parent.add(mesh);
}

export function lettering(text, color = '#f6f5ed') {
  return (ctx,w,h) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.font = '700 ' + h*.71 + 'px system-ui';
    ctx.shadowColor = '#0009'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    ctx.fillText(text, w/2, h/2, w*.98);
  };
}

function matrexMaterial(sky) {
  const material = new T.MeshLambertMaterial({ emissive: '#ffd799' });
  material.onBeforeCompile = shader => {
    reflectSky(shader, sky, 'glazing * (.84 + .25*reflection)');
    shader.vertexShader = 'varying vec3 site;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsite=position;');
    shader.fragmentShader = 'varying vec3 site;\n'+shader.fragmentShader.replace('#include <color_fragment>', `
      float h = site.y / 50.;
      vec2 offset = site.xz-vec2(353.2,-38.3);
      vec2 local = offset / vec2(24.9,28.6) / (1. - h*.53);
      float u = abs(local.x)>abs(local.y) ? local.y : local.x;
      vec2 panel = vec2((u+1.)*11.,h*13.);
      vec2 edge = abs(fract(panel)-.5);
      float glazing = (1.-smoothstep(.425,.47,edge.x)) * (1.-smoothstep(.39,.43,edge.y));
      float reflection = fract(sin(dot(floor(panel),vec2(31.3,18.34)))*5132.58);
      float r = abs(u) * (1.-h*.53);
      float body = length(vec2(r/.54,(h-.32)/.385));
      float head = length(vec2(r/.276,(h-.735)/.203));
      float shell = 1.-smoothstep(.98,1.02,min(body,head));
      float ramp = smoothstep(.86,.94,fract(h*10. + u*.26));
      diffuseColor.rgb = mix(vec3(.013,.017,.022),vec3(.036,.051,.069)*(.73+reflection*.55+h*.68),glazing);
      totalEmissiveRadiance *= glazing * (.024 + shell * (1.65 - .62*ramp));
    `);
  };
  return material;
}

export function landmarks(scene, mats, sky) {
  mats.matrex = matrexMaterial(sky);
  const group = new T.Group();
  scene.add(group);
  const metal = new T.MeshLambertMaterial({color:'#2c343c'});
  const slab = new T.MeshLambertMaterial({color:'#b5b7b6'});
  const cube = new T.BoxGeometry();
  function box(mat,x,y,z,w,h,d,yaw=0) {
    const mesh = new T.Mesh(cube, mat);
    mesh.position.set(x,y,z); mesh.scale.set(w,h,d); mesh.rotation.y=yaw;
    mesh.receiveShadow = true; group.add(mesh);
  }

  // Matrex's glass is divided by a black structural grid. The atrium lights
  // are driven by the same light level as the other buildings.
  box(slab,353,.16,-38.4,56,.30,63,-.013);
  for (const sign of [-1,1]) {
    box(metal,2*sign+353,2.14,-67.35,.21,4.25,.47);
  }
  box(metal,353,4.32,-67,9.3,.27,3.6);
  panel(group,353,5.56,-65.85,8,1.28,Math.PI,lettering('MATREX'));

  // Steel screen on the north face of the Hypercube with original light art.
  for (let floor=1;floor<=7;floor++) box(metal,57.3,floor*29/7,-8.1,31.96,.23,32.2);
  panel(group,57.2,16.1,-24.36,23,12,Math.PI,(ctx,w,h) => {
    ctx.fillStyle='#081224'; ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    for (let i=0;i<125;i++) {
      ctx.beginPath(); ctx.lineWidth=3;
      ctx.strokeStyle='hsla('+(168+i*.52)+',80%,50%,.43)';
      for(let x=0;x<=w;x+=4) ctx.lineTo(x,h*(.52+.28*Math.sin(x*.008+i*.026)+.12*Math.cos(x*.015+i*.01)));
      ctx.stroke();
    }
  }, true);
  panel(group,57.25,5.35,-25.04,16,2.15,Math.PI,lettering('ГИПЕРКУБ'));
  for (const z of [-24.13,7.84]) box(metal,57.25,4.28,z,32,.35,1.6);
  return camera => {
    group.visible = camera.position.y < 350;
  };
}
