const { app, BrowserWindow, ipcMain, net, protocol } = require('electron');
const { appendFileSync, mkdirSync } = require('node:fs');
const { mkdir } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const storage = require('./backend/storage.js');
const queue = require('./backend/queue.js');
const resolveBackend = require('./backend/resolve.js');
const tileCache = require('./backend/tile-cache.js');
const { themedStyle } = require('./backend/style.js');
const e2e = require('./backend/e2e.js');

protocol.registerSchemesAsPrivileged([
  { scheme: 'map-motion-tile', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  { scheme: 'map-motion-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let mainWindow;
const logDirectory = path.join(os.homedir(), 'Movies', 'Map Motion', 'Diagnostics');
const logPath = path.join(logDirectory, 'workflow.log');
function log(message, error) {
  try { mkdirSync(logDirectory, { recursive: true }); appendFileSync(logPath, `${new Date().toISOString()} ${message}${error ? `: ${error.message || error}\n${error.stack || ''}` : ''}\n`); } catch {}
}
function allowedAsset(name) {
  return new Set(['preview.mp4', 'map_plate_prores422hq.mov', 'image_sequence.zip', 'fusion_manifest.json', 'camera.json', 'moves.json']).has(name);
}
async function mediaResponse(request) {
  try {
    const url = new URL(request.url);
    let file;
    if (url.hostname === 'preview' && url.pathname === '/preview.mp4') file = path.join(storage.PREVIEW, 'preview.mp4');
    else if (url.hostname === 'render') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || !allowedAsset(parts[1])) throw new Error('Media asset is not allowed');
      file = path.join(storage.RENDERS, storage.safeId(parts[0]), parts[1]);
    } else throw new Error('Unknown media URL');
    return net.fetch(pathToFileURL(file).href);
  } catch (error) { return new Response(String(error.message || error), { status: 404 }); }
}
async function currentProjectId() { return resolveBackend.projectId().catch(() => 'unlinked'); }
function handle(name, operation) {
  ipcMain.handle(`backend:${name}`, async (_event, input) => {
    try { return await operation(input); }
    catch (error) { log(`IPC backend:${name} failed`, error); throw error; }
  });
}
function registerHandlers() {
  handle('listScenes', async () => storage.listScenes(await currentProjectId()));
  handle('listSceneFolders', async () => storage.listFolders(await currentProjectId()));
  handle('listResolveLinks', async () => storage.listResolveLinks(await currentProjectId()));
  handle('listRenders', () => queue.list());
  handle('getPreviewProgress', () => queue.previewStatus());
  handle('getResolveContext', () => resolveBackend.context());
  handle('getCacheStatus', () => tileCache.status());
  handle('getScene', async (id) => {
    const scene = await storage.getScene(await currentProjectId(), id);
    if (!scene) throw new Error('Scene not found.');
    return scene;
  });
  handle('createScene', async (input) => storage.saveScene(await currentProjectId(), input));
  handle('updateScene', async (input) => storage.saveScene(await currentProjectId(), input));
  handle('deleteScene', async (id) => storage.deleteScene(await currentProjectId(), id));
  handle('createSceneFolder', async (input) => storage.saveFolder(await currentProjectId(), input));
  handle('updateSceneFolder', async (input) => storage.saveFolder(await currentProjectId(), input));
  handle('deleteSceneFolder', async (id) => storage.deleteFolder(await currentProjectId(), id));
  handle('enqueueRender', async (input) => {
    const projectId = await currentProjectId();
    if (!input?.sceneId) throw new Error('Save the scene before rendering.');
    const scene = await storage.getScene(projectId, input.sceneId);
    if (!scene) throw new Error('Saved scene not found.');
    return queue.enqueue({ sceneId: scene.id, sceneName: scene.name, theme: scene.theme, width: scene.width, height: scene.height, fps: scene.fps, moves: scene.moves, revision: scene.revision }, projectId);
  });
  handle('deleteRender', (id) => queue.remove(id));
  handle('cancelRender', (id) => queue.cancel(id));
  handle('retryRender', async (id) => queue.retry(id, await currentProjectId()));
  handle('cleanPreview', () => queue.cleanPreview());
  handle('buildPreview', (input) => queue.buildPreview(storage.validateInput({ ...input, name: 'Preview', folderId: null })));
  handle('clearTileCache', () => tileCache.clear());
  handle('insertRender', (id) => resolveBackend.insert(id));
  handle('updateRender', (id) => resolveBackend.update(id));
  handle('bindSelected', (mode) => resolveBackend.bindSelected(mode));
  handle('getMapStyle', (theme) => themedStyle(theme));
}
function createWindow() {
  mainWindow = new BrowserWindow({
    show: false, width: 1180, height: 800, minWidth: 820, minHeight: 580, useContentSize: true, backgroundColor: '#111315', title: 'Map Motion',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  mainWindow.setMenu(null);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('render-process-gone', (_event, detail) => log(`Renderer exited (${detail.reason})`));
  mainWindow.once('ready-to-show', () => { mainWindow.show(); mainWindow.focus(); app.focus({ steal: true }); app.dock?.hide(); log('Map Motion window ready'); });
  void mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch((error) => log('Failed to load renderer', error));
  mainWindow.on('closed', () => { mainWindow = undefined; });
}
function cleanup() { resolveBackend.cleanup(); }
process.on('uncaughtException', (error) => log('Uncaught main-process exception', error));
process.on('unhandledRejection', (error) => log('Unhandled main-process rejection', error));
app.whenReady().then(async () => {
  log('Starting Map Motion Workflow Integration');
  await Promise.all([mkdir(storage.ROOT, { recursive: true }), mkdir(storage.CACHE, { recursive: true })]);
  protocol.handle('map-motion-tile', tileCache.handleTile);
  protocol.handle('map-motion-media', mediaResponse);
  registerHandlers(); createWindow();
  setInterval(() => e2e.checkRequest(log), 1000).unref();
  void e2e.checkRequest(log);
}).catch((error) => { log('Workflow Integration startup failed', error); app.quit(); });
app.on('before-quit', cleanup);
app.on('window-all-closed', () => app.quit());
