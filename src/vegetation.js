import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 160;

// Crossed, alpha-tested leaf clusters keep the crown silhouette irregular at street level.
function leafCards(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#443b2a';
  ctx.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const theta = rand() * Math.PI * 2, r = Math.sqrt(rand());
    const x = 256 + Math.sin(theta) * 189 * r, y = 247 + Math.cos(theta) * 178 * r;
    ctx.lineWidth = rand() * 3.5 + 1;
    ctx.beginPath(); ctx.moveTo(256, 401); ctx.quadraticCurveTo(247, 320, x, y); ctx.stroke();
    const value = 27 + rand() * 26 - y * .048;
    for (let j = 0; j < 250; j++) {
      const a = rand() * Math.PI * 2, radius = Math.sqrt(rand()) * (34 + rand() * 37);
      const tx = x + Math.cos(a) * radius, ty = y + Math.sin(a) * radius * .83;
      const brightness = value + (y - ty) * .27 + rand() * 17;
      ctx.fillStyle = 'hsl(74 34% ' + brightness + '%)';
      ctx.beginPath(); ctx.ellipse(tx, ty, 2.4 + rand() * 4, 1.9 + rand() * 2.8, a, 0, Math.PI * 2); ctx.fill();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshLambertMaterial({ map, alphaTest: .37, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(mat3(viewMatrix) * vec3(0., 1., 0.));');
  };
  const geometry = mergeGeometries([0, Math.PI / 3, -Math.PI / 3].map(a => new T.PlaneGeometry(2.4, 2.06).rotateY(a)));
  return { geometry, material };
}

export function makeVegetation(scene, points, leaf, bark, rand) {
  const tiles = new Map();
  for (const point of points) {
    const [x, z] = point;
    const key = Math.floor(x / CELL) + ':' + Math.floor(z / CELL);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(point);
  }
  const cards = leafCards(rand);
  const geometries = [
    cards.geometry, new T.IcosahedronGeometry(1, 0), new T.OctahedronGeometry(1),
  ];
  const trunkGeometry = new T.CylinderGeometry(.11, .18, 1, 5, 1, true);
  const matrix = new T.Object3D(), color = new T.Color();
  const cells = [];
  const canopySamples = [];

  for (const positions of tiles.values()) {
    const count = positions.length;
    const crowns = geometries.map((geometry, i) => new T.InstancedMesh(geometry, i ? leaf : cards.material, count));
    const [close, middle, far] = crowns;
    const trunk = new T.InstancedMesh(trunkGeometry, bark, count);
    positions.forEach(([x, z, size = 1], i) => {
      const height = (4.5 + 7 * rand()) * size, radius = height * (.24 + rand() * .13);
      matrix.position.set(x, height * .28, z);
      matrix.scale.set(size, height * .56, size);
      matrix.updateMatrix();
      trunk.setMatrixAt(i, matrix.matrix);
      matrix.position.y = height * .71;
      matrix.scale.set(radius, height * .43, radius * .94);
      matrix.rotation.y = rand() * Math.PI * 2;
      matrix.updateMatrix();
      close.setMatrixAt(i, matrix.matrix);
      close.setColorAt(i, color.setRGB(.55 + rand() * .31, .67 + rand() * .28, .47 + rand() * .31));
    });
    for (let i = 0; i < count; i += 4) canopySamples.push([close, i]);
    close.computeBoundingSphere();
    trunk.computeBoundingSphere();
    for (const mesh of [middle, far]) {
      mesh.instanceMatrix = close.instanceMatrix;
      mesh.instanceColor = close.instanceColor;
      mesh.boundingSphere = close.boundingSphere;
    }
    for (const mesh of crowns) {
      mesh.receiveShadow = true;
      mesh.visible = false;
    }
    // Close branches cast shadows through a cheaper silhouette when that LOD is active.
    close.castShadow = middle.castShadow = true;
    trunk.visible = false;
    scene.add(close, middle, far, trunk);
    cells.push({ count, crowns, trunk, sphere: close.boundingSphere });
  }

  const panorama = new T.InstancedMesh(geometries[2], leaf, canopySamples.length);
  const worldMatrix = new T.Matrix4();
  canopySamples.forEach(([crown, i], target) => {
    crown.getMatrixAt(i, worldMatrix);
    panorama.setMatrixAt(target, worldMatrix);
    crown.getColorAt(i, color);
    panorama.setColorAt(target, color);
  });
  panorama.computeBoundingSphere();
  panorama.visible = false;
  scene.add(panorama);

  return {
    detail(density) {
      panorama.count = Math.round(canopySamples.length * density);
      for (const { count, crowns, trunk } of cells) {
        const visibleCount = Math.round(count * density);
        for (const mesh of crowns) mesh.count = visibleCount;
        trunk.count = visibleCount;
      }
    },
    update(camera, software) {
      cards.material.color.copy(leaf.color).multiplyScalar(1.44);
      panorama.visible = software && camera.position.y > 155;
      const near = software ? 88 : 295;
      const mid = software ? 220 : 620;
      for (const { crowns, trunk, sphere } of cells) {
        const distance = Math.max(0, camera.position.distanceTo(sphere.center) - sphere.radius * .45);
        const lod = distance < near ? 0 : distance < mid ? 1 : 2;
        for (let i = 0; i < crowns.length; i++) crowns[i].visible = !panorama.visible && i === lod && (!software || distance < 395);
        trunk.visible = !panorama.visible && distance < (software ? 120 : 325);
      }
    },
  };
}
