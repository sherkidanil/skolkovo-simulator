export function rendererBackend(renderer) {
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '';
  if (/swiftshader|llvmpipe|softpipe|software raster|basic render|warp\b/i.test(name)) return 'software';
  return debug && name ? 'gpu' : 'unknown';
}

export function renderBudget(backend) {
  const software = backend === 'software';
  const profile = initial => ({ initial, scale: initial, elapsed: 0, frames: 0, slow: 0, recovery: 0 });
  const aerial = profile(software ? .395 : 1);
  const ground = profile(software ? .55 : 1);

  return {
    ratio(quality, preference, overview) {
      const view = overview ? aerial : ground;
      const limit = quality === 'balanced' ? view.scale :
        quality === 'fast' ? (software ? .43 : .68) : (software ? 1 : 1.55);
      return Math.max(.34, Math.min(devicePixelRatio || 1, limit) * preference);
    },
    sample(seconds, active, overview) {
      const view = overview ? aerial : ground;
      if (!active || seconds > .45) {
        view.elapsed = view.frames = view.slow = view.recovery = 0;
        return false;
      }
      view.elapsed += seconds;
      view.frames++;
      if (seconds > .037) view.slow++;
      if (view.elapsed < 1.15) return false;

      const oldScale = view.scale;
      if (view.slow / view.frames > .14 || view.elapsed / view.frames > .034) {
        view.scale = Math.max(software ? .34 : .58, view.scale * .86);
        view.recovery = 0;
      } else if (view.slow === 0 && view.elapsed / view.frames < .026) {
        if (++view.recovery >= 4) {
          view.scale = Math.min(view.initial, view.scale + .045);
          view.recovery = 0;
        }
      } else view.recovery = 0;
      view.elapsed = view.frames = view.slow = 0;
      return oldScale !== view.scale;
    },
  };
}
