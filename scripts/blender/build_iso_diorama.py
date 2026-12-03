#!/usr/bin/env python3
"""Build and Cycles-render X5 Isometric Diorama WebP sprites and stages.

Outputs (all original procedural Blender meshes + shaders):
  - public/assets/iso/x5-iso-items.webp      (1024x768 RGBA, 4x3 grid of 256x256 items)
  - public/assets/iso/x5-iso-basket.webp     (512x512 RGBA, 2x2 grid: green/magnet back+front)
  - public/assets/iso/diorama-shop.webp      (760x960 RGB, Basket full-game isometric stage)
  - public/assets/iso/diorama-shop-card.webp (640x360 RGB, Basket floating card diorama)
  - public/assets/iso/diorama-kitchen.webp   (640x360 RGB, Kitchen festive table diorama)
  - public/assets/iso/diorama-aisle.webp     (640x360 RGB, Bright X5 market aisle diorama)
"""

import math
import os
import subprocess
import sys
import tempfile
import bpy
import bmesh
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "assets", "iso")
TMP_DIR = tempfile.mkdtemp(prefix="x5_iso_render_")
os.makedirs(OUT_DIR, exist_ok=True)

# True isometric camera orientation (54.736 deg pitch, 45 deg yaw)
ISO_PITCH = math.radians(54.736)
ISO_YAW = math.radians(45.0)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf(bsdf, name, val):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = val


def make_mat(
    name,
    color,
    roughness=0.32,
    metallic=0.0,
    coat=0.18,
    coat_rough=0.14,
    sss=0.0,
    emission=None,
    emission_strength=0.0,
    bump_scale=0.0,
    bump_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    set_bsdf(bsdf, "Base Color", (*color, 1.0))
    set_bsdf(bsdf, "Roughness", roughness)
    set_bsdf(bsdf, "Metallic", metallic)
    set_bsdf(bsdf, "Coat Weight", coat)
    set_bsdf(bsdf, "Coat Roughness", coat_rough)
    set_bsdf(bsdf, "Specular IOR Level", 0.55)
    if sss > 0:
        set_bsdf(bsdf, "Subsurface Weight", sss)
        set_bsdf(bsdf, "Subsurface Scale", 0.08)
    if emission and emission_strength > 0:
        set_bsdf(bsdf, "Emission Color", (*emission, 1.0))
        set_bsdf(bsdf, "Emission Strength", emission_strength)
    if bump_scale > 0 and bump_strength > 0:
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 5.0
        noise.inputs["Roughness"].default_value = 0.55
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.02
        nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_wood_mat(name, c1=(0.76, 0.56, 0.35), c2=(0.64, 0.44, 0.25), scale=8.0, rough=0.42):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale * 0.18, scale)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4.5
    noise.inputs["Detail"].default_value = 4.0
    noise.inputs["Distortion"].default_value = 0.9
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (*c2, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (*c1, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    set_bsdf(bsdf, "Roughness", rough)
    set_bsdf(bsdf, "Coat Weight", 0.14)
    set_bsdf(bsdf, "Coat Roughness", 0.22)
    return mat


def configure_render(res_x, res_y, samples=24, transparent=True, exposure=0.05):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.032
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 2
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 256
    scene.render.use_persistent_data = False

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.compression = 15

    # Vivid, sunlit, Drinkit-quality Filmic color transform (matches our plush 3D mascots!)
    for vt in ("Filmic", "AgX", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            continue
    for lk in ("Filmic - Medium High Contrast", "Medium High Contrast", "Filmic - Medium Contrast", "None"):
        try:
            scene.view_settings.look = lk
            break
        except Exception:
            continue
    scene.view_settings.exposure = exposure
    scene.view_settings.gamma = 1.0


def setup_studio_world(bg_color=(0.94, 0.97, 0.92), strength=0.65):
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (*bg_color, 1.0)
        bg.inputs["Strength"].default_value = strength


def add_area_light(name, loc, target, energy, size, color=(1.0, 0.98, 0.94), size_y=None):
    ld = bpy.data.lights.new(name=name, type="AREA")
    ld.energy = energy
    ld.color = color
    ld.shape = "RECTANGLE" if size_y else "DISK"
    ld.size = size
    if size_y:
        ld.size_y = size_y
    lo = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(lo)
    lo.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lo


def setup_sprite_lighting():
    setup_studio_world((0.95, 0.97, 0.95), strength=0.52)
    # Warm sunlit Drinkit key light from top-left-front
    add_area_light("Key", (-2.6, -4.4, 5.2), (0, 0, 0.35), 260, 3.6, (1.0, 0.95, 0.87))
    # Cool mint-sky fill from right
    add_area_light("Fill", (4.8, -1.6, 2.8), (0, 0, 0.3), 105, 4.4, (0.86, 0.95, 1.0))
    # Crisp studio rim from back-top
    add_area_light("Rim", (-1.8, 4.6, 4.4), (0, 0, 0.4), 160, 2.8, (1.0, 0.99, 0.95))
    # Soft floor bounce
    add_area_light("Bounce", (0.5, -2.5, -2.8), (0, 0, 0.2), 45, 5.0, (0.95, 0.98, 0.90))


def setup_iso_camera(target=(0, 0, 0.35), ortho_scale=2.25, pitch=ISO_PITCH, yaw=ISO_YAW, dist=14.0):
    cd = bpy.data.cameras.new("IsoCam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    cd.clip_start = 0.1
    cd.clip_end = 100.0
    co = bpy.data.objects.new("IsoCam", cd)
    bpy.context.collection.objects.link(co)
    # Place camera along isometric vector looking at target
    rot = Euler((pitch, 0.0, yaw), "XYZ")
    forward = rot.to_matrix() @ Vector((0, 0, 1))
    co.location = Vector(target) + forward * dist
    co.rotation_euler = rot
    bpy.context.scene.camera = co
    return co


def smooth(obj, bevel_w=0.0, bevel_seg=3, subsurf=0):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True
    if bevel_w > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = bevel_seg
        mod.limit_method = "ANGLE"
    if subsurf > 0:
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
    return obj


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.04, seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        obj.data.materials.append(mat)
    smooth(obj, bevel_w=bevel, bevel_seg=seg)
    return obj


def add_cyl(name, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, verts=36, bevel=0.025):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    smooth(obj, bevel_w=bevel, bevel_seg=3)
    return obj


def add_sphere(name, radius, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat=None, seg=36, ring=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=ring, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        obj.data.materials.append(mat)
    smooth(obj)
    return obj


def add_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=40, minor_segments=18,
        major_radius=major_r, minor_radius=minor_r,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        obj.data.materials.append(mat)
    smooth(obj)
    return obj


def add_leaf(name, loc, rot, scale=(0.32, 0.16, 0.04), mat=None):
    obj = add_sphere(name, 1.0, loc=loc, scale=scale, rot=rot, mat=mat, seg=24, ring=12)
    return obj


# ==================== 12 ISOMETRIC 3D ITEM MODELS ====================

def build_item_mandarin():
    m_orange = make_mat("OrangePeel", (0.98, 0.36, 0.02), roughness=0.28, coat=0.45, sss=0.28, bump_scale=28.0, bump_strength=0.14)
    m_leaf = make_mat("Leaf", (0.14, 0.56, 0.09), roughness=0.28, coat=0.35, sss=0.18)
    m_stem = make_mat("Stem", (0.28, 0.16, 0.07), roughness=0.65, coat=0.05)

    # Plump oblate mandarin with gentle top dimple
    body = add_sphere("Mandarin", 0.58, loc=(0, 0, 0.48), scale=(1.04, 1.04, 0.86), mat=m_orange, seg=44, ring=24)
    for v in body.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if v.co.z > 0.32 and r < 0.24:
            v.co.z -= 0.07 * (1.0 - r / 0.24)
        # subtle citrus lobes
        ang = math.atan2(v.co.y, v.co.x)
        v.co.x *= 1.0 + 0.014 * math.cos(10 * ang)
        v.co.y *= 1.0 + 0.014 * math.cos(10 * ang)
    body.data.update()

    # Calyx star
    add_cyl("Calyx", 0.11, 0.04, loc=(0, 0, 0.92), mat=m_leaf, verts=12, bevel=0.01)
    # Stem
    add_cyl("Stem", 0.038, 0.22, loc=(0.03, 0.02, 1.03), rot=(0.15, 0.22, 0.3), mat=m_stem, verts=16, bevel=0.012)
    # Glossy curved leaf
    add_leaf("Leaf1", (0.28, -0.08, 1.03), (0.32, -0.28, -0.35), (0.30, 0.14, 0.035), mat=m_leaf)
    add_leaf("Leaf2", (-0.18, 0.14, 1.00), (-0.25, 0.32, 0.6), (0.20, 0.10, 0.03), mat=m_leaf)


def build_item_milk():
    m_white = make_mat("MilkWhite", (0.96, 0.98, 1.0), roughness=0.22, coat=0.45)
    m_blue = make_mat("MilkBlue", (0.04, 0.44, 0.88), roughness=0.22, coat=0.42)
    m_sky = make_mat("MilkSky", (0.28, 0.72, 0.98), roughness=0.25, coat=0.35)
    m_cap = make_mat("MilkCap", (0.05, 0.38, 0.82), roughness=0.2, coat=0.55)

    # Lower carton
    add_box("CartonBody", (0.66, 0.66, 0.82), loc=(0, 0, 0.42), mat=m_white, bevel=0.055)
    # Blue band wrap
    add_box("BlueBand", (0.685, 0.685, 0.36), loc=(0, 0, 0.46), mat=m_blue, bevel=0.03)
    # Sky accent stripe
    add_box("SkyStripe", (0.695, 0.695, 0.085), loc=(0, 0, 0.66), mat=m_sky, bevel=0.015)
    # Crisp white droplet medallion on two visible faces
    add_sphere("DropF", 0.11, loc=(0, -0.35, 0.46), scale=(0.95, 0.3, 1.25), mat=m_white)
    add_sphere("DropR", 0.11, loc=(0.35, 0, 0.46), scale=(0.3, 0.95, 1.25), mat=m_white)
    # Gable roof prism
    bm = bmesh.new()
    v1 = bm.verts.new((-0.33, -0.33, 0.82))
    v2 = bm.verts.new((0.33, -0.33, 0.82))
    v3 = bm.verts.new((0.33, 0.33, 0.82))
    v4 = bm.verts.new((-0.33, 0.33, 0.82))
    v5 = bm.verts.new((-0.31, 0.0, 1.12))
    v6 = bm.verts.new((0.31, 0.0, 1.12))
    bm.faces.new((v1, v2, v6, v5))
    bm.faces.new((v3, v4, v5, v6))
    bm.faces.new((v2, v3, v6))
    bm.faces.new((v4, v1, v5))
    bm.faces.new((v4, v3, v2, v1))
    mesh = bpy.data.meshes.new("Gable")
    bm.to_mesh(mesh)
    bm.free()
    gable = bpy.data.objects.new("Gable", mesh)
    bpy.context.collection.objects.link(gable)
    gable.data.materials.append(m_sky)
    smooth(gable, bevel_w=0.03, bevel_seg=3)
    # Top sealed fin
    add_box("TopFin", (0.62, 0.055, 0.14), loc=(0, 0, 1.16), mat=m_white, bevel=0.015)
    # Screw cap on front slope
    add_cyl("Cap", 0.11, 0.10, loc=(0.08, -0.17, 1.00), rot=(0.72, 0, 0), mat=m_cap, verts=28, bevel=0.02)


def build_item_chicken():
    m_glaze = make_mat("RoastGlaze", (0.72, 0.28, 0.04), roughness=0.22, coat=0.65, sss=0.14, bump_scale=22.0, bump_strength=0.10)
    m_bone = make_mat("BoneCream", (0.98, 0.94, 0.86), roughness=0.38, coat=0.15)
    m_herb = make_mat("HerbGreen", (0.16, 0.54, 0.10), roughness=0.35, coat=0.2)
    m_plate = make_mat("PlateWhite", (0.97, 0.97, 0.95), roughness=0.18, coat=0.55)

    # Cozy ceramic oval platter underneath
    add_cyl("Platter", 0.64, 0.08, loc=(0, 0, 0.10), mat=m_plate, verts=44, bevel=0.035)
    add_torus("PlatterRim", 0.62, 0.045, loc=(0, 0, 0.14), mat=m_plate)
    # Plump roasted drumstick
    drum = add_sphere("Meat", 0.42, loc=(0.12, 0.06, 0.42), scale=(1.28, 0.88, 0.84), rot=(0.1, -0.18, 0.55), mat=m_glaze, seg=40, ring=24)
    # Tapered leg part
    add_cyl("LegTaper", 0.16, 0.42, loc=(-0.22, -0.16, 0.34), rot=(0.2, 1.32, 0.55), mat=m_glaze, verts=28, bevel=0.04)
    # Clean bone end
    add_cyl("BoneShaft", 0.075, 0.34, loc=(-0.44, -0.32, 0.28), rot=(0.15, 1.38, 0.55), mat=m_bone, verts=24, bevel=0.02)
    add_sphere("Knuckle1", 0.095, loc=(-0.58, -0.38, 0.31), mat=m_bone)
    add_sphere("Knuckle2", 0.095, loc=(-0.54, -0.45, 0.24), mat=m_bone)
    # Fresh herb sprigs
    add_leaf("Herb1", (0.34, -0.24, 0.22), (0.2, 0.1, 0.5), (0.16, 0.09, 0.03), mat=m_herb)
    add_leaf("Herb2", (0.18, -0.34, 0.21), (0.1, -0.2, -0.4), (0.14, 0.08, 0.03), mat=m_herb)
    add_sphere("TomatoGarnish", 0.11, loc=(-0.06, 0.36, 0.24), mat=make_mat("CherryTom", (0.86, 0.08, 0.06), roughness=0.16, coat=0.7))


def build_item_cheese():
    m_cheese = make_mat("Cheese", (0.99, 0.66, 0.02), roughness=0.30, coat=0.28, sss=0.28)
    m_hole = make_mat("CheeseHole", (0.76, 0.36, 0.01), roughness=0.45, coat=0.10)

    # Chunky triangular wedge prism
    bm = bmesh.new()
    h = 0.56
    pts = [(-0.56, -0.44), (0.60, -0.30), (0.10, 0.58)]
    bot = [bm.verts.new((x, y, 0.12)) for x, y in pts]
    top = [bm.verts.new((x, y, 0.12 + h)) for x, y in pts]
    bm.faces.new(bot[::-1])
    bm.faces.new(top)
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    mesh = bpy.data.meshes.new("CheeseWedge")
    bm.to_mesh(mesh)
    bm.free()
    wedge = bpy.data.objects.new("CheeseWedge", mesh)
    bpy.context.collection.objects.link(wedge)
    wedge.data.materials.append(m_cheese)

    # Apply boolean Swiss holes first, then clean flat-edged shading for crisp cheese facets
    holes_spec = [
        ((0.02, -0.37, 0.36), 0.13),
        ((0.30, -0.33, 0.48), 0.095),
        ((-0.24, -0.39, 0.46), 0.085),
        ((0.12, -0.04, 0.68), 0.125),
        ((-0.14, -0.18, 0.68), 0.09),
        ((0.28, -0.14, 0.67), 0.08),
    ]
    for idx, (hloc, hrad) in enumerate(holes_spec):
        hs = add_sphere(f"HoleCut{idx}", hrad, loc=hloc, mat=m_hole, seg=24, ring=16)
        mod = wedge.modifiers.new(f"Bool{idx}", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = hs
        bpy.context.view_layer.objects.active = wedge
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(hs, do_unlink=True)
    # Clean bevel on outer edges only
    bev = wedge.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.022
    bev.segments = 2
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(40)


def build_item_tea():
    m_mug = make_mat("X5MugGreen", (0.10, 0.56, 0.10), roughness=0.18, coat=0.72)
    m_inner = make_mat("MugCream", (0.98, 0.97, 0.92), roughness=0.18, coat=0.58)
    m_tea = make_mat("AmberTea", (0.64, 0.18, 0.01), roughness=0.06, coat=0.95)
    m_mint = make_mat("Mint", (0.16, 0.72, 0.12), roughness=0.25, coat=0.35, sss=0.2)
    m_saucer = make_mat("Saucer", (0.96, 0.98, 0.94), roughness=0.18, coat=0.58)

    add_cyl("Saucer", 0.58, 0.07, loc=(0, 0, 0.07), mat=m_saucer, verts=44, bevel=0.03)
    add_cyl("MugBody", 0.42, 0.68, loc=(0, 0, 0.44), mat=m_mug, verts=44, bevel=0.05)
    add_torus("MugRim", 0.395, 0.048, loc=(0, 0, 0.80), mat=m_inner)
    # Visible rich amber tea disk seated right inside the raised cream rim!
    add_cyl("TeaSurface", 0.365, 0.04, loc=(0, 0, 0.805), mat=m_tea, verts=40, bevel=0.01)
    # Handle
    add_torus("MugHandle", 0.21, 0.062, loc=(0.40, -0.05, 0.46), rot=(math.radians(90), 0, -0.15), mat=m_mug, scale=(0.95, 1.0, 1.15))
    # Floating mint leaf + lemon accent
    add_leaf("Mint1", (0.10, -0.06, 0.845), (0.12, -0.15, 0.5), (0.15, 0.085, 0.025), mat=m_mint)
    add_leaf("Mint2", (-0.08, 0.06, 0.845), (-0.1, 0.14, -0.7), (0.13, 0.075, 0.025), mat=m_mint)
    add_cyl("Badge", 0.15, 0.04, loc=(0, -0.41, 0.44), rot=(math.radians(90), 0, 0), mat=m_inner, verts=28, bevel=0.015)


def build_item_cake():
    m_sponge = make_mat("Sponge", (0.96, 0.76, 0.40), roughness=0.55, coat=0.05, sss=0.18)
    m_cream = make_mat("Cream", (0.99, 0.97, 0.93), roughness=0.26, coat=0.35, sss=0.22)
    m_jam = make_mat("BerryJam", (0.82, 0.06, 0.18), roughness=0.16, coat=0.7)
    m_berry = make_mat("Strawberry", (0.86, 0.04, 0.08), roughness=0.18, coat=0.75, sss=0.2, bump_scale=40.0, bump_strength=0.08)
    m_leaf = make_mat("BerryLeaf", (0.16, 0.58, 0.10), roughness=0.28, coat=0.3)

    # Cozy round layered pastry cake
    add_cyl("BasePlate", 0.58, 0.06, loc=(0, 0, 0.06), mat=m_cream, verts=44, bevel=0.025)
    add_cyl("Layer1", 0.48, 0.24, loc=(0, 0, 0.22), mat=m_sponge, verts=40, bevel=0.03)
    add_cyl("JamBand", 0.49, 0.09, loc=(0, 0, 0.37), mat=m_jam, verts=40, bevel=0.025)
    add_cyl("Layer2", 0.48, 0.24, loc=(0, 0, 0.52), mat=m_sponge, verts=40, bevel=0.03)
    add_cyl("FrostTop", 0.50, 0.14, loc=(0, 0, 0.67), mat=m_cream, verts=44, bevel=0.06)
    # Piped cream dollops around rim
    for k in range(8):
        a = k * math.pi * 2 / 8
        add_sphere(f"Dollop{k}", 0.11, loc=(math.cos(a) * 0.37, math.sin(a) * 0.37, 0.77), scale=(1.0, 1.0, 0.85), mat=m_cream)
    # Hero glossy strawberry on top
    add_sphere("Berry", 0.19, loc=(0, 0, 0.90), scale=(0.95, 0.95, 1.18), mat=m_berry, seg=32, ring=20)
    add_leaf("BLeaf1", (0.14, -0.04, 1.06), (0.3, -0.35, -0.2), (0.14, 0.07, 0.025), mat=m_leaf)
    add_leaf("BLeaf2", (-0.12, 0.08, 1.05), (-0.25, 0.3, 0.6), (0.13, 0.065, 0.025), mat=m_leaf)


def build_item_gift():
    m_box = make_mat("GiftRed", (0.88, 0.06, 0.16), roughness=0.25, coat=0.45)
    m_lid = make_mat("GiftLid", (0.94, 0.11, 0.21), roughness=0.22, coat=0.5)
    m_gold = make_mat("GoldRibbon", (0.98, 0.72, 0.08), roughness=0.20, metallic=0.35, coat=0.6)

    add_box("BoxBase", (0.76, 0.76, 0.64), loc=(0, 0, 0.36), mat=m_box, bevel=0.055)
    add_box("BoxLid", (0.84, 0.84, 0.20), loc=(0, 0, 0.72), mat=m_lid, bevel=0.045)
    # Crossed satin ribbons
    add_box("RibX", (0.87, 0.16, 0.84), loc=(0, 0, 0.44), mat=m_gold, bevel=0.02)
    add_box("RibY", (0.16, 0.87, 0.84), loc=(0, 0, 0.44), mat=m_gold, bevel=0.02)
    # Sculpted 3D ribbon bow loops
    add_torus("Bow1", 0.16, 0.058, loc=(-0.18, 0, 0.93), rot=(0.2, 0.55, 0), mat=m_gold, scale=(1.2, 0.85, 0.85))
    add_torus("Bow2", 0.16, 0.058, loc=(0.18, 0, 0.93), rot=(0.2, -0.55, 0), mat=m_gold, scale=(1.2, 0.85, 0.85))
    add_torus("Bow3", 0.14, 0.052, loc=(0, 0.16, 0.92), rot=(-0.5, 0.1, math.radians(90)), mat=m_gold, scale=(1.1, 0.8, 0.8))
    add_torus("Bow4", 0.14, 0.052, loc=(0, -0.16, 0.92), rot=(0.5, 0.1, math.radians(90)), mat=m_gold, scale=(1.1, 0.8, 0.8))
    add_sphere("BowKnot", 0.11, loc=(0, 0, 0.88), mat=m_gold)


def build_item_apple():
    m_apple = make_mat("AppleGreen", (0.28, 0.72, 0.06), roughness=0.16, coat=0.75, sss=0.22)
    m_leaf = make_mat("AppLeaf", (0.12, 0.50, 0.07), roughness=0.26, coat=0.35)
    m_stem = make_mat("AppStem", (0.30, 0.17, 0.07), roughness=0.65)

    body = add_sphere("Apple", 0.56, loc=(0, 0, 0.52), scale=(1.02, 1.02, 0.96), mat=m_apple, seg=44, ring=26)
    for v in body.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        # Classic crisp apple top indentation + slight bottom taper
        if v.co.z > 0.30 and r < 0.32:
            v.co.z -= 0.15 * ((1.0 - r / 0.32) ** 1.6)
        if v.co.z < 0.30:
            t = max(0.0, (0.30 - v.co.z) / 0.55)
            v.co.x *= 1.0 - 0.14 * t
            v.co.y *= 1.0 - 0.14 * t
    body.data.update()

    add_cyl("Stem", 0.036, 0.28, loc=(0.03, -0.02, 0.98), rot=(-0.18, 0.24, 0.2), mat=m_stem, verts=16, bevel=0.012)
    add_leaf("Leaf", (0.26, -0.08, 1.03), (0.3, -0.32, -0.3), (0.28, 0.14, 0.032), mat=m_leaf)


def build_item_salad():
    m_bowl = make_mat("BowlCream", (0.97, 0.98, 0.95), roughness=0.16, coat=0.65)
    m_trim = make_mat("BowlGreen", (0.18, 0.62, 0.15), roughness=0.22, coat=0.5)
    m_oliv = make_mat("Olivier", (0.96, 0.91, 0.72), roughness=0.42, sss=0.22, bump_scale=20.0, bump_strength=0.16)
    m_pea = make_mat("Pea", (0.20, 0.68, 0.12), roughness=0.22, coat=0.55)
    m_carrot = make_mat("Carrot", (0.96, 0.36, 0.04), roughness=0.28, coat=0.3)
    m_egg = make_mat("Egg", (0.98, 0.80, 0.16), roughness=0.35, coat=0.2)

    # Rounded bowl (hemisphere + rim)
    bowl = add_sphere("Bowl", 0.58, loc=(0, 0, 0.54), scale=(1.06, 1.06, 0.82), mat=m_bowl, seg=44, ring=24)
    for v in bowl.data.vertices:
        if v.co.z > 0.54:
            v.co.z = 0.54
    bowl.data.update()
    add_torus("BowlTrim", 0.58, 0.045, loc=(0, 0, 0.53), mat=m_trim)
    # Creamy salad mound
    add_sphere("Mound", 0.50, loc=(0, 0, 0.52), scale=(1.0, 1.0, 0.56), mat=m_oliv, seg=36, ring=20)
    # Colorful Olivier toppings
    peas = [(-0.22, -0.14, 0.74), (0.18, -0.18, 0.73), (0.04, 0.22, 0.74), (-0.18, 0.16, 0.74), (0.24, 0.08, 0.72), (-0.02, -0.26, 0.70)]
    for i, p in enumerate(peas):
        add_sphere(f"Pea{i}", 0.072, loc=p, mat=m_pea)
    carrots = [(0.08, -0.02, 0.78), (-0.16, -0.02, 0.77), (0.16, 0.14, 0.75), (-0.08, 0.12, 0.78)]
    for i, c in enumerate(carrots):
        add_box(f"Carrot{i}", (0.11, 0.11, 0.09), loc=c, rot=(0.2, 0.3, i * 0.8), mat=m_carrot, bevel=0.02)
    add_box("EggCube", (0.12, 0.12, 0.09), loc=(0.02, -0.14, 0.78), rot=(0.1, 0.2, 0.4), mat=m_egg, bevel=0.02)
    add_leaf("Dill1", (0.0, 0.02, 0.84), (0.25, -0.2, 0.4), (0.18, 0.08, 0.025), mat=m_pea)


def build_item_bad():
    # "Вирусная переплата" — unmistakable glossy ruby-crimson spiky hazard sphere + crisp white X dead-center!
    m_core = make_mat("BadCore", (0.86, 0.02, 0.06), roughness=0.18, coat=0.78, sss=0.10, emission=(0.35, 0.01, 0.03), emission_strength=0.14)
    m_tip = make_mat("BadTip", (1.0, 0.28, 0.36), roughness=0.16, coat=0.80)
    m_x = make_mat("BadWhiteX", (1.0, 1.0, 1.0), roughness=0.14, coat=0.55, emission=(1.0, 0.96, 0.96), emission_strength=0.45)

    center = Vector((0, 0, 0.54))
    add_sphere("BadCore", 0.45, loc=center, mat=m_core, seg=40, ring=24)
    # 12 radial tapered spikes around silhouette (leaving front face clean for X)
    dirs = [
        (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
        (-0.75, 0.75, 0.55), (0.75, 0.75, 0.55), (-0.75, -0.75, 0.55),
        (0.75, 0.75, -0.55), (-0.75, 0.75, -0.55), (-0.75, -0.75, -0.55),
    ]
    for i, d in enumerate(dirs):
        v = Vector(d).normalized()
        q = v.to_track_quat("Z", "Y").to_euler()
        add_cyl(f"Spike{i}", 0.056, 0.24, loc=center + v * 0.49, rot=q, mat=m_core, verts=16, bevel=0.015)
        add_sphere(f"Knob{i}", 0.092, loc=center + v * 0.61, mat=m_tip, seg=18, ring=12)

    # Raised white warning X centered exactly on camera-facing hemisphere
    cam_rot_m = Euler((ISO_PITCH, 0.0, ISO_YAW), "XYZ").to_matrix()
    cam_dir = (cam_rot_m @ Vector((0, 0, 1))).normalized()
    x_pos = center + cam_dir * 0.45
    for sign in (-1, 1):
        bar = add_box(f"WarnX{sign}", (0.38, 0.105, 0.075), loc=(0, 0, 0), mat=m_x, bevel=0.022)
        m_rot = cam_rot_m @ Euler((0, 0, sign * math.radians(45)), "XYZ").to_matrix()
        bar.rotation_euler = m_rot.to_euler()
        bar.location = x_pos


def build_item_magnet():
    m_mag = make_mat("MagIndigo", (0.24, 0.26, 0.90), roughness=0.18, coat=0.72, emission=(0.14, 0.18, 0.85), emission_strength=0.14)
    m_tip = make_mat("MagChrome", (0.88, 0.92, 0.98), roughness=0.16, metallic=0.82, coat=0.5)
    m_glow = make_mat("MagCyan", (0.25, 0.88, 1.0), roughness=0.12, emission=(0.35, 0.92, 1.0), emission_strength=1.4)

    # Thick U-shaped horseshoe magnet
    bm = bmesh.new()
    segs = 28
    r_in, r_out, half_t = 0.22, 0.46, 0.14
    ring_verts = []
    for i in range(segs + 1):
        ang = math.pi + (i / segs) * math.pi  # bottom arc
        c, s = math.cos(ang), math.sin(ang)
        ring_verts.append([
            bm.verts.new((c * r_in, -half_t, s * r_in + 0.56)),
            bm.verts.new((c * r_out, -half_t, s * r_out + 0.56)),
            bm.verts.new((c * r_out, half_t, s * r_out + 0.56)),
            bm.verts.new((c * r_in, half_t, s * r_in + 0.56)),
        ])
    for i in range(segs):
        a, b = ring_verts[i], ring_verts[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bm.faces.new(ring_verts[0][::-1])
    bm.faces.new(ring_verts[-1])
    mesh = bpy.data.meshes.new("MagnetArc")
    bm.to_mesh(mesh)
    bm.free()
    arc = bpy.data.objects.new("MagnetArc", mesh)
    bpy.context.collection.objects.link(arc)
    arc.data.materials.append(m_mag)
    smooth(arc, bevel_w=0.025, bevel_seg=3)
    arc.rotation_euler = (0.18, 0.0, math.radians(32))

    # Straight arms + silver pole tips rotated with same parent angle
    rot_m = Euler((0.18, 0.0, math.radians(32)), "XYZ").to_matrix()
    for sx in (-0.34, 0.34):
        p_arm = rot_m @ Vector((sx, 0, 0.74))
        add_box(f"Arm{sx}", (0.24, 0.28, 0.38), loc=p_arm, rot=(0.18, 0.0, math.radians(32)), mat=m_mag, bevel=0.03)
        p_tip = rot_m @ Vector((sx, 0, 1.00))
        add_box(f"Tip{sx}", (0.245, 0.285, 0.18), loc=p_tip, rot=(0.18, 0.0, math.radians(32)), mat=m_tip, bevel=0.03)
    # Little glowing electric spark between tips
    add_sphere("Spark", 0.075, loc=rot_m @ Vector((0, 0, 1.04)), scale=(1.6, 0.6, 0.6), rot=(0.18, 0, math.radians(32)), mat=m_glow)


def build_item_chizhik():
    m_gold = make_mat("ChizhikGold", (0.98, 0.72, 0.06), roughness=0.20, metallic=0.45, coat=0.68)
    m_yellow = make_mat("ChizhikYellow", (1.0, 0.84, 0.14), roughness=0.24, coat=0.45, sss=0.15)
    m_beak = make_mat("ChizhikBeak", (0.96, 0.36, 0.04), roughness=0.25, coat=0.4)
    m_dark = make_mat("ChizhikInk", (0.09, 0.09, 0.10), roughness=0.22, coat=0.5)

    # Chunky 3D coin medallion facing iso camera slightly tilted
    rot_e = (math.radians(62), 0.0, math.radians(40))
    add_cyl("CoinBase", 0.56, 0.16, loc=(0, 0, 0.56), rot=rot_e, mat=m_gold, verts=48, bevel=0.04)
    add_torus("CoinRim", 0.53, 0.06, loc=(0, 0, 0.56), rot=rot_e, mat=m_gold)
    # Cute embossed 3D Chizhik bird bust on coin face
    nrm = (Euler(rot_e, "XYZ").to_matrix() @ Vector((0, 0, 1))).normalized()
    up_v = (Euler(rot_e, "XYZ").to_matrix() @ Vector((0, 1, 0))).normalized()
    rt_v = (Euler(rot_e, "XYZ").to_matrix() @ Vector((1, 0, 0))).normalized()
    c0 = Vector((0, 0, 0.56)) + nrm * 0.09
    add_sphere("BirdHead", 0.23, loc=c0 + up_v * 0.06, scale=(1.0, 1.0, 1.0), mat=m_yellow)
    add_sphere("BirdEyeL", 0.042, loc=c0 + up_v * 0.11 - rt_v * 0.085 + nrm * 0.18, mat=m_dark)
    add_sphere("BirdEyeR", 0.042, loc=c0 + up_v * 0.11 + rt_v * 0.085 + nrm * 0.18, mat=m_dark)
    add_sphere("BirdBeak", 0.065, loc=c0 + up_v * 0.03 + nrm * 0.22, scale=(1.1, 0.75, 1.2), mat=m_beak)
    # Dark badge pill underneath bird
    add_box("Pill", (0.46, 0.16, 0.07), loc=c0 - up_v * 0.22 + nrm * 0.04, rot=rot_e, mat=m_dark, bevel=0.04)


# ==================== ISOMETRIC X5 SHOPPING BASKET (BACK + FRONT LAYERS) ====================

def add_handle_arch(name, span_x, arch_h, y_off, z_base, tube_r, mat):
    """Smooth semicircular shopping-basket handle arch spanning from -span_x/2 to +span_x/2."""
    bm = bmesh.new()
    segs = 28
    ring_n = 14
    rings = []
    for i in range(segs + 1):
        ang = (i / segs) * math.pi  # 0 (right) -> pi (left)
        cx = math.cos(ang) * (span_x * 0.5)
        cz = z_base + math.sin(ang) * arch_h
        cy = y_off
        # Tangent along arch
        tx = -math.sin(ang) * (span_x * 0.5)
        tz = math.cos(ang) * arch_h
        t_vec = Vector((tx, 0.0, tz)).normalized()
        n_vec = Vector((-t_vec.z, 0.0, t_vec.x)).normalized()
        b_vec = Vector((0.0, 1.0, 0.0))
        ring = []
        for j in range(ring_n):
            phi = (j / ring_n) * math.pi * 2
            p = Vector((cx, cy, cz)) + (n_vec * math.cos(phi) + b_vec * math.sin(phi)) * tube_r
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(ring_n):
            jn = (j + 1) % ring_n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    smooth(obj)
    return obj


def build_basket(magnet_mode=False, layer="front"):
    if magnet_mode:
        m_main = make_mat("BaskMag", (0.18, 0.22, 0.90), roughness=0.20, coat=0.62, emission=(0.08, 0.14, 0.72), emission_strength=0.14)
        m_dark = make_mat("BaskMagIn", (0.08, 0.10, 0.38), roughness=0.45, coat=0.15)
        m_rim = make_mat("BaskMagRim", (0.34, 0.84, 1.0), roughness=0.16, coat=0.75, emission=(0.20, 0.72, 1.0), emission_strength=0.35)
        m_handle = make_mat("BaskMagH", (0.12, 0.14, 0.50), roughness=0.22, coat=0.55)
    else:
        m_main = make_mat("BaskGreen", (0.11, 0.56, 0.09), roughness=0.22, coat=0.56)
        m_dark = make_mat("BaskGreenIn", (0.05, 0.24, 0.04), roughness=0.48, coat=0.12)
        m_rim = make_mat("BaskRim", (0.36, 0.78, 0.18), roughness=0.20, coat=0.65)
        m_handle = make_mat("BaskHandle", (0.07, 0.28, 0.06), roughness=0.24, coat=0.50)
    m_badge = make_mat("BaskBadge", (0.99, 0.99, 0.97), roughness=0.16, coat=0.60)
    m_x5 = make_mat("BaskX5", (0.88, 0.04, 0.09), roughness=0.18, coat=0.60)

    w_top, d_top, h = 1.48, 1.04, 0.66
    w_bot, d_bot = 1.24, 0.84

    def make_wall_slab(name, p0, p1, p2, p3, thick, mat):
        bm = bmesh.new()
        n = ((p1 - p0).cross(p3 - p0)).normalized() * (thick * 0.5)
        vs = [bm.verts.new(p - n) for p in (p0, p1, p2, p3)] + [bm.verts.new(p + n) for p in (p0, p1, p2, p3)]
        bm.faces.new((vs[0], vs[1], vs[2], vs[3]))
        bm.faces.new((vs[7], vs[6], vs[5], vs[4]))
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((vs[k], vs[kn], vs[kn + 4], vs[k + 4]))
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mat)
        smooth(obj, bevel_w=0.022, bevel_seg=3)
        return obj

    z0, z1 = 0.08, 0.08 + h
    b_fl = Vector((-w_bot / 2, -d_bot / 2, z0))
    b_fr = Vector((w_bot / 2, -d_bot / 2, z0))
    b_br = Vector((w_bot / 2, d_bot / 2, z0))
    b_bl = Vector((-w_bot / 2, d_bot / 2, z0))

    t_fl = Vector((-w_top / 2, -d_top / 2, z1))
    t_fr = Vector((w_top / 2, -d_top / 2, z1))
    t_br = Vector((w_top / 2, d_top / 2, z1))
    t_bl = Vector((-w_top / 2, d_top / 2, z1))

    if layer == "back":
        add_box("Floor", (w_bot + 0.04, d_bot + 0.04, 0.09), loc=(0, 0, z0), mat=m_dark, bevel=0.03)
        make_wall_slab("BackWallX", b_bl, b_fl, t_fl, t_bl, 0.075, m_dark)
        make_wall_slab("BackWallY", b_br, b_bl, t_bl, t_br, 0.075, m_dark)
        add_box("RimBackX", (0.10, d_top + 0.06, 0.095), loc=(-w_top / 2, 0, z1 + 0.02), mat=m_rim, bevel=0.035)
        add_box("RimBackY", (w_top + 0.06, 0.10, 0.095), loc=(0, d_top / 2, z1 + 0.02), mat=m_rim, bevel=0.035)
        # Clean semicircular basket handle arch rising neatly above rear rim!
        add_handle_arch("HandleArch", w_top * 0.72, 0.54, 0.08, z1 + 0.02, 0.052, m_handle)
    else:
        make_wall_slab("FrontWallY", b_fl, b_fr, t_fr, t_fl, 0.08, m_main)
        make_wall_slab("FrontWallX", b_fr, b_br, t_br, t_fr, 0.08, m_main)
        # Clean recessed/flush tactile ribs sitting strictly within the wall height
        y_mid = -(d_bot + d_top) * 0.25 - 0.035
        x_mid = (w_bot + w_top) * 0.25 + 0.035
        for k in range(-3, 4):
            u = k * 0.18
            add_box(f"RibY{k}", (0.04, 0.035, h * 0.66), loc=(u, y_mid, z0 + h * 0.50), rot=(-0.15, 0, 0), mat=m_rim, bevel=0.012)
        for k in range(-2, 3):
            v = k * 0.18
            add_box(f"RibX{k}", (0.035, 0.04, h * 0.66), loc=(x_mid, v, z0 + h * 0.50), rot=(0, 0.17, 0), mat=m_rim, bevel=0.012)
        # Thick glossy front top rim
        add_box("RimFrontY", (w_top + 0.08, 0.11, 0.105), loc=(0, -d_top / 2, z1 + 0.02), mat=m_rim, bevel=0.04)
        add_box("RimFrontX", (0.11, d_top + 0.08, 0.105), loc=(w_top / 2, 0, z1 + 0.02), mat=m_rim, bevel=0.04)
        # Crisp white X5 emblem badge centered on the front-left face
        add_box("FrontPlaque", (0.58, 0.065, 0.22), loc=(0, y_mid - 0.02, z0 + h * 0.50), rot=(-0.15, 0, 0), mat=m_badge, bevel=0.028)
        add_sphere("BadgeDot", 0.062, loc=(-0.14, y_mid - 0.055, z0 + h * 0.50), scale=(1.0, 0.45, 1.0), mat=m_x5)
        add_box("BadgeBar1", (0.19, 0.035, 0.042), loc=(0.07, y_mid - 0.052, z0 + h * 0.535), rot=(-0.15, 0, 0), mat=m_main, bevel=0.01)
        add_box("BadgeBar2", (0.13, 0.035, 0.038), loc=(0.04, y_mid - 0.052, z0 + h * 0.46), rot=(-0.15, 0, 0), mat=m_rim, bevel=0.01)


# ==================== ISOMETRIC DIORAMA STAGES ====================

def build_shop_diorama(card_mode=False):
    """Cozy sunlit isometric X5 corner grocery/kitchen diorama."""
    # Materials — warm, bright, fresh Drinkit/X5 studio palette
    m_wall_l = make_mat("WallSage", (0.93, 0.96, 0.90), roughness=0.58, coat=0.05)
    m_wall_r = make_mat("WallCream", (0.97, 0.96, 0.91), roughness=0.56, coat=0.05)
    m_tile = make_mat("TileMint", (0.86, 0.94, 0.85), roughness=0.22, coat=0.45)
    m_oak = make_wood_mat("OakFloor", (0.86, 0.70, 0.49), (0.76, 0.58, 0.37), scale=4.5, rough=0.38)
    m_oak_dark = make_wood_mat("OakTrim", (0.68, 0.49, 0.30), (0.56, 0.38, 0.22), scale=6.0, rough=0.42)
    m_shelf = make_wood_mat("ShelfWood", (0.82, 0.64, 0.42), (0.71, 0.52, 0.32), scale=6.0, rough=0.35)
    m_x5_green = make_mat("X5Green", (0.18, 0.62, 0.16), roughness=0.24, coat=0.48)
    m_x5_soft = make_mat("X5Soft", (0.44, 0.78, 0.30), roughness=0.26, coat=0.4)
    m_white = make_mat("PureWhite", (0.98, 0.99, 0.97), roughness=0.24, coat=0.4)
    m_win_glow = make_mat("WinSky", (1.0, 0.97, 0.86), roughness=0.1, emission=(1.0, 0.95, 0.80), emission_strength=2.6)
    m_lamp_glow = make_mat("LampGlow", (1.0, 0.92, 0.72), roughness=0.1, emission=(1.0, 0.88, 0.60), emission_strength=3.5)
    m_terra = make_mat("Terracotta", (0.82, 0.42, 0.26), roughness=0.52, coat=0.1)
    m_plant = make_mat("PlantGreen", (0.16, 0.56, 0.14), roughness=0.30, coat=0.32, sss=0.2)
    m_orange = make_mat("MiniOrange", (0.98, 0.42, 0.04), roughness=0.26, coat=0.45)
    m_red = make_mat("MiniRed", (0.88, 0.08, 0.14), roughness=0.24, coat=0.45)
    m_blue = make_mat("MiniBlue", (0.12, 0.54, 0.92), roughness=0.22, coat=0.45)
    m_yellow = make_mat("MiniYellow", (0.98, 0.76, 0.10), roughness=0.24, coat=0.42)
    m_studio_bg = make_mat("StudioBackdrop", (0.91, 0.96, 0.89), roughness=0.88, coat=0.0)

    # Seamless studio ground under floating pedestal (for card diorama look!)
    if card_mode:
        add_box("StudioGround", (30, 30, 0.1), loc=(0, 0, -0.58), mat=m_studio_bg, bevel=0.0)

    # 1. Thick chamfered isometric cutaway room slab
    W, D = 5.4, 5.4
    add_box("DioramaBaseTrim", (W + 0.22, D + 0.22, 0.42), loc=(0, 0, -0.24), mat=m_oak_dark, bevel=0.07)
    # Individual warm oak floor planks for crisp isometric line rhythm!
    plank_n = 9
    pw = W / plank_n
    for i in range(plank_n):
        px = -W / 2 + pw * (i + 0.5)
        add_box(f"Plank{i}", (pw - 0.025, D, 0.09), loc=(px, 0, 0.01), mat=m_oak, bevel=0.016)

    # 2. Cutaway Back-Left (-X) and Back-Right (+Y) walls
    wall_h = 3.85 if not card_mode else 3.25
    wall_t = 0.24
    # Left wall (-X) with tall window opening crafted from surrounding blocks
    lx = -W / 2 - wall_t / 2 + 0.06
    add_box("LeftWallBot", (wall_t, D + 0.18, 1.05), loc=(lx, 0, 0.50), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallTop", (wall_t, D + 0.18, wall_h - 2.68), loc=(lx, 0, 2.68 + (wall_h - 2.68) / 2), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallBack", (wall_t, 1.75, 1.68), loc=(lx, 1.88, 1.86), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallFront", (wall_t, 1.55, 1.68), loc=(lx, -1.96, 1.86), mat=m_wall_l, bevel=0.03)
    # Sunlit Window pane + wooden mullions + window sill (offset mullions slightly in X to prevent z-fighting!)
    add_box("WindowGlass", (0.06, 2.15, 1.62), loc=(lx - 0.05, -0.10, 1.86), mat=m_win_glow, bevel=0.01)
    add_box("WinFrameT", (0.30, 2.28, 0.10), loc=(lx + 0.02, -0.10, 2.68), mat=m_white, bevel=0.02)
    add_box("WinFrameB", (0.38, 2.38, 0.12), loc=(lx + 0.07, -0.10, 1.04), mat=m_white, bevel=0.025)
    add_box("WinMullV", (0.13, 0.08, 1.64), loc=(lx + 0.025, -0.10, 1.86), mat=m_white, bevel=0.015)
    add_box("WinMullH", (0.14, 2.18, 0.08), loc=(lx + 0.035, -0.10, 1.92), mat=m_white, bevel=0.015)
    # Cute potted herbs on window sill!
    add_cyl("SilPot1", 0.16, 0.24, loc=(lx + 0.16, -0.68, 1.22), mat=m_terra, verts=22, bevel=0.02)
    for k in range(5):
        a = k * 1.25
        add_sphere(f"SilLeaf1_{k}", 0.12, loc=(lx + 0.16 + math.cos(a) * 0.09, -0.68 + math.sin(a) * 0.09, 1.42), scale=(1.1, 1.1, 0.7), mat=m_plant)
    add_cyl("SilPot2", 0.13, 0.20, loc=(lx + 0.16, 0.45, 1.20), mat=m_x5_green, verts=22, bevel=0.02)
    add_sphere("SilBush2", 0.16, loc=(lx + 0.16, 0.45, 1.38), mat=m_plant)

    # Back-Right wall (+Y)
    ry = D / 2 + wall_t / 2 - 0.06
    add_box("RightWall", (W + 0.30, wall_t, wall_h), loc=(0.0, ry, wall_h / 2 - 0.02), mat=m_wall_r, bevel=0.03)
    # Mint ceramic wainscot tile panel along lower wall
    add_box("TilePanel", (W - 0.2, 0.06, 1.22), loc=(0.0, ry - wall_t / 2 - 0.01, 0.62), mat=m_tile, bevel=0.02)
    # Wood baseboard trim on both walls
    add_box("BaseTrimR", (W, 0.09, 0.14), loc=(0, ry - wall_t / 2 - 0.03, 0.08), mat=m_oak_dark, bevel=0.02)
    add_box("BaseTrimL", (0.09, D, 0.14), loc=(lx + wall_t / 2 + 0.03, 0, 0.08), mat=m_oak_dark, bevel=0.02)

    # 3. Cozy X5 Market Striped Awning along top of Right Wall!
    awn_y = ry - 0.46
    awn_z = wall_h - 0.42
    for s in range(9):
        sx = -2.0 + s * 0.50
        add_box(f"Awn{s}", (0.48, 0.72, 0.12), loc=(sx, awn_y, awn_z), rot=(0.34, 0, 0), mat=m_x5_green if s % 2 == 0 else m_white, bevel=0.03)
        add_cyl(f"AwnScallop{s}", 0.22, 0.08, loc=(sx, awn_y - 0.32, awn_z - 0.14), rot=(math.radians(90), 0, 0), mat=m_x5_green if s % 2 == 0 else m_white, verts=20, bevel=0.02)

    # 4. Isometric X5 Grocery Shelving Unit on Right Wall (left/center-back)
    sh_x = -0.88
    sh_y = ry - 0.54
    # Tall side uprights
    add_box("ShelfSideL", (0.10, 0.68, 2.38), loc=(sh_x - 1.12, sh_y, 1.20), mat=m_shelf, bevel=0.02)
    add_box("ShelfSideR", (0.10, 0.68, 2.38), loc=(sh_x + 1.12, sh_y, 1.20), mat=m_shelf, bevel=0.02)
    add_box("ShelfBack", (2.26, 0.06, 2.34), loc=(sh_x, sh_y + 0.32, 1.20), mat=m_oak_dark, bevel=0.015)
    for tier, tz in enumerate((0.20, 0.90, 1.60, 2.30)):
        add_box(f"ShelfPlank{tier}", (2.26, 0.72, 0.09), loc=(sh_x, sh_y, tz), mat=m_shelf, bevel=0.02)
        # Green price rail strip on front edge!
        if tier in (1, 2):
            add_box(f"PriceRail{tier}", (2.18, 0.04, 0.065), loc=(sh_x, sh_y - 0.36, tz), mat=m_x5_green, bevel=0.01)

    # Populate shelves with miniature colorful Drinkit-style X5 groceries!
    # Tier 1 (z=0.95): Produce wooden crates with miniature oranges & green apples
    add_box("Crate1", (0.84, 0.50, 0.24), loc=(sh_x - 0.55, sh_y - 0.04, 1.07), mat=m_oak_dark, bevel=0.02)
    for ox in (-0.75, -0.55, -0.35):
        add_sphere(f"CrOr{ox}", 0.11, loc=(sh_x + ox, sh_y - 0.06, 1.24), mat=m_orange)
    add_box("Crate2", (0.84, 0.50, 0.24), loc=(sh_x + 0.50, sh_y - 0.04, 1.07), mat=m_oak_dark, bevel=0.02)
    for ax in (0.30, 0.50, 0.70):
        add_sphere(f"CrAp{ax}", 0.11, loc=(sh_x + ax, sh_y - 0.06, 1.24), mat=m_x5_soft)
    # Tier 2 (z=1.65): Milk cartons, yellow cereal/tea boxes, red jars
    for mx in (-0.82, -0.52):
        add_box(f"MiniMilk{mx}", (0.20, 0.20, 0.40), loc=(sh_x + mx, sh_y - 0.05, 1.85), mat=m_white, bevel=0.025)
        add_box(f"MiniMilkB{mx}", (0.21, 0.21, 0.15), loc=(sh_x + mx, sh_y - 0.05, 1.86), mat=m_blue, bevel=0.01)
    add_box("TeaBox1", (0.32, 0.24, 0.38), loc=(sh_x - 0.06, sh_y - 0.05, 1.84), mat=m_x5_green, bevel=0.025)
    add_box("TeaBox2", (0.30, 0.24, 0.34), loc=(sh_x + 0.32, sh_y - 0.05, 1.82), mat=m_yellow, bevel=0.025)
    add_cyl("Jar1", 0.14, 0.32, loc=(sh_x + 0.74, sh_y - 0.04, 1.81), mat=m_red, verts=22, bevel=0.02)
    # Top of shelf: cute X5 green signboard + mini hanging plant
    add_box("SignPlaque", (0.96, 0.10, 0.34), loc=(sh_x - 0.25, sh_y - 0.06, 2.52), mat=m_x5_green, bevel=0.03)
    add_box("SignTrim", (0.76, 0.12, 0.14), loc=(sh_x - 0.25, sh_y - 0.08, 2.52), mat=m_white, bevel=0.02)
    add_cyl("TopPot", 0.18, 0.24, loc=(sh_x + 0.66, sh_y - 0.05, 2.46), mat=m_terra, verts=22, bevel=0.02)
    for k in range(6):
        a = k * 1.04
        add_sphere(f"TopPl{k}", 0.14, loc=(sh_x + 0.66 + math.cos(a) * 0.11, sh_y - 0.05 + math.sin(a) * 0.11, 2.68), mat=m_plant)

    # 5. Cozy Market Counter / Checkout Island on back-right corner (clean open center floor!)
    cnt_x, cnt_y = 1.54, ry - 0.96
    add_box("CounterBody", (1.88, 1.04, 0.94), loc=(cnt_x, cnt_y, 0.49), mat=m_white, bevel=0.04)
    add_box("CounterGreenStripe", (1.92, 1.08, 0.16), loc=(cnt_x, cnt_y, 0.26), mat=m_x5_green, bevel=0.025)
    add_box("CounterTop", (2.02, 1.18, 0.11), loc=(cnt_x, cnt_y, 1.00), mat=m_shelf, bevel=0.035)
    # Little mini cash terminal + bread basket on counter
    add_box("PosBase", (0.36, 0.28, 0.12), loc=(cnt_x + 0.42, cnt_y - 0.08, 1.12), mat=m_oak_dark, bevel=0.02)
    add_box("PosScreen", (0.34, 0.08, 0.26), loc=(cnt_x + 0.42, cnt_y + 0.02, 1.30), rot=(0.25, 0, 0), mat=m_x5_green, bevel=0.02)
    add_cyl("CounterBowl", 0.30, 0.18, loc=(cnt_x - 0.42, cnt_y - 0.06, 1.14), mat=m_terra, verts=26, bevel=0.03)
    add_sphere("CtrFruit1", 0.12, loc=(cnt_x - 0.48, cnt_y - 0.08, 1.25), mat=m_orange)
    add_sphere("CtrFruit2", 0.12, loc=(cnt_x - 0.32, cnt_y - 0.02, 1.25), mat=m_yellow)
    add_sphere("CtrFruit3", 0.11, loc=(cnt_x - 0.42, cnt_y + 0.06, 1.28), mat=m_x5_soft)

    # 6. Warm hanging pendant lamp over counter
    add_cyl("LampCord", 0.022, 0.9, loc=(cnt_x - 0.1, cnt_y, wall_h - 0.45), mat=m_oak_dark, verts=12, bevel=0.0)
    add_cyl("LampShade", 0.34, 0.24, loc=(cnt_x - 0.1, cnt_y, wall_h - 0.95), mat=m_x5_green, verts=28, bevel=0.06)
    add_sphere("LampBulb", 0.14, loc=(cnt_x - 0.1, cnt_y, wall_h - 1.06), mat=m_lamp_glow)

    # 7. Cozy braided pastel rug in foreground center where basket glides!
    add_box("RugBase", (2.88, 1.88, 0.032), loc=(0.18, -1.12, 0.062), mat=make_mat("RugTrim", (0.32, 0.72, 0.24), roughness=0.72, coat=0.05), bevel=0.025)
    add_box("RugBorder", (2.64, 1.64, 0.038), loc=(0.18, -1.12, 0.068), mat=make_mat("RugIn", (0.98, 0.96, 0.89), roughness=0.78, coat=0.0), bevel=0.02)

    # Lighting — Sun-drenched golden morning Drinkit diorama!
    setup_studio_world((0.90, 0.96, 0.86), strength=0.32)
    # Warm sunlit beam pouring diagonally through the left window!
    sun_d = bpy.data.lights.new("MorningSun", type="SUN")
    sun_d.energy = 5.4
    sun_d.color = (1.0, 0.90, 0.68)
    sun_d.angle = math.radians(2.8)
    sun_o = bpy.data.objects.new("MorningSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48), math.radians(-16), math.radians(-62))

    # Warm window area fill right outside the left window
    add_area_light("WindowGlow", (lx - 1.2, -0.1, 2.0), (0.6, -0.4, 0.4), 380, 2.4, (1.0, 0.92, 0.72), size_y=1.8)
    # Crisp sky overhead softbox fill
    add_area_light("TopSoft", (2.4, -3.2, 6.2), (0, 0, 0.6), 280, 5.5, (0.90, 0.97, 1.0))
    # Warm pendant practical light
    pl = bpy.data.lights.new("PendantPt", type="POINT")
    pl.energy = 65
    pl.color = (1.0, 0.86, 0.55)
    pl.shadow_soft_size = 0.32
    po = bpy.data.objects.new("PendantPt", pl)
    bpy.context.collection.objects.link(po)
    po.location = (cnt_x - 0.1, cnt_y, wall_h - 1.22)

    if card_mode:
        setup_iso_camera(target=(0.05, 0.05, 1.02), ortho_scale=8.75)
    else:
        # Seamless edge-to-edge diorama fill for portrait Basket stage!
        setup_iso_camera(target=(0.02, -0.25, 1.24), ortho_scale=5.42)


def build_kitchen_diorama():
    """Festive sunlit isometric kitchen & oak holiday table diorama (for Match-3 & Certificate)."""
    m_wall_l = make_mat("KWallL", (0.97, 0.95, 0.89), roughness=0.58)
    m_wall_r = make_mat("KWallR", (0.95, 0.96, 0.91), roughness=0.58)
    m_oak = make_wood_mat("KOak", (0.85, 0.68, 0.46), (0.74, 0.56, 0.35), scale=4.5, rough=0.38)
    m_oak_d = make_wood_mat("KOakD", (0.64, 0.45, 0.27), (0.54, 0.36, 0.20), scale=6.0, rough=0.40)
    m_linen = make_mat("TableLinen", (0.97, 0.98, 0.94), roughness=0.72)
    m_runner = make_mat("TableRunner", (0.20, 0.62, 0.18), roughness=0.65)
    m_win = make_mat("KWin", (1.0, 0.96, 0.84), roughness=0.1, emission=(1.0, 0.94, 0.78), emission_strength=2.5)
    m_white = make_mat("KWhite", (0.98, 0.99, 0.97), roughness=0.22, coat=0.45)
    m_gold = make_mat("KGold", (0.98, 0.76, 0.14), roughness=0.22, metallic=0.35, coat=0.55)
    m_plant = make_mat("KPlant", (0.16, 0.58, 0.14), roughness=0.3, coat=0.3)
    m_bg = make_mat("KBg", (0.96, 0.94, 0.88), roughness=0.9)

    add_box("Ground", (30, 30, 0.1), loc=(0, 0, -0.56), mat=m_bg, bevel=0.0)
    W, D = 5.6, 5.2
    add_box("Base", (W + 0.2, D + 0.2, 0.40), loc=(0, 0, -0.22), mat=m_oak_d, bevel=0.07)
    for i in range(9):
        px = -W / 2 + (W / 9) * (i + 0.5)
        add_box(f"KPlank{i}", (W / 9 - 0.025, D, 0.08), loc=(px, 0, 0.01), mat=m_oak, bevel=0.015)

    wall_h, wt = 3.15, 0.22
    lx = -W / 2 - wt / 2 + 0.06
    ry = D / 2 + wt / 2 - 0.06
    # Left wall with warm golden arched-feel window
    add_box("LWall", (wt, D + 0.16, wall_h), loc=(lx, 0, wall_h / 2), mat=m_wall_l, bevel=0.03)
    add_box("WinPane", (0.08, 2.2, 1.5), loc=(lx + 0.10, -0.1, 1.82), mat=m_win, bevel=0.02)
    add_box("WinFrame", (0.14, 2.36, 0.10), loc=(lx + 0.12, -0.1, 1.05), mat=m_white, bevel=0.02)
    add_box("WinMulV", (0.13, 0.08, 1.54), loc=(lx + 0.115, -0.1, 1.82), mat=m_white, bevel=0.015)
    add_box("WinMulH", (0.14, 2.24, 0.08), loc=(lx + 0.125, -0.1, 1.86), mat=m_white, bevel=0.015)

    # Right wall with cozy kitchen upper cabinet + wooden spice shelf + warm garland
    add_box("RWall", (W + 0.22, wt, wall_h), loc=(0, ry, wall_h / 2), mat=m_wall_r, bevel=0.03)
    add_box("KCounter", (4.4, 0.92, 0.92), loc=(0.15, ry - 0.58, 0.48), mat=m_white, bevel=0.035)
    add_box("KCounterTop", (4.54, 1.02, 0.10), loc=(0.15, ry - 0.58, 0.98), mat=m_oak, bevel=0.03)
    add_box("UpperShelf", (3.6, 0.44, 0.09), loc=(0.15, ry - 0.34, 2.08), mat=m_oak, bevel=0.02)
    for jx, col in [(-1.1, (0.20, 0.64, 0.16)), (-0.55, (0.98, 0.52, 0.06)), (0.05, (0.94, 0.12, 0.20)), (0.65, (0.14, 0.56, 0.90)), (1.2, (0.98, 0.78, 0.12))]:
        add_cyl(f"KJar{jx}", 0.15, 0.34, loc=(jx, ry - 0.36, 2.28), mat=make_mat(f"KJarM{jx}", col, roughness=0.2, coat=0.55), verts=22, bevel=0.025)
    # Warm golden string lights across right wall!
    for k in range(7):
        gx = -1.8 + k * 0.62
        gz = 2.75 - 0.18 * math.sin((k / 6) * math.pi)
        add_sphere(f"Bulb{k}", 0.065, loc=(gx, ry - 0.20, gz), mat=make_mat(f"GB{k}", (1.0, 0.92, 0.68), emission=(1.0, 0.88, 0.52), emission_strength=3.2))

    # Hero Centerpiece Festive Isometric Dining Table!
    tx, ty = 0.22, -0.58
    add_box("TableTop", (2.68, 1.72, 0.12), loc=(tx, ty, 0.96), mat=m_oak, bevel=0.04)
    add_box("TableCloth", (2.54, 1.56, 0.05), loc=(tx, ty, 1.04), mat=m_linen, bevel=0.02)
    add_box("TableRunner", (2.60, 0.48, 0.06), loc=(tx, ty, 1.055), mat=m_runner, bevel=0.02)
    for sx in (-1.12, 1.12):
        for sy in (-0.66, 0.66):
            add_cyl(f"Leg{sx}_{sy}", 0.065, 0.92, loc=(tx + sx, ty + sy, 0.48), mat=m_oak_d, verts=18, bevel=0.015)
    # Centerpiece little golden candle + pine sprig
    add_cyl("Candle", 0.09, 0.28, loc=(tx, ty, 1.22), mat=m_gold, verts=22, bevel=0.02)
    add_sphere("Flame", 0.06, loc=(tx, ty, 1.41), scale=(0.8, 0.8, 1.5), mat=make_mat("Flm", (1.0, 0.82, 0.25), emission=(1.0, 0.78, 0.22), emission_strength=5.0))
    add_cyl("SidePlantPot", 0.22, 0.34, loc=(-2.05, 1.65, 0.20), mat=m_white, verts=24, bevel=0.03)
    for k in range(5):
        a = k * 1.25
        add_sphere(f"SP{k}", 0.20, loc=(-2.05 + math.cos(a) * 0.14, 1.65 + math.sin(a) * 0.14, 0.54), mat=m_plant)

    setup_studio_world((0.97, 0.94, 0.86), strength=0.34)
    sun_d = bpy.data.lights.new("KSun", type="SUN")
    sun_d.energy = 5.2
    sun_d.color = (1.0, 0.90, 0.70)
    sun_d.angle = math.radians(3.0)
    sun_o = bpy.data.objects.new("KSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48), math.radians(-16), math.radians(-58))
    add_area_light("KTop", (2.2, -3.4, 6.2), (0, 0, 0.7), 340, 5.5, (0.96, 0.98, 1.0))
    add_area_light("KWinL", (lx - 1.0, -0.1, 2.0), (0.4, -0.4, 0.9), 210, 2.4, (1.0, 0.94, 0.80))

    setup_iso_camera(target=(0.10, -0.05, 0.98), ortho_scale=8.65)


def build_aisle_diorama():
    """Bright airy isometric X5 boutique fresh-market aisle diorama (for Memories & Flappy)."""
    m_wall = make_mat("AWall", (0.91, 0.97, 0.92), roughness=0.55)
    m_mint = make_mat("AMint", (0.82, 0.94, 0.84), roughness=0.35, coat=0.25)
    m_oak = make_wood_mat("AOak", (0.88, 0.74, 0.54), (0.78, 0.62, 0.42), scale=4.5, rough=0.36)
    m_oak_d = make_wood_mat("AOakD", (0.64, 0.46, 0.28), (0.54, 0.38, 0.22), scale=6.0, rough=0.40)
    m_x5 = make_mat("AX5", (0.18, 0.62, 0.16), roughness=0.22, coat=0.52)
    m_red = make_mat("ARed", (0.88, 0.06, 0.14), roughness=0.22, coat=0.52)
    m_white = make_mat("AWhite", (0.98, 0.99, 0.98), roughness=0.20, coat=0.48)
    m_sky = make_mat("ASky", (0.86, 0.96, 1.0), roughness=0.1, emission=(0.88, 0.96, 1.0), emission_strength=2.2)
    m_bg = make_mat("ABg", (0.90, 0.96, 0.91), roughness=0.9)

    add_box("AGround", (30, 30, 0.1), loc=(0, 0, -0.56), mat=m_bg, bevel=0.0)
    W, D = 5.6, 5.2
    add_box("ABase", (W + 0.2, D + 0.2, 0.40), loc=(0, 0, -0.22), mat=m_oak_d, bevel=0.07)
    # Isometric checkerboard fresh-market floor tiles (warm cream + soft mint-sage)
    for ix in range(6):
        for iy in range(6):
            tx = -W / 2 + (ix + 0.5) * (W / 6)
            ty = -D / 2 + (iy + 0.5) * (D / 6)
            add_box(f"FT{ix}_{iy}", (W / 6 - 0.025, D / 6 - 0.025, 0.08), loc=(tx, ty, 0.01), mat=m_white if (ix + iy) % 2 == 0 else m_mint, bevel=0.015)

    wall_h, wt = 3.15, 0.22
    lx = -W / 2 - wt / 2 + 0.06
    ry = D / 2 + wt / 2 - 0.06
    add_box("ALWall", (wt, D + 0.16, wall_h), loc=(lx, 0, wall_h / 2), mat=m_wall, bevel=0.03)
    add_box("ARWall", (W + 0.22, wt, wall_h), loc=(0, ry, wall_h / 2), mat=m_wall, bevel=0.03)

    # Bright clerestory skylights along top of left wall
    for k in (-1.2, 0.9):
        add_box(f"Sky{k}", (0.08, 1.55, 0.85), loc=(lx + 0.10, k, 2.25), mat=m_sky, bevel=0.02)
        add_box(f"SkyF{k}", (0.14, 1.68, 0.08), loc=(lx + 0.12, k, 1.80), mat=m_white, bevel=0.015)

    # Open-front fresh produce green & oak display racks along right wall (items clearly visible on shelves!)
    for idx_r, rx in enumerate((-1.45, 0.15, 1.75)):
        # Back panel + left/right uprights (open front!)
        add_box(f"RackBack{idx_r}", (1.32, 0.10, 1.88), loc=(rx, ry - 0.22, 0.96), mat=m_oak, bevel=0.025)
        add_box(f"RackSL{idx_r}", (0.09, 0.68, 1.88), loc=(rx - 0.62, ry - 0.52, 0.96), mat=m_oak, bevel=0.02)
        add_box(f"RackSR{idx_r}", (0.09, 0.68, 1.88), loc=(rx + 0.62, ry - 0.52, 0.96), mat=m_oak, bevel=0.02)
        add_box(f"RackTop{idx_r}", (1.42, 0.82, 0.24), loc=(rx, ry - 0.52, 2.00), mat=m_x5 if idx_r != 1 else m_red, bevel=0.04)
        add_box(f"RackBadge{idx_r}", (0.56, 0.06, 0.13), loc=(rx, ry - 0.93, 2.00), mat=m_white, bevel=0.02)
        for tz in (0.20, 0.80, 1.38):
            add_box(f"RShelf{idx_r}_{tz}", (1.26, 0.72, 0.08), loc=(rx, ry - 0.54, tz), mat=m_white, bevel=0.015)
            for k, cx in enumerate((-0.36, 0.0, 0.36)):
                cols = [(0.98, 0.44, 0.03), (0.14, 0.62, 0.12), (0.98, 0.76, 0.06), (0.08, 0.48, 0.90), (0.90, 0.08, 0.16)]
                cmat = make_mat(f"AM{idx_r}_{tz}_{k}", cols[(idx_r * 3 + k + int(tz * 2)) % len(cols)], roughness=0.22, coat=0.52)
                if (idx_r + k) % 2 == 0:
                    add_sphere(f"RProd{idx_r}_{tz}_{k}", 0.145, loc=(rx + cx, ry - 0.56, tz + 0.18), mat=cmat)
                else:
                    add_box(f"RBox{idx_r}_{tz}_{k}", (0.24, 0.24, 0.30), loc=(rx + cx, ry - 0.56, tz + 0.20), mat=cmat, bevel=0.03)

    # Foreground low isometric display table (clean card/game play deck)
    add_box("PlayDeck", (3.2, 2.15, 0.22), loc=(0.15, -0.78, 0.14), mat=m_oak, bevel=0.04)
    add_box("PlayFelt", (2.96, 1.92, 0.06), loc=(0.15, -0.78, 0.27), mat=m_x5, bevel=0.025)

    setup_studio_world((0.90, 0.97, 0.91), strength=0.35)
    sun_d = bpy.data.lights.new("ASun", type="SUN")
    sun_d.energy = 4.8
    sun_d.color = (1.0, 0.94, 0.80)
    sun_d.angle = math.radians(3.2)
    sun_o = bpy.data.objects.new("ASun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(46), math.radians(-14), math.radians(-55))
    add_area_light("ATop", (2.2, -3.4, 6.2), (0, 0, 0.7), 360, 5.8, (0.94, 0.99, 1.0))

    setup_iso_camera(target=(0.08, -0.05, 0.95), ortho_scale=8.65)


# ==================== RENDER ORCHESTRATION ====================

def render_png(out_path):
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {os.path.basename(out_path)}", flush=True)


def pack_webp_via_py3(py_code):
    subprocess.run(["/usr/bin/python3", "-c", py_code], check=True)


def render_items_atlas():
    items = [
        ("mandarin", build_item_mandarin, 1.92, (0, 0, 0.56)),
        ("milk", build_item_milk, 1.98, (0, 0, 0.62)),
        ("chicken", build_item_chicken, 2.10, (0, 0, 0.36)),
        ("cheese", build_item_cheese, 2.02, (0, 0, 0.42)),
        ("tea", build_item_tea, 1.98, (0, 0, 0.48)),
        ("cake", build_item_cake, 2.06, (0, 0, 0.54)),
        ("gift", build_item_gift, 2.15, (0, 0, 0.56)),
        ("apple", build_item_apple, 1.92, (0, 0, 0.56)),
        ("salad", build_item_salad, 2.02, (0, 0, 0.48)),
        ("bad", build_item_bad, 2.05, (0, 0, 0.54)),
        ("magnet", build_item_magnet, 2.05, (0, 0, 0.66)),
        ("chizhik", build_item_chizhik, 2.02, (0, 0, 0.56)),
    ]
    cell = 256
    paths = []
    for idx, (name, builder, scale, target) in enumerate(items):
        clear_scene()
        configure_render(cell, cell, samples=28, transparent=True, exposure=-0.10)
        setup_sprite_lighting()
        builder()
        setup_iso_camera(target=target, ortho_scale=scale)
        p = os.path.join(TMP_DIR, f"item_{name}.png")
        render_png(p)
        paths.append(p)
    out_webp = os.path.join(OUT_DIR, "x5-iso-items.webp")
    pack_webp_via_py3(
        f"""
import os
from PIL import Image
paths = {paths!r}
cell = {cell}
atlas = Image.new("RGBA", (cell * 4, cell * 3), (0, 0, 0, 0))
for idx, p in enumerate(paths):
    im = Image.open(p).convert("RGBA")
    atlas.paste(im, ((idx % 4) * cell, (idx // 4) * cell))
atlas.save({out_webp!r}, "WEBP", quality=86, method=6)
print("Saved", {out_webp!r}, f"{{os.path.getsize({out_webp!r}) / 1024:.1f}} KB")
"""
    )


def render_basket_atlas():
    specs = [
        ("green_back", False, "back"),
        ("green_front", False, "front"),
        ("mag_back", True, "back"),
        ("mag_front", True, "front"),
    ]
    cell = 256
    paths = []
    for idx, (name, mag, layer) in enumerate(specs):
        clear_scene()
        configure_render(cell, cell, samples=28, transparent=True, exposure=-0.12)
        setup_sprite_lighting()
        build_basket(magnet_mode=mag, layer=layer)
        setup_iso_camera(target=(0, 0, 0.52), ortho_scale=2.55)
        p = os.path.join(TMP_DIR, f"basket_{name}.png")
        render_png(p)
        paths.append(p)
    out_webp = os.path.join(OUT_DIR, "x5-iso-basket.webp")
    pack_webp_via_py3(
        f"""
import os
from PIL import Image
paths = {paths!r}
cell = {cell}
atlas = Image.new("RGBA", (cell * 2, cell * 2), (0, 0, 0, 0))
for idx, p in enumerate(paths):
    im = Image.open(p).convert("RGBA")
    atlas.paste(im, ((idx % 2) * cell, (idx // 2) * cell))
atlas.save({out_webp!r}, "WEBP", quality=86, method=6)
print("Saved", {out_webp!r}, f"{{os.path.getsize({out_webp!r}) / 1024:.1f}} KB")
"""
    )


def render_dioramas():
    jobs = [
        ("diorama-shop.webp", 760, 960, 36, lambda: build_shop_diorama(card_mode=False), 82),
        ("diorama-shop-card.webp", 640, 360, 36, lambda: build_shop_diorama(card_mode=True), 82),
        ("diorama-kitchen.webp", 640, 360, 36, build_kitchen_diorama, 82),
        ("diorama-aisle.webp", 640, 360, 36, build_aisle_diorama, 82),
    ]
    for fname, w, h, samples, builder, q in jobs:
        clear_scene()
        configure_render(w, h, samples=samples, transparent=False, exposure=-0.12)
        builder()
        p = os.path.join(TMP_DIR, fname + ".png")
        render_png(p)
        out_webp = os.path.join(OUT_DIR, fname)
        pack_webp_via_py3(
            f"""
import os
from PIL import Image
im = Image.open({p!r}).convert("RGB")
im.save({out_webp!r}, "WEBP", quality={q}, method=6)
print("Saved", {out_webp!r}, f"{{os.path.getsize({out_webp!r}) / 1024:.1f}} KB")
"""
        )


if __name__ == "__main__":
    mode = sys.argv[-1] if len(sys.argv) > 1 else "all"
    if mode in ("all", "items"):
        render_items_atlas()
    if mode in ("all", "basket"):
        render_basket_atlas()
    if mode in ("all", "dioramas"):
        render_dioramas()
    print("ALL_ISO_RENDERS_DONE")
