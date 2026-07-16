const { BrowserWindow } = require('electron');
const { createHash } = require('node:crypto');
const { createReadStream, existsSync } = require('node:fs');
const { mkdir, readFile, readdir, rename, rm, stat, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { themedStyle } = require('./style.js');

const FFMPEG_CANDIDATES = process.platform === 'darwin'
  ? [path.join(__dirname, '..', 'bin', 'ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg']
  : process.platform === 'win32' ? ['ffmpeg.exe'] : ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'];

function executable(candidates) { return candidates.find((candidate) => !candidate.includes('/') || existsSync(candidate)) || candidates.at(-1); }
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    const abort = () => child.kill('SIGTERM');
    options.signal?.addEventListener('abort', abort, { once: true });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output = `${output}${chunk}`.slice(-16000); options.onOutput?.(String(chunk)); });
    child.once('error', reject);
    child.once('close', (code) => {
      options.signal?.removeEventListener('abort', abort);
      if (options.signal?.aborted) reject(Object.assign(new Error('Render cancelled'), { name: 'AbortError' }));
      else if (code === 0) resolve();
      else reject(new Error(output || `${command} exited with code ${code}`));
    });
  });
}
function bezier(curve, x) {
  let low = 0, high = 1, t = x;
  for (let index = 0; index < 24; index += 1) {
    const bx = 3 * curve[0] * (1 - t) ** 2 * t + 3 * curve[2] * (1 - t) * t ** 2 + t ** 3;
    if (bx < x) low = t; else high = t;
    t = (low + high) / 2;
  }
  return 3 * curve[1] * (1 - t) ** 2 * t + 3 * curve[3] * (1 - t) * t ** 2 + t ** 3;
}
function sample(keys, frame, property) {
  if (frame <= Number(keys[0].frame)) return Number(keys[0][property]);
  for (let index = 0; index < keys.length - 1; index += 1) {
    const start = keys[index], end = keys[index + 1];
    if (frame <= Number(end.frame)) {
      const span = Number(end.frame) - Number(start.frame);
      const progress = span === 0 ? 1 : bezier(start.ease, (frame - Number(start.frame)) / span);
      return Number(start[property]) + (Number(end[property]) - Number(start[property])) * progress;
    }
  }
  return Number(keys.at(-1)[property]);
}
function camerasFor(moves, count = moves.frames, frameStep = 1) {
  return Array.from({ length: count }, (_, index) => {
    const frame = index * frameStep;
    return { frame, lon: sample(moves.move, frame, 'lon'), lat: sample(moves.move, frame, 'lat'), zoom: sample(moves.zoom, frame, 'zoom'), rot: 0 };
  });
}
function previewPlan(moves, settings) {
  const scale = Math.min(1, 640 / settings.width, 360 / settings.height);
  const width = Math.max(64, Math.floor(settings.width * scale / 2) * 2);
  const height = Math.max(64, Math.floor(settings.height * scale / 2) * 2);
  const fps = Math.min(15, settings.fps);
  const frames = Math.max(1, Math.round(((moves.frames - 1) / settings.fps) * fps) + 1);
  return { width, height, fps, frames, frameStep: frames > 1 ? (moves.frames - 1) / (frames - 1) : 1 };
}
function mercator(lon, lat) {
  const radians = Math.max(-85.051129, Math.min(85.051129, lat)) * Math.PI / 180;
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2];
}
function fusionCamera(cameras, width, height) {
  const reference = cameras[0], [refX, refY] = mercator(reference.lon, reference.lat);
  return { version: 1, reference_frame: reference.frame, width, height, transforms: cameras.map((camera) => {
    const [centerX, centerY] = mercator(camera.lon, camera.lat);
    const dx = ((refX - centerX + 0.5) % 1 + 1) % 1 - 0.5, dy = refY - centerY;
    const world = 512 * 2 ** camera.zoom;
    const x = width / 2 + world * dx, y = height / 2 + world * dy;
    return { frame: camera.frame, center: [x / width, 1 - y / height], size: 2 ** (camera.zoom - reference.zoom), angle: camera.rot - reference.rot };
  }) };
}
async function hashFile(file) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => { const stream = createReadStream(file); stream.on('data', (chunk) => hash.update(chunk)); stream.on('end', resolve); stream.on('error', reject); });
  return hash.digest('hex');
}
async function asset(file, role) { const info = await stat(file); return { file: path.basename(file), role, bytes: info.size, sha256: await hashFile(file) }; }
async function createCapture(width, height) {
  const window = new BrowserWindow({ show: false, width, height, useContentSize: true, frame: false, transparent: false, backgroundColor: '#000000', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  await window.loadFile(path.join(__dirname, '..', 'capture', 'index.html'));
  window.setContentSize(width, height);
  return window;
}
async function captureFrames(cameras, settings, theme, directory, progress, signal) {
  await mkdir(directory, { recursive: true });
  const window = await createCapture(settings.width, settings.height);
  try {
    const style = await themedStyle(theme);
    await window.webContents.executeJavaScript(`window.mapMotionCapture.initialize(${JSON.stringify(style)}, ${JSON.stringify(cameras[0])})`, true);
    for (let index = 0; index < cameras.length; index += 1) {
      if (signal?.aborted) throw Object.assign(new Error('Render cancelled'), { name: 'AbortError' });
      await window.webContents.executeJavaScript(`window.mapMotionCapture.frame(${JSON.stringify(cameras[index])})`, true);
      const image = await window.webContents.capturePage();
      await writeFile(path.join(directory, `frame_${String(index).padStart(5, '0')}.png`), image.toPNG());
      progress(0.02 + 0.78 * (index + 1) / cameras.length, 'Rendering map frames');
    }
  } finally { if (!window.isDestroyed()) window.destroy(); }
}
async function encodeVideo(frames, destination, settings, codec, progress, range, signal) {
  const ffmpeg = executable(FFMPEG_CANDIDATES);
  const codecArgs = codec === 'prores'
    ? ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
    : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p'];
  await run(ffmpeg, ['-y', '-framerate', String(settings.fps), '-i', path.join(frames, 'frame_%05d.png'), '-frames:v', String(settings.frames), ...codecArgs, '-movflags', '+faststart', destination], {
    signal,
    onOutput(text) { const match = /frame=\s*(\d+)/.exec(text); if (match) progress(range[0] + (range[1] - range[0]) * Math.min(Number(match[1]), settings.frames) / settings.frames, codec === 'prores' ? 'Encoding Fusion plate' : 'Encoding preview'); }
  });
}
async function zipFrames(frames, destination, signal) {
  if (process.platform === 'win32') throw new Error('ZIP export requires a packaged zip utility on Windows.');
  await run('/usr/bin/zip', ['-q', '-0', '-r', destination, '.'], { cwd: frames, signal });
}
async function render(input, output, options = {}) {
  const cameras = camerasFor(input.moves, options.frames || input.moves.frames, options.frameStep || 1);
  const settings = { width: input.width, height: input.height, fps: input.fps, frames: cameras.length };
  const temporary = path.join(output, '.rendering');
  const frames = path.join(temporary, 'frames');
  await rm(temporary, { recursive: true, force: true });
  await mkdir(temporary, { recursive: true });
  try {
    options.progress?.(0.01, 'Preparing');
    await captureFrames(cameras, settings, input.theme, frames, options.progress || (() => {}), options.signal);
    await encodeVideo(frames, path.join(temporary, 'preview.mp4'), settings, 'h264', options.progress || (() => {}), [0.8, 0.88], options.signal);
    const camera = fusionCamera(cameras, settings.width, settings.height);
    await writeFile(path.join(temporary, 'camera.json'), `${JSON.stringify(camera, null, 2)}\n`);
    await writeFile(path.join(temporary, 'moves.json'), `${JSON.stringify(input.moves, null, 2)}\n`);
    const outputs = ['preview.mp4', 'camera.json', 'moves.json'];
    if (options.final) {
      await encodeVideo(frames, path.join(temporary, 'map_plate_prores422hq.mov'), settings, 'prores', options.progress || (() => {}), [0.88, 0.95], options.signal);
      options.progress?.(0.96, 'Packing image sequence');
      await zipFrames(frames, path.join(temporary, 'image_sequence.zip'), options.signal);
      const plate = path.join(temporary, 'map_plate_prores422hq.mov'), zip = path.join(temporary, 'image_sequence.zip'), cameraFile = path.join(temporary, 'camera.json');
      const manifest = {
        schema: 'network.filip.map-motion.fusion', version: 2, render_id: options.renderId, scene_id: input.sceneId, scene_name: input.sceneName,
        scene_revision: createHash('sha256').update(JSON.stringify({ moves: input.moves, width: input.width, height: input.height, fps: input.fps, theme: input.theme })).digest('hex'),
        map_theme: input.theme,
        scene_snapshot: { schema: 'network.filip.map-motion.scene', version: 1, id: input.sceneId, name: input.sceneName, map_theme: input.theme, output: { width: input.width, height: input.height, fps: { numerator: input.fps, denominator: 1 }, frame_count: input.moves.frames }, animation: input.moves, revision: input.revision || 1 },
        created_at: new Date().toISOString(), projection: { name: 'web-mercator', epsg: 3857, world_size_at_zoom_0: 512, pitch: 0, wrap: 'shortest-longitude' },
        format: { width: settings.width, height: settings.height, pixel_aspect: 1, fps: { numerator: settings.fps, denominator: 1 }, frame_count: settings.frames, start_frame: 0 },
        camera_samples: cameras, assets: await Promise.all([asset(plate, 'plate'), asset(zip, 'frames'), asset(cameraFile, 'camera')])
      };
      await writeFile(path.join(temporary, 'fusion_manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
      outputs.push('map_plate_prores422hq.mov', 'image_sequence.zip', 'fusion_manifest.json');
    }
    await mkdir(output, { recursive: true });
    for (const name of outputs) { await rm(path.join(output, name), { force: true, recursive: true }); await rename(path.join(temporary, name), path.join(output, name)); }
    options.progress?.(1, 'Ready');
    return { ...settings, cameras };
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
module.exports = { render, previewPlan, fusionCamera, camerasFor };
