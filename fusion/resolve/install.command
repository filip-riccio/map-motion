#!/bin/sh
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEST="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/Map Motion"

mkdir -p "$DEST"
cp "$HERE/Map Motion.py" "$DEST/Map Motion.py"
chmod 600 "$DEST/Map Motion.py"

printf '\nMap Motion installed at:\n%s\n\n' "$DEST/Map Motion.py"
printf 'Restart DaVinci Resolve, then open Workspace > Scripts > Utility > Map Motion.\n'
printf 'You can close this Terminal window.\n'
