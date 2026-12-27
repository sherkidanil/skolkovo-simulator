import * as T from 'three';

export function instruments(){
  const canvas=document.createElement('canvas');
  canvas.width=960;canvas.height=324;
  const g=canvas.getContext('2d');
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.minFilter=T.LinearFilter;
  map.generateMipmaps=false;
  const material=new T.MeshBasicMaterial({map,toneMapped:false,transparent:true,alphaTest:.05});
  const polar=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r];
  function disc(x,y,r,c){
    g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  }
  function text(value,x,y,size,color='white'){
    g.fillStyle=color;g.textAlign='center';g.font='600 '+size+'px system-ui';g.fillText(value,x,y);
  }
  function dial(x,r,value,top,unit,color,light=false){
    g.save();g.translate(x,162);g.scale(r/145,r/145);
    disc(0,0,145,'#b1b7be');disc(0,0,140,'#1b1d23');disc(0,0,132,light?'#efe6d3':'#0e131c');
    const ink=light?'#251f19':'#ebf0f6';
    const angle=t=>(.76+t*1.48)*Math.PI;
    for(let j=0;j<=40;j++){
      const a=angle(j/40);
      g.lineWidth=j%5?2:5;g.strokeStyle=j>34?color:ink;
      g.beginPath();g.moveTo(...polar(a,128));g.lineTo(...polar(a,j%5?120:108));g.stroke();
      if(!(j%5)){
        const [x,y]=polar(a,91);text(Math.round(top*j/40),x,y+8,21,ink);
      }
    }
    text(unit,0,55,17,ink);
    g.rotate(angle(Math.min(value/top,1)));
    g.fillStyle=color;g.beginPath();g.moveTo(-15,-5);g.lineTo(123,0);g.lineTo(-15,5);g.fill();
    disc(0,0,11,'#3b393a');g.restore();
  }
  let last;
  function paint(car){
    const kmh=Math.round(Math.abs(car.speed)*3.6),id=car.spec.id;
    const key=[id,kmh,Math.round(car.rpm/70),car.gear,car.signal,car.blink].join();
    if(key===last)return;
    last=key;
    const gear=car.gear<0?'R':'D'+car.gear;
    const rpm=car.rpm/1000;
    g.clearRect(0,0,960,324);
    g.fillStyle='#070a0f';g.beginPath();g.roundRect(0,4,960,316,id==='classic'?155:34);g.fill();
    if(id==='911'||id==='classic'){
      const retro=id==='classic';
      if(!retro){
        dial(96,88,72,120,'°C','#ff593a');dial(864,88,58,100,'FUEL','#ff593a');
      }
      dial(retro?167:259,retro?115:103,retro?rpm:kmh,retro?8:320,retro?'RPM':'km/h','#f54611');
      dial(retro?793:701,retro?115:103,80,120,'°C','#f54611');
      dial(480,154,retro?kmh:rpm,retro?160:8,retro?'km/h':'1/min ×1000','#f33e22',retro);
      g.fillStyle='#0b0b0d';g.fillRect(420,retro?204:99,120,56);text(kmh,480,retro?248:146,48);
      if(!retro)text(gear,705,188,44);
    }else if(['m3','m4','x5'].includes(id)){
      const accent=id==='x5'?'#ff9f45':'#ff5337';
      for(const s of [-1,1]){
        g.save();g.translate(480,0);g.scale(s,1);
        for(let i=0;i<48;i++){
          const y=278-i*4.96,x=287+Math.sin(Math.PI*i/47)*120;
          g.fillStyle=i/47<(s<0?kmh/300:rpm/8)?accent:'#4f5965';
          g.fillRect(x,y,i%6?29:45,3);
        }
        g.restore();
      }
      text(kmh,car.spec.id==='m3'?319:253,185,100);text('km/h',car.spec.id==='m3'?319:253,220,24);
      text(gear,id==='m3'?643:710,180,83);text(Math.round(car.rpm/10)*10+' rpm',710,221,24);
      text(id==='x5'?'X5':id==='m4'?'M4':'M3',480,105,37,accent);
      text('SPORT',480,247,25,'#b7c2d4');
    }else{
      const color=id==='g500'?'#62ccff':'#ff5837';
      dial(180,147,kmh,240,'km/h',color);
      dial(780,147,rpm,8,'×1000',color);
      text(kmh,480,140,102);text('км/ч',480,179,25);text(gear,480,236,41,color);
    }
    if(car.blink)text(car.signal<0?'◀':'▶',480+car.signal*169,62,48,'#7bf774');
    map.needsUpdate=true;
  }
  return {material,paint};
}

// A separate infotainment display keeps the instruments readable at night.
export function mediaScreen(miniMap){
  const c=document.createElement('canvas');c.width=800;c.height=300;
  const g=c.getContext('2d');
  g.fillStyle='#0b1017';g.fillRect(0,0,800,300);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map,toneMapped:false});
  let key='';
  function paint(car,time){
    const k=[car.spec.id,Math.round(Math.abs(car.speed)*3.6),Math.floor(time*5)].join();
    if(k===key)return;key=k;
    g.fillStyle='#0a0f16';g.fillRect(0,0,800,300);
    const color=car.spec.id==='g500'?'#64cef6':'#eb8240';
    g.fillStyle=color;g.fillRect(33,34,6,45);
    g.fillStyle='#e1e6ee';g.font='bold 37px system-ui';g.fillText('Сколково',62,69);
    g.font='27px system-ui';g.fillStyle='#bdc7dc';g.fillText(car.spec.name,62,249);
    g.strokeStyle='#465262';g.lineWidth=2;g.beginPath();g.moveTo(42,97);g.lineTo(750,97);g.stroke();
    g.fillStyle=color;g.font='bold 62px system-ui';g.fillText(Math.round(Math.abs(car.speed)*3.6)+' км/ч',59,191);
    if(miniMap.width && miniMap.height)g.drawImage(miniMap,482,0,300,300);
    map.needsUpdate=true;
  }
  return {material,paint};
}
