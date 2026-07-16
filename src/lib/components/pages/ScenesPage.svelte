<script lang="ts">
	import { tick } from 'svelte';
	import CustomSelect, { type SelectItem } from '$lib/components/CustomSelect.svelte';
	import type { OutputSettings, ResolveLink, SceneFolder, SceneSummary } from '$lib/types';

	type NewScene = OutputSettings & { name: string; duration: number; folderId: string | null };
	let {
		scenes, folders, resolveLinks, currentId, defaults, open, create, duplicate, updateMeta, remove, createFolder, updateFolder, removeFolder, importMoves
	}: {
		scenes: SceneSummary[];
		folders: SceneFolder[];
		resolveLinks: ResolveLink[];
		currentId: string | null;
		defaults: OutputSettings & { frames: number };
		open: (id: string) => void;
		create: (scene: NewScene) => void;
		duplicate: (id: string) => void;
		updateMeta: (scene: SceneSummary, input: { name: string; folderId: string | null }) => void;
		remove: (id: string) => void;
		createFolder: (input: { name: string; parentId: string | null }) => void;
		updateFolder: (input: { id: string; name: string; parentId: string | null }) => void;
		removeFolder: (folder: SceneFolder) => void;
		importMoves: (event: Event) => void;
	} = $props();

	let nameInput = $state<HTMLInputElement>();
	let sceneModal = $state(false);
	let folderModal = $state(false);
	let editing = $state<SceneSummary>();
	let editingFolder = $state<SceneFolder>();
	let selectedFolder = $state<string>('all');
	let name = $state('');
	let folderId = $state('root');
	let parentId = $state('root');
	let width = $state(1920);
	let height = $state(1080);
	let fps = $state(30);
	let duration = $state(12);

	function flatten(parent: string | null = null, depth = 0): Array<SceneFolder & { depth: number }> {
		return folders.filter((folder) => folder.parentId === parent).toSorted((a, b) => a.name.localeCompare(b.name)).flatMap((folder) => [
			{ ...folder, depth }, ...flatten(folder.id, depth + 1)
		]);
	}

	let flatFolders = $derived(flatten());
	let folderOptions = $derived<SelectItem[]>([
		{ id: 'root', label: 'Scenes root', description: 'No project or episode folder' },
		...flatFolders.map((folder) => ({ id: folder.id, label: folder.name, depth: folder.depth, description: folder.parentId ? 'Nested folder' : 'Project folder' }))
	]);
	let parentOptions = $derived.by(() => {
		const blocked = new Set(editingFolder ? [editingFolder.id] : []);
		let changed = true;
		while (changed) { changed = false; for (const folder of folders) if (folder.parentId && blocked.has(folder.parentId) && !blocked.has(folder.id)) { blocked.add(folder.id); changed = true; } }
		return folderOptions.filter((item) => item.id === 'root' || !blocked.has(item.id));
	});
	let visibleScenes = $derived.by(() => {
		if (selectedFolder === 'all') return scenes;
		if (selectedFolder === 'root') return scenes.filter((scene) => !scene.folderId);
		const ids = new Set([selectedFolder]);
		let changed = true;
		while (changed) {
			changed = false;
			for (const folder of folders) if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) { ids.add(folder.id); changed = true; }
		}
		return scenes.filter((scene) => scene.folderId && ids.has(scene.folderId));
	});
	let selectedFolderObject = $derived(folders.find((folder) => folder.id === selectedFolder));
	$effect(() => { if (selectedFolder !== 'all' && selectedFolder !== 'root' && !folders.some((folder) => folder.id === selectedFolder)) selectedFolder = 'root'; });

	const linksFor = (sceneId: string) => resolveLinks.filter((link) => link.sceneId === sceneId);
	const directCount = (id: string) => scenes.filter((scene) => scene.folderId === id).length;

	async function showScene(scene?: SceneSummary) {
		editing = scene;
		name = scene?.name ?? '';
		folderId = scene?.folderId ?? (selectedFolder !== 'all' ? selectedFolder : 'root');
		if (!scene) {
			({ width, height, fps } = defaults);
			duration = Number((defaults.frames / defaults.fps).toFixed(2));
		}
		sceneModal = true;
		await tick();
		nameInput?.focus();
	}

	async function showFolder(folder?: SceneFolder) {
		editingFolder = folder;
		name = folder?.name ?? '';
		parentId = folder?.parentId ?? (selectedFolder !== 'all' && selectedFolder !== 'root' ? selectedFolder : 'root');
		folderModal = true;
		await tick();
		nameInput?.focus();
	}

	function submitScene() {
		const value = name.trim();
		if (!value) return;
		const targetFolder = folderId === 'root' ? null : folderId;
		if (editing) updateMeta(editing, { name: value, folderId: targetFolder });
		else create({ name: value, folderId: targetFolder, width, height, fps, duration });
		sceneModal = false;
	}

	function submitFolder() {
		const value = name.trim();
		if (!value) return;
		const targetParent = parentId === 'root' ? null : parentId;
		if (editingFolder) updateFolder({ id: editingFolder.id, name: value, parentId: targetParent });
		else createFolder({ name: value, parentId: targetParent });
		folderModal = false;
	}
</script>

<section class="page">
	<header><h1>Scenes</h1><label class="button">Import .mm / JSON<input hidden type="file" accept="application/json,.json,.mm" onchange={importMoves} /></label><button onclick={() => showFolder()}>New folder</button><button class="primary" onclick={() => showScene()}>New scene</button></header>
	<div class="layout">
		<nav aria-label="Scene folders">
			<button class:active={selectedFolder === 'all'} onclick={() => selectedFolder = 'all'}><span>All scenes</span><em>{scenes.length}</em></button>
			<button class:active={selectedFolder === 'root'} onclick={() => selectedFolder = 'root'}><span>Scenes root</span><em>{scenes.filter((scene) => !scene.folderId).length}</em></button>
			{#each flatFolders as folder (folder.id)}
				<button class:active={selectedFolder === folder.id} style:padding-left={`${10 + folder.depth * 16}px`} onclick={() => selectedFolder = folder.id}><span>{folder.depth ? '↳ ' : '▸ '}{folder.name}</span><em>{directCount(folder.id)}</em></button>
			{/each}
		</nav>
		<div class="content">
			<div class="folder-head">
				<div><strong>{selectedFolder === 'all' ? 'All scenes' : selectedFolder === 'root' ? 'Scenes root' : selectedFolderObject?.name}</strong><small>{visibleScenes.length} scene{visibleScenes.length === 1 ? '' : 's'}</small></div>
				{#if selectedFolderObject}<div><button onclick={() => showFolder(selectedFolderObject)}>Edit folder</button><button class="danger" onclick={() => removeFolder(selectedFolderObject!)}>Delete folder</button></div>{/if}
			</div>
			{#if visibleScenes.length}
				<div class="cards">
					{#each visibleScenes as scene (scene.id)}
						<article class:current={scene.id === currentId}>
							<div class="title"><h2>{scene.name}</h2><span>{scene.theme.replace('-', ' ')}</span></div>
							<p>{scene.width}×{scene.height} · {scene.fps}fps · {new Date(scene.updated).toLocaleString()}</p>
							{#if linksFor(scene.id).length}
								<div class="resolve"><strong>DaVinci Resolve</strong>{#each linksFor(scene.id) as link (link.id)}<span><b>{link.projectName}</b> · {link.timelineName}<small>{link.machine ? `${link.machine} · ` : ''}{new Date(link.lastSeen).toLocaleString()}</small></span>{/each}</div>
							{:else}<div class="resolve empty-link">Not linked to a DaVinci Resolve project yet.</div>{/if}
							<div class="actions"><button class="primary" onclick={() => open(scene.id)}>Open</button><button onclick={() => duplicate(scene.id)}>Duplicate</button><button onclick={() => showScene(scene)}>Edit</button><button class="danger" onclick={() => remove(scene.id)}>Delete</button></div>
						</article>
					{/each}
				</div>
			{:else}<div class="empty">No scenes in this folder.</div>{/if}
		</div>
	</div>
</section>

{#if sceneModal}
	<div class="backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) sceneModal = false; }} onkeydown={(event) => { if (event.key === 'Escape') sceneModal = false; }}>
		<div class="modal" role="dialog" aria-modal="true" aria-labelledby="scene-dialog-title">
			<form onsubmit={(event) => { event.preventDefault(); submitScene(); }}>
				<h2 id="scene-dialog-title">{editing ? 'Edit scene' : 'New scene'}</h2>
				<label>Scene name<input bind:this={nameInput} bind:value={name} required /></label>
				<CustomSelect label="Folder" bind:value={folderId} items={folderOptions} />
				{#if !editing}<div class="fields"><label>Duration (seconds)<input type="number" min="0.1" step="0.1" bind:value={duration} required /></label><label>FPS<input type="number" min="1" max="120" bind:value={fps} required /></label><label>Width<input type="number" min="64" max="7680" step="2" bind:value={width} required /></label><label>Height<input type="number" min="64" max="4320" step="2" bind:value={height} required /></label></div>{/if}
				<div class="modal-actions"><button type="button" onclick={() => sceneModal = false}>Cancel</button><button class="primary" type="submit">{editing ? 'Save changes' : 'Create'}</button></div>
			</form>
		</div>
	</div>
{/if}

{#if folderModal}
	<div class="backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) folderModal = false; }} onkeydown={(event) => { if (event.key === 'Escape') folderModal = false; }}>
		<div class="modal" role="dialog" aria-modal="true" aria-labelledby="folder-dialog-title">
			<form onsubmit={(event) => { event.preventDefault(); submitFolder(); }}>
				<h2 id="folder-dialog-title">{editingFolder ? 'Edit folder' : 'New folder'}</h2>
				<label>Folder name<input bind:this={nameInput} bind:value={name} required /></label>
				<CustomSelect label="Parent folder" bind:value={parentId} items={parentOptions} />
				<div class="modal-actions"><button type="button" onclick={() => folderModal = false}>Cancel</button><button class="primary" type="submit">{editingFolder ? 'Save changes' : 'Create folder'}</button></div>
			</form>
		</div>
	</div>
{/if}

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { display: flex; align-items: center; gap: 10px; margin-bottom: 22px; }
	h1 { margin: 0 auto 0 0; font-size: 22px; }
	.layout { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 16px; }
	nav { align-self: start; overflow: hidden; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	nav button { display: flex; width: 100%; justify-content: space-between; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--dim); text-align: left; }
	nav button:last-child { border-bottom: 0; }
	nav button.active { background: var(--raised); color: var(--text); }
	nav button span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	nav em { color: var(--dim); font: 10px ui-monospace, monospace; font-style: normal; }
	.folder-head { display: flex; min-height: 36px; align-items: flex-start; margin-bottom: 10px; }
	.folder-head > div:first-child { margin-right: auto; }
	.folder-head strong, .folder-head small { display: block; }
	.folder-head small { margin-top: 2px; color: var(--dim); }
	.folder-head > div:last-child { display: flex; gap: 6px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	article.current { border-color: var(--accent); box-shadow: 0 0 0 2px rgb(142 184 220 / .35); }
	.title { display: flex; align-items: center; gap: 8px; }
	h2 { margin: 0 0 6px; font-size: 15px; }
	.title h2 { margin-right: auto; }
	.title span { color: var(--dim); font: 9px ui-monospace, monospace; text-transform: uppercase; }
	p { margin: 0 0 12px; color: var(--dim); font: 11px ui-monospace, monospace; }
	.actions { display: flex; flex-wrap: wrap; gap: 6px; }
	.resolve { display: grid; gap: 5px; margin: 0 0 13px; padding: 9px; border: 1px solid var(--line); border-radius: 5px; background: #131619; font-size: 10px; }
	.resolve > strong { color: var(--dim); font: 9px ui-monospace, monospace; text-transform: uppercase; }
	.resolve span { color: var(--dim); }
	.resolve span b { color: var(--text); }
	.resolve small { display: block; margin-top: 1px; color: #697177; }
	.empty-link { color: #697177; }
	.empty { padding: 30px; border: 1px dashed var(--line); border-radius: 7px; color: var(--dim); }
	.backdrop { position: fixed; z-index: 100; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / .72); backdrop-filter: blur(3px); }
	.modal { width: min(400px, 100%); padding: 20px; border: 1px solid #454c52; border-radius: 10px; background: var(--panel); box-shadow: 0 24px 80px rgb(0 0 0 / .6); }
	.modal h2 { margin-bottom: 18px; font-size: 18px; }
	.modal label { display: block; color: var(--dim); }
	.modal input { width: 100%; margin: 7px 0 18px; }
	.modal .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; margin-top: 14px; }
	.modal-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 20px; }
	@media (max-width: 760px) { .page { padding: 16px; } .layout { grid-template-columns: 1fr; } nav { display: flex; overflow-x: auto; } nav button { flex: 0 0 auto; width: auto; border-right: 1px solid var(--line); border-bottom: 0; } .cards { grid-template-columns: 1fr; } }
</style>
