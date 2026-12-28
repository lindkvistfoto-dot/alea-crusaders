import { mapLayerVisibility } from './map-layer-visibility.js';
import { lightDensity, roomLamp } from './prometheus/room-light.js';
import { groundWindow } from './prometheus/ground-window.js';
import { Application, BlurFilter, Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import { wallStrip, bakeWall } from './kartakademin-surfaces.js';
import { bakeFlameParts, flames, flameWeights } from './kartakademin-flame.js';
import { isFree, prepareFreeSight } from './kartakademin-mask.js';
import { blockers, directionalReach, isBlocked, parallelBeamQuads, resolveOrigin, roomVisibility, visibilityPolygon } from './kartakademin-geometry.js';

export async function mountLighting(host, map, readCamera, film = false) {
  const app = new Application();
  let lightTexture, target, frame, imageTexture;
  let destroyed = false;
  let resizeObserver, bitmap, presentation;
  const projections = new Map();
  const wallProjections = new Map();
  function releaseProjection(entry) {
    for (const part of entry.parts) part.texture.destroy(true);
  }
  const beamTextures = new Map();
  function beamTexture(shape, softness) {
    const key = shape + ':' + softness;
    if (!beamTextures.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const pixels = ctx.createImageData(128, 128);
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        const nx = (x + .5) / 64 - 1, ny = (y + .5) / 64 - 1;
        const edge = shape === 'parallel' ? Math.max(Math.abs(ny), nx) : Math.hypot(nx, ny);
        const alpha = Math.max(0, Math.min(1, (1 - edge) / Math.max(.015, softness)));
        const offset = (y * 128 + x) * 4;
        pixels.data.fill(255, offset, offset + 3);
        pixels.data[offset + 3] = 255 * alpha;
      }
      ctx.putImageData(pixels, 0, 0);
      if (beamTextures.size >= 24) {
        const oldest = beamTextures.keys().next().value;
        // Evict after the currently assembled frame has discarded its sprites.
        retiredTextures.push(beamTextures.get(oldest));
        beamTextures.delete(oldest);
      }
      beamTextures.set(key, Texture.from(canvas));
    }
    return beamTextures.get(key);
  }
  const retiredTextures = [];
  const output = document.createElement('canvas');
  output.width = output.height = 128;
  const context = output.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(1, '#ffffff00');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  try {
    // Bake lighting once in map coordinates. The adventure camera samples the
    // original artwork separately at the resolution of the visible viewport.
    await app.init({ width: 1, height: 1, preference: 'webgl',
      background: 0, backgroundAlpha: readCamera ? 0 : 1, autoStart: false, sharedTicker: false });
    bitmap = await createImageBitmap(await (await fetch(map.image_url)).blob());
    const gl = app.renderer.gl;
    const limit = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : app.renderer.gpu?.device?.limits.maxTextureDimension2D;
    const longestSide = Math.max(bitmap.width, bitmap.height);
    if (limit > 0 && longestSide > limit) {
      const resized = await createImageBitmap(bitmap, {
        resizeWidth: Math.max(1, Math.round(bitmap.width * limit / longestSide)),
        resizeHeight: Math.max(1, Math.round(bitmap.height * limit / longestSide)),
        resizeQuality: 'high',
      });
      bitmap.close();
      bitmap = resized;
    }
    const ceiling = gl ? Math.min(limit,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) : limit;
    const scale = lightDensity(map,bitmap,ceiling,film);
    const width = Math.max(1, Math.round(map.width * scale));
    const height = Math.max(1, Math.round(map.height * scale));
    if (!readCamera) app.renderer.resize(width,height);
    imageTexture = Texture.from(bitmap);
    lightTexture = Texture.from(output);
    target = RenderTexture.create({ width, height });
    const world = new Container();
    const scene = new Container();
    app.stage.addChild(scene);
    const background = new Sprite(imageTexture);
    background.width = map.width;
    background.height = map.height;
    world.addChild(background);
    const shade = new Sprite(target);
    shade.width = map.width;
    shade.height = map.height;
    shade.blendMode = 'multiply';
    world.addChild(shade);
    const discovery = new Graphics();
    world.addChild(discovery);
    world.mask = discovery;
    const blurLayer = new Container();
    const blurred = new Sprite(imageTexture);
    blurred.width = map.width;
    blurred.height = map.height;

    const roomBlur = new BlurFilter({ strength: 1.5, quality: 2 });
    blurred.filters = [roomBlur];
    const unexplored = new Graphics();
    blurred.tint = 0xdddddd;
    blurLayer.addChild(blurred, unexplored);
    blurLayer.mask = unexplored;
    const unknown = new Graphics();
    if (readCamera) scene.addChild(new Graphics().rect(0, 0, map.width, map.height).fill(0));
    scene.addChild(world, blurLayer, unknown);
    scene.scale.set(width / map.width, height / map.height);
    const lightmap = new Container();
    lightmap.scale.copyFrom(scene.scale);
    const ambient = new Graphics();
    lightmap.addChild(ambient);
    let lights = [], lamps = [], animated = false;
    app.canvas.className = 'kartakademin-canvas';
    app.canvas.setAttribute('aria-hidden', 'true');

    let cameraDirty = Boolean(readCamera), lightDirty = true, previous;
    function applyCamera() {
      cameraDirty = false;
      const camera = readCamera();
      const { x, y, scale:zoom } = camera;
      if (!camera.width || !camera.height) {
        previous = undefined;
        return false;
      }
      const matrix = host.prometheusGroundMatrix;
      const { left, top, width:w, height:h } = groundWindow(matrix, camera, map);
      const density = Math.min(window.devicePixelRatio || 1, limit > 0 ? limit / Math.max(w, h) : Infinity);
      // Pixi rounds the backing store to physical pixels. Compare requested
      // dimensions so fractional DPR cannot force repeated resizes.
      const projected = Boolean(matrix), parent = app.canvas.parentNode;
      const resize = !previous || previous.w !== w || previous.h !== h || previous.density !== density;
      const layout = resize || previous.left !== left || previous.top !== top || previous.projected !== projected;
      if (!layout && previous.x === x && previous.y === y && previous.zoom === zoom && previous.parent === parent) return false;
      if (resize) app.renderer.resize(w, h, density);
      if (layout) {
        const style = app.canvas.style;
        style.left = projected ? left + 'px' : '';
        style.top = projected ? top + 'px' : '';
        style.width = projected ? w + 'px' : '';
        style.height = projected ? h + 'px' : '';
      }
      scene.position.set(x - left, y - top);
      scene.scale.set(zoom);
      roomBlur.strength = 7 * zoom / scale;
      previous = { x, y, zoom, left, top, w, h, density, projected, parent };
      return true;
    }
    function syncCamera() {
      if (!readCamera || destroyed) return;
      cameraDirty = true;
      schedule();
    }

    function paint(time) {
      if (destroyed || gl?.isContextLost()) return;
      for (const { sprites, light, flame } of lights) {
        const magic = light.type === 'magiskt';
        const phase = time / (magic ? 1250 : light.type === 'eldstad' ? 93 : 140);
        const wave = (1 + Math.sin(phase)) / 2;
        const motion = light.motion || 0;
        const power = light.intensity * (1 - motion * wave);
        const weights = flame && flameWeights(phase, motion, flame);
        for (const { sprite, index, sample } of sprites) {
          sprite.alpha = Math.min(1, Math.max(0, power - index)) * (weights && sample !== undefined ? weights[sample] : 1);
        }

      }
      app.renderer.render({ container: lightmap, target, clear: true });
      lightDirty = false;
      app.render();
    }

    // A moving camera and animated lights share one presentation. The
    // lightmap still samples the exact timestamp of every animation frame.
    function schedule() {
      if (!destroyed && !presentation.hidden && !document.hidden &&
          frame === undefined && (animated || cameraDirty)) frame = requestAnimationFrame(tick);
    }
    function tick(time) {
      frame = undefined;
      if (destroyed || !app.canvas.isConnected || document.hidden || presentation.hidden || gl?.isContextLost()) return;
      const moved = cameraDirty && applyCamera();
      if (animated) paint(time);
      else if (moved) app.render();
      schedule();
    }

    // Pixi restores its context, but the light render texture has lost its
    // contents. Refill it from the authorised scene, without reloading art.
    function restore() {
      lightDirty = true;
      resume();
    }
    function resume() {
      if (destroyed) return;
      presentation.refresh();
      if (document.hidden || presentation.hidden || !app.canvas.isConnected || gl?.isContextLost()) {
        cancelAnimationFrame(frame);
        frame = undefined;
        return;
      }
      // A hidden update still computed the authorised room lamps for 3D.
      // Refresh its 2D lightmap before revealing the retained canvas again.
      if (readCamera) applyCamera();
      if (lightDirty || animated) paint(performance.now());
      else app.render();
      schedule();
    }

    function update(config, areas, positions, previewAll = false, moving = null) {
      cancelAnimationFrame(frame);
      frame = undefined;
      // PixiJS 8 validates the optional end index against the current child
      // count. Repeated updates can otherwise leave an invalid range behind.
      while (lightmap.children.length > 1) {
        const child = lightmap.removeChildAt(lightmap.children.length - 1);
        child.destroy({ children: true });
      }
      for (const texture of retiredTextures.splice(0)) texture.destroy(true);
      lights = []; lamps = [];
      discovery.clear();
      unexplored.clear();
      unknown.clear();
      blurLayer.visible = false;
      if (previewAll) discovery.rect(0, 0, map.width, map.height).fill(0xffffff);
      else for (const area of areas) {
        const presentation = roomVisibility(area.status);
        if (presentation === 'blur') blurLayer.visible = true;
        const layer = presentation === 'sharp' ? discovery : presentation === 'blur' ? unexplored : unknown;
        const d = area.shape_data;
        const color = layer === unknown ? 0 : 0xffffff;
        if (area.shape_type === 'rect') layer.rect(d.x, d.y, d.width, d.height).fill(color);
        else if (d?.points?.length >= 3) layer.poly(d.points.flat()).fill(color);
      }
      const darkness = config.environment === 'outdoor' ? 0 : config.darkness;
      const level = Math.round(255 * (1 - darkness));
      ambient.clear().rect(0, 0, map.width, map.height).fill(level * 0x010101);
      const freeSight = prepareFreeSight(map.width, map.height, config.freeSight);
      const edges = blockers(config.geometry, 'light');
      const wallKey = JSON.stringify(edges);
      const activeProjections = new Set();
      const activeWalls = new Set();
      const faces = config.visibleFaces ?? config.geometry.filter(shape => shape.light && shape.face);
      const faceKey = JSON.stringify(faces);
      const walls = faces.map(wallStrip).filter(Boolean);
      // The player RPC intentionally omits light IDs.
      for (const [slot, light] of config.lights.entries()) {
        const origin = resolveOrigin(light, positions);
        if (!light.on || !origin || !freeSight || !isFree(freeSight, origin) || isBlocked(config.geometry, origin, 'light')) continue;
        const directional = ['solljus', 'manljus'].includes(light.type);
        const beam = directional ? light.beam : '';
        const direction = directional && Number.isFinite(config.north)
          ? light.direction + config.north - 90
          : light.direction;
        const range = (beam ? light.range : directionalReach(light)) * config.pixelsPerMeter;
        if (!(range >= .01) || !(light.intensity > 0)) continue;
        const lamp=roomLamp(light,origin,range);
        if(lamp)lamps.push(lamp);
        const width = (light.beamWidth ?? light.range) * config.pixelsPerMeter;
        const softness = (light.edgeSoftness ?? (light.type === 'manljus' ? 45 : 25)) / 100;
        const layer = new Container();
        // During a drag the existing single projection follows the pointer.
        // Bake the final penumbra once on drop; other flames keep their shading.
        const beingMoved = moving && ((moving.id && light.id === moving.id) ||
          (moving.characterId && light.characterId === moving.characterId));
        const flame = !beingMoved && flames[light.type];
        const sprites = [];
        // White illumination on the multiply target withdraws darkness without
        // recolouring the original stone. Other colours retain their optical tint.
        const neutralFlame = config.lightingModel === 'painted' && flames[light.type] &&
          ['#ffb060', '#ffd59b', '#ff9349'].includes(light.color?.toLowerCase());
        const tint = neutralFlame ? 0xffffff : light.color;
        if (walls.length) {
          const key = JSON.stringify([origin, range, direction, light.aperture, beam, width, softness, wallKey, faceKey]);
          let entry = wallProjections.get(slot);
          if (!entry || entry.key !== key || entry.mask !== freeSight) {
            if (entry) releaseProjection(entry);
            const radians = direction * Math.PI / 180;
            const source = { origin, range, direction: [Math.cos(radians), Math.sin(radians)],
              aperture: light.aperture, beam, width, softness };
            const parts = [];
            for (const wall of walls) {
              const canvas = bakeWall(wall, source, edges, freeSight, scale);
              if (canvas) parts.push({ wall, texture: Texture.from(canvas) });
            }
            entry = { key, mask: freeSight, parts };
            wallProjections.set(slot, entry);
          }
          activeWalls.add(slot);
          // A sibling of the floor mask. Only the marked strip may receive
          // light on the solid side of the baseline.
          for (const { wall, texture } of entry.parts) {
            for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
              const sprite = new Sprite(texture);
              sprite.position.set(...wall.a);
              sprite.rotation = Math.atan2(wall.ty, wall.tx);
              sprite.scale.set(wall.length / texture.width, wall.depth / texture.height);
              sprite.tint = tint;
              sprite.blendMode = 'add';
              lightmap.addChild(sprite);
              sprites.push({ sprite, index });
            }
          }
        }
        if (flame) {
          const key = JSON.stringify([light.type, origin, range, light.direction, light.aperture, config.pixelsPerMeter]);
          let entry = projections.get(slot);
          if (!entry || entry.key !== key || entry.mask !== freeSight || entry.wallKey !== wallKey) {
            if (entry) releaseProjection(entry);
            const parts = bakeFlameParts(origin, range, light, edges, freeSight, map, scale, output, config.pixelsPerMeter)
              .map(({ canvas, x, y }) => ({ texture: Texture.from(canvas), x, y }));
            entry = { key, mask: freeSight, wallKey, parts };
            projections.set(slot, entry);
          }
          activeProjections.add(slot);
          for (const [sample, part] of entry.parts.entries()) {
            for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
              const sprite = new Sprite(part.texture);
              sprite.position.set(part.x, part.y);
              sprite.scale.set(1 / scale);
              sprite.tint = tint;
              sprite.blendMode = 'add';
              layer.addChild(sprite);
              sprites.push({ sprite, index, sample });
            }
          }
          lightmap.addChild(layer);
          lights.push({ sprites, light, flame });
          continue;
        }
        const mask = new Graphics();
        if (beam === 'parallel') {
          const quads = parallelBeamQuads(origin, range, width, direction, edges, freeSight);
          if (!quads.length) { mask.destroy(); layer.destroy(); lights.push({ sprites, light }); continue; }
          for (const quad of quads) mask.poly(quad).fill(0xffffff);
        } else {
          const overhead = beam === 'overhead';
          const radius = overhead ? Math.max(range, width) : range;
          mask.poly(visibilityPolygon(origin, radius, edges, direction, overhead ? 360 : light.aperture, freeSight, Boolean(beingMoved)).flat()).fill(0xffffff);
        }
        const magic = light.type === 'magiskt';
        for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
          const sprite = new Sprite(beam ? beamTexture(beam, softness) : lightTexture);
          sprite.anchor.set(beam === 'parallel' ? 0 : .5, .5);
          sprite.position.set(...origin);
          sprite.width = beam === 'parallel' ? range : range * 2;
          sprite.height = beam === 'parallel' || beam === 'overhead' ? width : range * 2;
          if (beam === 'parallel' || beam === 'overhead') sprite.angle = direction;
          sprite.tint = tint;
          sprite.blendMode = 'add';
          layer.addChild(sprite);
          sprites.push({ sprite, index });
        }
        if (magic && light.motion > 0) {
          const aura = new Sprite(lightTexture);
          aura.anchor.set(.5);
          aura.position.set(...origin);
          aura.width = aura.height = range * 1.08;
          aura.tint = '#f0dcff';
          aura.alpha = Math.min(.4, light.intensity * light.motion * 2);
          aura.blendMode = 'add';
          layer.addChild(aura);
        }
        layer.addChild(mask);
        layer.mask = mask;
        lightmap.addChild(layer);
        lights.push({ sprites, light });
      }
      for (const [id, entry] of projections) {
        if (!activeProjections.has(id)) {
          releaseProjection(entry);
          projections.delete(id);
        }
      }
      for (const [slot, entry] of wallProjections) {
        if (!activeWalls.has(slot)) { releaseProjection(entry); wallProjections.delete(slot); }
      }
      animated = lights.some(({ light }) => light.motion > 0);
      restore();
    }

    function destroy() {
      destroyed = true;
      app.canvas.removeEventListener('webglcontextrestored', restore);
      document.removeEventListener('visibilitychange', resume);
      presentation.disconnect();
      resizeObserver?.disconnect();
      cancelAnimationFrame(frame);
      lightmap.destroy({ children: true });
      app.destroy({ removeView: true }, { children: true });
      for (const entry of projections.values()) releaseProjection(entry);
      projections.clear();
      for (const entry of wallProjections.values()) releaseProjection(entry);
      wallProjections.clear();
      target.destroy(true);
      lightTexture.destroy(true);
      for (const texture of [...beamTextures.values(), ...retiredTextures]) texture.destroy(true);
      imageTexture.destroy(true);
      bitmap.close();
    }

    host.prepend(app.canvas);
    presentation = mapLayerVisibility(host, resume, true);
    if (readCamera) {
      if (!presentation.hidden && !document.hidden && !gl?.isContextLost() && applyCamera()) app.render();
      resizeObserver = new ResizeObserver(syncCamera);
      resizeObserver.observe(host);
    }
    app.canvas.addEventListener('webglcontextrestored', restore);
    document.addEventListener('visibilitychange', resume);
    return { update, syncCamera, resume, destroy, get roomLights(){return lamps;} };
  } catch (error) {
    presentation?.disconnect();
    resizeObserver?.disconnect();
    cancelAnimationFrame(frame);
    if (app.renderer) app.destroy({ removeView: true }, { children: true });
    target?.destroy(true);
    lightTexture?.destroy(true);
    imageTexture?.destroy(true);
    bitmap?.close();
    throw error;
  }
}
