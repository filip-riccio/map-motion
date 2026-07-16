import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = join(root, 'workflow-integration', 'dist', 'Map Motion');
const plugins = '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins';
const destination = join(plugins, 'Map Motion');

await stat(join(source, 'WorkflowIntegration.node')).catch(() => { throw new Error('Build the integration first with npm run workflow:build.'); });
await mkdir(plugins, { recursive: true });
await rm(destination, { recursive: true, force: true });
await cp(source, destination, { recursive: true });
console.log(`Installed Resolve Workflow Integration: ${destination}`);
console.log('Restart DaVinci Resolve to refresh Workspace → Workflow Integrations.');
