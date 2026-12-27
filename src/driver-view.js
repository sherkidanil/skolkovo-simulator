import * as T from 'three';

// Model coordinates in metres. Imported vehicles face -Z and sit on y=0.
// The panel centres are in front of the original instrument faces.
export const seats={
  m3:{eye:[-.376,1.19,.21],cluster:[-.372,.911,-.521,.314,.109],media:[-.049,.933,-.487,.312,.125],mirror:[-.049,1.191,-.264,.224]},
  f80:{eye:[-.365,1.205,.21], cluster:[-.365,.942,-.622,.319,.114], mirror:[-.022,1.204,-.34,.234]},
  '911':{eye:[-.383,1.099,.131], cluster:[-.386,.88,-.534,.398,.112], media:[-.012,.829,-.488,.292,.106],mirror:[-.075,1.153,-.293,.203]},
  x5:{eye:[-.399,1.448,.21],cluster:[-.399,1.131,-.6,.307,.129],media:[-.056,1.133,-.579,.309,.124],mirror:[-.047,1.433,-.37,.244]},
  m4:{eye:[-.38,1.205,.19],cluster:[-.375,.955,-.534,.318,.121],mirror:[-.039,1.214,-.305,.226]},
  classic:{eye:[.31,1.151,.013],cluster:[.032,.83,-.552,.357,.144],mirror:[.082,1.204,-.365,.154]},
};

export function driverInterior(asset,id) {
  const layout=seats[id];
  const group=asset.children[0].clone();
  const wheel=group.getObjectByName('Steering');
  const axis=new T.Vector3(0,.37,1).normalize();
  const base=wheel.quaternion.clone();
  const eye=new T.Vector3(...layout.eye);
  group.position.sub(eye);
  group.traverse(o=>{
    if(!o.isMesh)return;
    // Let the world be seen through the windshield without exterior tint.
    if(o.material.transparent)o.visible=false;
    if(id==='m4' && o.material.name==='Meshesinterior71Mtl'){
      o.material=o.material.clone();
      o.material.color.set('#5d5d66');
      o.material.envMapIntensity=.28;
    }
    o.castShadow=false;
    o.receiveShadow=false;
  });
  return {group,steer(angle){wheel.quaternion.setFromAxisAngle(axis,angle).multiply(base);}};
}
