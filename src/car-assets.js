import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

function axle(root, front, x, y, z) {
  const wheel=new T.Group();
  wheel.position.set(x,y,z);
  wheel.name=front?'front':'rear';
  root.add(wheel);
  return wheel;
}

export async function loadCar(spec,envMap,compact=false) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const path=compact?'models/traffic/':'models/';
  const {scene:body}=await loader.loadAsync(import.meta.env.BASE_URL+path+spec.id+'.glb');
  const root=new T.Group();
  root.add(body);
  for(const name of ['frontL','frontR','rearL','rearR']){
    const node=body.getObjectByName(name);
    const p=node.getWorldPosition(new T.Vector3());
    axle(root,name.startsWith('front'),p.x,p.y,p.z).attach(node);
  }
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.castShadow=!compact;
    const mat=mesh.material;
    mat.envMap=envMap;
    mat.envMapIntensity=1.05;
    if(mat.transparent)mat.depthWrite=false;
    if(mat.name==='Meshesm8rim1Mtl'){
      mat.color.set('#797e85');mat.metalness=.76;mat.roughness=.28;
    }
    if(mat.name==='Meshesm8rim0011Mtl'){
      mat.color.set('#606062');mat.metalness=.04;mat.roughness=.74;
    }
  });
  return root;
}
