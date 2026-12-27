import test from 'node:test';
import assert from 'node:assert/strict';
import { campus, center, eastGate, yard, onIsland, roofHeight } from '../src/campus.js';
import { covers } from '../src/world.js';

const solid = (x,z) => campus.ground.some(area => covers(area,x,z));

test('all twelve portals have room at street level and a roof overhead', () => {
  assert.equal(campus.gates.length, 12);
  for (const [x,z] of campus.gates) {
    const angle = Math.atan2(z-center[1], x-center[0]);
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const point = (r,d) => [center[0]+r*dx-d*dz, center[1]+r*dz+d*dx];
    for (let r=145; r>=120; r-=.5) {
      for (const side of [-1,0,1]) {
        const p = point(r,side);
        assert.ok(!solid(...p), 'blocked entrance at '+p);
      }
    }
    assert.ok(covers(campus.upper,...point(133,0)));
  }
  assert.ok(solid(center[0],center[1]+135));
});

test('drive from the east to the central court and turn south between laboratories', () => {
  for (const side of [-1,0,1]) {
    for (let x=eastGate[0]; x>=317; x-=.5) {
      const z=eastGate[1]+side;
      assert.ok(!solid(x,z) && !onIsland(x,z));
    }
    for (let z=eastGate[1]; z<=-175; z+=.5) {
      assert.ok(!solid(323+side,z), 'blocked passage at '+z);
    }
  }
  assert.ok(onIsland(294,-277));
  assert.ok(!solid(...yard) && !onIsland(...yard));
});

test('the roof folds meet and leave the central court open to the sky', () => {
  assert.equal(campus.upper.holes.length,22);
  assert.ok(!covers(campus.upper,...center));
  assert.ok(!campus.roof.some(part => covers(part,...center)));
  for (const [z,height] of campus.folds) assert.ok(Math.abs(roofHeight(z)-height)<1e-6);
  assert.ok(roofHeight(-277) > roofHeight(-266));
});
