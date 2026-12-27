import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fleet } from '../src/fleet.js';
import { recordingName } from '../src/engine-sound.js';

test('each garage entry has distinct credited mono engine loops with usable levels',()=>{
  const credits=readFileSync(new URL('../public/audio/credits.txt',import.meta.url),'utf8');
  const loops=[];
  for(const spec of fleet){
    assert.ok(recordingName(spec));
    for(const layer of ['idle','load']){
      const name=spec.id+'-'+layer+'.wav';
      assert.ok(credits.includes(name),name);
      const wav=readFileSync(new URL('../public/audio/'+name,import.meta.url));
      assert.equal(wav.toString('ascii',8,12),'WAVE');
      assert.equal(wav.readUInt16LE(20),1);
      assert.equal(wav.readUInt16LE(22),1);
      assert.equal(wav.readUInt32LE(24),24000);
      assert.equal(wav.readUInt16LE(34),16);
      assert.ok(!loops.some(other=>wav.equals(other)));
      loops.push(wav);
      let energy=0;
      for(let i=44;i<wav.length;i+=2)energy+=(wav.readInt16LE(i)/32768)**2;
      const rms=Math.sqrt(energy/((wav.length-44)/2));
      assert.ok(rms>.1 && rms<.23,name);
      assert.ok(Math.abs(wav.readInt16LE(44)-wav.readInt16LE(wav.length-2))<.15*32768,name);
    }
  }
});
