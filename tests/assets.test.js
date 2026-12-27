import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3, Group, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {fleet} from '../src/fleet.js';
import {driverInterior,seats} from '../src/driver-view.js';

// Geometry-only test. Chromium exercises the texture decoder separately.
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
for(const spec of fleet)test('car geometry and wheel pivots — '+spec.id,async()=>{
  const bytes=await readFile(new URL('../public/models/'+spec.id+'.glb',import.meta.url));
  const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const size=new Box3().setFromObject(scene,true).getSize(new Vector3());
  assert.ok(Math.abs(size.z-spec.length)<.12,'length '+size.z);
  assert.ok(Math.abs(size.y-spec.height)<.12,'height '+size.y);
  for(const key of ['frontL','frontR','rearL','rearR']){
    const node=scene.getObjectByName(key);
    const p=node.getWorldPosition(new Vector3());
    assert.equal(p.x<0,key.endsWith('L'));
    assert.equal(p.z<0,key.startsWith('front'));
    assert.ok(Math.abs(p.y-spec.radius)<.05);
    node.removeFromParent();
  }
  if(seats[spec.id]){
    const {group,steer}=driverInterior(new Group().add(scene),spec.id);
    const wheel=group.getObjectByName('Steering');
    const q=wheel.quaternion.clone();
    steer(.5);
    assert.ok(Math.abs(q.angleTo(wheel.quaternion)-.5)<.001);
    assert.ok(q.equals(scene.getObjectByName('Steering').quaternion));
    assert.equal(seats[spec.id].eye[0]>0,spec.id==='classic');
  }
});
