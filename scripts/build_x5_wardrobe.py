"""Build Tailored X5 Wardrobe Kit GLB containing seamless back-of-head hair fill,
clean 6-panel X5 cap, hats, curve-fitted eyewear around chibi eyes, headphones,
scarf, backpack, contoured volunteer vest, and heart pendant.

Verified mascot measurements in headMount / torsoMount space:
  Three.js (+X=charLeft, +Y=up, +Z=forward) <- Blender (X, Z, -Y) with export_yup=True.
  headMount center (0,0,0):
    Head radius at eye equator (z=0): ~0.415..0.432
    Eye centers: Left (-0.205, Yb=-0.355 surface / frames at -0.398, Z=0), Right (+0.205, -0.398, 0)
    Hair back gap (both Male & Female): rear center +/-40deg around +Y_blender
    Hair top: Z = +0.394
  torsoMount center (0,0,0):
    Torso core: |x| <= 0.200, z_fwd in [-0.174..0.174], z_up in [-0.208..+0.242]
"""

import math
import os
import bpy
import bmesh


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, metallic=0.0, roughness=0.45, coat=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    return mat


def link_obj(obj, parent=None):
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def make_empty(name, loc=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = loc
    return link_obj(emp, parent)


def make_mesh(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), parent=None):
    m = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, m)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    obj.data.materials.append(mat)
    return link_obj(obj, parent)


def add_box(name, size, loc, mat, bevel=0.008, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.3), segments=3, affect="EDGES")
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_cyl(name, r1, r2, depth, loc, mat, segs=32, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return make_mesh(name, bm, mat, loc=loc, rot=rot, scale=scale, parent=parent)


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None, u=28, v=18):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def add_torus_ring(name, major_r, minor_r, loc, mat, segs=36, ring_segs=14, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = (i / segs) * 2 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(ring_segs):
            b = (j / ring_segs) * 2 * math.pi
            rr = major_r + math.cos(b) * minor_r
            zz = math.sin(b) * minor_r
            ring.append(bm.verts.new((ca * rr, sa * rr, zz)))
        rings.append(ring)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for j in range(ring_segs):
            jn = (j + 1) % ring_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_tube_curve(name, pts, radius, mat, ring_segs=10, parent=None):
    """Sweep circular cross-section cleanly along a 3D polyline."""
    bm = bmesh.new()
    n = len(pts)
    rings = []
    for idx, p in enumerate(pts):
        p_prev = pts[max(0, idx - 1)]
        p_next = pts[min(n - 1, idx + 1)]
        tx = p_next[0] - p_prev[0]
        ty = p_next[1] - p_prev[1]
        tz = p_next[2] - p_prev[2]
        tl = math.sqrt(tx * tx + ty * ty + tz * tz) or 1.0
        tx, ty, tz = tx / tl, ty / tl, tz / tl
        # Stable frame
        up = (0.0, 0.0, 1.0) if abs(tz) < 0.9 else (0.0, 1.0, 0.0)
        nx = ty * up[2] - tz * up[1]
        ny = tz * up[0] - tx * up[2]
        nz = tx * up[1] - ty * up[0]
        nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        nx, ny, nz = nx / nl, ny / nl, nz / nl
        bx = ty * nz - tz * ny
        by = tz * nx - tx * nz
        bz = tx * ny - ty * nx
        ring = []
        for j in range(ring_segs):
            a = (j / ring_segs) * 2 * math.pi
            ca, sa = math.cos(a) * radius, math.sin(a) * radius
            ring.append(bm.verts.new((p[0] + nx * ca + bx * sa, p[1] + ny * ca + by * sa, p[2] + nz * ca + bz * sa)))
        rings.append(ring)
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(ring_segs):
            jn = (j + 1) % ring_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    # End caps
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    return make_mesh(name, bm, mat, parent=parent)


def build_rounded_lens_mesh(name, w_half, h_half, corner_exp, frame_w, loc, yaw, mat_frame, mat_lens, parent):
    """Build sleek curved wayfarer sunglasses rim + tinted lens fitted smoothly around the head contour."""
    pts = []
    segs = 32
    rx_inner, ry_inner = w_half, h_half
    rx_outer, ry_outer = w_half + frame_w, h_half + frame_w
    rings_outer = []
    rings_inner = []
    for side_thick, depth_y in ((-0.014, rings_outer), (0.014, rings_inner)):
        pass

    # Build thick rounded frame loop (front ring & back ring -> solid beveled rim) + inner lens sheet
    bm_frame = bmesh.new()
    bm_lens = bmesh.new()
    front_o, front_i, back_o, back_i = [], [], [], []
    lens_verts_f, lens_verts_b = [], []

    for k in range(segs):
        a = (k / segs) * 2 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        sx = math.copysign(abs(ca) ** corner_exp, ca)
        sz = math.copysign(abs(sa) ** corner_exp, sa)
        # Mild spherical curve in Y_blender (+0.022 curve at outer sides)
        curve_y = 0.024 * (sx * sx)
        ox, oz = sx * rx_outer, sz * ry_outer
        ix, iz = sx * rx_inner, sz * ry_inner
        front_o.append(bm_frame.verts.new((ox, -0.015 + curve_y, oz)))
        front_i.append(bm_frame.verts.new((ix, -0.015 + curve_y, iz)))
        back_o.append(bm_frame.verts.new((ox, 0.014 + curve_y, oz)))
        back_i.append(bm_frame.verts.new((ix, 0.014 + curve_y, iz)))
        lens_verts_f.append(bm_lens.verts.new((ix * 1.03, -0.004 + curve_y, iz * 1.03)))
        lens_verts_b.append(bm_lens.verts.new((ix * 1.03, 0.005 + curve_y, iz * 1.03)))

    for k in range(segs):
        kn = (k + 1) % segs
        bm_frame.faces.new((front_o[kn], front_o[k], front_i[k], front_i[kn]))
        bm_frame.faces.new((back_i[kn], back_i[k], back_o[k], back_o[kn]))
        bm_frame.faces.new((front_o[k], front_o[kn], back_o[kn], back_o[k]))
        bm_frame.faces.new((front_i[kn], front_i[k], back_i[k], back_i[kn]))

    # Soft beveled lens solid
    cf = bm_lens.verts.new((0, -0.006, 0))
    cb = bm_lens.verts.new((0, 0.007, 0))
    for k in range(segs):
        kn = (k + 1) % segs
        bm_lens.faces.new((cf, lens_verts_f[kn], lens_verts_f[k]))
        bm_lens.faces.new((cb, lens_verts_b[k], lens_verts_b[kn]))

    make_mesh(f"{name}_Frame", bm_frame, mat_frame, loc=loc, rot=(0, 0, yaw), parent=parent)
    make_mesh(f"{name}_Lens", bm_lens, mat_lens, loc=loc, rot=(0, 0, yaw), parent=parent)


def build_back_hair_shell(name, mat, parent):
    """Build seamless smooth curved rear hair fill closing the back centerline gap on Male/Female hair."""
    bm = bmesh.new()
    # Azimuth covers the back half around +Y_blender (pi/2 +/- 0.44*pi)
    az_steps = 22
    el_steps = 16
    verts_out = []
    verts_in = []
    az_start = math.pi * 0.06
    az_end = math.pi * 0.94
    el_start = -0.34
    el_end = math.pi * 0.48
    for i in range(el_steps + 1):
        v = i / el_steps
        el = el_start + v * (el_end - el_start)
        cel, sel = math.cos(el), math.sin(el)
        row_o, row_i = [], []
        for j in range(az_steps + 1):
            u = j / az_steps
            az = az_start + u * (az_end - az_start)
            caz, saz = math.cos(az), math.sin(az)
            # Measured skull+hair profile around center Z=0.05 in headMount
            r_out = 0.422 * cel
            r_in = 0.375 * cel
            z_coord = 0.02 + sel * 0.372
            row_o.append(bm.verts.new((caz * r_out, saz * r_out, z_coord)))
            row_i.append(bm.verts.new((caz * r_in, saz * r_in, z_coord)))
        verts_out.append(row_o)
        verts_in.append(row_i)

    for i in range(el_steps):
        for j in range(az_steps):
            bm.faces.new((verts_out[i][j], verts_out[i][j + 1], verts_out[i + 1][j + 1], verts_out[i + 1][j]))
            bm.faces.new((verts_in[i + 1][j], verts_in[i + 1][j + 1], verts_in[i][j + 1], verts_in[i][j]))
    return make_mesh(name, bm, mat, parent=parent)


def build_curved_dome_cap(name, parent, m_green, m_red, m_white):
    """Seamless 6-panel sporty baseball cap sitting cleanly above eyes/eyebrows with curved red visor."""
    bm = bmesh.new()
    segs = 36
    rings = 14
    rows = []
    # Crown brim sits at z = +0.142 (cleanly above chibi eyes & glasses!) rising to +0.44
    for i in range(rings + 1):
        t = i / rings
        el = t * (math.pi * 0.5)
        r = 0.435 * math.cos(el)
        z = 0.142 + math.sin(el) * 0.295
        row = []
        for j in range(segs):
            a = (j / segs) * 2 * math.pi
            row.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        rows.append(row)
    for i in range(rings):
        for j in range(segs):
            jn = (j + 1) % segs
            bm.faces.new((rows[i][j], rows[i][jn], rows[i + 1][jn], rows[i + 1][j]))
    make_mesh("Cap_Dome", bm, m_green, parent=parent)

    # Smooth solid brim visor angled slightly outward above eyes
    bm_v = bmesh.new()
    v_ang_steps = 18
    v_rad_steps = 6
    grid_top, grid_bot = [], []
    for i in range(v_rad_steps + 1):
        rk = i / v_rad_steps
        row_t, row_b = [], []
        for j in range(v_ang_steps + 1):
            ak = (j / v_ang_steps) * 2 - 1
            ang = -math.pi * 0.5 + ak * 0.85
            reach = 0.405 + rk * (0.275 * math.cos(ak * 0.85))
            drop = rk * 0.025 * (1.0 + 0.35 * ak * ak)
            x = math.cos(ang) * reach
            y = math.sin(ang) * reach
            row_t.append(bm_v.verts.new((x, y, 0.170 - drop)))
            row_b.append(bm_v.verts.new((x, y, 0.146 - drop)))
        grid_top.append(row_t)
        grid_bot.append(row_b)
    for i in range(v_rad_steps):
        for j in range(v_ang_steps):
            bm_v.faces.new((grid_top[i][j], grid_top[i][j + 1], grid_top[i + 1][j + 1], grid_top[i + 1][j]))
            bm_v.faces.new((grid_bot[i + 1][j], grid_bot[i + 1][j + 1], grid_bot[i][j + 1], grid_bot[i][j]))
    for j in range(v_ang_steps):
        bm_v.faces.new((grid_top[-1][j], grid_top[-1][j + 1], grid_bot[-1][j + 1], grid_bot[-1][j]))
    make_mesh("Cap_Visor", bm_v, m_red, parent=parent)

    # Front crest emblem & top button
    add_sphere("Cap_Badge", 0.062, (0, -0.408, 0.258), m_white, scale=(1.25, 0.32, 0.92), parent=parent)
    add_sphere("Cap_TopBtn", 0.036, (0, 0, 0.442), m_red, scale=(1.0, 1.0, 0.6), parent=parent)


def build_contoured_vest(name, parent, m_green, m_dark, m_red):
    """Smooth open-front contoured volunteer vest wrapping torso core (x<=0.20, y_fwd<=0.175)."""
    bm = bmesh.new()
    segs = 26
    z_steps = 6
    a_out, b_out = 0.228, 0.198
    a_in, b_in = 0.198, 0.172
    # Span front-left around back to front-right, leaving crisp front center zipper gap (-72deg..-108deg open)
    ang_start = -math.pi * 0.38
    ang_end = math.pi * 1.38
    rows_o, rows_i = [], []
    for iz in range(z_steps + 1):
        zk = iz / z_steps
        z = -0.175 + zk * 0.375
        taper = 1.0 - 0.10 * max(0, zk - 0.65)
        ro, ri = [], []
        for j in range(segs + 1):
            a = ang_start + (j / segs) * (ang_end - ang_start)
            ca, sa = math.cos(a), math.sin(a)
            ro.append(bm.verts.new((ca * a_out * taper, sa * b_out * taper, z)))
            ri.append(bm.verts.new((ca * a_in * taper, sa * b_in * taper, z)))
        rows_o.append(ro)
        rows_i.append(ri)
    for iz in range(z_steps):
        for j in range(segs):
            bm.faces.new((rows_o[iz][j], rows_o[iz][j + 1], rows_o[iz + 1][j + 1], rows_o[iz + 1][j]))
            bm.faces.new((rows_i[iz + 1][j], rows_i[iz + 1][j + 1], rows_i[iz][j + 1], rows_i[iz][j]))
    # Cap top, bottom, and front vertical edges
    for j in range(segs):
        bm.faces.new((rows_o[-1][j], rows_o[-1][j + 1], rows_i[-1][j + 1], rows_i[-1][j]))
        bm.faces.new((rows_i[0][j], rows_i[0][j + 1], rows_o[0][j + 1], rows_o[0][j]))
    for iz in range(z_steps):
        bm.faces.new((rows_o[iz][0], rows_i[iz][0], rows_i[iz + 1][0], rows_o[iz + 1][0]))
        bm.faces.new((rows_i[iz][-1], rows_o[iz][-1], rows_o[iz + 1][-1], rows_i[iz + 1][-1]))
    make_mesh("Vest_Shell", bm, m_green, parent=parent)

    # Dark trim pockets on lower front flaps + small red heart badge on left chest
    add_box("Vest_PockL", (0.068, 0.018, 0.075), (-0.12, -0.178, -0.085), m_dark, bevel=0.006, rot=(0, 0, -0.45), parent=parent)
    add_box("Vest_PockR", (0.068, 0.018, 0.075), (0.12, -0.178, -0.085), m_dark, bevel=0.006, rot=(0, 0, 0.45), parent=parent)
    add_sphere("Vest_Pin", 0.028, (0.115, -0.185, 0.06), m_red, scale=(1.0, 0.45, 1.0), parent=parent)


def build_wardrobe():
    clear_scene()

    m_green = make_mat("Wear_X5Green", (0.31, 0.64, 0.15), roughness=0.52)
    m_green_dark = make_mat("Wear_GreenDark", (0.11, 0.36, 0.16), roughness=0.50)
    m_red = make_mat("Wear_5kaRed", (0.85, 0.08, 0.13), roughness=0.46)
    m_berry = make_mat("Wear_Berry", (0.68, 0.12, 0.28), roughness=0.55)
    m_yellow = make_mat("Wear_ChizhikYellow", (0.96, 0.74, 0.08), roughness=0.48)
    m_gold = make_mat("Wear_Gold", (0.94, 0.76, 0.28), metallic=0.88, roughness=0.20, coat=0.4)
    m_white = make_mat("Wear_White", (0.97, 0.97, 0.96), roughness=0.45)
    m_cream = make_mat("Wear_Cream", (0.95, 0.91, 0.84), roughness=0.62)
    m_dark = make_mat("Wear_Dark", (0.11, 0.13, 0.15), metallic=0.22, roughness=0.25, coat=0.5)
    m_lens_clear = make_mat("Wear_LensClear", (0.86, 0.94, 0.98), metallic=0.05, roughness=0.04, coat=1.0, alpha=0.14)
    m_lens_shade = make_mat("Wear_LensShade", (0.04, 0.16, 0.11), metallic=0.45, roughness=0.04, coat=1.0)
    m_hair_male = make_mat("Wear_HairMale", (0.24, 0.14, 0.08), roughness=0.68)
    m_hair_female = make_mat("Wear_HairFemale", (0.34, 0.16, 0.08), roughness=0.68)

    # ---- 0. SEAMLESS BACK HAIR CAPS ----
    hm = make_empty("Wear_HairBack_Male", (0, 2, 0))
    build_back_hair_shell("HairBack_MaleMesh", m_hair_male, hm)
    hf = make_empty("Wear_HairBack_Female", (2, 2, 0))
    build_back_hair_shell("HairBack_FemaleMesh", m_hair_female, hf)

    # ---- HEADWEAR ----
    # 1. Wear_Cap_X5 (clean default sporty X5 cap)
    cap = make_empty("Wear_Cap_X5", (0, 0, 0))
    build_curved_dome_cap("Wear_Cap_X5", cap, m_green, m_red, m_white)

    # 2. Wear_Beanie_X5
    beanie = make_empty("Wear_Beanie_X5", (2, 0, 0))
    add_sphere("Bn_Dome", 0.432, (0, 0, 0.15), m_green, scale=(1.01, 1.01, 0.72), parent=beanie)
    add_torus_ring("Bn_Cuff", 0.418, 0.062, (0, 0, 0.155), m_green_dark, parent=beanie)
    add_sphere("Bn_Pom", 0.086, (0, 0, 0.48), m_white, parent=beanie)

    # 3. Wear_BucketHat_Chizhik
    bucket = make_empty("Wear_BucketHat_Chizhik", (4, 0, 0))
    add_cyl("Bk_Crown", 0.415, 0.37, 0.22, (0, 0, 0.25), m_yellow, parent=bucket)
    add_cyl("Bk_Band", 0.420, 0.420, 0.045, (0, 0, 0.16), m_dark, parent=bucket)
    add_cyl("Bk_Brim", 0.59, 0.415, 0.09, (0, 0, 0.115), m_yellow, parent=bucket)

    # 4. Wear_Beret_Berry
    beret = make_empty("Wear_Beret_Berry", (6, 0, 0))
    add_sphere("Br_Body", 0.465, (0.04, 0.02, 0.27), m_berry, scale=(1.10, 1.06, 0.36), parent=beret)
    add_torus_ring("Br_Rim", 0.39, 0.036, (0, 0, 0.18), m_dark, parent=beret)
    add_cyl("Br_Stem", 0.014, 0.018, 0.065, (0.04, 0.02, 0.425), m_berry, parent=beret)

    # 5. Wear_ChefHat
    chef = make_empty("Wear_ChefHat", (8, 0, 0))
    add_cyl("Ch_Band", 0.375, 0.385, 0.14, (0, 0, 0.24), m_white, parent=chef)
    add_sphere("Ch_PuffC", 0.37, (0, 0, 0.39), m_white, scale=(1.04, 1.04, 0.68), parent=chef)
    for k in range(5):
        a = k * (2 * math.pi / 5)
        add_sphere(f"Ch_Puff_{k}", 0.19, (math.cos(a) * 0.21, math.sin(a) * 0.21, 0.36), m_white, parent=chef)

    # 6. Wear_Crown_Dobro
    crown = make_empty("Wear_Crown_Dobro", (10, 0, 0))
    add_torus_ring("Cr_Base", 0.285, 0.032, (0, 0, 0.32), m_gold, parent=crown)
    for k in range(6):
        a = k * (2 * math.pi / 6)
        add_cyl(f"Cr_Spike_{k}", 0.052, 0.008, 0.15, (math.cos(a) * 0.27, math.sin(a) * 0.27, 0.395), m_gold, segs=12, parent=crown)
    add_sphere("Cr_Gem", 0.048, (0, -0.305, 0.36), m_green, parent=crown)

    # ---- EYEWEAR & HEADPHONES (Calibrated around chibi eye centers +-0.205, Yb=-0.398) ----
    # 7. Wear_Glasses_Round
    glasses = make_empty("Wear_Glasses_Round", (0, -2, 0))
    for side, sx, yaw in (("L", -0.205, -0.42), ("R", 0.205, 0.42)):
        add_torus_ring(f"Gl_Rim_{side}", 0.122, 0.011, (sx, -0.398, 0.002), m_gold, rot=(math.pi / 2, 0, yaw), parent=glasses)
        add_cyl(f"Gl_Lens_{side}", 0.114, 0.114, 0.008, (sx, -0.398, 0.002), m_lens_clear, rot=(math.pi / 2, 0, yaw), parent=glasses)
    add_tube_curve("Gl_Bridge", [(-0.088, -0.435, 0.012), (0, -0.448, 0.025), (0.088, -0.435, 0.012)], 0.009, m_gold, parent=glasses)
    add_tube_curve("Gl_ArmL", [(-0.318, -0.342, 0.008), (-0.428, -0.21, 0.012), (-0.438, -0.02, 0.0)], 0.008, m_gold, parent=glasses)
    add_tube_curve("Gl_ArmR", [(0.318, -0.342, 0.008), (0.428, -0.21, 0.012), (0.438, -0.02, 0.0)], 0.008, m_gold, parent=glasses)

    # 8. Wear_Sunglasses_X5 (Sleek curved oval/wayfarer designer sunglasses)
    shades = make_empty("Wear_Sunglasses_X5", (2, -2, 0))
    for side, sx, yaw in (("L", -0.205, -0.42), ("R", 0.205, 0.42)):
        build_rounded_lens_mesh(f"Sh_{side}", 0.115, 0.084, 0.65, 0.018, (sx, -0.402, 0.004), yaw, m_dark, m_lens_shade, shades)
    add_tube_curve("Sh_BridgeTop", [(-0.092, -0.436, 0.036), (0, -0.452, 0.044), (0.092, -0.436, 0.036)], 0.011, m_gold, parent=shades)
    add_tube_curve("Sh_ArmL", [(-0.326, -0.342, 0.018), (-0.430, -0.21, 0.018), (-0.440, -0.01, -0.005)], 0.012, m_dark, parent=shades)
    add_tube_curve("Sh_ArmR", [(0.326, -0.342, 0.018), (0.430, -0.21, 0.018), (0.440, -0.01, -0.005)], 0.012, m_dark, parent=shades)

    # 9. Wear_Headphones_X5 (Wide arch r=0.47 clearing hair + oval cushioned cups)
    hp = make_empty("Wear_Headphones_X5", (4, -2, 0))
    bm_arc = bmesh.new()
    segs, r_segs = 26, 10
    rings = []
    for i in range(segs + 1):
        a = -0.10 + (i / segs) * (math.pi + 0.20)
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(r_segs):
            b = (j / r_segs) * 2 * math.pi
            rr = 0.468 + math.cos(b) * 0.025
            yy = math.sin(b) * 0.048
            ring.append(bm_arc.verts.new((ca * rr, yy, sa * rr + 0.04)))
        rings.append(ring)
    for i in range(segs):
        for j in range(r_segs):
            jn = (j + 1) % r_segs
            bm_arc.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    make_mesh("Hp_Band", bm_arc, m_dark, parent=hp)
    for sx in (-0.458, 0.458):
        add_cyl(f"Hp_Cushion_{sx}", 0.135, 0.135, 0.065, (sx, 0, 0.01), m_dark, rot=(0, math.pi / 2, 0), scale=(1.1, 1.0, 1.0), parent=hp)
        add_cyl(f"Hp_Cup_{sx}", 0.112, 0.102, 0.075, (sx * 1.03, 0, 0.01), m_dark, rot=(0, math.pi / 2, 0), parent=hp)
        add_cyl(f"Hp_Accent_{sx}", 0.072, 0.072, 0.084, (sx * 1.04, 0, 0.01), m_green, rot=(0, math.pi / 2, 0), parent=hp)

    # ---- TORSO / NECK ACCESSORIES (Calibrated to torso core) ----
    # 10. Wear_Scarf_Knit
    scarf = make_empty("Wear_Scarf_Knit", (0, -4, 0))
    add_torus_ring("Sc_Collar", 0.205, 0.052, (0, 0, 0.145), m_red, parent=scarf)
    add_torus_ring("Sc_Stripe", 0.210, 0.024, (0, 0, 0.150), m_cream, parent=scarf)
    add_box("Sc_Tail", (0.095, 0.042, 0.21), (-0.075, -0.195, 0.02), m_red, 0.016, parent=scarf, rot=(0.14, 0, 0.14))
    add_box("Sc_TailStripe", (0.097, 0.044, 0.036), (-0.078, -0.200, -0.045), m_cream, 0.010, parent=scarf, rot=(0.14, 0, 0.14))

    # 11. Wear_Backpack_X5
    pack = make_empty("Wear_Backpack_X5", (2, -4, 0))
    add_box("Bp_Main", (0.28, 0.16, 0.30), (0, 0.23, 0.01), m_green, 0.045, parent=pack)
    add_box("Bp_Pocket", (0.21, 0.07, 0.14), (0, 0.31, -0.055), m_green_dark, 0.025, parent=pack)
    add_box("Bp_Badge", (0.065, 0.02, 0.065), (0, 0.345, -0.045), m_white, 0.008, parent=pack)

    # 12. Wear_Vest_Volunteer
    vest = make_empty("Wear_Vest_Volunteer", (4, -4, 0))
    build_contoured_vest("Vest", vest, m_green, m_green_dark, m_red)

    # 13. Wear_HeartPendant
    pend = make_empty("Wear_HeartPendant", (6, -4, 0))
    add_torus_ring("Pn_Chain", 0.185, 0.009, (0, -0.01, 0.135), m_gold, parent=pend, rot=(0.30, 0, 0))
    add_box("Pn_Heart", (0.062, 0.024, 0.062), (0, -0.198, 0.045), m_red, 0.014, parent=pend, rot=(0, math.pi / 4, 0))

    out_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "x5", "X5_Wardrobe_Kit.glb"))
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_apply=False)
    print(f"Exported tailored X5_Wardrobe_Kit.glb ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    build_wardrobe()
