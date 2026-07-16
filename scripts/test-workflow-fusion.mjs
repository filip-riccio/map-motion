import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { runFusionScript } = require('../workflow-integration/src/fusion-runner.js');

for (const script of ['smoke-mutation.lua', 'production-smoke.lua']) {
	const report = await runFusionScript(script, [`cli-${Date.now()}`], { timeoutMs: 90_000 });
	console.log(`${script}: ${report.passed ? 'PASS' : 'FAIL'}`);
	for (const check of report.checks ?? []) console.log(`  ${check.passed ? '✓' : '✗'} ${check.name}: ${check.detail}`);
	if (!report.passed) process.exitCode = 1;
}
