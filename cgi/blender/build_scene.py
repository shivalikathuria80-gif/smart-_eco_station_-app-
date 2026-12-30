"""Builds the Smart Eco Station CGI scene in Blender (Cycles) and saves it as a .blend.

Run:  python build_scene.py <repo_models_dir> <sim_dir> <out.blend>
(uses the `bpy` module, i.e. Blender 5.x running headless inside Python)

What it does
  * imports the three project models (main station, solar station, weather box)
  * swaps their flat colours for physically based materials (corrugated cardboard,
    solder-mask PCBs, brushed metal, backlit LCDs, solar cells ...)
  * adds a walnut table, studio lights, a physical sky, depth of field, motion blur
  * animates the story: card tap, X-ray reveal, slow-motion paper drop (from the C++ sim),
    moisture scan, flap tip, compactor, sunrise on the solar panel, weather box, hero title
  * one camera per shot, switched with timeline markers
"""
import math
import os
import sys

import bpy  # noqa: E402  (must come before bmesh/mathutils)
import bmesh
from mathutils import Euler, Vector

MODELS, SIM, OUT = sys.argv[-3], sys.argv[-2], sys.argv[-1]
HERE = os.path.dirname(os.path.abspath(__file__))
TL = {}
for line in open(os.path.join(HERE, "..", "timeline.txt")):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        TL[k] = float(v)
FPS = int(TL["fps"])
F_END = int(TL["frame_end"])
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = int(TL["frame_start"]), F_END


def smoothstep(a, b, x):
    if b == a:
        return 1.0 if x >= b else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def flap_angle(frame):  # identical to cpp/common.hpp
    a = math.radians(TL["flap_angle_deg"])
    return a * (smoothstep(TL["flap_tilt_start"], TL["flap_tilt_end"], frame)
                - smoothstep(TL["flap_return_start"], TL["flap_return_end"], frame))


# ------------------------------------------------------------------ node helpers
def new_mat(name):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m, nt, bsdf, out


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        if k.startswith("_"):
            setattr(n, k[1:], v)
        else:
            n.inputs[k].default_value = v
    return n


def link(nt, a, b):
    nt.links.new(a, b)


def hex_rgb(h):
    h = h.lstrip("#")[:6]
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, 1.0)


def bump_chain(nt, bsdf, layers):
    """layers: list of (height_output, strength, distance). Chains bump nodes."""
    normal = None
    for h, strength, dist in layers:
        b = node(nt, "ShaderNodeBump", Strength=strength, Distance=dist)
        link(nt, h, b.inputs["Height"])
        if normal is not None:
            link(nt, normal, b.inputs["Normal"])
        normal = b.outputs[0]
    link(nt, normal, bsdf.inputs["Normal"])


# ------------------------------------------------------------------ materials
def mat_cardboard(name, base_hex, flute_axis="Z"):
    m, nt, bsdf, _ = new_mat(name)
    tc = node(nt, "ShaderNodeTexCoord")
    base = hex_rgb(base_hex)
    # large blotches + fibre speckle -> colour variation
    blot = node(nt, "ShaderNodeTexNoise", Scale=18.0, Detail=6.0, Roughness=0.6)
    link(nt, tc.outputs["Object"], blot.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = tuple(c * 0.78 for c in base[:3]) + (1,)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = tuple(min(1, c * 1.12) for c in base[:3]) + (1,)
    link(nt, blot.outputs["Fac"], ramp.inputs["Fac"])
    fib = node(nt, "ShaderNodeTexNoise", Scale=900.0, Detail=4.0, Roughness=0.7)
    link(nt, tc.outputs["Object"], fib.inputs["Vector"])
    mix = node(nt, "ShaderNodeMix", _data_type="RGBA", _blend_type="MULTIPLY", Factor=0.18)
    link(nt, ramp.outputs["Color"], mix.inputs[6])
    link(nt, fib.outputs["Color"], mix.inputs[7])
    # handling stains (darker, a little shinier)
    st = node(nt, "ShaderNodeTexNoise", Scale=6.0, Detail=3.0)
    link(nt, tc.outputs["Object"], st.inputs["Vector"])
    stm = node(nt, "ShaderNodeMapRange", **{"From Min": 0.62, "From Max": 0.72})
    link(nt, st.outputs["Fac"], stm.inputs["Value"])
    mix2 = node(nt, "ShaderNodeMix", _data_type="RGBA", _blend_type="MULTIPLY")
    mix2.inputs[7].default_value = (0.72, 0.62, 0.52, 1)
    link(nt, stm.outputs["Result"], mix2.inputs["Factor"])
    link(nt, mix.outputs[2], mix2.inputs[6])
    link(nt, mix2.outputs[2], bsdf.inputs["Base Color"])
    rough = node(nt, "ShaderNodeMapRange", **{"To Min": 0.86, "To Max": 0.7})
    link(nt, stm.outputs["Result"], rough.inputs["Value"])
    link(nt, rough.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Sheen Weight"].default_value = 0.35
    bsdf.inputs["Sheen Roughness"].default_value = 0.6
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    # corrugation flutes (4 mm pitch) seen through the liner + paper fibres + dents
    sep = node(nt, "ShaderNodeSeparateXYZ")
    link(nt, tc.outputs["Object"], sep.inputs[0])
    wave = node(nt, "ShaderNodeTexWave", Scale=1.0, Distortion=0.6, Detail=1.0)
    wave.wave_type, wave.bands_direction = "BANDS", "X"
    flutes = node(nt, "ShaderNodeMath", _operation="MULTIPLY", **{})
    flutes.inputs[1].default_value = 250.0
    link(nt, sep.outputs[flute_axis], flutes.inputs[0])
    comb = node(nt, "ShaderNodeCombineXYZ")
    link(nt, flutes.outputs[0], comb.inputs[0])
    link(nt, comb.outputs[0], wave.inputs["Vector"])
    dent = node(nt, "ShaderNodeTexNoise", Scale=60.0, Detail=8.0, Roughness=0.65)
    link(nt, tc.outputs["Object"], dent.inputs["Vector"])
    bump_chain(nt, bsdf, [(wave.outputs["Fac"], 0.05, 0.0004),
                          (fib.outputs["Fac"], 0.12, 0.0002),
                          (dent.outputs["Fac"], 0.08, 0.0008)])
    return m


def mat_pcb(name, hex_):
    m, nt, bsdf, _ = new_mat(name)
    tc = node(nt, "ShaderNodeTexCoord")
    br = node(nt, "ShaderNodeTexBrick", Scale=220.0, **{"Mortar Size": 0.06})
    br.inputs["Color1"].default_value = hex_rgb(hex_)
    br.inputs["Color2"].default_value = tuple(c * 0.8 for c in hex_rgb(hex_)[:3]) + (1,)
    br.inputs["Mortar"].default_value = tuple(min(1, c * 1.5) for c in hex_rgb(hex_)[:3]) + (1,)
    link(nt, tc.outputs["Object"], br.inputs["Vector"])
    link(nt, br.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.32
    bsdf.inputs["Coat Weight"].default_value = 0.6
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    bump_chain(nt, bsdf, [(br.outputs["Fac"], 0.05, 0.0002)])
    return m


def mat_metal(name, hex_, rough=0.28, brushed=True):
    m, nt, bsdf, _ = new_mat(name)
    bsdf.inputs["Base Color"].default_value = hex_rgb(hex_)
    bsdf.inputs["Metallic"].default_value = 1.0
    if brushed:
        tc = node(nt, "ShaderNodeTexCoord")
        mp = node(nt, "ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (2000.0, 8.0, 8.0)
        link(nt, tc.outputs["Object"], mp.inputs["Vector"])
        n = node(nt, "ShaderNodeTexNoise", Scale=1.0, Detail=10.0)
        link(nt, mp.outputs[0], n.inputs["Vector"])
        r = node(nt, "ShaderNodeMapRange", **{"To Min": rough * 0.6, "To Max": rough * 1.4})
        link(nt, n.outputs["Fac"], r.inputs["Value"])
        link(nt, r.outputs["Result"], bsdf.inputs["Roughness"])
        bump_chain(nt, bsdf, [(n.outputs["Fac"], 0.04, 0.0002)])
        bsdf.inputs["Anisotropic"].default_value = 0.6
    else:
        bsdf.inputs["Roughness"].default_value = rough
    return m


def mat_plastic(name, hex_, rough=0.38, coat=0.0):
    m, nt, bsdf, _ = new_mat(name)
    bsdf.inputs["Base Color"].default_value = hex_rgb(hex_)
    tc = node(nt, "ShaderNodeTexCoord")
    n = node(nt, "ShaderNodeTexNoise", Scale=300.0, Detail=6.0)
    link(nt, tc.outputs["Object"], n.inputs["Vector"])
    r = node(nt, "ShaderNodeMapRange", **{"To Min": rough * 0.85, "To Max": rough * 1.15})
    link(nt, n.outputs["Fac"], r.inputs["Value"])
    link(nt, r.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Coat Weight"].default_value = coat
    bump_chain(nt, bsdf, [(n.outputs["Fac"], 0.02, 0.0001)])
    return m


def mat_emit(name, hex_, strength, glass=True):
    """Backlit LCD / LED: emission under a thin glossy cover."""
    m, nt, bsdf, _ = new_mat(name)
    bsdf.inputs["Base Color"].default_value = hex_rgb(hex_)
    bsdf.inputs["Emission Color"].default_value = hex_rgb(hex_)
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.08 if glass else 0.5
    bsdf.inputs["Coat Weight"].default_value = 1.0 if glass else 0.0
    bsdf.inputs["Coat Roughness"].default_value = 0.04
    return m


def mat_solar(name):
    m, nt, bsdf, _ = new_mat(name)
    tc = node(nt, "ShaderNodeTexCoord")
    br = node(nt, "ShaderNodeTexBrick", Scale=160.0, **{"Mortar Size": 0.04, "Brick Width": 0.5, "Row Height": 0.5})
    br.offset = 0.0
    br.inputs["Color1"].default_value = (0.010, 0.022, 0.07, 1)
    br.inputs["Color2"].default_value = (0.014, 0.028, 0.085, 1)
    br.inputs["Mortar"].default_value = (0.55, 0.56, 0.6, 1)
    link(nt, tc.outputs["Object"], br.inputs["Vector"])
    fing = node(nt, "ShaderNodeTexWave", Scale=420.0, Distortion=0.0)
    fing.wave_profile = "SAW"
    link(nt, tc.outputs["Object"], fing.inputs["Vector"])
    fm = node(nt, "ShaderNodeMapRange", **{"From Min": 0.96, "From Max": 1.0})
    link(nt, fing.outputs["Fac"], fm.inputs["Value"])
    mix = node(nt, "ShaderNodeMix", _data_type="RGBA", Factor=0.5)
    link(nt, fm.outputs["Result"], mix.inputs["Factor"])
    link(nt, br.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (0.5, 0.52, 0.56, 1)
    link(nt, mix.outputs[2], bsdf.inputs["Base Color"])
    metal = node(nt, "ShaderNodeMath", _operation="MAXIMUM")
    link(nt, br.outputs["Fac"], metal.inputs[0])
    link(nt, fm.outputs["Result"], metal.inputs[1])
    link(nt, metal.outputs[0], bsdf.inputs["Metallic"])
    bsdf.inputs["Roughness"].default_value = 0.2
    bsdf.inputs["Coat Weight"].default_value = 1.0      # tempered glass
    bsdf.inputs["Coat Roughness"].default_value = 0.02
    bsdf.inputs["Coat IOR"].default_value = 1.52
    bsdf.inputs["Thin Film Thickness"].default_value = 140.0   # anti-reflective coating sheen
    bsdf.inputs["Thin Film IOR"].default_value = 2.0
    return m


def mat_paper(name):
    m, nt, bsdf, _ = new_mat(name)
    tc = node(nt, "ShaderNodeTexCoord")
    bsdf.inputs["Base Color"].default_value = (0.82, 0.8, 0.74, 1)
    bsdf.inputs["Roughness"].default_value = 0.72
    bsdf.inputs["Subsurface Weight"].default_value = 0.25
    bsdf.inputs["Subsurface Radius"].default_value = (0.002, 0.002, 0.0015)
    bsdf.inputs["Sheen Weight"].default_value = 0.3
    # printed lines on the scrap paper
    w = node(nt, "ShaderNodeTexWave", Scale=60.0, Distortion=2.0)
    link(nt, tc.outputs["Object"], w.inputs["Vector"])
    wm = node(nt, "ShaderNodeMapRange", **{"From Min": 0.92, "From Max": 1.0})
    link(nt, w.outputs["Fac"], wm.inputs["Value"])
    mix = node(nt, "ShaderNodeMix", _data_type="RGBA")
    link(nt, wm.outputs["Result"], mix.inputs["Factor"])
    mix.inputs[6].default_value = (0.82, 0.8, 0.74, 1)
    mix.inputs[7].default_value = (0.08, 0.12, 0.35, 1)
    link(nt, mix.outputs[2], bsdf.inputs["Base Color"])
    v = node(nt, "ShaderNodeTexVoronoi", Scale=180.0)
    v.feature = "DISTANCE_TO_EDGE"
    link(nt, tc.outputs["Object"], v.inputs["Vector"])
    n = node(nt, "ShaderNodeTexNoise", Scale=1500.0)
    link(nt, tc.outputs["Object"], n.inputs["Vector"])
    bump_chain(nt, bsdf, [(v.outputs["Distance"], 0.25, 0.0005), (n.outputs["Fac"], 0.1, 0.0001)])
    return m


def mat_wood(name):
    m, nt, bsdf, _ = new_mat(name)
    tc = node(nt, "ShaderNodeTexCoord")
    mp = node(nt, "ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 7.0, 1.0)
    link(nt, tc.outputs["Object"], mp.inputs["Vector"])
    w = node(nt, "ShaderNodeTexWave", Scale=6.0, Distortion=7.0, Detail=4.0, **{"Detail Scale": 1.5})
    w.wave_type, w.rings_direction = "RINGS", "SPHERICAL"
    link(nt, mp.outputs[0], w.inputs["Vector"])
    n = node(nt, "ShaderNodeTexNoise", Scale=40.0, Detail=10.0)
    link(nt, mp.outputs[0], n.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.045, 0.022, 0.011, 1)
    ramp.color_ramp.elements[1].color = (0.16, 0.085, 0.042, 1)
    mx = node(nt, "ShaderNodeMix", _data_type="FLOAT", Factor=0.25)
    link(nt, w.outputs["Fac"], mx.inputs[2])
    link(nt, n.outputs["Fac"], mx.inputs[3])
    link(nt, mx.outputs[0], ramp.inputs["Fac"])
    link(nt, ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45
    bsdf.inputs["Coat Weight"].default_value = 0.55   # satin lacquer
    bsdf.inputs["Coat Roughness"].default_value = 0.18
    scr = node(nt, "ShaderNodeTexNoise", Scale=4.0, Detail=12.0, Roughness=0.75)
    link(nt, tc.outputs["Object"], scr.inputs["Vector"])
    cr = node(nt, "ShaderNodeMapRange", **{"To Min": 0.08, "To Max": 0.3})
    link(nt, scr.outputs["Fac"], cr.inputs["Value"])
    link(nt, cr.outputs["Result"], bsdf.inputs["Coat Roughness"])
    bump_chain(nt, bsdf, [(w.outputs["Fac"], 0.06, 0.001), (n.outputs["Fac"], 0.04, 0.0005)])
    return m


CARD = {"a87d4b", "b98b55", "c9a06a", "d2ad78", "b98a55", "c49a62", "b98c55"}
PCB = {"2e8b3a", "1f6e3a", "00838f", "00878f", "2e7d4f", "2f7d4f", "1f5fbf", "2d5fd6", "1f5fa8", "3366aa", "1f4fa0"}
LCD_BG = {"3a6fd8", "2f63d8", "2c63c7", "3d8fe0", "2a5bd7"}
LCD_TXT = {"f2f6ff", "eef6ff"}
METAL = {"c8ccd2", "c0c4c8", "b9bcc2", "9aa0a8", "9ea6ae", "8d8f93", "c9ccd1", "b7b7b7", "bdbdbd", "c8c8c8", "b9bdc4", "cfd8e0"}
GOLD = {"d8a640", "c9a23a", "d9bd8c"}
CACHE = {}


def pbr_for(hexname, objname):
    h = hexname.lstrip("#")[:6].lower()
    key = (h, objname if h in LCD_BG else "")
    if key in CACHE:
        return CACHE[key]
    if h in CARD:
        m = mat_cardboard("card_" + h, h)
    elif h == "1c2f5c":
        m = mat_solar("solar_cells")
    elif h in LCD_BG:
        m = mat_emit("lcd_" + h + objname, h, 2.2)
    elif h in LCD_TXT:
        m = mat_emit("lcdtxt_" + h, h, 6.0)
    elif h in PCB:
        m = mat_pcb("pcb_" + h, h)
    elif h in GOLD:
        m = mat_metal("gold_" + h, h, 0.22, brushed=False)
    elif h in METAL:
        m = mat_metal("metal_" + h, h, 0.3 if h != "cfd8e0" else 0.1)
    elif h in {"2e9d57", "2f6fd0", "e8742c", "dd3333", "c62828", "6b3a1e"}:
        m = mat_plastic("paint_" + h, h, 0.45, coat=0.2)
    elif h in {"f2f2f2", "d9d9d9", "f3f1ea", "f4efe4", "e9e3d2"}:
        m = mat_plastic("white_" + h, h, 0.35)
    else:  # blacks and greys
        m = mat_plastic("black_" + h, h, 0.42, coat=0.15)
    CACHE[key] = m
    return m


# ------------------------------------------------------------------ import models
def import_glb(fname, offset, rot_z=0.0, prefix=""):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, fname))
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new(prefix + "ROOT", None)
    scene.collection.objects.link(root)
    bpy.context.view_layer.update()
    # bake the glTF Y-up -> Z-up conversion into the meshes so object space == world axes
    from mathutils import Matrix
    for o in new:
        if o.type == "MESH":
            mw = o.matrix_world.copy()
            o.parent = None
            o.data = o.data.copy()
            o.data.transform(mw)
            o.matrix_world = Matrix.Identity(4)
            o.parent = root
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    new = [o for o in bpy.data.objects if o.parent == root]
    root.location = offset
    root.rotation_euler = (0, 0, rot_z)
    parts = {}
    for o in new:
        if o.type != "MESH":
            continue
        base = o.name.split(".")[0]
        if "#" in base:
            base = base.split("#")[-1]
        parts[base] = o
        o.name = prefix + base
        # weld + bevel so every edge catches a highlight like real cut cardboard
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(o.data)
        bm.free()
        for p in o.data.polygons:
            p.use_smooth = False
        bev = o.modifiers.new("bevel", "BEVEL")
        bev.width, bev.segments, bev.limit_method = 0.0007, 2, "ANGLE"
        bev.angle_limit = math.radians(40)
        bev.harden_normals = True
        for i, slot in enumerate(o.material_slots):
            if slot.material:
                o.material_slots[i].material = pbr_for(slot.material.name, base)
    return root, parts


st_root, ST = import_glb("eco-station.glb", (0, 0, 0))
so_root, SO = import_glb("solar-station.glb", (0.56, 0.06, 0), math.radians(-14), "solar_")
wb_root, WB = import_glb("weather-box.glb", (-0.44, 0.02, 0), math.radians(16), "wx_")
bpy.context.view_layer.update()

# ------------------------------------------------------------------ X-ray housing shader
housing = ST["housing"]
hm = mat_cardboard("housing_card", "b98b55")
nt = hm.node_tree
out = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"][0]
card_bsdf = [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"][0]
tc = node(nt, "ShaderNodeTexCoord")
sep = node(nt, "ShaderNodeSeparateXYZ")
link(nt, tc.outputs["Object"], sep.inputs[0])
reveal = nt.nodes.new("ShaderNodeValue")
reveal.name = reveal.label = "REVEAL"
reveal.outputs[0].default_value = 0.34
gt = node(nt, "ShaderNodeMath", _operation="GREATER_THAN")
link(nt, sep.outputs["Z"], gt.inputs[0])
link(nt, reveal.outputs[0], gt.inputs[1])
# glowing scan edge
dist = node(nt, "ShaderNodeMath", _operation="SUBTRACT")
link(nt, sep.outputs["Z"], dist.inputs[0])
link(nt, reveal.outputs[0], dist.inputs[1])
band = node(nt, "ShaderNodeMapRange", **{"From Min": 0.0, "From Max": 0.006, "To Min": 1.0, "To Max": 0.0})
absd = node(nt, "ShaderNodeMath", _operation="ABSOLUTE")
link(nt, dist.outputs[0], absd.inputs[0])
link(nt, absd.outputs[0], band.inputs["Value"])
# hologram: fresnel rim + scanlines
lw = node(nt, "ShaderNodeLayerWeight", Blend=0.35)
scan = node(nt, "ShaderNodeTexWave", Scale=1.0)
scan.bands_direction = "Z"
sc_m = node(nt, "ShaderNodeMapping")
sc_m.inputs["Scale"].default_value = (1, 1, 180)
link(nt, tc.outputs["Object"], sc_m.inputs["Vector"])
link(nt, sc_m.outputs[0], scan.inputs["Vector"])
holo_amt = node(nt, "ShaderNodeMath", _operation="MULTIPLY_ADD")
link(nt, lw.outputs["Facing"], holo_amt.inputs[0])
holo_amt.inputs[1].default_value = 1.0
link(nt, scan.outputs["Fac"], holo_amt.inputs[2])
holo_s = node(nt, "ShaderNodeMath", _operation="MULTIPLY")
link(nt, holo_amt.outputs[0], holo_s.inputs[0])
holo_s.inputs[1].default_value = 0.1
edge_s = node(nt, "ShaderNodeMath", _operation="MULTIPLY")
link(nt, band.outputs["Result"], edge_s.inputs[0])
edge_s.inputs[1].default_value = 60.0
tot = node(nt, "ShaderNodeMath", _operation="ADD")
link(nt, holo_s.outputs[0], tot.inputs[0])
link(nt, edge_s.outputs[0], tot.inputs[1])
em = node(nt, "ShaderNodeEmission")
em.inputs["Color"].default_value = (0.15, 0.75, 1.0, 1)
link(nt, tot.outputs[0], em.inputs["Strength"])
tr = node(nt, "ShaderNodeBsdfTransparent")
addh = node(nt, "ShaderNodeAddShader")
link(nt, tr.outputs[0], addh.inputs[0])
link(nt, em.outputs[0], addh.inputs[1])
mixs = node(nt, "ShaderNodeMixShader")
link(nt, gt.outputs[0], mixs.inputs["Fac"])
link(nt, card_bsdf.outputs[0], mixs.inputs[1])
link(nt, addh.outputs[0], mixs.inputs[2])
# band also glows on the cardboard side just below the edge
edge_card = node(nt, "ShaderNodeEmission")
edge_card.inputs["Color"].default_value = (0.2, 0.8, 1.0, 1)
link(nt, edge_s.outputs[0], edge_card.inputs["Strength"])
fin = node(nt, "ShaderNodeAddShader")
link(nt, mixs.outputs[0], fin.inputs[0])
link(nt, edge_card.outputs[0], fin.inputs[1])
link(nt, fin.outputs[0], out.inputs["Surface"])
housing.material_slots[0].material = hm


def key_reveal(frame, value, interp="BEZIER"):
    reveal.outputs[0].default_value = value
    reveal.outputs[0].keyframe_insert("default_value", frame=frame)


key_reveal(1, 0.34)
key_reveal(TL["xray_start"], 0.34)
key_reveal(TL["xray_end"], -0.01)
key_reveal(TL["shot_solar"] - 1, -0.01)
key_reveal(TL["shot_solar"], 0.34)        # back to plain cardboard after the cut
key_reveal(TL["shot_hero"], 0.34)

# ------------------------------------------------------------------ table + world
bpy.ops.mesh.primitive_plane_add(size=6.0, location=(0, 0, -0.0005))
table = bpy.context.active_object
table.name = "table"
table.data.materials.append(mat_wood("walnut"))

world = bpy.data.worlds.new("world")
scene.world = world
wnt = world.node_tree
bg = wnt.nodes["Background"]
sky = wnt.nodes.new("ShaderNodeTexSky")
sky.sky_type = "MULTIPLE_SCATTERING" if "MULTIPLE_SCATTERING" in sky.bl_rna.properties["sky_type"].enum_items.keys() else "SINGLE_SCATTERING"
for attr, val in (("sun_disc", True), ("altitude", 200.0), ("air_density", 1.0), ("aerosol_density", 2.0), ("ozone_density", 1.0)):
    if hasattr(sky, attr):
        setattr(sky, attr, val)
link(wnt, sky.outputs[0], bg.inputs["Color"])


def sky_key(frame, elev_deg, rot_deg, strength):
    sky.sun_elevation = math.radians(elev_deg)
    sky.sun_rotation = math.radians(rot_deg)
    bg.inputs["Strength"].default_value = strength
    sky.keyframe_insert("sun_elevation", frame=frame)
    sky.keyframe_insert("sun_rotation", frame=frame)
    bg.inputs["Strength"].keyframe_insert("default_value", frame=frame)


# night studio for the station shots, sunrise for the solar shot, golden hour for the hero
sky_key(1, 4, 160, 0.004)
sky_key(TL["shot_solar"] - 1, 4, 160, 0.004)
sky_key(TL["shot_solar"], 0.5, 125, 0.09)
sky_key(TL["shot_weather"] - 1, 7.0, 125, 0.12)
sky_key(TL["shot_weather"], 6, 160, 0.01)
sky_key(TL["shot_hero"] - 1, 6, 160, 0.01)
sky_key(TL["shot_hero"], 7, 150, 0.05)
sky_key(F_END, 5, 140, 0.05)


# ------------------------------------------------------------------ lights
def add_light(name, kind, loc, rot, energy, color, size=0.3, spot=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy, ld.color = energy, color
    if kind == "AREA":
        ld.shape, ld.size, ld.size_y = "RECTANGLE", size, size * 0.6
    if kind == "SPOT":
        ld.spot_size, ld.spot_blend, ld.shadow_soft_size = spot, 0.35, 0.01
    if kind == "SUN":
        ld.angle = math.radians(0.6)
    ob = bpy.data.objects.new(name, ld)
    ob.location, ob.rotation_euler = loc, rot
    scene.collection.objects.link(ob)
    return ob


def aim(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def energy_keys(ob, pairs):
    for f, e in pairs:
        ob.data.energy = e
        ob.data.keyframe_insert("energy", frame=f)


key = add_light("key_softbox", "AREA", (-0.55, -0.7, 0.75), (0, 0, 0), 60, (1.0, 0.86, 0.72), 0.5)
aim(key, (0, 0, 0.15))
rim = add_light("rim_cool", "AREA", (0.6, 0.65, 0.55), (0, 0, 0), 40, (0.55, 0.75, 1.0), 0.35)
aim(rim, (0, 0, 0.2))
beam = add_light("beam_spot", "SPOT", (0.25, 0.15, 1.15), (0, 0, 0), 0, (1.0, 0.92, 0.8), spot=math.radians(28))
aim(beam, (0, 0, 0.12))
inner = add_light("inside_glow", "POINT", (0.0, 0.0, 0.24), (0, 0, 0), 0, (0.55, 0.85, 1.0))
inner.data.shadow_soft_size = 0.02
sun = add_light("sun", "SUN", (0, 0, 2), Euler((math.radians(86), 0, math.radians(125))), 0, (1.0, 0.62, 0.36))
wx_key = add_light("wx_key", "AREA", (-0.8, -0.1, 0.14), (0, 0, 0), 0, (1.0, 0.9, 0.8), 0.25)
aim(wx_key, (-0.44, 0.02, 0.05))

S = TL
energy_keys(key, [(1, 0), (24, 0), (90, 22), (S["shot_card"], 18), (S["shot_drop"], 14), (S["shot_solar"] - 1, 14),
                  (S["shot_solar"], 4), (S["shot_weather"] - 1, 4), (S["shot_weather"], 6), (S["shot_hero"] - 1, 6),
                  (S["shot_hero"], 10), (F_END, 10)])
energy_keys(rim, [(1, 0), (40, 0), (100, 30), (S["shot_solar"] - 1, 30), (S["shot_solar"], 0),
                  (S["shot_weather"] - 1, 0), (S["shot_weather"], 22), (S["shot_hero"] - 1, 22), (S["shot_hero"], 14)])
energy_keys(beam, [(1, 0), (10, 0), (60, 90), (S["shot_card"] - 1, 90), (S["shot_card"], 0),
                   (S["shot_drop"], 60), (S["shot_solar"] - 1, 60), (S["shot_solar"], 0)])
energy_keys(inner, [(1, 0), (S["xray_start"], 0), (S["xray_end"], 0.15), (S["shot_solar"] - 1, 0.15), (S["shot_solar"], 0)])
energy_keys(sun, [(1, 0), (S["shot_solar"] - 1, 0), (S["shot_solar"], 1.5), (S["shot_weather"] - 1, 4.5),
                  (S["shot_weather"], 0), (S["shot_hero"] - 1, 0), (S["shot_hero"], 2.2), (F_END, 2.2)])
energy_keys(wx_key, [(1, 0), (S["shot_weather"] - 1, 0), (S["shot_weather"], 3), (S["shot_hero"] - 1, 3), (S["shot_hero"], 0)])
sun.rotation_euler = Euler((math.radians(89.5), 0, math.radians(125)))
sun.keyframe_insert("rotation_euler", frame=S["shot_solar"])
sun.rotation_euler = Euler((math.radians(83), 0, math.radians(125)))
sun.keyframe_insert("rotation_euler", frame=S["shot_weather"] - 1)
sun.rotation_euler = Euler((math.radians(83), 0, math.radians(150)))
sun.keyframe_insert("rotation_euler", frame=S["shot_hero"])
sun.rotation_euler = Euler((math.radians(84), 0, math.radians(140)))
sun.keyframe_insert("rotation_euler", frame=F_END)

# ------------------------------------------------------------------ LCD text (main station 16x2)
def lcd_text(name, l1, l2, frames, parent=None, origin=(0.0405, -0.08435, 0.2315), size=0.0052, color="eef6ff"):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = l1 + "\n" + l2
    cu.font = bpy.data.fonts.load(MONO, check_existing=True)
    cu.size, cu.space_line = size, 1.05
    ob = bpy.data.objects.new(name, cu)
    ob.location = origin
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.data.materials.append(pbr_for(color, ""))
    scene.collection.objects.link(ob)
    a, b = frames
    for f, vis in ((1, False), (a, True), (b + 1, False)):
        ob.hide_render = not vis
        ob.keyframe_insert("hide_render", frame=f)
    return ob


C = TL
lcd_text("lcd_idle", "  SMART  ECO  ", " Tap your card", (1, C["card_tap"] + 3))
lcd_text("lcd_hello", " Card OK Hi!  ", "Drop your waste", (C["card_tap"] + 4, C["scan_start"] - 1))
lcd_text("lcd_scan", " Scanning...  ", " Moisture: DRY", (C["scan_start"], C["flap_tilt_end"] + 20))
lcd_text("lcd_points", " DRY  +10 pts ", " Total: 130pts", (C["flap_tilt_end"] + 21, C["compact_start"] - 1))
lcd_text("lcd_comp", " DRY bin 70%  ", " Compacting...", (C["compact_start"], C["compact_end"] + 6))
lcd_text("lcd_thanks", "  Thank you!  ", " Earth says :)", (C["compact_end"] + 7, F_END))

# ------------------------------------------------------------------ RFID card + glow ring
bpy.ops.mesh.primitive_cube_add(size=1)
card = bpy.context.active_object
card.name = "eco_card"
card.scale = (0.0856, 0.0008, 0.054)
bpy.ops.object.transform_apply(scale=True)
bv = card.modifiers.new("b", "BEVEL")
bv.width, bv.segments = 0.003, 6
cm, cnt, cbsdf, _ = new_mat("card_pvc")
cbsdf.inputs["Roughness"].default_value = 0.22
cbsdf.inputs["Coat Weight"].default_value = 0.6
ctc = node(cnt, "ShaderNodeTexCoord")
csep = node(cnt, "ShaderNodeSeparateXYZ")
link(cnt, ctc.outputs["Object"], csep.inputs[0])
cgr = node(cnt, "ShaderNodeValToRGB")
cgr.color_ramp.interpolation = "CONSTANT"
cgr.color_ramp.elements[0].color = (0.9, 0.92, 0.9, 1)
cgr.color_ramp.elements[1].position = 0.78
cgr.color_ramp.elements[1].color = (0.03, 0.35, 0.12, 1)
cmr = node(cnt, "ShaderNodeMapRange", **{"From Min": -0.027, "From Max": 0.027})
link(cnt, csep.outputs["Z"], cmr.inputs["Value"])
link(cnt, cmr.outputs["Result"], cgr.inputs["Fac"])
link(cnt, cgr.outputs["Color"], cbsdf.inputs["Base Color"])
card.data.materials.append(cm)
ctext = bpy.data.curves.new("card_txt", "FONT")
ctext.body = "ECO CARD"
ctext.font = bpy.data.fonts.load(SANS_BOLD, check_existing=True)
ctext.size, ctext.extrude = 0.008, 0.00005
ctob = bpy.data.objects.new("card_txt", ctext)
ctob.location, ctob.rotation_euler = (-0.034, -0.00045, -0.004), (math.radians(90), 0, 0)
ctob.parent = card
ctob.data.materials.append(pbr_for("2e7d4f", ""))
scene.collection.objects.link(ctob)
tap = C["card_tap"]
rfid_c = Vector((-0.085, -0.0775, 0.225))
for f, loc, rot in ((C["shot_card"], (0.08, -0.16, 0.25), (0.2, 0.5, -0.6)),
                    (tap - 12, (-0.07, -0.095, 0.229), (0.05, 0.08, -0.12)),
                    (tap, (-0.085, -0.0795, 0.225), (0, 0, 0)),
                    (tap + 8, (-0.085, -0.0795, 0.225), (0, 0, 0)),
                    (tap + 30, (-0.02, -0.2, 0.27), (-0.3, -0.4, 0.4))):
    card.location, card.rotation_euler = loc, rot
    card.keyframe_insert("location", frame=f)
    card.keyframe_insert("rotation_euler", frame=f)
card.location = (0.08, -0.16, 0.25)
card.keyframe_insert("location", frame=1)


def visible_between(ob, a, b):
    for f, vis in ((1, False), (int(a), True), (int(b) + 1, False)):
        ob.hide_render = not vis
        ob.keyframe_insert("hide_render", frame=f)


visible_between(card, C["shot_card"], C["shot_drop"] - 1)
visible_between(ctob, C["shot_card"], C["shot_drop"] - 1)

bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.0008, location=(rfid_c.x, -0.0778, rfid_c.z),
                                 rotation=(math.radians(90), 0, 0))
ring = bpy.context.active_object
ring.name = "rfid_ring"
visible_between(ring, tap - 1, tap + 24)
rm = mat_emit("rfid_glow", "3ddc84", 0.0, glass=False)
ring.data.materials.append(rm)
rstr = rm.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
for f, e in ((1, 0), (tap - 1, 0), (tap + 2, 120), (tap + 22, 0)):
    rstr.default_value = e
    rstr.keyframe_insert("default_value", frame=f)
for f, s in ((tap - 1, 0.6), (tap + 22, 1.6)):
    ring.scale = (s, s, s)
    ring.keyframe_insert("scale", frame=f)

# ------------------------------------------------------------------ waste pile + paper ball
def crumple(name, r, loc, seed, mat, squash=1.0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    tex = bpy.data.textures.new(name + "_v", "VORONOI")
    tex.noise_scale = r * 0.9
    tex.distance_metric = "DISTANCE"
    d = o.modifiers.new("crumple", "DISPLACE")
    d.texture, d.strength, d.mid_level = tex, -r * 0.55, 0.5
    d.texture_coords = "LOCAL"
    t2 = bpy.data.textures.new(name + "_n", "CLOUDS")
    t2.noise_scale = r * 0.35
    d2 = o.modifiers.new("wrinkle", "DISPLACE")
    d2.texture, d2.strength = t2, r * 0.12
    o.rotation_euler = (seed * 1.3, seed * 0.7, seed * 2.1)
    o.scale = (1, 1, squash)
    o.data.materials.append(mat)
    bpy.ops.object.shade_flat()
    return o


paper = mat_paper("paper")
ball = crumple("paper_ball", 0.011, (0.026, -0.035, 0.43), 1, paper)
import csv
rows = list(csv.DictReader(open(os.path.join(SIM, "ball.csv"))))
for r in rows:
    f = int(r["frame"])
    ball.location = (float(r["x"]), float(r["y"]), float(r["z"]))
    ball.rotation_euler = (float(r["rx"]), float(r["ry"]), float(r["rz"]))
    ball.keyframe_insert("location", frame=f)
    ball.keyframe_insert("rotation_euler", frame=f)
ball.hide_render = True
ball.keyframe_insert("hide_render", frame=1)
ball.hide_render = False
ball.keyframe_insert("hide_render", frame=int(TL["drop_start"]))
ball.hide_render = True
ball.keyframe_insert("hide_render", frame=int(TL["shot_solar"]))

pile = bpy.data.objects.new("dry_pile", None)
scene.collection.objects.link(pile)
pile.location = (0.07, 0, 0.006)
import random
random.seed(7)
cols = [mat_paper("paper2"), pbr_for("f2f2f2", ""), pbr_for("2f6fd0", ""), pbr_for("c9a06a", "")]
for i in range(26):
    r = random.uniform(0.012, 0.02)
    x = random.uniform(0.022, 0.118)
    y = random.uniform(-0.05, 0.05)
    layer = i // 9
    z = 0.006 + r * 0.8 + layer * 0.03
    o = crumple(f"dry_waste_{i}", r, (x, y, z), i + 3, cols[i % 4], squash=random.uniform(0.6, 1.0))
    o.parent = pile
    o.location = (x - 0.07, y, z - 0.006)
wet_pile = bpy.data.objects.new("wet_pile", None)
scene.collection.objects.link(wet_pile)
wet_mats = [mat_plastic("peel", "8a7a1c", 0.55), mat_plastic("leaf", "2f5a1e", 0.5), mat_plastic("organic", "4a2f18", 0.6)]
for i in range(14):
    r = random.uniform(0.012, 0.018)
    x, y = random.uniform(-0.12, -0.026), random.uniform(-0.05, 0.05)
    o = crumple(f"wet_waste_{i}", r, (x, y, 0.006 + r * 0.6 + (i // 7) * 0.02), i + 50, wet_mats[i % 3], squash=0.55)
    o.parent = wet_pile

# compaction: plate swings down, pile + ball squash
plate = ST["plate_dry"]
hinge = Vector((0.1, 0.059, 0.161))
pivot = bpy.data.objects.new("plate_hinge", None)
scene.collection.objects.link(pivot)
pivot.location = hinge
bpy.context.view_layer.update()
plate.parent = pivot
plate.matrix_parent_inverse = pivot.matrix_world.inverted()
for f, a in ((1, 0), (C["compact_start"], 0), (C["compact_hit"], 148), (C["compact_hit"] + 8, 148), (C["compact_end"], 0)):
    pivot.rotation_euler = (math.radians(a), 0, 0)
    pivot.keyframe_insert("rotation_euler", frame=f)
for f, s in ((C["compact_hit"] - 4, 1.0), (C["compact_hit"] + 2, 0.62), (C["compact_end"], 0.66)):
    pile.scale = (1, 1, s)
    pile.keyframe_insert("scale", frame=f)

# flap tilt (same curve the C++ physics used); pivot about Y through (0, *, 0.1952)
flap_pivot = bpy.data.objects.new("flap_pivot", None)
scene.collection.objects.link(flap_pivot)
flap_pivot.location = (0, 0, 0.1952)
bpy.context.view_layer.update()
for nm in ("flap", "inductive", "moisture"):
    o = ST[nm]
    o.parent = flap_pivot
    o.matrix_parent_inverse = flap_pivot.matrix_world.inverted()
for f in range(int(C["flap_tilt_start"]) - 1, int(C["flap_return_end"]) + 2):
    flap_pivot.rotation_euler = (0, flap_angle(f), 0)
    flap_pivot.keyframe_insert("rotation_euler", frame=f)

# ball squashes with the pile: parent-free, so key its scale + z by hand
for f, s in ((C["compact_hit"] - 4, 1.0), (C["compact_hit"] + 2, 0.55), (C["compact_end"], 0.6)):
    ball.scale = (1.15 if s < 1 else 1, 1.15 if s < 1 else 1, s)
    ball.keyframe_insert("scale", frame=f)

# moisture scan ring + ultrasonic fill pulse
bpy.ops.mesh.primitive_torus_add(major_radius=0.017, minor_radius=0.0005, location=(0.026, -0.035, 0.2))
scan_ring = bpy.context.active_object
scan_ring.name = "moisture_scan"
visible_between(scan_ring, C["scan_start"] - 1, C["scan_end"])
sm = mat_emit("scan_glow", "29b6f6", 0.0, glass=False)
scan_ring.data.materials.append(sm)
ss = sm.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
for f, e, z in ((C["scan_start"] - 1, 0, 0.199), (C["scan_start"] + 3, 90, 0.2), (C["scan_end"] - 3, 90, 0.222),
                (C["scan_end"], 0, 0.224)):
    ss.default_value = e
    ss.keyframe_insert("default_value", frame=f)
    scan_ring.location.z = z
    scan_ring.keyframe_insert("location", frame=f)

bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.045, radius2=0.004, depth=0.08, location=(0.1, -0.057, 0.115))
cone = bpy.context.active_object
cone.name = "ultrasonic_pulse"
visible_between(cone, C["shot_compact"], C["compact_start"] + 2)
cnm, cnt2, cb2, cout = new_mat("pulse")
for n in list(cnt2.nodes):
    if n.type == "BSDF_PRINCIPLED":
        cnt2.nodes.remove(n)
lw2 = node(cnt2, "ShaderNodeLayerWeight", Blend=0.6)
pe = node(cnt2, "ShaderNodeEmission")
pe.inputs["Color"].default_value = (0.2, 1.0, 0.55, 1)
pm = node(cnt2, "ShaderNodeMath", _operation="MULTIPLY")
link(cnt2, lw2.outputs["Facing"], pm.inputs[0])
pm.inputs[1].default_value = 0.0
pm.name = "PULSE"
link(cnt2, pm.outputs[0], pe.inputs["Strength"])
ptr = node(cnt2, "ShaderNodeBsdfTransparent")
pad = node(cnt2, "ShaderNodeAddShader")
link(cnt2, ptr.outputs[0], pad.inputs[0])
link(cnt2, pe.outputs[0], pad.inputs[1])
link(cnt2, pad.outputs[0], cout.inputs["Surface"])
cone.data.materials.append(cnm)
pin = pm.inputs[1]
for f, e in ((C["shot_compact"], 0), (C["shot_compact"] + 4, 6), (C["shot_compact"] + 10, 0.5), (C["shot_compact"] + 14, 6),
             (C["compact_start"], 0.5)):
    pin.default_value = e
    pin.keyframe_insert("default_value", frame=f)
cone.visible_shadow = False

# ------------------------------------------------------------------ dust motes (positions streamed per frame by render.py)
import struct
with open(os.path.join(SIM, "dust.bin"), "rb") as fh:
    n_dust, _ = struct.unpack("ii", fh.read(8))
dm = bpy.data.meshes.new("dust_pts")
dm.from_pydata([(0, 0, 0)] * n_dust, [], [])
dust = bpy.data.objects.new("dust", dm)
scene.collection.objects.link(dust)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.00035, location=(0, 0, -5))
mote = bpy.context.active_object
mote.name = "mote"
mm, mnt, mbsdf, _ = new_mat("mote")
mbsdf.inputs["Base Color"].default_value = (1, 0.97, 0.92, 1)
mbsdf.inputs["Roughness"].default_value = 0.9
mbsdf.inputs["Transmission Weight"].default_value = 0.5
mbsdf.inputs["Emission Color"].default_value = (1, 0.95, 0.85, 1)
mbsdf.inputs["Emission Strength"].default_value = 0.15
mote.data.materials.append(mm)
mote.parent = dust
dust.instance_type = "VERTS"
mote.visible_shadow = False

# ------------------------------------------------------------------ hero title
def title(text, size, loc, extrude, mat):
    cu = bpy.data.curves.new(text, "FONT")
    cu.body = text
    cu.font = bpy.data.fonts.load(SANS_BOLD, check_existing=True)
    cu.size, cu.extrude, cu.bevel_depth, cu.bevel_resolution = size, extrude, extrude * 0.25, 3
    cu.align_x = "CENTER"
    ob = bpy.data.objects.new(text, cu)
    ob.location, ob.rotation_euler = loc, (math.radians(90), 0, 0)
    ob.data.materials.append(mat)
    scene.collection.objects.link(ob)
    return ob


t1 = title("SMART ECO STATION", 0.085, (0.04, 0.62, 0.46), 0.008, mat_metal("title_brushed", "d0d4da", 0.22))
t2 = title("NYRC NATIONALS 2026-27", 0.032, (0.04, 0.62, 0.405), 0.003, mat_emit("title_glow", "6bf0a0", 8.0, glass=False))
for ob, dz in ((t1, 0.0), (t2, 0.0)):
    z_final = ob.location.z
    visible_between(ob, TL["title_rise"], F_END)
    for f, z in ((1, z_final - 0.5), (TL["title_rise"], z_final - 0.5), (TL["title_rise"] + 48, z_final)):
        ob.location.z = z
        ob.keyframe_insert("location", frame=f)

# ------------------------------------------------------------------ cameras (one per shot, switched by markers)
def make_cam(name, lens, fstop, keys, focus_keys, shot_start):
    cd = bpy.data.cameras.new(name)
    cd.lens, cd.sensor_width = lens, 36
    cd.dof.use_dof, cd.dof.aperture_fstop = True, fstop
    cd.dof.aperture_blades, cd.dof.aperture_ratio = 7, 1.0
    cam = bpy.data.objects.new(name, cd)
    scene.collection.objects.link(cam)
    tgt = bpy.data.objects.new(name + "_aim", None)
    scene.collection.objects.link(tgt)
    foc = bpy.data.objects.new(name + "_focus", None)
    scene.collection.objects.link(foc)
    cd.dof.focus_object = foc
    tr = cam.constraints.new("TRACK_TO")
    tr.target, tr.track_axis, tr.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    for f, loc, at in keys:
        cam.location, tgt.location = loc, at
        cam.keyframe_insert("location", frame=f)
        tgt.keyframe_insert("location", frame=f)
    for f, at in focus_keys:
        foc.location = at
        foc.keyframe_insert("location", frame=f)
    mk = scene.timeline_markers.new(name, frame=int(shot_start))
    mk.camera = cam
    return cam


T = TL
make_cam("cam_reveal", 50, 5.6,
         [(1, (0.15, -1.25, 0.12), (0.0, 0, 0.16)), (T["shot_card"] - 1, (0.5, -0.78, 0.36), (0.02, 0, 0.17))],
         [(1, (0, -0.075, 0.17)), (T["shot_card"] - 1, (0.05, -0.075, 0.2))], T["shot_reveal"])
make_cam("cam_card", 85, 8.0,
         [(T["shot_card"], (-0.3, -0.52, 0.33), (-0.04, -0.08, 0.228)), (T["shot_drop"] - 1, (-0.14, -0.55, 0.29), (0.0, -0.08, 0.23))],
         [(T["shot_card"], (-0.085, -0.08, 0.225)), (T["card_tap"] + 6, (-0.085, -0.08, 0.225)),
          (T["card_tap"] + 14, (0.07, -0.085, 0.23)), (T["shot_drop"] - 1, (0.07, -0.085, 0.23))], T["shot_card"])
make_cam("cam_drop", 36, 8.0,
         [(T["shot_drop"], (0.42, -0.62, 0.66), (0.02, -0.02, 0.2)), (T["drop_start"], (-0.1, -0.42, 0.58), (0.03, -0.03, 0.2)),
          (T["flap_tilt_start"], (-0.08, -0.38, 0.52), (0.04, -0.03, 0.18)),
          (T["shot_compact"] - 1, (-0.02, -0.36, 0.48), (0.07, -0.03, 0.13))],
         [(T["shot_drop"], (0.0, -0.06, 0.22)), (T["drop_start"], (0.026, -0.035, 0.22)),
          (T["flap_tilt_end"], (0.06, -0.035, 0.17)), (T["shot_compact"] - 1, (0.08, -0.035, 0.11))], T["shot_drop"])
make_cam("cam_compact", 35, 8.0,
         [(T["shot_compact"], (0.0, -0.36, 0.44), (0.08, 0.0, 0.09)), (T["shot_solar"] - 1, (0.16, -0.38, 0.4), (0.08, 0.01, 0.08))],
         [(T["shot_compact"], (0.08, 0.0, 0.12)), (T["shot_solar"] - 1, (0.08, 0.0, 0.12))], T["shot_compact"])
SOL = Vector((0.56, 0.06, 0))
make_cam("cam_solar", 65, 8.0,
         [(T["shot_solar"], tuple(SOL + Vector((-0.24, -0.3, 0.05))), tuple(SOL + Vector((0.0, 0.03, 0.035)))),
          (T["shot_weather"] - 1, tuple(SOL + Vector((0.12, -0.32, 0.1))), tuple(SOL + Vector((0.04, 0.0, 0.03))))],
         [(T["shot_solar"], tuple(SOL + Vector((0.0, 0.035, 0.03)))), (T["shot_solar"] + 80, tuple(SOL + Vector((0.0, 0.035, 0.03)))),
          (T["shot_weather"] - 10, tuple(SOL + Vector((0.09, -0.065, 0.03))))], T["shot_solar"])
WXP = Vector((-0.44, 0.02, 0))
make_cam("cam_weather", 70, 5.6,
         [(T["shot_weather"], tuple(WXP + Vector((0.3, -0.42, 0.22))), tuple(WXP + Vector((0.02, 0.0, 0.06)))),
          (T["shot_hero"] - 1, tuple(WXP + Vector((0.1, -0.5, 0.12))), tuple(WXP + Vector((-0.0, -0.02, 0.05))))],
         [(T["shot_weather"], tuple(WXP + Vector((0.05, 0.015, 0.085)))), (T["shot_weather"] + 40, tuple(WXP + Vector((0.05, 0.015, 0.085)))),
          (T["shot_weather"] + 60, tuple(WXP + Vector((0.0, -0.05, 0.05)))), (T["shot_hero"] - 1, tuple(WXP + Vector((0.0, -0.05, 0.05))))],
         T["shot_weather"])
make_cam("cam_hero", 32, 11.0,
         [(T["shot_hero"], (-0.75, -1.05, 0.42), (0.05, 0.2, 0.24)), (F_END, (0.7, -1.15, 0.5), (0.05, 0.22, 0.26))],
         [(T["shot_hero"], (0.0, -0.05, 0.15)), (F_END, (0.0, 0.0, 0.15))], T["shot_hero"])
scene.camera = bpy.data.objects["cam_reveal"]

# lens-flare anchors: the post pass reads where these land on screen
for nm, loc in (("flare_beam", beam.location), ("flare_rfid", rfid_c), ("flare_lcd", (0.07, -0.085, 0.23))):
    e = bpy.data.objects.new(nm, None)
    e.location = loc
    scene.collection.objects.link(e)

# every keyframe eases like a camera operator would
for act in bpy.data.actions:
    for fc in getattr(act, "fcurves", []):
        for kp in fc.keyframe_points:
            if fc.data_path == "hide_render":
                kp.interpolation = "CONSTANT"
for ob in (ball,):
    ad = ob.animation_data
    if ad and ad.action:
        for fc in getattr(ad.action, "fcurves", []):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR" if fc.data_path != "hide_render" else "CONSTANT"

# ------------------------------------------------------------------ render settings
r = scene.render
r.engine = "CYCLES"
cy = scene.cycles
cy.device = "CPU"
cy.samples = 24
cy.use_adaptive_sampling, cy.adaptive_threshold, cy.adaptive_min_samples = True, 0.025, 16
cy.use_denoising, cy.denoiser = True, "OPENIMAGEDENOISE"
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces, cy.transparent_max_bounces = 6, 2, 3, 4, 12
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 8.0
cy.blur_glossy = 1.0
r.use_motion_blur, r.motion_blur_shutter = True, 0.5
r.use_persistent_data = True
r.resolution_x, r.resolution_y, r.resolution_percentage = 1280, 536, 100   # 2.39:1 scope
r.image_settings.file_format = "HDR"
scene.view_settings.view_transform = "Standard"   # linear radiance out; tone mapping happens in C++
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT)
