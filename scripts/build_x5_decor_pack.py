"""Build X5 Decor Pack GLB:
- Chandeliers (origin at ceiling z=0, hanging downward -Z): Kit_Chandelier_Bulb, Sputnik, Rattan, Ring
- Floor Lamps (origin at floor z=0): Kit_Lamp_Classic, Arc, Tripod
- TV & Media Units (origin at floor z=0, facing -Y Blender / +Z Three.js): Kit_TV_Modern, Easel, Retro
- Poufs (origin at floor z=0): Kit_Pouf_Knit, Velvet, Beanbag
- Window Blinds (centered at window): Kit_Curtains_Blinds
- Whitebox Construction Props (origin at floor z=0): Kit_Whitebox_Stage
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission_strength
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


def add_box(name, size, loc, mat, bevel=0.015, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES")
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_cyl(name, r1, r2, depth, loc, mat, segs=24, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return make_mesh(name, bm, mat, loc=loc, rot=rot, scale=scale, parent=parent)


def add_rod_between(name, p1, p2, r1, r2, mat, segs=18, parent=None):
    """Create a cylinder whose endpoints sit EXACTLY at p1 and p2 (prevents inverted Euler tilts)."""
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-5:
        length = 1e-5
    mid = (v1 + v2) * 0.5
    rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_euler()
    return add_cyl(name, r1, r2, length, tuple(mid), mat, segs=segs, parent=parent, rot=tuple(rot))


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def add_torus(name, major_r, minor_r, loc, mat, segs=32, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    rings = []
    r_segs = 10
    for i in range(segs):
        a = (i / segs) * 2 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(r_segs):
            b = (j / r_segs) * 2 * math.pi
            rr = major_r + math.cos(b) * minor_r
            zz = math.sin(b) * minor_r
            ring.append(bm.verts.new((ca * rr, sa * rr, zz)))
        rings.append(ring)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for j in range(r_segs):
            jn = (j + 1) % r_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def build_decor():
    clear_scene()

    m_oak = make_mat("Dec_Oak", (0.72, 0.50, 0.29), roughness=0.52)
    m_walnut = make_mat("Dec_Walnut", (0.38, 0.24, 0.14), roughness=0.54)
    m_brass = make_mat("Dec_Brass", (0.86, 0.70, 0.34), metallic=0.90, roughness=0.22)
    m_black = make_mat("Dec_BlackMetal", (0.12, 0.13, 0.15), metallic=0.65, roughness=0.38)
    m_marble = make_mat("Dec_Marble", (0.91, 0.90, 0.87), roughness=0.28, coat=0.4)
    m_bulb = make_mat("Dec_WarmBulb", (1.0, 0.93, 0.78), roughness=0.20, emission=(1.0, 0.82, 0.45), emission_strength=2.6)
    m_shade_cream = make_mat("Dec_ShadeCream", (0.98, 0.93, 0.84), roughness=0.72, emission=(1.0, 0.76, 0.38), emission_strength=0.9)
    m_rattan = make_mat("Dec_Rattan", (0.76, 0.57, 0.34), roughness=0.80)
    m_screen = make_mat("Dec_TVScreen", (0.18, 0.48, 0.32), roughness=0.14, coat=0.9, emission=(0.24, 0.62, 0.36), emission_strength=0.85)
    m_cream_knit = make_mat("Dec_CreamKnit", (0.93, 0.89, 0.82), roughness=0.92)
    m_velvet_x5 = make_mat("Dec_VelvetX5", (0.24, 0.52, 0.24), roughness=0.84)
    m_mustard = make_mat("Dec_Mustard", (0.92, 0.68, 0.18), roughness=0.78)
    m_kraft = make_mat("Dec_KraftBox", (0.74, 0.58, 0.40), roughness=0.86)
    m_white = make_mat("Dec_White", (0.95, 0.95, 0.93), roughness=0.45)
    m_tape = make_mat("Dec_Tape", (0.85, 0.74, 0.52), roughness=0.55)
    m_green = make_mat("Dec_X5Green", (0.36, 0.68, 0.18), roughness=0.42)

    # ---- 1. CHANDELIERS (ceiling mount z=0 -> downward -Z) ----
    ch_bulb = make_empty("Kit_Chandelier_Bulb", (0, 0, 0))
    add_cyl("ChB_Canopy", 0.08, 0.08, 0.03, (0, 0, -0.015), m_black, parent=ch_bulb)
    add_cyl("ChB_Cord", 0.012, 0.012, 0.62, (0, 0, -0.32), m_black, parent=ch_bulb)
    add_cyl("ChB_Socket", 0.032, 0.028, 0.08, (0, 0, -0.65), m_black, parent=ch_bulb)
    add_sphere("ChB_Bulb", 0.065, (0, 0, -0.73), m_bulb, parent=ch_bulb)

    ch_sputnik = make_empty("Kit_Chandelier_Sputnik", (2, 0, 0))
    add_cyl("ChS_Canopy", 0.10, 0.10, 0.03, (0, 0, -0.015), m_brass, parent=ch_sputnik)
    add_cyl("ChS_Stem", 0.018, 0.018, 0.56, (0, 0, -0.29), m_brass, parent=ch_sputnik)
    hub_center = (0.0, 0.0, -0.58)
    add_sphere("ChS_Hub", 0.068, hub_center, m_brass, parent=ch_sputnik)
    for k in range(6):
        a = k * (2 * math.pi / 6)
        arm_z = -0.58 + (0.06 if k % 2 == 0 else -0.06)
        tip = (math.cos(a) * 0.44, math.sin(a) * 0.44, arm_z)
        add_rod_between(f"ChS_Arm_{k}", hub_center, tip, 0.010, 0.010, m_brass, segs=12, parent=ch_sputnik)
        add_sphere(f"ChS_Globe_{k}", 0.085, tip, m_bulb, parent=ch_sputnik)

    ch_rattan = make_empty("Kit_Chandelier_Rattan", (4, 0, 0))
    add_cyl("ChR_Canopy", 0.09, 0.09, 0.03, (0, 0, -0.015), m_brass, parent=ch_rattan)
    add_cyl("ChR_Cord", 0.014, 0.014, 0.52, (0, 0, -0.27), m_brass, parent=ch_rattan)
    add_cyl("ChR_Dome", 0.42, 0.14, 0.28, (0, 0, -0.64), m_rattan, segs=28, parent=ch_rattan)
    add_torus("ChR_Rim", 0.41, 0.02, (0, 0, -0.78), m_rattan, parent=ch_rattan)
    add_sphere("ChR_Bulb", 0.09, (0, 0, -0.66), m_bulb, parent=ch_rattan)

    ch_ring = make_empty("Kit_Chandelier_Ring", (6, 0, 0))
    add_cyl("ChL_Canopy", 0.11, 0.11, 0.03, (0, 0, -0.015), m_black, parent=ch_ring)
    for k in range(3):
        a = k * (2 * math.pi / 3)
        a_in = a + math.pi / 3.0
        add_rod_between(
            f"ChL_Wire_{k}",
            (math.cos(a) * 0.08, math.sin(a) * 0.08, -0.02),
            (math.cos(a) * 0.44, math.sin(a) * 0.44, -0.64),
            0.005, 0.005, m_black, segs=8, parent=ch_ring,
        )
        add_rod_between(
            f"ChL_WireIn_{k}",
            (math.cos(a_in) * 0.05, math.sin(a_in) * 0.05, -0.02),
            (math.cos(a_in) * 0.24, math.sin(a_in) * 0.24, -0.76),
            0.004, 0.004, m_black, segs=8, parent=ch_ring,
        )
    add_torus("ChL_RingOuter", 0.44, 0.025, (0, 0, -0.64), m_brass, parent=ch_ring)
    add_torus("ChL_RingGlow", 0.44, 0.016, (0, 0, -0.655), m_bulb, parent=ch_ring)
    add_torus("ChL_RingInner", 0.24, 0.020, (0, 0, -0.76), m_black, parent=ch_ring)
    add_torus("ChL_RingInnerGlow", 0.24, 0.013, (0, 0, -0.772), m_bulb, parent=ch_ring)

    # ---- 2. FLOOR LAMPS (floor origin z=0) ----
    l_classic = make_empty("Kit_Lamp_Classic", (0, -3, 0))
    add_cyl("LC_Base", 0.24, 0.22, 0.05, (0, 0, 0.025), m_oak, parent=l_classic)
    add_cyl("LC_Pole", 0.032, 0.026, 1.66, (0, 0, 0.88), m_oak, parent=l_classic)
    add_cyl("LC_Shade", 0.30, 0.22, 0.40, (0, 0, 1.84), m_shade_cream, parent=l_classic)

    l_arc = make_empty("Kit_Lamp_Arc", (2, -3, 0))
    add_cyl("LA_Base", 0.27, 0.26, 0.13, (0, 0, 0.065), m_marble, parent=l_arc)
    arc_pts = [
        (0.0, 0.0, 0.12),
        (0.0, 0.0, 1.38),
        (0.04, 0.0, 1.68),
        (0.14, 0.0, 1.90),
        (0.28, 0.0, 2.02),
        (0.42, 0.0, 2.04),
        (0.50, 0.0, 1.97),
        (0.50, 0.0, 1.87),
    ]
    for i in range(len(arc_pts) - 1):
        add_rod_between(f"LA_Seg_{i}", arc_pts[i], arc_pts[i + 1], 0.020, 0.018, m_brass, segs=12, parent=l_arc)
    add_sphere("LA_Shade", 0.21, (0.50, 0, 1.80), m_brass, scale=(1.0, 1.0, 0.65), parent=l_arc)
    add_sphere("LA_Bulb", 0.08, (0.50, 0, 1.72), m_bulb, parent=l_arc)

    l_tripod = make_empty("Kit_Lamp_Tripod", (4, -3, 0))
    for k in range(3):
        a = k * (2 * math.pi / 3)
        p_foot = (math.cos(a) * 0.30, math.sin(a) * 0.30, 0.0)
        p_top = (math.cos(a) * 0.042, math.sin(a) * 0.042, 1.50)
        add_rod_between(f"LT_Leg_{k}", p_foot, p_top, 0.024, 0.018, m_walnut, segs=14, parent=l_tripod)
    add_cyl("LT_Collar", 0.065, 0.065, 0.09, (0, 0, 1.50), m_brass, parent=l_tripod)
    add_cyl("LT_PoleNeck", 0.020, 0.020, 0.14, (0, 0, 1.60), m_brass, parent=l_tripod)
    add_cyl("LT_Shade", 0.28, 0.26, 0.42, (0, 0, 1.82), m_shade_cream, parent=l_tripod)

    # ---- 3. TV & MEDIA UNITS (floor origin z=0, faces -Y Blender / +Z Three.js) ----
    tv_mod = make_empty("Kit_TV_Modern", (0, -6, 0))
    add_box("TVM_Stand", (1.76, 0.44, 0.36), (0, 0, 0.32), m_oak, 0.02, parent=tv_mod)
    add_box("TVM_Doors", (1.68, 0.03, 0.30), (0, -0.228, 0.32), m_walnut, 0.01, parent=tv_mod)
    for lx in (-0.72, 0.72):
        for ly in (-0.16, 0.16):
            add_cyl(f"TVM_Leg_{lx}_{ly}", 0.022, 0.015, 0.15, (lx, ly, 0.075), m_black, parent=tv_mod)
    add_box("TVM_Bezel", (1.36, 0.05, 0.78), (0, 0.02, 0.98), m_black, 0.01, parent=tv_mod)
    add_box("TVM_Screen", (1.30, 0.02, 0.72), (0, -0.012, 0.98), m_screen, 0.004, parent=tv_mod)
    add_box("TVM_Neck", (0.28, 0.06, 0.14), (0, 0.03, 0.56), m_black, 0.008, parent=tv_mod)
    add_box("TVM_Soundbar", (0.92, 0.10, 0.07), (0, -0.10, 0.535), m_black, 0.015, parent=tv_mod)

    tv_easel = make_empty("Kit_TV_Easel", (3, -6, 0))
    # All 3 easel legs converge cleanly from wide floor base BEHIND the TV frame (Y >= +0.04) up to the top crown!
    easel_apex = (0.0, 0.20, 1.56)
    tve_leg_l = add_rod_between("TVE_LegL", (-0.46, 0.04, 0.0), (-0.055, 0.20, 1.56), 0.026, 0.019, m_walnut, parent=tv_easel)
    tve_leg_r = add_rod_between("TVE_LegR", (0.46, 0.04, 0.0), (0.055, 0.20, 1.56), 0.026, 0.019, m_walnut, parent=tv_easel)
    add_rod_between("TVE_LegB", (0.0, 0.56, 0.0), easel_apex, 0.026, 0.019, m_walnut, parent=tv_easel)
    add_rod_between("TVE_Crossbar", (-0.34, 0.085, 0.44), (0.34, 0.085, 0.44), 0.018, 0.018, m_walnut, parent=tv_easel)
    add_box("TVE_Crown", (0.18, 0.10, 0.08), (0, 0.20, 1.54), m_brass, 0.01, parent=tv_easel)
    # Walnut ledge & TV display sitting in front of the legs (screen faces -Y Blender = +Z Three.js)
    add_box("TVE_Ledge", (1.36, 0.12, 0.045), (0, -0.02, 0.65), m_walnut, 0.01, parent=tv_easel, rot=(-0.05, 0, 0))
    add_box("TVE_PegL", (0.05, 0.14, 0.04), (-0.30, 0.04, 0.65), m_black, 0.005, parent=tv_easel)
    add_box("TVE_PegR", (0.05, 0.14, 0.04), (0.30, 0.04, 0.65), m_black, 0.005, parent=tv_easel)
    add_box("TVE_BackMount", (0.30, 0.14, 0.14), (0, 0.06, 1.06), m_black, 0.01, parent=tv_easel)
    add_box("TVE_Frame", (1.32, 0.055, 0.78), (0, -0.035, 1.06), m_oak, 0.012, parent=tv_easel, rot=(-0.05, 0, 0))
    tve_screen = add_box("TVE_Screen", (1.24, 0.018, 0.70), (0, -0.068, 1.06), m_screen, 0.004, parent=tv_easel, rot=(-0.05, 0, 0))

    # Geometric regression gate for Kit_TV_Easel & Kit_Lamp_Tripod
    for leg_obj in (tve_leg_l, tve_leg_r):
        ys_at_tv = [v.co.y + leg_obj.location.y for v in leg_obj.data.vertices]
        assert max(ys_at_tv) >= 0.02, f"Easel leg too close to front: {ys_at_tv}"
    assert max(v.co.y + tve_screen.location.y for v in tve_screen.data.vertices) < 0.0, "Easel screen front wrong"

    tv_retro = make_empty("Kit_TV_Retro", (6, -6, 0))
    add_box("TVR_Credenza", (1.66, 0.46, 0.42), (0, 0, 0.36), m_walnut, 0.02, parent=tv_retro)
    for lx in (-0.68, 0.68):
        for ly in (-0.17, 0.17):
            add_cyl(f"TVR_Leg_{lx}_{ly}", 0.025, 0.014, 0.16, (lx, ly, 0.08), m_brass, parent=tv_retro)
    add_box("TVR_StandNeck", (0.52, 0.18, 0.08), (-0.12, 0.02, 0.59), m_black, 0.01, parent=tv_retro)
    add_box("TVR_Cabinet", (1.10, 0.14, 0.72), (-0.12, 0.02, 0.96), m_walnut, 0.03, parent=tv_retro)
    add_box("TVR_Screen", (0.98, 0.03, 0.60), (-0.12, -0.055, 0.96), m_screen, 0.015, parent=tv_retro)
    add_box("TVR_Turntable", (0.38, 0.30, 0.06), (0.58, 0, 0.60), m_black, 0.008, parent=tv_retro)
    add_cyl("TVR_Vinyl", 0.11, 0.11, 0.015, (0.58, 0, 0.635), m_cream_knit, parent=tv_retro)

    # ---- 4. POUFS (floor origin z=0) ----
    p_knit = make_empty("Kit_Pouf_Knit", (0, -9, 0))
    add_sphere("PK_Body", 0.38, (0, 0, 0.24), m_cream_knit, scale=(1.05, 1.05, 0.64), parent=p_knit)
    add_torus("PK_Ring1", 0.34, 0.04, (0, 0, 0.20), m_cream_knit, parent=p_knit)
    add_torus("PK_Ring2", 0.31, 0.035, (0, 0, 0.30), m_cream_knit, parent=p_knit)

    p_velvet = make_empty("Kit_Pouf_Velvet", (2, -9, 0))
    add_cyl("PV_Plinth", 0.34, 0.34, 0.06, (0, 0, 0.03), m_brass, parent=p_velvet)
    add_cyl("PV_Cush", 0.36, 0.35, 0.38, (0, 0, 0.25), m_velvet_x5, parent=p_velvet)
    add_sphere("PV_Top", 0.35, (0, 0, 0.43), m_velvet_x5, scale=(1.0, 1.0, 0.14), parent=p_velvet)

    p_bean = make_empty("Kit_Pouf_Beanbag", (4, -9, 0))
    add_sphere("PB_Base", 0.44, (0, 0, 0.26), m_mustard, scale=(1.05, 1.0, 0.62), parent=p_bean)
    add_sphere("PB_Back", 0.34, (0, 0.18, 0.46), m_mustard, scale=(1.0, 0.72, 0.95), parent=p_bean)

    # ---- 5. WINDOW BLINDS ----
    blinds = make_empty("Kit_Curtains_Blinds", (0, -12, 0))
    add_box("Bl_Pelmet", (3.06, 0.14, 0.12), (0, 0, 3.16), m_oak, 0.015, parent=blinds)
    for i in range(18):
        z = 1.18 + i * 0.108
        add_box(f"Bl_Slat_{i}", (2.94, 0.04, 0.012), (0, 0, z), m_oak, 0.002, parent=blinds, rot=(0.24, 0, 0))

    # ---- 6. WHITEBOX CONSTRUCTION STAGE PROPS (floor origin z=0) ----
    wb = make_empty("Kit_Whitebox_Stage", (4, -12, 0))
    add_box("Wb_Box1", (0.56, 0.46, 0.42), (-0.25, 0, 0.21), m_kraft, 0.015, parent=wb, rot=(0, 0, 0.18))
    add_box("Wb_Tape1", (0.57, 0.08, 0.43), (-0.25, 0, 0.21), m_tape, 0.005, parent=wb, rot=(0, 0, 0.18))
    add_box("Wb_Box2", (0.42, 0.36, 0.30), (-0.22, 0.04, 0.57), m_kraft, 0.012, parent=wb, rot=(0, 0, -0.25))
    add_cyl("Wb_PaintBucket", 0.17, 0.19, 0.36, (0.36, 0.12, 0.18), m_white, parent=wb)
    add_cyl("Wb_PaintLabel", 0.185, 0.19, 0.14, (0.36, 0.12, 0.18), m_green, parent=wb)
    add_rod_between("Wb_RollerHandle", (0.32, 0.14, 0.14), (0.30, 0.28, 0.72), 0.014, 0.014, m_black, parent=wb)
    add_rod_between("Wb_RollerBracket", (0.30, 0.28, 0.72), (0.30, 0.20, 0.79), 0.008, 0.008, m_black, parent=wb)
    add_rod_between("Wb_RollerSleeve", (0.18, 0.20, 0.79), (0.42, 0.20, 0.79), 0.038, 0.038, m_white, parent=wb)
    add_rod_between("Wb_RollerCore", (0.175, 0.20, 0.79), (0.425, 0.20, 0.79), 0.022, 0.022, m_green, parent=wb)

    out_path = os.path.abspath("public/assets/x5/X5_Decor_Pack.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_apply=False)
    print("Exported:", out_path)


if __name__ == "__main__":
    build_decor()
