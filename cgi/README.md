# Smart Eco Station – CGI film (Blender + C++)

A 36-second photoreal CGI film of our three models (main station, solar station,
weather box), rendered with Blender's Cycles path tracer. C++ does the physics,
the particle effects, the lens/film post-production and the whole soundtrack.

## What each part does

| Part | Language | Job |
|---|---|---|
| `timeline.txt` | text | One shared timeline (frames at 24 fps). Every tool reads it, so physics, animation, effects and sound stay in sync. |
| `cpp/fx_sim.cpp` | C++ | Paper-ball rigid body (slow-motion drop, lands on the flap, rides it as it tips, rolls into the DRY bin) and 1,600 dust motes moving in a curl-noise air field. |
| `blender/build_scene.py` | Python (Blender) | Imports the 3 models, gives them real materials (corrugated cardboard, PCBs, brushed metal, backlit LCDs, solar cells, walnut table), lights, the X-ray hologram shader, the story animation and one camera per shot. |
| `blender/render.py` | Python (Blender) | Renders every frame to linear HDR, streams the C++ dust in, writes where the lights sit on screen. Resumable. |
| `cpp/fx_post.cpp` | C++ (OpenMP) | Bloom pyramid, god rays, anamorphic streaks, lens ghosts, chromatic aberration, vignette, ACES tone mapping, colour grade, film grain, fades. |
| `cpp/fx_audio.cpp` | C++ | Synthesises the soundtrack from scratch: music pad, whooshes, RFID beep, servo whine, paper thuds, compactor crunch, chimes, reverb. |

## Shots

1. Reveal: a spotlight finds the station in the dark, dust in the beam.
2. Card tap: the ECO card taps the RFID reader, the LCD says hello.
3. X-ray: the cardboard dissolves into a hologram; a paper ball drops in slow motion,
   the moisture scan says DRY, the flap tips it into the DRY bin, +10 points.
4. Compactor: the fill sensor reads 70 %, the plate swings down and squashes the pile.
5. Solar station at sunrise.
6. Weather box ("AIR: GOOD").
7. Hero shot of all three with the title.

## How to make the film

Needs Blender 5.x (or `pip install bpy`), g++ with OpenMP, and ffmpeg.

```bash
cd cgi
./render_film.sh python ../models        # python = an interpreter that can `import bpy`
g++ -O2 -std=c++17 -o build_fx_audio cpp/fx_audio.cpp && ./build_fx_audio timeline.txt film_audio.wav
ffmpeg -framerate 24 -i film/png/f_%04d.png -i film_audio.wav -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest Smart_Eco_Station_CGI.mp4
```

Render settings: 1280x536 (2.39:1), 24 samples with adaptive sampling and OpenImageDenoise,
depth of field and motion blur. On a 4-core CPU that is about 25 to 45 seconds a frame.
For a bigger version raise `resolution_x/y` and `cycles.samples` in `build_scene.py`.
