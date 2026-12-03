"""X5 Arena — Direction D: Premium Collectible Plush Mascot Squirrel (v2 refined).

100% procedural Blender 5.3 script (bpy + bmesh + Subdivision Surface + Cycles).
Renders ONLY waist-up (head + torso) front and 3/4 portraits (1280x1600) into
art/mascots/arena/D/.

Design DNA (Direction D):
- Luxury short-pile velour/plush mascot (Principled Sheen 0.65-0.78 + visible
  dual-scale velvet micro-pile bump + subtle brushed-nap sheen/color variation,
  ZERO hair particles/strands, ZERO rubbery plastic or SSS).
- Visible neat plush panel seams & running-stitch dashes on head, ears, inner
  ear patches, belly, and tail (subtle physical stuffing tuck + crisp stitch bump).
- Proportions: Large huggable plush head (~45% full body height), smooth rounded
  chubby cheeks, short round pillowy muzzle, NO neck gap, NO eyebrows.
- Eyes: Medium glossy black glass safety-beads (each ~1/6.7 of head width,
  strictly <= 1/6), seated closer to center and slightly below midline inside
  needle-sculpted plush sockets with a crisp clean studio catchlight.
- Small embroidered satin-stitch cocoa nose + stitched cotton-thread gentle smile.
- Rounded plush ears with cream stitched inner patches & soft velour pom-pom tips.
- Deep rich autumn-ginger velour + plump cream plush belly peeking through a
  tailored cozy X5-green knitted hoodie with sculpted ribbed cuffs, ribbed hem,
  knitted cream drawstrings, soft stitched felt heart-5 patch, cozy forward-resting
  mitten-paws, and a lush curled plush squirrel tail.
- Studio lighting: warm soft 45-deg key + crisp cool thin rim + subtle fill,
  AgX Base, seamless dark graphite cyclorama with soft radial vignette and subtle
  satin floor reflection.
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
OUT_DIR = os.path.join(REPO_ROOT, "art", "mascots", "arena", "D")


# ---------------------------------------------------------------------------
# Color & Scene Helpers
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
        bpy.data.images,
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


def smoothstep(edge0, edge1, x):
    if edge0 == edge1:
        return 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# Procedural Plush, Knit, Embroidery & Glass Bead Shaders
# ---------------------------------------------------------------------------
def _add_velvet_pile_bump(nt, tc_node, base_bump_strength=0.34, pile_scale=270.0, nap_scale=38.0):
    """Tactile short-pile velour micro-texture bump + brushed nap variation."""
    # Fine dense short-pile velvet grain (reads clearly at 1280x1600 without noise artifacts)
    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.inputs["Scale"].default_value = pile_scale
    n_fine.inputs["Detail"].default_value = 5.5
    n_fine.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc_node.outputs["Object"], n_fine.inputs["Vector"])

    # Medium plush fabric fiber clumping
    n_med = nt.nodes.new("ShaderNodeTexNoise")
    n_med.inputs["Scale"].default_value = pile_scale * 0.34
    n_med.inputs["Detail"].default_value = 3.5
    n_med.inputs["Roughness"].default_value = 0.60
    nt.links.new(tc_node.outputs["Object"], n_med.inputs["Vector"])

    # Soft directional velour brushed nap variation (for tonal & roughness depth)
    n_nap = nt.nodes.new("ShaderNodeTexNoise")
    n_nap.inputs["Scale"].default_value = nap_scale
    n_nap.inputs["Detail"].default_value = 2.8
    n_nap.inputs["Roughness"].default_value = 0.52
    nt.links.new(tc_node.outputs["Object"], n_nap.inputs["Vector"])

    mix_h = nt.nodes.new("ShaderNodeMix")
    mix_h.data_type = "FLOAT"
    mix_h.inputs["Factor"].default_value = 0.32
    nt.links.new(n_fine.outputs["Fac"], mix_h.inputs["A"])
    nt.links.new(n_med.outputs["Fac"], mix_h.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = base_bump_strength
    bump.inputs["Distance"].default_value = 0.0024
    nt.links.new(mix_h.outputs["Result"], bump.inputs["Height"])
    return bump, n_nap


def _add_seam_overlay_nodes(
    nt,
    bsdf,
    base_col_socket,
    pile_bump,
    stitch_freq=88.0,
    seam_half_w=0.0068,
    thread_hex="#5A1C06",
    bump_strength=0.72,
):
    """UV_Seam-driven plush panel tuck-crease + clearly legible neat stitch dashes.

    UV_Seam convention:
      U = unsigned distance from nearest plush seam in meters (0.0 on seam, 1.0 far away)
      V = arc-length coordinate along the seam in meters
    """
    uv_node = nt.nodes.new("ShaderNodeUVMap")
    uv_node.uv_map = "UV_Seam"
    sep_uv = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_node.outputs["UV"], sep_uv.inputs["Vector"])

    # Soft pillowy fabric tuck valley along seam
    valley = nt.nodes.new("ShaderNodeMapRange")
    valley.clamp = True
    valley.interpolation_type = "SMOOTHSTEP"
    valley.inputs["From Min"].default_value = seam_half_w
    valley.inputs["From Max"].default_value = 0.0
    nt.links.new(sep_uv.outputs["X"], valley.inputs["Value"])

    # Crisp stitch track centered in the seam (width ~2.0mm so stitches read neatly!)
    stitch_band = nt.nodes.new("ShaderNodeMapRange")
    stitch_band.clamp = True
    stitch_band.interpolation_type = "SMOOTHSTEP"
    stitch_band.inputs["From Min"].default_value = 0.0024
    stitch_band.inputs["From Max"].default_value = 0.0008
    nt.links.new(sep_uv.outputs["X"], stitch_band.inputs["Value"])

    # Neat spaced running-stitch dashes along V (~5.5mm stitch rhythm)
    mul_v = nt.nodes.new("ShaderNodeMath")
    mul_v.operation = "MULTIPLY"
    mul_v.inputs[1].default_value = stitch_freq * 2.0 * math.pi
    nt.links.new(sep_uv.outputs["Y"], mul_v.inputs[0])

    sin_v = nt.nodes.new("ShaderNodeMath")
    sin_v.operation = "SINE"
    nt.links.new(mul_v.outputs["Value"], sin_v.inputs[0])

    dash = nt.nodes.new("ShaderNodeMapRange")
    dash.clamp = True
    dash.interpolation_type = "SMOOTHSTEP"
    dash.inputs["From Min"].default_value = 0.12
    dash.inputs["From Max"].default_value = 0.52
    nt.links.new(sin_v.outputs["Value"], dash.inputs["Value"])

    stitch_mask = nt.nodes.new("ShaderNodeMath")
    stitch_mask.operation = "MULTIPLY"
    nt.links.new(stitch_band.outputs["Result"], stitch_mask.inputs[0])
    nt.links.new(dash.outputs["Result"], stitch_mask.inputs[1])

    # Subtle ambient darkening in the seam crease
    dark_col = nt.nodes.new("ShaderNodeMix")
    dark_col.data_type = "RGBA"
    dark_col.blend_type = "MULTIPLY"
    dark_col.inputs["B"].default_value = (0.56, 0.48, 0.44, 1.0)
    mul_val_darken = nt.nodes.new("ShaderNodeMath")
    mul_val_darken.operation = "MULTIPLY"
    mul_val_darken.inputs[1].default_value = 0.72
    nt.links.new(valley.outputs["Result"], mul_val_darken.inputs[0])
    nt.links.new(mul_val_darken.outputs["Value"], dark_col.inputs["Factor"])
    nt.links.new(base_col_socket, dark_col.inputs["A"])

    # Stitch thread color contrast on raised dashes
    thread_mix = nt.nodes.new("ShaderNodeMix")
    thread_mix.data_type = "RGBA"
    thread_mix.inputs["B"].default_value = hex_rgba(thread_hex)
    mul_st_col = nt.nodes.new("ShaderNodeMath")
    mul_st_col.operation = "MULTIPLY"
    mul_st_col.inputs[1].default_value = 0.72
    nt.links.new(stitch_mask.outputs["Value"], mul_st_col.inputs[0])
    nt.links.new(mul_st_col.outputs["Value"], thread_mix.inputs["Factor"])
    nt.links.new(dark_col.outputs["Result"], thread_mix.inputs["A"])
    nt.links.new(thread_mix.outputs["Result"], bsdf.inputs["Base Color"])

    # Seam tuck groove + raised stitch thread bumps chained onto velvet pile normal
    neg_val = nt.nodes.new("ShaderNodeMath")
    neg_val.operation = "MULTIPLY"
    neg_val.inputs[1].default_value = -0.92
    nt.links.new(valley.outputs["Result"], neg_val.inputs[0])

    pos_st = nt.nodes.new("ShaderNodeMath")
    pos_st.operation = "MULTIPLY"
    pos_st.inputs[1].default_value = 0.88
    nt.links.new(stitch_mask.outputs["Value"], pos_st.inputs[0])

    seam_h = nt.nodes.new("ShaderNodeMath")
    seam_h.operation = "ADD"
    nt.links.new(neg_val.outputs["Value"], seam_h.inputs[0])
    nt.links.new(pos_st.outputs["Value"], seam_h.inputs[1])

    seam_bump = nt.nodes.new("ShaderNodeBump")
    seam_bump.inputs["Strength"].default_value = bump_strength
    seam_bump.inputs["Distance"].default_value = 0.0038
    nt.links.new(seam_h.outputs["Value"], seam_bump.inputs["Height"])
    nt.links.new(pile_bump.outputs["Normal"], seam_bump.inputs["Normal"])
    nt.links.new(seam_bump.outputs["Normal"], bsdf.inputs["Normal"])


def make_plush_velvet_mat(
    name,
    color_hex,
    sheen_tint_hex,
    sheen_weight=0.70,
    sheen_roughness=0.44,
    roughness=0.88,
    bump_strength=0.34,
    use_seams=False,
    thread_hex="#5A1C06",
    pile_scale=270.0,
    stitch_freq=88.0,
):
    """Deep, rich luxury short-pile velour/plush BSDF (zero plastic, zero SSS)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_col = hex_rgba(color_hex)
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = sheen_roughness
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba(sheen_tint_hex)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    pile_bump, n_nap = _add_velvet_pile_bump(nt, tc, base_bump_strength=bump_strength, pile_scale=pile_scale)

    # Brushed-nap roughness variation (0.83..0.94) so velvet catches light organically
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.75
    r_map.inputs["To Min"].default_value = max(0.76, roughness - 0.06)
    r_map.inputs["To Max"].default_value = min(0.96, roughness + 0.06)
    nt.links.new(n_nap.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    # Rich brushed-velour tonal depth
    var_mix = nt.nodes.new("ShaderNodeMix")
    var_mix.data_type = "RGBA"
    var_mix.inputs["A"].default_value = (base_col[0] * 0.85, base_col[1] * 0.84, base_col[2] * 0.83, 1.0)
    var_mix.inputs["B"].default_value = (min(1.0, base_col[0] * 1.12), min(1.0, base_col[1] * 1.10), min(1.0, base_col[2] * 1.08), 1.0)
    nt.links.new(n_nap.outputs["Fac"], var_mix.inputs["Factor"])

    if use_seams:
        _add_seam_overlay_nodes(
            nt, bsdf, var_mix.outputs["Result"], pile_bump,
            stitch_freq=stitch_freq, thread_hex=thread_hex,
        )
    else:
        nt.links.new(var_mix.outputs["Result"], bsdf.inputs["Base Color"])
        nt.links.new(pile_bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_squirrel_head_plush_mat():
    """Deep rich warm autumn-ginger velour + soft cream plush lower muzzle + crisp seams."""
    mat = bpy.data.materials.new(name="Mat_PlushHead")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.62
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.30

    tc = nt.nodes.new("ShaderNodeTexCoord")
    pile_bump, n_nap = _add_velvet_pile_bump(nt, tc, base_bump_strength=0.35, pile_scale=275.0, nap_scale=36.0)

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.75
    r_map.inputs["To Min"].default_value = 0.85
    r_map.inputs["To Max"].default_value = 0.95
    nt.links.new(n_nap.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    # UV_Mask: U = cream muzzle mask (0=ginger, 1=cream), V = soft warm cheek blush
    uv_mask = nt.nodes.new("ShaderNodeUVMap")
    uv_mask.uv_map = "UV_Mask"
    sep_m = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_mask.outputs["UV"], sep_m.inputs["Vector"])

    # True zero-blue golden-autumn squirrel ginger -> renders right at rich warm ~#D9662A under AgX Base!
    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.inputs["A"].default_value = hex_rgba("#8E3700")
    mix_g.inputs["B"].default_value = hex_rgba("#BD5100")
    nt.links.new(n_nap.outputs["Fac"], mix_g.inputs["Factor"])

    # Gentle airbrushed plush rosy blush on plump lower cheeks
    mix_blush = nt.nodes.new("ShaderNodeMix")
    mix_blush.data_type = "RGBA"
    mix_blush.inputs["B"].default_value = hex_rgba("#B81D24")
    mul_b = nt.nodes.new("ShaderNodeMath")
    mul_b.operation = "MULTIPLY"
    mul_b.inputs[1].default_value = 0.40
    nt.links.new(sep_m.outputs["Y"], mul_b.inputs[0])
    nt.links.new(mul_b.outputs["Value"], mix_blush.inputs["Factor"])
    nt.links.new(mix_g.outputs["Result"], mix_blush.inputs["A"])

    # Warm creamy oat-vanilla muzzle pad
    mix_c = nt.nodes.new("ShaderNodeMix")
    mix_c.data_type = "RGBA"
    mix_c.inputs["A"].default_value = hex_rgba("#D8B990")
    mix_c.inputs["B"].default_value = hex_rgba("#EBD7B8")
    nt.links.new(n_nap.outputs["Fac"], mix_c.inputs["Factor"])

    mix_hc = nt.nodes.new("ShaderNodeMix")
    mix_hc.data_type = "RGBA"
    nt.links.new(sep_m.outputs["X"], mix_hc.inputs["Factor"])
    nt.links.new(mix_blush.outputs["Result"], mix_hc.inputs["A"])
    nt.links.new(mix_c.outputs["Result"], mix_hc.inputs["B"])

    # Deep zero-blue golden-amber sheen (velvet grazing glow without salmon/white washout!)
    mix_sheen = nt.nodes.new("ShaderNodeMix")
    mix_sheen.data_type = "RGBA"
    mix_sheen.inputs["A"].default_value = hex_rgba("#E07408")
    mix_sheen.inputs["B"].default_value = hex_rgba("#F5DFC0")
    nt.links.new(sep_m.outputs["X"], mix_sheen.inputs["Factor"])
    if "Sheen Tint" in bsdf.inputs:
        nt.links.new(mix_sheen.outputs["Result"], bsdf.inputs["Sheen Tint"])

    _add_seam_overlay_nodes(
        nt, bsdf, mix_hc.outputs["Result"], pile_bump,
        stitch_freq=85.0, seam_half_w=0.0068, thread_hex="#5A2200", bump_strength=0.72,
    )
    return mat


def make_tail_plush_mat():
    """Rich burnt-ginger plush tail with restrained warm cream inner stripe + stitched spine seam."""
    mat = bpy.data.materials.new(name="Mat_PlushTail")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    bsdf.inputs["Roughness"].default_value = 0.89
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.07
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.64
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.31
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba("#E07408")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    pile_bump, n_nap = _add_velvet_pile_bump(nt, tc, base_bump_strength=0.36, pile_scale=255.0, nap_scale=34.0)

    uv_mask = nt.nodes.new("ShaderNodeUVMap")
    uv_mask.uv_map = "UV_Mask"
    sep_m = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_mask.outputs["UV"], sep_m.inputs["Vector"])

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.inputs["A"].default_value = hex_rgba("#8A3500")
    mix_g.inputs["B"].default_value = hex_rgba("#BA4F00")
    nt.links.new(n_nap.outputs["Fac"], mix_g.inputs["Factor"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["B"].default_value = hex_rgba("#E4C9A4")
    nt.links.new(sep_m.outputs["X"], mix_col.inputs["Factor"])
    nt.links.new(mix_g.outputs["Result"], mix_col.inputs["A"])

    _add_seam_overlay_nodes(
        nt, bsdf, mix_col.outputs["Result"], pile_bump,
        stitch_freq=82.0, seam_half_w=0.0070, thread_hex="#5A2200", bump_strength=0.72,
    )
    return mat


def make_knit_sweatshirt_mat(name, color_hex, sheen_hex="#4EB05A", weave_scale=105.0, bump_strength=0.44):
    """Heavyweight rich X5-green knitted jersey fabric with legible cozy knit grain."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_col = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = 0.89
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.44
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.56
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba(sheen_hex)

    tc = nt.nodes.new("ShaderNodeTexCoord")

    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.wave_type = "BANDS"
    w1.bands_direction = "DIAGONAL"
    w1.inputs["Scale"].default_value = weave_scale
    w1.inputs["Distortion"].default_value = 1.8
    w1.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])

    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.wave_type = "BANDS"
    w2.bands_direction = "Z"
    w2.inputs["Scale"].default_value = weave_scale * 1.15
    w2.inputs["Distortion"].default_value = 1.5
    w2.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w2.inputs["Vector"])

    n_fuzz = nt.nodes.new("ShaderNodeTexNoise")
    n_fuzz.inputs["Scale"].default_value = 340.0
    n_fuzz.inputs["Detail"].default_value = 5.0
    n_fuzz.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], n_fuzz.inputs["Vector"])

    knit_mul = nt.nodes.new("ShaderNodeMath")
    knit_mul.operation = "MULTIPLY"
    nt.links.new(w1.outputs["Fac"], knit_mul.inputs[0])
    nt.links.new(w2.outputs["Fac"], knit_mul.inputs[1])

    h_mix = nt.nodes.new("ShaderNodeMix")
    h_mix.data_type = "FLOAT"
    h_mix.inputs["Factor"].default_value = 0.28
    nt.links.new(knit_mul.outputs["Value"], h_mix.inputs["A"])
    nt.links.new(n_fuzz.outputs["Fac"], h_mix.inputs["B"])

    c_mix = nt.nodes.new("ShaderNodeMix")
    c_mix.data_type = "RGBA"
    c_mix.inputs["A"].default_value = (base_col[0] * 0.80, base_col[1] * 0.82, base_col[2] * 0.80, 1.0)
    c_mix.inputs["B"].default_value = (min(1.0, base_col[0] * 1.14), min(1.0, base_col[1] * 1.12), min(1.0, base_col[2] * 1.10), 1.0)
    nt.links.new(knit_mul.outputs["Value"], c_mix.inputs["Factor"])
    nt.links.new(c_mix.outputs["Result"], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0026
    nt.links.new(h_mix.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_embroidery_mat(name, color_hex, sheen_hex="#8E5F4A", thread_dir="X", roughness=0.38):
    """Satin cotton/silk embroidery thread shader for stitched nose and smile."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.50
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.40
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba(sheen_hex)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = thread_dir
    wave.inputs["Scale"].default_value = 240.0
    wave.inputs["Distortion"].default_value = 0.7
    wave.inputs["Detail"].default_value = 1.5
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.48
    bump.inputs["Distance"].default_value = 0.0016
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_bead_eye_mat():
    """Mirror-glossy jet-black glass safety-bead eye material."""
    mat = bpy.data.materials.new(name="Mat_BeadEye")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.0012, 0.0012, 0.0018, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.014
    bsdf.inputs["IOR"].default_value = 1.58
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.90
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.007
    return mat


def make_eye_socket_ring_mat():
    """Ultra-matte dark espresso felt recess ring right behind glass bead edge."""
    mat = bpy.data.materials.new(name="Mat_EyeSocketShadow")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba("#240D05")
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.02
    return mat


def make_seamless_studio_mat():
    """Seamless dark graphite studio cyclorama: subtle satin floor reflection
    blending smoothly up into a deep charcoal-graphite backdrop with soft radial vignette."""
    mat = bpy.data.materials.new(name="Mat_SeamlessGraphiteStudio")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Floor mask: 1.0 near z=0 (flat satin floor), 0.0 on vertical wall (z > 0.25)
    floor_mask = nt.nodes.new("ShaderNodeMapRange")
    floor_mask.clamp = True
    floor_mask.interpolation_type = "SMOOTHSTEP"
    floor_mask.inputs["From Min"].default_value = 0.28
    floor_mask.inputs["From Max"].default_value = 0.02
    nt.links.new(sep.outputs["Z"], floor_mask.inputs["Value"])

    # Radial vignette centered behind character (x=0, z=0.50)
    sub_z = nt.nodes.new("ShaderNodeMath")
    sub_z.operation = "SUBTRACT"
    sub_z.inputs[1].default_value = 0.50
    nt.links.new(sep.outputs["Z"], sub_z.inputs[0])

    mul_x = nt.nodes.new("ShaderNodeMath")
    mul_x.operation = "MULTIPLY"
    nt.links.new(sep.outputs["X"], mul_x.inputs[0])
    nt.links.new(sep.outputs["X"], mul_x.inputs[1])

    mul_z = nt.nodes.new("ShaderNodeMath")
    mul_z.operation = "MULTIPLY"
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[0])
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[1])

    add_r2 = nt.nodes.new("ShaderNodeMath")
    add_r2.operation = "ADD"
    nt.links.new(mul_x.outputs["Value"], add_r2.inputs[0])
    nt.links.new(mul_z.outputs["Value"], add_r2.inputs[1])

    sqrt_r = nt.nodes.new("ShaderNodeMath")
    sqrt_r.operation = "SQRT"
    nt.links.new(add_r2.outputs["Value"], sqrt_r.inputs[0])

    vig = nt.nodes.new("ShaderNodeMapRange")
    vig.clamp = True
    vig.interpolation_type = "SMOOTHSTEP"
    vig.inputs["From Min"].default_value = 0.12
    vig.inputs["From Max"].default_value = 1.45
    nt.links.new(sqrt_r.outputs["Value"], vig.inputs["Value"])

    # Backdrop color: true neutral dark graphite (renders ~#1C1F22 center -> deep #070809 vignette edges!)
    wall_col = nt.nodes.new("ShaderNodeMix")
    wall_col.data_type = "RGBA"
    wall_col.inputs["A"].default_value = hex_rgba("#141618")
    wall_col.inputs["B"].default_value = hex_rgba("#060708")
    nt.links.new(vig.outputs["Result"], wall_col.inputs["Factor"])

    # Blend floor base color (#090A0C sleek dark graphite floor) with wall color
    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    final_col.inputs["B"].default_value = hex_rgba("#090A0C")
    nt.links.new(floor_mask.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(wall_col.outputs["Result"], final_col.inputs["A"])
    nt.links.new(final_col.outputs["Result"], bsdf.inputs["Base Color"])

    # Roughness: 0.94 on matte backdrop wall, 0.24 on subtle satin reflective floor
    r_mix = nt.nodes.new("ShaderNodeMapRange")
    r_mix.clamp = True
    r_mix.inputs["From Min"].default_value = 0.0
    r_mix.inputs["From Max"].default_value = 1.0
    r_mix.inputs["To Min"].default_value = 0.94
    r_mix.inputs["To Max"].default_value = 0.24
    nt.links.new(floor_mask.outputs["Result"], r_mix.inputs["Value"])
    nt.links.new(r_mix.outputs["Result"], bsdf.inputs["Roughness"])

    # Subtle coat reflection on floor only
    if "Coat Weight" in bsdf.inputs:
        c_mix = nt.nodes.new("ShaderNodeMath")
        c_mix.operation = "MULTIPLY"
        c_mix.inputs[1].default_value = 0.36
        nt.links.new(floor_mask.outputs["Result"], c_mix.inputs[0])
        nt.links.new(c_mix.outputs["Value"], bsdf.inputs["Coat Weight"])
        bsdf.inputs["Coat Roughness"].default_value = 0.14
    if "Specular IOR Level" in bsdf.inputs:
        s_mix = nt.nodes.new("ShaderNodeMapRange")
        s_mix.clamp = True
        s_mix.inputs["To Min"].default_value = 0.04
        s_mix.inputs["To Max"].default_value = 0.55
        nt.links.new(floor_mask.outputs["Result"], s_mix.inputs["Value"])
        nt.links.new(s_mix.outputs["Result"], bsdf.inputs["Specular IOR Level"])
    return mat


def make_materials():
    return {
        "plush_head": make_squirrel_head_plush_mat(),
        "plush_ginger_seamed": make_plush_velvet_mat(
            "Mat_PlushGingerSeamed", "#A44200", "#E07408",
            sheen_weight=0.62, sheen_roughness=0.31, roughness=0.89,
            bump_strength=0.35, use_seams=True, thread_hex="#5A2200", stitch_freq=92.0,
        ),
        "plush_ginger": make_plush_velvet_mat(
            "Mat_PlushGinger", "#A44200", "#E07408",
            sheen_weight=0.62, sheen_roughness=0.31, roughness=0.89,
            bump_strength=0.34, use_seams=False,
        ),
        "plush_cream_seamed": make_plush_velvet_mat(
            "Mat_PlushCreamSeamed", "#E4CAA6", "#F7E6CC",
            sheen_weight=0.64, sheen_roughness=0.46, roughness=0.89,
            bump_strength=0.32, use_seams=True, thread_hex="#A88864", stitch_freq=85.0,
        ),
        "plush_ear_inner": make_plush_velvet_mat(
            "Mat_PlushEarInner", "#E4C39C", "#F6E2C6",
            sheen_weight=0.62, sheen_roughness=0.46, roughness=0.90,
            bump_strength=0.30, use_seams=True, thread_hex="#9A6A42", stitch_freq=98.0,
        ),
        "plush_pompom": make_plush_velvet_mat(
            "Mat_PlushPompom", "#562002", "#B8560C",
            sheen_weight=0.74, sheen_roughness=0.34, roughness=0.91,
            bump_strength=0.52, use_seams=False, pile_scale=195.0,
        ),
        "plush_tail": make_tail_plush_mat(),
        "bead_eye": make_bead_eye_mat(),
        "eye_socket": make_eye_socket_ring_mat(),
        "emb_nose": make_embroidery_mat("Mat_EmbNose", "#2A120A", "#8A5B44", thread_dir="Z", roughness=0.36),
        "emb_smile": make_embroidery_mat("Mat_EmbSmile", "#1F0D07", "#6B4434", thread_dir="X", roughness=0.44),
        # AgX-calibrated rich saturated X5-green knit (renders ~#3FA535) + crisp X5 lime cords (~#B6F23A)
        "knit_green": make_knit_sweatshirt_mat("Mat_KnitGreen", "#116908", "#3AA62A", weave_scale=102.0, bump_strength=0.44),
        "knit_rib": make_knit_sweatshirt_mat("Mat_KnitRib", "#0A4D04", "#2B881E", weave_scale=125.0, bump_strength=0.38),
        "knit_cord": make_knit_sweatshirt_mat("Mat_KnitCord", "#8EE00A", "#CEFF40", weave_scale=165.0, bump_strength=0.32),
        "felt_heart": make_plush_velvet_mat(
            "Mat_FeltHeart", "#C92D24", "#FF7F6B",
            sheen_weight=0.62, sheen_roughness=0.52, roughness=0.90,
            bump_strength=0.36, use_seams=False, pile_scale=290.0,
        ),
        "felt_white": make_embroidery_mat("Mat_FeltWhite", "#F2E6D6", "#FFFFFF", thread_dir="Y", roughness=0.44),
        "studio": make_seamless_studio_mat(),
    }


# ---------------------------------------------------------------------------
# Mesh Construction Utilities
# ---------------------------------------------------------------------------
def build_mesh_obj(name, bm, mat, col, parent=None, subsurf=1):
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


def add_ellipsoid(bm, center, radii, rot=(0, 0, 0), u_segs=28, v_segs=18):
    cx, cy, cz = center
    rx, ry, rz = radii
    rot_m = Euler(rot, "XYZ").to_matrix()
    c_vec = Vector((cx, cy, cz))
    v_south = bm.verts.new(c_vec + rot_m @ Vector((0.0, 0.0, -rz)))
    v_north = bm.verts.new(c_vec + rot_m @ Vector((0.0, 0.0, rz)))
    rings = []
    for iv in range(1, v_segs):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            local = Vector((math.cos(th) * cp * rx, math.sin(th) * cp * ry, sp * rz))
            row.append(bm.verts.new(c_vec + rot_m @ local))
        rings.append(row)
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((v_south, rings[0][iun], rings[0][iu]))
    for iv in range(len(rings) - 1):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((rings[-1][iu], rings[-1][iun], v_north))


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
        c0 = bm.verts.new(vecs[0] - tan0 * (min(radii_xy[0]) * 0.42))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c0, rings[0][sn], rings[0][s]))
    if not closed_loop and cap_end:
        tan1 = (vecs[-1] - vecs[-2]).normalized()
        c1 = bm.verts.new(vecs[-1] + tan1 * (min(radii_xy[-1]) * 0.42))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c1, rings[-1][s], rings[-1][sn]))


def add_ribbed_cuff(bm, center, axis_dir, radius_inner, length, ribs=22, rib_depth=0.0048):
    axis = Vector(axis_dir).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.85 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    segs = ribs * 2
    steps = 6
    rings = []
    for k in range(steps + 1):
        t = (k / steps) - 0.5
        profile = 1.0 - 0.08 * (2.0 * t) ** 2
        row = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            rib = rib_depth if (s % 2 == 0) else -rib_depth * 0.62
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
# PLUSH SQUIRREL BUILDER (Direction D: Head + Waist-Up Torso)
# ---------------------------------------------------------------------------
def build_plush_head(root, col, mats):
    """Supremely smooth, huggable chubby-oval stuffed-velvet squirrel head:
    - Smooth continuous rounded cheeks (zero hexagonal/angular cheek corners!)
    - Short rounded plush muzzle pad with clean stitched seam
    - Soft needle-sculpted eye sockets for medium glossy glass bead eyes
    - Crisp sagittal crown seam + side cheek gusset seams"""
    bm = bmesh.new()
    uv_seam = bm.loops.layers.uv.new("UV_Seam")
    uv_mask = bm.loops.layers.uv.new("UV_Mask")

    hc = Vector((0.0, 0.0, 0.542))
    # Head width ~0.496 -> 1/6 = 0.0826 -> bead eye diameter 0.072 (radius 0.036) is strictly <= 1/6!
    eye_l = Vector((0.084, -0.205, 0.526))
    eye_r = Vector((-0.084, -0.205, 0.526))

    u_segs, v_segs = 96, 62
    rings = []
    vert_seam = {}
    vert_mask = {}

    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)

        # Smooth, broad, continuous baby-plush cheek fullness (wide gaussian = zero sharp side corner!)
        cheek_w = 1.0 + 0.085 * math.exp(-((sp + 0.22) / 0.48) ** 2)
        crown_soft = 1.0 - 0.035 * max(0.0, sp) ** 1.8
        rx = 0.232 * cheek_w * crown_soft
        ry = 0.214 * (1.0 + 0.040 * math.exp(-((sp + 0.20) / 0.45) ** 2))
        rz = 0.208

        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            front = max(0.0, -s_th)

            # Broad, silky-smooth chubby cheeks (gentle forward pillow puff, zero sharp corner!)
            cheek_lobe = (front ** 1.5) * math.exp(-((sp + 0.26) / 0.36) ** 2) * math.exp(-((abs(c_th) - 0.46) / 0.42) ** 2)
            pt.y -= 0.017 * cheek_lobe
            pt.x += (0.006 if c_th >= 0 else -0.006) * cheek_lobe

            # Short, round, pillowy plush snout pad
            snout_mask = (front ** 2.2) * math.exp(-((sp + 0.22) / 0.26) ** 2) * math.exp(-(c_th / 0.44) ** 2)
            pt.y -= 0.034 * snout_mask
            pt.z -= 0.003 * snout_mask

            # Soft rounded forehead fullness
            forehead_puff = (front ** 1.8) * math.exp(-((sp - 0.36) / 0.38) ** 2) * math.exp(-(c_th / 0.68) ** 2)
            pt.y -= 0.008 * forehead_puff

            # Needle-sculpted plush eye sockets (sized smoothly for +10% bead eyes!)
            for ec in (eye_l, eye_r):
                d_eye = (pt - ec).length
                if d_eye < 0.076:
                    recess = 0.025 * math.exp(-((d_eye / 0.040) ** 2.4))
                    soft_rim = 0.0038 * math.exp(-(((d_eye - 0.049) / 0.014) ** 2))
                    out_dir = (pt - hc).normalized()
                    pt += out_dir * (soft_rim - recess)

            # Gentle dimple along the stitched smile path so embroidery thread nestles into plush
            if pt.y < -0.15 and abs(pt.x) < 0.056 and 0.435 < pt.z < 0.510:
                d_phil = math.hypot(pt.x, max(0.0, pt.z - 0.492) + max(0.0, 0.471 - pt.z))
                ax = abs(pt.x)
                smile_z = 0.471 - 0.010 * math.sin(min(1.0, ax / 0.038) * math.pi) + 0.004 * (ax / 0.038) ** 2
                d_smile = abs(pt.z - smile_z) if ax < 0.042 else 1.0
                d_m = min(d_phil, d_smile)
                if d_m < 0.013:
                    pt += (pt - hc).normalized() * (-0.0030 * math.exp(-((d_m / 0.0055) ** 2)))

            # --- Plush Panel Seams (clean, deliberate, zero cheek pinch!) ---
            # 1) Sagittal crown seam running neatly down forehead center to just above brow & over crown/back
            if pt.z > 0.562 or pt.y > 0.02:
                d_sag = abs(pt.x)
                u_sag = math.atan2(pt.z - hc.z, pt.y) * 0.22
                # Smooth fade-out right above eye line so it doesn't slice between the eyes
                fore_fade = smoothstep(0.575, 0.635, pt.z) if pt.y < -0.05 else 1.0
                d_sag = d_sag / max(0.04, fore_fade) if fore_fade < 0.99 else d_sag
            else:
                d_sag = 1.0
                u_sag = 0.0

            # 2) Side plush gusset seams curving smoothly from ear bases down outer cheeks
            gusset_y = -0.012 + 0.065 * ((pt.z - hc.z) / 0.22) ** 2
            d_gus = abs(pt.y - gusset_y) if abs(pt.x) > 0.12 else 1.0
            u_gus = (pt.z - hc.z) * 1.15

            # Soft cream lower muzzle plush mask (smooth feather — NO hard geometric pinch!)
            mz_x = pt.x / 0.128
            mz_z = (pt.z - 0.446) / 0.084
            mz_r = math.sqrt(mz_x * mz_x + mz_z * mz_z)
            muzzle_front = smoothstep(-0.075, -0.170, pt.y)
            cream_mask = (1.0 - smoothstep(0.80, 1.06, mz_r)) * muzzle_front

            d_min, u_min = (d_sag, u_sag) if d_sag <= d_gus else (d_gus, u_gus)

            # Subtle physical stuffing tuck along crown & side gusset seams
            if d_min < 0.011:
                tuck = 0.0022 * math.exp(-((d_min / 0.0046) ** 2))
                pt -= (pt - hc).normalized() * tuck

            # Soft rosy plush cheek blush (localized gently on plump front cheeks below outer eye corners!)
            blush_l = math.exp(-(((pt.x - 0.130) / 0.048) ** 2 + ((pt.z - 0.480) / 0.030) ** 2)) * muzzle_front
            blush_r = math.exp(-(((pt.x + 0.130) / 0.048) ** 2 + ((pt.z - 0.480) / 0.030) ** 2)) * muzzle_front
            blush_val = min(1.0, blush_l + blush_r)

            v = bm.verts.new(pt)
            vert_seam[v] = (min(1.0, d_min), u_min)
            vert_mask[v] = (cream_mask, blush_val)
            row.append(v)
        rings.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                f = bm.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                f = bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                f = bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))
            for loop in f.loops:
                loop[uv_seam].uv = vert_seam[loop.vert]
                loop[uv_mask].uv = vert_mask[loop.vert]

    build_mesh_obj("SQD_Head", bm, mats["plush_head"], col, parent=root, subsurf=1)

    # --- Glossy Black Safety-Bead Eyes (+10% larger vs v1, seated snugly in sockets) ---
    bm_eyes = bmesh.new()
    bm_rings = bmesh.new()
    for sx in (-1.0, 1.0):
        ec = Vector((sx * 0.084, -0.204, 0.526))
        # +10% larger vs v1 (0.0382 -> 0.0420, 0.0408 -> 0.0448)
        add_ellipsoid(
            bm_eyes, ec, (0.0420, 0.0358, 0.0448),
            rot=(0.04, 0.0, sx * 0.24), u_segs=36, v_segs=24,
        )
        add_ellipsoid(
            bm_rings, (ec.x, ec.y + 0.008, ec.z), (0.0456, 0.028, 0.0482),
            rot=(0.04, 0.0, sx * 0.24), u_segs=28, v_segs=18,
        )
    build_mesh_obj("SQD_BeadEyes", bm_eyes, mats["bead_eye"], col, parent=root, subsurf=1)
    build_mesh_obj("SQD_EyeSocketRings", bm_rings, mats["eye_socket"], col, parent=root, subsurf=1)

    # --- Small Embroidered Plush Nose (puffed satin-stitch cocoa rounded inverted triangle) ---
    bm_nose = bmesh.new()
    n_z = 0.491
    n_y = -0.246
    add_tube(
        bm_nose,
        [(-0.016, n_y + 0.005, n_z + 0.005), (0.0, n_y - 0.002, n_z + 0.006), (0.016, n_y + 0.005, n_z + 0.005)],
        [(0.009, 0.007), (0.012, 0.009), (0.009, 0.007)],
        segs=18,
    )
    add_ellipsoid(bm_nose, (0.0, n_y - 0.001, n_z - 0.002), (0.0185, 0.0105, 0.0115), rot=(0.18, 0.0, 0.0), u_segs=22, v_segs=14)
    add_ellipsoid(bm_nose, (0.0, n_y + 0.001, n_z - 0.008), (0.0105, 0.0080, 0.0075), u_segs=16, v_segs=10)
    build_mesh_obj("SQD_EmbroideredNose", bm_nose, mats["emb_nose"], col, parent=root, subsurf=1)

    # --- Stitched Embroidery Smile ("улыбка-строчка") ---
    bm_smile = bmesh.new()
    add_tube(
        bm_smile,
        [(0.0, -0.244, 0.483), (0.0, -0.247, 0.475), (0.0, -0.245, 0.467)],
        [(0.0026, 0.0022), (0.0028, 0.0024), (0.0026, 0.0022)],
        segs=10,
    )
    for sx in (-1.0, 1.0):
        s_pts = [
            (0.0, -0.245, 0.467),
            (sx * 0.011, -0.244, 0.461),
            (sx * 0.023, -0.240, 0.460),
            (sx * 0.034, -0.234, 0.465),
            (sx * 0.041, -0.229, 0.471),
        ]
        s_rads = [(0.0024, 0.0021), (0.0029, 0.0025), (0.0029, 0.0025), (0.0026, 0.0022), (0.0020, 0.0018)]
        add_tube(bm_smile, s_pts, s_rads, segs=10)
    build_mesh_obj("SQD_StitchedSmile", bm_smile, mats["emb_smile"], col, parent=root, subsurf=1)


def build_plush_ears_and_pompoms(root, col, mats):
    """Plump rounded stuffed plush squirrel ears with crisp stitched seams,
    warm cream inner ear patches, and soft velvety pom-pom ear tips (NOT lumpy clusters!)."""
    bm_ears = bmesh.new()
    uv_seam_e = bm_ears.loops.layers.uv.new("UV_Seam")

    bm_inner = bmesh.new()
    uv_seam_in = bm_inner.loops.layers.uv.new("UV_Seam")

    bm_pom = bmesh.new()

    for sx in (-1.0, 1.0):
        ear_pivot = Vector((sx * 0.146, 0.004, 0.692))
        ear_rot = Euler((0.05, sx * 0.25, -sx * 0.14), "XYZ").to_matrix()

        # Softly rounded, plump stuffed-oval squirrel ear (generous rounded top!)
        u_e, v_e = 40, 24
        erows = []
        vseam = {}
        for iv in range(v_e + 1):
            t = iv / v_e
            # Rounded full plush silhouette (stays generously round up to the pom-pom tip!)
            w_x = 0.073 * math.sin(t * math.pi * 0.80 + 0.32) * (1.0 - 0.08 * (t ** 2.2))
            d_y = 0.039 * math.sin(t * math.pi * 0.80 + 0.32) * (1.0 - 0.08 * t)
            z_l = t * 0.148 - 0.032
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                lx = ca * max(w_x, 0.010)
                ly = sa * max(d_y, 0.008)
                if sa < 0 and 0.16 < t < 0.84:
                    ly *= 0.84
                # Visible plush perimeter seam right along the ear outer rim
                d_edge = abs(sa) * max(d_y, 0.016) * 1.45
                u_edge = t * 0.22 + (0.0 if ca >= 0 else 0.5)
                if d_edge < 0.008 and t > 0.08:
                    tuck = 0.0018 * math.exp(-((d_edge / 0.004) ** 2))
                    lx *= (1.0 - tuck / max(0.02, abs(lx)))
                pt = ear_pivot + ear_rot @ Vector((lx, ly, z_l))
                v = bm_ears.verts.new(pt)
                vseam[v] = (min(1.0, d_edge), u_edge)
                row.append(v)
            erows.append(row)

        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                f = bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))
                for loop in f.loops:
                    loop[uv_seam_e].uv = vseam[loop.vert]
        top_pt = ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.126))
        vt = bm_ears.verts.new(top_pt)
        vseam[vt] = (0.0005, 0.24)
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            f = bm_ears.faces.new((vt, erows[-1][iu], erows[-1][iun]))
            for loop in f.loops:
                loop[uv_seam_e].uv = vseam[loop.vert]
        bot_pt = ear_pivot + ear_rot @ Vector((0.0, 0.0, -0.036))
        vb = bm_ears.verts.new(bot_pt)
        vseam[vb] = (1.0, 0.0)
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            f = bm_ears.faces.new((vb, erows[0][iun], erows[0][iu]))
            for loop in f.loops:
                loop[uv_seam_e].uv = vseam[loop.vert]

        # Soft cream inner ear plush patch with neat perimeter seam (tucked smoothly inside ear cup!)
        in_u, in_v = 30, 16
        irows = []
        ivseam = {}
        for iv in range(in_v + 1):
            t = iv / in_v
            w_x = 0.043 * math.sin(t * math.pi * 0.84 + 0.26)
            d_y = 0.015 * math.sin(t * math.pi * 0.84 + 0.26)
            z_l = 0.006 + t * 0.092
            row = []
            for iu in range(in_u):
                ang = (iu / in_u) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                lx = ca * max(w_x, 0.006)
                ly = -0.022 + sa * max(d_y, 0.005)
                # Seam right on the front visible perimeter of the stitched cream patch!
                d_edge = abs(sa + 0.25) * 0.016
                pt = ear_pivot + ear_rot @ Vector((lx, ly, z_l))
                v = bm_inner.verts.new(pt)
                ivseam[v] = (min(1.0, d_edge), t * 0.16)
                row.append(v)
            irows.append(row)
        for iv in range(in_v):
            for iu in range(in_u):
                iun = (iu + 1) % in_u
                f = bm_inner.faces.new((irows[iv][iu], irows[iv][iun], irows[iv + 1][iun], irows[iv + 1][iu]))
                for loop in f.loops:
                    loop[uv_seam_in].uv = ivseam[loop.vert]
        vt_in = bm_inner.verts.new(ear_pivot + ear_rot @ Vector((0.0, -0.022, 0.104)))
        vb_in = bm_inner.verts.new(ear_pivot + ear_rot @ Vector((0.0, -0.022, 0.002)))
        ivseam[vt_in] = (0.001, 0.16)
        ivseam[vb_in] = (0.001, 0.0)
        for iu in range(in_u):
            iun = (iu + 1) % in_u
            ft = bm_inner.faces.new((vt_in, irows[-1][iu], irows[-1][iun]))
            fb = bm_inner.faces.new((vb_in, irows[0][iun], irows[0][iu]))
            for f in (ft, fb):
                for loop in f.loops:
                    loop[uv_seam_in].uv = ivseam[loop.vert]

        # Soft Round Velour Pom-Pom Ear Tuft ("кисточка-помпон"):
        # Round, plush, fluffy velour pom-pom ball nestled snugly right on the rounded ear tip!
        pom_c = ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.130))
        pu, pv = 32, 22
        v_ps = bm_pom.verts.new(pom_c + ear_rot @ Vector((0.0, 0.0, -0.029)))
        v_pn = bm_pom.verts.new(pom_c + ear_rot @ Vector((0.0, 0.0, 0.030)))
        prows = []
        for iv in range(1, pv):
            vf = iv / pv
            phi = -math.pi * 0.5 + vf * math.pi
            cp, sp = math.cos(phi), math.sin(phi)
            row = []
            for iu in range(pu):
                th = (iu / pu) * 2.0 * math.pi
                puff = 1.0 + 0.042 * math.sin(th * 6.0 + sp * 3.5) * cp + 0.028 * math.cos(th * 8.0 - sp * 4.0) * cp
                rx = 0.032 * puff
                ry = 0.030 * puff
                rz = 0.0295 * puff
                local = Vector((math.cos(th) * cp * rx, math.sin(th) * cp * ry, sp * rz))
                row.append(bm_pom.verts.new(pom_c + ear_rot @ local))
            prows.append(row)
        for iu in range(pu):
            iun = (iu + 1) % pu
            bm_pom.faces.new((v_ps, prows[0][iun], prows[0][iu]))
        for iv in range(len(prows) - 1):
            for iu in range(pu):
                iun = (iu + 1) % pu
                bm_pom.faces.new((prows[iv][iu], prows[iv][iun], prows[iv + 1][iun], prows[iv + 1][iu]))
        for iu in range(pu):
            iun = (iu + 1) % pu
            bm_pom.faces.new((prows[-1][iu], prows[-1][iun], v_pn))

    build_mesh_obj("SQD_Ears", bm_ears, mats["plush_ginger_seamed"], col, parent=root, subsurf=1)
    build_mesh_obj("SQD_EarsInner", bm_inner, mats["plush_ear_inner"], col, parent=root, subsurf=1)
    build_mesh_obj("SQD_EarPompoms", bm_pom, mats["plush_pompom"], col, parent=root, subsurf=1)


def build_plush_torso_and_hoodie(root, col, mats):
    """Waist-up cozy plush torso (z=0.00..0.35):
    - Weighted flat-bottomed plump cream plush belly resting solidly on z=0.002 (ZERO dark floor gap!)
    - Tailored cozy X5-green knitted hoodie slightly parted down center front to reveal cream plush belly
    - Sculpted ribbed hem, ribbed front plackets, draped cozy hood tucked right under cheeks (ZERO neck!)
    - Soft forward-curved knit sleeves, sculpted ribbed cuffs, and warm huggable plush mitten-paws."""

    # 1. Plump Weighted Cream Plush Belly (sits flush and solid at z=0.002 with zero hollow gap!)
    bm_belly = bmesh.new()
    uv_seam_b = bm_belly.loops.layers.uv.new("UV_Seam")
    b_u, b_v = 44, 26
    brows = []
    bseam = {}
    for iv in range(b_v + 1):
        t = iv / b_v
        # Flat-bottomed beanbag-plush profile: z from 0.002 to 0.352
        if t < 0.14:
            sub = t / 0.14
            z = 0.002 + 0.022 * sub
            rad_scale = 0.72 + 0.28 * math.sin(sub * math.pi * 0.5)
        else:
            sub = (t - 0.14) / 0.86
            phi = -0.35 + sub * (math.pi * 0.5 + 0.35)
            z = 0.024 + 0.328 * ((math.sin(phi) + math.sin(0.35)) / (1.0 + math.sin(0.35)))
            rad_scale = math.cos(max(0.0, phi - 0.10)) ** 0.72

        rx = 0.168 * rad_scale
        ry = 0.156 * rad_scale
        row = []
        for iu in range(b_u):
            th = (iu / b_u) * 2.0 * math.pi
            pt = Vector((math.cos(th) * rx, -0.008 + math.sin(th) * ry, z))
            d_s = abs(pt.x) if pt.y < 0.0 else 1.0
            u_s = pt.z * 1.0
            if d_s < 0.008 and t > 0.10:
                pt.y += 0.0018 * math.exp(-((d_s / 0.004) ** 2))
            v = bm_belly.verts.new(pt)
            bseam[v] = (min(1.0, d_s), u_s)
            row.append(v)
        brows.append(row)
    for iv in range(b_v):
        for iu in range(b_u):
            iun = (iu + 1) % b_u
            f = bm_belly.faces.new((brows[iv][iu], brows[iv][iun], brows[iv + 1][iun], brows[iv + 1][iu]))
            for loop in f.loops:
                loop[uv_seam_b].uv = bseam[loop.vert]
    cb = bm_belly.verts.new((0.0, -0.008, 0.001))
    ct = bm_belly.verts.new((0.0, -0.008, 0.354))
    bseam[cb] = (1.0, 0.0)
    bseam[ct] = (1.0, 0.35)
    for iu in range(b_u):
        iun = (iu + 1) % b_u
        f0 = bm_belly.faces.new((cb, brows[0][iun], brows[0][iu]))
        f1 = bm_belly.faces.new((ct, brows[-1][iu], brows[-1][iun]))
        for f in (f0, f1):
            for loop in f.loops:
                loop[uv_seam_b].uv = bseam[loop.vert]
    build_mesh_obj("SQD_CreamBelly", bm_belly, mats["plush_cream_seamed"], col, parent=root, subsurf=1)

    # 2. Tailored Cozy X5-Green Knit Hoodie Shell (refined narrower front reveal ~40 deg total!)
    bm_hoodie = bmesh.new()
    z_steps, a_steps = 22, 48
    thickness = 0.017
    gap_half = math.radians(20.0)  # Cozy ~40 deg reveal of plump cream belly!

    outer_rings = []
    inner_rings = []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = 0.036 + t * 0.304
        if t < 0.18:
            sub = t / 0.18
            prof = 0.96 + 0.07 * math.sin(sub * math.pi * 0.5)
        elif t < 0.70:
            sub = (t - 0.18) / 0.52
            prof = 1.03 + 0.03 * math.sin(sub * math.pi)
        else:
            sub = (t - 0.70) / 0.30
            prof = 1.03 - 0.21 * (sub * sub)

        local_gap = gap_half * (0.85 + 0.26 * t)
        a0 = -math.pi * 0.5 + local_gap
        a1 = 1.5 * math.pi - local_gap

        rx_o = 0.184 * prof
        ry_o = 0.166 * prof
        y_off = -0.008 * math.sin(t * math.pi)

        row_o, row_i = [], []
        for ia in range(a_steps + 1):
            u = ia / a_steps
            ang = a0 + u * (a1 - a0)
            ca, sa = math.cos(ang), math.sin(ang)
            row_o.append(bm_hoodie.verts.new((ca * rx_o, y_off + sa * ry_o, z)))
            row_i.append(bm_hoodie.verts.new((ca * (rx_o - thickness), y_off + sa * (ry_o - thickness), z)))
        outer_rings.append(row_o)
        inner_rings.append(row_i)

    for iz in range(z_steps):
        for ia in range(a_steps):
            bm_hoodie.faces.new((outer_rings[iz][ia], outer_rings[iz][ia + 1], outer_rings[iz + 1][ia + 1], outer_rings[iz + 1][ia]))
            bm_hoodie.faces.new((inner_rings[iz][ia + 1], inner_rings[iz][ia], inner_rings[iz + 1][ia], inner_rings[iz + 1][ia + 1]))
    for iz in range(z_steps):
        bm_hoodie.faces.new((inner_rings[iz][0], outer_rings[iz][0], outer_rings[iz + 1][0], inner_rings[iz + 1][0]))
        bm_hoodie.faces.new((outer_rings[iz][-1], inner_rings[iz][-1], inner_rings[iz + 1][-1], outer_rings[iz + 1][-1]))
    for ia in range(a_steps):
        bm_hoodie.faces.new((outer_rings[-1][ia], outer_rings[-1][ia + 1], inner_rings[-1][ia + 1], inner_rings[-1][ia]))
        bm_hoodie.faces.new((inner_rings[0][ia], inner_rings[0][ia + 1], outer_rings[0][ia + 1], outer_rings[0][ia]))
    build_mesh_obj("SQD_HoodieTorso", bm_hoodie, mats["knit_green"], col, parent=root, subsurf=1)

    # 3. Sculpted Ribbed Bottom Waist Hem + Ribbed Front Plackets
    bm_hem = bmesh.new()
    rib_count = 60
    hem_steps = 5
    h_rings, h_in_rings = [], []
    for iz in range(hem_steps + 1):
        t = iz / hem_steps
        z = 0.002 + t * 0.044
        bulge = 1.0 + 0.03 * math.sin(t * math.pi)
        local_gap = gap_half * 0.85
        a0 = -math.pi * 0.5 + local_gap
        a1 = 1.5 * math.pi - local_gap
        ro, ri = [], []
        for ir in range(rib_count + 1):
            u = ir / rib_count
            ang = a0 + u * (a1 - a0)
            rib = 0.0044 if (ir % 2 == 0) else -0.0030
            ro.append(bm_hem.verts.new((math.cos(ang) * (0.178 + rib) * bulge, -0.006 + math.sin(ang) * (0.160 + rib) * bulge, z)))
            ri.append(bm_hem.verts.new((math.cos(ang) * 0.150, -0.006 + math.sin(ang) * 0.136, z)))
        h_rings.append(ro)
        h_in_rings.append(ri)
    for iz in range(hem_steps):
        for ir in range(rib_count):
            bm_hem.faces.new((h_rings[iz][ir], h_rings[iz][ir + 1], h_rings[iz + 1][ir + 1], h_rings[iz + 1][ir]))
            bm_hem.faces.new((h_in_rings[iz][ir + 1], h_in_rings[iz][ir], h_in_rings[iz + 1][ir], h_in_rings[iz + 1][ir + 1]))
    for ir in range(rib_count):
        bm_hem.faces.new((h_rings[-1][ir], h_rings[-1][ir + 1], h_in_rings[-1][ir + 1], h_in_rings[-1][ir]))
        bm_hem.faces.new((h_in_rings[0][ir], h_in_rings[0][ir + 1], h_rings[0][ir + 1], h_rings[0][ir]))
    for iz in range(hem_steps):
        bm_hem.faces.new((h_in_rings[iz][0], h_rings[iz][0], h_rings[iz + 1][0], h_in_rings[iz + 1][0]))
        bm_hem.faces.new((h_rings[iz][-1], h_in_rings[iz][-1], h_in_rings[iz + 1][-1], h_rings[iz + 1][-1]))

    for sx in (-1.0, 1.0):
        p_pts, p_rads = [], []
        for k in range(10):
            t = k / 9.0
            z = 0.022 + t * 0.316
            local_gap = gap_half * (0.85 + 0.26 * t)
            ang = (-math.pi * 0.5 + local_gap) if sx > 0 else (-math.pi * 0.5 - local_gap)
            prof = 0.96 + 0.07 * math.sin(min(1.0, t / 0.18) * math.pi * 0.5) if t < 0.18 else (
                1.03 + 0.03 * math.sin(((t - 0.18) / 0.52) * math.pi) if t < 0.70 else 1.03 - 0.21 * (((t - 0.70) / 0.30) ** 2)
            )
            rx = 0.176 * prof
            ry = 0.160 * prof
            y_off = -0.008 * math.sin(t * math.pi)
            p_pts.append((math.cos(ang) * rx, y_off + math.sin(ang) * ry, z))
            p_rads.append((0.0135, 0.0120))
        add_tube(bm_hem, p_pts, p_rads, segs=14)
    build_mesh_obj("SQD_HoodieRibHem", bm_hem, mats["knit_rib"], col, parent=root, subsurf=1)

    # 4. Cozy Draped Plush Knit Hood Collar (tucked snugly under cheeks -> ZERO neck gap!)
    bm_hood = bmesh.new()
    h_pts, h_rads = [], []
    n_h = 28
    for k in range(n_h):
        u = k / (n_h - 1)
        ang = math.radians(-68.0) + u * math.radians(316.0)
        ca, sa = math.cos(ang), math.sin(ang)
        rx = 0.154 + 0.026 * max(0.0, sa)
        ry = 0.150 + 0.032 * max(0.0, sa)
        z = 0.338 + 0.016 * max(0.0, sa) - 0.010 * max(0.0, -sa)
        h_pts.append((ca * rx, sa * ry, z))
        tr = 0.034 + 0.015 * max(0.0, sa)
        h_rads.append((tr, tr * 0.85))
    add_tube(bm_hood, h_pts, h_rads, segs=20, cap_start=True, cap_end=True)
    add_ellipsoid(bm_hood, (0.0, 0.158, 0.298), (0.144, 0.068, 0.088), rot=(0.24, 0.0, 0.0), u_segs=26, v_segs=16)
    build_mesh_obj("SQD_HoodCollar", bm_hood, mats["knit_green"], col, parent=root, subsurf=1)

    # 5. Soft Knitted Cream Drawstrings with Plush Knotted Ends
    bm_cord = bmesh.new()
    for sx in (-1.0, 1.0):
        pts = [
            (sx * 0.068, -0.145, 0.330),
            (sx * 0.076, -0.168, 0.282),
            (sx * 0.080, -0.177, 0.228),
            (sx * 0.077, -0.175, 0.188),
        ]
        add_tube(bm_cord, pts, [(0.0072, 0.0072)] * 4, segs=12)
        add_ellipsoid(bm_cord, (sx * 0.077, -0.175, 0.180), (0.0112, 0.0108, 0.0132), u_segs=14, v_segs=10)
    build_mesh_obj("SQD_Drawstrings", bm_cord, mats["knit_cord"], col, parent=root, subsurf=1)

    # 6. Cozy Forward-Curved Knit Sleeves, Sculpted Ribbed Cuffs & Plush Mitten-Paws
    for side, sx in (("L", 1.0), ("R", -1.0)):
        bm_sl = bmesh.new()
        # Gently curved forward & slightly inward (huggable natural plush posture, NOT rigid stick arms!)
        s_pts = [
            (sx * 0.144, -0.004, 0.282),
            (sx * 0.208, -0.022, 0.228),
            (sx * 0.238, -0.062, 0.162),
            (sx * 0.224, -0.105, 0.114),
        ]
        s_rads = [(0.072, 0.068), (0.066, 0.064), (0.058, 0.056), (0.052, 0.050)]
        add_tube(bm_sl, s_pts, s_rads, segs=24)
        build_mesh_obj(f"SQD_Sleeve_{side}", bm_sl, mats["knit_green"], col, parent=root, subsurf=1)

        bm_cf = bmesh.new()
        cuff_dir = (Vector(s_pts[-1]) - Vector(s_pts[-2])).normalized()
        cuff_center = Vector(s_pts[-1]) + cuff_dir * 0.012
        add_ribbed_cuff(bm_cf, cuff_center, cuff_dir, 0.050, 0.044, ribs=22, rib_depth=0.0048)
        build_mesh_obj(f"SQD_Cuff_{side}", bm_cf, mats["knit_rib"], col, parent=root, subsurf=1)

        # Warm plump plush mitten-paw resting gently forward
        bm_paw = bmesh.new()
        paw_c = cuff_center + cuff_dir * 0.052
        add_ellipsoid(bm_paw, paw_c, (0.043, 0.041, 0.047), rot=(0.42, sx * 0.18, -sx * 0.30), u_segs=24, v_segs=16)
        thumb_c = paw_c + Vector((-sx * 0.030, -0.014, 0.015))
        add_ellipsoid(bm_paw, thumb_c, (0.0185, 0.0175, 0.0215), rot=(0.30, -sx * 0.35, 0.0), u_segs=16, v_segs=12)
        build_mesh_obj(f"SQD_MittenPaw_{side}", bm_paw, mats["plush_ginger"], col, parent=root, subsurf=1)

    # 7. Stitched Felt Coral Heart + Embroidered "5" Patch on Left Chest
    cx, cy, cz = 0.124, -0.152, 0.242
    bm_heart = bmesh.new()
    steps = 36
    layers = [(-0.15, 0.58), (-0.08, 0.90), (0.0, 1.00), (0.08, 0.90), (0.15, 0.58)]
    sc = 0.034
    rot_h = Euler((0.08, 0.0, 0.48), "XYZ").to_matrix()
    hrings = []
    for dy, k in layers:
        ring = []
        for i in range(steps):
            t = (i / steps) * 2.0 * math.pi
            hx = 16.0 * (math.sin(t) ** 3) / 17.0
            hz = (13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)) / 17.0
            local = Vector((hx * sc * k, dy * sc, hz * sc * k))
            ring.append(bm_heart.verts.new(Vector((cx, cy, cz)) + rot_h @ local))
        hrings.append(ring)
    for li in range(len(hrings) - 1):
        for i in range(steps):
            inext = (i + 1) % steps
            bm_heart.faces.new((hrings[li][i], hrings[li][inext], hrings[li + 1][inext], hrings[li + 1][i]))
    cb = bm_heart.verts.new(Vector((cx, cy, cz)) + rot_h @ Vector((0, -0.18 * sc, 0.04 * sc)))
    cf = bm_heart.verts.new(Vector((cx, cy, cz)) + rot_h @ Vector((0, 0.18 * sc, 0.04 * sc)))
    for i in range(steps):
        inext = (i + 1) % steps
        bm_heart.faces.new((cb, hrings[0][inext], hrings[0][i]))
        bm_heart.faces.new((cf, hrings[-1][i], hrings[-1][inext]))
    build_mesh_obj("SQD_FeltHeart", bm_heart, mats["felt_heart"], col, parent=root, subsurf=1)

    bm5 = bmesh.new()
    s5 = 0.0158
    rad5 = (0.0031, 0.0026)

    def hpt(lx, lz):
        return Vector((cx, cy, cz)) + rot_h @ Vector((lx * s5, -0.0074, lz * s5))

    add_tube(bm5, [hpt(0.55, 0.72), hpt(0.05, 0.72), hpt(-0.44, 0.72)], [rad5] * 3, segs=12)
    add_tube(bm5, [hpt(-0.44, 0.72), hpt(-0.44, 0.40), hpt(-0.44, 0.12)], [rad5] * 3, segs=12)
    add_ellipsoid(bm5, hpt(-0.44, 0.72), (0.0032, 0.0028, 0.0032), u_segs=10, v_segs=8)
    b_pts = [
        hpt(-0.44, 0.12), hpt(-0.04, 0.22), hpt(0.40, 0.10),
        hpt(0.54, -0.22), hpt(0.35, -0.58), hpt(-0.08, -0.72), hpt(-0.48, -0.56),
    ]
    add_tube(bm5, b_pts, [rad5] * len(b_pts), segs=12)
    build_mesh_obj("SQD_FeltFive", bm5, mats["felt_white"], col, parent=root, subsurf=0)


def build_plush_tail(root, col, mats):
    """Balanced, lush curled stuffed-velvet squirrel tail: rich warm ginger dominant
    (~75%) with a neat cream plush inner curl stripe and stitched spine seam."""
    bm = bmesh.new()
    uv_seam = bm.loops.layers.uv.new("UV_Seam")
    uv_mask = bm.loops.layers.uv.new("UV_Mask")

    spine = [
        (0.015, 0.135, 0.070),
        (0.095, 0.225, 0.138),
        (0.190, 0.270, 0.250),
        (0.246, 0.270, 0.395),
        (0.258, 0.238, 0.540),
        (0.230, 0.192, 0.665),
        (0.188, 0.158, 0.735),
    ]
    radii = [
        (0.056, 0.054),
        (0.084, 0.078),
        (0.108, 0.098),
        (0.120, 0.108),
        (0.124, 0.112),
        (0.108, 0.098),
        (0.072, 0.068),
    ]

    vecs = [Vector(p) for p in spine]
    n = len(vecs)
    segs = 36
    rings = []
    vseam = {}
    vmask = {}
    prev_nrm = None

    for i in range(n):
        if i == 0:
            tan = (vecs[1] - vecs[0]).normalized()
        elif i == n - 1:
            tan = (vecs[-1] - vecs[-2]).normalized()
        else:
            tan = (vecs[i + 1] - vecs[i - 1]).normalized()
        if prev_nrm is None:
            ref = Vector((1, 0, 0))
            nrm = tan.cross(ref).normalized()
        else:
            nrm = prev_nrm - tan * prev_nrm.dot(tan)
            nrm.normalize()
        binrm = tan.cross(nrm).normalized()
        prev_nrm = nrm

        rx, ry = radii[i]
        t_len = i / (n - 1)
        row = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            pt = vecs[i] + nrm * (ca * rx) + binrm * (sa * ry)

            # Narrower cream inner curl accent so rich warm ginger dominates the tail!
            cream_val = smoothstep(0.55, 0.88, -ca) * smoothstep(0.10, 0.28, t_len) * (1.0 - smoothstep(0.80, 0.98, t_len))

            # Visible plush seam along the outer ginger spine
            d_outer = abs(sa) * ry * 1.15 if ca > 0.25 else 1.0
            d_seam = d_outer
            if d_seam < 0.009:
                tuck = 0.0022 * math.exp(-((d_seam / 0.0045) ** 2))
                pt -= (nrm * ca + binrm * sa) * tuck

            v = bm.verts.new(pt)
            vseam[v] = (min(1.0, d_seam), t_len * 0.80)
            vmask[v] = (cream_val, 0.0)
            row.append(v)
        rings.append(row)

    for i in range(n - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            for loop in f.loops:
                loop[uv_seam].uv = vseam[loop.vert]
                loop[uv_mask].uv = vmask[loop.vert]

    tan0 = (vecs[1] - vecs[0]).normalized()
    c0 = bm.verts.new(vecs[0] - tan0 * 0.028)
    vseam[c0] = (1.0, 0.0)
    vmask[c0] = (0.0, 0.0)
    tan1 = (vecs[-1] - vecs[-2]).normalized()
    c1 = bm.verts.new(vecs[-1] + tan1 * 0.048)
    vseam[c1] = (0.001, 0.85)
    vmask[c1] = (0.0, 0.0)
    for s in range(segs):
        sn = (s + 1) % segs
        f0 = bm.faces.new((c0, rings[0][sn], rings[0][s]))
        f1 = bm.faces.new((c1, rings[-1][s], rings[-1][sn]))
        for f in (f0, f1):
            for loop in f.loops:
                loop[uv_seam].uv = vseam[loop.vert]
                loop[uv_mask].uv = vmask[loop.vert]

    build_mesh_obj("SQD_PlushTail", bm, mats["plush_tail"], col, parent=root, subsurf=2)


def build_squirrel_d(col, mats):
    root = bpy.data.objects.new("Squirrel_D_Root", None)
    col.objects.link(root)

    build_plush_torso_and_hoodie(root, col, mats)
    build_plush_head(root, col, mats)
    build_plush_ears_and_pompoms(root, col, mats)
    build_plush_tail(root, col, mats)
    return root


# ---------------------------------------------------------------------------
# Seamless Dark Graphite Cyclorama Stage, Lighting & Camera
# ---------------------------------------------------------------------------
def build_studio_stage(col_stage, mats):
    """Seamless L-curve dark graphite studio cyclorama (NO harsh horizon cut!)."""
    bm = bmesh.new()
    # Profile in (Y, Z): flat floor y=-2.5..0.55 -> smooth quarter-circle cove -> vertical wall y=1.85, z=1.3..3.8
    profile = []
    # Flat floor ahead & under character
    for y in (-2.5, -1.2, -0.2, 0.45):
        profile.append((y, 0.0))
    # Smooth curved studio cove (radius 1.15m)
    cove_r = 1.15
    cove_cy = 0.45
    cove_cz = cove_r
    cove_steps = 14
    for k in range(1, cove_steps + 1):
        ang = -math.pi * 0.5 + (k / cove_steps) * (math.pi * 0.5)
        profile.append((cove_cy + math.cos(ang) * cove_r, cove_cz + math.sin(ang) * cove_r))
    # Vertical backdrop wall up to z=3.6
    for z in (1.9, 2.8, 3.6):
        profile.append((cove_cy + cove_r, z))

    x_steps = 18
    grid = []
    for py, pz in profile:
        row = []
        for ix in range(x_steps + 1):
            u = (ix / x_steps) * 2.0 - 1.0
            x = u * 3.4
            row.append(bm.verts.new((x, py, pz)))
        grid.append(row)
    for ir in range(len(grid) - 1):
        for ix in range(x_steps):
            bm.faces.new((grid[ir][ix], grid[ir][ix + 1], grid[ir + 1][ix + 1], grid[ir + 1][ix]))

    build_mesh_obj("Studio_GraphiteCyclorama", bm, mats["studio"], col_stage, subsurf=1)


def setup_studio_lighting(col_lights):
    def add_area(name, loc, target, energy, sx, sy, color, spread=math.radians(95), glossy=True, diffuse=True, shape="RECTANGLE"):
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

    # 1. Warm soft 45-degree Key Softbox (sculptural falloff, peak AgX saturation, diffuse only for pure eye catchlights!)
    add_area(
        "LGT_WarmKey45", (-1.50, -1.60, 1.55), (0.0, 0.0, 0.44),
        energy=78.0, sx=1.25, sy=1.45, color=(1.0, 0.92, 0.80),
        spread=math.radians(72), glossy=False, diffuse=True,
    )
    # 2a. Primary Clean Eye Catchlight Disk (classic 10-o'clock upper-left crisp glass-bead glint)
    add_area(
        "LGT_EyeCatchlight_Main", (-0.52, -2.10, 1.38), (0.0, -0.20, 0.52),
        energy=98.0, sx=0.30, sy=0.30, color=(1.0, 0.99, 0.96),
        spread=math.radians(72), glossy=True, diffuse=False, shape="DISK",
    )
    # 2b. Secondary Small Eye Catchlight Disk (delicate 4-o'clock lower-right twinkle visible in both front & 3/4!)
    add_area(
        "LGT_EyeCatchlight_Sub", (0.48, -2.08, 0.14), (0.0, -0.20, 0.52),
        energy=58.0, sx=0.15, sy=0.15, color=(1.0, 0.97, 0.92),
        spread=math.radians(70), glossy=True, diffuse=False, shape="DISK",
    )
    # 3. Gentle Neutral Soft Fill Light (NO blue cast on graphite!)
    add_area(
        "LGT_SoftFill", (1.95, -1.55, 1.00), (0.0, 0.0, 0.42),
        energy=26.0, sx=2.0, sy=1.8, color=(0.98, 0.95, 0.92),
        spread=math.radians(100), glossy=False, diffuse=True,
    )
    # 4. Crisp Thin Warm Rim Light (back-right narrow strip aimed at ears/head/tail, keeps floor dark!)
    add_area(
        "LGT_WarmThinRim_R", (1.22, 1.24, 1.34), (0.0, 0.0, 0.60),
        energy=195.0, sx=0.25, sy=1.40, color=(1.0, 0.84, 0.58),
        spread=math.radians(52), glossy=True, diffuse=True,
    )
    # 5. Thin Warm Back-Left Contour Rim (carves crisp golden rim along left ear, pom-pom & head!)
    add_area(
        "LGT_WarmThinRim_L", (-1.22, 1.24, 1.38), (0.0, 0.0, 0.62),
        energy=140.0, sx=0.25, sy=1.30, color=(1.0, 0.85, 0.60),
        spread=math.radians(52), glossy=True, diffuse=True,
    )
    # 6. Neutral Graphite Backdrop Center Glow (places backdrop center right at ~#1C1F22!)
    add_area(
        "LGT_BackdropVignette", (0.0, 0.55, 0.58), (0.0, 1.60, 0.56),
        energy=10.0, sx=0.72, sy=0.72, color=(0.96, 0.95, 0.94),
        spread=math.radians(56), glossy=False, diffuse=True, shape="DISK",
    )

    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("ArenaDWorld")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#0A0B0C")
    bg.inputs["Strength"].default_value = 0.08


def configure_cycles(samples=64, res_x=1280, res_y=1600):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.020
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

    # AgX Base Contrast (rich velvet warmth, zero Punchy neon clipping!)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Base Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.18


def add_portrait_camera(col_cams):
    cd = bpy.data.cameras.new("CAM_ArenaD")
    cd.lens = 85.0
    cd.sensor_width = 36.0
    co = bpy.data.objects.new("CAM_ArenaD", cd)
    col_cams.objects.link(co)
    # Generous framing so entire curled tail & ear pompoms breathe cleanly in both front and 3/4 views
    co.location = (0.04, -2.58, 0.50)
    target = Vector((0.038, 0.0, 0.44))
    co.rotation_euler = (target - co.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = co
    return co


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    parser.add_argument("--prefix", default="squirrel_d_v2")
    args = parser.parse_args(extra)

    os.makedirs(OUT_DIR, exist_ok=True)
    clear_scene()

    col_char = get_col("COL_SquirrelD")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    build_studio_stage(col_stage, mats)
    setup_studio_lighting(col_lights)
    root = build_squirrel_d(col_char, mats)
    add_portrait_camera(col_cams)
    configure_cycles(samples=args.samples, res_x=args.res_x, res_y=args.res_y)

    shots = [
        (f"{args.prefix}_front.png", 0.0),
        (f"{args.prefix}_34.png", -0.54),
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
