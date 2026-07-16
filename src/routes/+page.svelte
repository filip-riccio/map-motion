<script lang="ts">
	import MapMotionApp from '$lib/components/MapMotionApp.svelte';
	import { remoteBackend } from '$lib/backend/remote';
</script>

<MapMotionApp backend={remoteBackend} />
