<script lang="ts">
	const findings = [
		{
			severity: 'P0',
			title: 'No host-level proof',
			body: 'There are no project-owned tests for the Mercator transform, generated Lua, Fusion timing, duplicate imports, or pixel alignment. The integration has not been exercised on this Linux host because Fusion is unavailable here.',
			evidence: 'package.json; render.ts:99–127; repository test search'
		},
		{
			severity: 'P0',
			title: 'MapCamera is not a geographic camera',
			body: 'It transforms artwork authored on the frame-zero map plane. It cannot accept a pin longitude/latitude, keep icons screen-sized, or safely represent a route whose geography was outside frame zero. The audited sample ends with Center ≈ [1.736, 15.591]: valid math, unusable as a normal full-frame authoring canvas.',
			evidence: 'render.ts:104–123; generated camera.json'
		},
		{
			severity: 'P0',
			title: 'The files have no binding contract',
			body: 'The queue exposes separate, generically named downloads. The frame ZIP contains no manifest, render ID, script, fps, dimensions, or checksums. Mixing a sequence and Lua file from different jobs is easy and undetectable.',
			evidence: 'RenderQueuePage.svelte:17–19; render.ts:130–139'
		},
		{
			severity: 'P1',
			title: 'Timing is assumed',
			body: 'Lua starts keys at COMPN_GlobalStart but never inspects plate Global In/Out, trim, frame count, comp fps, or timeline placement. Spatial sync is exact only when the operator manually aligns the plate to the same frame origin.',
			evidence: 'render.ts:125–127; Fusion Global In/Out documentation'
		},
		{
			severity: 'P1',
			title: 'Import is not idempotent or failure-safe',
			body: 'Every run creates another Transform, may auto-connect beside the selected node, and renames it MapCamera. It does not update by render ID or guarantee Unlock/EndUndo after failure.',
			evidence: 'render.ts:127; Fusion AddTool and Lock/Unlock reference'
		},
		{
			severity: 'P1',
			title: 'Resolve and Fusion Studio are conflated',
			body: 'Resolve normally brings Media Pool clips into the graph as MediaIn; standalone Studio has the broader Loader workflow. The current “Fusion Loader: PNGs” instruction needs an explicit target and a tested adapter.',
			evidence: 'Resolve 20 Visual Effects Guide; Fusion 18 Loader manual'
		},
		{
			severity: 'P2',
			title: 'The only movie is a preview',
			body: 'The sample MP4 is H.264 yuv420p. PNG is production quality but creates a 190 MB, 360-file handoff. There is no production 4:4:4 movie, color-space declaration, provenance, or style revision.',
			evidence: 'render.ts:158–169; sample ffprobe and ZIP inspection'
		}
	];

	const approaches = [
		['Bundle v2', 'One ZIP: manifest, checksums, plate, camera and robust importer.', 'Fast patch', 'Good'],
		['Pull importer', 'Installed Resolve/Fusion script lists jobs over LAN and owns ingest, timing and graph setup.', 'Best core', 'Excellent'],
		['Generated .comp', 'Prebuilt graph with relative paths.', 'Convenience only', 'Medium'],
		['MapAnchor Fuse', 'Enter lon/lat in Fusion; evaluate camera data without thousands of keys.', 'Best later UX', 'Excellent'],
		['Flatten overlays', 'Author geo graphics in Map Motion and bake them.', 'Optional fast path', 'Exact']
	];

	const phases = [
		['Prove', 'Run the current 360-frame fixture on the actual Mac. Test frames 0/1001, portrait/landscape and Resolve/Studio. Place known markers and record the workflow.'],
		['Contract', 'Add manifest v2, hashes, job-prefixed names, projection metadata, fps rational, frame count, dimensions, style revision and an atomic bundle.'],
		['Import', 'Build a Resolve-first pull importer. Cache and verify media, set range, create/update a tagged node group, and warn on mismatches. Add Studio as an adapter.'],
		['Plate', 'Use ProRes 422 HQ for smooth Resolve playback while retaining the PNG sequence as the lossless fallback.'],
		['Geo tools', 'Split MapPlane from MapAnchor. Start with anchors selected in Map Motion and baked by the importer; consider a Fuse only after the workflow is stable.']
	];
</script>

<svelte:head>
	<title>Fusion integration audit — Map Motion</title>
	<meta name="description" content="A concise engineering audit of Map Motion's Fusion handoff." />
	<meta name="theme-color" content="#101210" />
</svelte:head>

<svelte:window onkeydown={(event) => {
	if (event.key === 'Home' && (event.metaKey || event.ctrlKey)) window.scrollTo({ top: 0, behavior: 'smooth' });
}} />

<article id="top">
	<header>
		<a class="back" href="/">← Map Motion</a>
		<p class="meta">Engineering note · 12 Jul 2026 · 8 min</p>
		<h1>Fusion is mathematically close and operationally rough.</h1>
		<p class="dek">Keep the map renderer. Replace the handoff. The current camera export is coherent, but the user has to manually join loose files, timing assumptions, and an incomplete overlay model.</p>
		<div class="verdict"><strong>Verdict: prototype</strong><span>Internal sync: strong</span><span>Handoff: weak</span><span>Geo overlays: partial</span><span>Confidence: untested</span></div>
		<a class="setup" href="/fusion/setup">Resolve integration implemented · setup and download →</a>
	</header>

	<nav aria-label="On this page">
		<a href="#current">Current</a><a href="#risks">Risks</a><a href="#options">Options</a><a href="#design">Design</a><a href="#plan">Plan</a><a href="#gate">Gate</a>
	</nav>

	<section id="current">
		<p class="label">01 / Current state</p>
		<h2>The producer is the good part.</h2>
		<p><code>render.ts</code> samples one camera array, serializes that exact array to MapLibre Native, then derives Fusion transforms from it. Native rendering hard-codes pitch 0. Under that constraint, Web Mercator motion really does reduce to translation, uniform scale, and bearing. Per-frame Fusion keys also avoid a second easing interpretation.</p>
		<pre>moves → camera samples ┬→ MapLibre Native → PNGs
                       └→ Mercator affine → Fusion keys</pre>
		<p>This means there is no obvious “render camera and Fusion camera independently drift” defect. The weakness begins after rendering:</p>
		<p class="flow">queue → download ZIP → extract → ingest plate → download Lua → Console <code>dofile()</code> → wire nodes → trust timing</p>
		<div class="numbers"><span><b>360</b> frames + keys</span><span><b>190 MB</b> PNG ZIP</span><span><b>5.8 MB</b> 4:2:0 preview</span><span><b>6+</b> handoff actions</span></div>
		<aside><strong>Important:</strong> the exported <code>MapCamera</code> is really a <em>frame-zero MapPlane transform</em>. That distinction drives most of the redesign.</aside>
	</section>

	<section id="risks">
		<p class="label">02 / Findings</p>
		<h2>Where it gets clunky or loses sync.</h2>
		<div class="findings">
			{#each findings as finding}
				<div class="finding">
					<span class:critical={finding.severity === 'P0'}>{finding.severity}</span>
					<div><h3>{finding.title}</h3><p>{finding.body}</p><small>{finding.evidence}</small></div>
				</div>
			{/each}
		</div>
		<aside class="danger"><strong>Do not add pitch yet.</strong> Center/Size/Angle cannot represent perspective. Pitch requires a homography or a real 3D camera/plane contract.</aside>
	</section>

	<section id="options">
		<p class="label">03 / Options</p>
		<h2>Five shapes; one useful sequence.</h2>
		<div class="approaches">
			{#each approaches as approach, index}
				<div class:recommended={index === 1}>
					<b>{approach[0]}</b><p>{approach[1]}</p><small>{approach[2]} · sync: {approach[3]}</small>
				</div>
			{/each}
		</div>
		<p><strong>Recommendation: B, then D.</strong> Install a pull importer first; add a geo-native MapAnchor tool after the ingest path is boring and tested. A generated <code>.comp</code> is useful as a secondary export, but relative paths and existing Resolve compositions make it a weak primary contract.</p>
	</section>

	<section id="design">
		<p class="label">04 / Recommended design</p>
		<h2>A versioned producer and an idempotent consumer.</h2>
		<pre>THINKSTATION                         MAC
camera samples → pixels ─┐
                         ├→ manifest v2 → pull importer
camera samples → data ───┘                 ├→ MapPlate
production 4:4:4 plate ────────────────────├→ MapPlane
                                           └→ MapAnchor</pre>
		<h3>Manifest v2</h3>
		<p>Render ID, schema/export version, scene and style revision, projection, tile size, wrap policy, width, height, pixel aspect, fps rational, frame count, start frame, camera samples, plate names, byte sizes, SHA-256, and color intent.</p>
		<h3>Resolve-first importer</h3>
		<p><code>Scripts → Map Motion → Import render</code>. List completed LAN jobs or accept a job URL; cache and verify assets; detect Resolve versus Studio; ingest the plate through the correct adapter; set timing; create or update tools tagged with render ID; never silently tolerate a mismatch.</p>
		<div class="split">
			<div><h3>MapPlane</h3><p>The renamed current transform. It moves map-scaled routes, areas, textures, and effects against an explicit reference camera or geographic extent—not silently frame 0.</p></div>
			<div><h3>MapAnchor</h3><p>A lon/lat point projected through every exact camera sample. It drives Center directly and can keep pins and labels screen-sized. Start with anchors defined in Map Motion; later expose lon/lat in a Fuse.</p></div>
		</div>
		<pre>MapPlate ─────────────────────────────┐ background
                                     ▼
route art → MapPlane ───────────────→ Merge → MediaOut
                                     ▲ foreground
pin → MapAnchor → screen styling ─────┘</pre>
	</section>

	<section id="plan">
		<p class="label">05 / Build order</p>
		<h2>Proof, contract, importer, then geo tools.</h2>
		<ol class="phases">
			{#each phases as phase, index}
				<li><span>0{index}</span><div><h3>{phase[0]}</h3><p>{phase[1]}</p></div></li>
			{/each}
		</ol>
		<aside><strong>Useful milestone:</strong> approximately one focused week for manifest + production plate + Resolve-first importer. Do not spend that first week building a Fuse.</aside>
	</section>

	<section id="gate">
		<p class="label">06 / Release gate</p>
		<h2>“It looked aligned once” is not enough.</h2>
		<div class="split">
			<div>
				<h3>Automated</h3>
				<ul><li>Identity, pure zoom, one-pixel cardinal moves</li><li>16:9, 9:16, square and UHD</li><li>Latitude clamp and antimeridian wrap</li><li>Manifest schema, count, fps and hashes</li><li>Five known geo anchors across every fixture frame</li><li>Interrupted renders cannot publish mixed assets</li></ul>
			</div>
			<div>
				<h3>On the real Mac</h3>
				<ul><li>Resolve 20; Studio separately if required</li><li>Comp starts 0 and 1001; shifted plate Global In</li><li>23.976–60fps and long-shot stress test</li><li>Import, reimport, update, undo and cancel</li><li>Network loss, bad hash and old schema</li><li>Pixel comparison at corners and center</li></ul>
			</div>
		</div>
		<aside class="success"><strong>Acceptance:</strong> completed job → timed plate + MapPlane + one geographic pin in under 60 seconds. No Console. No manual wiring. No ambiguous filenames. Explicit warnings for fps, resolution, schema, or hash mismatch.</aside>
	</section>

	<footer>
		<p class="label">Sources</p>
		<p>Project: <code>src/lib/server/render.ts</code>, <code>native/render.cpp</code>, <code>queue.ts</code>, <code>RenderQueuePage.svelte</code>, README/docs, and render <code>20260712T032812-e3c8fd</code>.</p>
		<p>External: <a href="https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-20-Fusion-Visual-Effects.pdf">Resolve 20 VFX Guide</a> · <a href="https://documents.blackmagicdesign.com/UserManuals/Fusion8_Scripting_Guide.pdf">Fusion Scripting Reference</a> · <a href="https://www.steakunderwater.com/VFXPedia/__man/Fusion18-6/Fusion18_Manual_files/part85.htm">Fusion Loader manual</a> · <a href="https://maplibre.org/maplibre-native/docs/book/design/coordinate-system.html">MapLibre coordinates</a>.</p>
		<a href="#top">Back to top ↑</a>
	</footer>
</article>

<style>
	:global(*) { box-sizing: border-box; }
	:global(html) { scroll-behavior: smooth; background: #101210; }
	:global(body) { margin: 0; background: #101210; color: #e7e9e4; font: 16px/1.62 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
	:global(::selection) { background: #b8f7cf; color: #101210; }
	article { --muted: #929a91; --line: #2a2f29; --green: #8ae6aa; --amber: #e9c46a; --red: #ff8a80; width: min(100% - 32px, 760px); margin: auto; }
	header { padding: 72px 0 35px; }
	.back, a { color: var(--green); text-underline-offset: 3px; }
	.back { font: 600 .78rem ui-monospace, monospace; text-decoration: none; }
	.meta, .label, small { color: var(--muted); font: .75rem/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
	.meta { margin: 42px 0 12px; }
	h1 { margin: 0; font-size: clamp(2.5rem, 9vw, 5.2rem); line-height: .98; letter-spacing: -.055em; }
	.dek { max-width: 680px; margin: 24px 0; color: #bdc3bc; font-size: 1.13rem; }
	.verdict { display: flex; flex-wrap: wrap; gap: 7px 16px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--muted); font: .76rem ui-monospace, monospace; }
	.verdict strong { color: var(--amber); }
	.setup { display: inline-block; margin-top: 20px; font: 700 .8rem ui-monospace, monospace; }
	nav { position: sticky; top: 0; z-index: 2; display: flex; gap: 18px; overflow-x: auto; padding: 12px 0; border-block: 1px solid var(--line); background: rgb(16 18 16 / .94); backdrop-filter: blur(10px); }
	nav a { color: var(--muted); font: .74rem ui-monospace, monospace; text-decoration: none; white-space: nowrap; }
	nav a:hover { color: var(--green); }
	section { padding: 55px 0; border-bottom: 1px solid var(--line); scroll-margin-top: 44px; }
	.label { margin: 0 0 10px; color: var(--green); text-transform: uppercase; letter-spacing: .08em; }
	h2 { margin: 0 0 22px; font-size: clamp(1.7rem, 6vw, 2.65rem); line-height: 1.08; letter-spacing: -.035em; }
	h3 { margin: 24px 0 5px; font-size: 1rem; }
	p { margin: 0 0 17px; color: #c8cdc7; }
	strong { color: #f2f3ef; }
	code, pre { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
	code { color: #b8f7cf; font-size: .88em; }
	pre { overflow-x: auto; margin: 24px 0; padding: 17px 0; border-block: 1px solid var(--line); color: #b7c1b7; font-size: .75rem; line-height: 1.7; }
	.flow { color: #dfe2dd; font: .82rem/1.8 ui-monospace, monospace; }
	.numbers { display: grid; grid-template-columns: repeat(4, 1fr); margin: 27px 0; border-block: 1px solid var(--line); }
	.numbers span { padding: 13px 10px 13px 0; color: var(--muted); font: .7rem/1.4 ui-monospace, monospace; }
	.numbers b { display: block; color: #eef0eb; font-size: 1.15rem; }
	aside { margin: 27px 0 0; padding: 14px 16px; border-left: 2px solid var(--amber); background: #191910; color: #c9c9bc; font-size: .88rem; }
	aside.danger { border-color: var(--red); background: #1d1413; }
	aside.success { border-color: var(--green); background: #111b14; }
	.finding { display: grid; grid-template-columns: 35px 1fr; gap: 14px; padding: 20px 0; border-top: 1px solid var(--line); }
	.finding > span { color: var(--amber); font: 700 .7rem ui-monospace, monospace; }
	.finding > span.critical { color: var(--red); }
	.finding h3 { margin: 0 0 5px; }
	.finding p { margin-bottom: 7px; font-size: .94rem; }
	.finding small { display: block; }
	.approaches { border-top: 1px solid var(--line); margin-bottom: 26px; }
	.approaches > div { display: grid; grid-template-columns: 130px 1fr 170px; gap: 15px; padding: 17px 0; border-bottom: 1px solid var(--line); }
	.approaches .recommended { color: var(--green); }
	.approaches b { font-size: .88rem; }
	.approaches p { margin: 0; font-size: .88rem; }
	.approaches small { text-align: right; }
	.split { display: grid; grid-template-columns: 1fr 1fr; gap: 34px; }
	.split h3 { margin-top: 12px; }
	ul { margin: 8px 0 0; padding-left: 18px; color: #c2c8c1; font-size: .9rem; }
	li { margin: 7px 0; }
	.phases { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
	.phases li { display: grid; grid-template-columns: 36px 1fr; gap: 14px; margin: 0; padding: 19px 0; border-bottom: 1px solid var(--line); }
	.phases span { color: #596159; font: 700 1rem ui-monospace, monospace; }
	.phases h3 { margin: 0 0 4px; }
	.phases p { margin: 0; font-size: .92rem; }
	footer { padding: 48px 0 90px; font-size: .84rem; }
	footer p { color: var(--muted); }
	@media (max-width: 620px) {
		article { width: min(100% - 26px, 760px); }
		header { padding-top: 38px; }
		.meta { margin-top: 34px; }
		section { padding: 43px 0; }
		.numbers { grid-template-columns: 1fr 1fr; }
		.approaches > div { grid-template-columns: 92px 1fr; }
		.approaches small { grid-column: 2; text-align: left; }
		.split { grid-template-columns: 1fr; gap: 8px; }
	}
</style>
