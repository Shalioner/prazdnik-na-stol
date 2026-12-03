"""X5 Charity (БФ «Выручаем») — Vibe v1 3D Mascots (Squirrel & Hedgehog)
Built 100% procedurally in Blender 5.3 (bpy + bmesh + Subdivision Surface + Cycles).

Design DNA:
- Proportions: Expressive huge sculpted head (~42-44% of height), compact cozy body (~1:1.4 head:body).
- Surface: Silky smooth soft-touch matte skin (roughness ~0.42-0.44, NO messy fur strands), crisp
  woven knit bump on hoodie, sculpted ribbed cuffs, jet-black mirror-glossy lens eyes catching real
  studio softbox reflections.
- Charity Emblem: 3D coral heart with embossed bold white "5" (ZERO apple/leaf icon!).
- 1 signature accessory per character:
  * Squirrel: sleek X5 lime-green sporty headband
  * Hedgehog: sleek X5 white-and-lime over-ear headphones resting on hoodie collar

Modes:
  --mode check_poses  : fast 480x600 QA check of Hedgehog + all 3 poses (front & back)
  --mode full         : full 1280x1600 (height=1600px) production pack (dark + RGBA) for both
                        characters, saves .blend files, builds contact_sheet.png
  --mode full_squirrel / --mode full_hedgehog : single-character production batch
"""

import argparse
import math
import os
import sys
import time
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_ROOT = os.path.join(REPO_ROOT, "art", "mascots", "vibe-v1")


# ---------------------------------------------------------------------------
# Color & Shader Library (Fast Cycles Soft-Touch + Knit Fabric + Black Lens)
# ---------------------------------------------------------------------------
def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.curves,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.fonts,
    ):
        for item in list(datablocks):
            datablocks.remove(item)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def get_col(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def make_soft_touch_mat(name, color_hex, roughness=0.43, coat=0.06, sheen=0.08, bump=0.0025):
    """Silky soft-touch vinyl/clay BSDF (zero expensive Random-Walk SSS for 2.5x faster Cycles CPU!)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Sheen Weight" in bsdf.inputs and sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.58
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = col
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        if "Coat Roughness" in bsdf.inputs:
            bsdf.inputs["Coat Roughness"].default_value = 0.22
    if bump > 0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 340.0
        noise.inputs["Detail"].default_value = 2.0
        bnode = nt.nodes.new("ShaderNodeBump")
        bnode.inputs["Strength"].default_value = bump
        bnode.inputs["Distance"].default_value = 0.001
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], bnode.inputs["Height"])
        nt.links.new(bnode.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_squirrel_head_mat():
    """Rich saturated autumn-ginger squirrel fur with light cream strictly on the lower front muzzle."""
    mat = bpy.data.materials.new(name="Mat_SquirrelHead")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.42
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.06
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.05
        bsdf.inputs["Coat Roughness"].default_value = 0.24

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Tight muzzle-only mask: strictly lower front snout/chin (keeps cheeks, forehead & temples rich ginger!)
    mr_z = nt.nodes.new("ShaderNodeMapRange")
    mr_z.clamp = True
    mr_z.interpolation_type = "SMOOTHSTEP"
    mr_z.inputs["From Min"].default_value = 0.760
    mr_z.inputs["From Max"].default_value = 0.695
    nt.links.new(sep.outputs["Z"], mr_z.inputs["Value"])

    mr_y = nt.nodes.new("ShaderNodeMapRange")
    mr_y.clamp = True
    mr_y.interpolation_type = "SMOOTHSTEP"
    mr_y.inputs["From Min"].default_value = -0.145
    mr_y.inputs["From Max"].default_value = -0.225
    nt.links.new(sep.outputs["Y"], mr_y.inputs["Value"])

    # Keep muzzle mask centered in X (|x| < 0.14) so outer cheeks stay rich vibrant ginger!
    abs_x = nt.nodes.new("ShaderNodeMath")
    abs_x.operation = "ABSOLUTE"
    nt.links.new(sep.outputs["X"], abs_x.inputs[0])

    mr_x = nt.nodes.new("ShaderNodeMapRange")
    mr_x.clamp = True
    mr_x.interpolation_type = "SMOOTHSTEP"
    mr_x.inputs["From Min"].default_value = 0.155
    mr_x.inputs["From Max"].default_value = 0.065
    nt.links.new(abs_x.outputs["Value"], mr_x.inputs["Value"])

    m1 = nt.nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    nt.links.new(mr_z.outputs["Result"], m1.inputs[0])
    nt.links.new(mr_y.outputs["Result"], m1.inputs[1])

    m2 = nt.nodes.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    nt.links.new(m1.outputs["Value"], m2.inputs[0])
    nt.links.new(mr_x.outputs["Result"], m2.inputs[1])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_rgba("#B93B08")  # Rich saturated squirrel ginger!
    mix.inputs["B"].default_value = hex_rgba("#F7D9B8")  # Warm light cream muzzle only
    nt.links.new(m2.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_squirrel_tail_mat():
    """Rich saturated ginger tail with light cream strictly on the narrow inner concave curl."""
    mat = bpy.data.materials.new(name="Mat_SquirrelTail")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.43
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.06

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Narrow inner curl facing torso (y < 0.205, z in 0.42..0.98) -> soft cream inner stripe; outer tail stays rich ginger!
    mr_y = nt.nodes.new("ShaderNodeMapRange")
    mr_y.clamp = True
    mr_y.interpolation_type = "SMOOTHSTEP"
    mr_y.inputs["From Min"].default_value = 0.215
    mr_y.inputs["From Max"].default_value = 0.145
    mr_y.inputs["To Max"].default_value = 0.80
    nt.links.new(sep.outputs["Y"], mr_y.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_rgba("#B93B08")  # Rich vibrant ginger tail!
    mix.inputs["B"].default_value = hex_rgba("#F6D4AE")  # Cream strictly on inner concave belly of curl
    nt.links.new(mr_y.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_fabric_mat(name, color_hex, roughness=0.76, weave_scale=185.0, bump_strength=0.20):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.14
        bsdf.inputs["Sheen Roughness"].default_value = 0.65
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = col

    tc = nt.nodes.new("ShaderNodeTexCoord")
    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.wave_type = "BANDS"
    w1.bands_direction = "X"
    w1.inputs["Scale"].default_value = weave_scale
    w1.inputs["Distortion"].default_value = 1.0
    w1.inputs["Detail"].default_value = 1.5

    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.wave_type = "BANDS"
    w2.bands_direction = "Z"
    w2.inputs["Scale"].default_value = weave_scale * 1.15
    w2.inputs["Distortion"].default_value = 1.0
    w2.inputs["Detail"].default_value = 1.5

    mult = nt.nodes.new("ShaderNodeMath")
    mult.operation = "MULTIPLY"
    nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], w2.inputs["Vector"])
    nt.links.new(w1.outputs["Fac"], mult.inputs[0])
    nt.links.new(w2.outputs["Fac"], mult.inputs[1])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(mult.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_eye_lens_mat():
    mat = bpy.data.materials.new(name="Mat_EyeBlackLens")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.002, 0.002, 0.003, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.012
    bsdf.inputs["IOR"].default_value = 1.58
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.90
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.005
    return mat


def make_dark_reflective_floor_mat():
    mat = bpy.data.materials.new(name="Mat_DarkReflectiveFloor")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba("#060B08")
    bsdf.inputs["Roughness"].default_value = 0.12
    bsdf.inputs["IOR"].default_value = 1.52
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.70
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.60
        bsdf.inputs["Coat Roughness"].default_value = 0.06
    return mat


def make_dark_studio_backdrop_mat():
    mat = bpy.data.materials.new(name="Mat_DarkBackdrop")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba("#07130C")
    bsdf.inputs["Roughness"].default_value = 0.94
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.04
    return mat


def make_materials():
    return {
        # Squirrel (rich saturated autumn-ginger!)
        "sq_head": make_squirrel_head_mat(),
        "sq_fur": make_soft_touch_mat("Mat_SqFur", "#B93B08", roughness=0.42, coat=0.05, sheen=0.06),
        "sq_tuft": make_soft_touch_mat("Mat_SqTuft", "#6E1D04", roughness=0.44, coat=0.04, sheen=0.06),
        "sq_ear_in": make_soft_touch_mat("Mat_SqEarIn", "#E89B7A", roughness=0.48, coat=0.02, sheen=0.04),
        "sq_tail": make_squirrel_tail_mat(),
        # Hedgehog
        "hg_face": make_soft_touch_mat("Mat_HgFace", "#F4D8BA", roughness=0.43, coat=0.05, sheen=0.08),
        "hg_ear_in": make_soft_touch_mat("Mat_HgEarIn", "#E8A793", roughness=0.48, coat=0.02, sheen=0.05),
        "hg_quill": make_soft_touch_mat("Mat_HgQuill", "#472B1F", roughness=0.38, coat=0.14, sheen=0.08),
        "hg_quill_hi": make_soft_touch_mat("Mat_HgQuillHi", "#66402E", roughness=0.40, coat=0.12, sheen=0.08),
        # Facial features
        "eye_lens": make_eye_lens_mat(),
        "nose_coral": make_soft_touch_mat("Mat_NoseCoral", "#EC625B", roughness=0.24, coat=0.42, bump=0.0),
        "nose_dark": make_soft_touch_mat("Mat_NoseDark", "#21130E", roughness=0.14, coat=0.72, bump=0.0),
        "whisker": make_soft_touch_mat("Mat_Whisker", "#150E0C", roughness=0.25, coat=0.25, bump=0.0),
        "mouth_line": make_soft_touch_mat("Mat_MouthLine", "#180D0B", roughness=0.32, coat=0.10, bump=0.0),
        # X5 Charity garments (complementary pair!)
        "hoodie_emerald": make_fabric_mat("Mat_HoodieEmerald", "#157C28", roughness=0.76, weave_scale=185.0, bump_strength=0.20),
        "hoodie_cuff_dark": make_fabric_mat("Mat_HoodieCuffDark", "#0C541A", roughness=0.80, weave_scale=200.0, bump_strength=0.16),
        "hoodie_cream": make_fabric_mat("Mat_HoodieCream", "#EFE2CE", roughness=0.78, weave_scale=185.0, bump_strength=0.18),
        "lime_accent": make_soft_touch_mat("Mat_LimeAccent", "#9BE426", roughness=0.38, coat=0.12, sheen=0.08, bump=0.005),
        "hp_cushion": make_soft_touch_mat("Mat_HpCushion", "#1E2523", roughness=0.52, coat=0.08, sheen=0.06, bump=0.004),
        "pants_charcoal": make_fabric_mat("Mat_PantsCharcoal", "#1A2026", roughness=0.78, weave_scale=195.0, bump_strength=0.12),
        "pants_navy": make_fabric_mat("Mat_PantsNavy", "#1A293D", roughness=0.78, weave_scale=195.0, bump_strength=0.12),
        # Charity Emblem (Coral Heart + Bold White "5" — ZERO apple!)
        "heart_coral": make_soft_touch_mat("Mat_HeartCoral", "#E52E28", roughness=0.22, coat=0.50, bump=0.0),
        "white_clean": make_soft_touch_mat("Mat_WhiteClean", "#F6F6F3", roughness=0.24, coat=0.35, bump=0.0),
        # Sneakers
        "shoe_white": make_soft_touch_mat("Mat_ShoeWhite", "#F2F4F0", roughness=0.32, coat=0.24, bump=0.003),
        "shoe_sole": make_soft_touch_mat("Mat_ShoeSole", "#1A211D", roughness=0.45, coat=0.12, bump=0.005),
        "shoe_midsole": make_soft_touch_mat("Mat_ShoeMidsole", "#EAECE7", roughness=0.38, coat=0.12, bump=0.004),
        # Stage
        "dark_floor": make_dark_reflective_floor_mat(),
        "dark_wall": make_dark_studio_backdrop_mat(),
    }


# ---------------------------------------------------------------------------
# Mesh & Rig Primitives
# ---------------------------------------------------------------------------
def build_mesh_obj(name, bm, mat, col, arm_obj=None, default_group=None, weight_fn=None, subsurf=1):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)

    if arm_obj is not None:
        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        if weight_fn is not None:
            groups = {}
            for idx, v in enumerate(mesh.vertices):
                weights = weight_fn(idx, v.co)
                tot = sum(w for _, w in weights if w > 1e-4)
                if tot <= 1e-5:
                    continue
                for gname, w in weights:
                    if w <= 1e-4:
                        continue
                    vg = groups.get(gname)
                    if vg is None:
                        vg = obj.vertex_groups.new(name=gname)
                        groups[gname] = vg
                    vg.add([idx], w / tot, "REPLACE")
        elif default_group:
            vg = obj.vertex_groups.new(name=default_group)
            vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")

    if subsurf > 0:
        smod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        smod.levels = subsurf
        smod.render_levels = subsurf
    return obj


def add_ellipsoid(bm, center, radii, rot=(0, 0, 0), u_segs=28, v_segs=18):
    cx, cy, cz = center
    rx, ry, rz = radii
    rot_m = Euler(rot, "XYZ").to_matrix()
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            local = Vector((math.cos(th) * cp * rx, math.sin(th) * cp * ry, sp * rz))
            row.append(bm.verts.new(Vector((cx, cy, cz)) + rot_m @ local))
        rings.append(row)
    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))


def add_tube(bm, pts, radii_xy, segs=22, cap_start=True, cap_end=True, closed_loop=False):
    vecs = [Vector(p) for p in pts]
    n = len(vecs)
    rings = []
    prev_nrm = None
    for i in range(n):
        if closed_loop:
            tan = (vecs[(i + 1) % n] - vecs[(i - 1) % n]).normalized()
        elif i == 0:
            tan = (vecs[1] - vecs[0]).normalized()
        elif i == n - 1:
            tan = (vecs[-1] - vecs[-2]).normalized()
        else:
            tan = (vecs[i + 1] - vecs[i - 1]).normalized()

        if prev_nrm is None:
            ref = Vector((0, 0, 1)) if abs(tan.z) < 0.85 else Vector((1, 0, 0))
            nrm = tan.cross(ref).normalized()
        else:
            nrm = prev_nrm - tan * prev_nrm.dot(tan)
            if nrm.length < 1e-5:
                ref = Vector((0, 0, 1)) if abs(tan.z) < 0.85 else Vector((1, 0, 0))
                nrm = tan.cross(ref).normalized()
            else:
                nrm.normalize()
        binrm = tan.cross(nrm).normalized()
        prev_nrm = nrm

        rx, ry = radii_xy[i]
        ring = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            pt = vecs[i] + nrm * (math.cos(ang) * rx) + binrm * (math.sin(ang) * ry)
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    limit = n if closed_loop else n - 1
    for i in range(limit):
        inext = (i + 1) % n
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[inext][sn], rings[inext][s]))

    if not closed_loop and cap_start:
        tan0 = (vecs[1] - vecs[0]).normalized()
        c0 = bm.verts.new(vecs[0] - tan0 * (min(radii_xy[0]) * 0.40))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c0, rings[0][sn], rings[0][s]))
    if not closed_loop and cap_end:
        tan1 = (vecs[-1] - vecs[-2]).normalized()
        c1 = bm.verts.new(vecs[-1] + tan1 * (min(radii_xy[-1]) * 0.40))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c1, rings[-1][s], rings[-1][sn]))


def add_ribbed_cuff(bm, center, axis_dir, radius_inner, length, ribs=22, rib_depth=0.0042):
    axis = Vector(axis_dir).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.85 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    segs = ribs * 2
    steps = 5
    rings = []
    for k in range(steps + 1):
        t = (k / steps) - 0.5
        profile = 1.0 - 0.08 * (2.0 * t) ** 2
        row = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            rib = rib_depth if (s % 2 == 0) else -rib_depth * 0.65
            r = (radius_inner + rib) * profile
            pt = c + axis * (t * length) + u * (math.cos(ang) * r) + v * (math.sin(ang) * r)
            row.append(bm.verts.new(pt))
        rings.append(row)
    for k in range(steps):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
    for end_idx, sign in ((0, -1), (-1, 1)):
        c_end = bm.verts.new(c + axis * (sign * length * 0.5))
        for s in range(segs):
            sn = (s + 1) % segs
            if sign < 0:
                bm.faces.new((c_end, rings[end_idx][sn], rings[end_idx][s]))
            else:
                bm.faces.new((c_end, rings[end_idx][s], rings[end_idx][sn]))


# ---------------------------------------------------------------------------
# Armature
# ---------------------------------------------------------------------------
def create_character_armature(name, col, has_tail=True):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(bname, head, tail, parent=None, connect=False):
        b = eb.new(bname)
        b.head = head
        b.tail = tail
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    root = add_b("Root", (0, 0, 0.0), (0, 0, 0.14))
    pelvis = add_b("Pelvis", (0, 0, 0.20), (0, 0, 0.34), root)
    chest = add_b("Chest", (0, 0, 0.34), (0, 0, 0.55), pelvis, connect=True)
    add_b("Head", (0, 0, 0.55), (0, 0, 1.02), chest, connect=True)

    for side, sx in (("L", 1.0), ("R", -1.0)):
        uarm = add_b(f"UpperArm_{side}", (sx * 0.145, 0.0, 0.485), (sx * 0.245, 0.0, 0.415), chest)
        farm = add_b(f"Forearm_{side}", (sx * 0.245, 0.0, 0.415), (sx * 0.320, -0.012, 0.348), uarm, connect=True)
        add_b(f"Hand_{side}", (sx * 0.320, -0.012, 0.348), (sx * 0.380, -0.022, 0.295), farm, connect=True)

    for side, sx in (("L", 1.0), ("R", -1.0)):
        thigh = add_b(f"Thigh_{side}", (sx * 0.088, 0.0, 0.250), (sx * 0.088, 0.0, 0.140), pelvis)
        shin = add_b(f"Shin_{side}", (sx * 0.088, 0.0, 0.140), (sx * 0.088, 0.0, 0.055), thigh, connect=True)
        add_b(f"Foot_{side}", (sx * 0.088, 0.0, 0.055), (sx * 0.088, -0.095, 0.025), shin, connect=True)

    if has_tail:
        t1 = add_b("Tail_01", (0.0, 0.140, 0.275), (0.060, 0.315, 0.455), pelvis)
        t2 = add_b("Tail_02", (0.060, 0.315, 0.455), (0.125, 0.355, 0.720), t1, connect=True)
        add_b("Tail_03", (0.125, 0.355, 0.720), (0.145, 0.295, 0.960), t2, connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


# ---------------------------------------------------------------------------
# Charity Emblem: 3D Coral Heart + Bold White "5" (ZERO APPLE!)
# ---------------------------------------------------------------------------
def build_charity_heart5_emblem(arm_obj, col, mats, center, prefix):
    cx, cy, cz = center
    bm = bmesh.new()
    steps = 40
    layers = [(-0.18, 0.55), (-0.10, 0.90), (0.0, 1.00), (0.10, 0.90), (0.18, 0.55)]
    sc = 0.044
    rings = []
    for dy, k in layers:
        ring = []
        for i in range(steps):
            t = (i / steps) * 2.0 * math.pi
            hx = 16.0 * (math.sin(t) ** 3) / 17.0
            hz = (13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)) / 17.0
            ring.append(bm.verts.new((cx + hx * sc * k, cy + dy * sc, cz + hz * sc * k)))
        rings.append(ring)
    for li in range(len(rings) - 1):
        for i in range(steps):
            inext = (i + 1) % steps
            bm.faces.new((rings[li][i], rings[li][inext], rings[li + 1][inext], rings[li + 1][i]))
    cb = bm.verts.new((cx, cy - 0.22 * sc, cz + 0.04 * sc))
    cf = bm.verts.new((cx, cy + 0.22 * sc, cz + 0.04 * sc))
    for i in range(steps):
        inext = (i + 1) % steps
        bm.faces.new((cb, rings[0][inext], rings[0][i]))
        bm.faces.new((cf, rings[-1][i], rings[-1][inext]))
    build_mesh_obj(f"{prefix}_CharityHeart", bm, mats["heart_coral"], col, arm_obj, default_group="Chest", subsurf=1)

    # Unmistakable crisp bold "5" (sharp 90-degree top-left corner, flat top bar, vertical stem, round lower belly — NEVER reads as "S"!)
    bm5 = bmesh.new()
    y5 = cy - 0.0102
    s5 = 0.0215
    rad5 = (0.0042, 0.0036)
    # Stroke 1: Crisp flat horizontal top bar
    add_tube(
        bm5,
        [(cx + 0.56 * s5, y5, cz + 0.72 * s5), (cx + 0.05 * s5, y5, cz + 0.72 * s5), (cx - 0.44 * s5, y5, cz + 0.72 * s5)],
        [rad5, rad5, rad5],
        segs=14,
        cap_start=True,
        cap_end=True,
    )
    # Stroke 2: Crisp straight vertical left stem dropping cleanly from the sharp top-left corner
    add_tube(
        bm5,
        [(cx - 0.44 * s5, y5, cz + 0.72 * s5), (cx - 0.44 * s5, y5, cz + 0.40 * s5), (cx - 0.44 * s5, y5, cz + 0.12 * s5)],
        [rad5, rad5, rad5],
        segs=14,
        cap_start=True,
        cap_end=True,
    )
    # Crisp corner sphere at top-left junction so the 90-degree angle is razor-clean
    add_ellipsoid(bm5, (cx - 0.44 * s5, y5, cz + 0.72 * s5), (0.0044, 0.0038, 0.0044), u_segs=12, v_segs=8)
    # Stroke 3: Clean round lower belly of "5" starting from stem bottom -> arching right -> curving under
    belly_pts = [
        (cx - 0.44 * s5, y5, cz + 0.12 * s5),
        (cx - 0.05 * s5, y5, cz + 0.22 * s5),
        (cx + 0.40 * s5, y5, cz + 0.10 * s5),
        (cx + 0.56 * s5, y5, cz - 0.22 * s5),
        (cx + 0.36 * s5, y5, cz - 0.58 * s5),
        (cx - 0.08 * s5, y5, cz - 0.72 * s5),
        (cx - 0.50 * s5, y5, cz - 0.56 * s5),
    ]
    add_tube(bm5, belly_pts, [rad5] * len(belly_pts), segs=14, cap_start=True, cap_end=True)
    # subsurf=0 preserves the razor-sharp 90-degree top-left corner of the "5"!
    build_mesh_obj(f"{prefix}_CharityFive", bm5, mats["white_clean"], col, arm_obj, default_group="Chest", subsurf=0)


# ---------------------------------------------------------------------------
# Shared Garment: Woven Hoodie + V-Overlap Collar + Cozy Mitten-Paws + Sneakers
# ---------------------------------------------------------------------------
def build_hoodie_and_arms(arm_obj, col, mats, hoodie_mat, cuff_mat, cord_mat, paw_mat, prefix):
    bm = bmesh.new()
    z_steps, a_steps = 18, 38
    rings = []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = 0.225 + t * 0.340
        if t < 0.15:
            sub = t / 0.15
            prof = 0.92 + 0.10 * math.sin(sub * math.pi * 0.5)
        elif t < 0.68:
            sub = (t - 0.15) / 0.53
            prof = 1.02 + 0.04 * math.sin(sub * math.pi)
        else:
            sub = (t - 0.68) / 0.32
            prof = 1.02 - 0.26 * (sub * sub)
        rx = 0.188 * prof
        ry = 0.162 * prof
        y_off = -0.010 * math.sin(t * math.pi)
        row = []
        for ia in range(a_steps):
            ang = (ia / a_steps) * 2.0 * math.pi
            row.append(bm.verts.new((math.cos(ang) * rx, y_off + math.sin(ang) * ry, z)))
        rings.append(row)
    for iz in range(z_steps):
        for ia in range(a_steps):
            ian = (ia + 1) % a_steps
            bm.faces.new((rings[iz][ia], rings[iz][ian], rings[iz + 1][ian], rings[iz + 1][ia]))
    cb = bm.verts.new((0, 0, 0.220))
    ct = bm.verts.new((0, 0, 0.568))
    for ia in range(a_steps):
        ian = (ia + 1) % a_steps
        bm.faces.new((cb, rings[0][ian], rings[0][ia]))
        bm.faces.new((ct, rings[-1][ia], rings[-1][ian]))

    def torso_w(_i, co):
        w = min(1.0, max(0.0, (co.z - 0.25) / 0.14))
        return [("Chest", w), ("Pelvis", 1.0 - w)]

    build_mesh_obj(f"{prefix}_HoodieTorso", bm, hoodie_mat, col, arm_obj, weight_fn=torso_w, subsurf=1)

    bm_hem = bmesh.new()
    add_ribbed_cuff(bm_hem, (0, -0.002, 0.236), (0, 0, 1), 0.175, 0.046, ribs=38, rib_depth=0.0042)
    for v in bm_hem.verts:
        v.co.y *= 0.87
    build_mesh_obj(f"{prefix}_HoodieHem", bm_hem, cuff_mat, col, arm_obj, default_group="Pelvis", subsurf=1)

    bm_hood = bmesh.new()
    for sx, y_bias in ((-1.0, -0.005), (1.0, 0.004)):
        pts_c = [
            (-sx * 0.015, -0.148 + y_bias, 0.515),
            (sx * 0.055, -0.146 + y_bias, 0.542),
            (sx * 0.125, -0.088, 0.565),
            (sx * 0.155, 0.025, 0.556),
            (sx * 0.120, 0.140, 0.525),
            (0.0, 0.180, 0.495),
        ]
        rads_c = [(0.022, 0.020), (0.030, 0.026), (0.038, 0.032), (0.046, 0.038), (0.054, 0.046), (0.058, 0.050)]
        add_tube(bm_hood, pts_c, rads_c, segs=18)
    add_ellipsoid(bm_hood, (0.0, 0.165, 0.482), (0.145, 0.064, 0.072), rot=(0.24, 0, 0), u_segs=24, v_segs=14)
    build_mesh_obj(f"{prefix}_HoodCollar", bm_hood, hoodie_mat, col, arm_obj, default_group="Chest", subsurf=1)

    bm_pock = bmesh.new()
    p_rows = []
    for iz in range(7):
        tz = iz / 6
        z = 0.274 + tz * 0.090
        half_ang = 0.58 - tz * 0.18
        row = []
        for ix in range(13):
            tx = (ix / 12) * 2.0 - 1.0
            ang = -math.pi * 0.5 + tx * half_ang
            rx = 0.204
            ry = 0.178
            row.append(bm_pock.verts.new((math.cos(ang) * rx, -0.010 + math.sin(ang) * ry, z)))
        p_rows.append(row)
    for iz in range(6):
        for ix in range(12):
            bm_pock.faces.new((p_rows[iz][ix], p_rows[iz][ix + 1], p_rows[iz + 1][ix + 1], p_rows[iz + 1][ix]))
    pock_obj = build_mesh_obj(f"{prefix}_KangarooPocket", bm_pock, hoodie_mat, col, arm_obj, default_group="Chest", subsurf=0)
    sol = pock_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.012
    sol.offset = -1.0
    bev = pock_obj.modifiers.new("Subsurf", "SUBSURF")
    bev.levels = 1
    bev.render_levels = 1

    bm_cord = bmesh.new()
    for sx in (-0.026, 0.026):
        pts = [
            (sx, -0.145, 0.526),
            (sx * 1.15, -0.175, 0.478),
            (sx * 1.18, -0.184, 0.422),
        ]
        add_tube(bm_cord, pts, [(0.0082, 0.0082), (0.0078, 0.0078), (0.0078, 0.0078)], segs=12)
        add_ellipsoid(bm_cord, (sx * 1.18, -0.184, 0.412), (0.0095, 0.0095, 0.014), u_segs=12, v_segs=8)
    build_mesh_obj(f"{prefix}_Drawstrings", bm_cord, cord_mat, col, arm_obj, default_group="Chest", subsurf=1)

    build_charity_heart5_emblem(arm_obj, col, mats, (0.095, -0.158, 0.452), prefix)

    for side, sx in (("L", 1.0), ("R", -1.0)):
        bm_sl = bmesh.new()
        s_pts = [
            (sx * 0.132, 0.0, 0.486),
            (sx * 0.205, -0.002, 0.440),
            (sx * 0.265, -0.006, 0.394),
            (sx * 0.312, -0.011, 0.354),
        ]
        s_rads = [(0.075, 0.072), (0.068, 0.065), (0.060, 0.058), (0.054, 0.054)]
        add_tube(bm_sl, s_pts, s_rads, segs=22)

        def sleeve_w(_i, co, s_tag=side, sign=sx):
            ax = co.x * sign
            if ax < 0.165:
                w = min(1.0, max(0.0, (ax - 0.130) / 0.035))
                return [(f"UpperArm_{s_tag}", w), ("Chest", 1.0 - w)]
            if ax < 0.228:
                return [(f"UpperArm_{s_tag}", 1.0)]
            if ax < 0.268:
                w = (ax - 0.228) / 0.040
                return [(f"Forearm_{s_tag}", w), (f"UpperArm_{s_tag}", 1.0 - w)]
            return [(f"Forearm_{s_tag}", 1.0)]

        build_mesh_obj(f"{prefix}_Sleeve_{side}", bm_sl, hoodie_mat, col, arm_obj, weight_fn=sleeve_w, subsurf=1)

        bm_cf = bmesh.new()
        cuff_dir = Vector((sx * 0.77, -0.09, -0.63)).normalized()
        add_ribbed_cuff(bm_cf, (sx * 0.314, -0.011, 0.352), cuff_dir, 0.054, 0.038, ribs=20, rib_depth=0.0042)
        build_mesh_obj(f"{prefix}_Cuff_{side}", bm_cf, cuff_mat, col, arm_obj, default_group=f"Forearm_{side}", subsurf=1)

        bm_hand = bmesh.new()
        wrist = Vector((sx * 0.328, -0.012, 0.340))
        fwd = Vector((sx * 0.74, -0.10, -0.66)).normalized()
        palm_n = Vector((0.0, -1.0, 0.0))
        side_v = fwd.cross(palm_n).normalized() * sx

        palm_c = wrist + fwd * 0.038
        add_ellipsoid(bm_hand, palm_c, (0.046, 0.034, 0.044), rot=(0, sx * 0.65, 0), u_segs=22, v_segs=14)
        for lat, dep, flen, frad, spr in (
            (0.018, -0.003, 0.034, 0.0175, 0.08),
            (0.000, -0.005, 0.038, 0.0180, 0.00),
            (-0.018, -0.003, 0.032, 0.0170, -0.08),
        ):
            f_dir = (fwd + side_v * spr + palm_n * 0.14).normalized()
            f_base = palm_c + side_v * lat + palm_n * dep + fwd * 0.014
            add_tube(
                bm_hand,
                [f_base, f_base + f_dir * (flen * 0.55), f_base + f_dir * flen],
                [(frad * 1.02, frad * 0.96), (frad * 0.96, frad * 0.92), (frad * 0.80, frad * 0.78)],
                segs=14,
            )
        t_dir = (fwd * 0.50 + side_v * 0.72 + palm_n * 0.35).normalized()
        t_base = palm_c + side_v * 0.025 + palm_n * 0.012 - fwd * 0.005
        add_tube(
            bm_hand,
            [t_base, t_base + t_dir * 0.022, t_base + t_dir * 0.038],
            [(0.0185, 0.0175), (0.0170, 0.0165), (0.0145, 0.0140)],
            segs=14,
        )
        build_mesh_obj(f"{prefix}_Hand_{side}", bm_hand, paw_mat, col, arm_obj, default_group=f"Hand_{side}", subsurf=1)


def build_pants_and_sneakers(arm_obj, col, mats, pants_mat, shoe_accent_mat, prefix):
    bm_p = bmesh.new()
    add_ellipsoid(bm_p, (0, 0, 0.235), (0.168, 0.145, 0.080), u_segs=26, v_segs=14)
    for sx in (-0.088, 0.088):
        add_tube(
            bm_p,
            [(sx, 0.0, 0.245), (sx, 0.0, 0.165), (sx, 0.003, 0.100)],
            [(0.076, 0.074), (0.068, 0.066), (0.056, 0.056)],
            segs=22,
        )
        add_ellipsoid(bm_p, (sx, 0.003, 0.100), (0.061, 0.061, 0.018), u_segs=20, v_segs=10)

    def pants_w(_i, co):
        if co.z > 0.220 and abs(co.x) < 0.045:
            return [("Pelvis", 1.0)]
        s = "L" if co.x >= 0 else "R"
        if co.z < 0.135:
            return [(f"Shin_{s}", 1.0)]
        if co.z < 0.175:
            w = (0.175 - co.z) / 0.040
            return [(f"Shin_{s}", w), (f"Thigh_{s}", 1.0 - w)]
        w = min(1.0, max(0.0, (0.240 - co.z) / 0.055))
        return [(f"Thigh_{s}", w), ("Pelvis", 1.0 - w)]

    build_mesh_obj(f"{prefix}_Pants", bm_p, pants_mat, col, arm_obj, weight_fn=pants_w, subsurf=1)

    for side, sx in (("L", 0.088), ("R", -0.088)):
        bm_up = bmesh.new()
        add_tube(
            bm_up,
            [(sx, 0.048, 0.064), (sx, 0.005, 0.068), (sx, -0.050, 0.060), (sx, -0.102, 0.050)],
            [(0.060, 0.040), (0.068, 0.044), (0.072, 0.040), (0.062, 0.028)],
            segs=24,
        )
        add_ellipsoid(bm_up, (sx, 0.010, 0.096), (0.056, 0.062, 0.028), u_segs=20, v_segs=12)
        build_mesh_obj(f"{prefix}_ShoeUpper_{side}", bm_up, mats["shoe_white"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        bm_mid = bmesh.new()
        add_tube(
            bm_mid,
            [(sx, 0.056, 0.028), (sx, 0.0, 0.028), (sx, -0.060, 0.028), (sx, -0.112, 0.030)],
            [(0.066, 0.018), (0.074, 0.018), (0.078, 0.018), (0.068, 0.017)],
            segs=24,
        )
        build_mesh_obj(f"{prefix}_ShoeMidsole_{side}", bm_mid, mats["shoe_midsole"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        bm_out = bmesh.new()
        add_tube(
            bm_out,
            [(sx, 0.056, 0.008), (sx, 0.0, 0.008), (sx, -0.060, 0.008), (sx, -0.112, 0.009)],
            [(0.065, 0.009), (0.073, 0.009), (0.077, 0.009), (0.067, 0.008)],
            segs=24,
        )
        build_mesh_obj(f"{prefix}_ShoeOutsole_{side}", bm_out, mats["shoe_sole"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        bm_acc = bmesh.new()
        add_ellipsoid(bm_acc, (sx, 0.052, 0.066), (0.052, 0.022, 0.030), u_segs=18, v_segs=10)
        add_ellipsoid(bm_acc, (sx, -0.038, 0.098), (0.036, 0.020, 0.022), rot=(0.45, 0, 0), u_segs=14, v_segs=8)
        for ox in (-0.056, 0.056):
            add_ellipsoid(bm_acc, (sx + ox, -0.012, 0.058), (0.012, 0.048, 0.016), rot=(0.10, 0, 0), u_segs=14, v_segs=8)
        build_mesh_obj(f"{prefix}_ShoeAccent_{side}", bm_acc, shoe_accent_mat, col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        bm_lime = bmesh.new()
        for ox in (-0.060, 0.060):
            add_ellipsoid(bm_lime, (sx + ox, 0.008, 0.030), (0.010, 0.032, 0.009), u_segs=14, v_segs=8)
        build_mesh_obj(f"{prefix}_ShoeLimePop_{side}", bm_lime, mats["lime_accent"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        bm_lace = bmesh.new()
        for ly, lz in ((-0.036, 0.096), (-0.055, 0.087), (-0.074, 0.078)):
            add_tube(
                bm_lace,
                [(sx - 0.030, ly, lz), (sx, ly - 0.008, lz + 0.005), (sx + 0.030, ly, lz)],
                [(0.006, 0.005), (0.0065, 0.0055), (0.006, 0.005)],
                segs=10,
            )
        build_mesh_obj(f"{prefix}_ShoeLaces_{side}", bm_lace, mats["white_clean"], col, arm_obj, default_group=f"Foot_{side}")


# ---------------------------------------------------------------------------
# CHARACTER 1: SQUIRREL ("Белка-Выручайка")
# ---------------------------------------------------------------------------
def build_squirrel(col, mats):
    arm_obj = create_character_armature("Rig_Squirrel", col, has_tail=True)
    p = "SQ"

    build_pants_and_sneakers(arm_obj, col, mats, mats["pants_charcoal"], mats["hoodie_emerald"], p)
    build_hoodie_and_arms(
        arm_obj, col, mats,
        hoodie_mat=mats["hoodie_emerald"],
        cuff_mat=mats["hoodie_cuff_dark"],
        cord_mat=mats["lime_accent"],
        paw_mat=mats["sq_fur"],
        prefix=p,
    )

    bm_head = bmesh.new()
    u_segs, v_segs = 56, 36
    hc = Vector((0.0, 0.0, 0.805))
    # Calmer, confident eye placement: ~28% smaller and slightly wider apart (like Laser Mouse!)
    eye_l = Vector((0.122, -0.214, 0.812))
    eye_r = Vector((-0.122, -0.214, 0.812))

    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        cheek_w = 1.0 + 0.095 * math.exp(-((sp + 0.25) / 0.28) ** 2)
        rx = 0.256 * cheek_w
        ry = 0.244 * (1.0 + 0.03 * math.exp(-((sp + 0.22) / 0.28) ** 2))
        rz = 0.232
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            front = max(0.0, -s_th)
            snout_mask = (front ** 3.0) * math.exp(-((sp + 0.16) / 0.22) ** 2) * math.exp(-(c_th / 0.50) ** 2)
            pt.y -= 0.048 * snout_mask
            pt.z -= 0.005 * snout_mask

            for ec in (eye_l, eye_r):
                d_eye = (pt - ec).length
                if d_eye < 0.078:
                    recess = 0.026 * math.exp(-((d_eye / 0.042) ** 2.4))
                    rim = 0.0045 * math.exp(-(((d_eye - 0.052) / 0.014) ** 2))
                    pt += (pt - hc).normalized() * (rim - recess)

            row.append(bm_head.verts.new(pt))
        rings.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm_head.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))

    add_tube(bm_head, [(0, 0, 0.53), (0, 0, 0.62)], [(0.080, 0.076), (0.090, 0.086)], segs=18)
    build_mesh_obj(f"{p}_Head", bm_head, mats["sq_head"], col, arm_obj, default_group="Head", subsurf=1)

    # Calm, friendly, confident glossy black lens eyes (~28% smaller, slightly wider apart, zero anime exaggeration!)
    bm_eyes = bmesh.new()
    for sx in (-1.0, 1.0):
        add_ellipsoid(bm_eyes, (sx * 0.122, -0.214, 0.812), (0.042, 0.032, 0.046), rot=(0.03, 0.0, sx * 0.38), u_segs=32, v_segs=22)
    build_mesh_obj(f"{p}_EyesBlackLens", bm_eyes, mats["eye_lens"], col, arm_obj, default_group="Head", subsurf=1)

    bm_nose = bmesh.new()
    n_pts = [(-0.022, -0.275, 0.774), (0.0, -0.288, 0.768), (0.022, -0.275, 0.774)]
    add_tube(bm_nose, n_pts, [(0.015, 0.013), (0.022, 0.018), (0.015, 0.013)], segs=18)
    add_ellipsoid(bm_nose, (0.0, -0.281, 0.760), (0.021, 0.016, 0.013), u_segs=18, v_segs=12)
    build_mesh_obj(f"{p}_Nose", bm_nose, mats["nose_coral"], col, arm_obj, default_group="Head", subsurf=1)

    bm_mouth = bmesh.new()
    m_pts = [(-0.064, -0.249, 0.736), (-0.032, -0.266, 0.719), (0.0, -0.272, 0.714), (0.032, -0.266, 0.719), (0.064, -0.249, 0.736)]
    add_tube(bm_mouth, m_pts, [(0.0026, 0.0026), (0.0036, 0.0036), (0.0038, 0.0038), (0.0036, 0.0036), (0.0026, 0.0026)], segs=10)
    build_mesh_obj(f"{p}_Smile", bm_mouth, mats["mouth_line"], col, arm_obj, default_group="Head")

    bm_wh = bmesh.new()
    for sx in (-1.0, 1.0):
        for dz, dy_tip, z_tip in ((0.009, 0.018, 0.022), (0.0, 0.025, -0.002), (-0.009, 0.032, -0.028)):
            p0 = (sx * 0.074, -0.252, 0.744 + dz)
            p1 = (sx * 0.148, -0.244 + dy_tip * 0.4, 0.744 + dz + z_tip * 0.45)
            p2 = (sx * 0.232, -0.228 + dy_tip, 0.744 + dz + z_tip)
            add_tube(bm_wh, [p0, p1, p2], [(0.0024, 0.0024), (0.0018, 0.0018), (0.0007, 0.0007)], segs=8)
    build_mesh_obj(f"{p}_Whiskers", bm_wh, mats["whisker"], col, arm_obj, default_group="Head")

    # --- ONE CLEAN SIMPLE SCULPTED EAR FORM PER SIDE + SINGLE TIP TUFT (NO extra discs, NO crown tuft!) ---
    bm_ears, bm_tuft = bmesh.new(), bmesh.new()
    for sx in (-1.0, 1.0):
        ear_pivot = Vector((sx * 0.160, 0.005, 0.945))
        ear_rot = Euler((0.05, sx * 0.32, -sx * 0.14), "XYZ").to_matrix()
        u_e, v_e = 28, 16
        erows = []
        for iv in range(v_e + 1):
            t = iv / v_e
            # Clean sleek pointed-teardrop squirrel ear (smooth taper into head, zero extra circular discs!)
            w_x = (0.074 * math.sin(t * math.pi * 0.86 + 0.24)) * (1.0 - 0.42 * (t ** 1.8))
            d_y = 0.032 * math.sin(t * math.pi * 0.84 + 0.26)
            z_l = t * 0.210 - 0.032
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                lx = math.cos(ang) * max(w_x, 0.004)
                ly = math.sin(ang) * max(d_y, 0.004)
                # Subtle front dish concavity built directly into the single ear mesh
                if math.sin(ang) < 0 and 0.18 < t < 0.82:
                    dish = (-math.sin(ang)) * math.sin(((t - 0.18) / 0.64) * math.pi)
                    ly += 0.015 * dish
                row.append(bm_ears.verts.new(ear_pivot + ear_rot @ Vector((lx, ly, z_l))))
            erows.append(row)
        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))
        tip_v = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0, 0, 0.184)))
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            bm_ears.faces.new((tip_v, erows[-1][iu], erows[-1][iun]))

        # Single crisp sculpted tuft seamlessly extending the ear tip
        tp0 = ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.160))
        tp1 = ear_pivot + ear_rot @ Vector((sx * 0.006, 0.004, 0.205))
        tp2 = ear_pivot + ear_rot @ Vector((sx * 0.018, 0.008, 0.242))
        add_tube(bm_tuft, [tp0, tp1, tp2], [(0.022, 0.016), (0.017, 0.013), (0.003, 0.003)], segs=16)

    build_mesh_obj(f"{p}_Ears", bm_ears, mats["sq_fur"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_EarTufts", bm_tuft, mats["sq_tuft"], col, arm_obj, default_group="Head", subsurf=1)

    # 1 Signature Accessory: Sleek Lime Headband
    bm_hb = bmesh.new()
    hb_pts, hb_rads = [], []
    steps_hb = 44
    for i in range(steps_hb):
        ang = (i / steps_hb) * 2.0 * math.pi
        frontness = -math.sin(ang)
        z = 0.858 + frontness * 0.098
        sp = max(-0.92, min(0.92, (z - hc.z) / 0.232))
        cp = math.sqrt(max(0.05, 1.0 - sp * sp))
        rx = 0.264 * cp + 0.010
        ry = 0.252 * cp + 0.010
        hb_pts.append((math.cos(ang) * rx, math.sin(ang) * ry, z))
        w_band = 0.030 + max(0.0, frontness) * 0.013
        hb_rads.append((0.014, w_band))
    add_tube(bm_hb, hb_pts, hb_rads, segs=18, closed_loop=True)
    build_mesh_obj(f"{p}_Headband", bm_hb, mats["lime_accent"], col, arm_obj, default_group="Head", subsurf=1)

    bm_tail = bmesh.new()
    t_pts = [
        (0.000, 0.135, 0.275),
        (0.035, 0.245, 0.345),
        (0.088, 0.345, 0.495),
        (0.145, 0.375, 0.695),
        (0.185, 0.335, 0.895),
        (0.195, 0.265, 1.035),
        (0.188, 0.365, 1.135),
        (0.175, 0.475, 1.075),
        (0.165, 0.510, 0.995),
    ]
    t_rads = [
        (0.052, 0.050),
        (0.090, 0.084),
        (0.135, 0.125),
        (0.168, 0.152),
        (0.175, 0.154),
        (0.142, 0.126),
        (0.102, 0.090),
        (0.058, 0.050),
        (0.026, 0.022),
    ]
    add_tube(bm_tail, t_pts, t_rads, segs=28, cap_start=True, cap_end=True)

    def tail_w(_i, co):
        if co.z < 0.45:
            return [("Tail_01", 1.0)]
        if co.z < 0.74:
            w = (co.z - 0.45) / 0.29
            return [("Tail_02", w), ("Tail_01", 1.0 - w)]
        w = min(1.0, (co.z - 0.74) / 0.22)
        return [("Tail_03", w), ("Tail_02", 1.0 - w)]

    build_mesh_obj(f"{p}_SculptedTail", bm_tail, mats["sq_tail"], col, arm_obj, weight_fn=tail_w, subsurf=1)
    return arm_obj


# ---------------------------------------------------------------------------
# CHARACTER 2: HEDGEHOG ("Ёжик-Выручайка") — Matching Soft-Touch Companion!
# ---------------------------------------------------------------------------
def build_hedgehog(col, mats):
    arm_obj = create_character_armature("Rig_Hedgehog", col, has_tail=False)
    p = "HG"

    # Complementary X5 palette: warm cream hoodie + deep emerald ribbed cuffs/hem + lime drawstrings + navy joggers!
    build_pants_and_sneakers(arm_obj, col, mats, mats["pants_navy"], mats["hoodie_emerald"], p)
    build_hoodie_and_arms(
        arm_obj, col, mats,
        hoodie_mat=mats["hoodie_cream"],
        cuff_mat=mats["hoodie_emerald"],
        cord_mat=mats["lime_accent"],
        paw_mat=mats["hg_face"],
        prefix=p,
    )

    # --- SCULPTED HEDGEHOG HEAD (same ~43% scale, soft-touch cream face + cute snout + recessed eye orbits) ---
    bm_head = bmesh.new()
    u_segs, v_segs = 56, 36
    hc = Vector((0.0, 0.0, 0.805))
    # Same calm, confident eye rules for Hedgehog (~28% smaller, slightly wider apart!)
    eye_l = Vector((0.118, -0.218, 0.818))
    eye_r = Vector((-0.118, -0.218, 0.818))

    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        cheek_w = 1.0 + 0.075 * math.exp(-((sp + 0.22) / 0.28) ** 2)
        rx = 0.252 * cheek_w
        ry = 0.244
        rz = 0.230
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            # Cute softly-pointed hedgehog snout protruding cleanly forward (-Y)
            front = max(0.0, -s_th)
            snout_mask = (front ** 3.2) * math.exp(-((sp + 0.14) / 0.22) ** 2) * math.exp(-(c_th / 0.45) ** 2)
            pt.y -= 0.068 * snout_mask
            pt.z += 0.008 * snout_mask

            for ec in (eye_l, eye_r):
                d_eye = (pt - ec).length
                if d_eye < 0.076:
                    recess = 0.025 * math.exp(-((d_eye / 0.041) ** 2.4))
                    rim = 0.0045 * math.exp(-(((d_eye - 0.050) / 0.014) ** 2))
                    pt += (pt - hc).normalized() * (rim - recess)

            row.append(bm_head.verts.new(pt))
        rings.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm_head.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))

    add_tube(bm_head, [(0, 0, 0.53), (0, 0, 0.62)], [(0.080, 0.076), (0.090, 0.086)], segs=18)
    build_mesh_obj(f"{p}_Head", bm_head, mats["hg_face"], col, arm_obj, default_group="Head", subsurf=1)

    # --- CALM GLOSSY BLACK LENS EYES (Exact unified family style!) ---
    bm_eyes = bmesh.new()
    for sx in (-1.0, 1.0):
        add_ellipsoid(bm_eyes, (sx * 0.118, -0.218, 0.818), (0.041, 0.031, 0.044), rot=(0.03, 0.0, sx * 0.36), u_segs=32, v_segs=22)
    build_mesh_obj(f"{p}_EyesBlackLens", bm_eyes, mats["eye_lens"], col, arm_obj, default_group="Head", subsurf=1)

    # --- GLOSSY DARK ESPRESSO BUTTON NOSE AT SNOUT TIP ---
    bm_nose = bmesh.new()
    add_ellipsoid(bm_nose, (0.0, -0.312, 0.782), (0.028, 0.024, 0.022), u_segs=20, v_segs=14)
    build_mesh_obj(f"{p}_Nose", bm_nose, mats["nose_dark"], col, arm_obj, default_group="Head", subsurf=1)

    # --- RAZOR-THIN SMILE CREASE ---
    bm_mouth = bmesh.new()
    m_pts = [(-0.060, -0.256, 0.742), (-0.028, -0.276, 0.726), (0.0, -0.282, 0.721), (0.028, -0.276, 0.726), (0.060, -0.256, 0.742)]
    add_tube(bm_mouth, m_pts, [(0.0026, 0.0026), (0.0036, 0.0036), (0.0038, 0.0038), (0.0036, 0.0036), (0.0026, 0.0026)], segs=10)
    build_mesh_obj(f"{p}_Smile", bm_mouth, mats["mouth_line"], col, arm_obj, default_group="Head")

    # --- CUTE ROUND CUP-SHAPED HEDGEHOG EARS ---
    bm_ears, bm_ear_in = bmesh.new(), bmesh.new()
    for sx in (-1.0, 1.0):
        add_ellipsoid(bm_ears, (sx * 0.246, -0.022, 0.878), (0.056, 0.032, 0.058), rot=(0.04, sx * 0.15, sx * 0.28), u_segs=20, v_segs=14)
        add_ellipsoid(bm_ear_in, (sx * 0.248, -0.044, 0.876), (0.034, 0.016, 0.036), rot=(0.04, sx * 0.15, sx * 0.28), u_segs=16, v_segs=10)
    build_mesh_obj(f"{p}_Ears", bm_ears, mats["hg_face"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_EarInner", bm_ear_in, mats["hg_ear_in"], col, arm_obj, default_group="Head", subsurf=1)

    # --- SIGNATURE SCULPTED TOY TEARDROP-CONE QUILLS (Smooth toy shapes, ZERO hairy spikes!) ---
    # Inner dome shell covering crown & back of head so zero gaps appear between quills
    bm_cap = bmesh.new()
    add_ellipsoid(bm_cap, (0.0, 0.038, 0.835), (0.264, 0.258, 0.242), u_segs=30, v_segs=20)
    build_mesh_obj(f"{p}_QuillBaseCap", bm_cap, mats["hg_quill"], col, arm_obj, default_group="Head", subsurf=1)

    bm_qa, bm_qb = bmesh.new(), bmesh.new()

    def add_drop_quill(bm_t, base, direction, length=0.140, radius=0.052):
        d = direction.normalized()
        pts = [
            base - d * 0.015,
            base + d * (length * 0.36),
            base + d * (length * 0.74),
            base + d * length,
        ]
        rads = [
            (radius * 0.88, radius * 0.88),
            (radius * 1.00, radius * 0.96),
            (radius * 0.56, radius * 0.54),
            (radius * 0.14, radius * 0.14),
        ]
        add_tube(bm_t, pts, rads, segs=16, cap_start=True, cap_end=True)

    q_origin = Vector((0.0, 0.035, 0.832))
    # Row 1: Front-crown halo (clean cute stylized crown fringe framing the face!)
    for i in range(7):
        t = (i / 6) * 2.0 - 1.0
        ang = -math.pi * 0.5 + t * 1.12
        el = 0.66 + (1.0 - abs(t)) * 0.16
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_origin + Vector((nrm.x * 0.23, nrm.y * 0.22, nrm.z * 0.21))
        d = (nrm + Vector((0.0, 0.45, 0.28))).normalized()
        add_drop_quill(bm_qb if i % 2 else bm_qa, pos, d, length=0.135, radius=0.048)

    # Row 2: Upper-mid sides & top back
    for i in range(9):
        t = (i / 8) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.56
        el = 0.52
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_origin + Vector((nrm.x * 0.24, nrm.y * 0.23, nrm.z * 0.21))
        d = (nrm + Vector((0.0, 0.38, 0.16))).normalized()
        add_drop_quill(bm_qa if i % 2 else bm_qb, pos, d, length=0.155, radius=0.054)

    # Row 3: Mid equator back & cheeks-behind-ears
    for i in range(9):
        t = (i / 8) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.44
        el = 0.08
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_origin + Vector((nrm.x * 0.24, nrm.y * 0.23, nrm.z * 0.21))
        d = (nrm + Vector((0.0, 0.32, -0.04))).normalized()
        add_drop_quill(bm_qb if i % 2 else bm_qa, pos, d, length=0.155, radius=0.056)

    # Row 4: Lower nape back ring
    for i in range(7):
        t = (i / 6) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.12
        el = -0.34
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_origin + Vector((nrm.x * 0.22, nrm.y * 0.22, nrm.z * 0.20))
        d = (nrm + Vector((0.0, 0.28, -0.18))).normalized()
        add_drop_quill(bm_qa if i % 2 else bm_qb, pos, d, length=0.140, radius=0.052)

    # Row 5: Subtle bottom nape fringe so rear hairline feels lush & complete
    for i in range(5):
        t = (i / 4) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 0.85
        el = -0.58
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_origin + Vector((nrm.x * 0.20, nrm.y * 0.20, nrm.z * 0.18))
        d = (nrm + Vector((0.0, 0.22, -0.28))).normalized()
        add_drop_quill(bm_qb if i % 2 else bm_qa, pos, d, length=0.105, radius=0.044)

    # Top-back crown trio
    for ox, oy in ((-0.075, 0.055), (0.075, 0.055), (0.0, 0.130)):
        pos = q_origin + Vector((ox, oy, 0.205))
        add_drop_quill(bm_qb, pos, Vector((ox * 1.1, 0.55, 0.85)), length=0.145, radius=0.054)

    build_mesh_obj(f"{p}_QuillsPrimary", bm_qa, mats["hg_quill"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_QuillsAccent", bm_qb, mats["hg_quill_hi"], col, arm_obj, default_group="Head", subsurf=1)

    # --- 1 SIGNATURE ACCESSORY: SLEEK X5 WHITE-AND-LIME NECK HEADPHONES! ---
    bm_hp_w, bm_hp_l, bm_hp_c = bmesh.new(), bmesh.new(), bmesh.new()
    # Curved sleek headband wrapping cleanly behind neck over hoodie collar
    arc_pts = []
    for i in range(21):
        t = i / 20
        ang = -0.32 + t * (math.pi + 0.64)  # front-left -> back -> front-right
        cx = math.cos(ang) * 0.175
        cy = math.sin(ang) * 0.165 + 0.015
        cz = 0.578 - max(0.0, math.sin(ang)) * 0.025
        arc_pts.append((cx, cy, cz))
    add_tube(bm_hp_w, arc_pts, [(0.015, 0.022)] * len(arc_pts), segs=16)

    for sx in (-1.0, 1.0):
        # Outer white earcup shell
        add_ellipsoid(bm_hp_w, (sx * 0.158, -0.068, 0.570), (0.028, 0.052, 0.054), rot=(0.15, sx * 0.15, sx * 0.55), u_segs=22, v_segs=14)
        # Signature vibrant lime-green ring/cap accent on outer earcup
        add_ellipsoid(bm_hp_l, (sx * 0.176, -0.080, 0.570), (0.014, 0.036, 0.038), rot=(0.15, sx * 0.15, sx * 0.55), u_segs=20, v_segs=12)
        # Soft dark cushion facing inward toward collar
        add_ellipsoid(bm_hp_c, (sx * 0.138, -0.056, 0.570), (0.020, 0.048, 0.050), rot=(0.15, sx * 0.15, sx * 0.55), u_segs=20, v_segs=12)

    build_mesh_obj(f"{p}_HeadphonesShell", bm_hp_w, mats["white_clean"], col, arm_obj, default_group="Chest", subsurf=1)
    build_mesh_obj(f"{p}_HeadphonesLime", bm_hp_l, mats["lime_accent"], col, arm_obj, default_group="Chest", subsurf=1)
    build_mesh_obj(f"{p}_HeadphonesCushion", bm_hp_c, mats["hp_cushion"], col, arm_obj, default_group="Chest", subsurf=1)

    return arm_obj


# ---------------------------------------------------------------------------
# Posing Engine (Calibrated World-Axis Euler -> Local Bone Quaternions)
# ---------------------------------------------------------------------------
def apply_pose(arm_obj, pose_spec):
    bpy.context.view_layer.objects.active = arm_obj
    pb = arm_obj.pose.bones
    for b in pb.values():
        b.rotation_mode = "QUATERNION"
        b.location = (0.0, 0.0, 0.0)
        b.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        b.scale = (1.0, 1.0, 1.0)

    for bname, spec in pose_spec.items():
        if bname not in pb:
            continue
        pbone = pb[bname]
        bone = arm_obj.data.bones[bname]
        if "loc" in spec:
            pbone.location = bone.matrix_local.to_3x3().inverted() @ Vector(spec["loc"])
        if "wrot" in spec:
            wx, wy, wz = spec["wrot"]
            m_world = Euler((wx, wy, wz), "XYZ").to_matrix().to_4x4()
            bm_rest = bone.matrix_local
            local_mat = bm_rest.inverted() @ m_world @ bm_rest
            pbone.rotation_quaternion = local_mat.to_quaternion()
        if "scale" in spec:
            pbone.scale = spec["scale"]

    bpy.context.view_layer.update()


POSES = {
    "neutral": {
        "Head": {"wrot": (0.03, 0.0, 0.0)},
        "UpperArm_L": {"wrot": (0.0, 0.34, -0.05)},
        "Forearm_L": {"wrot": (0.0, 0.16, 0.10)},
        "Hand_L": {"wrot": (0.0, 0.10, 0.18)},
        "UpperArm_R": {"wrot": (0.0, -0.34, 0.05)},
        "Forearm_R": {"wrot": (0.0, -0.16, -0.10)},
        "Hand_R": {"wrot": (0.0, -0.10, -0.18)},
    },
    # 1. Arms crossed confidently horizontally across upper belly/chest (stacked forearms!)
    "arms_crossed": {
        "Chest": {"wrot": (-0.03, 0.0, 0.08)},
        "Head": {"wrot": (0.05, -0.07, -0.10)},
        "UpperArm_L": {"loc": (-0.012, -0.052, 0.015), "wrot": (0.04, -0.12, -1.22), "scale": (1.0, 1.15, 1.0)},
        "Forearm_L": {"wrot": (0.06, -0.78, -1.58), "scale": (1.0, 1.32, 1.0)},
        "Hand_L": {"wrot": (0.0, -0.25, -0.35)},
        "UpperArm_R": {"loc": (0.012, -0.082, -0.030), "wrot": (0.04, 0.02, 1.20), "scale": (1.0, 1.16, 1.0)},
        "Forearm_R": {"wrot": (0.06, 0.72, 1.58), "scale": (1.0, 1.32, 1.0)},
        "Hand_R": {"wrot": (0.0, 0.25, 0.35)},
        "Tail_01": {"wrot": (0.0, 0.0, 0.12)},
    },
    # 2. Joyful jump with high friendly wave (arm cleanly clear of cheek!)
    "jump_wave": {
        "Root": {"loc": (0.0, 0.0, 0.15), "wrot": (0.04, -0.06, -0.06)},
        "Chest": {"wrot": (-0.04, -0.04, -0.05)},
        "Head": {"wrot": (0.08, 0.07, 0.09)},
        "UpperArm_L": {"wrot": (-0.12, -1.02, -0.22)},
        "Forearm_L": {"wrot": (-0.08, -0.32, -0.12)},
        "Hand_L": {"wrot": (0.0, -0.10, 0.20)},
        "UpperArm_R": {"wrot": (0.15, 0.32, 0.34)},
        "Forearm_R": {"wrot": (-0.12, 0.25, 0.22)},
        "Thigh_L": {"wrot": (-0.65, 0.0, 0.12)},
        "Shin_L": {"wrot": (0.85, 0.0, 0.0)},
        "Thigh_R": {"wrot": (0.34, 0.0, -0.10)},
        "Shin_R": {"wrot": (0.62, 0.0, 0.0)},
        "Tail_01": {"wrot": (-0.18, 0.0, -0.10)},
    },
    # 3. Making a clear cute heart with both hands right in front of center chest (thumbs inward-down, fingers arched inward-up!)
    "hand_heart": {
        "Chest": {"wrot": (0.04, 0.0, 0.0)},
        "Head": {"wrot": (0.06, 0.06, 0.04)},
        "UpperArm_L": {"loc": (-0.014, -0.068, 0.015), "wrot": (0.0, -0.35, -1.04), "scale": (1.0, 1.18, 1.0)},
        "Forearm_L": {"wrot": (0.0, -0.68, -1.26), "scale": (1.0, 1.24, 1.0)},
        "Hand_L": {"wrot": (-0.25, -1.18, -0.22)},
        "UpperArm_R": {"loc": (0.014, -0.068, 0.015), "wrot": (0.0, 0.35, 1.04), "scale": (1.0, 1.18, 1.0)},
        "Forearm_R": {"wrot": (0.0, 0.68, 1.26), "scale": (1.0, 1.24, 1.0)},
        "Hand_R": {"wrot": (-0.25, 1.18, 0.22)},
        "Tail_01": {"wrot": (0.0, 0.0, 0.08)},
    },
}


# ---------------------------------------------------------------------------
# Dark Reflective Studio Stage + Dual-Softbox Eye-Reflection Lighting
# ---------------------------------------------------------------------------
def build_dark_studio(col_stage, mats):
    bm_f = bmesh.new()
    bmesh.ops.create_grid(bm_f, x_segments=2, y_segments=2, size=8.0)
    floor = build_mesh_obj("Studio_DarkFloor", bm_f, mats["dark_floor"], col_stage, subsurf=0)

    bm_w = bmesh.new()
    rows = []
    for k in range(10):
        t = k / 9
        ang = -0.65 + t * 1.30
        x = math.sin(ang) * 5.2
        y = 2.6 + (1.0 - math.cos(ang)) * -1.4
        rows.append((bm_w.verts.new((x, y, -0.1)), bm_w.verts.new((x, y, 5.0))))
    for k in range(len(rows) - 1):
        bm_w.faces.new((rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]))
    wall = build_mesh_obj("Studio_DarkWall", bm_w, mats["dark_wall"], col_stage, subsurf=1)
    return floor, wall


def setup_studio_lighting(col_lights):
    def add_area(name, loc, target, energy, sx, sy, color, spread=math.radians(110), glossy=True, diffuse=True, shape="RECTANGLE"):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.shape = shape
        ld.size = sx
        if shape == "RECTANGLE":
            ld.size_y = sy
        ld.color = color
        if hasattr(ld, "spread"):
            ld.spread = spread
        lo = bpy.data.objects.new(name, ld)
        col_lights.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        if hasattr(lo, "visible_glossy"):
            lo.visible_glossy = glossy
        if hasattr(lo, "visible_diffuse"):
            lo.visible_diffuse = diffuse
        return lo

    # Key Softbox: silky diffuse lighting WITHOUT creating a huge multi-square glare in the eyes
    add_area("LGT_Key_Main", (-1.55, -2.50, 2.00), (0.0, 0.0, 0.72), energy=155.0, sx=1.30, sy=1.65, color=(1.0, 0.97, 0.92), glossy=False, diffuse=True)
    # Single compact round catchlight disk -> produces EXACTLY ONE small clean round highlight in each black lens eye!
    add_area("LGT_Eye_SingleBlik", (-1.05, -2.65, 1.78), (0.0, 0.0, 0.80), energy=105.0, sx=0.38, sy=0.38, color=(1.0, 0.99, 0.97), glossy=True, diffuse=False, shape="DISK")
    # Gentle cool fill (diffuse only -> zero extra catchlights in eyes!)
    add_area("LGT_Fill_Soft", (2.25, -2.00, 1.35), (0.0, 0.0, 0.68), energy=65.0, sx=2.2, sy=1.8, color=(0.88, 0.97, 1.0), glossy=False, diffuse=True)
    # Crisp Lime-Green X5 Rim Light (back-left)
    add_area("LGT_Rim_Lime", (-1.60, 1.75, 1.65), (0.0, 0.0, 0.72), energy=220.0, sx=1.5, sy=1.6, color=(0.68, 1.0, 0.35), glossy=True, diffuse=True)
    # Warm Amber Rim Light (back-right)
    add_area("LGT_Rim_Warm", (1.70, 1.75, 1.75), (0.0, 0.0, 0.72), energy=175.0, sx=1.5, sy=1.6, color=(1.0, 0.82, 0.56), glossy=True, diffuse=True)
    # Subtle emerald glow on dark backdrop wall
    add_area("LGT_Backdrop_Glow", (0.0, 0.85, 0.85), (0.0, 2.60, 0.95), energy=65.0, sx=1.1, sy=1.1, color=(0.25, 0.88, 0.36), spread=math.radians(80), glossy=False, diffuse=True)

    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("VibeStudioWorld")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#060E09")
    bg.inputs["Strength"].default_value = 0.16


def configure_cycles(samples=32, res_x=1200, res_y=1600, transparent=False):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.035
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 512
    scene.render.use_persistent_data = False

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = -0.16


def add_cam(col_cams, name, loc, target, lens=76.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = 36.0
    co = bpy.data.objects.new(name, cd)
    col_cams.objects.link(co)
    co.location = loc
    co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return co


def set_stage_visible(stage_objs, visible):
    for obj in stage_objs:
        obj.hide_render = not visible
        obj.hide_viewport = not visible


def build_scene_for_char(char_name):
    clear_scene()
    col_char = get_col("COL_Characters")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    floor, wall = build_dark_studio(col_stage, mats)
    setup_studio_lighting(col_lights)
    arm = build_squirrel(col_char, mats) if char_name == "squirrel" else build_hedgehog(col_char, mats)
    cam = add_cam(col_cams, "CAM_Portrait", (0.0, -3.25, 0.82), (0.0, 0.0, 0.65), lens=74.0)
    bpy.context.scene.camera = cam
    return arm, [floor, wall], cam


# Exact 10 shot definitions per character (4 neutral turnarounds + 3 poses front & back)
SHOT_SPECS = [
    ("neutral_front", "neutral", 0.0),
    ("neutral_34", "neutral", -0.58),
    ("neutral_side", "neutral", -math.pi * 0.5),
    ("neutral_back", "neutral", math.pi),
    ("pose_arms_crossed_front", "arms_crossed", -0.18),
    ("pose_arms_crossed_back", "arms_crossed", math.pi - 0.18),
    ("pose_jump_wave_front", "jump_wave", -0.16),
    ("pose_jump_wave_back", "jump_wave", math.pi - 0.16),
    ("pose_hand_heart_front", "hand_heart", 0.0),
    ("pose_hand_heart_back", "hand_heart", math.pi),
]


def run_check_poses():
    """Fast 480x600 QA pass to visually inspect Hedgehog + all 3 poses before 1600px production!"""
    qa_dir = "/Users/shalioner/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/48b1d33c-b0b4-4d3f-9464-b98b9ef9379e/scratch/qa_poses"
    os.makedirs(qa_dir, exist_ok=True)

    # 1. Squirrel 3 poses (front)
    sq_arm, stage, _ = build_scene_for_char("squirrel")
    configure_cycles(samples=24, res_x=480, res_y=600, transparent=False)
    set_stage_visible(stage, True)
    for shot_name, pose_key, rot_z in (
        ("sq_arms_crossed", "arms_crossed", -0.18),
        ("sq_jump_wave", "jump_wave", -0.16),
        ("sq_hand_heart", "hand_heart", 0.0),
        ("sq_neutral_back", "neutral", math.pi),
    ):
        t0 = time.time()
        apply_pose(sq_arm, POSES[pose_key])
        sq_arm.rotation_euler = (0.0, 0.0, rot_z)
        out = os.path.join(qa_dir, f"{shot_name}.png")
        bpy.context.scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print(f"QA {out} ({time.time() - t0:.1f}s)")

    # 2. Hedgehog turnaround + poses
    hg_arm, stage, _ = build_scene_for_char("hedgehog")
    configure_cycles(samples=24, res_x=480, res_y=600, transparent=False)
    set_stage_visible(stage, True)
    for shot_name, pose_key, rot_z in (
        ("hg_neutral_front", "neutral", 0.0),
        ("hg_neutral_34", "neutral", -0.58),
        ("hg_neutral_back", "neutral", math.pi),
        ("hg_jump_wave", "jump_wave", -0.16),
    ):
        t0 = time.time()
        apply_pose(hg_arm, POSES[pose_key])
        hg_arm.rotation_euler = (0.0, 0.0, rot_z)
        out = os.path.join(qa_dir, f"{shot_name}.png")
        bpy.context.scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print(f"QA {out} ({time.time() - t0:.1f}s)")


def run_full_character(char_name, samples=32, res_x=1280, res_y=1600, only_pass="both", force=False):
    arm, stage, _ = build_scene_for_char(char_name)
    out_dark = os.path.join(OUT_ROOT, char_name, "dark")
    out_rgba = os.path.join(OUT_ROOT, char_name, "transparent")
    os.makedirs(out_dark, exist_ok=True)
    os.makedirs(out_rgba, exist_ok=True)

    # Save clean compressed .blend in neutral pose
    apply_pose(arm, POSES["neutral"])
    arm.rotation_euler = (0.0, 0.0, 0.0)
    set_stage_visible(stage, True)
    blend_path = os.path.join(OUT_ROOT, f"{char_name}_vibe_v1.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print(f"SAVED_BLEND {blend_path} ({os.path.getsize(blend_path)} bytes)", flush=True)

    if only_pass in ("both", "dark"):
        configure_cycles(samples=samples, res_x=res_x, res_y=res_y, transparent=False)
        set_stage_visible(stage, True)
        for shot_name, pose_key, rot_z in SHOT_SPECS:
            out_path = os.path.join(out_dark, f"{char_name}_{shot_name}_dark.png")
            if (not force) and os.path.exists(out_path) and os.path.getsize(out_path) > 50_000:
                print(f"SKIP_EXISTING {out_path}", flush=True)
                continue
            t0 = time.time()
            apply_pose(arm, POSES[pose_key])
            arm.rotation_euler = (0.0, 0.0, rot_z)
            bpy.context.scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)

    if only_pass in ("both", "rgba"):
        configure_cycles(samples=samples, res_x=res_x, res_y=res_y, transparent=True)
        set_stage_visible(stage, False)
        for shot_name, pose_key, rot_z in SHOT_SPECS:
            out_path = os.path.join(out_rgba, f"{char_name}_{shot_name}_rgba.png")
            if (not force) and os.path.exists(out_path) and os.path.getsize(out_path) > 50_000:
                print(f"SKIP_EXISTING {out_path}", flush=True)
                continue
            t0 = time.time()
            apply_pose(arm, POSES[pose_key])
            arm.rotation_euler = (0.0, 0.0, rot_z)
            bpy.context.scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", default="check_poses", choices=["check_poses", "preview_eyes", "full_squirrel", "full_hedgehog", "full"])
    parser.add_argument("--only-pass", default="both", choices=["both", "dark", "rgba"])
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(extra)

    if args.mode == "check_poses":
        run_check_poses()
    elif args.mode == "preview_eyes":
        arm, stage, _ = build_scene_for_char("squirrel")
        configure_cycles(samples=28, res_x=800, res_y=1000, transparent=False)
        set_stage_visible(stage, True)
        apply_pose(arm, POSES["neutral"])
        out_dir = os.path.join(OUT_ROOT, "squirrel")
        os.makedirs(out_dir, exist_ok=True)
        for tag, rz in (("front", 0.0), ("34", -0.58)):
            t0 = time.time()
            arm.rotation_euler = (0.0, 0.0, rz)
            out_path = os.path.join(out_dir, f"preview_eyes_{tag}_dark.png")
            bpy.context.scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)
    elif args.mode == "full_squirrel":
        run_full_character("squirrel", samples=args.samples, res_x=args.res_x, res_y=args.res_y, only_pass=args.only_pass, force=args.force)
    elif args.mode == "full_hedgehog":
        run_full_character("hedgehog", samples=args.samples, res_x=args.res_x, res_y=args.res_y, only_pass=args.only_pass, force=args.force)
    elif args.mode == "full":
        run_full_character("squirrel", samples=args.samples, res_x=args.res_x, res_y=args.res_y, only_pass=args.only_pass, force=args.force)
        run_full_character("hedgehog", samples=args.samples, res_x=args.res_x, res_y=args.res_y, only_pass=args.only_pass, force=args.force)


if __name__ == "__main__":
    main()
