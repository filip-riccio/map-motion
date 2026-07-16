#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
DEFAULT_CODEX_BIN="/Applications/ChatGPT.app/Contents/Resources/codex"
CODEX_BIN="${CODEX_BIN:-$DEFAULT_CODEX_BIN}"
CODEX_REASONING="${CODEX_REASONING:-medium}"

usage() {
  printf 'Usage: %s <test-brief.md>\n' "$0" >&2
}

if [[ $# -ne 1 ]]; then
  usage
  exit 2
fi

BRIEF="$1"
if [[ ! -f "$BRIEF" ]]; then
  printf 'Test brief not found: %s\n' "$BRIEF" >&2
  exit 2
fi

if [[ ! -x "$CODEX_BIN" ]]; then
  printf 'Bundled Codex CLI not found or not executable: %s\n' "$CODEX_BIN" >&2
  printf 'Set CODEX_BIN to the correct bundled CLI path.\n' >&2
  exit 1
fi

case "$CODEX_REASONING" in
  minimal|low|medium|high|xhigh) ;;
  *)
    printf 'Invalid CODEX_REASONING: %s\n' "$CODEX_REASONING" >&2
    printf 'Expected one of: minimal, low, medium, high, xhigh\n' >&2
    exit 2
    ;;
esac

STAMP="$(date -u +'%Y%m%dT%H%M%SZ')"
RUN_DIR="$PROJECT_ROOT/generated/computer-use-tests/runs/$STAMP"
FINAL_PATH="$RUN_DIR/final.txt"
LOG_PATH="$RUN_DIR/transcript.log"
mkdir -p "$RUN_DIR"

BRIEF_CONTENT="$(<"$BRIEF")"
PROMPT="$(cat <<EOF
Use @Computer / Computer Use as a scoped GUI test runner for Map Motion in DaVinci Resolve.

This capability is expensive. Complete the brief in one focused run, avoid unnecessary observations, and stop as soon as the pass/fail criteria are established. Use only the applications and actions explicitly allowed by the brief. Do not edit source files, run shell commands, install software, or perform unrelated actions. If the visible state does not match the stated preconditions, stop and report the mismatch instead of trying to repair it. Prefer accessibility elements over coordinate actions. After each necessary mutation, obtain fresh state before deciding the next action. Verify the final state in this same run.

Return a concise report with:
- result: PASS, FAIL, or BLOCKED;
- steps actually performed;
- observed evidence;
- any permission/tool errors;
- any mutations made;
- token usage if available.

TEST BRIEF
==========
$BRIEF_CONTENT
EOF
)"

printf 'Computer Use test run: %s\n' "$RUN_DIR"
printf 'Reasoning effort: %s\n' "$CODEX_REASONING"
printf 'Final result: %s\n' "$FINAL_PATH"
printf 'Transcript: %s\n\n' "$LOG_PATH"

"$CODEX_BIN" exec \
  --ephemeral \
  --sandbox read-only \
  --color never \
  -c "model_reasoning_effort=\"$CODEX_REASONING\"" \
  -C "$PROJECT_ROOT" \
  -o "$FINAL_PATH" \
  "$PROMPT" \
  2>&1 | tee "$LOG_PATH"
