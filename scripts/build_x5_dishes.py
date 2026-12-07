"""Build X5 Kitchen 3D Cooked Dishes GLB with individually hideable bite portions:
  - Dish_Syrniki   (3 cottage cheese pancakes + sour cream + berries)
  - Dish_Pasta     (3 creamy chicken & mushroom pasta swirls)
  - Dish_Charlotte (3 warm apple pie wedges)
  - Dish_Omelette  (3 omelette folds with cherry tomatoes & melted cheese)
"""

import os
import bpy
import bmesh


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, metallic=0.0, roughness=0.4, coat=0.0):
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


def add_plate(root, plate_mat, steel_mat):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28, radius1=0.22, radius2=0.26, depth=0.032)
    make_mesh(f"{root.name}_Plate", bm, plate_mat, loc=(0, 0, 0.016), parent=root)
    # Ceramic inner dip ring
    bm_in = bmesh.new()
    bmesh.ops.create_cone(bm_in, cap_ends=True, cap_tris=False, segments=28, radius1=0.17, radius2=0.17, depth=0.008)
    make_mesh(f"{root.name}_PlateInner", bm_in, plate_mat, loc=(0, 0, 0.033), parent=root)
    # Silver fork resting beside plate
    bm_fk = bmesh.new()
    bmesh.ops.create_cube(bm_fk, size=1.0)
    for v in bm_fk.verts:
        v.co.x *= 0.018
        v.co.y *= 0.24
        v.co.z *= 0.008
    make_mesh("Utensil_Fork", bm_fk, steel_mat, loc=(0.28, 0, 0.014), parent=root)


def add_portion_cyl(name, r, h, loc, mat, parent):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=18, radius1=r, radius2=r * 0.92, depth=h)
    return make_mesh(name, bm, mat, loc=loc, parent=parent)


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def build_dishes():
    clear_scene()
    m_plate = make_mat("Dish_Plate", (0.98, 0.97, 0.94), roughness=0.18, coat=0.55)
    m_steel = make_mat("Dish_Steel", (0.82, 0.84, 0.86), metallic=0.88, roughness=0.20)
    m_golden = make_mat("Dish_GoldenBake", (0.90, 0.64, 0.28), roughness=0.52)
    m_berry = make_mat("Dish_Berry", (0.85, 0.12, 0.22), roughness=0.28, coat=0.4)
    m_cream = make_mat("Dish_Cream", (0.97, 0.95, 0.88), roughness=0.35)
    m_pasta = make_mat("Dish_Pasta", (0.95, 0.84, 0.48), roughness=0.38, coat=0.2)
    m_herb = make_mat("Dish_Herb", (0.24, 0.62, 0.18), roughness=0.6)
    m_apple = make_mat("Dish_Apple", (0.92, 0.78, 0.42), roughness=0.45)
    m_omelette = make_mat("Dish_Omelette", (0.98, 0.80, 0.26), roughness=0.38, coat=0.2)
    m_cherry = make_mat("Dish_Tomato", (0.90, 0.16, 0.12), roughness=0.25, coat=0.5)

    # 1. Dish_Syrniki
    d1 = make_empty("Dish_Syrniki")
    add_plate(d1, m_plate, m_steel)
    for idx, (px, py) in enumerate(((-0.08, -0.04), (0.08, -0.04), (0.0, 0.08)), start=1):
        p = make_empty(f"Portion_{idx}", loc=(px, py, 0.036), parent=d1)
        add_portion_cyl(f"Syrnik_{idx}", 0.072, 0.036, (0, 0, 0.018), m_golden, p)
        add_sphere(f"SourCream_{idx}", 0.028, (0, 0, 0.040), m_cream, scale=(1, 1, 0.6), parent=p)
        add_sphere(f"Berry_{idx}", 0.014, (0.012, -0.01, 0.052), m_berry, parent=p)

    # 2. Dish_Pasta
    d2 = make_empty("Dish_Pasta")
    add_plate(d2, m_plate, m_steel)
    for idx, (px, py) in enumerate(((-0.07, -0.04), (0.07, -0.04), (0.0, 0.07)), start=1):
        p = make_empty(f"Portion_{idx}", loc=(px, py, 0.036), parent=d2)
        add_sphere(f"PastaSwirl_{idx}", 0.075, (0, 0, 0.032), m_pasta, scale=(1.1, 1.0, 0.65), parent=p)
        add_sphere(f"Herb_{idx}", 0.018, (0.02, -0.02, 0.068), m_herb, scale=(1.2, 0.8, 0.4), parent=p)

    # 3. Dish_Charlotte
    d3 = make_empty("Dish_Charlotte")
    add_plate(d3, m_plate, m_steel)
    for idx, (px, py, rot) in enumerate(((-0.07, -0.05, 0.2), (0.07, -0.05, -0.2), (0.0, 0.07, 1.5)), start=1):
        p = make_empty(f"Portion_{idx}", loc=(px, py, 0.036), parent=d3)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= 0.11
            v.co.y *= 0.09
            v.co.z *= 0.055
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.008, segments=2, affect="EDGES")
        make_mesh(f"CakeWedge_{idx}", bm, m_golden, loc=(0, 0, 0.028), rot=(0, 0, rot), parent=p)
        add_sphere(f"AppleSlice_{idx}", 0.026, (0, 0, 0.054), m_apple, scale=(1.2, 0.6, 0.45), parent=p)

    # 4. Dish_Omelette
    d4 = make_empty("Dish_Omelette")
    add_plate(d4, m_plate, m_steel)
    for idx, (px, py) in enumerate(((-0.08, 0.0), (0.0, 0.0), (0.08, 0.0)), start=1):
        p = make_empty(f"Portion_{idx}", loc=(px, py, 0.036), parent=d4)
        add_sphere(f"OmeletteFold_{idx}", 0.072, (0, 0, 0.028), m_omelette, scale=(0.85, 1.5, 0.55), parent=p)
        add_sphere(f"CherryTom_{idx}", 0.018, (0, -0.02, 0.060), m_cherry, parent=p)

    out_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "x5", "X5_Dishes.glb"))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
    )
    print(f"Exported X5_Dishes.glb ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    build_dishes()
