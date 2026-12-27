import * as T from 'three';

// Batch repeated street furniture into local blocks for frustum culling.
export function streets(scene, data, world, trees, rand, software) {
  const cells = new Map();
  const stamp = new T.Object3D();
  function add(type, x, y, z, w, h, d, yaw, color) {
    const key = [type, Math.floor(x / 190), Math.floor(z / 190)].join('/');
    if (!cells.has(key)) cells.set(key, { type, items: [] });
    stamp.position.set(x, y, z); stamp.rotation.y = yaw; stamp.scale.set(w, h, d);
    stamp.updateMatrix();
    cells.get(key).items.push([stamp.matrix.clone(), color]);
  }
  const available = (x, z) => {
    if (Math.hypot(x-382,z+150)<14 || Math.hypot(x-300,z+125)<6) return false;
    if (world.buildingAt(x, z) || world.waterAt(x, z)) return false;
    const road = world.roadAt(x, z);
    return !road || road.distance > road.width * .5 + .12;
  };

  // Crossing nodes can also belong to a cycle path. Align stripes with
  // the carriageway and leave crossings of walking paths unpainted.
  for (const [x,z,yellow] of data.crossings) {
    const road = world.roadAt(x,z,3.5);
    if (!road || road.distance > .55) continue;
    const {width,yaw} = road;
    const count = Math.floor(width);
    for (let i=0; i<2*count-1; i++) {
      if (!yellow && road.name!=='Большой бульвар' && i%2) continue;
      const t = (i-count+1)*.5;
      add('paint', x+Math.cos(yaw)*t, .234, z-Math.sin(yaw)*t, .49,.012,3.6,yaw,
        i%2 ? '#edba49' : '#eeeae0');
    }
  }
  for (const [x,z] of data.benches) {
    const path = world.roadAt(x,z);
    if (world.buildingAt(x,z) || (path?.width > 3.4 && path.distance < path.width/2)) continue;
    const yaw = path?.yaw || 0;
    add('bench',x,.35,z,.52,.42,1.82,yaw,'#a6a29a');
    add('bench',x,.59,z,.59,.095,2,yaw,'#9a6640');
  }
  for (const row of data.treeRows) {
    let next = 0;
    for (let i=1;i<row.length;i++) {
      const [x,z]=row[i-1], dx=row[i][0]-x, dz=row[i][1]-z;
      const length = Math.hypot(dx,dz);
      for (;next<length;next+=6.8) {
        const tx=x+dx*next/length, tz=z+dz*next/length;
        if (available(tx,tz) && !data.trees.some(([a,b]) => (a-tx)**2+(b-tz)**2<9)) trees.push([tx,tz,.86]);
      }
      next-=length;
    }
  }
  for (const [width, points, bridge, name] of data.roads) {
    if (bridge || !name || width < 5.5) continue;
    let next = 6;
    const boulevard = name === 'Большой бульвар';
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i];
      const length = Math.hypot(bx - ax, bz - az);
      if (!length) continue;
      const dx = (bx - ax) / length, dz = (bz - az) / length;
      const yaw = Math.atan2(dx, dz);
      for (let s = next; s < length; s += 12) {
        for (const side of [-1, 1]) {
          const reach = side * (width / 2 + (boulevard ? 4.1 : 3.2) + rand() * 1.8);
          const x = ax + s * dx - dz * reach, z = az + s * dz + dx * reach;
          if (!available(x,z)) continue;
          if(boulevard){
            if (x>240 && x<497 && z<0 || x<-425 && z>0 && z<615) continue;
            if(rand()<.32) trees.push([x,z,.68]);
          } else if(rand()>.25) trees.push([x,z]);
        }
      }
      next = (next - length % 12 + 12) % 12;
      if (Math.hypot(ax, az) > 1150) continue;
      for (const side of [-1, 1]) {
        const nx = -dz * side, nz = dx * side;
        const offset = width / 2;
        const sections = Math.ceil(length / 5);
        for (let j = 0; j < sections; j++) {
          const s = (j + .5) / sections * length;
          const x = ax + s * dx, z = az + s * dz;
          if (!available(x + nx * (offset + .44), z + nz * (offset + .44))) continue;
          add('curb', x + nx * offset, .17, z + nz * offset, .24, .32, length / sections + .015, yaw, '#b2b1a8');
          if (!software && !boulevard) add('paint', x + nx * (offset - .35), .226, z + nz * (offset - .35), .105, .01, length / sections, yaw, '#dedbd1');
        }
      }
      for (let s = 7; s < length; s += boulevard ? 40 : 32) {
        const offset = width / 2 + .85;
        const x = ax + s * dx + dz * offset, z = az + s * dz - dx * offset;
        if (!available(x, z)) continue;
        add('pole', x, 3.96, z, .15, 7.92, .15, yaw, '#52565b');
        add('pole', x - dz * .83, 7.88, z + dx * .83, 1.82, .095, .15, yaw, '#44494b');
        if (!software) add('pool', x - dz * 3.34, .257, z + dx * 3.34, 13, 1, 24, yaw, '#ffd79a');
        add('lamp', x - dz * 1.52, 7.8, z + dx * 1.52, .66, .096, .24, yaw, '#fff2da');
      }
    }
  }
  if (!software) {
    for (const area of data.areas.building) {
      if (!['hypercube'].includes(area.place)) continue;
      area.ring.forEach(([ax, az], i, ring) => {
        const [bx, bz] = ring[(i + 1) % ring.length];
        const yaw = Math.atan2(bx - ax, bz - az);
        const length = Math.hypot(bx - ax, bz - az);
        const bays = Math.max(1, Math.round(length / 3.2));
        for (let b = 0; b < bays; b++) {
          add('frame', ax + (bx - ax) * b / bays, area.height / 2, az + (bz - az) * b / bays,
            .42, area.height + .32, .19, yaw, '#d8d9cf');
        }
        add('frame', (bx + ax) / 2, area.height, (bz + az) / 2, .72, .5, length + .1, yaw, '#888a83');
      });
    }
  }

  const box = new T.BoxGeometry();
  const pool = new T.PlaneGeometry().rotateX(-Math.PI / 2);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  glow.addColorStop(0, '#ffffff'); glow.addColorStop(.5, '#ffffff66'); glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 96, 96);
  const materials = {
    pool: new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, opacity: .24,
      blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -9 }),
    solid: new T.MeshLambertMaterial(),
    lamp: new T.MeshBasicMaterial({ color: '#ffe2ad' }),
    paint: new T.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
  };
  const blocks = [];
  for (const { type, items } of cells.values()) {
    const mesh = new T.InstancedMesh(type === 'pool' ? pool : box, materials[type] || materials.solid, items.length);
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, new T.Color(color));
    });
    mesh.castShadow = type === 'frame' || type === 'pole';
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh); blocks.push(mesh);
  }
  return (camera, night) => {
    for (const mesh of blocks) {
      const sphere = mesh.boundingSphere;
      mesh.visible = (night || mesh.geometry !== pool) && camera.position.distanceTo(sphere.center) < sphere.radius + (software ? 115 : 380);
    }
  };
}
