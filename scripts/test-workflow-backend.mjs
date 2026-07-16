import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = await mkdtemp(path.join(os.tmpdir(), 'map-motion-backend-'));
process.env.MAP_MOTION_DATA_ROOT = root;
const storage = await import('../workflow-integration/src/backend/storage.js').then((module) => module.default);
const { themedStyle } = await import('../workflow-integration/src/backend/style.js').then((module) => module.default);
const moves = { version: 1, frames: 25, move: [{ frame: 0, lon: 1, lat: 2, ease: [0.4, 0, 0.2, 1] }, { frame: 24, lon: 3, lat: 4, ease: [0.4, 0, 0.2, 1] }], zoom: [{ frame: 0, zoom: 5, ease: [0.4, 0, 0.2, 1] }, { frame: 24, zoom: 7, ease: [0.4, 0, 0.2, 1] }] };
const input = { name: 'Perth flyover', folderId: null, theme: 'paper', width: 1920, height: 1080, fps: 25, moves };
try {
	const folder = await storage.saveFolder('project-A', { name: 'Maps', parentId: null });
	const scene = await storage.saveScene('project-A', { ...input, folderId: folder.id });
	assert.equal(scene.revision, 1);
	assert.equal((await storage.listScenes('project-A')).length, 1);
	assert.equal((await storage.listScenes('project-B')).length, 0, 'scenes must be project-scoped');
	const document = JSON.parse(await readFile(path.join(storage.projectDirectory('project-A'), `${scene.id}.mm`), 'utf8'));
	assert.equal(document.schema, 'network.filip.map-motion.scene');
	assert.deepEqual(document.output.fps, { numerator: 25, denominator: 1 });
	const updated = await storage.saveScene('project-A', { ...input, id: scene.id, name: 'Perth update', folderId: folder.id });
	assert.equal(updated.revision, 2);
	await storage.saveResolveLink('project-A', { sceneId: scene.id, renderId: 'render-1', projectId: 'project-A', projectName: 'A', timelineId: 'timeline', timelineName: 'Main', clipName: 'Map', resolveVersion: '20', machine: 'test' });
	assert.equal((await storage.listResolveLinks('project-A')).length, 1);
	await assert.rejects(() => storage.saveScene('project-A', { ...input, width: 50000 }), /dimensions/);
	await storage.deleteFolder('project-A', folder.id);
	assert.equal((await storage.getScene('project-A', scene.id)).folderId, null);
	const light = await themedStyle('filip-light');
	const dark = await themedStyle('midnight');
	assert.match(light.sources.openmaptiles.url, /^map-motion-tile:/);
	assert.notEqual(light.layers[0].paint['background-color'], dark.layers[0].paint['background-color']);
	console.log('Workflow storage, .mm schema, project scope, validation, and map-style tests passed');
} finally { await rm(root, { recursive: true, force: true }); }
