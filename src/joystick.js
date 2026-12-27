// A small dead zone on each axis keeps a straight push from nudging the wheel.
export function joystickAxes(dx,dy,radius){
  const scale=Math.max(radius,Math.hypot(dx,dy));
  const x=dx/scale, y=dy/scale;
  const axis=v=>Math.sign(v)*Math.max(0,(Math.abs(v)-.13)/.87);
  return {x,y,forward:axis(-y)||0,right:axis(x)||0};
}

export function bindJoystick(base){
  const knob=base.firstElementChild;
  let finger=null, cx, cy, radius;
  const stick={forward:0,right:0,reset};
  function reset(){
    const id=finger;
    finger=null;
    stick.forward=stick.right=0;
    base.classList.remove('held');
    knob.style.transform='';
    if(id!==null && base.hasPointerCapture(id))base.releasePointerCapture(id);
  }
  function move(event){
    if(event.pointerId!==finger)return;
    const {x,y,forward,right}=joystickAxes(event.clientX-cx,event.clientY-cy,radius);
    stick.forward=forward;
    stick.right=right;
    knob.style.transform='translate('+x*radius+'px,'+y*radius+'px)';
  }
  base.addEventListener('pointerdown',event=>{
    if(finger!==null || event.button!==0)return;
    event.preventDefault();
    const rect=base.getBoundingClientRect();
    cx=rect.left+rect.width/2;
    cy=rect.top+rect.height/2;
    radius=rect.width*.34;
    finger=event.pointerId;
    base.setPointerCapture(finger);
    base.classList.add('held');
    move(event);
  });
  base.addEventListener('pointermove',move);
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    base.addEventListener(type,event=>{if(event.pointerId===finger)reset();});
  }
  base.addEventListener('contextmenu',event=>event.preventDefault());
  window.addEventListener('resize',reset);
  return stick;
}
