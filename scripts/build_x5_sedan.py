"""Build clean PBR X5 Sedan GLB with flush tapered glass, real recessed trunk bay,
TrunkCargoAnchor, correctly hinged TrunkPivot, and separated Wheel_* nodes.

Blender 5.3.0 compatible (Principled BSDF Coat Weight / Emission Color / etc.).
Blender (X, Y, Z) exports with export_yup=True to Three.js (X, Z, -Y).
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for item in list(col):
            col.remove(item)


def make_mat(name, base_color, metallic=0.0, roughness=0.4, coat=0.0, coat_rough=0.08, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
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


def make_mesh_obj(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj, parent)


def add_box(bm, xmin, xmax, ymin, ymax, zmin, zmax):
    verts = [
        bm.verts.new((xmin, ymin, zmin)),
        bm.verts.new((xmax, ymin, zmin)),
        bm.verts.new((xmax, ymax, zmin)),
        bm.verts.new((xmin, ymax, zmin)),
        bm.verts.new((xmin, ymin, zmax)),
        bm.verts.new((xmax, ymin, zmax)),
        bm.verts.new((xmax, ymax, zmax)),
        bm.verts.new((xmin, ymax, zmax)),
    ]
    faces = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    for f in faces:
        bm.faces.new([verts[i] for i in f])


def add_bevel_box(name, size, loc, mat, bevel_width=0.025, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    sx, sy, sz = size
    add_box(bm, -sx / 2, sx / 2, -sy / 2, sy / 2, -sz / 2, sz / 2)
    if bevel_width > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel_width, segments=2, affect="EDGES")
    return make_mesh_obj(name, bm, mat, loc=loc, rot=rot, parent=parent)


def build_sedan():
    clear_scene()

    mats = {
        "body": make_mat("X5_PearlCream", (0.96, 0.95, 0.93), metallic=0.04, roughness=0.22, coat=0.92, coat_rough=0.06),
        "dark": make_mat("X5_DarkTrim", (0.13, 0.14, 0.16), metallic=0.05, roughness=0.55),
        "carpet": make_mat("X5_TrunkCarpet", (0.11, 0.12, 0.13), metallic=0.0, roughness=0.88),
        "glass": make_mat("X5_TintedGlass", (0.14, 0.25, 0.36), metallic=0.15, roughness=0.05, coat=1.0, coat_rough=0.02),
        "chrome": make_mat("X5_Chrome", (0.93, 0.94, 0.96), metallic=0.95, roughness=0.10),
        "head_led": make_mat("X5_HeadlightLED", (1.0, 0.97, 0.88), roughness=0.08, emission=(1.0, 0.96, 0.85), emission_strength=2.6),
        "tail_led": make_mat("X5_TaillightLED", (0.92, 0.08, 0.08), roughness=0.12, emission=(0.95, 0.08, 0.08), emission_strength=2.2),
        "green": make_mat("X5_BrandGreen", (0.28, 0.62, 0.16), metallic=0.05, roughness=0.24, coat=0.82, coat_rough=0.08),
        "heart": make_mat("X5_HeartRed", (0.86, 0.08, 0.10), roughness=0.26, coat=0.70, coat_rough=0.08),
        "plate": make_mat("X5_LicensePlate", (0.96, 0.96, 0.94), roughness=0.32),
        "rim": make_mat("X5_AlloyRim", (0.84, 0.86, 0.89), metallic=0.88, roughness=0.18),
        "tire": make_mat("X5_TireRubber", (0.09, 0.095, 0.105), roughness=0.84),
        "well": make_mat("X5_WheelWell", (0.04, 0.045, 0.05), roughness=0.92),
    }

    root = make_empty("X5_Sedan_Root", (0, 0, 0))

    # --- 1. Lower Body built around a REAL Recessed Rear Trunk Cavity ---
    # Overall length: x in [-2.12, +2.15], width: y in [-0.88, +0.88], beltline z = 0.88, sill z = 0.27
    # Main cabin + hood block: x in [-1.36, +2.15]
    bm_main = bmesh.new()
    add_box(bm_main, -1.36, 2.15, -0.88, 0.88, 0.27, 0.88)
    # Slight hood slope at front top edge
    for v in bm_main.verts:
        if v.co.x > 1.5 and v.co.z > 0.7:
            v.co.z -= 0.08
            v.co.y *= 0.95
        if v.co.x > 2.0 and v.co.z < 0.4:
            v.co.x -= 0.04
    bmesh.ops.bevel(bm_main, geom=bm_main.edges[:], offset=0.055, segments=3, affect="EDGES")
    make_mesh_obj("Sedan_Body", bm_main, mats["body"], parent=root)

    # Trunk side fenders (left y > 0.66 and right y < -0.66), extending x in [-2.12, -1.36], z in [0.27, 0.88]
    for side, (y0, y1) in (("L", (0.65, 0.88)), ("R", (-0.88, -0.65))):
        bm_f = bmesh.new()
        add_box(bm_f, -2.12, -1.34, y0, y1, 0.27, 0.88)
        bmesh.ops.bevel(bm_f, geom=bm_f.edges[:], offset=0.04, segments=2, affect="EDGES")
        make_mesh_obj(f"Trunk_Wall_{side}", bm_f, mats["body"], parent=root)

    # Trunk lower floor & rear bumper apron: x in [-2.12, -1.34], y in [-0.67, 0.67], z in [0.27, 0.54]
    bm_floor = bmesh.new()
    add_box(bm_floor, -2.12, -1.34, -0.67, 0.67, 0.27, 0.54)
    bmesh.ops.bevel(bm_floor, geom=bm_floor.edges[:], offset=0.03, segments=2, affect="EDGES")
    make_mesh_obj("Trunk_FloorBody", bm_floor, mats["body"], parent=root)

    # Rear trunk sill lip: x in [-2.12, -1.98], y in [-0.66, 0.66], z in [0.52, 0.72]
    add_bevel_box("Trunk_RearSill", (0.14, 1.32, 0.20), (-2.05, 0.0, 0.62), mats["body"], 0.025, parent=root)

    # Dark carpeted trunk cavity liner (bottom + inner wall + sides)
    add_bevel_box("Trunk_Carpet_Floor", (0.66, 1.28, 0.03), (-1.68, 0.0, 0.545), mats["carpet"], 0.005, parent=root)
    add_bevel_box("Trunk_Carpet_Front", (0.04, 1.28, 0.34), (-1.36, 0.0, 0.71), mats["carpet"], 0.005, parent=root)
    add_bevel_box("Trunk_Carpet_L", (0.66, 0.03, 0.33), (-1.68, 0.64, 0.71), mats["carpet"], 0.005, parent=root)
    add_bevel_box("Trunk_Carpet_R", (0.66, 0.03, 0.33), (-1.68, -0.64, 0.71), mats["carpet"], 0.005, parent=root)

    # Empty anchor inside recessed trunk bay (z=0.56 is flush on carpet)
    make_empty("TrunkCargoAnchor", (-1.69, 0.0, 0.56), parent=root)

    # --- 2. Tapered Cabin Shell & 100% Flush In-Plane Windows (ZERO protrusion!) ---
    # Beltline z = 0.87 (embedded 1cm into body top), Roof z = 1.43
    bx0, bx1, by = -1.34, 1.02, 0.82
    rx0, rx1, ry = -0.94, 0.58, 0.65
    bz, rz = 0.87, 1.43

    bm_cab = bmesh.new()
    # 8 corners of tapered cabin
    v_bl_r = bm_cab.verts.new((bx0,  by, bz))
    v_bl_l = bm_cab.verts.new((bx0, -by, bz))
    v_fl_r = bm_cab.verts.new((bx1,  by, bz))
    v_fl_l = bm_cab.verts.new((bx1, -by, bz))
    v_tr_r = bm_cab.verts.new((rx0,  ry, rz))
    v_tr_l = bm_cab.verts.new((rx0, -ry, rz))
    v_tf_r = bm_cab.verts.new((rx1,  ry, rz))
    v_tf_l = bm_cab.verts.new((rx1, -ry, rz))
    for f in [
        (v_bl_l, v_bl_r, v_fl_r, v_fl_l),  # bottom
        (v_tr_r, v_tr_l, v_tf_l, v_tf_r),  # roof
        (v_fl_l, v_fl_r, v_tf_r, v_tf_l),  # front windshield face
        (v_bl_r, v_bl_l, v_tr_l, v_tr_r),  # rear windshield face
        (v_bl_r, v_fl_r, v_tf_r, v_tr_r),  # +Y side face
        (v_fl_l, v_bl_l, v_tr_l, v_tf_l),  # -Y side face
    ]:
        bm_cab.faces.new(f)
    bmesh.ops.bevel(bm_cab, geom=bm_cab.edges[:], offset=0.045, segments=2, affect="EDGES")
    make_mesh_obj("Sedan_Cabin", bm_cab, mats["body"], parent=root)

    # Helper: bilinear point on a quad face (p00=bot-left, p10=bot-right, p11=top-right, p01=top-left)
    def add_flush_pane(name, p00, p10, p11, p01, u0, u1, v0, v1, thickness=0.009, mat=mats["glass"]):
        def bilerp(u, v):
            return (
                p00 * ((1 - u) * (1 - v))
                + p10 * (u * (1 - v))
                + p11 * (u * v)
                + p01 * ((1 - u) * v)
            )
        q0 = bilerp(u0, v0)
        q1 = bilerp(u1, v0)
        q2 = bilerp(u1, v1)
        q3 = bilerp(u0, v1)
        # Outward face normal from quad
        n = (q1 - q0).cross(q3 - q0).normalized()
        # Slightly inset inside cabin ( -0.002 ) to extrude outward ( +thickness ) so it sits perfectly flush on face!
        bm = bmesh.new()
        base = [bm.verts.new(p - n * 0.002) for p in (q0, q1, q2, q3)]
        outer = [bm.verts.new(p + n * thickness) for p in (q0, q1, q2, q3)]
        bm.faces.new(outer)
        bm.faces.new(list(reversed(base)))
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((base[i], base[ni], outer[ni], outer[i]))
        return make_mesh_obj(name, bm, mat, parent=root)

    P_FL_L = Vector((bx1, -by, bz))
    P_FL_R = Vector((bx1,  by, bz))
    P_TF_L = Vector((rx1, -ry, rz))
    P_TF_R = Vector((rx1,  ry, rz))
    P_BL_L = Vector((bx0, -by, bz))
    P_BL_R = Vector((bx0,  by, bz))
    P_TR_L = Vector((rx0, -ry, rz))
    P_TR_R = Vector((rx0,  ry, rz))

    # Front & Rear Windshields (flush on tapered front/rear faces!)
    add_flush_pane("Glass_Front", P_FL_L, P_FL_R, P_TF_R, P_TF_L, 0.08, 0.92, 0.14, 0.86)
    add_flush_pane("Glass_Rear",  P_BL_R, P_BL_L, P_TR_L, P_TR_R, 0.09, 0.91, 0.14, 0.86)

    # Side windows on -Y face (P_BL_L -> P_FL_L is u=0..1, bottom->top is v=0..1)
    add_flush_pane("Glass_SideRear_1",  P_BL_L, P_FL_L, P_TF_L, P_TR_L, 0.10, 0.45, 0.15, 0.84)
    add_flush_pane("Glass_SideFront_1", P_BL_L, P_FL_L, P_TF_L, P_TR_L, 0.50, 0.87, 0.15, 0.84)

    # Side windows on +Y face (P_FL_R -> P_BL_R so outward normal points +Y!)
    add_flush_pane("Glass_SideFront_-1", P_FL_R, P_BL_R, P_TR_R, P_TF_R, 0.13, 0.50, 0.15, 0.84)
    add_flush_pane("Glass_SideRear_-1",  P_FL_R, P_BL_R, P_TR_R, P_TF_R, 0.55, 0.90, 0.15, 0.84)

    # --- 3. Correctly Hinged Trunk Lid (`TrunkPivot`) ---
    # Hinge at seam behind rear windshield: (-1.34, 0, 0.89)
    # Rotating TrunkPivot.rotation.z in Three.js from 0 to -1.15 rad lifts -X trunk deck UPWARD cleanly!
    trunk_pivot = make_empty("TrunkPivot", (-1.34, 0.0, 0.89), parent=root)
    bm_lid = bmesh.new()
    # Main top deck from x=0 (hinge) to x=-0.76 (rear edge)
    add_box(bm_lid, -0.76, 0.0, -0.64, 0.64, -0.025, 0.025)
    # Rear vertical ducktail lip dropping down at x=-0.76..-0.71, z=-0.18..0.02
    add_box(bm_lid, -0.76, -0.71, -0.64, 0.64, -0.17, 0.02)
    bmesh.ops.bevel(bm_lid, geom=bm_lid.edges[:], offset=0.015, segments=2, affect="EDGES")
    make_mesh_obj("Trunk_Deck", bm_lid, mats["body"], parent=trunk_pivot)
    add_bevel_box("X5_RearBadge", (0.02, 0.12, 0.12), (-0.765, 0.0, -0.08), mats["green"], 0.005, parent=trunk_pivot)

    # Fixed Rear License Plate on lower bumper (does NOT float off with trunk!)
    add_bevel_box("Plate_Rear", (0.03, 0.42, 0.10), (-2.13, 0.0, 0.46), mats["plate"], 0.005, parent=root)

    # --- 4. Bumpers, Grille, Lights, Mirrors, Handles & X5 Branding ---
    add_bevel_box("Front_BumperLower", (0.22, 1.66, 0.18), (2.06, 0.0, 0.34), mats["dark"], 0.03, parent=root)
    add_bevel_box("Rear_BumperLower",  (0.20, 1.66, 0.18), (-2.05, 0.0, 0.33), mats["dark"], 0.03, parent=root)
    add_bevel_box("Grille_Frame", (0.08, 0.80, 0.22), (2.14, 0.0, 0.56), mats["chrome"], 0.015, parent=root)
    add_bevel_box("Grille_Core",  (0.08, 0.72, 0.16), (2.15, 0.0, 0.56), mats["dark"], 0.01, parent=root)
    add_bevel_box("Plate_Front",  (0.03, 0.42, 0.10), (2.18, 0.0, 0.36), mats["plate"], 0.005, parent=root)
    add_bevel_box("X5_FrontBadge", (0.03, 0.13, 0.13), (2.19, 0.0, 0.56), mats["green"], 0.005, parent=root)

    for s in (-1, 1):
        add_bevel_box(f"SideSkirt_{s}", (1.58, 0.08, 0.10), (0.02, s * 0.88, 0.25), mats["dark"], 0.015, parent=root)
        add_bevel_box(f"Headlight_H_{s}", (0.12, 0.32, 0.13), (2.07, s * 0.62, 0.62), mats["dark"], 0.015, parent=root, rot=(0, 0, -s * 0.18))
        add_bevel_box(f"Headlight_L_{s}", (0.08, 0.26, 0.09), (2.11, s * 0.62, 0.62), mats["head_led"], 0.01, parent=root, rot=(0, 0, -s * 0.18))
        add_bevel_box(f"Taillight_H_{s}", (0.10, 0.34, 0.13), (-2.08, s * 0.62, 0.74), mats["dark"], 0.015, parent=root, rot=(0, 0, s * 0.12))
        add_bevel_box(f"Taillight_L_{s}", (0.07, 0.28, 0.09), (-2.11, s * 0.63, 0.74), mats["tail_led"], 0.01, parent=root, rot=(0, 0, s * 0.12))
        add_bevel_box(f"Mirror_Stalk_{s}", (0.06, 0.10, 0.04), (0.64, s * 0.85, 0.94), mats["dark"], 0.005, parent=root)
        add_bevel_box(f"Mirror_Cap_{s}",   (0.14, 0.18, 0.11), (0.62, s * 0.94, 0.97), mats["body"], 0.025, parent=root)
        add_bevel_box(f"Handle_F_{s}", (0.15, 0.04, 0.035), (0.08, s * 0.895, 0.78), mats["chrome"], 0.008, parent=root)
        add_bevel_box(f"Handle_R_{s}", (0.15, 0.04, 0.035), (-0.72, s * 0.895, 0.78), mats["chrome"], 0.008, parent=root)
        add_bevel_box(f"X5_SideStripe_{s}", (1.58, 0.025, 0.09), (0.02, s * 0.892, 0.49), mats["green"], 0.005, parent=root)
        add_bevel_box(f"X5_DoorHeart_{s}", (0.12, 0.025, 0.12), (0.28, s * 0.896, 0.61), mats["heart"], 0.01, parent=root, rot=(0, math.pi / 4, 0))

    # --- 5. 4 Wheels (radius 0.36m, centered at z = 0.36) + Wheel Wells ---
    wheel_specs = [
        ("Wheel_FL", 1.30,  0.86),
        ("Wheel_FR", 1.30, -0.86),
        ("Wheel_RL", -1.28,  0.86),
        ("Wheel_RR", -1.28, -0.86),
    ]
    for wname, wx, wy in wheel_specs:
        side = 1 if wy > 0 else -1
        # Wheel well backing cylinder in body
        bm_w = bmesh.new()
        bmesh.ops.create_cone(bm_w, cap_ends=True, cap_tris=False, segments=24, radius1=0.41, radius2=0.41, depth=0.26)
        make_mesh_obj(f"{wname}_Well", bm_w, mats["well"], loc=(wx, wy - side * 0.08, 0.36), rot=(math.pi / 2, 0, 0), parent=root)

        w_piv = make_empty(wname, (wx, wy, 0.36), parent=root)
        # Tire
        bm_t = bmesh.new()
        bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=28, radius1=0.36, radius2=0.36, depth=0.23)
        bmesh.ops.bevel(bm_t, geom=bm_t.edges[:], offset=0.035, segments=2, affect="EDGES")
        make_mesh_obj(f"{wname}_Tire", bm_t, mats["tire"], rot=(math.pi / 2, 0, 0), parent=w_piv)
        # Rim dish
        bm_r = bmesh.new()
        bmesh.ops.create_cone(bm_r, cap_ends=True, cap_tris=False, segments=24, radius1=0.22, radius2=0.22, depth=0.24)
        make_mesh_obj(f"{wname}_Rim", bm_r, mats["rim"], rot=(math.pi / 2, 0, 0), parent=w_piv)
        # 5 spokes + green center hubcap
        for k in range(5):
            ang = k * (2 * math.pi / 5)
            add_bevel_box(
                f"{wname}_Spoke_{k}",
                (0.18, 0.025, 0.04),
                (math.cos(ang) * 0.11, side * 0.115, math.sin(ang) * 0.11),
                mats["rim"],
                0.005,
                parent=w_piv,
                rot=(0, -ang, 0),
            )
        bm_h = bmesh.new()
        bmesh.ops.create_cone(bm_h, cap_ends=True, cap_tris=False, segments=16, radius1=0.06, radius2=0.06, depth=0.04)
        make_mesh_obj(f"{wname}_Hub", bm_h, mats["green"], loc=(0, side * 0.125, 0), rot=(math.pi / 2, 0, 0), parent=w_piv)

    out_path = os.path.abspath("public/assets/x5/X5_Sedan.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_apply=False)
    print("Exported:", out_path)


if __name__ == "__main__":
    build_sedan()
