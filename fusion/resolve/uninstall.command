#!/bin/sh
set -eu

DEST="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/Map Motion"
rm -rf "$DEST"
printf '\nMap Motion Resolve integration removed. Restart DaVinci Resolve.\n'
