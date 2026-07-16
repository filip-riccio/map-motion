import {
	buildPreview, cancelRender, cleanPreview, createScene, createSceneFolder, deleteRender, deleteScene, deleteSceneFolder,
	enqueueRender, getPreviewProgress, getScene, listRenders, listResolveLinks, listSceneFolders, listScenes, retryRender,
	updateScene, updateSceneFolder
} from '$lib/remote/editor.remote';
import type { CacheStatus, MapMotionBackend, QueryState, ResolveContext } from './types';

function staticQuery<T>(value: T): QueryState<T> {
	return { current: value, refresh: async () => {} };
}

export const remoteBackend: MapMotionBackend = {
	workflow: false,
	listScenes: () => listScenes() as QueryState<ReturnType<MapMotionBackend['listScenes']>['current'] extends infer T ? NonNullable<T> : never>,
	listSceneFolders: () => listSceneFolders() as QueryState<ReturnType<MapMotionBackend['listSceneFolders']>['current'] extends infer T ? NonNullable<T> : never>,
	listResolveLinks: () => listResolveLinks() as QueryState<ReturnType<MapMotionBackend['listResolveLinks']>['current'] extends infer T ? NonNullable<T> : never>,
	listRenders: () => listRenders() as QueryState<ReturnType<MapMotionBackend['listRenders']>['current'] extends infer T ? NonNullable<T> : never>,
	getPreviewProgress: () => getPreviewProgress() as QueryState<{ running: boolean; progress: number; stage: string }>,
	getResolveContext: () => staticQuery<ResolveContext>({ connected: false, resolveVersion: '', page: null, project: null, timeline: null, item: null, composition: null }),
	getCacheStatus: () => staticQuery<CacheStatus>({ bytes: 0, limit: 1024 ** 3, files: 0 }),
	getScene,
	createScene,
	updateScene,
	deleteScene,
	createSceneFolder,
	updateSceneFolder,
	deleteSceneFolder,
	enqueueRender,
	deleteRender,
	cancelRender,
	retryRender,
	cleanPreview,
	buildPreview,
	clearTileCache: async () => ({ bytes: 0, limit: 1024 ** 3, files: 0 }),
	insertRender: async () => { throw new Error('Render & Insert is available inside the Resolve Workflow Integration.'); },
	updateRenderInResolve: async () => { throw new Error('Render & Update is available inside the Resolve Workflow Integration.'); },
	bindSelected: async () => { throw new Error('Fusion bindings are available inside the Resolve Workflow Integration.'); },
	mapStyle: async (theme) => `/api/map-style/${theme}`,
	previewUrl: (version) => `/assets/preview/preview.mp4${version ? `?v=${version}` : ''}`,
	assetUrl: (job, name) => `/assets/renders/${job.id}/${name}`
};
