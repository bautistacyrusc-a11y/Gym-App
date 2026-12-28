"""Build the muscle atlas from the Z-Anatomy FBX files.

Usage: python tools/atlas/build_atlas.py --source <dir with FBX> --out <work dir>

Runs inside the `bpy` module (or `blender -b -P`). For each detail level it writes an
uncompressed GLB, and it writes one validation report covering mapping, laterality and
geometric deviation from the source. Compression happens in optimize.mjs.

Only uniform transforms from the source are applied. Nothing is scaled, inflated or moved.
"""

import argparse
import collections
import csv
import json
import re
import sys
from pathlib import Path

import bpy  # isort: skip  (must load before bmesh)
import bmesh
import mathutils

ROOT = Path(__file__).resolve().parents[2]

# base + density * area(m^2) triangles, clamped to the source count
LEVELS = {
    "full": {"base": 170, "density": 42_000, "bone": 60_000},
    "lite": {"base": 70, "density": 13_000, "bone": 20_000},
}

# Meshes in the muscular-system file that are deliberately not muscles.
EXCLUDED_MATERIALS = {"Bursa", "Fascia", "Articular capsule.001", "Ligament.001", "Cartilage.001"}
EXCLUDED_NAMES = {
    "Common tendinous ring": "orbital tendon ring, not a muscle",
    "Inferior tarsus": "eyelid plate, not a muscle",
    "Superior tarsus": "eyelid plate, not a muscle",
    "Trochlea of superior oblique muscle": "cartilage pulley, not a muscle",
    "Tendinous arch of levator ani": "fascial thickening, not a muscle",
}
# Ear ossicles are left out: upstream credits an inner-ear model under CC BY-NC-SA 4.0.
SKELETON_EXCLUDED = {"Take a picture", "Sinus of frontal bone", "Sinus of sphenoid bone", "Incus", "Malleus", "Stapes"}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True)
    p.add_argument("--out", required=True)
    return p.parse_args(argv)


def read_tsv(name):
    with open(ROOT / "data" / name, encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def split_side(name):
    m = re.match(r"^(.*)\.([lr])$", name)
    return (m.group(1), m.group(2)) if m else (name, "")


def world_mesh(objects, name):
    """Join source objects into one new mesh in world space, tagging tendon faces."""
    bm = bmesh.new()
    tendon = bm.faces.layers.int.new("tendon")
    for obj in objects:
        part = bmesh.new()
        part.from_mesh(obj.data)
        layer = part.faces.layers.int.new("tendon")
        for face in part.faces:
            mats = obj.data.materials
            mat = mats[face.material_index] if face.material_index < len(mats) else None
            face[layer] = 1 if mat and mat.name.startswith("Tendon") else 0
        part.transform(obj.matrix_world)
        if obj.matrix_world.determinant() < 0:
            bmesh.ops.reverse_faces(part, faces=part.faces[:])
        tmp = bpy.data.meshes.new("tmp")
        part.to_mesh(tmp)
        part.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.faces.layers.int.verify()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    del tendon
    return mesh


def decimate(mesh, target):
    """Collapse-decimate one structure on its own, so its boundary is never merged away."""
    count = len(mesh.polygons)
    if count <= target:
        return mesh.copy()
    obj = bpy.data.objects.new("dec", mesh.copy())
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new("d", "DECIMATE")
    mod.ratio = target / count
    mod.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    bpy.data.objects.remove(obj)
    return out


def paint(mesh, muscle, tendon):
    attr = mesh.attributes.get("tendon")
    flags = [d.value for d in attr.data] if attr else [0] * len(mesh.polygons)
    col = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    for poly in mesh.polygons:
        v = tendon if flags[poly.index] else muscle
        for li in poly.loop_indices:
            col.data[li].color = (v, v, v, 1.0)
    mesh.color_attributes.active_color = col
    if attr:
        mesh.attributes.remove(mesh.attributes["tendon"])
    for poly in mesh.polygons:
        poly.use_smooth = True


def stats(mesh):
    vs = [v.co for v in mesh.vertices]
    lo = mathutils.Vector([min(v[i] for v in vs) for i in range(3)])
    hi = mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
    area = sum(p.area for p in mesh.polygons)
    return lo, hi, area


def deviation(source, optimized):
    """Distance in mm from sampled source vertices to the optimized surface."""
    from mathutils.bvhtree import BVHTree

    tree = BVHTree.FromPolygons([v.co for v in optimized.vertices], [tuple(p.vertices) for p in optimized.polygons])
    verts = source.vertices
    step = max(1, len(verts) // 400)
    d = sorted(tree.find_nearest(verts[i].co)[3] * 1000 for i in range(0, len(verts), step))
    return d[int(len(d) * 0.95)], d[-1]


def main():
    args = parse_args()
    source = Path(args.source)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    rows = read_tsv("muscles.tsv")
    groups = {g["id"] for g in read_tsv("muscle-groups.tsv")}
    problems = []

    ids = collections.Counter(r["id"] for r in rows)
    problems += [f"duplicate id: {i}" for i, n in ids.items() if n > 1]
    problems += [f"unknown group {r['group']} on {r['id']}" for r in rows if r["group"] and r["group"] not in groups]

    bpy.ops.import_scene.fbx(filepath=str(source / "MuscularSystem100.fbx"))
    found = collections.defaultdict(dict)
    excluded = {}
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or not obj.data.polygons:
            continue
        base, side = split_side(obj.name)
        mats = {m.name for m in obj.data.materials if m}
        if base in EXCLUDED_NAMES:
            excluded[base] = EXCLUDED_NAMES[base]
        elif base != "Linea alba" and mats and mats <= EXCLUDED_MATERIALS:
            excluded[base] = "fascia, bursa, sheath or ligament"
        else:
            found[base][side] = obj

    # The source names the left iliocostalis cervicis without its ".l" suffix.
    fixes = []
    for base, sides in found.items():
        if "" in sides and "r" in sides and "l" not in sides:
            sides["l"] = sides.pop("")
            fixes.append(f"{base}: unsuffixed mesh treated as left (centroid on the left)")

    claimed = set()
    structures = []
    for row in rows:
        names = row["source"].split("+")
        claimed.update(names)
        missing = [n for n in names if n not in found]
        if missing:
            problems.append(f"{row['id']}: source mesh not found: {', '.join(missing)}")
            continue
        for side in sorted({s for n in names for s in found[n]}):
            objs = [found[n][side] for n in names if side in found[n]]
            structures.append((row, side, objs))
        if {s for n in names for s in found[n]} not in ({"l", "r"}, {""}):
            problems.append(f"{row['id']}: incomplete laterality")
    problems += [f"unmapped source mesh: {n}" for n in found if n not in claimed]

    bpy.ops.import_scene.fbx(filepath=str(source / "SkeletalSystem100.fbx"))
    muscular = {o.name for s in structures for o in s[2]}
    bones = []
    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.data.polygons or obj.name in muscular:
            continue
        base, side = split_side(re.sub(r"\.\d{3}$", "", obj.name))
        mats = [m.name for m in obj.data.materials if m]
        if "." in base or base in SKELETON_EXCLUDED or not mats:
            continue
        if any(m.startswith(("Bone", "Teeth", "Suture")) or m == "Cartilage.001" for m in mats):
            if any(p in obj.name for p in ("Bursa", "fascia", "sheath")) or base in excluded or base in found:
                continue
            bones.append(obj)

    print(f"structures {len(structures)}, bones {len(bones)}")
    src = [(row, side, objs, world_mesh(objs, row["id"])) for row, side, objs in structures]
    bone_src = world_mesh(bones, "skeleton")
    # Keep the untouched source geometry in its own scene for the comparison renders.
    source_scene = bpy.data.scenes.new("source")
    for i, (row, side, _, mesh) in enumerate(src):
        source_scene.collection.objects.link(bpy.data.objects.new(f"src{i}", mesh))
    source_scene.collection.objects.link(bpy.data.objects.new("src-skeleton", bone_src))
    report = {"levels": {}, "structures": []}
    per = {}

    for level, cfg in LEVELS.items():
        scene = bpy.data.scenes.new(level)
        mat = bpy.data.materials.new("tissue")
        mat.use_backface_culling = False
        total = 0
        for row, side, objs, mesh in src:
            lo, hi, area = stats(mesh)
            target = int(cfg["base"] + cfg["density"] * area)
            opt = decimate(mesh, target)
            key = f"{row['id']}__{side or 'm'}"
            dev95, devmax = deviation(mesh, opt)
            lo2, hi2, _ = stats(opt)
            entry = per.setdefault(
                key,
                {
                    "id": row["id"],
                    "side": {"l": "left", "r": "right", "": "midline"}[side],
                    "source": [o.name for o in objs],
                    "source_triangles": len(mesh.polygons),
                    "centroid": [round(x, 4) for x in (lo + hi) / 2],
                    "size": [round(x, 4) for x in hi - lo],
                },
            )
            entry[level] = {"triangles": len(opt.polygons), "p95_mm": round(dev95, 2), "max_mm": round(devmax, 2)}
            cx = entry["centroid"][0]
            if (side == "l" and cx <= 0) or (side == "r" and cx >= 0):
                problems.append(f"{key}: centroid is on the wrong side")
            if len(opt.polygons) < 8:
                problems.append(f"{key}: collapsed at {level}")
            paint(opt, 0.62, 1.0)
            if row["function"].startswith("Connective"):
                for d in opt.color_attributes["Color"].data:
                    d.color = (1, 1, 1, 1)
            opt.materials.clear()
            opt.materials.append(mat)
            obj = bpy.data.objects.new(key, opt)
            obj["muscle"] = row["id"]
            obj["side"] = entry["side"]
            scene.collection.objects.link(obj)
            total += len(opt.polygons)
        bone = decimate(bone_src, cfg["bone"])
        paint(bone, 1.0, 1.0)
        bone.materials.clear()
        bone.materials.append(mat)
        obj = bpy.data.objects.new("skeleton", bone)
        obj["kind"] = "skeleton"
        scene.collection.objects.link(obj)
        report["levels"][level] = {"muscle_triangles": total, "skeleton_triangles": len(bone.polygons)}
        bpy.context.window_manager  # noqa: B018 - touch context before switching
        with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
            bpy.ops.export_scene.gltf(
                filepath=str(out / f"atlas-{level}.raw.glb"),
                use_active_scene=True,
                export_extras=True,
                export_vertex_color="ACTIVE",
                export_materials="EXPORT",
                export_texcoords=False,
                export_yup=True,
                export_animations=False,
            )

    report["structures"] = sorted(per.values(), key=lambda e: (e["id"], e["side"]))
    report["excluded_source_meshes"] = excluded
    report["source_name_fixes"] = fixes
    report["problems"] = problems
    report["counts"] = {
        "muscle_ids": len({e["id"] for e in per.values()}),
        "selectable_meshes": len(per),
        "bones": len(bones),
    }
    (out / "report.json").write_text(json.dumps(report, indent=1))
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "atlas.blend"), compress=True)
    print(json.dumps({"levels": report["levels"], "counts": report["counts"], "problems": problems}, indent=1))
    if problems:
        sys.exit("Mapping validation failed")


if __name__ == "__main__":
    main()
