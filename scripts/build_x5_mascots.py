"""Build 100% original sculpted vinyl-chibi X5 human mascots:
  - X5_Male.glb   (Пятёрик)
  - X5_Female.glb (Пятюша)

Fixes and quality upgrades:
- Clean vinyl-chibi proportions (rounded cheeks, smooth jawline, soft ears, fitted bangs/buns).
- True front-facing UVs (x = +cos(ang) * rx) so "X5" / chest badges never mirror as "2X".
- Isolated vertex groups: torso/waist vertices belong strictly to Body-01/Body-02 (ZERO Arm-* pull!).
- Contoured ribbed sweater cuff cleanly enclosing pelvis dome inside by ~3.5 cm (zero waist seam/gap).
- Smooth tapered arms, rounded shoulder deltoid blend, mitten hands, seamless thighs, soft sneakers.
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "x5"))


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.armatures, bpy.data.actions, bpy.data.images):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, roughness=0.45, metallic=0.0, coat=0.12):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def finalize_and_create_obj(name, bm, mat, arm_obj=None, default_group=None, weight_fn=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    if arm_obj is not None:
        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        if weight_fn is not None:
            groups = {}
            for idx, v in enumerate(mesh.vertices):
                for gname, w in weight_fn(idx, v.co):
                    if w <= 0.0001:
                        continue
                    vg = groups.get(gname)
                    if vg is None:
                        vg = obj.vertex_groups.new(name=gname)
                        groups[gname] = vg
                    vg.add([idx], w, "REPLACE")
        elif default_group:
            vg = obj.vertex_groups.new(name=default_group)
            vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    return obj


def add_ellipsoid_to_bm(bm, center, rx, ry, rz, u_segs=28, v_segs=18, uv_layer=None, uv_box=(0, 1, 0, 1)):
    cx, cy, cz = center
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for iu in range(u_segs + 1):
            uf = iu / u_segs
            th = uf * 2 * math.pi
            x = cx + math.cos(th) * cp * rx
            y = cy + math.sin(th) * cp * ry
            z = cz + sp * rz
            row.append((bm.verts.new((x, y, z)), uf, vf))
        rings.append(row)
    u0, u1, vc0, vc1 = uv_box
    for iv in range(v_segs):
        for iu in range(u_segs):
            v00, u00, f00 = rings[iv][iu]
            v10, u10, f10 = rings[iv][iu + 1]
            v11, u11, f11 = rings[iv + 1][iu + 1]
            v01, u01, f01 = rings[iv + 1][iu]
            face = bm.faces.new((v00, v10, v11, v01))
            if uv_layer is not None:
                for loop, (uf, vf) in zip(face.loops, ((u00, f00), (u10, f10), (u11, f11), (u01, f01))):
                    uc = u0 + uf * (u1 - u0)
                    vc = vc0 + (1.0 - vf) * (vc1 - vc0)
                    loop[uv_layer].uv = (uc, 1.0 - vc)


def add_tapered_limb_to_bm(
    bm,
    p0,
    p1,
    r0_x,
    r0_y,
    r1_x,
    r1_y,
    segs=22,
    steps=8,
    uv_layer=None,
    uv_box=(0, 1, 0, 1),
    cap_start=True,
    cap_end=True,
    bulge_mid=0.0,
    tag_set=None,
):
    """Add smooth rounded limb capsule from p0 to p1 with optional slight middle curvature."""
    a = Vector(p0)
    b = Vector(p1)
    axis = b - a
    length = axis.length
    if length < 1e-5:
        return []
    dir_v = axis / length
    if abs(dir_v.x) > 0.7:
        side_x = Vector((0, 1, 0))
        side_y = dir_v.cross(side_x).normalized()
    else:
        side_x = Vector((1, 0, 0))
        side_y = dir_v.cross(side_x).normalized()

    created_verts = []
    rings = []
    for k in range(steps + 1):
        t = k / steps
        center = a.lerp(b, t)
        mid_k = 1.0 + bulge_mid * math.sin(t * math.pi)
        rx = (r0_x + (r1_x - r0_x) * t) * mid_k
        ry = (r0_y + (r1_y - r0_y) * t) * mid_k
        ring = []
        for s in range(segs + 1):
            uf = s / segs
            ang = uf * 2 * math.pi
            pt = center + side_x * (math.cos(ang) * rx) + side_y * (math.sin(ang) * ry)
            v = bm.verts.new(pt)
            created_verts.append(v)
            if tag_set is not None:
                tag_set.add(v)
            ring.append((v, uf, t))
        rings.append(ring)

    u0, u1, vc0, vc1 = uv_box
    for k in range(steps):
        for s in range(segs):
            v00, u00, t00 = rings[k][s]
            v10, u10, t10 = rings[k][s + 1]
            v11, u11, t11 = rings[k + 1][s + 1]
            v01, u01, t01 = rings[k + 1][s]
            face = bm.faces.new((v00, v10, v11, v01))
            if uv_layer is not None:
                for loop, (uf, tf) in zip(face.loops, ((u00, t00), (u10, t10), (u11, t11), (u01, t01))):
                    uc = u0 + uf * (u1 - u0)
                    vc = vc0 + tf * (vc1 - vc0)
                    loop[uv_layer].uv = (uc, 1.0 - vc)

    if cap_start:
        c0 = bm.verts.new(a - dir_v * (min(r0_x, r0_y) * 0.25))
        created_verts.append(c0)
        if tag_set is not None:
            tag_set.add(c0)
        for s in range(segs):
            face = bm.faces.new((c0, rings[0][s + 1][0], rings[0][s][0]))
            if uv_layer is not None:
                for loop in face.loops:
                    loop[uv_layer].uv = ((u0 + u1) * 0.5, 1.0 - vc0)
    if cap_end:
        c1 = bm.verts.new(b + dir_v * (min(r1_x, r1_y) * 0.25))
        created_verts.append(c1)
        if tag_set is not None:
            tag_set.add(c1)
        for s in range(segs):
            face = bm.faces.new((c1, rings[-1][s][0], rings[-1][s + 1][0]))
            if uv_layer is not None:
                for loop in face.loops:
                    loop[uv_layer].uv = ((u0 + u1) * 0.5, 1.0 - vc1)
    return created_verts


def create_armature(gender):
    arm_data = bpy.data.armatures.new("X5MascotRig")
    arm_obj = bpy.data.objects.new("X5MascotRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    root = add_bone("Root", (0, 0, 0), (0, 0, 0.14))
    b1 = add_bone("Body-01", (0, 0, 0.17), (0, 0, 0.35), root)
    b2 = add_bone("Body-02", (0, 0, 0.35), (0, 0, 0.57), b1, connect=True)
    add_bone("Head", (0, 0, 0.55), (0, 0, 1.02), b2)

    # Arms: head->tail points +X on Left and -X on Right so Three.js aimArmBone local +Y matches!
    a1l = add_bone("Arm-01-L", (0.145, 0, 0.485), (0.285, 0, 0.485), b2)
    al = add_bone("Arm-L", (0.285, 0, 0.485), (0.420, 0, 0.485), a1l, connect=True)
    add_bone("Hand-L", (0.420, 0, 0.485), (0.500, 0, 0.485), al, connect=True)

    a1r = add_bone("Arm-01-R", (-0.145, 0, 0.485), (-0.285, 0, 0.485), b2)
    ar = add_bone("Arm-R", (-0.285, 0, 0.485), (-0.420, 0, 0.485), a1r, connect=True)
    add_bone("Hand-R", (-0.420, 0, 0.485), (-0.500, 0, 0.485), ar, connect=True)

    # Legs
    l1l = add_bone("Leg-01-L", (0.090, 0, 0.24), (0.090, 0, 0.135), b1)
    l2l = add_bone("Leg-02-L", (0.090, 0, 0.135), (0.090, 0, 0.05), l1l, connect=True)
    add_bone("Foot-L", (0.090, 0, 0.05), (0.090, -0.08, 0.02), l2l, connect=True)

    l1r = add_bone("Leg-01-R", (-0.090, 0, 0.24), (-0.090, 0, 0.135), b1)
    l2r = add_bone("Leg-02-R", (-0.090, 0, 0.135), (-0.090, 0, 0.05), l1r, connect=True)
    add_bone("Foot-R", (-0.090, 0, 0.05), (-0.090, -0.08, 0.02), l2r, connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def build_head_and_face(arm_obj, gender, mats):
    # High-resolution sculpted vinyl chibi head: soft plumper lower cheeks + rounded jaw
    bm_head = bmesh.new()
    u_segs, v_segs = 32, 20
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        # Subtle chibi cheek puff below eye equator (sp in [-0.45..0.05])
        cheek_boost = 1.0 + 0.045 * math.exp(-((sp + 0.18) / 0.28) ** 2)
        rx = 0.402 * cheek_boost
        ry = 0.376 * (1.0 + 0.02 * math.exp(-((sp + 0.16) / 0.28) ** 2))
        rz = 0.342
        row = []
        for iu in range(u_segs + 1):
            uf = iu / u_segs
            th = uf * 2 * math.pi
            x = math.cos(th) * cp * rx
            y = math.sin(th) * cp * ry
            z = 0.878 + sp * rz
            row.append(bm_head.verts.new((x, y, z)))
        rings.append(row)
    for iv in range(v_segs):
        for iu in range(u_segs):
            bm_head.faces.new((rings[iv][iu], rings[iv][iu + 1], rings[iv + 1][iu + 1], rings[iv + 1][iu]))

    # Smooth chibi ears tucked cleanly into sides
    for sx in (-0.398, 0.398):
        add_ellipsoid_to_bm(bm_head, (sx, 0.015, 0.835), 0.046, 0.042, 0.068, u_segs=14, v_segs=10)
    # Soft rounded neck column
    add_tapered_limb_to_bm(bm_head, (0, 0, 0.51), (0, 0, 0.63), 0.092, 0.086, 0.104, 0.096, segs=18, steps=3)
    # Small cute chibi button nose
    add_ellipsoid_to_bm(bm_head, (0, -0.382, 0.802), 0.026, 0.024, 0.020, u_segs=12, v_segs=8)
    finalize_and_create_obj("x5-head", bm_head, mats["skin"], arm_obj, default_group="Head")

    # Soft flush blush pads
    bm_blush = bmesh.new()
    for sx in (-0.258, 0.258):
        add_ellipsoid_to_bm(bm_blush, (sx, -0.326, 0.772), 0.056, 0.020, 0.030, u_segs=14, v_segs=8)
    finalize_and_create_obj("x5-face-blush", bm_blush, mats["blush"], arm_obj, default_group="Head")

    # Expressive glossy eyes at X=+-0.192, Y=-0.352, Z=0.848
    bm_sclera = bmesh.new()
    bm_iris = bmesh.new()
    bm_shine = bmesh.new()
    bm_brow = bmesh.new()
    for sx in (-1, 1):
        ex = sx * 0.192
        add_ellipsoid_to_bm(bm_sclera, (ex, -0.346, 0.848), 0.068, 0.036, 0.078, u_segs=16, v_segs=12)
        add_ellipsoid_to_bm(bm_iris, (ex, -0.360, 0.848), 0.049, 0.030, 0.057, u_segs=16, v_segs=12)
        add_ellipsoid_to_bm(bm_shine, (ex + 0.016, -0.384, 0.872), 0.018, 0.012, 0.020, u_segs=10, v_segs=8)
        add_ellipsoid_to_bm(bm_shine, (ex - 0.016, -0.382, 0.826), 0.010, 0.008, 0.011, u_segs=8, v_segs=6)
        add_tapered_limb_to_bm(
            bm_brow,
            (ex - 0.056 * sx, -0.326, 0.946),
            (ex + 0.052 * sx, -0.320, 0.958),
            0.013, 0.011, 0.010, 0.009, segs=10, steps=2,
        )
    finalize_and_create_obj("x5-eyes-sclera", bm_sclera, mats["white"], arm_obj, default_group="Head")
    finalize_and_create_obj("x5-eyes-iris", bm_iris, mats["eye"], arm_obj, default_group="Head")
    finalize_and_create_obj("x5-eyes-shine", bm_shine, mats["white"], arm_obj, default_group="Head")
    finalize_and_create_obj("x5-eyebrows", bm_brow, mats["hair"], arm_obj, default_group="Head")

    # Warm curved smile at z = 0.728..0.755
    bm_mouth = bmesh.new()
    pts = []
    for i in range(9):
        t = (i / 8) * 2 - 1
        mx = t * 0.086
        mz = 0.728 + (t * t) * 0.026
        my = -0.354 + abs(t) * 0.026
        pts.append((mx, my, mz))
    for i in range(len(pts) - 1):
        add_tapered_limb_to_bm(bm_mouth, pts[i], pts[i + 1], 0.011, 0.010, 0.011, 0.010, segs=8, steps=1)
    finalize_and_create_obj("x5-mouth", bm_mouth, mats["mouth"], arm_obj, default_group="Head")

    # Sculpted form-fitting hair shell (no floating brow sausages!)
    bm_hair = bmesh.new()
    u_steps, v_steps = 32, 16
    h_rings = []
    for iv in range(v_steps + 1):
        vf = iv / v_steps
        el = -0.22 + vf * (math.pi * 0.5 + 0.22)
        cel, sel = math.cos(el), math.sin(el)
        row = []
        for iu in range(u_steps + 1):
            uf = iu / u_steps
            az = uf * 2 * math.pi
            caz, saz = math.cos(az), math.sin(az)
            frontness = max(0.0, -saz)
            # Soft cheek contour clearance
            r_x = 0.415 * cel
            r_y = 0.394 * cel
            z = 0.884 + sel * 0.354
            if frontness > 0.18 and el < 0.48:
                # Smooth parted fringe contour sitting cleanly on forehead above eyebrows (Z >= 0.99)
                part_dip = math.sin(abs(caz) * math.pi) * (0.045 if gender == "female" else 0.025)
                lift = (frontness - 0.18) * (0.48 - el) * 0.52 - part_dip
                z += max(0.0, lift)
            if gender == "female" and frontness < 0.38 and el < 0.10:
                z -= (1.0 - frontness) * 0.12
            row.append(bm_hair.verts.new((caz * r_x, saz * r_y, z)))
        h_rings.append(row)
    for iv in range(v_steps):
        for iu in range(u_steps):
            bm_hair.faces.new((h_rings[iv][iu], h_rings[iv][iu + 1], h_rings[iv + 1][iu + 1], h_rings[iv + 1][iu]))

    # Soft flush fringe strands hugging scalp tightly (no detached ellipsoids!)
    if gender == "male":
        add_ellipsoid_to_bm(bm_hair, (-0.05, -0.28, 1.035), 0.115, 0.065, 0.048, u_segs=14, v_segs=10)
        add_ellipsoid_to_bm(bm_hair, (0.08, -0.27, 1.028), 0.105, 0.062, 0.045, u_segs=14, v_segs=10)
    else:
        add_ellipsoid_to_bm(bm_hair, (0.0, 0.25, 0.72), 0.355, 0.155, 0.165, u_segs=18, v_segs=12)
    finalize_and_create_obj("x5-hair", bm_hair, mats["hair"], arm_obj, default_group="Head")

    if gender == "female":
        bm_buns = bmesh.new()
        for sx in (-0.31, 0.31):
            add_ellipsoid_to_bm(bm_buns, (sx, 0.12, 1.18), 0.13, 0.13, 0.13, u_segs=16, v_segs=12)
        finalize_and_create_obj("x5-female-hair-buns", bm_buns, mats["hair"], arm_obj, default_group="Head")

        bm_bow_l = bmesh.new()
        add_ellipsoid_to_bm(bm_bow_l, (-0.09, -0.14, 1.242), 0.095, 0.055, 0.068, u_segs=14, v_segs=10)
        finalize_and_create_obj("x5-bow-L", bm_bow_l, mats["bow"], arm_obj, default_group="Head")

        bm_bow_r = bmesh.new()
        add_ellipsoid_to_bm(bm_bow_r, (0.09, -0.14, 1.242), 0.095, 0.055, 0.068, u_segs=14, v_segs=10)
        finalize_and_create_obj("x5-bow-R", bm_bow_r, mats["bow"], arm_obj, default_group="Head")

        bm_bow_k = bmesh.new()
        add_ellipsoid_to_bm(bm_bow_k, (0.0, -0.155, 1.242), 0.036, 0.038, 0.038, u_segs=12, v_segs=8)
        finalize_and_create_obj("x5-bow-knot", bm_bow_k, mats["bow"], arm_obj, default_group="Head")


def build_torso_and_arms(arm_obj, gender, mats):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    torso_verts = set()
    sleeve_l_verts = set()
    sleeve_r_verts = set()

    # Smooth pear-shaped cozy sweatshirt/hoodie torso z in [0.215, 0.555]:
    # - Rounded curved bottom hem tucking slightly inward cleanly OVER the pelvis!
    # - True non-mirrored X sign: x = +math.cos(ang)*rx so front (-Y) uf=0.25..0.75 scans LEFT(-X)->RIGHT(+X)!
    z_steps = 14
    a_steps = 32
    base_rx = 0.190 if gender == "female" else 0.198
    base_ry = 0.160 if gender == "female" else 0.166
    rings = []
    for iz in range(z_steps + 1):
        tf = iz / z_steps
        z = 0.215 + tf * 0.340
        # Gentle bottom cuff curve -> full chest -> smooth shoulder taper
        if tf < 0.10:
            sub = tf / 0.10
            profile = 0.90 + 0.11 * math.sin(sub * math.pi * 0.5)
        elif tf < 0.72:
            sub = (tf - 0.10) / 0.62
            profile = 1.01 + 0.035 * math.sin(sub * math.pi)
        else:
            sub = (tf - 0.72) / 0.28
            profile = 1.01 - 0.26 * (sub * sub)
        rx = base_rx * profile
        ry = base_ry * profile
        row = []
        for ia in range(a_steps + 1):
            uf = ia / a_steps
            ang = math.pi * 0.5 + uf * 2 * math.pi
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry
            v = bm.verts.new((x, y, z))
            torso_verts.add(v)
            row.append((v, uf, tf))
        rings.append(row)

    for iz in range(z_steps):
        for ia in range(a_steps):
            v00, u00, t00 = rings[iz][ia]
            v10, u10, t10 = rings[iz][ia + 1]
            v11, u11, t11 = rings[iz + 1][ia + 1]
            v01, u01, t01 = rings[iz + 1][ia]
            face = bm.faces.new((v00, v10, v11, v01))
            for loop, (uf, tf) in zip(face.loops, ((u00, t00), (u10, t10), (u11, t11), (u01, t01))):
                vc = 0.96 - tf * 0.52
                loop[uv_layer].uv = (uf, 1.0 - vc)

    # Cap underside of sweater & neckline cleanly
    c_bot = bm.verts.new((0, 0, 0.215))
    c_top = bm.verts.new((0, 0, 0.558))
    torso_verts.add(c_bot)
    torso_verts.add(c_top)
    for ia in range(a_steps):
        f1 = bm.faces.new((c_bot, rings[0][ia + 1][0], rings[0][ia][0]))
        f2 = bm.faces.new((c_top, rings[-1][ia][0], rings[-1][ia + 1][0]))
        for lp in f1.loops:
            lp[uv_layer].uv = (0.5, 1.0 - 0.95)
        for lp in f2.loops:
            lp[uv_layer].uv = (0.5, 1.0 - 0.45)

    # Rounded sleeves starting inside shoulder contour (|x|=0.135) out to |x|=0.420
    add_tapered_limb_to_bm(
        bm, (0.135, 0, 0.485), (0.420, 0, 0.485), 0.072, 0.068, 0.052, 0.050,
        segs=22, steps=8, uv_layer=uv_layer, uv_box=(0.04, 0.46, 0.34, 0.04),
        bulge_mid=0.06, tag_set=sleeve_l_verts,
    )
    add_tapered_limb_to_bm(
        bm, (-0.135, 0, 0.485), (-0.420, 0, 0.485), 0.072, 0.068, 0.052, 0.050,
        segs=22, steps=8, uv_layer=uv_layer, uv_box=(0.54, 0.96, 0.34, 0.04),
        bulge_mid=0.06, tag_set=sleeve_r_verts,
    )

    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    torso_indices = {v.index for v in torso_verts}
    sleeve_l_indices = {v.index for v in sleeve_l_verts}
    sleeve_r_indices = {v.index for v in sleeve_r_verts}
    assert all(i >= 0 for i in torso_indices | sleeve_l_indices | sleeve_r_indices), "BMesh vertex indices not updated!"

    def top_weights(idx, co):
        # Strictly isolate torso vertices from arm bones (fixes lower waist pinching!)
        if idx in torso_indices:
            w2 = min(1.0, max(0.0, (co.z - 0.22) / 0.14))
            return [("Body-02", w2), ("Body-01", 1.0 - w2)]
        if idx in sleeve_l_indices:
            ax = co.x
            if ax <= 0.185:
                w = min(1.0, max(0.0, (ax - 0.135) / 0.05))
                return [("Arm-01-L", w), ("Body-02", 1.0 - w)]
            if ax < 0.285:
                w = min(1.0, max(0.0, (ax - 0.185) / 0.10))
                return [("Arm-01-L", 1.0)] if w < 0.5 else [("Arm-01-L", 1.0)]
            w = min(1.0, max(0.0, (ax - 0.285) / 0.135))
            return [("Arm-L", w), ("Arm-01-L", 1.0 - w)]
        if idx in sleeve_r_indices:
            ax = abs(co.x)
            if ax <= 0.185:
                w = min(1.0, max(0.0, (ax - 0.135) / 0.05))
                return [("Arm-01-R", w), ("Body-02", 1.0 - w)]
            if ax < 0.285:
                return [("Arm-01-R", 1.0)]
            w = min(1.0, max(0.0, (ax - 0.285) / 0.135))
            return [("Arm-R", w), ("Arm-01-R", 1.0 - w)]
        return [("Body-02", 1.0)]

    finalize_and_create_obj("x5-top", bm, mats["top"], arm_obj, weight_fn=top_weights)

    # Smooth plush mitten hands at wrists (0.445)
    bm_hands = bmesh.new()
    add_ellipsoid_to_bm(bm_hands, (0.446, 0, 0.485), 0.054, 0.050, 0.048, u_segs=18, v_segs=12)
    add_ellipsoid_to_bm(bm_hands, (-0.446, 0, 0.485), 0.054, 0.050, 0.048, u_segs=18, v_segs=12)
    finalize_and_create_obj(
        "x5-hands",
        bm_hands,
        mats["skin"],
        arm_obj,
        weight_fn=lambda _idx, co: [("Hand-L", 1.0)] if co.x > 0 else [("Hand-R", 1.0)],
    )


def build_pants_and_shoes(arm_obj, mats):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Pelvis shorts band z in [0.165..0.242]:
    # Strictly inside sweater hem (0.152 x 0.128 at top <= sweater bottom 0.180 x 0.152) -> ZERO Z-fighting or jagged edges!
    add_tapered_limb_to_bm(
        bm, (0, 0, 0.165), (0, 0, 0.242), 0.164, 0.136, 0.146, 0.122,
        segs=24, steps=4, uv_layer=uv_layer, uv_box=(0.05, 0.95, 0.36, 0.48),
        bulge_mid=0.05,
    )

    # Left & right legs softly blended out of pelvis
    add_tapered_limb_to_bm(
        bm, (0.090, 0, 0.232), (0.090, 0, 0.062), 0.080, 0.076, 0.064, 0.064,
        segs=22, steps=6, uv_layer=uv_layer, uv_box=(0.05, 0.45, 0.42, 0.96),
        bulge_mid=0.05,
    )
    add_tapered_limb_to_bm(
        bm, (-0.090, 0, 0.232), (-0.090, 0, 0.062), 0.080, 0.076, 0.064, 0.064,
        segs=22, steps=6, uv_layer=uv_layer, uv_box=(0.55, 0.95, 0.42, 0.96),
        bulge_mid=0.05,
    )

    # Sculpted plump chibi sneakers
    add_ellipsoid_to_bm(bm, (0.090, -0.024, 0.044), 0.076, 0.110, 0.045, u_segs=20, v_segs=12, uv_layer=uv_layer, uv_box=(0.05, 0.45, 0.05, 0.30))
    add_ellipsoid_to_bm(bm, (-0.090, -0.024, 0.044), 0.076, 0.110, 0.045, u_segs=20, v_segs=12, uv_layer=uv_layer, uv_box=(0.55, 0.95, 0.05, 0.30))

    def pants_weights(_idx, co):
        x, z = co.x, co.z
        if z > 0.205 and abs(x) < 0.06:
            return [("Body-01", 1.0)]
        side = "L" if x >= 0 else "R"
        if z <= 0.068:
            return [(f"Foot-{side}", 1.0)]
        if z <= 0.145:
            return [(f"Leg-02-{side}", 1.0)]
        w1 = min(1.0, max(0.0, (0.232 - z) / 0.06))
        return [(f"Leg-01-{side}", w1), ("Body-01", 1.0 - w1)]

    finalize_and_create_obj("x5-pants", bm, mats["pants"], arm_obj, weight_fn=pants_weights)


def add_actions(arm_obj):
    arm_obj.animation_data_create()
    pb = arm_obj.pose.bones
    for b in pb.values():
        b.rotation_mode = "QUATERNION"

    def world_euler_to_bone_quat(bname, wx, wy, wz):
        bone = arm_obj.data.bones[bname]
        m_world = Euler((wx, wy, wz), "XYZ").to_matrix().to_4x4()
        bm_rest = bone.matrix_local
        local_mat = bm_rest.inverted() @ m_world @ bm_rest
        return local_mat.to_quaternion()

    def build_clip(name, frame_specs):
        act = bpy.data.actions.new(name=name)
        act.use_fake_user = True
        arm_obj.animation_data.action = act
        for frame, spec in frame_specs:
            for bname, pbone in pb.items():
                entry = spec.get(bname, {})
                loc = entry.get("loc", (0.0, 0.0, 0.0))
                wrot = entry.get("wrot", (0.0, 0.0, 0.0))
                bone = arm_obj.data.bones[bname]
                pbone.location = bone.matrix_local.to_3x3().inverted() @ Vector(loc)
                pbone.rotation_quaternion = world_euler_to_bone_quat(bname, *wrot)
                pbone.keyframe_insert(data_path="location", frame=frame)
                pbone.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        return act

    def idle_frame(head_rx=0.0, head_rz=0.0, body_z=0.0, arm_dy=0.92, arm_dz=0.0):
        return {
            "Root": {"loc": (0, 0, body_z)},
            "Body-02": {"wrot": (0.02, 0.0, 0.0)},
            "Head": {"wrot": (head_rx, 0.0, head_rz)},
            "Arm-01-L": {"wrot": (0.0, arm_dy, -arm_dz)},
            "Arm-L": {"wrot": (0.0, 0.15, -0.10)},
            "Arm-01-R": {"wrot": (0.0, -arm_dy, arm_dz)},
            "Arm-R": {"wrot": (0.0, -0.15, 0.10)},
        }

    build_clip("x5-idle-01", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.94, 0.04)),
        (30, idle_frame(-0.04, 0.04, 0.014, 0.86, 0.08)),
        (60, idle_frame(0.0, 0.0, 0.0, 0.94, 0.04)),
    ])

    build_clip("x5-idle-02", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.94)),
        (16, idle_frame(-0.14, 0.10, 0.025, 0.72, 0.14)),
        (32, idle_frame(0.06, -0.08, 0.015, 0.78, 0.12)),
        (48, idle_frame(0.0, 0.0, 0.0, 0.94)),
    ])

    build_clip("x5-idle-03", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.94)),
        (20, idle_frame(-0.06, 0.30, 0.01, 0.86, 0.12)),
        (44, idle_frame(-0.06, -0.30, 0.01, 0.86, 0.12)),
        (64, idle_frame(0.0, 0.0, 0.0, 0.94)),
    ])

    build_clip("x5-idle-04", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.94)),
        (14, idle_frame(0.08, 0.0, 0.06, 0.25, 0.15)),
        (28, idle_frame(-0.02, 0.0, 0.0, 0.94)),
        (42, idle_frame(0.08, 0.0, 0.05, 0.32, 0.15)),
        (56, idle_frame(0.0, 0.0, 0.0, 0.94)),
    ])

    build_clip("x5-react-wave", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (14, {"Root": {"loc": (0, 0, 0.03)}, "Head": {"wrot": (0.06, 0.08, -0.10)}, "Arm-01-L": {"wrot": (0.0, -0.62, -0.22)}, "Arm-L": {"wrot": (0.0, -0.25, 0.0)}, "Arm-01-R": {"wrot": (0.0, -0.92, 0.05)}}),
        (26, {"Root": {"loc": (0, 0, 0.03)}, "Head": {"wrot": (0.06, -0.06, 0.08)}, "Arm-01-L": {"wrot": (0.0, -0.32, -0.22)}, "Arm-L": {"wrot": (0.0, -0.10, 0.0)}, "Arm-01-R": {"wrot": (0.0, -0.92, 0.05)}}),
        (40, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-react-jump", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (14, {"Root": {"loc": (0, 0, 0.10)}, "Head": {"wrot": (0.10, 0.0, 0.0)}, "Arm-01-L": {"wrot": (0.0, -0.58, -0.25)}, "Arm-01-R": {"wrot": (0.0, 0.58, 0.25)}, "Leg-01-L": {"wrot": (-0.25, 0, 0)}, "Leg-01-R": {"wrot": (-0.25, 0, 0)}}),
        (30, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-greet", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (14, {"Root": {"loc": (0, 0, 0.03)}, "Head": {"wrot": (0.04, 0.06, -0.12)}, "Arm-01-R": {"wrot": (0.0, 0.65, 0.20)}, "Arm-R": {"wrot": (0.0, 0.30, 0.0)}, "Arm-01-L": {"wrot": (0.0, 0.92, 0.0)}}),
        (26, {"Root": {"loc": (0, 0, 0.03)}, "Head": {"wrot": (0.04, -0.06, -0.10)}, "Arm-01-R": {"wrot": (0.0, 0.35, 0.20)}, "Arm-R": {"wrot": (0.0, 0.12, 0.0)}, "Arm-01-L": {"wrot": (0.0, 0.92, 0.0)}}),
        (42, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-celebrate", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (15, {"Root": {"loc": (0, 0, 0.12)}, "Head": {"wrot": (0.12, 0.0, 0.0)}, "Arm-01-L": {"wrot": (0.0, -0.72, -0.20)}, "Arm-01-R": {"wrot": (0.0, 0.72, 0.20)}}),
        (30, {"Root": {"loc": (0, 0, 0.04)}, "Head": {"wrot": (0.04, 0.0, 0.0)}, "Arm-01-L": {"wrot": (0.0, -0.42, -0.20)}, "Arm-01-R": {"wrot": (0.0, 0.42, 0.20)}}),
        (45, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-sad", [
        (1, idle_frame(-0.22, -0.10, -0.02, 1.05, -0.06)),
        (30, idle_frame(-0.28, 0.10, -0.025, 1.08, -0.06)),
        (60, idle_frame(-0.22, -0.10, -0.02, 1.05, -0.06)),
    ])

    build_clip("x5-admire-room", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (18, {"Root": {"loc": (0, 0, 0.02), "wrot": (0, 0, 0.32)}, "Head": {"wrot": (0.08, 0.0, 0.20)}, "Arm-01-L": {"wrot": (0, 0.15, -0.35)}, "Arm-01-R": {"wrot": (0, -0.85, 0.10)}}),
        (36, {"Root": {"loc": (0, 0, 0.02), "wrot": (0, 0, -0.28)}, "Head": {"wrot": (0.08, 0.0, -0.20)}, "Arm-01-L": {"wrot": (0, 0.85, -0.10)}, "Arm-01-R": {"wrot": (0, -0.15, 0.35)}}),
        (54, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-twirl-outfit", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (16, {"Root": {"loc": (0, 0, 0.03), "wrot": (0, 0, 0.48)}, "Arm-01-L": {"wrot": (0, 0.30, -0.25)}, "Arm-01-R": {"wrot": (0, -0.30, 0.25)}}),
        (32, {"Root": {"loc": (0, 0, 0.03), "wrot": (0, 0, -0.48)}, "Arm-01-L": {"wrot": (0, 0.30, -0.25)}, "Arm-01-R": {"wrot": (0, -0.30, 0.25)}}),
        (48, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    build_clip("x5-wash-lather", [
        (1, idle_frame(-0.08, 0.06, 0.0, 0.45, -0.55)),
        (20, idle_frame(-0.04, -0.08, 0.015, 0.25, -0.65)),
        (40, idle_frame(-0.08, 0.06, 0.0, 0.45, -0.55)),
    ])

    build_clip("x5-wash-sparkle", [
        (1, idle_frame(0.0, 0.0, 0.0, 0.92)),
        (16, {"Root": {"loc": (0, 0, 0.11)}, "Head": {"wrot": (0.10, 0.0, 0.0)}, "Arm-01-L": {"wrot": (0, -0.68, -0.25)}, "Arm-01-R": {"wrot": (0, 0.68, 0.25)}}),
        (36, idle_frame(0.0, 0.0, 0.0, 0.92)),
    ])

    arm_obj.animation_data.action = bpy.data.actions["x5-idle-01"]
    bpy.context.scene.frame_set(1)


def build_mascot(gender):
    clear_scene()
    arm_obj = create_armature(gender)

    mats = {
        "skin": make_mat("x5-skin", (0.98, 0.81, 0.69), roughness=0.48, coat=0.14),
        "blush": make_mat("x5-face-blush", (0.96, 0.56, 0.54), roughness=0.62, coat=0.05),
        "white": make_mat("x5-eye-white", (0.99, 0.99, 0.99), roughness=0.20, coat=0.20),
        "eye": make_mat("x5-eye-iris", (0.14, 0.24, 0.18), roughness=0.12, coat=0.80),
        "mouth": make_mat("x5-mouth-mat", (0.76, 0.28, 0.28), roughness=0.40),
        "hair": make_mat(
            "x5-hair-chestnut" if gender == "female" else "x5-hair-brown",
            (0.36, 0.17, 0.09) if gender == "female" else (0.24, 0.14, 0.08),
            roughness=0.52,
            coat=0.12,
        ),
        "bow": make_mat("x5-bow-red", (0.88, 0.08, 0.14), roughness=0.38, coat=0.15),
        "top": make_mat("x5-top", (0.37, 0.69, 0.18), roughness=0.54, coat=0.06),
        "pants": make_mat("x5-pants", (0.20, 0.28, 0.40), roughness=0.58, coat=0.04),
    }

    build_head_and_face(arm_obj, gender, mats)
    build_torso_and_arms(arm_obj, gender, mats)
    build_pants_and_shoes(arm_obj, mats)
    add_actions(arm_obj)

    # Verification sanity: ensure zero Arm-* weights on torso z < 0.40 AND all 6 top groups populated!
    outer = bpy.data.objects["x5-top"]
    bad_waist = []
    vg_counts = {}
    for v in outer.data.vertices:
        for g in v.groups:
            gname = outer.vertex_groups[g.group].name
            if g.weight > 0.001:
                vg_counts[gname] = vg_counts.get(gname, 0) + 1
            if v.co.z < 0.40 and gname.startswith("Arm-") and g.weight > 0.001:
                bad_waist.append((v.index, round(v.co.x, 3), round(v.co.z, 3), gname))
    assert not bad_waist, f"Waist weight bleed on {gender}: {bad_waist[:5]}"
    for req_g in ("Body-01", "Body-02", "Arm-01-L", "Arm-L", "Arm-01-R", "Arm-R"):
        assert vg_counts.get(req_g, 0) > 20, f"Missing/empty vertex group {req_g} on {gender}: {vg_counts}"
    print(f"Verified {gender} outerwear vertex groups: {vg_counts}")

    out_name = "X5_Female.glb" if gender == "female" else "X5_Male.glb"
    out_path = os.path.join(OUT_DIR, out_name)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_bake_animation=False,
        export_optimize_animation_size=True,
    )
    print(f"Exported {out_name}: {os.path.getsize(out_path)} bytes (waist_bleed=0)")


if __name__ == "__main__":
    build_mascot("male")
    build_mascot("female")
