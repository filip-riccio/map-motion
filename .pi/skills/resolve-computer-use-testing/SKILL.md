---
name: resolve-computer-use-testing
description: Uses OpenAI Codex Computer Use through the bundled ChatGPT/Codex CLI to test Map Motion inside DaVinci Resolve. Use only for GUI-dependent Resolve Workflow Integration, Fusion, timeline, Media Pool, or visual behavior that cannot be verified through normal code tests, mocks, logs, or Resolve scripting. This is expensive and must not be invoked frequently, speculatively, or for ordinary development checks.
compatibility: Map Motion project on macOS with ChatGPT Computer Use and DaVinci Resolve Studio installed.
---

# Resolve Computer Use testing

Use OpenAI's bundled Codex Computer Use as a specialized GUI test runner for DaVinci Resolve. Pi remains responsible for implementation, static checks, unit/integration tests, and log analysis. Delegate only the part that genuinely requires seeing or operating Resolve.

## Cost gate

Computer Use is expensive. The nested Codex CLI—not Pi—reported **24,751 tokens used** for the initial read-only Resolve probe at `xhigh` reasoning. Treat this as Codex's per-run usage report, not an independently calculated billing total. Do not invoke it casually.

Before every invocation, verify all of the following:

1. The behavior cannot be tested reliably with TypeScript tests, mocks, build checks, filesystem inspection, Resolve scripting, or application logs.
2. Cheap relevant tests have already passed.
3. The test has a narrow question and explicit pass/fail criteria.
4. Resolve is already in a known test state, preferably the `Map Motion Test` project.
5. One run can cover the necessary related assertions; avoid repeated exploratory runs.

Do **not** use Computer Use merely to check whether code compiles, a Svelte page renders, a schema validates, IPC serializes, files were written, or a command succeeded. Never retry a failed Computer Use run blindly—inspect its log and fix the underlying issue first.

## Appropriate uses

- Confirm that Resolve loads and opens the Map Motion Workflow Integration.
- Verify actual `WorkflowIntegration.node` and JavaScript proxy behavior.
- Inspect or mutate a real Fusion composition when mocks cannot establish API parity.
- Test Media Pool import, playhead/track insertion, and timeline placement.
- Confirm Render & Insert or Render & Update preserves unmanaged user nodes and artwork.
- Check Resolve dialogs, menu registration, Electron window lifecycle, and visual playback behavior.

## Safety and authorization

Read-only inspection may run when the user has asked for Resolve testing. Before a test that changes a project, timeline, Media Pool, Fusion graph, project save state, preferences, or files through the GUI:

- state the intended mutations;
- confirm that a disposable/test project is active;
- obtain explicit user approval for that mutation scope;
- prohibit unrelated actions in the test brief.

Never use a production Resolve project for destructive testing. Do not authorize deletion, overwrite unrelated media, change account/security settings, install software, or interact with unrelated applications. Stop if Resolve's visible state does not match the test preconditions.

## Standard workflow

### 1. Run cheap checks first

Run only checks relevant to the change, for example:

```bash
npm run check
npm run test:fusion
npm run build
```

Do not automatically run all checks when a smaller targeted test is sufficient.

### 2. Write a narrow test brief

Create an ignored temporary brief under `generated/computer-use-tests/`, containing:

- objective;
- known starting state;
- allowed apps;
- allowed GUI actions;
- prohibited actions;
- numbered test steps;
- concrete pass/fail criteria;
- evidence to report;
- stop conditions.

For read-only tests, explicitly prohibit clicking, typing, key presses, scrolling, dragging, app launching, focus changes, project saves, shell commands, and file edits unless a particular action is required.

### 3. Run the helper once

From the repository root:

```bash
.pi/skills/resolve-computer-use-testing/scripts/run-resolve-test.sh \
  generated/computer-use-tests/<brief>.md
```

The helper uses the Codex CLI bundled with ChatGPT, runs an ephemeral session with a read-only filesystem sandbox, invokes `@Computer`, and stores the transcript and final response under a timestamped ignored directory in `generated/computer-use-tests/runs/`.

It defaults to `medium` reasoning to limit cost. Override only when a genuinely difficult GUI task requires it:

```bash
CODEX_REASONING=high .pi/skills/resolve-computer-use-testing/scripts/run-resolve-test.sh <brief>
```

Do not use `xhigh` by default.

### 4. Inspect evidence before acting again

Read both paths printed by the helper:

- `final.txt` — concise test result;
- `transcript.log` — tool activity, failures, and token usage.

Record the observed pass/fail result in the development response. Do not infer success from the process exit code alone. For mutating tests, verify the resulting Resolve state with one final observation in the same run rather than starting another run.

## Known working setup

Verified on this machine:

- Codex CLI: `/Applications/ChatGPT.app/Contents/Resources/codex`
- Codex CLI version at verification: `0.144.2`
- Computer Use plugin version at verification: `1.0.1000387`
- Resolve bundle ID: `com.blackmagic-design.DaVinciResolve`
- Probe project/window: `Map Motion Test`
- Computer Use transport: bundled Codex CLI → `node_repl` → plugin-owned Computer Use runtime

The probe successfully listed apps and read Resolve's Fusion-page UI without mutations or permission errors.

If the bundled CLI path changes, set `CODEX_BIN` for the helper. Do not install or substitute a Pi-native computer-use implementation; this project intentionally uses OpenAI Codex Computer Use for GUI testing.
