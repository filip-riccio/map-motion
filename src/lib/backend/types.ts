import type { MapThemeId, Moves, OutputSettings, RenderJob, ResolveLink, Scene, SceneFolder, SceneSummary } from '$lib/types';

export type QueryState<T> = {
	readonly current: T | undefined;
	refresh(): Promise<void>;
};

export type ResolveContext = {
	connected: boolean;
	resolveVersion: string;
	page: string | null;
	project: { id: string; name: string } | null;
	timeline: { id: string; name: string; fps: string; timecode: string; videoTracks: number } | null;
	item: { id: string; name: string; fusionCompositions: number } | null;
	composition: { sceneId: string; renderId: string; toolCount: number } | null;
};

export type CacheStatus = { bytes: number; limit: number; files: number };
export type SceneInput = { name: string; folderId: string | null; theme: MapThemeId; moves: Moves } & OutputSettings;
export type RenderInput = { sceneId: string | null; sceneName: string; theme: MapThemeId; moves: Moves } & OutputSettings;

export interface MapMotionBackend {
	readonly workflow: boolean;
	listScenes(): QueryState<SceneSummary[]>;
	listSceneFolders(): QueryState<SceneFolder[]>;
	listResolveLinks(): QueryState<ResolveLink[]>;
	listRenders(): QueryState<RenderJob[]>;
	getPreviewProgress(): QueryState<{ running: boolean; progress: number; stage: string }>;
	getResolveContext(): QueryState<ResolveContext>;
	getCacheStatus(): QueryState<CacheStatus>;
	getScene(id: string): Promise<Scene>;
	createScene(input: SceneInput): Promise<Scene>;
	updateScene(input: SceneInput & { id: string }): Promise<Scene>;
	deleteScene(id: string): Promise<unknown>;
	createSceneFolder(input: { id?: string; name: string; parentId: string | null }): Promise<SceneFolder>;
	updateSceneFolder(input: { id?: string; name: string; parentId: string | null }): Promise<SceneFolder>;
	deleteSceneFolder(id: string): Promise<unknown>;
	enqueueRender(input: RenderInput): Promise<RenderJob>;
	deleteRender(id: string): Promise<unknown>;
	cancelRender(id: string): Promise<unknown>;
	retryRender(id: string): Promise<RenderJob>;
	cleanPreview(): Promise<unknown>;
	buildPreview(input: { moves: Moves; theme: MapThemeId } & OutputSettings): Promise<{ video: string; width: number; height: number; fps: number; frames: number }>;
	clearTileCache(): Promise<CacheStatus>;
	insertRender(id: string): Promise<{ message: string }>;
	updateRenderInResolve(id: string): Promise<{ message: string }>;
	bindSelected(mode: 'anchor' | 'plane'): Promise<{ message: string }>;
	mapStyle(theme: MapThemeId): Promise<string | Record<string, unknown>>;
	previewUrl(version?: number): string;
	assetUrl(job: RenderJob, name: string): string;
}
