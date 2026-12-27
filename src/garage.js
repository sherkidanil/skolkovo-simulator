import { recordingName } from './engine-sound.js';
import * as T from 'three';
import { fleet } from './fleet.js';

export function setupGarage(make, audio, current, pause, apply) {
  const $=id=>document.getElementById(id);
  const dialog=$('garage'), stage=$('showroom');
  const camera=new T.PerspectiveCamera(29,1,.1,30);
  const scene=new T.Scene();
  const key=new T.DirectionalLight('#fff6e3',3.6);
  key.position.set(5,6,-3);
  const rim=new T.DirectionalLight('#c3dbff',3.4);
  rim.position.set(-3,3,2);
  scene.add(key,rim,new T.HemisphereLight('#f5faff','#acb4c1',2));
  let renderer, model, selected, angle, pointer;
  function draw(){
    if(!dialog.open)return;
    const {clientWidth:w, clientHeight:h}=stage;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    const radius=Math.max(6.1,10.8/camera.aspect);
    camera.position.set(Math.sin(angle)*radius,selected.height*.54+radius*.18,-Math.cos(angle)*radius);
    camera.lookAt(0,selected.height*.5,0);
    renderer.render(scene,camera);
  }
  const buttons=fleet.map(spec=>{
    const btn=document.createElement('button');
    btn.innerHTML='<strong></strong><small></small>';
    btn.firstChild.textContent=spec.name;
    btn.lastChild.textContent=spec.type;
    btn.style.setProperty('--paint',spec.color);
    btn.onclick=()=>select(spec);
    $('car-list').append(btn);
    return btn;
  });
  const listen=$('listen');
  let previewFrame;
  function stopPreview(){
    cancelAnimationFrame(previewFrame);
    audio.pause();
    listen.textContent=audio.enabled?'▶ Слушать мотор':'Звук выключен';
    listen.disabled=!audio.enabled;
    listen.setAttribute('aria-pressed','false');
  }
  listen.onclick=()=>{
    if(listen.getAttribute('aria-pressed')==='true')return stopPreview();
    audio.unlock();
    listen.textContent='■ Остановить';
    listen.setAttribute('aria-pressed','true');
    const start=performance.now();
    function preview(now){
      const t=(now-start)/1000;
      if(t>=4.8 || !dialog.open)return stopPreview();
      const rev=Math.max(0,Math.min(1,(t-.9)/1.75,(4.25-t)/1.6));
      audio.preview({spec:selected,rpm:850+rev*4500,accelerating:t>.9 && t<2.65,exterior:true});
      previewFrame=requestAnimationFrame(preview);
    }
    preview(start);
  };
  dialog.addEventListener('close',stopPreview);
  function select(spec) {
    stopPreview();
    $('engine-credit').textContent=recordingName(spec)+' ↗';
    if(model)scene.remove(model);
    selected=spec;model=make(spec);scene.add(model);
    const credit=$('car-credit');
    credit.hidden=!spec.author;
    if(model.userData.ready){
      const preview=model;
      credit.textContent='Загрузка 3D…';
      preview.visible=false;
      preview.userData.ready.then(loaded=>{
        if(preview!==model)return;
        preview.visible=true;
        credit.textContent=loaded?spec.author+' · '+(spec.license||'CC BY 4.0'):'Упрощённая модель';
        draw();
      });
    }
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(fleet[i]===spec)));
    $('car-specs').textContent='Длина '+spec.length.toFixed(2).replace('.',',')+' м · База '+spec.base.toFixed(2).replace('.',',')+' м';
    draw();
  }
  function open(){
    pause();
    if(!renderer){
      renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=.82;
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      stage.prepend(renderer.domElement);
    }
    angle=.91;dialog.showModal();select(current());
  }
  $('garage-open').onclick=$('start-garage').onclick=open;
  $('garage-close').onclick=()=>dialog.close();
  $('take-car').onclick=()=>{dialog.close();apply(selected,false);};
  $('join-route').onclick=()=>{dialog.close();apply(selected,true);};
  $('garage-rotate').onclick=()=>{angle+=Math.PI/2; draw();};
  stage.onpointerdown=e=>{
    if(e.target!==renderer.domElement)return;
    stage.setPointerCapture(e.pointerId);pointer=e.clientX;
  };
  stage.onpointermove=e=>{
    if(pointer==null)return;
    angle+=(e.clientX-pointer)*.012;pointer=e.clientX;draw();
  };
  stage.onlostpointercapture=()=>{pointer=null;};
  dialog.onclose=()=>{pointer=null;};
  new ResizeObserver(draw).observe(stage);
}
