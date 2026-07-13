<script lang="ts">
	const steps = [
		['Download', 'Download the Resolve 20/21 integration ZIP on your Mac and extract it.'],
		['Install', 'Control-click install.command, choose Open, then approve it. No administrator password is required.'],
		['Restart Resolve', 'After restarting, open Workspace → Scripts → Utility → Map Motion.'],
		['Import', 'Open a project and timeline. Refresh the render list, select a completed render, and import it as a new timeline clip.']
	];
</script>

<svelte:head>
	<title>Fusion setup — Map Motion</title>
	<meta name="description" content="Install the Map Motion integration for the DaVinci Resolve 20/21 Fusion page on macOS." />
</svelte:head>

<main>
	<a class="back" href="/">← Map Motion</a>
	<header>
		<p class="eyebrow">DaVinci Resolve 20/21 · macOS</p>
		<h1>Fusion setup</h1>
		<p>The importer pulls completed Map Motion renders from this server, verifies the production plate, creates the timeline clip and Fusion graph, and can update managed camera/anchor animation without rebuilding your artwork.</p>
		<a class="download" href="/fusion/download">Download Resolve integration <span>↓</span></a>
		<small>ZIP · Python 3 Comp/Utility script · preconfigured for this server</small>
	</header>

	<section>
		<h2>Install</h2>
		<ol>
			{#each steps as step}
				<li><b>{step[0]}</b><span>{step[1]}</span></li>
			{/each}
		</ol>
		<aside>If macOS says the command cannot be opened, go to System Settings → Privacy &amp; Security and choose Open Anyway. The script installs only into your user Library. After installing this release, future versions can be fetched with the importer’s Update integration button.</aside>
	</section>

	<section>
		<h2>What gets created</h2>
		<pre>MM_Plate ──────────────────────────┐ background
                                  ▼
your Shapes → MM_MapPlane → MM_MapPlane_Render → MM_Merge → MediaOut
                                                     ▲
your pin → MM_Anchor ────────────────────────────────┘</pre>
		<div class="cols">
			<div><h3>MapPlane</h3><p>Connect an <code>sBSpline</code> or final Shape <code>sMerge</code> to <code>MM_MapPlane</code>, then view <code>MM_MapPlane_Render</code> or the final Merge while drawing on any frame. The default plane transforms Shapes before rendering, so they remain sharp and Fusion maps their controls through the animation. Use <b>Bind selected as plane</b> for an independent Shape branch or raster artwork.</p></div>
			<div><h3>MapAnchor</h3><p>Place a pin or label over its location, select its node, then click <b>Bind selected as anchor</b>. Connect the generated anchor into the Merge chain.</p></div>
		</div>
		<p>Logos, legends, and titles that should remain fixed to the screen bypass both geographic transforms.</p>
	</section>

	<section>
		<h2>Update a scene</h2>
		<ol>
			<li><b>Render again</b><span>Queue a new final render from the same Map Motion scene.</span></li>
			<li><b>Open the existing clip</b><span>Put the Resolve playhead over it and open its Fusion page.</span></li>
			<li><b>Update</b><span>Refresh the Map Motion window, select the newest render, and click Update current clip.</span></li>
		</ol>
		<p>The plate and managed MapPlane, vector shape-plane, and MapAnchor keys are replaced. Your source graphics, styling, effects, and unmanaged nodes are left alone. Cross-scene updates are blocked. Successful imports and updates also report the Resolve project and timeline back to the scene card in Map Motion.</p>
	</section>

	<section>
		<h2>Before the first import</h2>
		<ul>
			<li>The Mac must be able to reach this Map Motion site over the local network.</li>
			<li>The Resolve timeline frame rate must match the render.</li>
			<li>Only renders created after this integration was installed appear as Fusion-ready. Queue a fresh final render if the list is empty.</li>
			<li>Duration changes are not automatically retimed; inspect the timeline clip after updating to a different frame count.</li>
			<li>Cached, hash-verified plates are stored under <code>~/Movies/Map Motion</code>.</li>
			<li>If Resolve and the Map Motion server run on the same Mac, the importer automatically hard-links the local plate instead of transferring it over HTTP. The small render-list request still uses localhost.</li>
		</ul>
	</section>

	<footer><a href="/fusion">Read the integration audit</a><span> · </span><a href="/">Return to Map Motion</a></footer>
</main>

<style>
	:global(*) { box-sizing: border-box; }
	:global(html) { background: #111315; color-scheme: dark; }
	:global(body) { margin: 0; background: #111315; color: #eef0ed; font: 15px/1.6 ui-sans-serif, system-ui, sans-serif; }
	main { --line: #30353a; --dim: #929aa0; --accent: #9fc9e7; width: min(100% - 30px, 780px); margin: auto; padding: 30px 0 80px; }
	a { color: var(--accent); text-underline-offset: 3px; }
	.back { font: 12px ui-monospace, monospace; text-decoration: none; }
	header { padding: 65px 0 45px; }
	.eyebrow { margin: 0 0 10px; color: var(--accent); font: 11px ui-monospace, monospace; text-transform: uppercase; letter-spacing: .1em; }
	h1 { margin: 0; font-size: clamp(3rem, 11vw, 6rem); line-height: .95; letter-spacing: -.06em; }
	header p:not(.eyebrow) { max-width: 680px; margin: 24px 0; color: #bdc3c5; font-size: 1.08rem; }
	.download { display: flex; justify-content: space-between; align-items: center; max-width: 440px; padding: 14px 16px; border-radius: 5px; background: #dbe7ef; color: #172129; font-weight: 700; text-decoration: none; }
	.download:hover { background: white; }
	.download span { font-size: 1.3rem; }
	header small { display: block; margin-top: 9px; color: var(--dim); font: 11px ui-monospace, monospace; }
	section { padding: 42px 0; border-top: 1px solid var(--line); }
	h2 { margin: 0 0 22px; font-size: 1.8rem; letter-spacing: -.03em; }
	h3 { margin: 0 0 6px; font-size: 1rem; }
	p { color: #c3c8ca; }
	ol { margin: 0; padding: 0; list-style: none; }
	ol li { display: grid; grid-template-columns: 130px 1fr; gap: 18px; padding: 14px 0; border-top: 1px solid #24292d; }
	ol span, li { color: #bcc2c4; }
	aside { margin-top: 22px; padding: 12px 15px; border-left: 2px solid #e1ad62; background: #1c1913; color: #cac4b7; font-size: .87rem; }
	pre { overflow: auto; padding: 18px 0; border-block: 1px solid var(--line); color: #b9c5cb; font: 12px/1.7 ui-monospace, monospace; }
	code { color: #c8e6f7; font-family: ui-monospace, monospace; }
	.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 26px; }
	.cols p { margin-top: 0; font-size: .91rem; }
	ul { padding-left: 20px; color: #c3c8ca; }
	li { margin: 8px 0; }
	footer { padding-top: 35px; color: var(--dim); font-size: .85rem; }
	@media (max-width: 580px) {
		header { padding-top: 45px; }
		section { padding: 34px 0; }
		ol li { grid-template-columns: 90px 1fr; gap: 10px; }
		.cols { grid-template-columns: 1fr; gap: 10px; }
	}
</style>
