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

test('traffic copies retain garage dimensions and rolling wheel pivots',async()=>{
  for(const spec of fleet){
    const bytes=await readFile(new URL('../public/models/traffic/'+spec.id+'.glb',import.meta.url));
    const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const size=new Box3().setFromObject(scene,true).getSize(new Vector3());
    assert.ok(Math.abs(size.z-spec.length)<.15,spec.id+' length '+size.z);
    assert.ok(Math.abs(size.y-spec.height)<.15,spec.id+' height '+size.y);
    let triangles=0;
    scene.traverse(node=>{
      if(node.isMesh)triangles+=(node.geometry.index?.count ?? node.geometry.attributes.position.count)/3;
    });
    assert.ok(triangles>5000 && triangles<30000,spec.id+' triangles '+triangles);
    for(const name of ['frontL','frontR','rearL','rearR']){
      const p=scene.getObjectByName(name).getWorldPosition(new Vector3());
      assert.equal(p.x<0,name.endsWith('L'));
      assert.equal(p.z<0,name.startsWith('front'));
      assert.ok(Math.abs(p.y-spec.radius)<.05,spec.id+' wheel '+name);
    }
  }
});

test('traffic switches detail without replacing the physics transform or sharing wheel angles',async()=>{
  const {trafficModels}=await import('../src/vehicles.js');
  const load=async(spec,compact)=>{
    const model=new Group();
    model.name=compact?'compact':'full';
    const wheel=new Group();
    wheel.name='front';
    return model.add(wheel);
  };
  const update=trafficModels(load,false);
  const entry={spec:fleet[0],target:{x:10,z:20,yaw:0},group:new Group()};
  const other={...entry,group:new Group()};
  const show=async(ent,distance)=>{
    update(ent,distance,1/30);
    await Promise.resolve();
    update(ent,distance,1/30);
  };
  await show(entry,90);
  assert.equal(entry.model.name,'compact');
  const parent=entry.group;
  await show(entry,25);
  await show(other,25);
  assert.equal(entry.model.name,'full');
  entry.pose={x:10,z:19,yaw:.04};
  update(entry,15,1/30);
  assert.notEqual(entry.model.userData.wheels[0].rotation.x,0);
  assert.equal(other.model.userData.wheels[0].rotation.x,0);
  await show(entry,85);
  assert.equal(entry.model.name,'compact');
  assert.equal(entry.group,parent);
  assert.equal(parent.children.length,2);
});
