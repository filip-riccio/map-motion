import { mount } from 'svelte';
import MapMotionApp from '$lib/components/MapMotionApp.svelte';
import { workflowBackend } from './backend.svelte';

mount(MapMotionApp, { target: document.getElementById('app')!, props: { backend: workflowBackend } });
