"""Build clean procedural Blender models + Holiday Charity Table GLB:
  - X5_Bookshelf.glb     (span ~[2.15, 1.66, 0.42])
  - X5_Sofa.glb          (span ~[2.35, 0.80, 0.96])
  - X5_Residential.glb   (span ~[11.27, 11.50, 7.71])
  - X5_Holiday_Table.glb (festive "Праздник на стол" table with 6 progressive dishes + garland)
"""

import math
import os
import bpy
import bmesh

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "x5"))


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, roughness=0.48, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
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


def make_empty(name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = loc
    emp.rotation_euler = rot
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


def add_box(name, size, loc, mat, bevel=0.012, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.25), segments=2, affect="EDGES")
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_cyl(name, r1, r2, depth, loc, mat, segs=20, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=False)
    print(f"Exported {filename}: {os.path.getsize(path)} bytes")


def build_bookshelf():
    clear_scene()
    m_oak = make_mat("Shelf_Oak", (0.76, 0.56, 0.36), roughness=0.52)
    m_back = make_mat("Shelf_Back", (0.91, 0.88, 0.81), roughness=0.72)
    m_books = [
        make_mat("Bk_Green", (0.31, 0.64, 0.18), roughness=0.55),
        make_mat("Bk_Red", (0.84, 0.14, 0.18), roughness=0.55),
        make_mat("Bk_Cream", (0.94, 0.90, 0.80), roughness=0.60),
        make_mat("Bk_Blue", (0.20, 0.42, 0.64), roughness=0.55),
        make_mat("Bk_Amber", (0.92, 0.68, 0.18), roughness=0.55),
    ]
    m_pot = make_mat("Shelf_Pot", (0.86, 0.84, 0.78), roughness=0.45)
    m_leaf = make_mat("Shelf_Leaf", (0.24, 0.56, 0.22), roughness=0.50)

    root = make_empty("X5_Bookshelf")
    # Dimensions: width 2.12m, height 1.66m, depth 0.40m, bottom at z=0
    add_box("Shelf_BackPanel", (2.06, 0.024, 1.56), (0, 0.185, 0.84), m_back, bevel=0.004, parent=root)
    for sx in (-1.03, -0.02, 1.03):
        add_box(f"Shelf_Side_{sx:.2f}", (0.042, 0.40, 1.60), (sx, 0, 0.86), m_oak, bevel=0.006, parent=root)
    for sz in (0.08, 0.46, 0.86, 1.26, 1.64):
        add_box(f"Shelf_Board_{sz:.2f}", (2.10, 0.40, 0.036), (0, 0, sz), m_oak, bevel=0.006, parent=root)
    for lx in (-0.96, 0.96):
        for ly in (-0.15, 0.15):
            add_cyl(f"Shelf_Leg_{lx}_{ly}", 0.024, 0.018, 0.08, (lx, ly, 0.04), m_oak, segs=10, parent=root)

    # Neatly grouped books on middle & lower shelves
    book_specs = [
        (-0.84, 0.48, 0.05, 0.27, 0.24, 0), (-0.78, 0.48, 0.045, 0.25, 0.24, 2),
        (-0.72, 0.48, 0.055, 0.29, 0.25, 1), (-0.65, 0.48, 0.048, 0.26, 0.24, 3),
        (-0.34, 0.88, 0.05, 0.28, 0.24, 4), (-0.28, 0.88, 0.045, 0.24, 0.24, 0),
        (0.22, 1.28, 0.052, 0.28, 0.24, 1), (0.28, 1.28, 0.046, 0.26, 0.24, 2),
        (0.34, 1.28, 0.050, 0.27, 0.24, 0), (0.40, 1.28, 0.045, 0.25, 0.24, 3),
    ]
    for idx, (bx, bz, bw, bh, bd, ci) in enumerate(book_specs):
        add_box(f"Book_{idx}", (bw, bd, bh), (bx, -0.02, bz + bh * 0.5), m_books[ci], bevel=0.004, parent=root)

    # Potted plant on top shelf
    add_cyl("Shelf_PlantPot", 0.075, 0.095, 0.14, (0.68, -0.02, 1.35), m_pot, segs=16, parent=root)
    for k in range(5):
        a = k * (2 * math.pi / 5)
        add_sphere(f"Shelf_Leaf_{k}", 0.075, (0.68 + math.cos(a) * 0.06, -0.02 + math.sin(a) * 0.05, 1.46), m_leaf, scale=(1.2, 0.8, 0.5), parent=root)

    export_glb("X5_Bookshelf.glb")


def build_sofa():
    clear_scene()
    m_fabric = make_mat("Sofa_Fabric", (0.31, 0.34, 0.36), roughness=0.84)
    m_oak = make_mat("Sofa_Oak", (0.72, 0.52, 0.34), roughness=0.52)
    m_pil1 = make_mat("Sofa_PillowSage", (0.42, 0.64, 0.36), roughness=0.82)
    m_pil2 = make_mat("Sofa_PillowCream", (0.94, 0.88, 0.78), roughness=0.82)

    root = make_empty("X5_Sofa")
    # Span ~[2.34, 0.94, 0.80]
    add_box("Sofa_Base", (2.26, 0.88, 0.16), (0, 0, 0.20), m_fabric, bevel=0.03, parent=root)
    add_box("Sofa_CushionL", (0.92, 0.78, 0.16), (-0.47, -0.04, 0.34), m_fabric, bevel=0.04, parent=root)
    add_box("Sofa_CushionR", (0.92, 0.78, 0.16), (0.47, -0.04, 0.34), m_fabric, bevel=0.04, parent=root)
    add_box("Sofa_Backrest", (2.26, 0.22, 0.52), (0, 0.34, 0.54), m_fabric, bevel=0.04, rot=(-0.10, 0, 0), parent=root)
    add_box("Sofa_ArmL", (0.20, 0.88, 0.44), (-1.04, 0, 0.42), m_fabric, bevel=0.04, parent=root)
    add_box("Sofa_ArmR", (0.20, 0.88, 0.44), (1.04, 0, 0.42), m_fabric, bevel=0.04, parent=root)

    for lx in (-1.02, 1.02):
        for ly in (-0.34, 0.34):
            add_cyl(f"Sofa_Leg_{lx}_{ly}", 0.032, 0.022, 0.13, (lx, ly, 0.065), m_oak, segs=12, parent=root)

    add_box("Sofa_Pillow1", (0.38, 0.14, 0.34), (-0.72, 0.12, 0.54), m_pil1, bevel=0.04, rot=(-0.22, 0.18, 0.12), parent=root)
    add_box("Sofa_Pillow2", (0.36, 0.14, 0.32), (0.72, 0.12, 0.53), m_pil2, bevel=0.04, rot=(-0.22, -0.18, -0.10), parent=root)

    export_glb("X5_Sofa.glb")


def build_residential():
    clear_scene()
    m_wall = make_mat("Res_Wall", (0.85, 0.80, 0.73), roughness=0.76)
    m_brick = make_mat("Res_Brick", (0.72, 0.45, 0.34), roughness=0.78)
    m_plinth = make_mat("Res_Plinth", (0.36, 0.38, 0.37), roughness=0.78)
    m_roof = make_mat("Res_Roof", (0.24, 0.27, 0.26), roughness=0.68)
    m_win = make_mat("Res_Window", (0.24, 0.38, 0.48), roughness=0.14, coat=0.75, emission=(0.95, 0.82, 0.55), emission_strength=0.08)
    m_frame = make_mat("Res_Frame", (0.30, 0.33, 0.34), roughness=0.48)
    m_green = make_mat("Res_X5Green", (0.32, 0.62, 0.16), roughness=0.45)

    root = make_empty("X5_Residential")
    # Span [11.2, 7.4, 11.4] bottom at z=0
    add_box("Res_Plinth", (11.2, 7.4, 1.1), (0, 0, 0.55), m_plinth, bevel=0.02, parent=root)
    add_box("Res_MainBody", (10.9, 7.1, 9.6), (0, 0, 5.9), m_wall, bevel=0.03, parent=root)
    add_box("Res_LeftAccent", (3.2, 7.18, 9.6), (-3.85, 0, 5.9), m_brick, bevel=0.03, parent=root)
    add_box("Res_Cornice", (11.3, 7.5, 0.45), (0, 0, 10.92), m_roof, bevel=0.02, parent=root)
    add_box("Res_RoofCap", (10.6, 6.8, 0.35), (0, 0, 11.32), m_roof, bevel=0.02, parent=root)

    # Entrance porch facing +Y or -Y (let's put front entrance on -Y = +Z Three.js facing road)
    add_box("Res_PorchCanopy", (2.6, 1.3, 0.18), (0, -4.05, 2.75), m_green, bevel=0.02, parent=root)
    add_box("Res_EntranceDoor", (1.6, 0.14, 2.3), (0, -3.52, 1.25), m_roof, bevel=0.02, parent=root)

    # Windows & Balconies grid (3 floors x 4 bays)
    for fl in range(3):
        wz = 3.5 + fl * 2.7
        for bx in (-3.85, -1.35, 1.35, 3.85):
            add_box(f"Res_WinF_{fl}_{bx}", (1.35, 0.14, 1.45), (bx, -3.55, wz), m_frame, bevel=0.01, parent=root)
            add_box(f"Res_WinG_{fl}_{bx}", (1.18, 0.18, 1.28), (bx, -3.57, wz), m_win, bevel=0.005, parent=root)
            if bx in (-1.35, 3.85):
                add_box(f"Res_BalcSlab_{fl}_{bx}", (1.9, 0.85, 0.14), (bx, -3.92, wz - 0.78), m_frame, bevel=0.01, parent=root)
                add_box(f"Res_BalcRail_{fl}_{bx}", (1.88, 0.08, 0.65), (bx, -4.30, wz - 0.38), m_roof, bevel=0.01, parent=root)

    export_glb("X5_Residential.glb")


def build_holiday_table():
    clear_scene()
    m_oak = make_mat("HT_Oak", (0.72, 0.51, 0.32), roughness=0.48)
    m_cloth = make_mat("HT_Tablecloth", (0.98, 0.96, 0.92), roughness=0.76)
    m_runner = make_mat("HT_X5Runner", (0.28, 0.58, 0.22), roughness=0.68)
    m_plate = make_mat("HT_Plate", (0.99, 0.99, 0.98), roughness=0.18, coat=0.5)
    m_orange = make_mat("HT_Tangerine", (0.97, 0.48, 0.06), roughness=0.38)
    m_roast = make_mat("HT_Roast", (0.76, 0.42, 0.16), roughness=0.46)
    m_salad = make_mat("HT_Salad", (0.86, 0.84, 0.56), roughness=0.55)
    m_herb = make_mat("HT_Herb", (0.22, 0.58, 0.20), roughness=0.58)
    m_cake = make_mat("HT_Cake", (0.96, 0.86, 0.72), roughness=0.48)
    m_berry = make_mat("HT_Berry", (0.85, 0.10, 0.18), roughness=0.32, coat=0.4)
    m_tea = make_mat("HT_Teapot", (0.88, 0.16, 0.20), roughness=0.22, coat=0.5)
    m_gold = make_mat("HT_Gold", (0.95, 0.78, 0.26), metallic=0.85, roughness=0.22, emission=(0.95, 0.76, 0.22), emission_strength=0.45)

    root = make_empty("X5_Holiday_Table")
    # Compact cozy table placed in right-front corner of room, bottom at z=0, height 0.66m
    add_cyl("HT_TopWood", 0.58, 0.58, 0.045, (0, 0, 0.64), m_oak, segs=28, parent=root)
    add_cyl("HT_Cloth", 0.60, 0.62, 0.08, (0, 0, 0.635), m_cloth, segs=28, parent=root)
    add_box("HT_Runner", (0.28, 1.20, 0.012), (0, 0, 0.678), m_runner, bevel=0.004, parent=root)
    for k in range(4):
        a = k * (math.pi * 0.5) + math.pi * 0.25
        add_cyl(f"HT_Leg_{k}", 0.028, 0.020, 0.62, (math.cos(a) * 0.36, math.sin(a) * 0.36, 0.31), m_oak, segs=12, parent=root)

    # Dish 1: Tangerines bowl
    d1 = make_empty("Holiday_Dish_1", (0.24, -0.22, 0.684), parent=root)
    add_cyl("D1_Bowl", 0.11, 0.14, 0.045, (0, 0, 0.022), m_plate, segs=20, parent=d1)
    for ox, oy, oz in ((-0.04, -0.02, 0.052), (0.04, -0.02, 0.052), (0.0, 0.04, 0.052), (0.0, 0.0, 0.088)):
        add_sphere(f"D1_Tang_{ox}_{oz}", 0.036, (ox, oy, oz), m_orange, scale=(1.0, 1.0, 0.86), parent=d1)

    # Dish 2: Roast chicken platter
    d2 = make_empty("Holiday_Dish_2", (-0.22, -0.18, 0.684), parent=root)
    add_cyl("D2_Platter", 0.16, 0.17, 0.02, (0, 0, 0.01), m_plate, segs=20, parent=d2)
    add_sphere("D2_RoastBody", 0.09, (0, 0, 0.055), m_roast, scale=(1.25, 0.95, 0.72), parent=d2)
    add_sphere("D2_Herb1", 0.026, (0.09, 0.04, 0.035), m_herb, parent=d2)
    add_sphere("D2_Herb2", 0.024, (-0.09, -0.04, 0.035), m_herb, parent=d2)

    # Dish 3: Olivier festive salad bowl
    d3 = make_empty("Holiday_Dish_3", (0.26, 0.18, 0.684), parent=root)
    add_cyl("D3_Bowl", 0.11, 0.135, 0.06, (0, 0, 0.03), m_plate, segs=20, parent=d3)
    add_sphere("D3_SaladMound", 0.095, (0, 0, 0.055), m_salad, scale=(1.0, 1.0, 0.55), parent=d3)
    add_sphere("D3_HerbTop", 0.025, (0, 0, 0.105), m_herb, scale=(1.2, 1.2, 0.5), parent=d3)

    # Dish 4: Festive holiday cake
    d4 = make_empty("Holiday_Dish_4", (-0.02, 0.24, 0.684), parent=root)
    add_cyl("D4_Stand", 0.14, 0.14, 0.02, (0, 0, 0.02), m_plate, segs=20, parent=d4)
    add_cyl("D4_Cake", 0.115, 0.11, 0.085, (0, 0, 0.072), m_cake, segs=22, parent=d4)
    for k in range(5):
        a = k * (2 * math.pi / 5)
        add_sphere(f"D4_Berry_{k}", 0.018, (math.cos(a) * 0.055, math.sin(a) * 0.055, 0.122), m_berry, parent=d4)

    # Dish 5: Festive teapot & mugs
    d5 = make_empty("Holiday_Dish_5", (-0.26, 0.16, 0.684), parent=root)
    add_sphere("D5_Teapot", 0.082, (0, 0, 0.072), m_tea, scale=(1.0, 1.0, 0.9), parent=d5)
    add_sphere("D5_Lid", 0.028, (0, 0, 0.148), m_plate, parent=d5)
    add_cyl("D5_Cup1", 0.034, 0.030, 0.052, (0.11, -0.05, 0.026), m_plate, segs=14, parent=d5)

    # Dish 6: Bread & fruit centerpiece basket
    d6 = make_empty("Holiday_Dish_6", (0.0, -0.01, 0.684), parent=root)
    add_cyl("D6_Basket", 0.095, 0.115, 0.045, (0, 0, 0.022), m_oak, segs=18, parent=d6)
    add_sphere("D6_Apple1", 0.034, (-0.035, 0.02, 0.058), m_berry, parent=d6)
    add_sphere("D6_Apple2", 0.034, (0.038, -0.01, 0.058), m_herb, parent=d6)

    # Garland & golden star ornament
    gar = make_empty("Holiday_Garland", (0.0, -0.01, 0.77), parent=root)
    add_cyl("Gar_Stem", 0.012, 0.016, 0.14, (0, 0, 0.07), m_oak, segs=10, parent=gar)
    add_sphere("Gar_Star", 0.048, (0, 0, 0.16), m_gold, scale=(1.0, 0.45, 1.0), parent=gar)

    export_glb("X5_Holiday_Table.glb")


if __name__ == "__main__":
    build_bookshelf()
    build_sofa()
    build_residential()
    build_holiday_table()
