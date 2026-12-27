import * as T from 'three';

const SOURCES = ['asphalt', 'asphalt-normal', 'paving', 'paving-normal', 'grass', 'concrete', 'wood', 'sky', 'sunset'];

export async function loadSurfaces(renderer, backend) {
  const loader = new T.TextureLoader();
  const anisotropy = backend === 'software' ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const base = new URL('textures/', new URL(import.meta.env.BASE_URL, location.href));
  const entries = await Promise.all(SOURCES.map(async name => {
    try {
      const texture = await loader.loadAsync(new URL(name + '.webp', base).href);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = anisotropy;
      if (!name.endsWith('-normal')) texture.colorSpace = T.SRGBColorSpace;
      return [name, texture];
    } catch {
      return [name, null];
    }
  }));
  return Object.fromEntries(entries);
}

export function fadeTerrainDetail(material) {
  const strength = { value: 1 };
  material.onBeforeCompile = shader => {
    shader.uniforms.terrainTextureStrength = strength;
    shader.fragmentShader = 'uniform float terrainTextureStrength;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        float detail = terrainTextureStrength * (1.0 - .66 * smoothstep(85.0, 660.0, vViewPosition.z));
        if (detail > 0.01) {
          vec3 texel = texture2D(map, vMapUv).rgb;
          vec3 broad = texture2D(map, vMapUv * .094 + .37).rgb;
          diffuseColor.rgb *= mix(vec3(.6), .045 + texel * 1.28 + broad * .43, detail);
        }
      #endif
    `);
  };
  return strength;
}

export function planarUV(geometry, metres) {
  const p = geometry.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = p.getX(i) / metres;
    uv[2 * i + 1] = -p.getZ(i) / metres;
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return geometry;
}

const wallPalettes = {
  generic0: ['#b4a394', '#537078', '#665f54', 'residential'],
  generic1: ['#c7bcb0', '#60747b', '#817a70', 'residential'],
  generic2: ['#ddd4c4', '#647c83', '#827c71', 'residential'],
  generic3: ['#b6b5aa', '#526d76', '#6b736d', 'residential'],
  modern: ['#a1a6a2', '#4e737f', '#586566', 'modern'],
  hypercube: ['#acb6b0', '#5f7779', '#777f77', 'metal'],
};

function canvasTexture(canvas, anisotropy) {
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

function glass(ctx, x, y, w, h, color, pane) {
  ctx.fillStyle = '#272e2d';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 5);
  const sky = ctx.createLinearGradient(x, y, x + w * .27, y + h);
  sky.addColorStop(0, '#a8bcc2');
  sky.addColorStop(.27, color);
  sky.addColorStop(.65, color);
  sky.addColorStop(1, '#303d40');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  if (pane) {
    ctx.fillStyle = '#b1b5ad';
    ctx.fillRect(x + w * .43, y, 2.8, h);
  }
  ctx.fillStyle = '#dce2db80';
  ctx.fillRect(x - 3, y + h + 1, w + 6, 1.5);
}

// Share the sky dome's live panorama, orientation and exposure. No cubemap
// passes are required for the individual panes.
export function reflectSky(shader, sky, mask) {
  if (!sky) return;
  shader.uniforms.glassPhoto = sky.skyPhoto;
  shader.uniforms.glassSun = sky.sunDirection;
  shader.uniforms.glassDay = sky.daylight;
  shader.fragmentShader = `uniform sampler2D glassPhoto;
    uniform vec3 glassSun;
    uniform float glassDay;
  ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
    #include <emissivemap_fragment>
    vec3 reflected = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
    float angle = atan(reflected.z * glassSun.x - reflected.x * glassSun.z, dot(reflected.xz,glassSun.xz));
    vec2 skyUV = vec2(angle * .159155 + .67, asin(clamp(reflected.y, -.999, .999)) * .31831 + .5);
    vec3 imageColor = texture2D(glassPhoto,skyUV).rgb;
    float fresnel = pow(1. - clamp(dot(normalize(vViewPosition), normal),0.,1.), 3.);
    float strength = glassDay * smoothstep(-.015,.12,reflected.y) * (${mask});
    totalEmissiveRadiance += min(imageColor, vec3(2.)) * strength * (.55 + .45*fresnel);
  `);
}

export function wallMaterials(concrete, sky) {
  const software = !sky;
  const result = {};
  for (const [key, [wall, pane, trim, style]] of Object.entries(wallPalettes)) {
    const texture = document.createElement('canvas');
    texture.width = texture.height = 256;
    const ctx = texture.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 128, 128);
    const surface = concrete;
    if (surface) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = .38;
      ctx.drawImage(surface.image, 0, 0, 128, 128);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (style === 'residential') {
      glass(ctx, 27, 29, 73, 68, pane, true);
      ctx.fillStyle = '#302f2b20'; ctx.fillRect(0, 1, 128, 4);
    } else {
      const inset = { metal: 6, modern: 9 }[style];
      glass(ctx, inset, 15, 128 - inset * 2, 94, pane, style === 'modern');
      ctx.fillStyle = trim;
      ctx.fillRect(0, 108, 128, 4);
      ctx.fillRect(0, 13, 128, 2);
      if (style === 'metal') {
        for (let i = 0; i < 128; i += 16) {
          ctx.fillStyle = '#1c221d40'; ctx.fillRect(i + 4, 0, 5, 128);
          ctx.fillStyle = wall; ctx.fillRect(i, 0, 2.3, 128);
          ctx.fillStyle = '#fbebd23a'; ctx.fillRect(i + 1, 0, 1, 128);
        }
      }
    }

    const luminous = document.createElement('canvas');
    luminous.width = luminous.height = 64;
    const mask = luminous.getContext('2d');
    mask.fillStyle = '#ffca78';
    const inset = style === 'residential' ? 14 : 4;
    if (style === 'residential') mask.fillRect(inset, 15, 36, 33);
    else {
      mask.fillRect(inset, 8, 64 - inset * 2, 45);
    }
    const options = {
      color: '#f3f2ed', map: canvasTexture(texture, surface?.anisotropy || 1),
      emissive: '#090804', emissiveMap: canvasTexture(luminous, 1), emissiveIntensity: 0,
    };
    result[key] = software ? new T.MeshLambertMaterial(options) : new T.MeshStandardMaterial({
      ...options, roughness: .77,
      metalness: style === 'metal' ? .12 : 0,
    });
    // Vary individual rooms and reflect the horizon only through the glazing mask.
    if (!software) result[key].onBeforeCompile = shader => {
      reflectSky(shader,sky,'lightMask.r * (.43 + seed * .25)');
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        vec3 lightMask = texture2D(emissiveMap, vEmissiveMapUv).rgb;
        vec2 room = floor(vMapUv);
        float seed = fract(sin(dot(room, vec2(12.9898,78.233))) * 43758.5453);
        totalEmissiveRadiance *= lightMask * smoothstep(.56,.82,seed);
        vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float horizon = smoothstep(-.08, .12, ray.y + .045 * sin(ray.x * 32.));
        float pane = lightMask.r;
        vec3 reflectedSky = mix(vec3(.018,.026,.033), vec3(.22,.34,.43), horizon);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (.16 + seed * .48) + reflectedSky * .74, pane * .9);
      `);
    };
  }
  return result;
}
