"""Build X5 Charity Event Props GLB (GiftStack, KindnessBasket, ChefCrate, FestiveCertificate, ChefHat, KitchenStation).

Origin for every Prop_* group is bottom-center (z=0 in Blender) so props rest flush
on the trunk floor, sidewalk, kitchen table, or mascot's hands without floating.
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


def make_mat(name, color, metallic=0.0, roughness=0.45, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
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


def add_box(name, size, loc, mat, bevel=0.012, parent=None, rot=(0, 0, 0)):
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


def add_cyl(name, r1, r2, depth, loc, mat, segs=20, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def build_props():
    clear_scene()
    m_red = make_mat("Prop_Red", (0.88, 0.08, 0.12), roughness=0.35, coat=0.4)
    m_green = make_mat("Prop_Green", (0.35, 0.68, 0.18), roughness=0.38, coat=0.3)
    m_gold = make_mat("Prop_Gold", (0.96, 0.76, 0.18), metallic=0.55, roughness=0.22)
    m_white = make_mat("Prop_White", (0.96, 0.96, 0.94), roughness=0.42)
    m_wood = make_mat("Prop_Wood", (0.68, 0.45, 0.25), roughness=0.68)
    m_cream = make_mat("Prop_Cream", (0.94, 0.89, 0.78), roughness=0.48)
    m_bread = make_mat("Prop_Bread", (0.82, 0.56, 0.24), roughness=0.62)
    m_orange = make_mat("Prop_Orange", (0.96, 0.48, 0.08), roughness=0.40)
    m_tomato = make_mat("Prop_Tomato", (0.88, 0.14, 0.10), roughness=0.32)
    m_steel = make_mat("Prop_Steel", (0.78, 0.82, 0.86), metallic=0.88, roughness=0.22)
    m_dark = make_mat("Prop_Dark", (0.18, 0.20, 0.22), roughness=0.5)

    # 1. Prop_GiftStack (orphanage gifts, bottom at z=0)
    gifts = make_empty("Prop_GiftStack", (0, 0, 0))
    add_box("Gift_MainBox", (0.40, 0.40, 0.30), (0, 0, 0.15), m_red, 0.015, parent=gifts)
    add_box("Gift_MainLid", (0.43, 0.43, 0.07), (0, 0, 0.315), m_red, 0.015, parent=gifts)
    add_box("Gift_RibX", (0.44, 0.07, 0.365), (0, 0, 0.182), m_gold, 0.005, parent=gifts)
    add_box("Gift_RibY", (0.07, 0.44, 0.365), (0, 0, 0.182), m_gold, 0.005, parent=gifts)
    add_sphere("Gift_BowL", 0.06, (-0.05, 0, 0.38), m_gold, scale=(1.3, 0.7, 0.7), parent=gifts)
    add_sphere("Gift_BowR", 0.06, (0.05, 0, 0.38), m_gold, scale=(1.3, 0.7, 0.7), parent=gifts)
    add_box("Gift_TopBox", (0.24, 0.24, 0.18), (0.04, -0.03, 0.44), m_green, 0.012, parent=gifts, rot=(0, 0, 0.28))
    add_box("Gift_TopRib", (0.25, 0.045, 0.19), (0.04, -0.03, 0.44), m_white, 0.004, parent=gifts, rot=(0, 0, 0.28))

    # 2. Prop_KindnessBasket (X5 green crate filled with groceries)
    basket = make_empty("Prop_KindnessBasket", (2.0, 0, 0))
    add_box("Bsk_Base", (0.46, 0.34, 0.04), (0, 0, 0.02), m_green, 0.008, parent=basket)
    add_box("Bsk_WallF", (0.46, 0.03, 0.22), (0, 0.155, 0.13), m_green, 0.008, parent=basket)
    add_box("Bsk_WallB", (0.46, 0.03, 0.22), (0, -0.155, 0.13), m_green, 0.008, parent=basket)
    add_box("Bsk_WallL", (0.03, 0.34, 0.22), (-0.215, 0, 0.13), m_green, 0.008, parent=basket)
    add_box("Bsk_WallR", (0.03, 0.34, 0.22), (0.215, 0, 0.13), m_green, 0.008, parent=basket)
    # Milk carton + baguette + oranges + red apple + green apple
    add_box("Bsk_Milk", (0.09, 0.09, 0.22), (-0.11, 0.04, 0.15), m_white, 0.008, parent=basket)
    add_box("Bsk_MilkCap", (0.092, 0.092, 0.05), (-0.11, 0.04, 0.25), m_green, 0.005, parent=basket)
    add_sphere("Bsk_Bread", 0.08, (0.08, 0.05, 0.19), m_bread, scale=(1.55, 0.72, 0.72), parent=basket)
    add_sphere("Bsk_Orange1", 0.055, (0.02, -0.06, 0.18), m_orange, parent=basket)
    add_sphere("Bsk_Orange2", 0.052, (0.12, -0.05, 0.17), m_orange, parent=basket)
    add_sphere("Bsk_Apple1", 0.055, (-0.09, -0.06, 0.18), m_tomato, parent=basket)
    add_sphere("Bsk_Apple2", 0.05, (-0.01, 0.07, 0.23), m_green, parent=basket)

    # 3. Prop_ChefCrate (wooden crate of fresh vegetables for kitchen helpers)
    crate = make_empty("Prop_ChefCrate", (4.0, 0, 0))
    add_box("Cr_Base", (0.44, 0.32, 0.04), (0, 0, 0.02), m_wood, 0.008, parent=crate)
    add_box("Cr_WallF", (0.44, 0.03, 0.20), (0, 0.145, 0.12), m_wood, 0.008, parent=crate)
    add_box("Cr_WallB", (0.44, 0.03, 0.20), (0, -0.145, 0.12), m_wood, 0.008, parent=crate)
    add_box("Cr_WallL", (0.03, 0.32, 0.20), (-0.205, 0, 0.12), m_wood, 0.008, parent=crate)
    add_box("Cr_WallR", (0.03, 0.32, 0.20), (0.205, 0, 0.12), m_wood, 0.008, parent=crate)
    for ox, oy, oz, col in [
        (-0.10, 0.04, 0.15, m_tomato),
        (0.02, 0.05, 0.16, m_tomato),
        (0.11, -0.03, 0.15, m_orange),
        (-0.04, -0.05, 0.17, m_green),
        (0.08, 0.06, 0.19, m_green),
    ]:
        add_sphere(f"Cr_Veg_{ox:.2f}", 0.06, (ox, oy, oz), col, parent=crate)

    # 4. Prop_FestiveCertificate (5 000 RUB festive hamper)
    fest = make_empty("Prop_FestiveCertificate", (6.0, 0, 0))
    add_box("Fest_Box", (0.48, 0.34, 0.24), (0, 0, 0.12), m_cream, 0.015, parent=fest)
    add_box("Fest_Seal", (0.49, 0.10, 0.25), (0, 0, 0.125), m_red, 0.006, parent=fest)
    add_box("Fest_Card", (0.24, 0.03, 0.16), (0.0, 0.05, 0.28), m_gold, 0.006, parent=fest, rot=(0.25, 0, 0))
    add_sphere("Fest_Mand1", 0.05, (-0.13, -0.05, 0.26), m_orange, parent=fest)
    add_sphere("Fest_Mand2", 0.05, (0.14, -0.05, 0.26), m_orange, parent=fest)

    # 5. Prop_ChefHat (origin at base center)
    hat = make_empty("Prop_ChefHat", (8.0, 0, 0))
    add_cyl("Hat_Band", 0.21, 0.22, 0.14, (0, 0, 0.07), m_white, segs=24, parent=hat)
    add_sphere("Hat_PuffC", 0.21, (0, 0, 0.21), m_white, scale=(1.05, 1.05, 0.82), parent=hat)
    for k in range(5):
        a = k * (2 * math.pi / 5)
        add_sphere(f"Hat_Puff_{k}", 0.13, (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.19), m_white, parent=hat)

    # 6. Prop_KitchenStation (prep table height = 0.86m, stockpot on +X right side)
    station = make_empty("Prop_KitchenStation", (10.0, 0, 0))
    add_box("St_Top", (1.60, 0.82, 0.06), (0, 0, 0.83), m_white, 0.015, parent=station)
    add_box("St_Apron", (1.50, 0.72, 0.10), (0, 0, 0.75), m_green, 0.01, parent=station)
    for lx in (-0.70, 0.70):
        for ly in (-0.32, 0.32):
            add_box(f"St_Leg_{lx}_{ly}", (0.06, 0.06, 0.80), (lx, ly, 0.40), m_steel, 0.006, parent=station)
    # Stockpot on right half (x = +0.38, resting flush at z = 0.86)
    add_cyl("St_Pot", 0.26, 0.24, 0.32, (0.38, 0, 1.02), m_steel, segs=24, parent=station)
    add_box("St_PotHandleL", (0.06, 0.10, 0.03), (0.12, 0, 1.12), m_dark, 0.005, parent=station)
    add_box("St_PotHandleR", (0.06, 0.10, 0.03), (0.64, 0, 1.12), m_dark, 0.005, parent=station)
    add_cyl("St_Ladle", 0.015, 0.015, 0.34, (0.44, 0.04, 1.24), m_steel, segs=10, parent=station, rot=(0.25, 0.35, 0))

    out_path = os.path.abspath("public/assets/x5/X5_Event_Props.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_apply=False)
    print("Exported:", out_path)


if __name__ == "__main__":
    build_props()
