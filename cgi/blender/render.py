"""Renders frames of scene.blend with Cycles, streaming the C++ dust simulation in.

Run:  python render.py <scene.blend> <sim_dir> <out_dir> <first> <last> [step] [percent] [samples]
Writes  out_dir/hdr/f_0001.hdr ...  (linear radiance, tone mapped later by C++ fx_post)
and     out_dir/meta/f_0001.txt     (where the light sources sit on screen, for god rays/flares)
"""
import math
import os
import struct
import sys

import bpy  # noqa: E402
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
BLEND, SIM, OUT, A, B = args[0], args[1], args[2], int(args[3]), int(args[4])
STEP = int(args[5]) if len(args) > 5 else 1
PCT = int(args[6]) if len(args) > 6 else 100
SPP = int(args[7]) if len(args) > 7 else 0

bpy.ops.wm.open_mainfile(filepath=BLEND)
scene = bpy.context.scene
scene.render.resolution_percentage = PCT
if SPP:
    scene.cycles.samples = SPP
os.makedirs(os.path.join(OUT, "hdr"), exist_ok=True)
os.makedirs(os.path.join(OUT, "meta"), exist_ok=True)

fh = open(os.path.join(SIM, "dust.bin"), "rb")
n, frames = struct.unpack("ii", fh.read(8))
dust = bpy.data.objects["dust"]


def load_dust(frame):
    i = min(max(frame - scene.frame_start, 0), frames - 1)
    fh.seek(8 + i * n * 12)
    pts = np.frombuffer(fh.read(n * 12), dtype=np.float32)
    dust.data.vertices.foreach_set("co", pts)
    dust.data.update()


def screen(cam, world_pt):
    p = world_to_camera_view(scene, cam, Vector(world_pt))
    return p.x, p.y, p.z


def light_meta(frame):
    """(x, y, strength, kind) of the dominant light for god rays / anamorphic flare."""
    cam = scene.camera
    T = cam.name
    beam = bpy.data.objects["beam_spot"].data.energy
    if T in ("cam_solar", "cam_hero"):
        sun = bpy.data.objects["sun"]
        d = sun.matrix_world.to_quaternion() @ Vector((0, 0, 1))  # towards the sun
        x, y, z = screen(cam, cam.location + d * 500)
        s = bpy.data.objects["sun"].data.energy / 4.5
        return x, y, s if z > 0 else 0.0, "sun"
    if T in ("cam_reveal", "cam_drop"):
        x, y, z = screen(cam, bpy.data.objects["beam_spot"].location)
        return x, y, (beam / 180.0) * (1 if z > 0 else 0), "beam"
    if T == "cam_card":
        x, y, z = screen(cam, bpy.data.objects["rfid_ring"].location)
        m = bpy.data.materials["rfid_glow"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value
        return x, y, m / 120.0, "rfid"
    return 0.5, 0.5, 0.0, "none"


for f in range(A, B + 1, STEP):
    if os.path.exists(os.path.join(OUT, "hdr", f"f_{f:04d}.hdr")):
        continue  # resumable: skip frames already on disk
    scene.frame_set(f)
    load_dust(f)
    x, y, s, kind = light_meta(f)
    with open(os.path.join(OUT, "meta", f"f_{f:04d}.txt"), "w") as m:
        m.write(f"{x:.5f} {y:.5f} {s:.4f} {kind} {scene.camera.name}\n")
    scene.render.filepath = os.path.join(OUT, "hdr", f"f_{f:04d}.hdr")
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {f}", flush=True)
