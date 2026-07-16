const { mkdir, readFile, readdir, rename, rm, stat, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const ROOT = process.env.MAP_MOTION_DATA_ROOT || path.join(os.homedir(), 'Movies', 'Map Motion');
const PROJECTS = path.join(ROOT, 'Projects');
const RENDERS = path.join(ROOT, 'Renders');
const CACHE = path.join(ROOT, 'Cache');
const PREVIEW = path.join(ROOT, 'Preview');
const SCHEMA = 'network.filip.map-motion.scene';
const THEMES = new Set(['filip-light', 'midnight', 'paper', 'slate', 'ember']);

function safeId(value) {
  const id = String(value || '');
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id)) throw new Error(`Invalid identifier: ${id}`);
  return id;
}

function safeProjectId(value) {
  const text = String(value || 'unlinked');
  return text.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 160) || 'unlinked';
}

function projectDirectory(projectId) {
  return path.join(PROJECTS, safeProjectId(projectId));
}

function finite(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${name} must be finite`);
  return number;
}

function validateMoves(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.move) || !value.move.length || !Array.isArray(value.zoom) || !value.zoom.length) throw new Error('Invalid move data');
  const frames = Math.trunc(finite(value.frames, 'Frame count'));
  if (frames < 1 || frames > 10000) throw new Error('Frame count must be between 1 and 10000');
  const ease = (input) => {
    if (!Array.isArray(input) || input.length !== 4) throw new Error('Invalid easing curve');
    return input.map((item, index) => finite(item, `Ease ${index}`));
  };
  const move = value.move.map((key) => ({ frame: Math.trunc(finite(key.frame, 'Move frame')), lon: finite(key.lon, 'Longitude'), lat: finite(key.lat, 'Latitude'), ease: ease(key.ease) }));
  const zoom = value.zoom.map((key) => ({ frame: Math.trunc(finite(key.frame, 'Zoom frame')), zoom: finite(key.zoom, 'Zoom'), ease: ease(key.ease) }));
  return { version: 1, frames, move, zoom };
}

function validateInput(input) {
  const name = String(input.name || '').trim().slice(0, 80);
  if (!name) throw new Error('Scene name is required');
  const width = Math.trunc(finite(input.width, 'Width'));
  const height = Math.trunc(finite(input.height, 'Height'));
  const fps = Math.trunc(finite(input.fps, 'FPS'));
  if (width < 64 || width > 7680 || height < 64 || height > 4320) throw new Error('Output dimensions are outside the supported range');
  if (fps < 1 || fps > 120) throw new Error('FPS is outside the supported range');
  const theme = THEMES.has(input.theme) ? input.theme : 'filip-light';
  return { name, width, height, fps, theme, folderId: input.folderId ? safeId(input.folderId) : null, moves: validateMoves(input.moves) };
}

async function atomicJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, file);
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function toScene(document) {
  if (document.schema !== SCHEMA || document.version !== 1) throw new Error(`Unsupported .mm scene schema in ${document.id || 'scene'}`);
  return {
    id: document.id,
    name: document.name,
    folderId: document.folder_id ?? null,
    theme: document.map_theme,
    width: document.output.width,
    height: document.output.height,
    fps: document.output.fps.numerator / document.output.fps.denominator,
    moves: document.animation,
    created: Date.parse(document.created_at),
    updated: Date.parse(document.updated_at),
    revision: document.revision,
  };
}

async function listSceneDocuments(projectId) {
  const directory = projectDirectory(projectId);
  await mkdir(directory, { recursive: true });
  const entries = await readdir(directory);
  const documents = [];
  for (const name of entries.filter((entry) => entry.endsWith('.mm'))) {
    try { documents.push(await readJson(path.join(directory, name))); }
    catch (error) { console.error(`Could not read ${name}:`, error); }
  }
  return documents;
}

async function listScenes(projectId) {
  const scenes = (await listSceneDocuments(projectId)).map(toScene).sort((a, b) => b.updated - a.updated);
  return scenes.map(({ moves, ...summary }) => summary);
}

async function getScene(projectId, id) {
  const document = await readJson(path.join(projectDirectory(projectId), `${safeId(id)}.mm`), null);
  return document ? toScene(document) : null;
}

async function getSceneDocument(projectId, id) {
  return readJson(path.join(projectDirectory(projectId), `${safeId(id)}.mm`), null);
}

async function saveScene(projectId, input) {
  const clean = validateInput(input);
  const previous = input.id ? await getSceneDocument(projectId, input.id) : null;
  const id = previous?.id || (input.id ? safeId(input.id) : crypto.randomUUID().slice(0, 12));
  const now = new Date().toISOString();
  const document = {
    schema: SCHEMA,
    version: 1,
    id,
    name: clean.name,
    folder_id: clean.folderId,
    map_theme: clean.theme,
    output: { width: clean.width, height: clean.height, fps: { numerator: clean.fps, denominator: 1 }, frame_count: clean.moves.frames },
    animation: clean.moves,
    revision: (previous?.revision || 0) + 1,
    created_at: previous?.created_at || now,
    updated_at: now,
    renders: previous?.renders || [],
  };
  await atomicJson(path.join(projectDirectory(projectId), `${id}.mm`), document);
  return toScene(document);
}

async function deleteScene(projectId, id) {
  await rm(path.join(projectDirectory(projectId), `${safeId(id)}.mm`), { force: true });
  const links = await listResolveLinks(projectId);
  await atomicJson(path.join(projectDirectory(projectId), '.resolve-links.json'), links.filter((link) => link.sceneId !== id));
}

function foldersFile(projectId) { return path.join(projectDirectory(projectId), '.folders.json'); }
async function listFolders(projectId) { return (await readJson(foldersFile(projectId), [])).sort((a, b) => a.name.localeCompare(b.name)); }
async function saveFolder(projectId, input) {
  const folders = await listFolders(projectId);
  const name = String(input.name || '').trim().slice(0, 80);
  if (!name) throw new Error('Folder name is required');
  const previous = input.id ? folders.find((item) => item.id === safeId(input.id)) : null;
  const parentId = input.parentId ? safeId(input.parentId) : null;
  if (parentId && !folders.some((item) => item.id === parentId)) throw new Error('Parent folder not found');
  for (let cursor = parentId; cursor;) {
    if (cursor === previous?.id) throw new Error('A folder cannot contain itself');
    cursor = folders.find((item) => item.id === cursor)?.parentId || null;
  }
  const now = Date.now();
  const folder = { id: previous?.id || crypto.randomUUID().slice(0, 12), name, parentId, created: previous?.created || now, updated: now };
  await atomicJson(foldersFile(projectId), previous ? folders.map((item) => item.id === folder.id ? folder : item) : [...folders, folder]);
  return folder;
}
async function deleteFolder(projectId, id) {
  const safe = safeId(id);
  const folders = await listFolders(projectId);
  const folder = folders.find((item) => item.id === safe);
  if (!folder) return;
  await atomicJson(foldersFile(projectId), folders.filter((item) => item.id !== safe).map((item) => item.parentId === safe ? { ...item, parentId: folder.parentId } : item));
  for (const summary of await listScenes(projectId)) if (summary.folderId === safe) {
    const scene = await getScene(projectId, summary.id);
    if (scene) await saveScene(projectId, { ...scene, folderId: folder.parentId });
  }
}

function linksFile(projectId) { return path.join(projectDirectory(projectId), '.resolve-links.json'); }
async function listResolveLinks(projectId) { return readJson(linksFile(projectId), []); }
async function saveResolveLink(projectId, input) {
  const links = await listResolveLinks(projectId);
  const previous = links.find((item) => item.sceneId === input.sceneId && item.timelineId === input.timelineId);
  const now = Date.now();
  const link = { ...input, id: previous?.id || crypto.randomUUID().slice(0, 12), linkedAt: previous?.linkedAt || now, lastSeen: now };
  await atomicJson(linksFile(projectId), previous ? links.map((item) => item.id === previous.id ? link : item) : [...links, link]);
  return link;
}

async function listJobs() {
  await mkdir(RENDERS, { recursive: true });
  const jobs = [];
  for (const id of await readdir(RENDERS)) {
    const job = await readJson(path.join(RENDERS, id, 'job.json'), null);
    if (job) jobs.push(job);
  }
  return jobs.sort((a, b) => b.created - a.created);
}
async function getJob(id) { return readJson(path.join(RENDERS, safeId(id), 'job.json'), null); }
async function saveJob(job) { await atomicJson(path.join(RENDERS, safeId(job.id), 'job.json'), job); }
async function deleteJob(id) { await rm(path.join(RENDERS, safeId(id)), { recursive: true, force: true }); }
async function addRenderRevision(projectId, sceneId, render) {
  const document = await getSceneDocument(projectId, sceneId);
  if (!document) return;
  document.renders = [...(document.renders || []).filter((item) => item.id !== render.id), render].slice(-20);
  await atomicJson(path.join(projectDirectory(projectId), `${safeId(sceneId)}.mm`), document);
}

async function directorySize(directory) {
  let bytes = 0;
  let files = 0;
  try {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) { const child = await directorySize(target); bytes += child.bytes; files += child.files; }
      else { bytes += (await stat(target)).size; files += 1; }
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { bytes, files };
}

module.exports = {
  ROOT, PROJECTS, RENDERS, CACHE, PREVIEW, SCHEMA, atomicJson, safeId, safeProjectId, projectDirectory, validateInput,
  listScenes, getScene, getSceneDocument, saveScene, deleteScene,
  listFolders, saveFolder, deleteFolder, listResolveLinks, saveResolveLink,
  listJobs, getJob, saveJob, deleteJob, addRenderRevision, directorySize,
};
