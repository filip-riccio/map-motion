import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const source = join(root, 'workflow-integration', 'src');
const fusionScripts = join(root, 'workflow-integration', 'fusion');
const renderer = join(root, 'workflow-integration', 'renderer');
const capture = join(root, 'workflow-integration', 'capture');
const staticAssets = join(root, 'static');
const output = join(root, 'workflow-integration', 'dist', 'Map Motion');
const bridge = '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/SamplePlugin/WorkflowIntegration.node';
const ffmpeg = process.env.MAP_MOTION_FFMPEG_BUNDLE || createRequire(import.meta.url)('ffmpeg-static');

await stat(bridge).catch(() => { throw new Error(`Resolve WorkflowIntegration.node not found at ${bridge}`); });
await rm(join(root, 'workflow-integration', 'dist'), { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
await cp(fusionScripts, join(output, 'fusion'), { recursive: true });
await cp(renderer, join(output, 'renderer'), { recursive: true });
await cp(capture, join(output, 'capture'), { recursive: true });
await mkdir(join(output, 'static'), { recursive: true });
await cp(join(staticAssets, 'style.json'), join(output, 'static', 'style.json'));
await cp(bridge, join(output, 'WorkflowIntegration.node'));
await mkdir(join(output, 'bin'), { recursive: true });
await cp(ffmpeg, join(output, 'bin', 'ffmpeg'));
console.log(`Built Resolve Workflow Integration: ${output}`);
