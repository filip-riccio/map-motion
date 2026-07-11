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

export type Scene = OutputSettings & {
	id: string;
	name: string;
	moves: Moves;
	created: number;
	updated: number;
};

export type SceneSummary = Omit<Scene, 'moves'>;

export type RenderJob = OutputSettings & {
	id: string;
	sceneId: string | null;
	sceneName: string;
	frames: number;
	status: 'queued' | 'running' | 'complete' | 'failed' | 'cancelled';
	progress: number;
	stage: string;
	created: number;
	completed?: number;
	error?: string;
};

export type Camera = { lon: number; lat: number; zoom: number };
