import type { MapThemeId, RenderJob } from '$lib/types';
import type { CacheStatus, MapMotionBackend, QueryState, ResolveContext } from '$lib/backend/types';

type WorkflowApi = NonNullable<Window['mapMotion']>['backend'];

class WorkflowQuery<T> implements QueryState<T> {
	#value = $state<T>();
	constructor(private readonly load: () => Promise<T>) {}
	get current() { return this.#value; }
	async refresh() { this.#value = await this.load(); }
}

function query<T>(load: () => Promise<T>) {
	const state = new WorkflowQuery(load);
	void state.refresh();
	return state;
}

function api(): WorkflowApi {
	if (!window.mapMotion?.backend) throw new Error('Map Motion preload bridge is unavailable.');
	return window.mapMotion.backend;
}

export const workflowBackend: MapMotionBackend = {
	workflow: true,
	listScenes: () => query(() => api().listScenes()),
	listSceneFolders: () => query(() => api().listSceneFolders()),
	listResolveLinks: () => query(() => api().listResolveLinks()),
	listRenders: () => query(() => api().listRenders()),
	getPreviewProgress: () => query(() => api().getPreviewProgress()),
	getResolveContext: () => query<ResolveContext>(() => api().getResolveContext()),
	getCacheStatus: () => query<CacheStatus>(() => api().getCacheStatus()),
	getScene: (id) => api().getScene(id),
	createScene: (input) => api().createScene(input),
	updateScene: (input) => api().updateScene(input),
	deleteScene: (id) => api().deleteScene(id),
	createSceneFolder: (input) => api().createSceneFolder(input),
	updateSceneFolder: (input) => api().updateSceneFolder(input),
	deleteSceneFolder: (id) => api().deleteSceneFolder(id),
	enqueueRender: (input) => api().enqueueRender(input),
	deleteRender: (id) => api().deleteRender(id),
	cancelRender: (id) => api().cancelRender(id),
	retryRender: (id) => api().retryRender(id),
	cleanPreview: () => api().cleanPreview(),
	buildPreview: (input) => api().buildPreview(input),
	clearTileCache: () => api().clearTileCache(),
	insertRender: (id) => api().insertRender(id),
	updateRenderInResolve: (id) => api().updateRender(id),
	bindSelected: (mode) => api().bindSelected(mode),
	mapStyle: (theme: MapThemeId) => api().getMapStyle(theme),
	previewUrl: (version) => `map-motion-media://preview/preview.mp4${version ? `?v=${version}` : ''}`,
	assetUrl: (job: RenderJob, name: string) => `map-motion-media://render/${job.id}/${name}`
};
