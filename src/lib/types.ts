export type Ease = [number, number, number, number];

export type MoveKey = {
	frame: number;
	lon: number;
	lat: number;
	ease: Ease;
};

export type ZoomKey = {
	frame: number;
	zoom: number;
	ease: Ease;
};

export type Moves = {
	version: 1;
	frames: number;
	move: MoveKey[];
	zoom: ZoomKey[];
};

export type OutputSettings = { width: number; height: number; fps: number };
export type MapThemeId = 'filip-light' | 'midnight' | 'paper' | 'slate' | 'ember';

export type Scene = OutputSettings & {
	id: string;
	name: string;
	folderId: string | null;
	theme: MapThemeId;
	moves: Moves;
	created: number;
	updated: number;
	revision?: number;
};

export type SceneSummary = Omit<Scene, 'moves'>;

export type SceneFolder = {
	id: string;
	name: string;
	parentId: string | null;
	created: number;
	updated: number;
};

export type ResolveLink = {
	id: string;
	sceneId: string;
	renderId: string;
	projectId: string;
	projectName: string;
	timelineId: string;
	timelineName: string;
	clipName: string;
	resolveVersion: string;
	machine: string;
	linkedAt: number;
	lastSeen: number;
};

export type RenderJob = OutputSettings & {
	id: string;
	sceneId: string | null;
	sceneName: string;
	theme: MapThemeId;
	frames: number;
	status: 'queued' | 'running' | 'complete' | 'failed' | 'cancelled';
	progress: number;
	stage: string;
	created: number;
	completed?: number;
	fusionVersion?: 2;
	fusionPlate?: string;
	error?: string;
};

export type Camera = { lon: number; lat: number; zoom: number };
