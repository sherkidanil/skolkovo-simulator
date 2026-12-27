import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export const graphicsSections = [
  ['Картинка', [
    ['resolution', 'Масштаб рендера', [.55, 1.65, .05], 1],
    ['aa', 'Сглаживание краёв', { off: 'Нет', on: 'FXAA' }, 'off'],
    ['fps', 'Предел кадров', { 30: '30', 60: '60', free: 'Без предела' }, 'free'],
    ['distance', 'Дальность', [.45, 1.15, .05], 1],
  ]],
  ['Свет и погода', [
    ['shadow', 'Тени', { off: 'Нет', basic: 'Чёткие', soft: 'Мягкие' }, 'soft'],
    ['ambient', 'Рассеянный свет', [.55, 1.5, .05], 1],
    ['occlusion', 'Затенение в углах', { off: 'Нет', on: 'SSAO' }, 'off'],
    ['haze', 'Дымка', [.2, 2, .1], 1],
    ['clouds', 'Облака', [.1, 1.9, .1], 1],
    ['waves', 'Волны', { off: 'Нет', light: 'Лёгкие', strong: 'Сильные' }, 'light'],
    ['bloom', 'Свечение', [0, 1.3, .1], 0],
  ]],
  ['Город', [
    ['trees', 'Плотность деревьев', [.15, 1, .05], 1],
    ['crowd', 'Люди и машины', [0, 1, .05], 1],
  ]],
  ['Камера', [
    ['saturation', 'Насыщенность', [.4, 1.6, .05], 1],
    ['contrast', 'Контраст', [.7, 1.4, .05], 1],
    ['warmth', 'Теплота', [0, .6, .05], 0],
    ['grain', 'Зерно и виньетка', [0, .9, .05], 0],
    ['motion', 'След движения', { off: 'Нет', on: 'Есть' }, 'off'],
    ['sensitivity', 'Скорость взгляда', [.35, 2.5, .05], 1],
    ['inverted', 'Сенсорный обзор', { off: 'Обычный', on: 'Обратный' }, 'off'],
  ]],
];

export function loadGraphics() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('skolkovo-graphics-v1') || '{}') || {}; }
  catch { /* The scene still runs with defaults. */ }
  return Object.fromEntries(graphicsSections.flatMap(([, controls]) => controls.map(([key, , options, base]) => {
    const candidate = saved[key];
    const valid = Array.isArray(options) ? Number.isFinite(candidate) && candidate >= options[0] && candidate <= options[1] : Object.hasOwn(options, candidate);
    return [key, valid ? candidate : base];
  })));
}

const vignetteShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec2 at; void main(){ at=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; uniform float time; varying vec2 at;
    void main() {
      vec3 color=texture2D(tDiffuse,at).rgb;
      float edge=smoothstep(.27,.70,length(at-.5));
      float grain=fract(sin(dot(gl_FragCoord.xy+floor(time*13.),vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(color*(1.-edge*amount*.56)+grain*amount*.09,1.);
    }`,
};

export function makeEffects(renderer, scene, camera) {
  let composer, ao, glow, afterimage, aa, vignette;
  const size = new T.Vector2();
  let oldWidth = 0, oldHeight = 0, oldRatio = 0;

  function create() {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    ao = new SSAOPass(scene, camera, 128, 128, 12);
    ao.kernelRadius = 7; ao.minDistance = .003; ao.maxDistance = .09;
    composer.addPass(ao);
    glow = new UnrealBloomPass(new T.Vector2(128, 128), .6, .45, .88);
    composer.addPass(glow);
    afterimage = new AfterimagePass(.81);
    composer.addPass(afterimage);
    composer.addPass(new OutputPass());
    aa = new ShaderPass(FXAAShader);
    composer.addPass(aa);
    vignette = new ShaderPass(vignetteShader);
    composer.addPass(vignette);
  }

  return (settings, time, dt) => {
    const { occlusion, bloom, motion, aa: smoothing, grain } = settings;
    if (occlusion === 'off' && bloom === 0 && motion === 'off' && smoothing === 'off' && grain === 0) {
      renderer.render(scene, camera);
      return;
    }
    if (!composer) create();
    renderer.getSize(size);
    const ratio = renderer.getPixelRatio();
    if (oldRatio !== ratio) { composer.setPixelRatio(ratio); oldRatio = ratio; }
    if (oldWidth !== size.x || oldHeight !== size.y) {
      composer.setSize(size.x, size.y); oldWidth = size.x; oldHeight = size.y;
    }
    aa.uniforms.resolution.value.set(1 / (size.x * ratio), 1 / (size.y * ratio));
    ao.enabled = occlusion === 'on';
    glow.enabled = bloom > 0; glow.strength = bloom;
    afterimage.enabled = motion === 'on';
    aa.enabled = smoothing === 'on';
    vignette.enabled = grain > 0;
    vignette.uniforms.amount.value = grain; vignette.uniforms.time.value = time;
    if (ao.enabled) {
      ao.ssaoMaterial.uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      ao.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
    }
    composer.render(dt);
  };
}
