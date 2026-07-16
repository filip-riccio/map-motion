const { existsSync } = require('node:fs');
const { readFile, rm, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const DEFAULT_FUSCRIPT = process.platform === 'darwin'
  ? '/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript'
  : process.platform === 'win32'
    ? 'C:\\Program Files\\Blackmagic Design\\DaVinci Resolve\\fuscript.exe'
    : '/opt/resolve/libs/Fusion/fuscript';

const bundledFusionDirectory = existsSync(path.join(__dirname, 'fusion'))
  ? path.join(__dirname, 'fusion')
  : path.join(__dirname, '..', 'fusion');
const ALLOWED_SCRIPTS = new Set(['smoke.lua', 'smoke-mutation.lua', 'production-smoke.lua', 'context.lua', 'apply-render.lua', 'timeline-placement.lua', 'prepare-item.lua', 'bind-selected.lua', 'e2e-marker.lua']);

function safeScriptName(name) {
  if (!/^[a-zA-Z0-9_-]+\.lua$/.test(name) || !ALLOWED_SCRIPTS.has(name)) throw new Error(`Fusion script is not allowlisted: ${name}`);
  return name;
}

function luaLiteral(value, depth = 0) {
  if (depth > 12) throw new Error('Fusion operation data is too deeply nested');
  if (value === null || value === undefined) return 'nil';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Fusion operation data contains a non-finite number');
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value).replaceAll('\\u2028', '\\n').replaceAll('\\u2029', '\\n');
  if (Array.isArray(value)) return `{${value.map((item) => luaLiteral(item, depth + 1)).join(',')}}`;
  if (typeof value === 'object') return `{${Object.entries(value).map(([key, item]) => `[${luaLiteral(key)}]=${luaLiteral(item, depth + 1)}`).join(',')}}`;
  throw new Error(`Unsupported Fusion operation data type: ${typeof value}`);
}

function runProcess(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    const append = (current, chunk) => `${current}${chunk}`.slice(-64 * 1024);
    child.stdout.on('data', (chunk) => { stdout = append(stdout, chunk); });
    child.stderr.on('data', (chunk) => { stderr = append(stderr, chunk); });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`FusionScript timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

async function runFusionScript(scriptName, args = [], options = {}) {
  const fuscript = options.fuscriptPath || process.env.MAP_MOTION_FUSCRIPT || DEFAULT_FUSCRIPT;
  if (!existsSync(fuscript)) throw new Error(`Resolve FusionScript executable not found: ${fuscript}`);
  const script = path.join(bundledFusionDirectory, safeScriptName(scriptName));
  if (!existsSync(script)) throw new Error(`Bundled Fusion script not found: ${script}`);

  const output = path.join(os.tmpdir(), `map-motion-fusion-${process.pid}-${Date.now()}.json`);
  try {
    const processResult = await runProcess(fuscript, [script, output, ...args.map(String)], options.timeoutMs || 60_000);
    let report;
    try { report = JSON.parse(await readFile(output, 'utf8')); }
    catch (error) {
      throw new Error(`FusionScript produced no valid report (exit ${processResult.code}): ${processResult.stderr || processResult.stdout || error.message}`);
    }
    if (processResult.code !== 0 || report.passed === false) {
      throw new Error(report.error || `FusionScript failed with exit code ${processResult.code}`);
    }
    return { ...report, stdout: processResult.stdout.trim(), stderr: processResult.stderr.trim() };
  } finally {
    await rm(output, { force: true });
  }
}

async function runFusionOperation(scriptName, input, options = {}) {
  const serialized = `return ${luaLiteral(input)}\n`;
  if (Buffer.byteLength(serialized) > 8 * 1024 * 1024) throw new Error('Fusion operation data exceeds 8 MiB');
  const dataPath = path.join(os.tmpdir(), `map-motion-operation-${process.pid}-${Date.now()}.lua`);
  await writeFile(dataPath, serialized, { encoding: 'utf8', mode: 0o600 });
  try { return await runFusionScript(scriptName, [dataPath], options); }
  finally { await rm(dataPath, { force: true }); }
}

module.exports = { DEFAULT_FUSCRIPT, runFusionScript, runFusionOperation, luaLiteral };
