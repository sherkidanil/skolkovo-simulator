import { engineSound } from './engine-sound.js';

export function ambience() {
  let context, wind, filter, volume, engine, enabled = true, next = 0;
  function start() {
    if (context) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    const buffer = context.createBuffer(1, context.sampleRate * 16, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    wind = context.createBufferSource(); wind.buffer = buffer; wind.loop = true;
    filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 110;
    volume = context.createGain(); volume.gain.value = 0;
    engine=engineSound(context);
    wind.connect(filter).connect(volume).connect(context.destination); wind.start();
  }
  function play(type,impact=0) {
    if (!context || !enabled) return;
    const t = context.currentTime;
    const oscillator = context.createOscillator(), envelope = context.createGain();
    const horn = type === 'horn';
    if(type==='impact'){
      const level=Math.min(1,.18+impact/10);
      const noise=context.createBufferSource(), band=context.createBiquadFilter(), crack=context.createGain();
      noise.buffer=wind.buffer;
      band.type='bandpass';
      band.frequency.value=650+level*1200;
      crack.gain.setValueAtTime(level*.72,t);
      crack.gain.exponentialRampToValueAtTime(.001,t+.23);
      noise.connect(band).connect(crack).connect(context.destination);
      noise.start(t,Math.random()*2,.25);
      oscillator.frequency.setValueAtTime(138,t);
      oscillator.frequency.exponentialRampToValueAtTime(36,t+.16);
      envelope.gain.setValueAtTime(level*.42,t);
      envelope.gain.exponentialRampToValueAtTime(.001,t+.3);
      oscillator.connect(envelope).connect(context.destination);
      oscillator.start();oscillator.stop(t+.32);
      return;
    }
    if (type === 'tick') {
      oscillator.type = 'square'; oscillator.frequency.value = 780;
      envelope.gain.setValueAtTime(.018, t);
      envelope.gain.exponentialRampToValueAtTime(.0001, t + .05);
      oscillator.connect(envelope).connect(context.destination);
      oscillator.start(); oscillator.stop(t + .06);
      return;
    }
    oscillator.type = horn ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(horn ? 365 : type === 'boom' ? 55 : 105, t);
    oscillator.frequency.exponentialRampToValueAtTime(horn ? 285 : 35, t + .16);
    envelope.gain.setValueAtTime(horn ? .13 : .075, t);
    envelope.gain.exponentialRampToValueAtTime(.001, t + (horn ? .33 : .19));
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(); oscillator.stop(t + .34);
  }
  return {
    async unlock() {
      if(!enabled)return false;
      try {
        start();
        if(context?.state==='suspended')await context.resume();
        return context?.state==='running';
      } catch { return false; }
    },
    async toggle() {
      start();
      if (!context) return false;
      enabled = !enabled;
      if (enabled) await context.resume();
      else engine.stop();
      volume.gain.setTargetAtTime(enabled ? .14 : 0, context.currentTime, .1);
      return enabled;
    },
    pause(){
      engine?.stop();
      if(volume)volume.gain.setTargetAtTime(0,context.currentTime,.035);
    },
    get enabled(){return enabled;},
    preview(car){if(enabled)engine?.update(car);},
    update(weather, mode, speed, moving, car) {
      if (!enabled || !context) return;
      if(mode==='car')engine.update(car);
      else engine.stop();
      const wet = ['rain', 'storm', 'snow'].includes(weather);
      filter.frequency.setTargetAtTime(wet ? 760 : 90 + speed * 5, context.currentTime, .12);
      volume.gain.setTargetAtTime(wet ? .20 : .075 + Math.min(speed, 20) / 120, context.currentTime, .15);
      if (moving && ['walk', 'roof', 'skate'].includes(mode) && context.currentTime > next) {
        play('step'); next = context.currentTime + (speed > 5 ? .30 : .46);
      }
    },
    play,
  };
}
