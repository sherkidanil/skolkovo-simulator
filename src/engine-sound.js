// Base playback rates compensate for the different revs in the source clips.
// These are mix settings, not factory tachometer measurements.
const profiles={
  m3:     ['M3 G80 Competition · Fi Exhaust',.83,2850],
  f80:    ['M3 G80 · замена для F80',.86,2590],
  m4:     ['M4 Competition · 450 л. с., G82 не подтверждён',.8,3150],
  x5:     ['X5 G05 xDrive40i · Fi Exhaust',1.02,3000],
  '911':  ['992 Carrera GTS · замена для 4S',1.05,4650],
  g500:   ['G 63 · замена для G 500',.82,2800],
  mini:   ['MINI Cooper S · 2019',.62,3370],
  classic:['Mini Cooper · 1976, версия S не подтверждена',.85,2520],
};
export const recordingName=spec=>profiles[spec.id][0];

export function engineSound(context) {
  const cache=new Map();
  const filter=context.createBiquadFilter();
  filter.type='lowpass';
  filter.Q.value=-2;
  filter.connect(context.destination);
  let active, layers=[];
  async function decode(id,tag){
    const response=await fetch(import.meta.env.BASE_URL+'audio/'+id+'-'+tag+'.wav?v=2');
    if(!response.ok)throw new Error(response.statusText);
    return context.decodeAudioData(await response.arrayBuffer());
  }
  function stop(){
    active=null;
    const now=context.currentTime;
    for(const {source,gain} of layers){
      gain.setTargetAtTime(0,now,.018);
      source.stop(now+.12);
    }
    layers=[];
  }
  function select(id){
    stop();
    const request=active={id};
    if(!cache.has(id))cache.set(id,Promise.all(['idle','load'].map(tag=>decode(id,tag))));
    cache.get(id).then(buffers=>{
      if(active!==request)return;
      layers=buffers.map((buffer,index)=>{
        const source=context.createBufferSource(), amp=context.createGain();
        source.buffer=buffer;
        source.loop=true;
        source.playbackRate.value=index===0?profiles[id][1]:.48;
        amp.gain.value=0;
        source.connect(amp).connect(filter);
        source.start(0,Math.random()*buffer.duration);
        return {source,gain:amp.gain};
      });
    }).catch(error=>{
      cache.delete(id);
      console.warn('Engine recording unavailable',id,error);
    });
  }
  function update({spec,rpm,accelerating,exterior}){
    if(active?.id!==spec.id)select(spec.id);
    if(!layers.length)return;
    const [,idleRate,loadRPM]=profiles[spec.id];
    const [idle,load]=layers, t=context.currentTime;
    const blend=Math.max(0,Math.min(1,(rpm-950)/1650+(accelerating ? .22 : 0)));
    const level=exterior ? .74 : .53;
    filter.frequency.setTargetAtTime((exterior?3250:850)+(accelerating?rpm*.48:rpm*.13),t,.08);
    idle.source.playbackRate.setTargetAtTime(idleRate*Math.min(2.15,Math.pow(rpm/850,.8)),t,.045);
    load.source.playbackRate.setTargetAtTime(Math.max(.48,Math.min(2.35,rpm/loadRPM)),t,.04);
    idle.gain.setTargetAtTime(level*.36*Math.cos(blend*Math.PI/2),t,.09);
    load.gain.setTargetAtTime(level*(accelerating ? .86 : .43)*Math.sin(blend*Math.PI/2),t,.1);
  }
  return {update,stop};
}
