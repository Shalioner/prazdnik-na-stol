"""Build X5 Charity Event Destination Locations GLB:
  - Loc_Orphanage + NPC_Kids_Group (sunny orphanage building, bunting, playground + 3 waving kids)
  - Loc_CharityKitchen + NPC_Chefs_Group (warm social kitchen pavilion, cauldrons, counter + 2 chefs)
  - Loc_ElderlyProps + NPC_Elderly_Group (cozy yard gazebo/bench/flowers + 2 grandparents)

Exported with export_apply=False so every NPC_*_ArmL / ArmR pivots cleanly in Three.js!
"""

import math
import os
import bpy
import bmesh


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(col):
            col.remove(item)


def make_mat(name, color, metallic=0.0, roughness=0.48, coat=0.0, emission=None, emission_strength=0.0):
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


def add_box(name, size, loc, mat, bevel=0.015, rot=(0, 0, 0), parent=None):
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


def add_cyl(name, r1, r2, depth, loc, mat, segs=18, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return make_mesh(name, bm, mat, loc=loc, rot=rot, parent=parent)


def add_sphere(name, r, loc, mat, scale=(1, 1, 1), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=r)
    return make_mesh(name, bm, mat, loc=loc, scale=scale, parent=parent)


def build_human_npc(name, loc, mats, shirt_mat, pants_mat, hair_mat, hat_mat=None, hat_style=None, scale=1.0, parent=None, rot_z=0.0):
    """Stylized warm human-skin 3D NPC grounded at local z=0 with waving ArmL/ArmR pivots."""
    root = make_empty(name, loc=loc, rot=(0, 0, rot_z), parent=parent)
    root.scale = (scale, scale, scale)

    skin = mats["skin"]
    eye = mats["eye"]
    shoe = mats["shoe"]

    # Legs & Shoes (grounded at z=0)
    for side, xoff in (("L", -0.10), ("R", 0.10)):
        add_box(f"{name}_Shoe{side}", (0.12, 0.18, 0.08), (xoff, 0.03, 0.04), shoe, bevel=0.02, parent=root)
        add_cyl(f"{name}_Leg{side}", 0.055, 0.06, 0.28, (xoff, 0.0, 0.20), pants_mat, parent=root)

    # Torso / Shirt
    add_cyl(f"{name}_Torso", 0.20, 0.16, 0.36, (0, 0, 0.50), shirt_mat, parent=root)
    if hat_style == "chef":
        add_box(f"{name}_Apron", (0.26, 0.14, 0.34), (0, -0.11, 0.42), mats["white"], bevel=0.02, parent=root)

    # Pivot Arms (for lively waving/cheering animations!)
    for side, x_piv in (("ArmL", -0.22), ("ArmR", 0.22)):
        piv = make_empty(f"{name}_{side}", loc=(x_piv, 0, 0.62), parent=root)
        add_cyl(f"{name}_{side}_Sleeve", 0.055, 0.048, 0.24, (0, 0, -0.11), shirt_mat, parent=piv)
        add_sphere(f"{name}_{side}_Hand", 0.052, (0, 0, -0.24), skin, parent=piv)

    # Head with human skin, dark eyes & hair
    add_sphere(f"{name}_Head", 0.23, (0, 0, 0.88), skin, scale=(1.0, 0.96, 1.0), parent=root)
    for ex in (-0.085, 0.085):
        add_sphere(f"{name}_Eye{ex:.2f}", 0.036, (ex, -0.205, 0.88), eye, parent=root)
    # Smile curve pill
    add_box(f"{name}_Smile", (0.07, 0.02, 0.015), (0, -0.215, 0.81), mats["mouth"], bevel=0.005, parent=root)

    # Hair cap
    add_sphere(f"{name}_Hair", 0.24, (0, 0.03, 0.93), hair_mat, scale=(1.02, 0.98, 0.85), parent=root)
    if hat_style == "kid_cap" and hat_mat is not None:
        add_sphere(f"{name}_Cap", 0.245, (0, 0.02, 0.96), hat_mat, scale=(1.0, 1.0, 0.68), parent=root)
        add_box(f"{name}_Visor", (0.22, 0.16, 0.028), (0, -0.20, 0.94), hat_mat, bevel=0.01, parent=root)
    elif hat_style == "chef":
        add_cyl(f"{name}_ChefBand", 0.18, 0.17, 0.09, (0, 0, 1.08), mats["white"], parent=root)
        add_sphere(f"{name}_ChefPuff", 0.21, (0, 0, 1.18), mats["white"], scale=(1.0, 1.0, 0.72), parent=root)
    elif hat_style == "scarf_bun":
        add_sphere(f"{name}_Bun", 0.11, (0, 0.21, 0.98), hair_mat, parent=root)

    return root


def build_locations():
    clear_scene()

    mats = {
        "skin": make_mat("NPC_Skin", (0.94, 0.77, 0.63), roughness=0.58),
        "eye": make_mat("NPC_Eye", (0.06, 0.07, 0.09), roughness=0.15, coat=0.6),
        "mouth": make_mat("NPC_Mouth", (0.68, 0.34, 0.29), roughness=0.45),
        "shoe": make_mat("NPC_Shoe", (0.22, 0.24, 0.28), roughness=0.6),
        "white": make_mat("Loc_White", (0.96, 0.96, 0.94), roughness=0.45),
        "cream": make_mat("Loc_Cream", (0.96, 0.90, 0.79), roughness=0.65),
        "mint": make_mat("Loc_Mint", (0.72, 0.88, 0.74), roughness=0.58),
        "x5_green": make_mat("Loc_X5Green", (0.26, 0.65, 0.18), roughness=0.40, coat=0.25),
        "x5_red": make_mat("Loc_X5Red", (0.86, 0.12, 0.14), roughness=0.38, coat=0.25),
        "yellow": make_mat("Loc_Yellow", (0.96, 0.76, 0.18), roughness=0.42),
        "sky_blue": make_mat("Loc_SkyBlue", (0.24, 0.56, 0.86), roughness=0.42),
        "brick": make_mat("Loc_Brick", (0.78, 0.44, 0.32), roughness=0.72),
        "wood": make_mat("Loc_Wood", (0.58, 0.38, 0.22), roughness=0.65),
        "dark_wood": make_mat("Loc_DarkWood", (0.34, 0.22, 0.14), roughness=0.68),
        "roof_terracotta": make_mat("Loc_RoofTerracotta", (0.82, 0.36, 0.22), roughness=0.55),
        "window_glass": make_mat("Loc_WinGlass", (0.62, 0.82, 0.96), roughness=0.14, coat=0.7),
        "steel": make_mat("Loc_Steel", (0.78, 0.80, 0.83), metallic=0.82, roughness=0.24),
        "soup": make_mat("Loc_Soup", (0.92, 0.58, 0.16), roughness=0.25, coat=0.6),
        "warm_bulb": make_mat("Loc_WarmBulb", (1.0, 0.92, 0.65), emission=(1.0, 0.86, 0.45), emission_strength=2.2),
        "flower_pink": make_mat("Loc_FlowerPink", (0.92, 0.38, 0.56), roughness=0.55),
        "hair_dark": make_mat("NPC_HairDark", (0.24, 0.15, 0.09), roughness=0.7),
        "hair_blonde": make_mat("NPC_HairBlonde", (0.86, 0.68, 0.28), roughness=0.65),
        "hair_grey": make_mat("NPC_HairGrey", (0.76, 0.76, 0.78), roughness=0.7),
    }

    # ==========================================================
    # 1. LOCATION A: ORPHANAGE ("Детский дом «Солнышко» · X5")
    # Note: Blender (X, Y, Z) -> Three.js (X, Z, -Y). Front faces -Y -> Three.js +Z!
    # ==========================================================
    orphanage = make_empty("Loc_Orphanage", loc=(0, 0, 0))
    # Main 2-story warm sunny building body
    add_box("Orph_Base", (7.4, 3.8, 0.35), (0, 0, 0.175), mats["brick"], bevel=0.04, parent=orphanage)
    add_box("Orph_Wall", (7.0, 3.4, 4.4), (0, 0, 2.55), mats["cream"], bevel=0.05, parent=orphanage)
    add_box("Orph_Band", (7.12, 3.52, 0.24), (0, 0, 2.60), mats["mint"], bevel=0.03, parent=orphanage)
    # Pitched cozy colorful roof
    add_box("Orph_RoofSlopeF", (7.45, 2.25, 0.24), (0, -0.95, 5.20), mats["roof_terracotta"], bevel=0.03, rot=(0.45, 0, 0), parent=orphanage)
    add_box("Orph_RoofSlopeB", (7.45, 2.25, 0.24), (0, 0.95, 5.20), mats["roof_terracotta"], bevel=0.03, rot=(-0.45, 0, 0), parent=orphanage)
    add_box("Orph_RoofRidge", (7.45, 0.28, 0.26), (0, 0, 5.72), mats["roof_terracotta"], bevel=0.04, parent=orphanage)

    # Entrance porch & colorful signboard
    add_box("Orph_Porch", (2.6, 1.4, 0.18), (0, -2.25, 0.09), mats["white"], bevel=0.02, parent=orphanage)
    for px in (-1.05, 1.05):
        add_cyl(f"Orph_Post_{px:.1f}", 0.09, 0.09, 2.2, (px, -2.55, 1.15), mats["wood"], parent=orphanage)
    add_box("Orph_Canopy", (2.7, 1.2, 0.20), (0, -2.25, 2.32), mats["x5_green"], bevel=0.04, rot=(0.14, 0, 0), parent=orphanage)
    add_box("Orph_Door", (1.2, 0.14, 2.0), (0, -1.72, 1.15), mats["yellow"], bevel=0.03, parent=orphanage)
    add_box("Orph_Sign", (2.8, 0.14, 0.52), (0, -1.78, 3.05), mats["x5_green"], bevel=0.03, parent=orphanage)
    add_sphere("Orph_Heart", 0.20, (0, -1.86, 3.05), mats["x5_red"], scale=(1.1, 0.5, 1.0), parent=orphanage)

    # Multi-pane joyful windows
    for floor_z in (1.45, 3.75):
        for wx in (-2.45, -1.45, 1.45, 2.45):
            if floor_z < 2.0 and abs(wx) < 1.6:
                continue
            add_box(f"Orph_WinF_{wx}_{floor_z}", (0.76, 0.12, 0.92), (wx, -1.72, floor_z), mats["white"], bevel=0.02, parent=orphanage)
            add_box(f"Orph_WinG_{wx}_{floor_z}", (0.62, 0.14, 0.78), (wx, -1.73, floor_z), mats["window_glass"], bevel=0.01, parent=orphanage)

    # Playground slide on left yard + swing set on right
    add_box("Orph_SlideDeck", (0.8, 0.8, 0.08), (-5.2, -2.6, 1.25), mats["yellow"], bevel=0.02, parent=orphanage)
    for sx in (-5.55, -4.85):
        for sy in (-2.95, -2.25):
            add_cyl(f"Orph_Spost_{sx}_{sy}", 0.05, 0.05, 1.35, (sx, sy, 0.675), mats["wood"], parent=orphanage)
    add_box("Orph_SlideChute", (1.65, 0.52, 0.08), (-4.4, -2.6, 0.68), mats["x5_red"], bevel=0.02, rot=(0, 0.62, 0), parent=orphanage)
    # Festive bunting pole & flags
    for bx, col_key in ((-4.2, "x5_red"), (-3.2, "yellow"), (-2.2, "sky_blue"), (2.2, "yellow"), (3.2, "x5_green"), (4.2, "x5_red")):
        add_box(f"Orph_Flag_{bx}", (0.34, 0.04, 0.38), (bx, -2.2, 2.85), mats[col_key], bevel=0.01, rot=(0, 0, 0.12), parent=orphanage)

    # Orphanage kids waiting on sidewalk (separate animated root)
    kids_group = make_empty("NPC_Kids_Group", loc=(0, 0, 0))
    build_human_npc("Kid_1", (-0.85, 0.0, 0.0), mats, mats["x5_red"], mats["sky_blue"], mats["hair_blonde"], mats["yellow"], "kid_cap", scale=1.08, parent=kids_group)
    build_human_npc("Kid_2", (0.0, -0.35, 0.0), mats, mats["sky_blue"], mats["dark_wood"], mats["hair_dark"], scale=1.0, parent=kids_group)
    build_human_npc("Kid_3", (0.88, -0.05, 0.0), mats, mats["yellow"], mats["x5_green"], mats["hair_dark"], scale=1.05, parent=kids_group)

    # ==========================================================
    # 2. LOCATION B: SOCIAL CHARITY KITCHEN ("Социальная кухня · Выручаем")
    # ==========================================================
    kitchen = make_empty("Loc_CharityKitchen", loc=(0, 0, 0))
    # Raised timber platform + pavilion frame
    add_box("Kit_Floor", (6.8, 4.2, 0.22), (0, 0, 0.11), mats["wood"], bevel=0.03, parent=kitchen)
    add_box("Kit_BackWall", (6.4, 0.25, 3.3), (0, 1.75, 1.80), mats["brick"], bevel=0.03, parent=kitchen)
    for kx in (-3.1, 0.0, 3.1):
        add_cyl(f"Kit_ColF_{kx}", 0.11, 0.11, 3.25, (kx, -1.75, 1.78), mats["dark_wood"], parent=kitchen)
        add_cyl(f"Kit_ColB_{kx}", 0.11, 0.11, 3.25, (kx, 1.75, 1.78), mats["dark_wood"], parent=kitchen)
    add_box("Kit_Roof", (7.1, 4.5, 0.24), (0, 0, 3.55), mats["x5_green"], bevel=0.04, rot=(0.08, 0, 0), parent=kitchen)
    add_box("Kit_Sign", (3.6, 0.16, 0.56), (0, -1.85, 3.22), mats["white"], bevel=0.03, parent=kitchen)
    add_box("Kit_SignStripe", (3.3, 0.18, 0.14), (0, -1.86, 3.04), mats["x5_red"], bevel=0.02, parent=kitchen)

    # Long stainless steel serving counter + 2 hot soup cauldrons + stacked warm bowls
    add_box("Kit_CounterBase", (4.8, 0.85, 0.85), (0, -0.85, 0.64), mats["cream"], bevel=0.02, parent=kitchen)
    add_box("Kit_CounterTop", (5.0, 0.96, 0.08), (0, -0.85, 1.10), mats["steel"], bevel=0.02, parent=kitchen)
    for cx in (-1.2, 0.15):
        add_cyl(f"Kit_Pot_{cx}", 0.34, 0.36, 0.42, (cx, -0.82, 1.35), mats["steel"], segs=22, parent=kitchen)
        add_cyl(f"Kit_Soup_{cx}", 0.31, 0.31, 0.04, (cx, -0.82, 1.54), mats["soup"], segs=20, parent=kitchen)
    # Warm string light bulbs under canopy
    for bx in (-2.4, -1.2, 0.0, 1.2, 2.4):
        add_sphere(f"Kit_Bulb_{bx}", 0.08, (bx, -1.82, 2.88), mats["warm_bulb"], parent=kitchen)

    chefs_group = make_empty("NPC_Chefs_Group", loc=(0, 0, 0))
    build_human_npc("Chef_1", (-0.65, 0.0, 0.0), mats, mats["white"], mats["dark_wood"], mats["hair_dark"], hat_style="chef", scale=1.22, parent=chefs_group)
    build_human_npc("Chef_2", (0.75, -0.2, 0.0), mats, mats["white"], mats["dark_wood"], mats["hair_blonde"], hat_style="chef", scale=1.18, parent=chefs_group)

    # ==========================================================
    # 3. LOCATION C: ELDERLY COURTYARD ("Двор доброты · Забота о старших")
    # ==========================================================
    elderly_props = make_empty("Loc_ElderlyProps", loc=(0, 0, 0))
    # Gazebo pergola & cozy bench + flower planter box
    add_box("Eld_Deck", (3.2, 2.2, 0.14), (0, 0, 0.07), mats["wood"], bevel=0.02, parent=elderly_props)
    for gx in (-1.35, 1.35):
        for gy in (-0.85, 0.85):
            add_cyl(f"Eld_Post_{gx}_{gy}", 0.07, 0.07, 2.4, (gx, gy, 1.25), mats["white"], parent=elderly_props)
    add_box("Eld_PergolaRoof", (3.4, 2.4, 0.14), (0, 0, 2.52), mats["x5_green"], bevel=0.03, parent=elderly_props)
    add_box("Eld_BenchSeat", (1.8, 0.56, 0.10), (0, 0.25, 0.54), mats["cream"], bevel=0.02, parent=elderly_props)
    add_box("Eld_BenchBack", (1.8, 0.10, 0.48), (0, 0.52, 0.82), mats["cream"], bevel=0.02, parent=elderly_props)
    add_box("Eld_Table", (0.95, 0.72, 0.58), (-1.95, -0.35, 0.36), mats["wood"], bevel=0.02, parent=elderly_props)
    add_box("Eld_Planter", (1.1, 0.42, 0.36), (2.1, -0.35, 0.25), mats["brick"], bevel=0.02, parent=elderly_props)
    for fx in (1.75, 2.1, 2.45):
        add_sphere(f"Eld_Flower_{fx}", 0.14, (fx, -0.35, 0.52), mats["flower_pink"], parent=elderly_props)

    elderly_group = make_empty("NPC_Elderly_Group", loc=(0, 0, 0))
    build_human_npc("Grandma_1", (-0.55, 0.0, 0.0), mats, mats["mint"], mats["dark_wood"], mats["hair_grey"], hat_style="scarf_bun", scale=1.18, parent=elderly_group)
    build_human_npc("Grandpa_1", (0.55, -0.1, 0.0), mats, mats["brick"], mats["dark_wood"], mats["hair_grey"], mats["wood"], "kid_cap", scale=1.24, parent=elderly_group)

    out_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "x5", "X5_Event_Locations.glb"))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
    )
    print(f"Exported X5_Event_Locations.glb ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    build_locations()
