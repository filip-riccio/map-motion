#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

if [ -f .server.pid ]; then
	kill "$(cat .server.pid)" 2>/dev/null || true
else
	for pid in $(pgrep -f '^node server\.js$' || true); do
		[ "$(readlink "/proc/$pid/cwd" 2>/dev/null || true)" = "$PWD" ] && kill "$pid"
	done
fi

while [ -f .server.pid ] && kill -0 "$(cat .server.pid)" 2>/dev/null; do sleep 0.1; done
nohup node server.js >> .server.log 2>&1 &
echo $! > .server.pid
sleep 1
kill -0 "$(cat .server.pid)"
echo "Map Motion restarted (PID $(cat .server.pid))"
