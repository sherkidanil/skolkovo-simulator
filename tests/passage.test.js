import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/skolkovo.json' with {type:'json'};
import { covers } from '../src/world.js';
import { districtVolume } from '../src/district.js';

const near=data.areas.building.filter(b=>b.ring.some(([x,z])=>x>=-560 && x<=-425 && z>260 && z<320));
const blocked=(x,z)=>districtVolume(x,z)||near.some(b=>!b.base && covers(b,x,z));

test('both carriageways and both sidewalks run under the Technopark link',()=>{
  const span=near.find(b=>b.base && b.place==='technopark');
  assert.ok(span.base>4.5 && span.height>span.base);
  const paths=data.roads.filter(([,line])=>line.every(([x,z])=>x>=-497 && x<=-468 && z>=278 && z<=299));
  assert.deepEqual(paths.map(([w])=>w).sort(),[1.6,1.6,6,6]);
  for(const [width,line] of paths){
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1], [endX,endZ]=line[i];
      for(let step=0;step<=20;step++){
        const px=x+(endX-x)*step/20, pz=z+(endZ-z)*step/20;
        for(const offset of [-.48,0,.48])assert.ok(!blocked(px,pz+width*offset));
        if(px>-494 && px<-470)assert.ok(covers(span,px,pz));
      }
    }
  }
  assert.ok(blocked(-482,274));
  assert.ok(blocked(-482,304));
});
