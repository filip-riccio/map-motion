#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
NATIVE="$ROOT/native"
TOOLS="${XDG_CACHE_HOME:-$HOME/.cache}/map-motion/native-tools"
CMAKE_VERSION=4.3.3
NINJA_VERSION=1.13.2

if ! command -v cmake >/dev/null 2>&1 || ! command -v ninja >/dev/null 2>&1; then
	case "$(uname -s)-$(uname -m)" in
		Linux-x86_64) ;;
		*) echo "cmake and ninja are required on this platform" >&2; exit 1 ;;
	esac
	mkdir -p "$TOOLS"
	if [ ! -x "$TOOLS/cmake/bin/cmake" ]; then
		rm -rf "$TOOLS/cmake"
		mkdir -p "$TOOLS/cmake"
		curl -fL "https://github.com/Kitware/CMake/releases/download/v$CMAKE_VERSION/cmake-$CMAKE_VERSION-linux-x86_64.tar.gz" |
			tar xz --strip-components=1 -C "$TOOLS/cmake"
	fi
	if [ ! -x "$TOOLS/ninja/ninja" ]; then
		rm -rf "$TOOLS/ninja"
		mkdir -p "$TOOLS/ninja"
		curl -fL "https://github.com/ninja-build/ninja/releases/download/v$NINJA_VERSION/ninja-linux.zip" -o "$TOOLS/ninja.zip"
		if command -v unzip >/dev/null 2>&1; then
			unzip -q "$TOOLS/ninja.zip" -d "$TOOLS/ninja"
		else
			bsdtar -xf "$TOOLS/ninja.zip" -C "$TOOLS/ninja"
		fi
		chmod +x "$TOOLS/ninja/ninja"
	fi
	PATH="$TOOLS/cmake/bin:$TOOLS/ninja:$PATH"
	export PATH
fi

git -C "$ROOT" submodule update --init --recursive
cmake -S "$NATIVE" -B "$NATIVE/build" -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build "$NATIVE/build" --target map-motion-render -j "${NATIVE_JOBS:-4}"
printf 'Built %s\n' "$NATIVE/build/map-motion-render"
