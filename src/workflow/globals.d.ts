import type { MapThemeId, RenderJob, ResolveLink, Scene, SceneFolder, SceneSummary } from '$lib/types';
import type { CacheStatus, RenderInput, ResolveContext, SceneInput } from '$lib/backend/types';

declare global {
	interface Window {
		mapMotion?: {
			backend: {
				listScenes(): Promise<SceneSummary[]>;
				listSceneFolders(): Promise<SceneFolder[]>;
				listResolveLinks(): Promise<ResolveLink[]>;
				listRenders(): Promise<RenderJob[]>;
				getPreviewProgress(): Promise<{ running: boolean; progress: number; stage: string }>;
				getResolveContext(): Promise<ResolveContext>;
				getCacheStatus(): Promise<CacheStatus>;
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
				buildPreview(input: { moves: Scene['moves']; theme: MapThemeId; width: number; height: number; fps: number }): Promise<{ video: string; width: number; height: number; fps: number; frames: number }>;
				clearTileCache(): Promise<CacheStatus>;
				insertRender(id: string): Promise<{ message: string }>;
				updateRender(id: string): Promise<{ message: string }>;
				bindSelected(mode: 'anchor' | 'plane'): Promise<{ message: string }>;
				getMapStyle(theme: MapThemeId): Promise<Record<string, unknown>>;
			};
		};
	}
}

export {};
