import { campus, center, forecourt, island } from './campus.js';
export function makeMap(canvas, data, places) {
  const ctx = canvas.getContext('2d');
  const layers = {};
  for (const [type, areas] of Object.entries(data.areas)) {
    const path = new Path2D();
    for (const area of areas.flatMap(a => a.place === 'skoltech' ? campus.ground : [a])) {
      if (area.base && area.place === 'technopark') continue;
      for (const ring of [area.ring, ...(area.holes || [])]) {
        path.moveTo(...ring[0]);
        ring.slice(1).forEach(point => path.lineTo(...point));
        path.closePath();
      }
    }
    layers[type] = path;
  }
  const court = new Path2D();
  court.arc(...center,147,0,Math.PI*2);
  court.moveTo(...forecourt[0]);
  for (const point of forecourt.slice(1)) court.lineTo(...point);
  court.closePath();
  const lawn = new Path2D();
  lawn.ellipse(...island,0,0,Math.PI*2);
  const roads = {};
  for (const [width, line] of data.roads) {
    roads[width] ||= new Path2D();
    roads[width].moveTo(...line[0]);
    line.slice(1).forEach(point => roads[width].lineTo(...point));
  }
  const rail = new Path2D();
  for (const line of data.rail) {
    rail.moveTo(...line[0]);
    line.slice(1).forEach(point => rail.lineTo(...point));
  }

  let view = { width: 0, height: 0, x: 0, z: 0, factor: 1 };
  function project(x, z) {
    return [(x - view.x) * view.factor + view.width / 2, (z - view.z) * view.factor + view.height / 2];
  }
  function unproject(x, y) {
    return [(x - view.width / 2) / view.factor + view.x, (y - view.height / 2) / view.factor + view.z];
  }

  const cache = document.createElement('canvas');
  let cached = null;
  function draw(x, z, span, user, mini = false) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    }
    const factor = Math.min(width, height) / span;
    view = { x, z, width, height, factor };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mini) {
      const size = width * 3;
      if (!cached || cached.scale !== factor || Math.abs(cached.x - x) > span * .85 || Math.abs(cached.z - z) > span * .85) {
        cache.width = cache.height = Math.round(size * dpr);
        const surface = cache.getContext('2d');
        surface.scale(dpr, dpr);
        drawStreets(surface, x, z, size, size, factor);
        cached = { x, z, scale: factor };
      }
      ctx.drawImage(cache, (cached.x - x) * factor - width, (cached.z - z) * factor - height, size, size);
    } else drawStreets(ctx, x, z, width, height, factor);
    for (const place of places) {
      const [px, py] = project(...place.point);
      ctx.fillStyle = '#ccfa79'; ctx.strokeStyle = '#131922'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, mini ? 4 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (mini) continue;
      ctx.fillStyle = '#f7f9ff'; ctx.font = '650 13px system-ui';
      ctx.lineWidth = 3; ctx.strokeText(place.name, px + 10, py + 4); ctx.fillText(place.name, px + 10, py + 4);
    }
    if (user) {
      const [px, py] = project(user.x, user.z);
      ctx.save();
      ctx.translate(px, py); ctx.rotate(-user.yaw);
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
      ctx.fillStyle = '#ff7144'; ctx.strokeStyle = '#fffdf3'; ctx.lineWidth = 1.7; ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
  function drawStreets(ctx, x, z, width, height, factor) {
    ctx.fillStyle = '#222732';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(factor, factor);
    ctx.translate(-x, -z);
    const colors = { green: '#263d39', wood: '#2e4841', plaza: '#363843', water: '#376292', building: '#474d57' };
    for (const k of ['green', 'wood', 'plaza', 'water']) {
      if (!layers[k]) continue;
      ctx.fillStyle = colors[k]; ctx.fill(layers[k], 'evenodd');
    }
    ctx.fillStyle=colors.plaza; ctx.fill(court);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [lineWidth, path] of Object.entries(roads)) {
      ctx.lineWidth = Math.max(.6 / factor, +lineWidth);
      ctx.strokeStyle = +lineWidth >= 5.5 ? '#e5d6ac' : +lineWidth > 3.4 ? '#7f817e' : '#455253';
      ctx.stroke(path);
    }
    ctx.fillStyle=colors.green; ctx.fill(lawn);
    ctx.lineWidth = 2.1; ctx.strokeStyle = '#878e99'; ctx.stroke(rail);
    ctx.fillStyle = colors.building; ctx.fill(layers.building, 'evenodd');
    ctx.restore();
  }
  return { draw, unproject };
}
