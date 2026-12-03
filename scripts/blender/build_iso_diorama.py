#!/usr/bin/env python3
"""Build and Cycles-render X5 Isometric Diorama WebP sprites and stages (v2 Review Upgrade).

Outputs (100% procedural original Blender 5.3 meshes + Filmic Drinkit-style studio shaders):
  - public/assets/iso/x5-iso-items.webp      (1024x1024 RGBA, 4x4 grid of 256x256 items + brand medallions)
  - public/assets/iso/x5-iso-basket.webp     (512x512 RGBA, 2x2 grid: green/magnet back+front seamless shell)
  - public/assets/iso/diorama-shop.webp      (760x960 RGB, Basket full-game isometric stage)
  - public/assets/iso/diorama-shop-card.webp (640x360 RGB, Basket floating card diorama)
  - public/assets/iso/diorama-match3.webp    (640x360 RGB, Match-3 warm confectionery table diorama)
  - public/assets/iso/diorama-kitchen.webp   (640x360 RGB, Certificate golden-hour holiday dining diorama)
  - public/assets/iso/diorama-velvet.webp    (640x360 RGB, Memories emerald velvet lounge diorama)
  - public/assets/iso/diorama-aisle.webp     (640x360 RGB, Flappy bright sky-lit X5 market aisle diorama)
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
TMP_DIR = tempfile.mkdtemp(prefix="x5_iso_v2_")
os.makedirs(OUT_DIR, exist_ok=True)

# True isometric camera orientation (54.736 deg pitch, 45 deg yaw)
ISO_PITCH = math.radians(54.736)
ISO_YAW = math.radians(45.0)
CAM_ROT_M = Euler((ISO_PITCH, 0.0, ISO_YAW), "XYZ").to_matrix()
CAM_FWD = (CAM_ROT_M @ Vector((0, 0, 1))).normalized()
CAM_RIGHT = (CAM_ROT_M @ Vector((1, 0, 0))).normalized()
CAM_UP = (CAM_ROT_M @ Vector((0, 1, 0))).normalized()


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf(bsdf, name, val):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = val


def make_mat(
    name,
    color,
    roughness=0.28,
    metallic=0.0,
    coat=0.24,
    coat_rough=0.12,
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
    set_bsdf(bsdf, "Specular IOR Level", 0.58)
    if sss > 0:
        set_bsdf(bsdf, "Subsurface Weight", sss)
        set_bsdf(bsdf, "Subsurface Scale", 0.09)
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


def make_gradient_mat(name, c_bot, c_top, z_min=0.0, z_max=1.0, roughness=0.22, coat=0.65, sss=0.2):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = z_min
    mr.inputs["From Max"].default_value = z_max
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*c_bot, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (*c_top, 1.0)
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    set_bsdf(bsdf, "Roughness", roughness)
    set_bsdf(bsdf, "Coat Weight", coat)
    set_bsdf(bsdf, "Coat Roughness", 0.12)
    set_bsdf(bsdf, "Subsurface Weight", sss)
    set_bsdf(bsdf, "Subsurface Scale", 0.08)
    return mat


def make_wood_mat(name, c1=(0.82, 0.63, 0.42), c2=(0.68, 0.48, 0.28), scale=8.0, rough=0.38):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale * 0.16, scale)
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
    set_bsdf(bsdf, "Coat Weight", 0.16)
    set_bsdf(bsdf, "Coat Roughness", 0.20)
    return mat


def configure_render(res_x, res_y, samples=28, transparent=True, exposure=0.0):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.028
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


def setup_studio_world(bg_color=(0.95, 0.97, 0.93), strength=0.60):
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
    setup_studio_world((0.96, 0.98, 0.95), strength=0.58)
    # Warm sunlit Drinkit key from upper-left-front
    add_area_light("Key", (-2.6, -4.4, 5.2), (0, 0, 0.35), 290, 3.6, (1.0, 0.95, 0.86))
    # Crisp sky fill from right
    add_area_light("Fill", (4.8, -1.6, 2.8), (0, 0, 0.3), 120, 4.4, (0.86, 0.95, 1.0))
    # Strong Drinkit studio rim highlight from back-top so edges pop!
    add_area_light("Rim", (-2.2, 4.5, 4.6), (0, 0, 0.4), 240, 2.5, (1.0, 0.99, 0.95))
    # Soft warm bounce from bottom
    add_area_light("Bounce", (0.5, -2.5, -2.8), (0, 0, 0.2), 55, 5.0, (0.98, 0.96, 0.90))


def setup_iso_camera(target=(0, 0, 0.35), ortho_scale=2.25, pitch=ISO_PITCH, yaw=ISO_YAW, dist=14.0):
    cd = bpy.data.cameras.new("IsoCam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    cd.clip_start = 0.1
    cd.clip_end = 100.0
    co = bpy.data.objects.new("IsoCam", cd)
    bpy.context.collection.objects.link(co)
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
    return add_sphere(name, 1.0, loc=loc, scale=scale, rot=rot, mat=mat, seg=24, ring=12)


def add_3d_text(name, body_str, size, depth, loc, rot_mat, mat, bevel=0.008):
    bpy.ops.object.text_add(location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.body = body_str
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.extrude = depth
    obj.data.bevel_depth = bevel
    obj.data.bevel_resolution = 3
    obj.rotation_euler = rot_mat.to_euler()
    obj.data.materials.append(mat)
    return obj


# ==================== 16 DRINKIT-TIER ISOMETRIC 3D ITEM MODELS ====================

def build_item_mandarin():
    m_orange = make_gradient_mat("OrangePeel", (0.88, 0.14, 0.005), (0.99, 0.32, 0.01), 0.05, 0.92, roughness=0.24, coat=0.56, sss=0.34)
    # Add fine citrus bump
    nt = m_orange.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 34.0
    noise.inputs["Detail"].default_value = 4.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    m_leaf = make_mat("Leaf", (0.11, 0.58, 0.08), roughness=0.22, coat=0.45, sss=0.22)
    m_stem = make_mat("Stem", (0.28, 0.15, 0.06), roughness=0.60, coat=0.08)

    body = add_sphere("Mandarin", 0.58, loc=(0, 0, 0.48), scale=(1.06, 1.06, 0.84), mat=m_orange, seg=48, ring=26)
    for v in body.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if v.co.z > 0.30 and r < 0.26:
            v.co.z -= 0.085 * (1.0 - r / 0.26)
        ang = math.atan2(v.co.y, v.co.x)
        v.co.x *= 1.0 + 0.018 * math.cos(10 * ang)
        v.co.y *= 1.0 + 0.018 * math.cos(10 * ang)
    body.data.update()

    add_cyl("Calyx", 0.12, 0.045, loc=(0, 0, 0.90), mat=m_leaf, verts=12, bevel=0.012)
    add_cyl("Stem", 0.040, 0.24, loc=(0.03, 0.02, 1.03), rot=(0.18, 0.25, 0.3), mat=m_stem, verts=16, bevel=0.012)
    add_leaf("Leaf1", (0.31, -0.09, 1.05), (0.36, -0.32, -0.32), (0.35, 0.16, 0.04), mat=m_leaf)
    add_leaf("Leaf2", (-0.21, 0.16, 1.02), (-0.28, 0.34, 0.65), (0.24, 0.12, 0.035), mat=m_leaf)


def build_item_milk():
    m_white = make_mat("MilkWhite", (0.97, 0.99, 1.0), roughness=0.18, coat=0.55)
    m_blue = make_mat("MilkBlue", (0.04, 0.44, 0.90), roughness=0.20, coat=0.52)
    m_sky = make_mat("MilkSky", (0.28, 0.74, 0.99), roughness=0.22, coat=0.45)
    m_cap = make_mat("MilkCap", (0.03, 0.35, 0.82), roughness=0.16, coat=0.65)

    add_box("CartonBody", (0.68, 0.68, 0.84), loc=(0, 0, 0.42), mat=m_white, bevel=0.06)
    add_box("BlueBand", (0.71, 0.71, 0.36), loc=(0, 0, 0.46), mat=m_blue, bevel=0.035)
    add_box("SkyStripe", (0.72, 0.72, 0.09), loc=(0, 0, 0.68), mat=m_sky, bevel=0.018)
    add_sphere("DropF", 0.12, loc=(0, -0.36, 0.46), scale=(0.95, 0.32, 1.28), mat=m_white)
    add_sphere("DropR", 0.12, loc=(0.36, 0, 0.46), scale=(0.32, 0.95, 1.28), mat=m_white)

    bm = bmesh.new()
    v1 = bm.verts.new((-0.34, -0.34, 0.83))
    v2 = bm.verts.new((0.34, -0.34, 0.83))
    v3 = bm.verts.new((0.34, 0.34, 0.83))
    v4 = bm.verts.new((-0.34, 0.34, 0.83))
    v5 = bm.verts.new((-0.32, 0.0, 1.15))
    v6 = bm.verts.new((0.32, 0.0, 1.15))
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
    add_box("TopFin", (0.64, 0.058, 0.14), loc=(0, 0, 1.18), mat=m_white, bevel=0.016)
    add_cyl("Cap", 0.12, 0.11, loc=(0.08, -0.18, 1.02), rot=(0.72, 0, 0), mat=m_cap, verts=28, bevel=0.025)


def build_item_chicken():
    # Compact, juicy, appetizing roasted chicken leg — NO oversized UFO plate!
    m_glaze = make_gradient_mat("RoastGlaze", (0.64, 0.22, 0.02), (0.90, 0.42, 0.06), 0.15, 0.82, roughness=0.20, coat=0.72, sss=0.16)
    m_bone = make_mat("BoneCream", (0.98, 0.94, 0.86), roughness=0.35, coat=0.18)
    m_cuff = make_mat("PaperCuff", (0.99, 0.99, 0.97), roughness=0.45, coat=0.1)
    m_herb = make_mat("HerbGreen", (0.14, 0.58, 0.10), roughness=0.28, coat=0.3)

    # Plump angled drumstick floating cleanly in 3D space
    add_sphere("Meat", 0.46, loc=(0.14, 0.08, 0.48), scale=(1.26, 0.92, 0.90), rot=(0.14, -0.25, 0.55), mat=m_glaze, seg=44, ring=26)
    add_cyl("LegTaper", 0.19, 0.44, loc=(-0.20, -0.14, 0.38), rot=(0.22, 1.28, 0.55), mat=m_glaze, verts=32, bevel=0.05)
    add_cyl("PaperCuff", 0.135, 0.16, loc=(-0.38, -0.26, 0.32), rot=(0.18, 1.32, 0.55), mat=m_cuff, verts=24, bevel=0.02)
    add_cyl("BoneShaft", 0.082, 0.34, loc=(-0.48, -0.34, 0.29), rot=(0.16, 1.35, 0.55), mat=m_bone, verts=24, bevel=0.02)
    add_sphere("Knuckle1", 0.105, loc=(-0.62, -0.40, 0.32), mat=m_bone)
    add_sphere("Knuckle2", 0.105, loc=(-0.58, -0.47, 0.24), mat=m_bone)
    add_leaf("Herb1", (0.18, -0.14, 0.82), (0.3, -0.2, 0.4), (0.20, 0.10, 0.03), mat=m_herb)
    add_leaf("Herb2", (0.04, -0.02, 0.84), (-0.2, 0.3, -0.5), (0.16, 0.09, 0.03), mat=m_herb)


def build_item_cheese():
    m_cheese = make_gradient_mat("Cheese", (0.94, 0.56, 0.01), (1.0, 0.78, 0.08), 0.12, 0.72, roughness=0.26, coat=0.35, sss=0.30)
    m_hole = make_mat("CheeseHole", (0.74, 0.35, 0.01), roughness=0.40, coat=0.15)

    bm = bmesh.new()
    h = 0.58
    pts = [(-0.56, -0.46), (0.62, -0.30), (0.10, 0.60)]
    bot = [bm.verts.new((x, y, 0.14)) for x, y in pts]
    top = [bm.verts.new((x, y, 0.14 + h)) for x, y in pts]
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

    holes_spec = [
        ((0.02, -0.38, 0.38), 0.135),
        ((0.31, -0.34, 0.51), 0.098),
        ((-0.24, -0.40, 0.49), 0.088),
        ((0.12, -0.04, 0.72), 0.13),
        ((-0.14, -0.18, 0.72), 0.092),
        ((0.28, -0.14, 0.71), 0.082),
    ]
    for idx, (hloc, hrad) in enumerate(holes_spec):
        hs = add_sphere(f"HoleCut{idx}", hrad, loc=hloc, mat=m_hole, seg=24, ring=16)
        mod = wedge.modifiers.new(f"Bool{idx}", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = hs
        bpy.context.view_layer.objects.active = wedge
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(hs, do_unlink=True)
    bev = wedge.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.024
    bev.segments = 2
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(40)


def build_item_tea():
    # Compact Drinkit-style glossy ceramic X5 mug + amber tea + floating 3D steam puffs! (NO giant plate!)
    m_mug = make_gradient_mat("X5MugGreen", (0.07, 0.46, 0.07), (0.20, 0.68, 0.16), 0.10, 0.90, roughness=0.14, coat=0.80, sss=0.05)
    m_inner = make_mat("MugCream", (0.99, 0.98, 0.94), roughness=0.14, coat=0.68)
    m_tea = make_mat("AmberTea", (0.68, 0.22, 0.01), roughness=0.05, coat=0.95)
    m_mint = make_mat("Mint", (0.16, 0.74, 0.12), roughness=0.22, coat=0.40, sss=0.22)
    m_steam = make_mat("SteamPuff", (1.0, 1.0, 1.0), roughness=0.35, coat=0.3, sss=0.45, emission=(0.95, 0.99, 0.95), emission_strength=0.15)
    m_red = make_mat("MugX5Red", (0.90, 0.05, 0.12), roughness=0.16, coat=0.65)

    add_cyl("MugBody", 0.46, 0.74, loc=(0, 0, 0.44), mat=m_mug, verts=48, bevel=0.07)
    add_torus("MugRim", 0.425, 0.052, loc=(0, 0, 0.81), mat=m_inner)
    add_cyl("TeaSurface", 0.395, 0.04, loc=(0, 0, 0.815), mat=m_tea, verts=40, bevel=0.01)
    add_torus("MugHandle", 0.22, 0.068, loc=(0.44, -0.05, 0.46), rot=(math.radians(90), 0, -0.15), mat=m_mug, scale=(0.95, 1.0, 1.15))
    add_leaf("Mint1", (0.11, -0.06, 0.86), (0.14, -0.16, 0.5), (0.16, 0.09, 0.025), mat=m_mint)
    add_leaf("Mint2", (-0.09, 0.07, 0.86), (-0.12, 0.15, -0.7), (0.14, 0.08, 0.025), mat=m_mint)
    # Embossed white medallion + red X5 mark facing isometric camera
    add_cyl("Badge", 0.175, 0.045, loc=(0.14, -0.43, 0.44), rot=(math.radians(90), 0, 0.32), mat=m_inner, verts=32, bevel=0.018)
    add_sphere("BadgeHeart", 0.075, loc=(0.155, -0.455, 0.44), scale=(1.0, 0.5, 1.0), mat=m_red)
    # Cute Drinkit-style 3D cream-white rising steam puffs!
    add_sphere("Steam1", 0.095, loc=(-0.10, 0.02, 1.04), mat=m_steam)
    add_sphere("Steam2", 0.125, loc=(0.04, -0.03, 1.18), mat=m_steam)
    add_sphere("Steam3", 0.075, loc=(-0.05, 0.04, 1.32), mat=m_steam)


def build_item_cake():
    # Compact plump holiday cake on tight gold foil base (no giant plate)
    m_sponge = make_mat("Sponge", (0.96, 0.74, 0.36), roughness=0.48, coat=0.08, sss=0.22)
    m_cream = make_mat("Cream", (0.99, 0.98, 0.94), roughness=0.22, coat=0.45, sss=0.26)
    m_jam = make_mat("BerryJam", (0.86, 0.05, 0.16), roughness=0.14, coat=0.80)
    m_berry = make_mat("Strawberry", (0.90, 0.04, 0.08), roughness=0.14, coat=0.85, sss=0.22)
    m_gold = make_mat("CakeFoil", (0.96, 0.74, 0.16), roughness=0.22, metallic=0.45, coat=0.55)
    m_leaf = make_mat("BerryLeaf", (0.14, 0.60, 0.10), roughness=0.24, coat=0.35)

    add_cyl("FoilBase", 0.56, 0.05, loc=(0, 0, 0.08), mat=m_gold, verts=44, bevel=0.02)
    add_cyl("Layer1", 0.50, 0.25, loc=(0, 0, 0.23), mat=m_sponge, verts=44, bevel=0.035)
    add_cyl("JamBand", 0.515, 0.10, loc=(0, 0, 0.39), mat=m_jam, verts=44, bevel=0.03)
    add_cyl("Layer2", 0.50, 0.25, loc=(0, 0, 0.55), mat=m_sponge, verts=44, bevel=0.035)
    add_cyl("FrostTop", 0.52, 0.15, loc=(0, 0, 0.71), mat=m_cream, verts=44, bevel=0.065)
    for k in range(8):
        a = k * math.pi * 2 / 8
        add_sphere(f"Dollop{k}", 0.115, loc=(math.cos(a) * 0.38, math.sin(a) * 0.38, 0.81), scale=(1.0, 1.0, 0.88), mat=m_cream)
    add_sphere("Berry", 0.21, loc=(0, 0, 0.95), scale=(0.95, 0.95, 1.18), mat=m_berry, seg=36, ring=22)
    add_leaf("BLeaf1", (0.15, -0.05, 1.12), (0.3, -0.35, -0.2), (0.15, 0.075, 0.025), mat=m_leaf)
    add_leaf("BLeaf2", (-0.13, 0.09, 1.11), (-0.25, 0.3, 0.6), (0.14, 0.07, 0.025), mat=m_leaf)


def build_item_gift():
    m_box = make_mat("GiftRed", (0.88, 0.05, 0.16), roughness=0.22, coat=0.52)
    m_lid = make_mat("GiftLid", (0.95, 0.10, 0.22), roughness=0.20, coat=0.58)
    m_gold = make_mat("GoldRibbon", (0.99, 0.74, 0.08), roughness=0.18, metallic=0.40, coat=0.68)

    add_box("BoxBase", (0.76, 0.76, 0.64), loc=(0, 0, 0.36), mat=m_box, bevel=0.06)
    add_box("BoxLid", (0.84, 0.84, 0.20), loc=(0, 0, 0.72), mat=m_lid, bevel=0.05)
    add_box("RibX", (0.87, 0.16, 0.84), loc=(0, 0, 0.44), mat=m_gold, bevel=0.02)
    add_box("RibY", (0.16, 0.87, 0.84), loc=(0, 0, 0.44), mat=m_gold, bevel=0.02)
    add_torus("Bow1", 0.17, 0.06, loc=(-0.18, 0, 0.93), rot=(0.2, 0.55, 0), mat=m_gold, scale=(1.2, 0.85, 0.85))
    add_torus("Bow2", 0.17, 0.06, loc=(0.18, 0, 0.93), rot=(0.2, -0.55, 0), mat=m_gold, scale=(1.2, 0.85, 0.85))
    add_torus("Bow3", 0.15, 0.054, loc=(0, 0.16, 0.92), rot=(-0.5, 0.1, math.radians(90)), mat=m_gold, scale=(1.1, 0.8, 0.8))
    add_torus("Bow4", 0.15, 0.054, loc=(0, -0.16, 0.92), rot=(0.5, 0.1, math.radians(90)), mat=m_gold, scale=(1.1, 0.8, 0.8))
    add_sphere("BowKnot", 0.115, loc=(0, 0, 0.88), mat=m_gold)


def build_item_apple():
    # Unmistakable orchard apple silhouette (wider shoulders, tapered base, deep cavity) + rich emerald-lime gradient
    m_apple = make_gradient_mat("AppleGreen", (0.14, 0.55, 0.04), (0.48, 0.86, 0.10), 0.05, 0.95, roughness=0.14, coat=0.82, sss=0.24)
    m_leaf = make_mat("AppLeaf", (0.10, 0.50, 0.07), roughness=0.22, coat=0.45)
    m_stem = make_mat("AppStem", (0.30, 0.16, 0.06), roughness=0.60)

    body = add_sphere("Apple", 0.56, loc=(0, 0, 0.52), scale=(1.04, 1.04, 1.00), mat=m_apple, seg=48, ring=28)
    for v in body.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        # Taper bottom strongly into classic apple base, bulge shoulders
        if v.co.z < 0.45:
            t = max(0.0, (0.45 - v.co.z) / 0.55)
            v.co.x *= 1.0 - 0.28 * (t ** 1.1)
            v.co.y *= 1.0 - 0.28 * (t ** 1.1)
        if v.co.z > 0.36 and r < 0.36:
            v.co.z -= 0.22 * ((1.0 - r / 0.36) ** 1.5)
        # Subtle 5-lobe crown
        if v.co.z > 0.42:
            ang = math.atan2(v.co.y, v.co.x)
            v.co.z += 0.03 * math.cos(5 * ang) * (r / 0.55)
    body.data.update()

    add_cyl("Stem", 0.038, 0.32, loc=(0.04, -0.02, 1.02), rot=(-0.22, 0.32, 0.25), mat=m_stem, verts=16, bevel=0.012)
    add_leaf("Leaf", (0.28, -0.09, 1.06), (0.32, -0.35, -0.3), (0.32, 0.15, 0.036), mat=m_leaf)


def build_item_salad():
    m_bowl = make_mat("BowlCream", (0.97, 0.98, 0.95), roughness=0.14, coat=0.70)
    m_trim = make_mat("BowlGreen", (0.16, 0.62, 0.14), roughness=0.18, coat=0.58)
    m_oliv = make_mat("Olivier", (0.96, 0.91, 0.72), roughness=0.38, sss=0.24, bump_scale=20.0, bump_strength=0.16)
    m_pea = make_mat("Pea", (0.18, 0.68, 0.10), roughness=0.18, coat=0.62)
    m_carrot = make_mat("Carrot", (0.96, 0.36, 0.04), roughness=0.26, coat=0.35)
    m_egg = make_mat("Egg", (0.98, 0.80, 0.14), roughness=0.32, coat=0.22)

    bowl = add_sphere("Bowl", 0.58, loc=(0, 0, 0.54), scale=(1.06, 1.06, 0.82), mat=m_bowl, seg=44, ring=24)
    for v in bowl.data.vertices:
        if v.co.z > 0.54:
            v.co.z = 0.54
    bowl.data.update()
    add_torus("BowlTrim", 0.58, 0.048, loc=(0, 0, 0.53), mat=m_trim)
    add_sphere("Mound", 0.50, loc=(0, 0, 0.52), scale=(1.0, 1.0, 0.58), mat=m_oliv, seg=36, ring=20)
    for i, p in enumerate([(-0.22, -0.14, 0.75), (0.18, -0.18, 0.74), (0.04, 0.22, 0.75), (-0.18, 0.16, 0.75), (0.24, 0.08, 0.73), (-0.02, -0.26, 0.71)]):
        add_sphere(f"Pea{i}", 0.075, loc=p, mat=m_pea)
    for i, c in enumerate([(0.08, -0.02, 0.79), (-0.16, -0.02, 0.78), (0.16, 0.14, 0.76), (-0.08, 0.12, 0.79)]):
        add_box(f"Carrot{i}", (0.115, 0.115, 0.095), loc=c, rot=(0.2, 0.3, i * 0.8), mat=m_carrot, bevel=0.022)
    add_box("EggCube", (0.125, 0.125, 0.095), loc=(0.02, -0.14, 0.79), rot=(0.1, 0.2, 0.4), mat=m_egg, bevel=0.022)
    add_leaf("Dill1", (0.0, 0.02, 0.85), (0.25, -0.2, 0.4), (0.19, 0.085, 0.025), mat=m_pea)


def build_item_bad():
    m_core = make_mat("BadCore", (0.88, 0.02, 0.07), roughness=0.16, coat=0.82, sss=0.12, emission=(0.38, 0.01, 0.03), emission_strength=0.18)
    m_tip = make_mat("BadTip", (1.0, 0.30, 0.38), roughness=0.14, coat=0.85)
    m_x = make_mat("BadWhiteX", (1.0, 1.0, 1.0), roughness=0.12, coat=0.60, emission=(1.0, 0.96, 0.96), emission_strength=0.45)

    center = Vector((0, 0, 0.54))
    add_sphere("BadCore", 0.45, loc=center, mat=m_core, seg=42, ring=24)
    dirs = [
        (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
        (-0.75, 0.75, 0.55), (0.75, 0.75, 0.55), (-0.75, -0.75, 0.55),
        (0.75, 0.75, -0.55), (-0.75, 0.75, -0.55), (-0.75, -0.75, -0.55),
    ]
    for i, d in enumerate(dirs):
        v = Vector(d).normalized()
        q = v.to_track_quat("Z", "Y").to_euler()
        add_cyl(f"Spike{i}", 0.058, 0.25, loc=center + v * 0.49, rot=q, mat=m_core, verts=16, bevel=0.015)
        add_sphere(f"Knob{i}", 0.095, loc=center + v * 0.62, mat=m_tip, seg=18, ring=12)

    x_pos = center + CAM_FWD * 0.46
    for sign in (-1, 1):
        bar = add_box(f"WarnX{sign}", (0.38, 0.11, 0.075), loc=(0, 0, 0), mat=m_x, bevel=0.022)
        m_rot = CAM_ROT_M @ Euler((0, 0, sign * math.radians(45)), "XYZ").to_matrix()
        bar.rotation_euler = m_rot.to_euler()
        bar.location = x_pos


def build_item_magnet():
    m_mag = make_mat("MagIndigo", (0.22, 0.24, 0.92), roughness=0.16, coat=0.78, emission=(0.14, 0.18, 0.88), emission_strength=0.18)
    m_tip = make_mat("MagChrome", (0.90, 0.94, 0.99), roughness=0.14, metallic=0.85, coat=0.55)
    m_glow = make_mat("MagCyan", (0.25, 0.90, 1.0), roughness=0.10, emission=(0.35, 0.94, 1.0), emission_strength=1.8)

    bm = bmesh.new()
    segs = 28
    r_in, r_out, half_t = 0.22, 0.46, 0.14
    ring_verts = []
    for i in range(segs + 1):
        ang = math.pi + (i / segs) * math.pi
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

    rot_m = Euler((0.18, 0.0, math.radians(32)), "XYZ").to_matrix()
    for sx in (-0.34, 0.34):
        add_box(f"Arm{sx}", (0.24, 0.28, 0.38), loc=rot_m @ Vector((sx, 0, 0.74)), rot=(0.18, 0.0, math.radians(32)), mat=m_mag, bevel=0.03)
        add_box(f"Tip{sx}", (0.245, 0.285, 0.18), loc=rot_m @ Vector((sx, 0, 1.00)), rot=(0.18, 0.0, math.radians(32)), mat=m_tip, bevel=0.03)
    add_sphere("Spark", 0.08, loc=rot_m @ Vector((0, 0, 1.04)), scale=(1.7, 0.65, 0.65), rot=(0.18, 0, math.radians(32)), mat=m_glow)


def build_item_chizhik():
    # Crisp 3D Chizhik coin medallion facing camera with real 3D "x1.1" text & sculpted chick!
    m_gold = make_mat("ChizhikGold", (0.99, 0.74, 0.06), roughness=0.18, metallic=0.45, coat=0.72)
    m_face = make_mat("ChizhikFace", (1.0, 0.88, 0.30), roughness=0.22, coat=0.55)
    m_yellow = make_mat("ChizhikYellow", (1.0, 0.84, 0.12), roughness=0.22, coat=0.50, sss=0.15)
    m_beak = make_mat("ChizhikBeak", (0.98, 0.38, 0.04), roughness=0.22, coat=0.45)
    m_dark = make_mat("ChizhikInk", (0.10, 0.10, 0.12), roughness=0.20, coat=0.55)

    center = Vector((0, 0, 0.56))
    coin_rot = CAM_ROT_M @ Euler((math.radians(-6), math.radians(6), 0), "XYZ").to_matrix()
    nrm = (coin_rot @ Vector((0, 0, 1))).normalized()
    up_v = (coin_rot @ Vector((0, 1, 0))).normalized()
    rt_v = (coin_rot @ Vector((1, 0, 0))).normalized()

    add_cyl("CoinBase", 0.58, 0.16, loc=center, rot=coin_rot.to_euler(), mat=m_gold, verts=48, bevel=0.04)
    add_cyl("CoinInset", 0.49, 0.04, loc=center + nrm * 0.072, rot=coin_rot.to_euler(), mat=m_face, verts=48, bevel=0.012)
    add_torus("CoinRim", 0.55, 0.058, loc=center + nrm * 0.04, rot=coin_rot.to_euler(), mat=m_gold)

    c0 = center + nrm * 0.11
    add_sphere("BirdHead", 0.21, loc=c0 + up_v * 0.12, mat=m_yellow)
    add_sphere("BirdEyeL", 0.038, loc=c0 + up_v * 0.16 - rt_v * 0.078 + nrm * 0.18, mat=m_dark)
    add_sphere("BirdEyeR", 0.038, loc=c0 + up_v * 0.16 + rt_v * 0.078 + nrm * 0.18, mat=m_dark)
    add_sphere("BirdBeak", 0.058, loc=c0 + up_v * 0.09 + nrm * 0.20, scale=(1.1, 0.7, 1.15), mat=m_beak)
    add_3d_text("ChizhikTxt", "×1.1", 0.26, 0.025, c0 - up_v * 0.22 + nrm * 0.02, coin_rot, m_dark, bevel=0.008)


def build_item_badge5ka():
    # Glossy crimson 3D Pyaterochka apple-sphere medallion with raised white "5" & green leaf!
    m_red = make_gradient_mat("Red5ka", (0.78, 0.02, 0.06), (0.98, 0.14, 0.18), 0.05, 1.0, roughness=0.14, coat=0.82, sss=0.14)
    m_white = make_mat("W5ka", (1.0, 1.0, 1.0), roughness=0.14, coat=0.55)
    m_leaf = make_mat("L5ka", (0.18, 0.72, 0.14), roughness=0.20, coat=0.45)

    center = Vector((0, 0, 0.54))
    add_cyl("Medallion", 0.56, 0.24, loc=center, rot=CAM_ROT_M.to_euler(), mat=m_red, verts=48, bevel=0.09)
    add_torus("MedRim", 0.52, 0.06, loc=center + CAM_FWD * 0.06, rot=CAM_ROT_M.to_euler(), mat=m_white)
    add_3d_text("Num5", "5", 0.62, 0.04, center + CAM_FWD * 0.13, CAM_ROT_M, m_white, bevel=0.012)
    add_leaf("Leaf5", center + CAM_UP * 0.56 + CAM_RIGHT * 0.14, (0.3, -0.35, -0.2), (0.26, 0.13, 0.04), mat=m_leaf)


def build_item_badge_perek():
    # Glossy emerald Perekrestok clover medallion!
    m_green = make_gradient_mat("PerekGreen", (0.04, 0.44, 0.12), (0.22, 0.78, 0.24), 0.05, 1.0, roughness=0.14, coat=0.82, sss=0.14)
    m_white = make_mat("PerekW", (1.0, 1.0, 1.0), roughness=0.14, coat=0.6)

    center = Vector((0, 0, 0.54))
    add_cyl("PerekBase", 0.56, 0.24, loc=center, rot=CAM_ROT_M.to_euler(), mat=m_green, verts=48, bevel=0.09)
    add_torus("PerekRim", 0.52, 0.055, loc=center + CAM_FWD * 0.06, rot=CAM_ROT_M.to_euler(), mat=m_white)
    for k in range(4):
        a = k * math.pi / 2
        off = CAM_RIGHT * math.cos(a) * 0.19 + CAM_UP * math.sin(a) * 0.19
        add_sphere(f"Clover{k}", 0.14, loc=center + CAM_FWD * 0.13 + off, scale=(0.95, 0.95, 0.55), rot=CAM_ROT_M.to_euler(), mat=m_white)


def build_item_badge_fund():
    # Warm turquoise-teal «Выручаем» heart medallion!
    m_teal = make_gradient_mat("FundTeal", (0.04, 0.52, 0.40), (0.14, 0.80, 0.64), 0.05, 1.0, roughness=0.14, coat=0.82, sss=0.14)
    m_white = make_mat("FundW", (1.0, 1.0, 1.0), roughness=0.14, coat=0.6)

    center = Vector((0, 0, 0.54))
    add_cyl("FundBase", 0.56, 0.24, loc=center, rot=CAM_ROT_M.to_euler(), mat=m_teal, verts=48, bevel=0.09)
    add_torus("FundRim", 0.52, 0.055, loc=center + CAM_FWD * 0.06, rot=CAM_ROT_M.to_euler(), mat=m_white)
    # Sculpted 3D heart on face
    p_base = center + CAM_FWD * 0.13
    add_sphere("HL", 0.15, loc=p_base - CAM_RIGHT * 0.11 + CAM_UP * 0.07, scale=(1, 1, 0.65), rot=CAM_ROT_M.to_euler(), mat=m_white)
    add_sphere("HR", 0.15, loc=p_base + CAM_RIGHT * 0.11 + CAM_UP * 0.07, scale=(1, 1, 0.65), rot=CAM_ROT_M.to_euler(), mat=m_white)
    add_box("HB", (0.24, 0.24, 0.12), loc=p_base - CAM_UP * 0.03, rot=(CAM_ROT_M @ Euler((0, 0, math.radians(45)), "XYZ").to_matrix()).to_euler(), mat=m_white, bevel=0.03)


def build_item_special_gold():
    # Radiant golden X5 Star-Crate medallion for Match-3 5-in-row firework!
    m_gold = make_mat("SpecGold", (0.99, 0.72, 0.06), roughness=0.14, metallic=0.55, coat=0.80, emission=(0.45, 0.28, 0.02), emission_strength=0.18)
    m_white = make_mat("SpecW", (1.0, 0.99, 0.95), roughness=0.14, coat=0.65)
    m_red = make_mat("SpecR", (0.90, 0.05, 0.12), roughness=0.16, coat=0.65)

    center = Vector((0, 0, 0.54))
    add_cyl("SpecBase", 0.58, 0.24, loc=center, rot=CAM_ROT_M.to_euler(), mat=m_gold, verts=48, bevel=0.09)
    add_torus("SpecRim", 0.53, 0.06, loc=center + CAM_FWD * 0.06, rot=CAM_ROT_M.to_euler(), mat=m_white)
    add_3d_text("SpecX5", "X5", 0.46, 0.04, center + CAM_FWD * 0.13, CAM_ROT_M, m_red, bevel=0.01)


# ==================== SEAMLESS ISOMETRIC X5 SHOPPING BASKET ====================

def add_handle_arch(name, span_x, arch_h, y_off, z_base, tube_r, mat):
    bm = bmesh.new()
    segs = 32
    ring_n = 16
    rings = []
    for i in range(segs + 1):
        ang = (i / segs) * math.pi
        cx = math.cos(ang) * (span_x * 0.5)
        cz = z_base + math.sin(ang) * arch_h
        cy = y_off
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


def rounded_rect_pts(half_w, half_d, rad, n_corner=7):
    """CCW 2D rounded-rectangle perimeter points starting from back-left (-w, +d) -> front-left (-w, -d) -> front-right (+w, -d) -> back-right (+w, +d)."""
    rad = min(rad, half_w * 0.8, half_d * 0.8)
    corners = [
        (-half_w + rad, half_d - rad, math.pi * 0.5, math.pi),         # back-left (-X, +Y)
        (-half_w + rad, -half_d + rad, math.pi, math.pi * 1.5),        # front-left (-X, -Y)
        (half_w - rad, -half_d + rad, math.pi * 1.5, math.pi * 2.0),   # front-right (+X, -Y)
        (half_w - rad, half_d - rad, 0.0, math.pi * 0.5),              # back-right (+X, +Y)
    ]
    pts = []
    for cx, cy, a0, a1 in corners:
        for k in range(n_corner + 1):
            a = a0 + (a1 - a0) * (k / n_corner)
            pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    return pts


def build_basket_arc_shell(name, pts_bot, pts_top, idx_start, idx_end, thick, z0, z1, mat):
    """Build a continuous curved wall strip along indices [idx_start..idx_end] with zero corner gap!"""
    bm = bmesh.new()
    slices = []
    for i in range(idx_start, idx_end + 1):
        bx, by = pts_bot[i % len(pts_bot)]
        tx, ty = pts_top[i % len(pts_top)]
        # Outward normal in XY
        px, py = pts_top[(i - 1) % len(pts_top)]
        nx, ny = pts_top[(i + 1) % len(pts_top)]
        dx, dy = nx - px, ny - py
        ln = max(1e-5, math.hypot(dx, dy))
        out_x, out_y = dy / ln, -dx / ln
        # Wait: for CCW points in XY, tangent (dx,dy) rotated -90deg is outward: (dy, -dx)
        b_in = bm.verts.new((bx - out_x * thick * 0.5, by - out_y * thick * 0.5, z0))
        b_out = bm.verts.new((bx + out_x * thick * 0.5, by + out_y * thick * 0.5, z0))
        t_out = bm.verts.new((tx + out_x * thick * 0.5, ty + out_y * thick * 0.5, z1))
        t_in = bm.verts.new((tx - out_x * thick * 0.5, ty - out_y * thick * 0.5, z1))
        slices.append((b_in, b_out, t_out, t_in))

    for s in range(len(slices) - 1):
        a, b = slices[s], slices[s + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], b[k], b[kn], a[kn]))
    bm.faces.new(slices[0][::-1])
    bm.faces.new(slices[-1])

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    smooth(obj, bevel_w=0.015, bevel_seg=2)
    return obj


def build_basket_rim_arc(name, pts_top, idx_start, idx_end, z_rim, tube_r, mat):
    bm = bmesh.new()
    ring_n = 14
    rings = []
    for i in range(idx_start, idx_end + 1):
        tx, ty = pts_top[i % len(pts_top)]
        px, py = pts_top[(i - 1) % len(pts_top)]
        nx, ny = pts_top[(i + 1) % len(pts_top)]
        dx, dy = nx - px, ny - py
        ln = max(1e-5, math.hypot(dx, dy))
        out_x, out_y = dy / ln, -dx / ln
        ring = []
        for j in range(ring_n):
            phi = (j / ring_n) * math.pi * 2
            rx = tx + out_x * math.cos(phi) * tube_r * 1.15
            ry = ty + out_y * math.cos(phi) * tube_r * 1.15
            rz = z_rim + math.sin(phi) * tube_r * 0.85
            ring.append(bm.verts.new((rx, ry, rz)))
        rings.append(ring)
    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        for j in range(ring_n):
            jn = (j + 1) % ring_n
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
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
        m_main = make_gradient_mat("BaskMag", (0.12, 0.16, 0.86), (0.30, 0.44, 0.98), 0.05, 0.85, roughness=0.14, coat=0.84)
        m_dark = make_mat("BaskMagIn", (0.06, 0.08, 0.34), roughness=0.40, coat=0.22)
        m_rim = make_mat("BaskMagRim", (0.38, 0.90, 1.0), roughness=0.12, coat=0.88, emission=(0.22, 0.76, 1.0), emission_strength=0.42)
        m_handle = make_mat("BaskMagH", (0.09, 0.14, 0.56), roughness=0.16, coat=0.72)
    else:
        m_main = make_gradient_mat("BaskGreen", (0.04, 0.34, 0.03), (0.15, 0.64, 0.09), 0.05, 0.85, roughness=0.14, coat=0.84)
        m_dark = make_mat("BaskGreenIn", (0.03, 0.18, 0.03), roughness=0.42, coat=0.18)
        m_rim = make_mat("BaskRim", (0.34, 0.84, 0.14), roughness=0.12, coat=0.82)
        m_handle = make_mat("BaskHandle", (0.05, 0.25, 0.04), roughness=0.16, coat=0.70)
    m_badge = make_mat("BaskBadge", (0.99, 0.99, 0.98), roughness=0.12, coat=0.72)
    m_x5 = make_mat("BaskX5", (0.92, 0.03, 0.08), roughness=0.14, coat=0.72)

    w_top, d_top, h = 1.50, 1.06, 0.66
    w_bot, d_bot = 1.24, 0.84
    z0, z1 = 0.08, 0.08 + h

    pts_bot = rounded_rect_pts(w_bot / 2, d_bot / 2, 0.18, n_corner=7)  # 4 * 8 = 32 pts
    pts_top = rounded_rect_pts(w_top / 2, d_top / 2, 0.22, n_corner=7)
    # Corner 0 = idx 0..7 (back-left -X,+Y)
    # Corner 1 = idx 8..15 (front-left -X,-Y)
    # Corner 2 = idx 16..23 (front-right +X,-Y)
    # Corner 3 = idx 24..31 (back-right +X,+Y)
    # Split cleanly at corner midpoints idx 12 and idx 28 with matching rim radius so zero seam!
    if layer == "back":
        # Rounded solid floor plate
        bm = bmesh.new()
        bot_v = [bm.verts.new((x * 0.98, y * 0.98, z0 - 0.04)) for (x, y) in pts_bot]
        top_v = [bm.verts.new((x * 0.98, y * 0.98, z0 + 0.045)) for (x, y) in pts_bot]
        bm.faces.new(bot_v[::-1])
        bm.faces.new(top_v)
        for k in range(len(pts_bot)):
            kn = (k + 1) % len(pts_bot)
            bm.faces.new((bot_v[k], bot_v[kn], top_v[kn], top_v[k]))
        fm = bpy.data.meshes.new("BasketFloor")
        bm.to_mesh(fm)
        bm.free()
        fl = bpy.data.objects.new("BasketFloor", fm)
        bpy.context.collection.objects.link(fl)
        fl.data.materials.append(m_dark)
        smooth(fl, bevel_w=0.015, bevel_seg=2)

        # Back U-wrap: idx 28 -> 32 + 12 = 44 (exact join at back-right & front-left)
        build_basket_arc_shell("BackShell", pts_bot, pts_top, 28, 32 + 12, 0.078, z0, z1, m_dark)
        build_basket_rim_arc("BackRim", pts_top, 28, 32 + 12, z1 + 0.02, 0.058, m_rim)
        # Molded handle pivot lugs & sturdy handle arch
        add_cyl("LugL", 0.08, 0.08, loc=(-w_top * 0.36, 0.08, z1 + 0.02), rot=(math.radians(90), 0, 0), mat=m_rim, verts=20)
        add_cyl("LugR", 0.08, 0.08, loc=(w_top * 0.36, 0.08, z1 + 0.02), rot=(math.radians(90), 0, 0), mat=m_rim, verts=20)
        add_handle_arch("HandleArch", w_top * 0.72, 0.54, 0.08, z1 + 0.02, 0.058, m_handle)
    else:
        # Seamless Front U-wrap: idx 12 -> 28 (front-left -> smooth rounded front-right corner -> back-right!)
        build_basket_arc_shell("FrontShell", pts_bot, pts_top, 12, 28, 0.082, z0, z1, m_main)
        build_basket_rim_arc("FrontRim", pts_top, 12, 28, z1 + 0.02, 0.058, m_rim)

        # Flush vertical ribs along -Y and +X faces
        y_mid = -(d_bot + d_top) * 0.25 - 0.036
        x_mid = (w_bot + w_top) * 0.25 + 0.036
        for k in range(-2, 3):
            u = k * 0.19
            add_box(f"RibY{k}", (0.044, 0.034, h * 0.62), loc=(u, y_mid, z0 + h * 0.50), rot=(-0.15, 0, 0), mat=m_rim, bevel=0.014)
        for k in (-1, 0, 1):
            v = k * 0.19
            add_box(f"RibX{k}", (0.034, 0.044, h * 0.62), loc=(x_mid, v, z0 + h * 0.50), rot=(0, 0.17, 0), mat=m_rim, bevel=0.014)

        # Crisp X5 front plaque with red X5 badge
        add_box("FrontPlaque", (0.64, 0.068, 0.25), loc=(0, y_mid - 0.022, z0 + h * 0.50), rot=(-0.15, 0, 0), mat=m_badge, bevel=0.03)
        add_sphere("BadgeDot", 0.072, loc=(-0.16, y_mid - 0.06, z0 + h * 0.50), scale=(1.0, 0.45, 1.0), mat=m_x5)
        add_3d_text("PlaqueX5", "X5", 0.185, 0.016, (0.09, y_mid - 0.056, z0 + h * 0.50), Euler((math.radians(82), 0, 0), "XYZ").to_matrix(), m_main, bevel=0.004)


# ==================== 5 DISTINCT FLOATING ISOMETRIC DIORAMA STAGES ====================

def build_shop_diorama(card_mode=False):
    """Sunlit cozy X5 Grocery & Bakery Corner Diorama — floating island framing with zero awkward edge clipping!"""
    m_wall_l = make_mat("WallSage", (0.94, 0.97, 0.91), roughness=0.58, coat=0.04)
    m_wall_r = make_mat("WallCream", (0.98, 0.96, 0.91), roughness=0.56, coat=0.04)
    m_tile = make_mat("TileMint", (0.85, 0.94, 0.84), roughness=0.20, coat=0.48)
    m_oak = make_wood_mat("OakFloor", (0.88, 0.72, 0.51), (0.77, 0.59, 0.39), scale=4.5, rough=0.36)
    m_oak_dark = make_wood_mat("OakTrim", (0.66, 0.47, 0.29), (0.54, 0.37, 0.21), scale=6.0, rough=0.40)
    m_shelf = make_wood_mat("ShelfWood", (0.84, 0.65, 0.43), (0.72, 0.53, 0.33), scale=6.0, rough=0.34)
    m_x5_green = make_mat("X5Green", (0.16, 0.62, 0.14), roughness=0.22, coat=0.52)
    m_x5_soft = make_mat("X5Soft", (0.44, 0.80, 0.28), roughness=0.24, coat=0.44)
    m_white = make_mat("PureWhite", (0.98, 0.99, 0.97), roughness=0.22, coat=0.45)
    m_win_glow = make_mat("WinSky", (1.0, 0.97, 0.86), roughness=0.1, emission=(1.0, 0.95, 0.82), emission_strength=2.5)
    m_lamp_glow = make_mat("LampGlow", (1.0, 0.92, 0.72), roughness=0.1, emission=(1.0, 0.88, 0.60), emission_strength=3.6)
    m_terra = make_mat("Terracotta", (0.84, 0.43, 0.26), roughness=0.50, coat=0.12)
    m_plant = make_mat("PlantGreen", (0.15, 0.58, 0.13), roughness=0.26, coat=0.36, sss=0.22)
    m_orange = make_mat("MiniOrange", (0.98, 0.42, 0.04), roughness=0.24, coat=0.48)
    m_red = make_mat("MiniRed", (0.88, 0.06, 0.14), roughness=0.22, coat=0.48)
    m_blue = make_mat("MiniBlue", (0.10, 0.54, 0.92), roughness=0.20, coat=0.48)
    m_yellow = make_mat("MiniYellow", (0.98, 0.76, 0.10), roughness=0.22, coat=0.45)
    m_studio_bg = make_mat("StudioBackdrop", (0.92, 0.96, 0.89), roughness=0.88, coat=0.0)

    # Seamless studio ground under floating diorama island
    add_box("StudioGround", (34, 34, 0.1), loc=(0, 0, -0.56), mat=m_studio_bg, bevel=0.0)

    W, D = 5.6, 5.6
    add_box("DioramaBaseTrim", (W + 0.24, D + 0.24, 0.42), loc=(0, 0, -0.24), mat=m_oak_dark, bevel=0.075)
    plank_n = 9
    pw = W / plank_n
    for i in range(plank_n):
        px = -W / 2 + pw * (i + 0.5)
        add_box(f"Plank{i}", (pw - 0.024, D, 0.09), loc=(px, 0, 0.01), mat=m_oak, bevel=0.016)

    wall_h = 3.45 if not card_mode else 3.20
    wall_t = 0.24
    lx = -W / 2 - wall_t / 2 + 0.06
    ry = D / 2 + wall_t / 2 - 0.06

    # Left wall with sunny mullioned window
    add_box("LeftWallBot", (wall_t, D + 0.18, 1.05), loc=(lx, 0, 0.50), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallTop", (wall_t, D + 0.18, wall_h - 2.66), loc=(lx, 0, 2.66 + (wall_h - 2.66) / 2), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallBack", (wall_t, 1.85, 1.66), loc=(lx, 1.94, 1.86), mat=m_wall_l, bevel=0.03)
    add_box("LeftWallFront", (wall_t, 1.65, 1.66), loc=(lx, -2.02, 1.86), mat=m_wall_l, bevel=0.03)
    add_box("WindowGlass", (0.06, 2.15, 1.60), loc=(lx - 0.05, -0.10, 1.86), mat=m_win_glow, bevel=0.01)
    add_box("WinFrameT", (0.30, 2.28, 0.10), loc=(lx + 0.02, -0.10, 2.66), mat=m_white, bevel=0.02)
    add_box("WinFrameB", (0.38, 2.38, 0.12), loc=(lx + 0.07, -0.10, 1.04), mat=m_white, bevel=0.025)
    add_box("WinMullV", (0.13, 0.08, 1.62), loc=(lx + 0.025, -0.10, 1.86), mat=m_white, bevel=0.015)
    add_box("WinMullH", (0.14, 2.18, 0.08), loc=(lx + 0.035, -0.10, 1.90), mat=m_white, bevel=0.015)
    add_cyl("SilPot1", 0.16, 0.24, loc=(lx + 0.16, -0.68, 1.22), mat=m_terra, verts=22, bevel=0.02)
    for k in range(5):
        a = k * 1.25
        add_sphere(f"SilLeaf1_{k}", 0.12, loc=(lx + 0.16 + math.cos(a) * 0.09, -0.68 + math.sin(a) * 0.09, 1.42), scale=(1.1, 1.1, 0.7), mat=m_plant)
    add_cyl("SilPot2", 0.13, 0.20, loc=(lx + 0.16, 0.45, 1.20), mat=m_x5_green, verts=22, bevel=0.02)
    add_sphere("SilBush2", 0.16, loc=(lx + 0.16, 0.45, 1.38), mat=m_plant)

    # Back-Right wall + ceramic tile panel
    add_box("RightWall", (W + 0.30, wall_t, wall_h), loc=(0.0, ry, wall_h / 2 - 0.02), mat=m_wall_r, bevel=0.03)
    add_box("TilePanel", (W - 0.2, 0.06, 1.18), loc=(0.0, ry - wall_t / 2 - 0.01, 0.60), mat=m_tile, bevel=0.02)
    add_box("BaseTrimR", (W, 0.09, 0.14), loc=(0, ry - wall_t / 2 - 0.03, 0.08), mat=m_oak_dark, bevel=0.02)
    add_box("BaseTrimL", (0.09, D, 0.14), loc=(lx + wall_t / 2 + 0.03, 0, 0.08), mat=m_oak_dark, bevel=0.02)

    # Green & Cream X5 Awning neatly tucked INSIDE wall height so nothing clips off top!
    awn_y = ry - 0.44
    awn_z = wall_h - 0.34
    for s in range(9):
        sx = -2.0 + s * 0.50
        add_box(f"Awn{s}", (0.48, 0.68, 0.11), loc=(sx, awn_y, awn_z), rot=(0.34, 0, 0), mat=m_x5_green if s % 2 == 0 else m_white, bevel=0.03)
        add_cyl(f"AwnSc{s}", 0.21, 0.08, loc=(sx, awn_y - 0.30, awn_z - 0.13), rot=(math.radians(90), 0, 0), mat=m_x5_green if s % 2 == 0 else m_white, verts=20, bevel=0.02)

    # Grocery shelf shifted slightly left (-0.98) so sign & plant stay 100% framed
    sh_x, sh_y = -0.96, ry - 0.56
    add_box("ShelfSideL", (0.10, 0.68, 2.24), loc=(sh_x - 1.10, sh_y, 1.14), mat=m_shelf, bevel=0.02)
    add_box("ShelfSideR", (0.10, 0.68, 2.24), loc=(sh_x + 1.10, sh_y, 1.14), mat=m_shelf, bevel=0.02)
    add_box("ShelfBack", (2.22, 0.06, 2.20), loc=(sh_x, sh_y + 0.32, 1.14), mat=m_oak_dark, bevel=0.015)
    for tier, tz in enumerate((0.20, 0.86, 1.52, 2.18)):
        add_box(f"ShelfPlank{tier}", (2.22, 0.72, 0.085), loc=(sh_x, sh_y, tz), mat=m_shelf, bevel=0.02)
        if tier in (1, 2):
            add_box(f"PriceRail{tier}", (2.14, 0.04, 0.06), loc=(sh_x, sh_y - 0.36, tz), mat=m_x5_green, bevel=0.01)

    # Produce crates & stocked cartons
    add_box("Crate1", (0.82, 0.48, 0.22), loc=(sh_x - 0.54, sh_y - 0.04, 1.02), mat=m_oak_dark, bevel=0.02)
    for ox in (-0.74, -0.54, -0.34):
        add_sphere(f"CrOr{ox}", 0.11, loc=(sh_x + ox, sh_y - 0.06, 1.19), mat=m_orange)
    add_box("Crate2", (0.82, 0.48, 0.22), loc=(sh_x + 0.48, sh_y - 0.04, 1.02), mat=m_oak_dark, bevel=0.02)
    for ax in (0.28, 0.48, 0.68):
        add_sphere(f"CrAp{ax}", 0.11, loc=(sh_x + ax, sh_y - 0.06, 1.19), mat=m_x5_soft)
    for mx in (-0.80, -0.50):
        add_box(f"MiniMilk{mx}", (0.20, 0.20, 0.38), loc=(sh_x + mx, sh_y - 0.05, 1.76), mat=m_white, bevel=0.025)
        add_box(f"MiniMilkB{mx}", (0.21, 0.21, 0.14), loc=(sh_x + mx, sh_y - 0.05, 1.77), mat=m_blue, bevel=0.01)
    add_box("TeaBox1", (0.30, 0.24, 0.36), loc=(sh_x - 0.06, sh_y - 0.05, 1.75), mat=m_x5_green, bevel=0.025)
    add_box("TeaBox2", (0.28, 0.24, 0.32), loc=(sh_x + 0.30, sh_y - 0.05, 1.73), mat=m_yellow, bevel=0.025)
    add_cyl("Jar1", 0.13, 0.30, loc=(sh_x + 0.72, sh_y - 0.04, 1.72), mat=m_red, verts=22, bevel=0.02)
    add_box("SignPlaque", (0.94, 0.10, 0.32), loc=(sh_x - 0.24, sh_y - 0.06, 2.38), mat=m_x5_green, bevel=0.03)
    add_box("SignTrim", (0.74, 0.12, 0.14), loc=(sh_x - 0.24, sh_y - 0.08, 2.38), mat=m_white, bevel=0.02)
    add_cyl("TopPot", 0.17, 0.22, loc=(sh_x + 0.64, sh_y - 0.05, 2.33), mat=m_terra, verts=22, bevel=0.02)
    for k in range(6):
        a = k * 1.04
        add_sphere(f"TopPl{k}", 0.13, loc=(sh_x + 0.64 + math.cos(a) * 0.10, sh_y - 0.05 + math.sin(a) * 0.10, 2.54), mat=m_plant)

    # Cozy checkout counter tucked cleanly on right corner
    cnt_x, cnt_y = 1.62, ry - 1.02
    add_box("CounterBody", (1.82, 1.00, 0.90), loc=(cnt_x, cnt_y, 0.47), mat=m_white, bevel=0.04)
    add_box("CounterGreenStripe", (1.86, 1.04, 0.15), loc=(cnt_x, cnt_y, 0.24), mat=m_x5_green, bevel=0.025)
    add_box("CounterTop", (1.96, 1.12, 0.10), loc=(cnt_x, cnt_y, 0.96), mat=m_shelf, bevel=0.035)
    add_box("PosBase", (0.34, 0.26, 0.11), loc=(cnt_x + 0.38, cnt_y - 0.08, 1.07), mat=m_oak_dark, bevel=0.02)
    add_box("PosScreen", (0.32, 0.08, 0.24), loc=(cnt_x + 0.38, cnt_y + 0.02, 1.24), rot=(0.25, 0, 0), mat=m_x5_green, bevel=0.02)
    add_cyl("CounterBowl", 0.28, 0.16, loc=(cnt_x - 0.40, cnt_y - 0.06, 1.09), mat=m_terra, verts=26, bevel=0.03)
    add_sphere("CtrFruit1", 0.11, loc=(cnt_x - 0.46, cnt_y - 0.08, 1.20), mat=m_orange)
    add_sphere("CtrFruit2", 0.11, loc=(cnt_x - 0.30, cnt_y - 0.02, 1.20), mat=m_yellow)
    add_sphere("CtrFruit3", 0.10, loc=(cnt_x - 0.40, cnt_y + 0.05, 1.22), mat=m_x5_soft)

    # Pendant lamp framed cleanly over counter
    add_cyl("LampCord", 0.02, 0.65, loc=(cnt_x - 0.12, cnt_y, wall_h - 0.35), mat=m_oak_dark, verts=12, bevel=0.0)
    add_cyl("LampShade", 0.32, 0.22, loc=(cnt_x - 0.12, cnt_y, wall_h - 0.72), mat=m_x5_green, verts=28, bevel=0.06)
    add_sphere("LampBulb", 0.13, loc=(cnt_x - 0.12, cnt_y, wall_h - 0.82), mat=m_lamp_glow)

    # Generous catching rug centered nicely in foreground!
    add_box("RugBase", (3.10, 2.04, 0.032), loc=(-0.10, -1.16, 0.062), mat=make_mat("RugTrim", (0.32, 0.72, 0.24), roughness=0.72, coat=0.05), bevel=0.025)
    add_box("RugBorder", (2.86, 1.80, 0.038), loc=(-0.10, -1.16, 0.068), mat=make_mat("RugIn", (0.98, 0.96, 0.90), roughness=0.78, coat=0.0), bevel=0.02)

    setup_studio_world((0.91, 0.96, 0.88), strength=0.34)
    sun_d = bpy.data.lights.new("MorningSun", type="SUN")
    sun_d.energy = 5.4
    sun_d.color = (1.0, 0.90, 0.68)
    sun_d.angle = math.radians(2.8)
    sun_o = bpy.data.objects.new("MorningSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48), math.radians(-16), math.radians(-62))
    add_area_light("WindowGlow", (lx - 1.2, -0.1, 2.0), (0.6, -0.4, 0.4), 380, 2.4, (1.0, 0.92, 0.72), size_y=1.8)
    add_area_light("TopSoft", (2.4, -3.2, 6.2), (0, 0, 0.6), 290, 5.5, (0.90, 0.97, 1.0))
    pl = bpy.data.lights.new("PendantPt", type="POINT")
    pl.energy = 65
    pl.color = (1.0, 0.86, 0.55)
    pl.shadow_soft_size = 0.32
    po = bpy.data.objects.new("PendantPt", pl)
    bpy.context.collection.objects.link(po)
    po.location = (cnt_x - 0.12, cnt_y, wall_h - 0.95)

    if card_mode:
        setup_iso_camera(target=(0.0, -0.04, 0.96), ortho_scale=8.95)
    else:
        # Full-game portrait diorama: shows full room, window, shelf, counter, and open floor catching rug cleanly!
        setup_iso_camera(target=(0.0, -0.14, 1.05), ortho_scale=7.80)


def build_match3_diorama():
    """Warm Peach-Cream Confectionery Prep Table Diorama (for Match-3 game & card)."""
    m_wall_l = make_mat("MWallL", (0.99, 0.94, 0.88), roughness=0.55)
    m_wall_r = make_mat("MWallR", (0.98, 0.96, 0.91), roughness=0.55)
    m_oak = make_wood_mat("MOak", (0.88, 0.69, 0.46), (0.76, 0.57, 0.36), scale=4.5, rough=0.35)
    m_oak_d = make_wood_mat("MOakD", (0.66, 0.46, 0.28), (0.55, 0.37, 0.21), scale=6.0, rough=0.40)
    m_terrazzo = make_mat("CreamStone", (0.98, 0.96, 0.90), roughness=0.22, coat=0.42)
    m_peach = make_mat("PeachTile", (0.99, 0.84, 0.72), roughness=0.30, coat=0.30)
    m_mint = make_mat("MintCab", (0.76, 0.90, 0.78), roughness=0.28, coat=0.35)
    m_win = make_mat("MWin", (1.0, 0.95, 0.82), roughness=0.1, emission=(1.0, 0.92, 0.74), emission_strength=2.4)
    m_white = make_mat("MWhite", (0.99, 0.99, 0.98), roughness=0.20, coat=0.48)
    m_bg = make_mat("MBg", (0.97, 0.93, 0.86), roughness=0.9)

    add_box("MGround", (32, 32, 0.1), loc=(0, 0, -0.56), mat=m_bg, bevel=0.0)
    W, D = 5.6, 5.2
    add_box("MBase", (W + 0.2, D + 0.2, 0.40), loc=(0, 0, -0.22), mat=m_oak_d, bevel=0.07)
    for ix in range(6):
        for iy in range(6):
            tx = -W / 2 + (ix + 0.5) * (W / 6)
            ty = -D / 2 + (iy + 0.5) * (D / 6)
            add_box(f"MFT{ix}_{iy}", (W / 6 - 0.024, D / 6 - 0.024, 0.08), loc=(tx, ty, 0.01), mat=m_terrazzo if (ix + iy) % 2 == 0 else m_peach, bevel=0.015)

    wall_h, wt = 3.15, 0.22
    lx = -W / 2 - wt / 2 + 0.06
    ry = D / 2 + wt / 2 - 0.06
    add_box("MLWall", (wt, D + 0.16, wall_h), loc=(lx, 0, wall_h / 2), mat=m_wall_l, bevel=0.03)
    add_box("MRWall", (W + 0.22, wt, wall_h), loc=(0, ry, wall_h / 2), mat=m_wall_r, bevel=0.03)
    add_box("MWinPane", (0.08, 2.0, 1.45), loc=(lx + 0.10, -0.2, 1.85), mat=m_win, bevel=0.02)
    add_box("MWinMullV", (0.13, 0.08, 1.48), loc=(lx + 0.115, -0.2, 1.85), mat=m_white, bevel=0.015)
    add_box("MWinMullH", (0.14, 2.04, 0.08), loc=(lx + 0.125, -0.2, 1.88), mat=m_white, bevel=0.015)

    # Mint bakery sideboard along right wall with festive pastel spice tins
    add_box("MCab", (4.2, 0.88, 0.90), loc=(0.2, ry - 0.56, 0.47), mat=m_mint, bevel=0.035)
    add_box("MCabTop", (4.36, 0.98, 0.10), loc=(0.2, ry - 0.56, 0.96), mat=m_oak, bevel=0.03)
    add_box("MShelf", (3.4, 0.40, 0.09), loc=(0.2, ry - 0.34, 2.05), mat=m_oak, bevel=0.02)
    for jx, col in [(-1.0, (0.98, 0.42, 0.06)), (-0.45, (0.90, 0.12, 0.22)), (0.15, (0.18, 0.64, 0.16)), (0.75, (0.98, 0.78, 0.14))]:
        add_cyl(f"MJar{jx}", 0.16, 0.34, loc=(jx, ry - 0.36, 2.26), mat=make_mat(f"MJM{jx}", col, roughness=0.2, coat=0.6), verts=22, bevel=0.025)
    # Warm pastry counter tray in center foreground where tiles sit
    add_box("BoardPlinth", (3.25, 2.25, 0.16), loc=(-0.15, -0.78, 0.12), mat=m_oak, bevel=0.045)
    add_box("BoardCloth", (2.98, 1.98, 0.05), loc=(-0.15, -0.78, 0.22), mat=m_terrazzo, bevel=0.02)

    setup_studio_world((0.97, 0.93, 0.85), strength=0.35)
    sun_d = bpy.data.lights.new("MSun", type="SUN")
    sun_d.energy = 5.0
    sun_d.color = (1.0, 0.89, 0.68)
    sun_d.angle = math.radians(3.0)
    sun_o = bpy.data.objects.new("MSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48), math.radians(-16), math.radians(-58))
    add_area_light("MTop", (2.2, -3.4, 6.2), (0, 0, 0.6), 340, 5.5, (0.98, 0.97, 1.0))
    setup_iso_camera(target=(-0.05, -0.05, 1.02), ortho_scale=8.85)


def build_kitchen_diorama():
    """Golden-Hour Family Holiday Dining Diorama (for Certificate game & card)."""
    m_wall_l = make_mat("KWallL", (0.97, 0.95, 0.89), roughness=0.58)
    m_wall_r = make_mat("KWallR", (0.95, 0.96, 0.91), roughness=0.58)
    m_oak = make_wood_mat("KOak", (0.85, 0.68, 0.46), (0.74, 0.56, 0.35), scale=4.5, rough=0.38)
    m_oak_d = make_wood_mat("KOakD", (0.64, 0.45, 0.27), (0.54, 0.36, 0.20), scale=6.0, rough=0.40)
    m_linen = make_mat("TableLinen", (0.98, 0.98, 0.95), roughness=0.68)
    m_runner = make_mat("TableRunner", (0.18, 0.62, 0.16), roughness=0.55)
    m_win = make_mat("KWin", (1.0, 0.94, 0.78), roughness=0.1, emission=(1.0, 0.90, 0.68), emission_strength=2.6)
    m_white = make_mat("KWhite", (0.98, 0.99, 0.97), roughness=0.22, coat=0.45)
    m_gold = make_mat("KGold", (0.98, 0.76, 0.14), roughness=0.20, metallic=0.40, coat=0.60)
    m_plant = make_mat("KPlant", (0.16, 0.58, 0.14), roughness=0.28, coat=0.35)
    m_bg = make_mat("KBg", (0.96, 0.93, 0.86), roughness=0.9)

    add_box("Ground", (32, 32, 0.1), loc=(0, 0, -0.56), mat=m_bg, bevel=0.0)
    W, D = 5.6, 5.2
    add_box("Base", (W + 0.2, D + 0.2, 0.40), loc=(0, 0, -0.22), mat=m_oak_d, bevel=0.07)
    for i in range(9):
        px = -W / 2 + (W / 9) * (i + 0.5)
        add_box(f"KPlank{i}", (W / 9 - 0.025, D, 0.08), loc=(px, 0, 0.01), mat=m_oak, bevel=0.015)

    wall_h, wt = 3.15, 0.22
    lx = -W / 2 - wt / 2 + 0.06
    ry = D / 2 + wt / 2 - 0.06
    add_box("LWall", (wt, D + 0.16, wall_h), loc=(lx, 0, wall_h / 2), mat=m_wall_l, bevel=0.03)
    add_box("WinPane", (0.08, 2.2, 1.5), loc=(lx + 0.10, -0.1, 1.82), mat=m_win, bevel=0.02)
    add_box("WinFrame", (0.14, 2.36, 0.10), loc=(lx + 0.12, -0.1, 1.05), mat=m_white, bevel=0.02)
    add_box("WinMulV", (0.13, 0.08, 1.54), loc=(lx + 0.115, -0.1, 1.82), mat=m_white, bevel=0.015)
    add_box("WinMulH", (0.14, 2.24, 0.08), loc=(lx + 0.125, -0.1, 1.86), mat=m_white, bevel=0.015)

    add_box("RWall", (W + 0.22, wt, wall_h), loc=(0, ry, wall_h / 2), mat=m_wall_r, bevel=0.03)
    add_box("KCounter", (4.4, 0.92, 0.92), loc=(0.15, ry - 0.58, 0.48), mat=m_white, bevel=0.035)
    add_box("KCounterTop", (4.54, 1.02, 0.10), loc=(0.15, ry - 0.58, 0.98), mat=m_oak, bevel=0.03)
    add_box("UpperShelf", (3.6, 0.44, 0.09), loc=(0.15, ry - 0.34, 2.08), mat=m_oak, bevel=0.02)
    for jx, col in [(-1.1, (0.20, 0.64, 0.16)), (-0.55, (0.98, 0.52, 0.06)), (0.05, (0.94, 0.12, 0.20)), (0.65, (0.14, 0.56, 0.90)), (1.2, (0.98, 0.78, 0.12))]:
        add_cyl(f"KJar{jx}", 0.15, 0.34, loc=(jx, ry - 0.36, 2.28), mat=make_mat(f"KJarM{jx}", col, roughness=0.2, coat=0.55), verts=22, bevel=0.025)
    for k in range(7):
        gx = -1.8 + k * 0.62
        gz = 2.75 - 0.18 * math.sin((k / 6) * math.pi)
        add_sphere(f"Bulb{k}", 0.065, loc=(gx, ry - 0.20, gz), mat=make_mat(f"GB{k}", (1.0, 0.92, 0.68), emission=(1.0, 0.88, 0.52), emission_strength=3.4))

    # Generous Hero Festive Table centered cleanly!
    tx, ty = 0.05, -0.62
    add_box("TableTop", (2.96, 1.88, 0.12), loc=(tx, ty, 0.96), mat=m_oak, bevel=0.04)
    add_box("TableCloth", (2.82, 1.72, 0.05), loc=(tx, ty, 1.04), mat=m_linen, bevel=0.02)
    add_box("TableRunner", (2.88, 0.52, 0.06), loc=(tx, ty, 1.055), mat=m_runner, bevel=0.02)
    for sx in (-1.24, 1.24):
        for sy in (-0.72, 0.72):
            add_cyl(f"Leg{sx}_{sy}", 0.065, 0.92, loc=(tx + sx, ty + sy, 0.48), mat=m_oak_d, verts=18, bevel=0.015)
    add_cyl("Candle", 0.09, 0.26, loc=(tx, ty, 1.21), mat=m_gold, verts=22, bevel=0.02)
    add_sphere("Flame", 0.06, loc=(tx, ty, 1.39), scale=(0.8, 0.8, 1.5), mat=make_mat("Flm", (1.0, 0.82, 0.25), emission=(1.0, 0.78, 0.22), emission_strength=5.2))
    add_cyl("SidePlantPot", 0.22, 0.34, loc=(-2.05, 1.65, 0.20), mat=m_white, verts=24, bevel=0.03)
    for k in range(5):
        a = k * 1.25
        add_sphere(f"SP{k}", 0.20, loc=(-2.05 + math.cos(a) * 0.14, 1.65 + math.sin(a) * 0.14, 0.54), mat=m_plant)

    setup_studio_world((0.97, 0.93, 0.85), strength=0.34)
    sun_d = bpy.data.lights.new("KSun", type="SUN")
    sun_d.energy = 5.4
    sun_d.color = (1.0, 0.88, 0.65)
    sun_d.angle = math.radians(3.0)
    sun_o = bpy.data.objects.new("KSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48), math.radians(-16), math.radians(-58))
    add_area_light("KTop", (2.2, -3.4, 6.2), (0, 0, 0.7), 340, 5.5, (0.98, 0.97, 1.0))
    add_area_light("KWinL", (lx - 1.0, -0.1, 2.0), (0.4, -0.4, 0.9), 220, 2.4, (1.0, 0.94, 0.80))
    setup_iso_camera(target=(0.05, -0.05, 0.98), ortho_scale=8.65)


def build_velvet_diorama():
    """Boutique Emerald Velvet Game-Lounge Diorama (for Memories game & card)."""
    m_wall = make_mat("VWall", (0.87, 0.94, 0.89), roughness=0.55)
    m_wain = make_mat("VWain", (0.14, 0.42, 0.24), roughness=0.40, coat=0.25)
    m_oak = make_wood_mat("VOak", (0.76, 0.56, 0.34), (0.62, 0.42, 0.22), scale=5.0, rough=0.35)
    m_velvet = make_mat("VVelvet", (0.11, 0.48, 0.24), roughness=0.72, coat=0.06)
    m_brass = make_mat("VBrass", (0.96, 0.76, 0.22), roughness=0.22, metallic=0.55, coat=0.65)
    m_sky = make_mat("VSky", (0.88, 0.97, 0.95), roughness=0.1, emission=(0.90, 0.98, 0.95), emission_strength=2.2)
    m_white = make_mat("VWhite", (0.98, 0.99, 0.97), roughness=0.22, coat=0.45)
    m_bg = make_mat("VBg", (0.85, 0.93, 0.87), roughness=0.9)

    add_box("VGround", (32, 32, 0.1), loc=(0, 0, -0.56), mat=m_bg, bevel=0.0)
    W, D = 5.6, 5.2
    add_box("VBase", (W + 0.22, D + 0.22, 0.40), loc=(0, 0, -0.22), mat=m_oak, bevel=0.07)
    for i in range(9):
        px = -W / 2 + (W / 9) * (i + 0.5)
        add_box(f"VPlank{i}", (W / 9 - 0.025, D, 0.08), loc=(px, 0, 0.01), mat=m_oak, bevel=0.015)

    wall_h, wt = 3.15, 0.22
    lx = -W / 2 - wt / 2 + 0.06
    ry = D / 2 + wt / 2 - 0.06
    add_box("VLWall", (wt, D + 0.16, wall_h), loc=(lx, 0, wall_h / 2), mat=m_wall, bevel=0.03)
    add_box("VRWall", (W + 0.22, wt, wall_h), loc=(0, ry, wall_h / 2), mat=m_wall, bevel=0.03)
    # Emerald wainscoting trim along back walls
    add_box("VWainL", (0.06, D, 1.05), loc=(lx + wt / 2 + 0.01, 0, 0.54), mat=m_wain, bevel=0.02)
    add_box("VWainR", (W, 0.06, 1.05), loc=(0, ry - wt / 2 - 0.01, 0.54), mat=m_wain, bevel=0.02)
    add_box("VWin", (0.08, 2.0, 1.35), loc=(lx + 0.10, -0.1, 1.95), mat=m_sky, bevel=0.02)
    add_box("VWinV", (0.13, 0.08, 1.38), loc=(lx + 0.115, -0.1, 1.95), mat=m_white, bevel=0.015)

    # Boutique X5 brass & oak game lounge table right in center!
    tx, ty = -0.20, -0.68
    add_box("VTableFrame", (3.35, 2.25, 0.24), loc=(tx, ty, 0.15), mat=m_oak, bevel=0.045)
    add_box("VTableBrass", (3.18, 2.08, 0.06), loc=(tx, ty, 0.27), mat=m_brass, bevel=0.025)
    add_box("VTableFelt", (3.04, 1.94, 0.06), loc=(tx, ty, 0.30), mat=m_velvet, bevel=0.02)
    # Stylish shelf in back-right
    add_box("VShelf", (2.6, 0.56, 1.8), loc=(0.9, ry - 0.45, 0.92), mat=m_oak, bevel=0.03)
    add_box("VShelfTop", (2.7, 0.62, 0.14), loc=(0.9, ry - 0.45, 1.88), mat=m_wain, bevel=0.025)
    for bx, col in [(0.1, (0.98, 0.72, 0.10)), (0.9, (0.90, 0.06, 0.16)), (1.6, (0.14, 0.68, 0.48))]:
        add_box(f"VTrophy{bx}", (0.36, 0.30, 0.38), loc=(bx, ry - 0.44, 2.14), mat=make_mat(f"VTM{bx}", col, roughness=0.2, coat=0.65), bevel=0.035)

    setup_studio_world((0.86, 0.94, 0.88), strength=0.36)
    sun_d = bpy.data.lights.new("VSun", type="SUN")
    sun_d.energy = 4.6
    sun_d.color = (1.0, 0.95, 0.84)
    sun_d.angle = math.radians(3.0)
    sun_o = bpy.data.objects.new("VSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(46), math.radians(-14), math.radians(-56))
    add_area_light("VTop", (2.2, -3.4, 6.2), (0, 0, 0.6), 360, 5.8, (0.95, 0.99, 1.0))
    setup_iso_camera(target=(-0.08, -0.05, 0.85), ortho_scale=8.65)


def build_aisle_diorama():
    """Seamlessly Tileable 2.5D Sunlit X5 Supermarket Aisle Panorama (for Flappy game & card)."""
    PERIOD = 8.4
    m_wall_top = make_mat("AWallTop", (0.94, 0.97, 0.93), roughness=0.55)
    m_wall_bot = make_mat("AWallBot", (0.81, 0.92, 0.84), roughness=0.48)
    m_oak = make_wood_mat("AOak", (0.86, 0.68, 0.45), (0.74, 0.55, 0.34), scale=4.5, rough=0.35)
    m_oak_d = make_wood_mat("AOakD", (0.64, 0.45, 0.27), (0.52, 0.35, 0.19), scale=6.0, rough=0.40)
    m_x5 = make_mat("AX5", (0.16, 0.60, 0.16), roughness=0.22, coat=0.55)
    m_red = make_mat("ARed", (0.86, 0.10, 0.18), roughness=0.22, coat=0.55)
    m_mint = make_mat("AMint", (0.66, 0.88, 0.74), roughness=0.28, coat=0.35)
    m_gold = make_mat("AGold", (0.98, 0.78, 0.18), roughness=0.22, metallic=0.35, coat=0.55)
    m_white = make_mat("AWhite", (0.98, 0.99, 0.97), roughness=0.20, coat=0.45)
    m_tile_a = make_mat("ATileA", (0.96, 0.97, 0.94), roughness=0.25, coat=0.40)
    m_tile_b = make_mat("ATileB", (0.89, 0.95, 0.90), roughness=0.28, coat=0.35)
    m_sky = make_mat("ASky", (0.94, 0.99, 0.96), roughness=0.1, emission=(0.98, 0.98, 0.90), emission_strength=2.5)
    m_bulb = make_mat("ABulb", (1.0, 0.94, 0.72), roughness=0.1, emission=(1.0, 0.92, 0.66), emission_strength=4.5)

    # Continuous back wall & tiled 2.5D supermarket floor across 3 periods for seamless GI & shadows
    add_box("ABackWallTop", (PERIOD * 3.4, 0.24, 3.6), loc=(0, 2.45, 3.05), mat=m_wall_top, bevel=0.0)
    add_box("ABackWallBot", (PERIOD * 3.4, 0.26, 1.35), loc=(0, 2.42, 0.66), mat=m_wall_bot, bevel=0.0)
    add_box("AWainRail", (PERIOD * 3.4, 0.30, 0.12), loc=(0, 2.38, 1.32), mat=m_oak, bevel=0.02)
    add_box("ACeilBeam", (PERIOD * 3.4, 1.2, 0.35), loc=(0, 1.6, 4.35), mat=m_oak, bevel=0.03)
    add_box("AFloorBase", (PERIOD * 3.4, 5.2, 0.20), loc=(0, 0.2, -0.12), mat=m_oak_d, bevel=0.0)

    # Subtle checkerboard floor tiles (6 tiles per period horizontally -> exact repeat!)
    tile_w = PERIOD / 6.0
    for ox in (-PERIOD, 0.0, PERIOD):
        for ix in range(6):
            tx = ox - PERIOD / 2 + (ix + 0.5) * tile_w
            for iy in range(4):
                ty = -1.35 + iy * 1.15
                add_box(
                    f"AFT_{ox}_{ix}_{iy}",
                    (tile_w - 0.03, 1.11, 0.06),
                    loc=(tx, ty, 0.0),
                    mat=m_tile_a if (ix + iy) % 2 == 0 else m_tile_b,
                    bevel=0.012,
                )

    # Green market runner stripe along the aisle floor
    add_box("AAisleLine", (PERIOD * 3.4, 0.22, 0.04), loc=(0, -0.25, 0.02), mat=m_x5, bevel=0.008)

    # Periodic supermarket shelves, clerestory windows & hanging X5 pendant lamps
    prod_cols = [
        (0.98, 0.48, 0.06),  # Mandarin
        (0.18, 0.66, 0.18),  # Fresh green
        (0.98, 0.78, 0.12),  # Cheese/Gold
        (0.16, 0.56, 0.90),  # Milk blue
        (0.90, 0.14, 0.24),  # Apple/Berry red
        (0.94, 0.68, 0.34),  # Bakery bread
    ]
    prod_mats = [make_mat(f"APMat{i}", c, roughness=0.22, coat=0.55) for i, c in enumerate(prod_cols)]
    bay_tops = [m_x5, m_red, m_mint]

    for rep_i, ox in enumerate((-PERIOD, 0.0, PERIOD)):
        # Two sunlit clerestory windows per period
        for wx in (-2.1, 2.1):
            cx = ox + wx
            add_box(f"AWin_{rep_i}_{wx}", (3.1, 0.12, 1.02), loc=(cx, 2.34, 3.42), mat=m_sky, bevel=0.03)
            add_box(f"AWinSill_{rep_i}_{wx}", (3.26, 0.20, 0.10), loc=(cx, 2.30, 2.90), mat=m_white, bevel=0.02)
            add_box(f"AWinTop_{rep_i}_{wx}", (3.26, 0.20, 0.10), loc=(cx, 2.30, 3.94), mat=m_white, bevel=0.02)
            add_box(f"AWinMul_{rep_i}_{wx}", (0.10, 0.18, 1.06), loc=(cx, 2.31, 3.42), mat=m_white, bevel=0.015)

        # Two cozy hanging X5 emerald pendant lamps per period
        for lx in (-2.1, 2.1):
            cx = ox + lx
            add_cyl(f"ACord_{rep_i}_{lx}", 0.025, 0.78, loc=(cx, 1.15, 3.85), mat=m_oak_d, verts=12, bevel=0.0)
            add_cyl(f"AShade_{rep_i}_{lx}", 0.34, 0.24, loc=(cx, 1.15, 3.42), mat=m_x5, verts=28, bevel=0.06)
            add_sphere(f"ABulb_{rep_i}_{lx}", 0.14, loc=(cx, 1.15, 3.27), mat=m_bulb)

        # Three stocked background grocery gondola bays per period
        for b_idx, bx in enumerate((-2.8, 0.0, 2.8)):
            cx = ox + bx
            bw = 2.42
            add_box(f"ABayBack_{rep_i}_{b_idx}", (bw, 0.12, 2.38), loc=(cx, 2.18, 1.24), mat=m_oak, bevel=0.03)
            add_box(f"ABaySL_{rep_i}_{b_idx}", (0.10, 0.74, 2.38), loc=(cx - bw / 2 + 0.05, 1.84, 1.24), mat=m_oak, bevel=0.025)
            add_box(f"ABaySR_{rep_i}_{b_idx}", (0.10, 0.74, 2.38), loc=(cx + bw / 2 - 0.05, 1.84, 1.24), mat=m_oak, bevel=0.025)
            add_box(f"ABayBase_{rep_i}_{b_idx}", (bw + 0.06, 0.84, 0.18), loc=(cx, 1.82, 0.12), mat=m_oak_d, bevel=0.03)
            # Colorful rounded header canopy with clean white price bar
            add_box(f"ABayTop_{rep_i}_{b_idx}", (bw + 0.12, 0.88, 0.30), loc=(cx, 1.82, 2.52), mat=bay_tops[b_idx], bevel=0.06)
            add_box(f"ABaySign_{rep_i}_{b_idx}", (0.84, 0.08, 0.15), loc=(cx, 1.37, 2.52), mat=m_white, bevel=0.025)

            for s_idx, sz in enumerate((0.42, 1.06, 1.70)):
                add_box(f"AShelf_{rep_i}_{b_idx}_{s_idx}", (bw - 0.16, 0.68, 0.07), loc=(cx, 1.82, sz), mat=m_white, bevel=0.015)
                for k in range(5):
                    px = cx - 0.84 + k * 0.42
                    pm = prod_mats[(b_idx * 3 + s_idx * 2 + k) % len(prod_mats)]
                    shape = (b_idx + s_idx + k) % 3
                    if shape == 0:
                        add_sphere(f"AProd_{rep_i}_{b_idx}_{s_idx}_{k}", 0.155, loc=(px, 1.78, sz + 0.18), mat=pm, seg=20, ring=12)
                    elif shape == 1:
                        add_cyl(f"AJar_{rep_i}_{b_idx}_{s_idx}_{k}", 0.125, 0.34, loc=(px, 1.78, sz + 0.20), mat=pm, verts=18, bevel=0.03)
                    else:
                        add_box(f"ABox_{rep_i}_{b_idx}_{s_idx}_{k}", (0.28, 0.24, 0.34), loc=(px, 1.78, sz + 0.20), mat=pm, bevel=0.035)

        # Periodic soft top-front area light so lighting tiles seamlessly
        add_area_light(f"ATop_{rep_i}", (ox, -4.0, 5.8), (ox, 1.2, 1.5), 320, 6.2, (0.98, 0.99, 1.0))

    setup_studio_world((0.92, 0.97, 0.94), strength=0.45)
    sun_d = bpy.data.lights.new("ASun", type="SUN")
    sun_d.energy = 3.8
    sun_d.color = (1.0, 0.95, 0.82)
    sun_d.angle = math.radians(4.0)
    sun_o = bpy.data.objects.new("ASun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(42), math.radians(-18), math.radians(-24))

    # Straight orthographic 2.5D side-view camera (exact horizontal period = 8.4 -> seamless scroll!)
    cam_d = bpy.data.cameras.new("AisleCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = PERIOD
    cam_o = bpy.data.objects.new("AisleCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = (0.0, -14.0, 2.85)
    direction = Vector((0.0, 0.0, 2.05)) - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_o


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
        ("chicken", build_item_chicken, 2.02, (-0.06, 0, 0.48)),
        ("cheese", build_item_cheese, 2.02, (0, 0, 0.44)),
        ("tea", build_item_tea, 2.06, (0.04, 0, 0.66)),
        ("cake", build_item_cake, 2.04, (0, 0, 0.58)),
        ("gift", build_item_gift, 2.15, (0, 0, 0.56)),
        ("apple", build_item_apple, 1.96, (0, 0, 0.58)),
        ("salad", build_item_salad, 2.02, (0, 0, 0.48)),
        ("bad", build_item_bad, 2.05, (0, 0, 0.54)),
        ("magnet", build_item_magnet, 2.05, (0, 0, 0.66)),
        ("chizhik", build_item_chizhik, 1.95, (0, 0, 0.56)),
        ("badge5ka", build_item_badge5ka, 1.92, (0, 0, 0.54)),
        ("badgePerek", build_item_badge_perek, 1.92, (0, 0, 0.54)),
        ("badgeFund", build_item_badge_fund, 1.92, (0, 0, 0.54)),
        ("specialGold", build_item_special_gold, 1.94, (0, 0, 0.54)),
    ]
    cell = 256
    paths = []
    for name, builder, scale, target in items:
        clear_scene()
        configure_render(cell, cell, samples=26, transparent=True, exposure=-0.08)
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
atlas = Image.new("RGBA", (cell * 4, cell * 4), (0, 0, 0, 0))
for idx, p in enumerate(paths):
    im = Image.open(p).convert("RGBA")
    atlas.paste(im, ((idx % 4) * cell, (idx // 4) * cell))
atlas.save({out_webp!r}, "WEBP", quality=85, method=6)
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
    for name, mag, layer in specs:
        clear_scene()
        configure_render(cell, cell, samples=28, transparent=True, exposure=-0.08)
        setup_sprite_lighting()
        build_basket(magnet_mode=mag, layer=layer)
        setup_iso_camera(target=(0, 0, 0.52), ortho_scale=2.28)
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


def render_dioramas(only=None):
    jobs = [
        ("diorama-shop.webp", 760, 960, 32, lambda: build_shop_diorama(card_mode=False), 82),
        ("diorama-shop-card.webp", 640, 360, 32, lambda: build_shop_diorama(card_mode=True), 82),
        ("diorama-match3.webp", 640, 360, 32, build_match3_diorama, 82),
        ("diorama-kitchen.webp", 640, 360, 32, build_kitchen_diorama, 82),
        ("diorama-velvet.webp", 640, 360, 32, build_velvet_diorama, 82),
        ("diorama-aisle.webp", 768, 432, 32, build_aisle_diorama, 80),
    ]
    for fname, w, h, samples, builder, q in jobs:
        if only and fname != only:
            continue
        clear_scene()
        configure_render(w, h, samples=samples, transparent=False, exposure=-0.10)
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
    if mode == "aisle":
        render_dioramas(only="diorama-aisle.webp")
    print("ALL_ISO_RENDERS_DONE")
