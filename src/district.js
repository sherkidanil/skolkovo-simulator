import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { panel, lettering } from './landmarks.js';
import { reflectSky } from './surfaces.js';

// Metres per structural bay and per storey. Panel edges use derivatives
// to avoid shimmering at boulevard speeds.
export const modules = {
  gymnasium: [3.3,4.4], skolka: [1.65,4.4], technopark: [1.6,4.8],
  amalthea: [1.58,4.6], station: [1.52,3.25], orbion: [1.48,4.05],
  innovation: [3.1,3.25], atrium: [1.65,3.8],
};

const finishes = {
  gymnasium: `
    wall = vec3(.81,.83,.84);
    opening = step(.37,p.x)*step(.10,p.y)*step(p.y,.92);
    if (abs(p.x-.39)<.026) wall = mix(vec3(.049,.46,.49),vec3(.95,.48,.06),step(.56,column));
    bars = max(bars, 1.-smoothstep(.006,.019,abs(p.x-.69)));
  `,
  skolka: `
    wall = vec3(.75,.77,.75);
    opening = float(h<4.0 || (h>5.55 && h<11.87));
    if (h>12.75) wall=vec3(.025);
    if (mod(cell.x,4.)<1. && h>5.55 && h<11.87) tint*=.45;
  `,
  innovation: `
    float section=mod(floor(cell.x/4.),5.);
    bool balcony=mod(cell.x,5.)==1.;
    vec3 porcelain=section<2.?vec3(.69,.70,.68):section<3.?vec3(.52,.27,.12):section<4.?vec3(.38,.116,.043):vec3(.17,.13,.118);
    wall=mix(porcelain,vec3(.77,.76,.72),float(mod(cell.x,4.)==0. && p.x<.28));
    if (mod(cell.x,9.)==0. && p.x<.36) wall=vec3(.88,.41,.036);
    if (h<6.48) {
      wall=h<3.42 ? vec3(.82,.68,.48):vec3(.21,.132,.094);
      opening=step(.16,p.x)*step(.04,p.y)*step(p.y,.83);
    }
    if (p.x>.981 || p.y>.987) wall*=.55;
    opening = balcony ? .95 : step(.215,p.x)*step(p.x,.84)*step(.23,p.y)*step(p.y,.868);
    if (balcony && p.y<.26 && h>6.48) { opening=0.; wall=vec3(.092,.074,.061); }
    if (!balcony && p.x>.18 && p.x<.866 && p.y>.204 && p.y<.895) wall=vec3(.048);
    bars=max(bars,1.-smoothstep(.006,.02,abs(p.x-.53)));
    if (balcony || h<5.) tint*=.52;
  `,
  technopark: `
    tint*=vec3(.44,.49,.64);
    if(h>20.7) {opening=0.;wall=vec3(.66,.68,.71)*(.84+.16*step(.04,fract(p.x*5.)));}
    if(h<5.) {tint*=1.8;bars=max(bars,step(.89,p.x));}
  `,
  amalthea: `
    tint*=vec3(.56,.72,.64);
    if(h>20.) {opening=0.;wall=vec3(.23,.26,.27)*(.29+.71*step(.52,fract(h*3.3)));}
    if(h<5.2) {
      opening=0.;
      wall=vec3(.68,.68,.65)*(.91+.09*step(.022,fract(h*1.06)))*(.93+.07*step(.016,p.x));
    }
    if (abs(p.y-.5)<.013) bars=1.;
  `,
  orbion: `
    tint*=vec3(.59,.84,1.14)*(.78+.36*column);
    if(h>67.) tint*=1.8;
    bars=max(bars,1.-smoothstep(.009,.027,abs(p.x-.5)));
    if (mod(cell.x,10.)==0. && p.x<.35) {opening=0.;wall=vec3(.29,.34,.36);}
  `,
  station: `
    if(h>10.) {opening=0.;wall=vec3(.28,.32,.36)*(.32+.68*step(.42,fract(h*4.)));}
  `,
  atrium: `tint *= 1.3;`,
};

export function districtMaterials(sky) {
  const mats = {};
  for (const [name, finish] of Object.entries(finishes)) {
    const mat = new T.MeshLambertMaterial({side:T.DoubleSide});
    mat.customProgramCacheKey = () => 'district-' + name;
    mat.onBeforeCompile = shader => {
      const tower=name==='orbion';
      reflectSky(shader, sky, tower ? 'pane * .24' : 'pane * (.28 + .16*seed)');
      shader.vertexShader = 'varying vec3 surfaceCoord;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nsurfaceCoord=vec3(uv,position.y);');
      shader.fragmentShader = 'varying vec3 surfaceCoord;\n' + shader.fragmentShader.replace('#include <color_fragment>',`
        vec2 p=fract(surfaceCoord.xy), cell=floor(surfaceCoord.xy);
        float h=surfaceCoord.z;
        float column=fract(sin(cell.x*37.12)*2312.45);
        float seed=fract(sin(dot(cell,vec2(82.16,16.34)))*2754.28);
        vec2 edge=min(p,1.-p);
        vec2 fw=clamp(fwidth(surfaceCoord.xy),.001,.18);
        vec2 lines=1.-smoothstep(vec2(.009,.006),vec2(.025,.014)+fw*.48,edge);
        float bars=max(lines.x,lines.y);
        float opening=1.;
        vec3 wall=vec3(.08,.10,.11);
        vec3 tint=mix(vec3(.014,.034,.042),vec3(.105,.192,.252),smoothstep(.0,10.,h))*(.64+.63*seed);
        ${finish}
        float pane=opening*(1.-bars);
        vec3 room=mix(tint*.68,tint*1.3,p.y);
        if(seed>${tower ? .945 : .82} && p.y>.57+fract(seed*47.)*.35) room+=vec3(.076,.068,.054);
        diffuseColor.rgb=mix(wall,mix(vec3(.018,.023,.027),room,1.-bars),opening);
        diffuseColor.rgb*=.64+.36*smoothstep(0.,1.4,h);
        totalEmissiveRadiance*=pane*(.09+step(.67,seed)*.77);
      `);
    };
    mats[name]=mat;
  }
  return mats;
}

export function district(scene,mats) {
  const white = new T.MeshLambertMaterial({color:'#dddeda'});
  const metal = new T.MeshLambertMaterial({color:'#819199'});
  const black = new T.MeshLambertMaterial({color:'#1b242c'});
  const sites=[];
  const batches=new Map();
  let site;
  function start(x,z,yaw) {
    site=new T.Group(); site.position.set(x,0,z);site.rotation.y=yaw;
    scene.add(site);sites.push(site);
  }
  function add(mat,geo) {
    if(!batches.has(site)) batches.set(site,new Map());
    const batch=batches.get(site);
    if(!batch.has(mat)) batch.set(mat,[]);
    batch.get(mat).push(geo);
  }
  function box(mat,x,y,z,w,h,d) {
    add(mat,new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  function sign(text,x,y,z,w,h,color) {
    panel(site,x,y,z,w,h,0,lettering(text,color));
  }
  function glass(x,y,z,w,h) {
    const geo=new T.PlaneGeometry(w,h).translate(x,y,z);
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*Math.round(w/1.65),uv.getY(i)*Math.round(h/3.7));
    add(mats.atrium,geo);
  }
  // Glazed barrel vault, with a curved curtain wall and independent roof ribs.
  function vault(width,edge,rise,depth) {
    const steps=36, span=width/steps;
    const height=i=>edge+rise*(1-(i/steps*2-1)**2);
    for(let i=0;i<steps;i++){
      const x=(i+.5)*span-width/2, y=height(i), dy=height(i+1)-y;
      const face=new T.PlaneGeometry(span,y).translate(x,y/2,0);
      const {position,uv}=face.attributes;
      for(let j=0;j<4;j++){
        const top=uv.getY(j)*(y+dy*uv.getX(j));
        position.setY(j,top);
        uv.setXY(j,(i+uv.getX(j))*width/steps/1.55,top/3.8);
      }
      add(mats.atrium,face);
      const roof=new T.BoxGeometry(Math.hypot(span,dy)+.018,.19,depth);
      add(metal,roof.rotateZ(Math.atan2(dy,span)).translate(x,y+dy/2,-depth/2));
      box(white,x-span/2,y/2,.09,.084,y,.18);
      if(i%4===0)box(white,x-span/2,y+.12,-depth/2,.115,.14,depth);
    }
  }
  // West entrance on Zvorykina Street.
  start(-237,563,-Math.PI/2);
  vault(36,11.8,7.5,35);
  box(metal,0,4.55,2.2,39,1.64,5.3);
  for (const x of [-16,-9,9,16]) box(metal,x,2.1,3,.24,4.2,.24);
  sign('Г И М Н А З И Я',0,4.56,4.89,14,1.67,'#d2ec37');
  box(black,-14,1.96,11,2.24,3.92,.55);
  panel(site,-14,2.58,11.3,2.24,2.5,0,(ctx,w,h)=>{
    ctx.fillStyle='#dae82c';ctx.fillRect(0,0,w,h);lettering('Sk','#261954')(ctx,w,h);
  });

  // Skolca. The ceramic fins run parallel to the two wings.
  start(598,-203.6,-Math.PI+.434);
  glass(0,6.5,.34,23,13);
  box(black,0,4.3,2.1,22.5,.33,4.8);
  sign('сколка',0,5.77,.51,14,3.4);
  const palette=['#158ba7','#155ca4','#f3b920','#bd145f','#ed5437','#85c3cb'].map(color=>new T.MeshLambertMaterial({color}));
  for(const side of [-1,1]){
    for(let i=0;i<90;i++){
      const x=side*(12+i*.755), z=-8.1+(side<0?-.017*i:.001*i);
      for(let j=0;j<7;j++){
        const band=Math.floor(Math.hypot((i%43)-20,(j-3)*5)/6);
        box(palette[(band+Math.floor(i/43)*2)%6],x,4.96+j*1.175,z,.19,1.18,.77);
      }
    }
    for(let i=0;i<14;i++)box(black,side*(2.4+i*2.3),.69,8,.09,1.03,.09);
  }

  // South end of the Technopark. Upper glazed bridge above the recessed entry.
  start(-463.1,591.1,.057);
  glass(0,15.45,9.1,32,12.4);
  box(black,0,9.18,4.4,32,.38,9.7);
  const green = new T.MeshLambertMaterial({color:'#6bce64'});
  const charcoal = new T.MeshLambertMaterial({color:'#53565a'});
  box(charcoal,0,.12,42,48,.25,35);
  for(let step=0;step<23;step++){
    const h=.46+step*.18;
    box(white,0,h/2,25-step*.58,13.7,h,.6);
  }
  box(white,0,2.18,6.1,13.7,4.36,12.4);
  for(const x of [-6.77,0,6.77]){
    add(metal,new T.BoxGeometry(.047,.059,14.12).rotateX(.3).translate(x,3.29,18.59));
    for(let i=0;i<7;i++) box(metal,x,1.05+i*.62,25-i*2.1,.046,1.13,.046);
  }
  for(const side of [-1,1]){
    const x=side*27.3;
    for(const z of [30,40,50]){
      for(const sign of [-1,1]){
        const x=side*9.4+1.65*sign;
        box(white,x,3.36,z,.13,6.5,.13);
        add(white,new T.BoxGeometry(.135,2.65,.135).rotateZ(-sign*.55).translate(x+sign*.66,7.67,z));
      }
      box(black,side*9.4,.54,z,4.9,.68,1.66);
      box(green,side*9.4,.59,z,2.96,.61,1.68);
      box(green,side*9.4,.58,z,4.91,.68,.73);
    }
    box(white,x,22.29,24.15,23.1,3.39,.74);
    box(black,x,20.61,24.1,23,.28,1.05);
    for(let k=0;k<=14;k++)box(metal,x-11.15+k*1.59,4.9,24.36,.09,9.7,.43);
    sign('Sk',x,15.91,24.88,15,12.4);
    sign('Сколково',x,10.9,24.91,17,3.92);
    for(let k=0;k<7;k++)box(white,side*13,.35+k*.123,22-k*.89,3.2,.30,.92);
  }

  // The boulevard runs below the main floor. White panels clad the
  // long plinth, with an interrupted ribbon of basement windows.
  start(-431.4,463,Math.PI/2+.058);
  box(white,0,1.87,.14,299,3.74,.48);
  for(let k=-4;k<=4;k++){
    if(k%3===0)continue;
    box(black,k*31,1.95,.43,18,1.24,.13);
    for(let j=-5;j<=5;j++)box(metal,k*31+1.55*j,1.95,.53,.072,1.29,.09);
  }
  start(-481.8,314.6,Math.PI-.056);
  sign('Sk',-29.7,14.8,1.4,15.5,11.8);
  sign('Сколково',-29.7,9.7,1.4,16.5,3.26);
  // Elevated link above Zvorykina. The lane axes are 7.3 m apart.
  start(-482,288.65,.088);
  const light=new T.MeshBasicMaterial({color:'#fff7db'});
  const stripe=new T.MeshLambertMaterial({color:'#c83123'});
  const gateLight=new T.MeshBasicMaterial({color:'#8affaa'});
  // Use the same depth bias as road paint so the lane does not
  // obscure the pavement and markings when viewed at grazing angles.
  const concrete=new T.MeshLambertMaterial({color:'#b8b8b4',polygonOffset:true,polygonOffsetFactor:-7,polygonOffsetUnits:-7});
  const paint=new T.MeshLambertMaterial({color:'#e2e0d9',polygonOffset:true,polygonOffsetFactor:-8,polygonOffsetUnits:-8});
  box(black,0,6.04,0,26.3,.12,24.1);
  box(concrete,0,.21,0,37,.19,1.06);
  const blue=new T.MeshLambertMaterial({color:'#135ea9'});
  for(const side of [-1,1]){
    box(concrete,0,.21,side*9.62,27,.22,5.05);
    box(metal,0,3.11,side*12.08,26.6,5.86,.18);
    box(white,side*13.32,7.24,0,.53,2.3,24.55);
    for(let i=-5;i<=5;i++) {
      box(metal,side*13.59,7.24,i*2.16,.04,2.26,.021);
      box(white,i*2.44,3.09,side*11.94,2.41,5.8,.16);
    }
    for(const x of [-11,-6,0,6,11]){
      box(light,x,5.94,side*4.2,3.45,.06,.24);
      box(paint,x,.223,side*3.68,2.67,.014,.11);
    }
    // Open gate arms and entry readers on the central island.
    const end=side*15;
    // Two narrow keep-right signs face the approaching lanes.
    box(metal,end+side*3,1.23,0,.073,2.1,.073);
    add(white,new T.CylinderGeometry(.41,.41,.06,24).rotateZ(Math.PI/2).translate(end+side*3,2.25,0));
    add(blue,new T.CylinderGeometry(.374,.374,.067,24).rotateZ(Math.PI/2).translate(end+side*3,2.25,0));
    add(white,new T.BoxGeometry(.074,.54,.081).rotateX(side*Math.PI/4).translate(end+side*3,2.25,0));
    box(white,end+side*3,2.09,-side*.086,.076,.072,.23);
    box(white,end+side*3,2.17,-side*.17,.076,.23,.072);
    box(black,end,1.09,0,.56,1.65,.69);
    box(gateLight,end,1.69,0,.59,.16,.71);
    box(white,end,3.12,side*.41,.11,3.68,.11);
    for(let i=0;i<6;i++)box(stripe,end,1.69+i*.55,side*.41,.12,.21,.12);
  }
  // Amalthea, three projecting pavilions and the two glazed winter gardens.
  for(const [x,z] of [[-476.4,155.9],[-480.3,74.8]]){
    start(x+2,z+16.1,Math.PI/2+.05);
    vault(32.3,17.5,6.4,52);
    box(metal,0,4.4,1.9,24,.22,4.3);
  }
  for(const [x,z] of [[-463.8,188.8],[-467.9,108.2],[-472.1,26.8]]){
    start(x+1.19,z+23.6,Math.PI/2+.05);
    for(let j=0;j<41;j++)box(metal,0,5.56+j*.407,.315,47.2,.118,.59);
  }
  start(-463.8,188.8,Math.PI/2+.05);
  sign('АМАЛЬТЕЯ',-21,13,1.22,24,4.1);
  start(-461.5,236,.05);
  sign('АМАЛЬТЕЯ',-12.4,13,1.1,21,3.4);

  start(-560,-219,.66);
  glass(0,3.27,.6,29,6.55);
  box(black,0,9.9,1.2,31,3.4,3.9);
  sign('ОРБИОН',0,9.86,3.24,18,3.65);
  for (let k=-3;k<=3;k++) box(metal,4.5*k,3.48,1.17,.38,6.95,.38);
  start(-751,-276,.89);
  for(let i=-6;i<=6;i++)box(metal,i*3.84,38.5,21.63,.16,77,.6);
  for(const [group,batch] of batches)for(const [mat,parts] of batch){
    const mesh=new T.Mesh(mergeGeometries(parts),mat);
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  return camera=>{
    for(const group of sites)group.visible=group.position.distanceTo(camera.position)<630;
  };
}

// Local coordinates shared by the west portico and the south stair.
export function districtVolume(x,z) {
  if (x>=-237 && x<=-202 && Math.abs(z-563)<=18) {
    return {place:'gymnasium',height:11.8+7.5*(1-((z-563)/18)**2)};
  }
  if(x>-480 && x<-455){
    for (const [a,b] of [[-474.4,172],[-478.3,90.9]]) {
      const across=(x-a)*Math.cos(Math.PI/2+.05)-(z-b)*Math.sin(Math.PI/2+.05);
      const forward=(x-a)*Math.sin(Math.PI/2+.05)+(z-b)*Math.cos(Math.PI/2+.05);
      if(Math.abs(across)<16.15 && forward<0 && forward>-4)
        return {place:'amalthea',height:17.5+6.4*(1-(across/16.15)**2)};
    }
  }
  return null;
}

export function stairHeight(x,z) {
  const dx=x+463.1, dz=z-591.1;
  if(Math.abs(dx)>12 || dz<-.4 || dz>26)return 0;
  const across=dx*Math.cos(.057)-dz*Math.sin(.057);
  const forward=dz*Math.cos(.057)+dx*Math.sin(.057);
  if(Math.abs(across)>6.85 || forward>25.3)return 0;
  return Math.min(4.36,.46+.18*Math.floor((25.3-forward)/.58));
}
