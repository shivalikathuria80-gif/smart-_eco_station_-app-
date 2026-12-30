#!/usr/bin/env bash
# Renders the whole film (resumable), then runs the C++ post pass and encodes the video.
# Usage: ./render_film.sh <python-with-bpy> <models_dir>
set -euo pipefail
cd "$(dirname "$0")"
PY=${1:-python3}; MODELS=${2:-../models}
mkdir -p sim film/png
[ -x build_fx_sim ] || g++ -O2 -std=c++17 -o build_fx_sim cpp/fx_sim.cpp
[ -x build_fx_post ] || g++ -O3 -march=native -fopenmp -std=c++17 -o build_fx_post cpp/fx_post.cpp
[ -f sim/ball.csv ] || ./build_fx_sim timeline.txt sim
[ -f scene.blend ] || "$PY" blender/build_scene.py "$MODELS" sim scene.blend
FIRST=$(grep '^frame_start=' timeline.txt | cut -d= -f2); LAST=$(grep '^frame_end=' timeline.txt | cut -d= -f2)
"$PY" blender/render.py scene.blend sim film "$FIRST" "$LAST"
./build_fx_post timeline.txt film/hdr film/meta film/png "$FIRST" "$LAST"
