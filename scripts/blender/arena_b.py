"""Arena Direction B ("Tamagotchi Alien Logic" Squirrel) — 100% Procedural Blender 5.3 Script.

Outputs (waist-up portrait, 1280x1600, dark graphite gradient backdrop):
  - art/mascots/arena/B/squirrel_b_front.png
  - art/mascots/arena/B/squirrel_b_34.png

Design principles (Direction B — v2 refined):
  - Huge clean spherical head (~52% of full virtual height; zero visible neck).
  - Single-color dead-matte muted warm squirrel-ginger skin (roughness ~0.73, zero SSS, zero coat/latex shine).
  - Large glossy jet-black lens eyes deeply inset into sculpted soft-rimmed sockets,
    placed below the head equator with lush twin studio catchlights (matching alien_front.png).
  - Cheerful sculpted smile dimple + tiny soft matte-satin cocoa button nose + gentle relaxed brows.
  - Upright plush rounded squirrel ears with soft concave warm-apricot matte inner dishes.
  - Simple soft S-curved squirrel tail behind the back, clearly readable on the 3/4 view.
  - Tiny compact torso in a minimalist warm chalk-cream boxy tee with sleek short sleeves & droplet paws.
  - Ultra-soft diffused studio lighting over a deep neutral dark-graphite gradient cyclorama,
    framed cleanly waist-up at 1280x1600.
"""

import argparse
import math
import os
import sys
import time
import bpy
import bmesh
from mathutils import Euler, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "art", "mascots", "arena", "B")


# ---------------------------------------------------------------------------
# Color Utilities
# ---------------------------------------------------------------------------
def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str):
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
    ):
        for item in list(datablocks):
            datablocks.remove(item)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def get_col(name: str):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


# ---------------------------------------------------------------------------
# Materials (Matte Tamagotchi Skin, Deep Black Lens, Clean Cotton, Dark Graphite)
# ---------------------------------------------------------------------------
def make_matte_skin_mat(name: str, color_hex: str, roughness: float = 0.73, spec: float = 0.14, bump: float = 0.006):
    """Dead-matte vinyl/clay skin: NO SSS, NO coat, NO latex specular glare."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.05
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.78
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = col

    if bump > 0.0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 460.0
        noise.inputs["Detail"].default_value = 2.0
        bnode = nt.nodes.new("ShaderNodeBump")
        bnode.inputs["Strength"].default_value = bump
        bnode.inputs["Distance"].default_value = 0.0008
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], bnode.inputs["Height"])
        nt.links.new(bnode.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_eye_lens_mat():
    """Deep jet-black glossy cornea lens catching lush twin studio catchlights."""
    mat = bpy.data.materials.new(name="Mat_B_EyeLens")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.0008, 0.0008, 0.0012, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.012
    bsdf.inputs["IOR"].default_value = 1.56
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.90
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.006
    return mat


def make_cotton_mat(name: str, color_hex: str, roughness: float = 0.86, bump_strength: float = 0.06):
    """Minimalist soft matte cotton fabric for the tiny boxy tee and waist."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.14
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.72
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = col

    tc = nt.nodes.new("ShaderNodeTexCoord")
    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.wave_type = "BANDS"
    w1.bands_direction = "X"
    w1.inputs["Scale"].default_value = 240.0
    w1.inputs["Distortion"].default_value = 0.8
    w1.inputs["Detail"].default_value = 1.2

    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.wave_type = "BANDS"
    w2.bands_direction = "Z"
    w2.inputs["Scale"].default_value = 250.0
    w2.inputs["Distortion"].default_value = 0.8
    w2.inputs["Detail"].default_value = 1.2

    mult = nt.nodes.new("ShaderNodeMath")
    mult.operation = "MULTIPLY"
    nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], w2.inputs["Vector"])
    nt.links.new(w1.outputs["Fac"], mult.inputs[0])
    nt.links.new(w2.outputs["Fac"], mult.inputs[1])

    bnode = nt.nodes.new("ShaderNodeBump")
    bnode.inputs["Strength"].default_value = bump_strength
    bnode.inputs["Distance"].default_value = 0.0012
    nt.links.new(mult.outputs["Value"], bnode.inputs["Height"])
    nt.links.new(bnode.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_graphite_backdrop_mat():
    """Deep neutral dark-graphite studio cyclorama with a soft radial halo behind the character."""
    mat = bpy.data.materials.new(name="Mat_B_GraphiteBackdrop")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.01

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    sub_z = nt.nodes.new("ShaderNodeMath")
    sub_z.operation = "SUBTRACT"
    sub_z.inputs[1].default_value = 0.78
    nt.links.new(sep.outputs["Z"], sub_z.inputs[0])

    mul_x = nt.nodes.new("ShaderNodeMath")
    mul_x.operation = "MULTIPLY"
    nt.links.new(sep.outputs["X"], mul_x.inputs[0])
    nt.links.new(sep.outputs["X"], mul_x.inputs[1])

    mul_z = nt.nodes.new("ShaderNodeMath")
    mul_z.operation = "MULTIPLY"
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[0])
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[1])

    add_xz = nt.nodes.new("ShaderNodeMath")
    add_xz.operation = "ADD"
    nt.links.new(mul_x.outputs["Value"], add_xz.inputs[0])
    nt.links.new(mul_z.outputs["Value"], add_xz.inputs[1])

    sqrt_d = nt.nodes.new("ShaderNodeMath")
    sqrt_d.operation = "SQRT"
    nt.links.new(add_xz.outputs["Value"], sqrt_d.inputs[0])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.clamp = True
    mr.interpolation_type = "SMOOTHSTEP"
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.95
    nt.links.new(sqrt_d.outputs["Value"], mr.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_rgba("#232528")  # Soft neutral graphite center
    mix.inputs["B"].default_value = hex_rgba("#0B0C0E")  # Deep dark charcoal vignette
    nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_materials():
    return {
        # Rich, warm, muted autumn-cinnamon squirrel ginger (dead-matte, NOT pale peach, NOT acid orange!)
        "skin": make_matte_skin_mat("Mat_B_SquirrelSkin", "#B8592C", roughness=0.73, spec=0.14, bump=0.006),
        # Warm muted apricot-sand matte inner ear dish
        "ear_inner": make_matte_skin_mat("Mat_B_EarInner", "#DBA07C", roughness=0.78, spec=0.10, bump=0.005),
        # Soft matte-satin warm espresso-cocoa nose (understated, cozy, zero plastic glare)
        "nose": make_matte_skin_mat("Mat_B_Nose", "#4F281A", roughness=0.50, spec=0.20, bump=0.0),
        # Subtle warm-umber recessed mouth cavity tint (just enough depth inside the sculpted smile scoop)
        "mouth_inner": make_matte_skin_mat("Mat_B_MouthInner", "#7B371B", roughness=0.80, spec=0.06, bump=0.0),
        # Glossy jet-black cornea lens eyes
        "eye_lens": make_eye_lens_mat(),
        # Minimalist warm oat-cream boxy tee (echoes alien's clean crisp tee)
        "tee": make_cotton_mat("Mat_B_TeeCream", "#EAE4DA", roughness=0.86, bump_strength=0.05),
        # Deep muted graphite-denim waist pants (clean crop at bottom edge of waist-up frame)
        "shorts": make_cotton_mat("Mat_B_ShortsSlate", "#3C4652", roughness=0.86, bump_strength=0.06),
        # Deep dark graphite gradient backdrop
        "backdrop": make_graphite_backdrop_mat(),
    }


# ---------------------------------------------------------------------------
# Geometry Helpers
# ---------------------------------------------------------------------------
def build_mesh_obj(name: str, bm, mat, col, parent=None, subsurf: int = 1):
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
    if parent is not None:
        obj.parent = parent
    if subsurf > 0:
        smod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        smod.levels = subsurf
        smod.render_levels = subsurf
    return obj


def add_ellipsoid(bm, center, radii, rot=(0.0, 0.0, 0.0), u_segs=32, v_segs=20):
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


def add_tube(bm, pts, radii_xy, segs=24, cap_start=True, cap_end=True):
    vecs = [Vector(p) for p in pts]
    n = len(vecs)
    rings = []
    prev_nrm = None
    for i in range(n):
        if i == 0:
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

    for i in range(n - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))

    if cap_start:
        tan0 = (vecs[1] - vecs[0]).normalized()
        c0 = bm.verts.new(vecs[0] - tan0 * (min(radii_xy[0]) * 0.45))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c0, rings[0][sn], rings[0][s]))
    if cap_end:
        tan1 = (vecs[-1] - vecs[-2]).normalized()
        c1 = bm.verts.new(vecs[-1] + tan1 * (min(radii_xy[-1]) * 0.45))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c1, rings[-1][s], rings[-1][sn]))


def add_capsule(bm, p0, p1, r0, r1, segs=24, cap_rings=6):
    """Smooth rounded-end droplet/capsule between p0 (radius r0) and p1 (radius r1)."""
    a, b = Vector(p0), Vector(p1)
    tan = (b - a).normalized()
    ref = Vector((0, 0, 1)) if abs(tan.z) < 0.85 else Vector((1, 0, 0))
    u = tan.cross(ref).normalized()
    v = tan.cross(u).normalized()

    profiles = []
    for k in range(cap_rings):
        ang = -math.pi * 0.5 + (k / cap_rings) * (math.pi * 0.5)
        pos = a + tan * (math.sin(ang) * r0)
        rad = math.cos(ang) * r0
        profiles.append((pos, max(rad, 1e-4)))
    for k in range(1, 5):
        t = k / 5.0
        pos = a.lerp(b, t)
        rad = r0 * (1.0 - t) + r1 * t
        profiles.append((pos, rad))
    for k in range(cap_rings + 1):
        ang = (k / cap_rings) * (math.pi * 0.5)
        pos = b + tan * (math.sin(ang) * r1)
        rad = math.cos(ang) * r1
        profiles.append((pos, max(rad, 1e-4)))

    rings = []
    for pos, rad in profiles:
        row = []
        for s in range(segs):
            th = (s / segs) * 2.0 * math.pi
            row.append(bm.verts.new(pos + u * (math.cos(th) * rad) + v * (math.sin(th) * rad)))
        rings.append(row)

    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))


def add_curved_capsule(bm, pts, radii, segs=16, cap_rings=4):
    """Smooth rounded-end curved brow/stroke along 3+ points."""
    vecs = [Vector(p) for p in pts]
    n = len(vecs)
    # Build frames along curve
    frames = []
    prev_nrm = None
    for i in range(n):
        if i == 0:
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
            nrm = nrm.normalized() if nrm.length > 1e-5 else tan.cross(Vector((0, 0, 1))).normalized()
        binrm = tan.cross(nrm).normalized()
        prev_nrm = nrm
        frames.append((vecs[i], tan, nrm, binrm, radii[i]))

    profiles = []
    # Start hemisphere
    p0, t0, u0, v0, r0 = frames[0]
    for k in range(cap_rings):
        ang = -math.pi * 0.5 + (k / cap_rings) * (math.pi * 0.5)
        profiles.append((p0 + t0 * (math.sin(ang) * r0), u0, v0, max(math.cos(ang) * r0, 1e-4)))
    for i in range(n):
        pi, _ti, ui, vi, ri = frames[i]
        profiles.append((pi, ui, vi, ri))
    # End hemisphere
    p1, t1, u1, v1, r1 = frames[-1]
    for k in range(1, cap_rings + 1):
        ang = (k / cap_rings) * (math.pi * 0.5)
        profiles.append((p1 + t1 * (math.sin(ang) * r1), u1, v1, max(math.cos(ang) * r1, 1e-4)))

    rings = []
    for pos, u, v, rad in profiles:
        row = []
        for s in range(segs):
            th = (s / segs) * 2.0 * math.pi
            row.append(bm.verts.new(pos + u * (math.cos(th) * rad) + v * (math.sin(th) * rad)))
        rings.append(row)

    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))


# ---------------------------------------------------------------------------
# Squirrel Builder — Direction B v2 ("Tamagotchi Alien Logic")
# ---------------------------------------------------------------------------
def build_squirrel_b(col, mats):
    root = bpy.data.objects.new("SquirrelB_Root", None)
    col.objects.link(root)

    # -----------------------------------------------------------------------
    # 1. HUGE SPHERICAL HEAD (~52% of virtual height)
    #    Deep sculpted eye sockets + cheerful sculpted smile dimple + ZERO neck
    # -----------------------------------------------------------------------
    hc = Vector((0.0, 0.0, 0.775))
    rx_h, ry_h, rz_h = 0.296, 0.278, 0.270

    # Slightly wider eye spacing than v1 (0.106 vs 0.096) so nose & smile breathe harmoniously
    eye_x = 0.106
    eye_z = 0.748
    ey_term = 1.0 - (eye_x / rx_h) ** 2 - ((eye_z - hc.z) / rz_h) ** 2
    eye_y_surf = -ry_h * math.sqrt(max(0.05, ey_term))

    eye_specs = []
    for sx in (-1.0, 1.0):
        p_surf = Vector((sx * eye_x, eye_y_surf, eye_z))
        n_out = Vector((
            (p_surf.x - hc.x) / (rx_h * rx_h),
            (p_surf.y - hc.y) / (ry_h * ry_h),
            (p_surf.z - hc.z) / (rz_h * rz_h),
        )).normalized()
        gaze = (n_out * 0.76 + Vector((0.0, -1.0, -0.02)) * 0.24).normalized()
        eye_specs.append((sx, p_surf, n_out, gaze))

    bm_head = bmesh.new()
    u_segs, v_segs = 120, 76
    r_socket = 0.066  # Big soulful tamagotchi eyes with silky rim

    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        # Gentle baby-plump lower cheeks (keeps pure sphere feel)
        cheek_boost = 1.0 + 0.026 * math.exp(-((sp + 0.26) / 0.30) ** 2)
        rx = rx_h * cheek_boost
        ry = ry_h * (1.0 + 0.012 * math.exp(-((sp + 0.22) / 0.30) ** 2))
        rz = rz_h

        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            if pt.y < -0.05:
                # Deep sculpted eye sockets with smooth rounded bezel
                for _sx, p_surf, n_out, _gaze in eye_specs:
                    rel = pt - p_surf
                    along = rel.dot(n_out)
                    tang = rel - n_out * along
                    z_up = Vector((0.0, 0.0, 1.0))
                    t_up = (z_up - n_out * z_up.dot(n_out)).normalized()
                    t_side = n_out.cross(t_up).normalized()
                    du = tang.dot(t_side)
                    dv = tang.dot(t_up) / 1.04
                    d_ell = math.sqrt(du * du + dv * dv)

                    if d_ell < r_socket * 1.70:
                        u_norm = d_ell / r_socket
                        # Smooth socket cavity
                        recess = 0.048 * math.exp(-(u_norm ** 3.4) * 1.18)
                        # Soft smooth eyelid cushion around the socket edge
                        rim = 0.0036 * math.exp(-(((u_norm - 1.08) / 0.24) ** 2))
                        pt += n_out * (rim - recess)

                # Clear, sweet, happy sculpted smile dimple (inspired directly by alien_front.png!)
                # Slightly more defined U-smile scoop so warmth & joy read effortlessly in front & 3/4!
                mz = 0.664 + 0.011 * (pt.x / 0.036) ** 2
                mx_half = 0.034
                if abs(pt.x) < 0.062 and abs(pt.z - mz) < 0.038:
                    dx = pt.x / mx_half
                    dz = (pt.z - mz) / 0.0095
                    x_env = math.exp(-(dx ** 4) * 1.45)
                    z_trough = math.exp(-(dz ** 2))
                    dimple = 0.0185 * x_env * z_trough
                    # Gentle lower-lip pillow catching warm studio key light below the smile
                    dz_lip = (pt.z - (mz - 0.014)) / 0.010
                    lip = 0.0042 * math.exp(-(dx ** 2) * 1.5) * math.exp(-(dz_lip ** 2))
                    pt.y += (dimple - lip)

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

    build_mesh_obj("SQB_Head", bm_head, mats["skin"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 2. LARGE GLOSSY BLACK LENS EYES (Deeply Seated Tightly Inside Sockets!)
    # -----------------------------------------------------------------------
    bm_eyes = bmesh.new()
    for sx, p_surf, n_out, gaze in eye_specs:
        # Tightly seated inside the socket with zero dark gap at the rim!
        eye_center = p_surf - n_out * 0.023
        rot_q = gaze.to_track_quat("-Y", "Z")
        rot_e = rot_q.to_euler("XYZ")
        add_ellipsoid(
            bm_eyes,
            eye_center,
            (0.0655, 0.045, 0.0685),
            rot=(rot_e.x, rot_e.y, rot_e.z),
            u_segs=38,
            v_segs=26,
        )
    build_mesh_obj("SQB_Eyes", bm_eyes, mats["eye_lens"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 3. GENTLE HAPPY CURVED MATTE BROWS (Warm & curious — NO sad droop!)
    # -----------------------------------------------------------------------
    def head_surf_pt(x: float, z: float, offset: float = 0.0022) -> Vector:
        t = 1.0 - (x / rx_h) ** 2 - ((z - hc.z) / rz_h) ** 2
        y = -ry_h * math.sqrt(max(0.05, t))
        n = Vector((x / (rx_h * rx_h), y / (ry_h * ry_h), (z - hc.z) / (rz_h * rz_h))).normalized()
        return Vector((x, y, z)) + n * offset

    bm_brows = bmesh.new()
    for sx in (-1.0, 1.0):
        # Soft gentle cheerful brow arch (slightly higher at center/outer, warm friendly arc!)
        p0 = head_surf_pt(sx * 0.078, 0.850, 0.0018)
        p1 = head_surf_pt(sx * 0.104, 0.858, 0.0022)
        p2 = head_surf_pt(sx * 0.128, 0.852, 0.0018)
        add_curved_capsule(bm_brows, [p0, p1, p2], [0.0056, 0.0064, 0.0054], segs=16, cap_rings=4)
    build_mesh_obj("SQB_Brows", bm_brows, mats["skin"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 4. TINY SOFT BUTTON NOSE + SUBTLE WARM SMILE SHADOW TUCK
    # -----------------------------------------------------------------------
    bm_nose = bmesh.new()
    nz = 0.706
    ny_surf = -ry_h * math.sqrt(max(0.05, 1.0 - ((nz - hc.z) / rz_h) ** 2))
    # Tiny rounded triangular-bean squirrel nose nestled gently into face surface
    add_ellipsoid(
        bm_nose,
        (0.0, ny_surf - 0.004, nz),
        (0.0175, 0.0125, 0.0120),
        rot=(-0.10, 0.0, 0.0),
        u_segs=24,
        v_segs=16,
    )
    build_mesh_obj("SQB_Nose", bm_nose, mats["nose"], col, parent=root, subsurf=1)

    # Tiny recessed warm-umber smile lining tucked deeply inside the sculpted smile dimple
    # (Gives the exact cute soft-shaded smile crescent of alien_front.png without looking like a glued wire!)
    bm_m = bmesh.new()
    m_pts = []
    for k in range(9):
        u = (k / 8.0) * 2.0 - 1.0  # -1..1
        mx = u * 0.025
        mz = 0.664 + 0.0075 * (u * u)
        t = 1.0 - (mx / rx_h) ** 2 - ((mz - hc.z) / rz_h) ** 2
        my = -ry_h * math.sqrt(max(0.05, t)) + 0.0135  # Deeply recessed inside the dimple trough!
        m_pts.append((mx, my, mz))
    m_rads = [0.0022 + 0.0030 * (1.0 - ((k / 8.0) * 2.0 - 1.0) ** 2) for k in range(9)]
    add_curved_capsule(bm_m, m_pts, m_rads, segs=12, cap_rings=3)
    build_mesh_obj("SQB_SmileShade", bm_m, mats["mouth_inner"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 5. PLUSH UPRIGHT ROUNDED SQUIRREL EARS (Unmistakably Squirrel, NOT Cat!)
    # -----------------------------------------------------------------------
    bm_ears = bmesh.new()
    bm_ear_in = bmesh.new()

    for sx in (-1.0, 1.0):
        # Positioned higher & more upright than cat ears, sleek plush rounded almond-oval!
        ear_pivot = Vector((sx * 0.148, 0.008, 0.985))
        # Upright squirrel posture (~16 deg gentle outward tilt, facing slightly forward)
        ear_rot = Euler((0.06, sx * 0.28, -sx * 0.18), "XYZ").to_matrix()

        u_e, v_e = 36, 22
        erows = []
        for iv in range(v_e + 1):
            t = iv / v_e  # 0 at base inside head -> 1 at plush rounded ear tip
            # Taller, slightly slimmer plush oval squirrel ear (NOT wide cat triangle!)
            w_x = 0.066 * (math.sin(t * math.pi * 0.92 + 0.14) ** 0.78) * (1.0 - 0.14 * (t ** 2.2))
            d_y = 0.036 * (math.sin(t * math.pi * 0.90 + 0.16) ** 0.80)
            z_l = t * 0.215 - 0.044
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                lx = math.cos(ang) * max(w_x, 0.005)
                ly = math.sin(ang) * max(d_y, 0.005)
                # Gentle smooth concave front ear dish
                if math.sin(ang) < 0.0 and 0.16 < t < 0.84:
                    dish = (-math.sin(ang)) * math.sin(((t - 0.16) / 0.68) * math.pi)
                    ly += 0.015 * dish
                row.append(bm_ears.verts.new(ear_pivot + ear_rot @ Vector((lx, ly, z_l))))
            erows.append(row)

        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))

        # Soft plush rounded tip dome (plus subtle soft tuft curve at very apex, same matte material!)
        tip_v = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.178)))
        base_v = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, -0.048)))
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            bm_ears.faces.new((tip_v, erows[-1][iu], erows[-1][iun]))
            bm_ears.faces.new((base_v, erows[0][iun], erows[0][iu]))

        # Subtle soft rounded plush squirrel ear-tip puff (tiny, rounded, organic — NO knife spike!)
        t_p0 = ear_pivot + ear_rot @ Vector((0.0, 0.002, 0.155))
        t_p1 = ear_pivot + ear_rot @ Vector((sx * 0.006, 0.004, 0.184))
        add_capsule(bm_ears, t_p0, t_p1, 0.019, 0.011, segs=18, cap_rings=5)

        # Recessed soft matte inner-ear cushion nestled flush inside the dish
        in_rows = []
        u_i, v_i = 24, 14
        for iv in range(v_i + 1):
            t = 0.22 + (iv / v_i) * 0.56
            w_x = 0.036 * math.sin(((t - 0.22) / 0.56) * math.pi)
            d_y = 0.009 * math.sin(((t - 0.22) / 0.56) * math.pi) + 0.003
            z_l = t * 0.215 - 0.044
            row = []
            for iu in range(u_i):
                ang = (iu / u_i) * 2.0 * math.pi
                lx = math.cos(ang) * max(w_x, 0.003)
                ly = -0.014 + math.sin(ang) * d_y
                row.append(bm_ear_in.verts.new(ear_pivot + ear_rot @ Vector((lx, ly, z_l))))
            in_rows.append(row)
        for iv in range(v_i):
            for iu in range(u_i):
                iun = (iu + 1) % u_i
                bm_ear_in.faces.new((in_rows[iv][iu], in_rows[iv][iun], in_rows[iv + 1][iun], in_rows[iv + 1][iu]))

    build_mesh_obj("SQB_Ears", bm_ears, mats["skin"], col, parent=root, subsurf=1)
    build_mesh_obj("SQB_EarInner", bm_ear_in, mats["ear_inner"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 6. SIMPLE SOFT SCULPTED SQUIRREL TAIL (Smooth Plush Comma Curve, Visible on 3/4!)
    # -----------------------------------------------------------------------
    bm_tail = bmesh.new()
    # Smooth, continuous, pinch-free plush squirrel tail arching gracefully behind the back
    t_pts = [
        (0.000, 0.095, 0.255),
        (0.030, 0.195, 0.310),
        (0.068, 0.300, 0.435),
        (0.102, 0.355, 0.605),
        (0.122, 0.340, 0.775),
        (0.130, 0.285, 0.915),
        (0.132, 0.325, 0.995),
        (0.128, 0.405, 0.975),
        (0.124, 0.445, 0.915),
    ]
    t_rads = [
        (0.046, 0.044),
        (0.078, 0.074),
        (0.118, 0.112),
        (0.146, 0.138),
        (0.152, 0.144),
        (0.128, 0.122),
        (0.096, 0.092),
        (0.066, 0.064),
        (0.040, 0.038),
    ]
    add_tube(bm_tail, t_pts, t_rads, segs=32, cap_start=True, cap_end=True)
    build_mesh_obj("SQB_Tail", bm_tail, mats["skin"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 7. TINY COMPACT TORSO IN MINIMALIST BOXY TEE + SLEEK SLEEVES + DROPLET PAWS
    # -----------------------------------------------------------------------
    bm_tee = bmesh.new()
    z_steps, a_steps = 22, 48
    t_rings = []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = 0.205 + t * 0.322  # Spans z = 0.205 .. 0.527 (nests directly into chin at z=0.505, ZERO neck!)
        # Clean A-line boxy tamagotchi t-shirt (exact narrow-to-head ratio of alien_front.png!)
        rx = 0.168 - 0.034 * (t ** 1.35)
        ry = 0.140 - 0.028 * (t ** 1.35)
        if t > 0.88:
            s = (t - 0.88) / 0.12
            rx *= (1.0 - 0.14 * s * s)
            ry *= (1.0 - 0.14 * s * s)
        row = []
        for ia in range(a_steps):
            ang = (ia / a_steps) * 2.0 * math.pi
            row.append(bm_tee.verts.new((math.cos(ang) * rx, math.sin(ang) * ry, z)))
        t_rings.append(row)

    for iz in range(z_steps):
        for ia in range(a_steps):
            ian = (ia + 1) % a_steps
            bm_tee.faces.new((t_rings[iz][ia], t_rings[iz][ian], t_rings[iz + 1][ian], t_rings[iz + 1][ia]))

    c_top = bm_tee.verts.new((0.0, 0.0, 0.528))
    c_bot = bm_tee.verts.new((0.0, 0.0, 0.208))
    for ia in range(a_steps):
        ian = (ia + 1) % a_steps
        bm_tee.faces.new((c_top, t_rings[-1][ia], t_rings[-1][ian]))
        bm_tee.faces.new((c_bot, t_rings[0][ian], t_rings[0][ia]))

    build_mesh_obj("SQB_TeeTorso", bm_tee, mats["tee"], col, parent=root, subsurf=1)

    # Sleek, tapered tamagotchi short sleeves (like alien_front.png / alien_side.png — NO puffy balloons!)
    for side, sx in (("L", 1.0), ("R", -1.0)):
        bm_sl = bmesh.new()
        sl_pts = [
            (sx * 0.108, 0.002, 0.492),
            (sx * 0.142, 0.000, 0.452),
            (sx * 0.172, -0.004, 0.404),
            (sx * 0.194, -0.008, 0.354),
        ]
        # Clean straight-conical sleeve opening (slightly flared, slim shoulder seam)
        sl_rads = [
            (0.044, 0.048),
            (0.048, 0.052),
            (0.052, 0.055),
            (0.056, 0.058),
        ]
        add_tube(bm_sl, sl_pts, sl_rads, segs=26, cap_start=True, cap_end=True)
        build_mesh_obj(f"SQB_Sleeve_{side}", bm_sl, mats["tee"], col, parent=root, subsurf=1)

        # Smooth matte ginger droplet paw ("ладонь-капля") emerging cleanly from sleeve
        bm_paw = bmesh.new()
        p_top = Vector((sx * 0.178, -0.006, 0.372))
        p_tip = Vector((sx * 0.205, -0.020, 0.256))
        add_capsule(bm_paw, p_top, p_tip, 0.036, 0.045, segs=26, cap_rings=8)
        build_mesh_obj(f"SQB_DropletPaw_{side}", bm_paw, mats["skin"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 8. CONTINUOUS WAIST/HIPS EXTENSION BELOW TEE HEM (Cropped cleanly at bottom of waist-up frame!)
    # -----------------------------------------------------------------------
    bm_sh = bmesh.new()
    add_tube(
        bm_sh,
        [(0.0, 0.0, 0.220), (0.0, 0.0, 0.120), (0.0, 0.0, 0.000)],
        [(0.152, 0.128), (0.156, 0.130), (0.156, 0.130)],
        segs=32,
        cap_start=True,
        cap_end=True,
    )
    build_mesh_obj("SQB_WaistLower", bm_sh, mats["shorts"], col, parent=root, subsurf=1)

    return root


# ---------------------------------------------------------------------------
# Studio Stage, Ultra-Soft Diffused Lighting & Waist-Up Portrait Camera
# ---------------------------------------------------------------------------
def build_studio_backdrop(col_stage, mats):
    """Curved matte dark-graphite backdrop wall behind the character."""
    bm = bmesh.new()
    cols = 16
    rows = []
    for k in range(cols):
        t = k / (cols - 1)
        ang = -0.60 + t * 1.20
        x = math.sin(ang) * 4.8
        y = 2.2 + (1.0 - math.cos(ang)) * -1.1
        rows.append((bm.verts.new((x, y, -0.5)), bm.verts.new((x, y, 4.2))))
    for k in range(cols - 1):
        bm.faces.new((rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]))
    return build_mesh_obj("Studio_GraphiteBackdrop", bm, mats["backdrop"], col_stage, subsurf=1)


def setup_soft_lighting(col_lights):
    """Soft diffused wrap lighting + lush twin round catchlights + deep graphite backdrop gradient."""
    def add_area(name, loc, target, energy, sx, sy, color, shape="RECTANGLE", spread_deg=135.0,
                 vis_diffuse=True, vis_glossy=True):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.shape = shape
        ld.size = sx
        if shape == "RECTANGLE":
            ld.size_y = sy
        ld.color = color
        if hasattr(ld, "spread"):
            ld.spread = math.radians(spread_deg)
        lo = bpy.data.objects.new(name, ld)
        col_lights.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        if hasattr(lo, "visible_diffuse"):
            lo.visible_diffuse = vis_diffuse
        if hasattr(lo, "visible_glossy"):
            lo.visible_glossy = vis_glossy
        return lo

    # 1. Huge Ultra-Soft Key Softbox (front-left, slightly above eye line) — buttery diffuse wrap, zero harsh shadows
    add_area(
        "LGT_Key_Soft",
        loc=(-1.75, -2.55, 1.62),
        target=(0.0, 0.0, 0.74),
        energy=130.0,
        sx=2.9,
        sy=2.6,
        color=(1.0, 0.975, 0.94),
        spread_deg=125.0,
        vis_diffuse=True,
        vis_glossy=False,
    )

    # 2. Huge Soft Fill (front-right, slightly lower) — gentle luminous shadow side
    add_area(
        "LGT_Fill_Soft",
        loc=(2.20, -2.15, 0.95),
        target=(0.0, 0.0, 0.70),
        energy=68.0,
        sx=3.2,
        sy=2.6,
        color=(0.95, 0.975, 1.0),
        spread_deg=135.0,
        vis_diffuse=True,
        vis_glossy=False,
    )

    # 3. Soft Overhead-Back Rim Light — warm halo separating matte ginger ears, crown & tail from dark graphite
    add_area(
        "LGT_Rim_Soft",
        loc=(0.55, 1.95, 2.00),
        target=(0.0, 0.0, 0.80),
        energy=125.0,
        sx=2.2,
        sy=1.6,
        color=(1.0, 0.95, 0.88),
        spread_deg=110.0,
        vis_diffuse=True,
        vis_glossy=False,
    )

    # 4. Gentle Under-Chin Bounce Fill — keeps eye sockets, smile dimple & chin airy and cute
    add_area(
        "LGT_Bounce_Low",
        loc=(0.0, -1.75, -0.35),
        target=(0.0, 0.0, 0.68),
        energy=28.0,
        sx=2.4,
        sy=2.0,
        color=(0.98, 0.96, 0.93),
        spread_deg=130.0,
        vis_diffuse=True,
        vis_glossy=False,
    )

    # 5. Subtle Neutral Backdrop Halo — creates expensive soft dark-graphite radial glow right behind character
    add_area(
        "LGT_Backdrop_Gradient",
        loc=(0.0, 0.75, 0.86),
        target=(0.0, 2.20, 0.82),
        energy=28.0,
        sx=1.6,
        sy=1.6,
        color=(0.92, 0.93, 0.96),
        shape="DISK",
        spread_deg=85.0,
        vis_diffuse=True,
        vis_glossy=False,
    )

    # 6. Dedicated Specular-Only Twin Eye Catchlights (2.5x larger & softer than v1, matching alien_front.png!)
    add_area(
        "LGT_EyeCatch_Main",
        loc=(-1.05, -2.20, 1.55),
        target=(0.0, -0.24, 0.75),
        energy=85.0,
        sx=0.95,
        sy=0.95,
        color=(1.0, 0.995, 0.985),
        shape="DISK",
        spread_deg=95.0,
        vis_diffuse=False,
        vis_glossy=True,
    )
    add_area(
        "LGT_EyeCatch_Sub",
        loc=(-0.58, -2.35, 1.05),
        target=(0.0, -0.24, 0.75),
        energy=36.0,
        sx=0.42,
        sy=0.42,
        color=(0.98, 0.99, 1.0),
        shape="DISK",
        spread_deg=95.0,
        vis_diffuse=False,
        vis_glossy=True,
    )

    # Deep neutral charcoal studio world (keeps dark graphite rich & non-washed-out)
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("ArenaB_World")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#121316")
    bg.inputs["Strength"].default_value = 0.12


def configure_cycles(samples: int = 56, res_x: int = 1280, res_y: int = 1600):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = min(samples, 64)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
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
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    # Neutral AgX (NO Punchy — keeps warm matte ginger natural, velvety, non-acidic!)
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "None"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.06


def add_portrait_camera(col_cams):
    """85mm studio portrait lens framed cleanly WAIST-UP (bottom crops cleanly just below shirt hem!)."""
    cd = bpy.data.cameras.new("CAM_WaistUp")
    cd.lens = 85.0
    cd.sensor_width = 36.0
    co = bpy.data.objects.new("CAM_WaistUp", cd)
    col_cams.objects.link(co)
    # Waist-up framing: distance ~2.76m with target z=0.735 puts bottom edge around z=0.19
    # (cleanly cropping right below the tee hem & droplet paws — ZERO floating pant-nubs!)
    # and leaves generous studio headroom above the upright squirrel ears (z~1.18).
    loc = Vector((0.0, -2.78, 0.78))
    target = Vector((0.0, 0.0, 0.735))
    co.location = loc
    co.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = co
    return co


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, default=56)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    args = parser.parse_args(extra)

    os.makedirs(OUT_DIR, exist_ok=True)

    clear_scene()
    col_char = get_col("COL_Character")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    build_studio_backdrop(col_stage, mats)
    setup_soft_lighting(col_lights)
    root = build_squirrel_b(col_char, mats)
    add_portrait_camera(col_cams)
    configure_cycles(samples=args.samples, res_x=args.res_x, res_y=args.res_y)

    # Strictly 2 frames: front and 3/4
    shots = [
        ("squirrel_b_front.png", 0.0),
        ("squirrel_b_34.png", -0.58),  # ~33 deg turn: sweet 3/4 face + clean plush squirrel tail reveal
    ]

    for fname, rot_z in shots:
        t0 = time.time()
        root.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        out_path = os.path.join(OUT_DIR, fname)
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


if __name__ == "__main__":
    main()
