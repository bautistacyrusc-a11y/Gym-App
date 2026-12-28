"""Render source and optimized geometry from identical cameras, compare silhouettes, and
write the front/back fallback images.

Usage: python tools/atlas/render_compare.py --work .atlas-work
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import mathutils

ROOT = Path(__file__).resolve().parents[2]
VIEWS = {"front": 0, "left": 90, "back": 180}


def setup(scene, muscle, tendon):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.world = world
    for i, (rot, energy) in enumerate(((50, 2.2), (-60, 0.9))):
        sun = bpy.data.objects.new(f"sun{i}", bpy.data.lights.new(f"sun{i}", "SUN"))
        sun.data.energy = energy
        sun.data.angle = 0.3
        scene.collection.objects.link(sun)
        sun["rot"] = rot
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.8
    scene.collection.objects.link(cam)
    scene.camera = cam

    mat = bpy.data.materials.new("render")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "tendon" if muscle is None else "Color"
    ramp = nodes.new("ShaderNodeMix")
    ramp.data_type = "RGBA"
    ramp.inputs[6].default_value = (0.36, 0.2, 0.16, 1)
    ramp.inputs[7].default_value = (0.72, 0.68, 0.6, 1)
    if muscle is not None:
        rng = nodes.new("ShaderNodeMapRange")
        rng.inputs[1].default_value = muscle
        rng.inputs[2].default_value = tendon
        links.new(attr.outputs["Fac"], rng.inputs[0])
        links.new(rng.outputs[0], ramp.inputs[0])
    else:
        links.new(attr.outputs["Fac"], ramp.inputs[0])
    links.new(ramp.outputs[2], bsdf.inputs["Base Color"])
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.data.materials.clear()
            obj.data.materials.append(mat)
            obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    return cam


def aim(scene, cam, degrees):
    a = math.radians(degrees)
    direction = mathutils.Vector((math.sin(a), -math.cos(a), 0))
    cam.location = mathutils.Vector((0, 0, 0.86)) + direction * 4
    cam.rotation_euler = (math.pi / 2, 0, a)
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.rotation_euler = (math.radians(50), 0, a + math.radians(obj["rot"]))


def render(scene, cam, view, path, height):
    aim(scene, cam, VIEWS[view])
    scene.render.resolution_y = height
    scene.render.resolution_x = int(height * 0.46)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True, scene=scene.name)


def alpha(path):
    img = bpy.data.images.load(str(path))
    px = list(img.pixels)[3::4]
    w = img.size[0]
    bpy.data.images.remove(img)
    return px, w


def compare(a, b):
    pa, w = alpha(a)
    pb, _ = alpha(b)
    both = sum(1 for x, y in zip(pa, pb) if x > 0.5 and y > 0.5)
    either = sum(1 for x, y in zip(pa, pb) if x > 0.5 or y > 0.5)

    def bounds(p):
        idx = [i for i, x in enumerate(p) if x > 0.5]
        return [min(i % w for i in idx), max(i % w for i in idx), min(idx) // w, max(idx) // w]

    return {"silhouette_iou": round(both / either, 4), "source_bounds_px": bounds(pa), "optimized_bounds_px": bounds(pb)}


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--work", required=True)
    work = Path(p.parse_args(argv).work)
    bpy.ops.wm.open_mainfile(filepath=str(work / "atlas.blend"))
    result = {}
    cams = {}
    for name in ("source", "full", "lite"):
        scene = bpy.data.scenes[name]
        cams[name] = setup(scene, None if name == "source" else 0.62, 1.0)
        for view in VIEWS:
            render(scene, cams[name], view, work / f"cmp-{name}-{view}.png", 900)
    for level in ("full", "lite"):
        result[level] = {
            v: compare(work / f"cmp-source-{v}.png", work / f"cmp-{level}-{v}.png") for v in VIEWS
        }
    (work / "compare.json").write_text(json.dumps(result, indent=1))
    print(json.dumps(result))
    scene = bpy.data.scenes["full"]
    scene.cycles.samples = 64
    for view in ("front", "back"):
        render(scene, cams["full"], view, work / f"{view}.png", 1400)


if __name__ == "__main__":
    main()
