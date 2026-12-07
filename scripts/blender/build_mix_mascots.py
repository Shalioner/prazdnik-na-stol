"""X5 Charity (БФ «Выручаем») — Final Mix (D + C) Collectible Plush 3D Mascots.

Built 100% procedurally in Blender 5.3 (bpy + bmesh + Subdivision Surface + Cycles).
Zero third-party geometry or textures (all meshes & shaders generated from scratch).

Mix Style DNA (Direction D plush craft + Direction C volumetric studio lighting):
- From D: Tactile short-pile velour/plush fur (Principled Sheen 0.60-0.74 + dual-scale
  procedural noise bump, ZERO hair particles/strands, ZERO rubbery SSS/plastic),
  visible neat plush seams & running-stitch dashes (UV_Seam), soft cream muzzle &
  plush belly, medium glossy black glass bead eyes (each <= 1/6 head width) with
  dual catchlights, rounded ears with chestnut-ginger velour pom-poms, cozy mitten-paws.
- From C: High-contrast volumetric 3-point studio lighting (strong soft 45-deg Key
  octabox casting realistic soft head-to-collar shadows, ~34% broad Fill, crisp thin
  warm Rim contours along head/ears/tail/quills), warm friendly smile & neat button nose,
  lush sculpted two-tone curled squirrel tail, Filmic Medium Contrast color management
  so warm ginger (~#D9662A), X5-green (~#3FA535), lime (~#B6F23A), and cream (~#F6E3C8)
  stay pure, rich, and zero-salmon!
- Dark neutral graphite seamless cyclorama (~#1C1F22 center with soft radial vignette
  and subtle satin floor reflection), automatically hidden for transparent RGBA passes.
- Charity Emblem: stitched felt coral heart with crisp bold white "5" (ZERO apple/leaf!).

Modes:
  --mode step1_squirrel : full-body neutral front + 3/4 dark renders for Squirrel QA
  --mode step2_hedgehog : full-body neutral front + 3/4 dark renders for Hedgehog QA
  --mode full_squirrel  : full 20-frame dark + RGBA pack + .blend for Squirrel
  --mode full_hedgehog  : full 20-frame dark + RGBA pack + .blend for Hedgehog
  --mode full_all       : both characters full pack + .blend files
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
OUT_ROOT = os.path.join(REPO_ROOT, "art", "mascots", "vibe-v1", "final")


# ---------------------------------------------------------------------------
# Color & Scene Helpers
# ---------------------------------------------------------------------------
def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str) -> tuple:
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge0 == edge1:
        return 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for pool in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.curves,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.images,
    ):
        for item in list(pool):
            pool.remove(item)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def get_col(name: str):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


# ---------------------------------------------------------------------------
# Procedural Plush Velvet, Seam, Knit, Embroidery & Bead Eye Shaders
# ---------------------------------------------------------------------------
def _add_velvet_pile_bump(nt, tc_node, base_bump_strength=0.30, pile_scale=240.0, nap_scale=34.0):
    """Dual-scale tactile short-pile velour noise bump + brushed nap variation (zero hair strands)."""
    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.inputs["Scale"].default_value = pile_scale
    n_fine.inputs["Detail"].default_value = 5.5
    n_fine.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc_node.outputs["Object"], n_fine.inputs["Vector"])

    n_med = nt.nodes.new("ShaderNodeTexNoise")
    n_med.inputs["Scale"].default_value = pile_scale * 0.36
    n_med.inputs["Detail"].default_value = 3.5
    n_med.inputs["Roughness"].default_value = 0.60
    nt.links.new(tc_node.outputs["Object"], n_med.inputs["Vector"])

    n_nap = nt.nodes.new("ShaderNodeTexNoise")
    n_nap.inputs["Scale"].default_value = nap_scale
    n_nap.inputs["Detail"].default_value = 2.6
    n_nap.inputs["Roughness"].default_value = 0.52
    nt.links.new(tc_node.outputs["Object"], n_nap.inputs["Vector"])

    mix_h = nt.nodes.new("ShaderNodeMix")
    mix_h.data_type = "FLOAT"
    mix_h.inputs["Factor"].default_value = 0.32
    nt.links.new(n_fine.outputs["Fac"], mix_h.inputs["A"])
    nt.links.new(n_med.outputs["Fac"], mix_h.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = base_bump_strength
    bump.inputs["Distance"].default_value = 0.0022
    nt.links.new(mix_h.outputs["Result"], bump.inputs["Height"])
    return bump, n_nap


def _add_seam_overlay_nodes(
    nt,
    bsdf,
    base_col_socket,
    pile_bump,
    stitch_freq=86.0,
    seam_half_w=0.0066,
    thread_hex="#5A2204",
    bump_strength=0.68,
):
    """UV_Seam-driven plush panel tuck crease + neat running-stitch dashes."""
    uv_node = nt.nodes.new("ShaderNodeUVMap")
    uv_node.uv_map = "UV_Seam"
    sep_uv = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_node.outputs["UV"], sep_uv.inputs["Vector"])

    valley = nt.nodes.new("ShaderNodeMapRange")
    valley.clamp = True
    valley.interpolation_type = "SMOOTHSTEP"
    valley.inputs["From Min"].default_value = seam_half_w
    valley.inputs["From Max"].default_value = 0.0
    nt.links.new(sep_uv.outputs["X"], valley.inputs["Value"])

    stitch_band = nt.nodes.new("ShaderNodeMapRange")
    stitch_band.clamp = True
    stitch_band.interpolation_type = "SMOOTHSTEP"
    stitch_band.inputs["From Min"].default_value = 0.0024
    stitch_band.inputs["From Max"].default_value = 0.0008
    nt.links.new(sep_uv.outputs["X"], stitch_band.inputs["Value"])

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

    dark_col = nt.nodes.new("ShaderNodeMix")
    dark_col.data_type = "RGBA"
    dark_col.blend_type = "MULTIPLY"
    dark_col.inputs["B"].default_value = (0.58, 0.50, 0.45, 1.0)
    mul_val_darken = nt.nodes.new("ShaderNodeMath")
    mul_val_darken.operation = "MULTIPLY"
    mul_val_darken.inputs[1].default_value = 0.68
    nt.links.new(valley.outputs["Result"], mul_val_darken.inputs[0])
    nt.links.new(mul_val_darken.outputs["Value"], dark_col.inputs["Factor"])
    nt.links.new(base_col_socket, dark_col.inputs["A"])

    thread_mix = nt.nodes.new("ShaderNodeMix")
    thread_mix.data_type = "RGBA"
    thread_mix.inputs["B"].default_value = hex_rgba(thread_hex)
    mul_st_col = nt.nodes.new("ShaderNodeMath")
    mul_st_col.operation = "MULTIPLY"
    mul_st_col.inputs[1].default_value = 0.70
    nt.links.new(stitch_mask.outputs["Value"], mul_st_col.inputs[0])
    nt.links.new(mul_st_col.outputs["Value"], thread_mix.inputs["Factor"])
    nt.links.new(dark_col.outputs["Result"], thread_mix.inputs["A"])
    nt.links.new(thread_mix.outputs["Result"], bsdf.inputs["Base Color"])

    neg_val = nt.nodes.new("ShaderNodeMath")
    neg_val.operation = "MULTIPLY"
    neg_val.inputs[1].default_value = -0.90
    nt.links.new(valley.outputs["Result"], neg_val.inputs[0])

    pos_st = nt.nodes.new("ShaderNodeMath")
    pos_st.operation = "MULTIPLY"
    pos_st.inputs[1].default_value = 0.85
    nt.links.new(stitch_mask.outputs["Value"], pos_st.inputs[0])

    seam_h = nt.nodes.new("ShaderNodeMath")
    seam_h.operation = "ADD"
    nt.links.new(neg_val.outputs["Value"], seam_h.inputs[0])
    nt.links.new(pos_st.outputs["Value"], seam_h.inputs[1])

    seam_bump = nt.nodes.new("ShaderNodeBump")
    seam_bump.inputs["Strength"].default_value = bump_strength
    seam_bump.inputs["Distance"].default_value = 0.0036
    nt.links.new(seam_h.outputs["Value"], seam_bump.inputs["Height"])
    nt.links.new(pile_bump.outputs["Normal"], seam_bump.inputs["Normal"])
    nt.links.new(seam_bump.outputs["Normal"], bsdf.inputs["Normal"])


def make_plush_velvet_mat(
    name,
    color_hex,
    sheen_tint_hex,
    sheen_weight=0.64,
    sheen_roughness=0.40,
    roughness=0.88,
    bump_strength=0.30,
    use_seams=False,
    thread_hex="#5A2204",
    pile_scale=240.0,
    stitch_freq=88.0,
):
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

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.75
    r_map.inputs["To Min"].default_value = max(0.76, roughness - 0.05)
    r_map.inputs["To Max"].default_value = min(0.96, roughness + 0.06)
    nt.links.new(n_nap.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    var_mix = nt.nodes.new("ShaderNodeMix")
    var_mix.data_type = "RGBA"
    var_mix.inputs["A"].default_value = (base_col[0] * 0.87, base_col[1] * 0.86, base_col[2] * 0.85, 1.0)
    var_mix.inputs["B"].default_value = (min(1.0, base_col[0] * 1.10), min(1.0, base_col[1] * 1.09), min(1.0, base_col[2] * 1.07), 1.0)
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


def make_plush_head_two_tone_mat(
    name,
    upper_a_hex,
    upper_b_hex,
    muzzle_a_hex,
    muzzle_b_hex,
    sheen_upper_hex,
    sheen_muzzle_hex,
    blush_hex,
    blush_strength,
    thread_hex,
):
    """Two-tone plush velvet head shader (rich upper fur + warm cream lower muzzle + cheek blush + seams)."""
    mat = bpy.data.materials.new(name=name)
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
        bsdf.inputs["Sheen Weight"].default_value = 0.64
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.38

    tc = nt.nodes.new("ShaderNodeTexCoord")
    pile_bump, n_nap = _add_velvet_pile_bump(nt, tc, base_bump_strength=0.31, pile_scale=245.0, nap_scale=34.0)

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.75
    r_map.inputs["To Min"].default_value = 0.84
    r_map.inputs["To Max"].default_value = 0.94
    nt.links.new(n_nap.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    uv_mask = nt.nodes.new("ShaderNodeUVMap")
    uv_mask.uv_map = "UV_Mask"
    sep_m = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_mask.outputs["UV"], sep_m.inputs["Vector"])

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.inputs["A"].default_value = hex_rgba(upper_a_hex)
    mix_g.inputs["B"].default_value = hex_rgba(upper_b_hex)
    nt.links.new(n_nap.outputs["Fac"], mix_g.inputs["Factor"])

    mix_blush = nt.nodes.new("ShaderNodeMix")
    mix_blush.data_type = "RGBA"
    mix_blush.inputs["B"].default_value = hex_rgba(blush_hex)
    mul_b = nt.nodes.new("ShaderNodeMath")
    mul_b.operation = "MULTIPLY"
    mul_b.inputs[1].default_value = blush_strength
    nt.links.new(sep_m.outputs["Y"], mul_b.inputs[0])
    nt.links.new(mul_b.outputs["Value"], mix_blush.inputs["Factor"])
    nt.links.new(mix_g.outputs["Result"], mix_blush.inputs["A"])

    mix_c = nt.nodes.new("ShaderNodeMix")
    mix_c.data_type = "RGBA"
    mix_c.inputs["A"].default_value = hex_rgba(muzzle_a_hex)
    mix_c.inputs["B"].default_value = hex_rgba(muzzle_b_hex)
    nt.links.new(n_nap.outputs["Fac"], mix_c.inputs["Factor"])

    mix_hc = nt.nodes.new("ShaderNodeMix")
    mix_hc.data_type = "RGBA"
    nt.links.new(sep_m.outputs["X"], mix_hc.inputs["Factor"])
    nt.links.new(mix_blush.outputs["Result"], mix_hc.inputs["A"])
    nt.links.new(mix_c.outputs["Result"], mix_hc.inputs["B"])

    mix_sheen = nt.nodes.new("ShaderNodeMix")
    mix_sheen.data_type = "RGBA"
    mix_sheen.inputs["A"].default_value = hex_rgba(sheen_upper_hex)
    mix_sheen.inputs["B"].default_value = hex_rgba(sheen_muzzle_hex)
    nt.links.new(sep_m.outputs["X"], mix_sheen.inputs["Factor"])
    if "Sheen Tint" in bsdf.inputs:
        nt.links.new(mix_sheen.outputs["Result"], bsdf.inputs["Sheen Tint"])

    _add_seam_overlay_nodes(
        nt, bsdf, mix_hc.outputs["Result"], pile_bump,
        stitch_freq=85.0, seam_half_w=0.0066, thread_hex=thread_hex, bump_strength=0.68,
    )
    return mat


def make_two_tone_uv_plush_mat(
    name,
    base_a_hex,
    base_b_hex,
    tip_hex,
    sheen_base_hex,
    sheen_tip_hex,
    thread_hex,
    sheen_weight=0.68,
    bump_strength=0.33,
    stitch_freq=84.0,
):
    """Two-tone plush velvet driven by UV_Mask.X (0=rich base, 1=warm cream tip/curl) + UV_Seam stitches.
    Used for both Squirrel's two-tone curled tail and Hedgehog's two-tone velvet petal quills!"""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    bsdf.inputs["Roughness"].default_value = 0.89
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.39

    tc = nt.nodes.new("ShaderNodeTexCoord")
    pile_bump, n_nap = _add_velvet_pile_bump(nt, tc, base_bump_strength=bump_strength, pile_scale=230.0, nap_scale=32.0)

    uv_mask = nt.nodes.new("ShaderNodeUVMap")
    uv_mask.uv_map = "UV_Mask"
    sep_m = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_mask.outputs["UV"], sep_m.inputs["Vector"])

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.inputs["A"].default_value = hex_rgba(base_a_hex)
    mix_g.inputs["B"].default_value = hex_rgba(base_b_hex)
    nt.links.new(n_nap.outputs["Fac"], mix_g.inputs["Factor"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["B"].default_value = hex_rgba(tip_hex)
    nt.links.new(sep_m.outputs["X"], mix_col.inputs["Factor"])
    nt.links.new(mix_g.outputs["Result"], mix_col.inputs["A"])

    mix_sheen = nt.nodes.new("ShaderNodeMix")
    mix_sheen.data_type = "RGBA"
    mix_sheen.inputs["A"].default_value = hex_rgba(sheen_base_hex)
    mix_sheen.inputs["B"].default_value = hex_rgba(sheen_tip_hex)
    nt.links.new(sep_m.outputs["X"], mix_sheen.inputs["Factor"])
    if "Sheen Tint" in bsdf.inputs:
        nt.links.new(mix_sheen.outputs["Result"], bsdf.inputs["Sheen Tint"])

    _add_seam_overlay_nodes(
        nt, bsdf, mix_col.outputs["Result"], pile_bump,
        stitch_freq=stitch_freq, seam_half_w=0.0068, thread_hex=thread_hex, bump_strength=0.66,
    )
    return mat


def make_knit_mat(name, color_hex, sheen_hex, weave_scale=108.0, bump_strength=0.40, sheen_weight=0.46):
    """Cozy heavyweight knitted sweatshirt / jogger jersey material."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_col = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = 0.89
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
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
    c_mix.inputs["A"].default_value = (base_col[0] * 0.82, base_col[1] * 0.84, base_col[2] * 0.82, 1.0)
    c_mix.inputs["B"].default_value = (min(1.0, base_col[0] * 1.12), min(1.0, base_col[1] * 1.10), min(1.0, base_col[2] * 1.08), 1.0)
    nt.links.new(knit_mul.outputs["Value"], c_mix.inputs["Factor"])
    nt.links.new(c_mix.outputs["Result"], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0024
    nt.links.new(h_mix.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_embroidery_mat(name, color_hex, sheen_hex="#8A5B44", thread_dir="X", roughness=0.38):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.48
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
    bump.inputs["Strength"].default_value = 0.46
    bump.inputs["Distance"].default_value = 0.0015
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_bead_eye_mat():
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
    mat = bpy.data.materials.new(name="Mat_EyeSocketShadow")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba("#240E06")
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.02
    return mat


def make_matte_shoe_mat(
    name,
    color_hex,
    sheen_hex="#D8D2C8",
    roughness=0.96,
    sheen_weight=0.20,
    bump_strength=0.28,
    weave_scale=220.0,
    is_rubber=False,
):
    """100% matte canvas/plush sneaker fabric (or matte rubber sole): ZERO gloss, ZERO emission!"""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.05 if is_rubber else 0.025
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
        bsdf.inputs["Sheen Roughness"].default_value = 0.82
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba(sheen_hex)

    if bump_strength > 0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_grain = nt.nodes.new("ShaderNodeTexNoise")
        n_grain.inputs["Scale"].default_value = weave_scale * 1.45
        n_grain.inputs["Detail"].default_value = 6.0
        n_grain.inputs["Roughness"].default_value = 0.78
        nt.links.new(tc.outputs["Object"], n_grain.inputs["Vector"])

        if not is_rubber:
            # Fine cross-woven canvas weave (warp + weft) blended with cotton fuzz
            w_x = nt.nodes.new("ShaderNodeTexWave")
            w_x.wave_type = "BANDS"
            w_x.bands_direction = "X"
            w_x.inputs["Scale"].default_value = weave_scale * 0.75
            w_x.inputs["Distortion"].default_value = 0.7
            w_x.inputs["Detail"].default_value = 1.5
            nt.links.new(tc.outputs["Object"], w_x.inputs["Vector"])

            w_y = nt.nodes.new("ShaderNodeTexWave")
            w_y.wave_type = "BANDS"
            w_y.bands_direction = "Y"
            w_y.inputs["Scale"].default_value = weave_scale * 0.75
            w_y.inputs["Distortion"].default_value = 0.7
            w_y.inputs["Detail"].default_value = 1.5
            nt.links.new(tc.outputs["Object"], w_y.inputs["Vector"])

            w_mul = nt.nodes.new("ShaderNodeMath")
            w_mul.operation = "MULTIPLY"
            nt.links.new(w_x.outputs["Fac"], w_mul.inputs[0])
            nt.links.new(w_y.outputs["Fac"], w_mul.inputs[1])

            h_mix = nt.nodes.new("ShaderNodeMix")
            h_mix.data_type = "FLOAT"
            h_mix.inputs["Factor"].default_value = 0.42
            nt.links.new(w_mul.outputs["Value"], h_mix.inputs["A"])
            nt.links.new(n_grain.outputs["Fac"], h_mix.inputs["B"])

            # Subtle canvas weave tonal variation in Base Color so fabric reads matte up close
            c_mix = nt.nodes.new("ShaderNodeMix")
            c_mix.data_type = "RGBA"
            c_mix.inputs["A"].default_value = (base_col[0] * 0.91, base_col[1] * 0.91, base_col[2] * 0.90, 1.0)
            c_mix.inputs["B"].default_value = (min(1.0, base_col[0] * 1.04), min(1.0, base_col[1] * 1.04), min(1.0, base_col[2] * 1.03), 1.0)
            nt.links.new(h_mix.outputs["Result"], c_mix.inputs["Factor"])
            nt.links.new(c_mix.outputs["Result"], bsdf.inputs["Base Color"])

            height_out = h_mix.outputs["Result"]
        else:
            height_out = n_grain.outputs["Fac"]

        b = nt.nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump_strength
        b.inputs["Distance"].default_value = 0.0018
        nt.links.new(height_out, b.inputs["Height"])
        nt.links.new(b.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_seamless_studio_mat():
    """Seamless dark neutral graphite studio cyclorama (~#1C1F22 center -> deep soft vignette)
    with subtle satin floor reflection under sneakers."""
    mat = bpy.data.materials.new(name="Mat_SeamlessGraphiteStudio")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    floor_mask = nt.nodes.new("ShaderNodeMapRange")
    floor_mask.clamp = True
    floor_mask.interpolation_type = "SMOOTHSTEP"
    floor_mask.inputs["From Min"].default_value = 0.32
    floor_mask.inputs["From Max"].default_value = 0.02
    nt.links.new(sep.outputs["Z"], floor_mask.inputs["Value"])

    sub_z = nt.nodes.new("ShaderNodeMath")
    sub_z.operation = "SUBTRACT"
    sub_z.inputs[1].default_value = 0.62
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
    vig.inputs["From Min"].default_value = 0.14
    vig.inputs["From Max"].default_value = 1.65
    nt.links.new(sqrt_r.outputs["Value"], vig.inputs["Value"])

    # Pure neutral dark graphite (~#1C1F22 look in center -> #070809 vignette corners)
    wall_col = nt.nodes.new("ShaderNodeMix")
    wall_col.data_type = "RGBA"
    wall_col.inputs["A"].default_value = hex_rgba("#181A1D")
    wall_col.inputs["B"].default_value = hex_rgba("#060708")
    nt.links.new(vig.outputs["Result"], wall_col.inputs["Factor"])

    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    final_col.inputs["B"].default_value = hex_rgba("#0A0B0D")
    nt.links.new(floor_mask.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(wall_col.outputs["Result"], final_col.inputs["A"])
    nt.links.new(final_col.outputs["Result"], bsdf.inputs["Base Color"])

    r_mix = nt.nodes.new("ShaderNodeMapRange")
    r_mix.clamp = True
    r_mix.inputs["To Min"].default_value = 0.94
    r_mix.inputs["To Max"].default_value = 0.24
    nt.links.new(floor_mask.outputs["Result"], r_mix.inputs["Value"])
    nt.links.new(r_mix.outputs["Result"], bsdf.inputs["Roughness"])

    if "Coat Weight" in bsdf.inputs:
        c_mix = nt.nodes.new("ShaderNodeMath")
        c_mix.operation = "MULTIPLY"
        c_mix.inputs[1].default_value = 0.34
        nt.links.new(floor_mask.outputs["Result"], c_mix.inputs[0])
        nt.links.new(c_mix.outputs["Value"], bsdf.inputs["Coat Weight"])
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if "Specular IOR Level" in bsdf.inputs:
        s_mix = nt.nodes.new("ShaderNodeMapRange")
        s_mix.clamp = True
        s_mix.inputs["To Min"].default_value = 0.04
        s_mix.inputs["To Max"].default_value = 0.50
        nt.links.new(floor_mask.outputs["Result"], s_mix.inputs["Value"])
        nt.links.new(s_mix.outputs["Result"], bsdf.inputs["Specular IOR Level"])
    return mat


def make_materials():
    return {
        # --- Squirrel Plush (Filmic-calibrated rich warm squirrel ginger ~#D9662A, ZERO yellow-honey or salmon!) ---
        "sq_head": make_plush_head_two_tone_mat(
            "Mat_SqPlushHead",
            upper_a_hex="#842602", upper_b_hex="#AE3805",
            muzzle_a_hex="#CCB088", muzzle_b_hex="#DFC5A0",
            sheen_upper_hex="#D65E1C", sheen_muzzle_hex="#F4DFC2",
            blush_hex="#BA2422", blush_strength=0.34, thread_hex="#4E1802",
        ),
        "sq_ginger_seamed": make_plush_velvet_mat(
            "Mat_SqGingerSeamed", "#9A3004", "#D65E1C",
            sheen_weight=0.60, sheen_roughness=0.38, roughness=0.88,
            bump_strength=0.32, use_seams=True, thread_hex="#4E1802", stitch_freq=92.0,
        ),
        "sq_ginger": make_plush_velvet_mat(
            "Mat_SqGinger", "#9A3004", "#D65E1C",
            sheen_weight=0.60, sheen_roughness=0.38, roughness=0.88,
            bump_strength=0.31, use_seams=False,
        ),
        "sq_pompom": make_plush_velvet_mat(
            "Mat_SqPompom", "#4E1B03", "#B45218",
            sheen_weight=0.72, sheen_roughness=0.36, roughness=0.91,
            bump_strength=0.48, use_seams=False, pile_scale=185.0,
        ),
        "sq_tail": make_two_tone_uv_plush_mat(
            "Mat_SqPlushTail",
            base_a_hex="#842602", base_b_hex="#AE3805",
            tip_hex="#DFC39E",
            sheen_base_hex="#D65E1C", sheen_tip_hex="#F5E2C6",
            thread_hex="#4E1802", sheen_weight=0.64, bump_strength=0.33, stitch_freq=82.0,
        ),

        # --- Hedgehog Plush (cream face mask + warm chestnut-ginger forehead/crown/sides matching quills!) ---
        "hg_head": make_plush_head_two_tone_mat(
            "Mat_HgPlushHead",
            upper_a_hex="#5A2910", upper_b_hex="#823E1B",
            muzzle_a_hex="#DAC29E", muzzle_b_hex="#EFE0C6",
            sheen_upper_hex="#B86636", sheen_muzzle_hex="#FFF2DF",
            blush_hex="#D05044", blush_strength=0.32, thread_hex="#3A1908",
        ),
        "hg_paw": make_plush_velvet_mat(
            "Mat_HgPlushPaw", "#D6B996", "#F4DEC2",
            sheen_weight=0.64, sheen_roughness=0.42, roughness=0.88,
            bump_strength=0.29, use_seams=False,
        ),
        "hg_ear_outer": make_plush_velvet_mat(
            "Mat_HgEarOuter", "#6B3316", "#B66434",
            sheen_weight=0.66, sheen_roughness=0.40, roughness=0.88,
            bump_strength=0.30, use_seams=True, thread_hex="#3A1908", stitch_freq=92.0,
        ),
        "hg_quill_cap": make_plush_velvet_mat(
            "Mat_HgQuillCap", "#4C210D", "#924F2A",
            sheen_weight=0.66, sheen_roughness=0.42, roughness=0.90,
            bump_strength=0.32, use_seams=False,
        ),
        "hg_quill_petal": make_two_tone_uv_plush_mat(
            "Mat_HgQuillPetal",
            base_a_hex="#4C210D", base_b_hex="#733616",
            tip_hex="#E4C8A2",
            sheen_base_hex="#A85A2C", sheen_tip_hex="#F8E7CE",
            thread_hex="#361608", sheen_weight=0.70, bump_strength=0.34, stitch_freq=94.0,
        ),

        # --- Shared Plush Cream Belly & Ear Inner ---
        "plush_cream_seamed": make_plush_velvet_mat(
            "Mat_PlushCreamSeamed", "#DEC29C", "#F8E8D0",
            sheen_weight=0.64, sheen_roughness=0.44, roughness=0.89,
            bump_strength=0.30, use_seams=True, thread_hex="#A48562", stitch_freq=84.0,
        ),
        "plush_ear_inner": make_plush_velvet_mat(
            "Mat_PlushEarInner", "#DFBE98", "#F7E4CA",
            sheen_weight=0.62, sheen_roughness=0.44, roughness=0.90,
            bump_strength=0.28, use_seams=True, thread_hex="#9A6C45", stitch_freq=96.0,
        ),

        # --- Shared Face Details ---
        "bead_eye": make_bead_eye_mat(),
        "eye_socket": make_eye_socket_ring_mat(),
        "emb_nose": make_embroidery_mat("Mat_EmbNose", "#2A130B", "#8C5D46", thread_dir="Z", roughness=0.36),
        "emb_smile": make_embroidery_mat("Mat_EmbSmile", "#210E08", "#6E4636", thread_dir="X", roughness=0.44),

        # --- Paired X5 Charity Knitted Hoodies & Joggers ---
        # Squirrel: calm, rich, non-neon botanical X5-green (renders right near ~#3FA535!) + lime cords (~#B6F23A)
        "knit_x5_green": make_knit_mat("Mat_KnitX5Green", "#1B5618", "#489842", weave_scale=106.0, bump_strength=0.40),
        "knit_x5_rib": make_knit_mat("Mat_KnitX5Rib", "#113E0F", "#347B30", weave_scale=128.0, bump_strength=0.36),
        "knit_lime": make_knit_mat("Mat_KnitLime", "#8CE014", "#D0FF4C", weave_scale=165.0, bump_strength=0.30),
        # Hedgehog companion: warm cream-oat knit hoodie + calm X5-green ribs/trim + lime cords + deep navy joggers
        "knit_cream_hoodie": make_knit_mat("Mat_KnitCreamHoodie", "#C4AE8C", "#EDE0C8", weave_scale=106.0, bump_strength=0.40),
        "knit_pants_charcoal": make_knit_mat("Mat_PantsCharcoal", "#1A1E24", "#48505C", weave_scale=135.0, bump_strength=0.28, sheen_weight=0.34),
        "knit_pants_navy": make_knit_mat("Mat_PantsNavy", "#1A283A", "#4A627C", weave_scale=135.0, bump_strength=0.28, sheen_weight=0.34),

        # --- Felt Charity Emblem (Coral Heart + Bold White "5" — ZERO apple/leaf!) ---
        "felt_heart": make_plush_velvet_mat(
            "Mat_FeltHeart", "#C62B22", "#FF7F6B",
            sheen_weight=0.60, sheen_roughness=0.50, roughness=0.90,
            bump_strength=0.34, use_seams=False, pile_scale=280.0,
        ),
        "felt_white": make_embroidery_mat("Mat_FeltWhite", "#EFE4D4", "#FFFFFF", thread_dir="Y", roughness=0.44),

        # --- 100% Matte Plush/Canvas Chibi Sneakers (zero gloss, zero emission, flush X5-green appliqué, flat matte lime laces!) ---
        "shoe_white": make_matte_shoe_mat("Mat_ShoeCanvas", "#A8A297", "#CFCAC0", roughness=0.96, sheen_weight=0.20, bump_strength=0.30, weave_scale=210.0),
        "shoe_tongue": make_matte_shoe_mat("Mat_ShoeTongue", "#989288", "#C2BCB2", roughness=0.96, sheen_weight=0.18, bump_strength=0.28, weave_scale=225.0),
        "shoe_heel": make_matte_shoe_mat("Mat_ShoeHeelCounter", "#5A6068", "#888E96", roughness=0.95, sheen_weight=0.22, bump_strength=0.28, weave_scale=210.0),
        "shoe_midsole": make_matte_shoe_mat("Mat_ShoeMidsole", "#82878F", "#A8ADB4", roughness=0.88, sheen_weight=0.06, bump_strength=0.10, weave_scale=290.0, is_rubber=True),
        "shoe_sole": make_matte_shoe_mat("Mat_ShoeOutsole", "#303439", "#50545A", roughness=0.90, sheen_weight=0.04, bump_strength=0.12, weave_scale=280.0, is_rubber=True),
        "shoe_eyelet": make_matte_shoe_mat("Mat_ShoeEyelet", "#444950", "#6C727A", roughness=0.82, sheen_weight=0.08, bump_strength=0.06, weave_scale=280.0, is_rubber=True),
        "shoe_hole": make_matte_shoe_mat("Mat_ShoeEyeletHole", "#101215", "#1C2024", roughness=0.98, sheen_weight=0.0, bump_strength=0.0, weave_scale=200.0, is_rubber=True),
        "shoe_green": make_matte_shoe_mat("Mat_ShoeX5Green", "#1A5217", "#3B8036", roughness=0.95, sheen_weight=0.22, bump_strength=0.26, weave_scale=215.0),
        "shoe_lime": make_matte_shoe_mat("Mat_ShoeLimeLaces", "#528A14", "#76AE26", roughness=0.96, sheen_weight=0.16, bump_strength=0.30, weave_scale=220.0),

        # --- Studio Stage ---
        "studio": make_seamless_studio_mat(),
    }


# ---------------------------------------------------------------------------
# Mesh & Rig Primitives (Zero Pole Artifacts!)
# ---------------------------------------------------------------------------
def build_mesh_obj(name, bm, mat, col, arm_obj=None, default_group=None, weight_fn=None, subsurf=1):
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

    if arm_obj is not None:
        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        if weight_fn is not None:
            groups = {}
            for idx, v in enumerate(mesh.vertices):
                weights = weight_fn(idx, v.co)
                tot = sum(w for _, w in weights if w > 1e-4)
                if tot <= 1e-5:
                    continue
                for gname, w in weights:
                    if w <= 1e-4:
                        continue
                    vg = groups.get(gname)
                    if vg is None:
                        vg = obj.vertex_groups.new(name=gname)
                        groups[gname] = vg
                    vg.add([idx], w / tot, "REPLACE")
        elif default_group:
            vg = obj.vertex_groups.new(name=default_group)
            vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")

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


def add_ribbed_cuff(bm, center, axis_dir, radius_inner, length, ribs=22, rib_depth=0.0044):
    axis = Vector(axis_dir).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.85 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    segs = ribs * 2
    steps = 5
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
# Full-Body Armature & Calibrated Poses (from build_vibe_mascots.py logic)
# ---------------------------------------------------------------------------
def create_character_armature(name, col, has_tail=True):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(bname, head, tail, parent=None, connect=False):
        b = eb.new(bname)
        b.head = head
        b.tail = tail
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    root = add_b("Root", (0, 0, 0.0), (0, 0, 0.14))
    pelvis = add_b("Pelvis", (0, 0, 0.21), (0, 0, 0.34), root)
    chest = add_b("Chest", (0, 0, 0.34), (0, 0, 0.56), pelvis, connect=True)
    add_b("Head", (0, 0, 0.56), (0, 0, 0.99), chest, connect=True)

    for side, sx in (("L", 1.0), ("R", -1.0)):
        uarm = add_b(f"UpperArm_{side}", (sx * 0.145, 0.0, 0.495), (sx * 0.238, -0.006, 0.425), chest)
        farm = add_b(f"Forearm_{side}", (sx * 0.238, -0.006, 0.425), (sx * 0.305, -0.016, 0.358), uarm, connect=True)
        add_b(f"Hand_{side}", (sx * 0.305, -0.016, 0.358), (sx * 0.362, -0.026, 0.305), farm, connect=True)

    for side, sx in (("L", 1.0), ("R", -1.0)):
        thigh = add_b(f"Thigh_{side}", (sx * 0.088, 0.0, 0.255), (sx * 0.088, 0.0, 0.145), pelvis)
        shin = add_b(f"Shin_{side}", (sx * 0.088, 0.0, 0.145), (sx * 0.088, 0.0, 0.056), thigh, connect=True)
        add_b(f"Foot_{side}", (sx * 0.088, 0.0, 0.056), (sx * 0.088, -0.095, 0.026), shin, connect=True)

    if has_tail:
        t1 = add_b("Tail_01", (0.012, 0.140, 0.285), (0.105, 0.265, 0.440), pelvis)
        t2 = add_b("Tail_02", (0.105, 0.265, 0.440), (0.215, 0.310, 0.695), t1, connect=True)
        add_b("Tail_03", (0.215, 0.310, 0.695), (0.245, 0.235, 0.960), t2, connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def apply_pose(arm_obj, pose_spec):
    bpy.context.view_layer.objects.active = arm_obj
    pb = arm_obj.pose.bones
    for b in pb.values():
        b.rotation_mode = "QUATERNION"
        b.location = (0.0, 0.0, 0.0)
        b.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        b.scale = (1.0, 1.0, 1.0)

    for bname, spec in pose_spec.items():
        if bname not in pb:
            continue
        pbone = pb[bname]
        bone = arm_obj.data.bones[bname]
        if "loc" in spec:
            pbone.location = bone.matrix_local.to_3x3().inverted() @ Vector(spec["loc"])
        if "wrot" in spec:
            wx, wy, wz = spec["wrot"]
            m_world = Euler((wx, wy, wz), "XYZ").to_matrix().to_4x4()
            bm_rest = bone.matrix_local
            local_mat = bm_rest.inverted() @ m_world @ bm_rest
            pbone.rotation_quaternion = local_mat.to_quaternion()
        if "scale" in spec:
            pbone.scale = spec["scale"]

    bpy.context.view_layer.update()


POSES = {
    "neutral": {
        "Head": {"wrot": (0.02, 0.0, 0.0)},
        "UpperArm_L": {"wrot": (0.06, 0.32, -0.14)},
        "Forearm_L": {"wrot": (0.04, 0.14, -0.12)},
        "Hand_L": {"wrot": (0.02, 0.08, 0.06)},
        "UpperArm_R": {"wrot": (0.06, -0.32, 0.14)},
        "Forearm_R": {"wrot": (0.04, -0.14, 0.12)},
        "Hand_R": {"wrot": (0.02, -0.08, -0.06)},
    },
    # 1. Cozy confident arms crossed horizontally across front chest/belly
    "arms_crossed": {
        "Chest": {"wrot": (-0.03, 0.0, 0.07)},
        "Head": {"wrot": (0.04, -0.06, -0.09)},
        "UpperArm_L": {"loc": (-0.012, -0.052, 0.012), "wrot": (0.04, -0.10, -1.20), "scale": (1.0, 1.15, 1.0)},
        "Forearm_L": {"wrot": (0.06, -0.76, -1.56), "scale": (1.0, 1.30, 1.0)},
        "Hand_L": {"wrot": (0.0, -0.22, -0.32)},
        "UpperArm_R": {"loc": (0.012, -0.084, -0.030), "wrot": (0.04, 0.02, 1.18), "scale": (1.0, 1.16, 1.0)},
        "Forearm_R": {"wrot": (0.06, 0.70, 1.56), "scale": (1.0, 1.30, 1.0)},
        "Hand_R": {"wrot": (0.0, 0.22, 0.32)},
        "Tail_01": {"wrot": (0.0, 0.0, 0.10)},
    },
    # 2. Joyful jump with friendly high wave (paw clearly outside cheek!)
    "jump_wave": {
        "Root": {"loc": (0.0, 0.0, 0.14), "wrot": (0.04, -0.05, -0.05)},
        "Chest": {"wrot": (-0.04, -0.04, -0.05)},
        "Head": {"wrot": (0.06, 0.06, 0.08)},
        "UpperArm_L": {"wrot": (-0.12, -1.04, -0.22)},
        "Forearm_L": {"wrot": (-0.08, -0.30, -0.12)},
        "Hand_L": {"wrot": (0.0, -0.10, 0.18)},
        "UpperArm_R": {"wrot": (0.14, 0.30, 0.32)},
        "Forearm_R": {"wrot": (-0.12, 0.22, 0.20)},
        "Thigh_L": {"wrot": (-0.62, 0.0, 0.12)},
        "Shin_L": {"wrot": (0.82, 0.0, 0.0)},
        "Thigh_R": {"wrot": (0.32, 0.0, -0.10)},
        "Shin_R": {"wrot": (0.58, 0.0, 0.0)},
        "Tail_01": {"wrot": (-0.16, 0.0, -0.08)},
    },
    # 3. Cozy heart gesture with both mitten-paws in front of center chest
    "hand_heart": {
        "Chest": {"wrot": (0.04, 0.0, 0.0)},
        "Head": {"wrot": (0.05, 0.05, 0.04)},
        "UpperArm_L": {"loc": (-0.014, -0.066, 0.012), "wrot": (0.0, -0.34, -1.02), "scale": (1.0, 1.18, 1.0)},
        "Forearm_L": {"wrot": (0.0, -0.66, -1.24), "scale": (1.0, 1.24, 1.0)},
        "Hand_L": {"wrot": (-0.22, -1.16, -0.20)},
        "UpperArm_R": {"loc": (0.014, -0.066, 0.012), "wrot": (0.0, 0.34, 1.02), "scale": (1.0, 1.18, 1.0)},
        "Forearm_R": {"wrot": (0.0, 0.66, 1.24), "scale": (1.0, 1.24, 1.0)},
        "Hand_R": {"wrot": (-0.22, 1.16, 0.20)},
        "Tail_01": {"wrot": (0.0, 0.0, 0.08)},
    },
}


# ---------------------------------------------------------------------------
# Shared Lower Body (Plush Joggers + Cozy Matte Sneakers) & Open-Front Hoodie
# ---------------------------------------------------------------------------
def _shoe_footprint_xy(ang: float, scale_x=1.0, scale_y=1.0):
    """Compact chibi sneaker 2D footprint in local (x, y) where -Y is elongated rounded toe, +Y is heel.
    Slightly wider forefoot, sleek heel, crisp stadium-sneaker silhouette (zero marshmallow blob!)."""
    ca, sa = math.cos(ang), math.sin(ang)
    # Local Y spans from -0.118 (elongated rounded toe) to +0.058 (compact heel), center y = -0.030
    half_len = 0.088
    yc = -0.030
    y_norm = sa  # -1 = toe tip, +1 = heel back
    # Forefoot slightly wider (0.054), midfoot gentle waist (0.049), heel compact (0.044)
    if y_norm < 0:
        w = 0.050 + 0.005 * math.sin((-y_norm) * math.pi * 0.78)
        # Slightly fuller rounded sneaker toe box
        toe_shape = abs(ca) ** 0.90
        lx = math.copysign(toe_shape * w, ca)
    else:
        w = 0.050 - 0.007 * (y_norm ** 1.4)
        lx = ca * w
    ly = yc + y_norm * half_len
    return lx * scale_x, ly * scale_y


def _add_extruded_sole(bm, sx: float, z_bot: float, z_top: float, scale_x=1.0, scale_y=1.0, rim_bulge=0.0, segs=36):
    """Flat-bottomed sneaker sole / foxing layer with crisp beveled upper & lower edges."""
    z_m1 = z_bot + (z_top - z_bot) * 0.22
    z_m2 = z_bot + (z_top - z_bot) * 0.78
    layers = [
        (z_bot, 0.975, 0.975),
        (z_m1, 1.0 + rim_bulge, 1.0 + rim_bulge),
        (z_m2, 1.0 + rim_bulge, 1.0 + rim_bulge),
        (z_top, 0.985, 0.985),
    ]
    rings = []
    for z, kx, ky in layers:
        row = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            lx, ly = _shoe_footprint_xy(ang, scale_x * kx, scale_y * ky)
            row.append(bm.verts.new((sx + lx, ly, z)))
        rings.append(row)
    for li in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[li][s], rings[li][sn], rings[li + 1][sn], rings[li + 1][s]))
    cb = bm.verts.new((sx, -0.030, z_bot))
    ct = bm.verts.new((sx, -0.030, z_top))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((cb, rings[0][sn], rings[0][s]))
        bm.faces.new((ct, rings[-1][s], rings[-1][sn]))


def _shoe_upper_pt(sx: float, ang: float, t: float):
    """Exact 3D point on the sculpted low-top sneaker canvas upper for perimeter angle `ang` and height `t` in [0, 1].
    Includes raised canvas eyestay flanks framing the tongue throat and a classic low-top ankle dip."""
    ca, sa = math.cos(ang), math.sin(ang)
    lx0, ly0 = _shoe_footprint_xy(ang, 0.97, 0.97)
    f_back = (sa + 1.0) * 0.5  # 0 at toe, 1 at heel
    # Smooth toe-to-heel rise
    top_z = 0.047 + 0.039 * (f_back ** 0.62)
    # Gentle smooth left/right eyestay flanks framing the tongue throat (no tall ridges!)
    eyestay_bump = 0.0075 * math.exp(-((sa + 0.22) / 0.40) ** 2) * (ca * ca)
    top_z += eyestay_bump
    # Classic low-top ankle collar dip right under the ankle bone
    side_dip = 0.007 * math.exp(-((sa - 0.42) / 0.28) ** 2) * (ca * ca)
    top_z -= side_dip
    z = 0.021 + t * (top_z - 0.021)
    inward = 1.0 - (0.14 + 0.16 * (1.0 - f_back)) * (t ** 1.65)
    y_target = 0.002 if f_back > 0.35 else -0.048
    lx = lx0 * inward
    ly = ly0 * inward + y_target * (1.0 - inward)
    return Vector((sx + lx, ly, z))


def _bake_shrinkwrapped_piece(
    name,
    bm,
    target_obj,
    mat,
    col,
    arm_obj,
    foot_group,
    sw_offset=0.0001,
    thickness=0.0016,
    sol_offset=0.60,
    bevel_width=0.0,
):
    """Conform a surface sheet flush to `target_obj` via Shrinkwrap + Solidify (+ optional Bevel),
    bake in rest pose, and rigidly bind to `foot_group` so zero gap or floating occurs in any pose."""
    raw_mesh = bpy.data.meshes.new(f"{name}_Raw")
    bm.normal_update()
    bm.to_mesh(raw_mesh)
    bm.free()
    obj = bpy.data.objects.new(name, raw_mesh)
    col.objects.link(obj)

    sw_mod = obj.modifiers.new(name="Shrinkwrap", type="SHRINKWRAP")
    sw_mod.target = target_obj
    sw_mod.wrap_method = "NEAREST_SURFACEPOINT"
    sw_mod.wrap_mode = "ON_SURFACE"
    sw_mod.offset = sw_offset

    sol_mod = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol_mod.thickness = thickness
    sol_mod.offset = sol_offset
    sol_mod.use_rim = True
    sol_mod.use_even_offset = True

    if bevel_width > 0.0:
        bev_mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev_mod.width = bevel_width
        bev_mod.segments = 2
        bev_mod.limit_method = "ANGLE"
        bev_mod.angle_limit = math.radians(38.0)

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    baked_mesh = bpy.data.meshes.new_from_object(eval_obj)
    baked_mesh.name = name
    for p in baked_mesh.polygons:
        p.use_smooth = True

    obj.modifiers.clear()
    obj.data = baked_mesh
    bpy.data.meshes.remove(raw_mesh)
    obj.data.materials.append(mat)

    obj.parent = arm_obj
    arm_mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj
    vg = obj.vertex_groups.new(name=foot_group)
    vg.add(list(range(len(baked_mesh.vertices))), 1.0, "REPLACE")
    return obj


def _make_combined_eval_target(name, objs, col):
    """Build a temporary rest-pose combined mesh from evaluated subsurf objects for exact Shrinkwrap."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm_comb = bmesh.new()
    for o in objs:
        eo = o.evaluated_get(depsgraph)
        m_tmp = bpy.data.meshes.new_from_object(eo)
        bm_comb.from_mesh(m_tmp)
        bpy.data.meshes.remove(m_tmp)
    m_comb = bpy.data.meshes.new(name)
    bm_comb.normal_update()
    bm_comb.to_mesh(m_comb)
    bm_comb.free()
    o_comb = bpy.data.objects.new(name, m_comb)
    col.objects.link(o_comb)
    return o_comb


def build_pants_and_sneakers(arm_obj, col, mats, pants_mat, prefix):
    bm_p = bmesh.new()
    add_ellipsoid(bm_p, (0, 0, 0.240), (0.164, 0.144, 0.078), u_segs=24, v_segs=14)
    for sx in (-0.088, 0.088):
        add_tube(
            bm_p,
            [(sx, 0.0, 0.248), (sx, 0.0, 0.168), (sx, 0.002, 0.098)],
            [(0.074, 0.072), (0.064, 0.062), (0.048, 0.048)],
            segs=20,
        )
        # Clean slim jogger ankle cuff resting neatly above sneaker collar
        add_ellipsoid(bm_p, (sx, 0.002, 0.098), (0.052, 0.052, 0.015), u_segs=18, v_segs=10)

    def pants_w(_i, co):
        if co.z > 0.224 and abs(co.x) < 0.045:
            return [("Pelvis", 1.0)]
        s = "L" if co.x >= 0 else "R"
        if co.z < 0.138:
            return [(f"Shin_{s}", 1.0)]
        if co.z < 0.178:
            w = (0.178 - co.z) / 0.040
            return [(f"Shin_{s}", w), (f"Thigh_{s}", 1.0 - w)]
        w = min(1.0, max(0.0, (0.244 - co.z) / 0.055))
        return [(f"Thigh_{s}", w), ("Pelvis", 1.0 - w)]

    build_mesh_obj(f"{prefix}_Pants", bm_p, pants_mat, col, arm_obj, weight_fn=pants_w, subsurf=1)

    # --- Compact Chibi 100% Matte Plush/Canvas Sneakers ---
    # (crisp light-gray sole with rim, elongated matte canvas upper with raised eyestays, stone heel counter,
    #  shrinkwrapped flush 1.5mm X5-green 2-stripe appliqué, slightly protruding padded tongue,
    #  flush flat ring eyelets with dark holes, and 3 shrinkwrapped embedded flat matte lime laces!)
    for side, sx in (("L", 0.088), ("R", -0.088)):
        # 1. Thin dark-gray bottom outsole tread (z=0.000..0.006)
        bm_out = bmesh.new()
        _add_extruded_sole(bm_out, sx, 0.000, 0.006, scale_x=1.01, scale_y=1.01, rim_bulge=0.0, segs=36)
        build_mesh_obj(f"{prefix}_ShoeOutsole_{side}", bm_out, mats["shoe_sole"], col, arm_obj, default_group=f"Foot_{side}", subsurf=0)

        # 2. Thin light-gray midsole with crisp foxing edge rim (z=0.006..0.023)
        bm_mid = bmesh.new()
        _add_extruded_sole(bm_mid, sx, 0.006, 0.023, scale_x=1.03, scale_y=1.03, rim_bulge=0.014, segs=40)
        _add_extruded_sole(bm_mid, sx, 0.020, 0.0245, scale_x=1.045, scale_y=1.045, rim_bulge=0.006, segs=40)
        build_mesh_obj(f"{prefix}_ShoeMidsole_{side}", bm_mid, mats["shoe_midsole"], col, arm_obj, default_group=f"Foot_{side}", subsurf=0)

        # 3. Sculpted 100% Matte Canvas/Plush Low-Top Sneaker Upper
        bm_up = bmesh.new()
        u_segs = 44
        v_steps = 10
        urings = []
        for iv in range(v_steps + 1):
            t = iv / v_steps
            row = []
            for iu in range(u_segs):
                ang = (iu / u_segs) * 2.0 * math.pi
                row.append(bm_up.verts.new(_shoe_upper_pt(sx, ang, t)))
            urings.append(row)

        for iv in range(v_steps):
            for iu in range(u_segs):
                iun = (iu + 1) % u_segs
                bm_up.faces.new((urings[iv][iu], urings[iv][iun], urings[iv + 1][iun], urings[iv + 1][iu]))

        c_top = bm_up.verts.new((sx, -0.015, 0.077))
        c_bot = bm_up.verts.new((sx, -0.030, 0.021))
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            bm_up.faces.new((c_top, urings[-1][iu], urings[-1][iun]))
            bm_up.faces.new((c_bot, urings[0][iun], urings[0][iu]))
        upper_obj = build_mesh_obj(f"{prefix}_ShoeUpper_{side}", bm_up, mats["shoe_white"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        # 4. Separate Cushioned Matte Canvas Tongue slightly protruding above upper collar (below jogger cuff!)
        bm_tng = bmesh.new()
        t_p0 = Vector((sx, -0.077, 0.048))
        t_p1 = Vector((sx, -0.035, 0.094))
        t_pts = [tuple(t_p0.lerp(t_p1, k / 4.0)) for k in range(5)]
        t_rads = [(0.023, 0.0086), (0.023, 0.0092), (0.022, 0.0090), (0.021, 0.0084), (0.0185, 0.0072)]
        add_tube(bm_tng, t_pts, t_rads, segs=20)
        tongue_obj = build_mesh_obj(f"{prefix}_ShoeTongue_{side}", bm_tng, mats["shoe_tongue"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        # 5. Structured Matte Suede Heel Counter (задник) hugging the back heel cleanly
        bm_heel = bmesh.new()
        h_segs = 18
        h_steps = 5
        hrings_o, hrings_i = [], []
        for iv in range(h_steps + 1):
            t = iv / h_steps
            z = 0.022 + t * 0.050
            taper = 1.0 - 0.14 * (t ** 1.5)
            ro, ri = [], []
            for ih in range(h_segs + 1):
                u = ih / h_segs
                ang = math.radians(24.0) + u * math.radians(132.0)
                lx0, ly0 = _shoe_footprint_xy(ang, 0.99, 0.99)
                lx = lx0 * taper
                ly = ly0 * taper + 0.002 * (1.0 - taper)
                ro.append(bm_heel.verts.new((sx + lx * 1.032, ly * 1.032, z)))
                ri.append(bm_heel.verts.new((sx + lx * 0.93, ly * 0.93, z)))
            hrings_o.append(ro)
            hrings_i.append(ri)
        for iv in range(h_steps):
            for ih in range(h_segs):
                bm_heel.faces.new((hrings_o[iv][ih], hrings_o[iv][ih + 1], hrings_o[iv + 1][ih + 1], hrings_o[iv + 1][ih]))
                bm_heel.faces.new((hrings_i[iv][ih + 1], hrings_i[iv][ih], hrings_i[iv + 1][ih], hrings_i[iv + 1][ih + 1]))
        for ih in range(h_segs):
            bm_heel.faces.new((hrings_o[-1][ih], hrings_o[-1][ih + 1], hrings_i[-1][ih + 1], hrings_i[-1][ih]))
            bm_heel.faces.new((hrings_i[0][ih], hrings_i[0][ih + 1], hrings_o[0][ih + 1], hrings_o[0][ih]))
        for iv in range(h_steps):
            bm_heel.faces.new((hrings_i[iv][0], hrings_o[iv][0], hrings_o[iv + 1][0], hrings_i[iv + 1][0]))
            bm_heel.faces.new((hrings_o[iv][-1], hrings_i[iv][-1], hrings_i[iv + 1][-1], hrings_o[iv + 1][-1]))
        build_mesh_obj(f"{prefix}_ShoeHeelCounter_{side}", bm_heel, mats["shoe_heel"], col, arm_obj, default_group=f"Foot_{side}", subsurf=1)

        # 6. Flush Fabric X5-Green (#3FA535) 2-Stripe Side Appliqué (Shrinkwrapped to Upper + 1.5mm Solidify!)
        bm_acc = bmesh.new()
        s_steps = 16
        w_steps = 4
        for side_s in (-1.0, 1.0):
            for theta_base in (-0.44, -0.14):
                grid = []
                for is_ in range(s_steps + 1):
                    s = is_ / s_steps
                    t_v = 0.04 + 0.66 * s
                    theta_c = theta_base + 0.28 * s + 0.022 * math.sin(s * math.pi)
                    if s > 0.86:
                        k_tip = (s - 0.86) / 0.14
                        hw_th = 0.068 * math.sqrt(max(0.06, 1.0 - k_tip * k_tip))
                    else:
                        hw_th = 0.068
                    row = []
                    for iw in range(w_steps + 1):
                        u = (iw / w_steps) * 2.0 - 1.0
                        theta = theta_c + u * hw_th
                        ang = theta if side_s > 0 else (math.pi - theta)
                        pt = _shoe_upper_pt(sx, ang, t_v)
                        row.append(bm_acc.verts.new(pt))
                    grid.append(row)
                for is_ in range(s_steps):
                    for iw in range(w_steps):
                        v0, v1, v2, v3 = grid[is_][iw], grid[is_][iw + 1], grid[is_ + 1][iw + 1], grid[is_ + 1][iw]
                        f_nrm = (v1.co - v0.co).cross(v2.co - v0.co)
                        f_ctr = (v0.co + v1.co + v2.co + v3.co) * 0.25
                        out_ref = Vector((f_ctr.x - sx, f_ctr.y + 0.030, 0.0))
                        if f_nrm.dot(out_ref) >= 0:
                            bm_acc.faces.new((v0, v1, v2, v3))
                        else:
                            bm_acc.faces.new((v0, v3, v2, v1))

        _bake_shrinkwrapped_piece(
            f"{prefix}_ShoeX5Stripe_{side}",
            bm_acc,
            upper_obj,
            mats["shoe_green"],
            col,
            arm_obj,
            f"Foot_{side}",
            sw_offset=0.0002,
            thickness=0.0016,
            sol_offset=0.78,
        )

        # 7. Combined rest-pose surface target (Upper + Tongue) for 100%-flush Shrinkwrapped Laces & Flat Ring Eyelets!
        comb_target = _make_combined_eval_target(f"__TmpShoeSurface_{prefix}_{side}", [upper_obj, tongue_obj], col)
        t_dir = (t_p1 - t_p0).normalized()
        t_out = Vector((0.0, -t_dir.z, t_dir.y)).normalized()  # outward front normal of sloped tongue

        bm_eye_ring = bmesh.new()
        bm_eye_hole = bmesh.new()
        bm_lace = bmesh.new()

        lace_rows = ((0.16, 0.0268), (0.43, 0.0260), (0.70, 0.0248))
        ry_approx = 0.0092

        for s_t, hw in lace_rows:
            pc = t_p0.lerp(t_p1, s_t)

            # 7a. Flush flat eyelet rings + recessed dark holes seated squarely on the smooth canvas eyestay flanks (NO spheres!)
            for ex_s in (-1.0, 1.0):
                # Local frame tangent to the eyestay surface at each eyelet
                n_loc = (t_out + Vector((ex_s * 0.45, 0.0, 0.0))).normalized()
                u_loc = t_dir - n_loc * t_dir.dot(n_loc)
                u_loc.normalize()
                v_loc = n_loc.cross(u_loc).normalized()
                # Seed eyelet squarely onto the smooth side flank outside the tongue crease
                ep = pc + Vector((ex_s * hw, 0.0, 0.0)) + t_out * (ry_approx * 0.40)

                r_in = 0.0017
                r_out = 0.0033
                e_segs = 16
                ring_i, ring_o, hole_v = [], [], []
                for k in range(e_segs):
                    a = (k / e_segs) * 2.0 * math.pi
                    ca, sa = math.cos(a), math.sin(a)
                    d_xy = u_loc * ca + v_loc * sa
                    ring_i.append(bm_eye_ring.verts.new(ep + d_xy * r_in))
                    ring_o.append(bm_eye_ring.verts.new(ep + d_xy * r_out))
                    hole_v.append(bm_eye_hole.verts.new(ep + d_xy * (r_in * 1.08)))
                for k in range(e_segs):
                    kn = (k + 1) % e_segs
                    v0, v1, v2, v3 = ring_i[k], ring_o[k], ring_o[kn], ring_i[kn]
                    if (v1.co - v0.co).cross(v2.co - v0.co).dot(n_loc) >= 0:
                        bm_eye_ring.faces.new((v0, v1, v2, v3))
                    else:
                        bm_eye_ring.faces.new((v0, v3, v2, v1))
                c_h = bm_eye_hole.verts.new(ep)
                for k in range(e_segs):
                    kn = (k + 1) % e_segs
                    v0, v1, v2 = c_h, hole_v[k], hole_v[kn]
                    if (v1.co - v0.co).cross(v2.co - v0.co).dot(n_loc) >= 0:
                        bm_eye_hole.faces.new((v0, v1, v2))
                    else:
                        bm_eye_hole.faces.new((v0, v2, v1))

            # 7b. Single-sheet flat shoelace ribbon conforming 100% to the curved tongue & tucked into the eyelet holes!
            u_segs_l = 22
            w_segs_l = 4
            l_grid = []
            for iu in range(u_segs_l + 1):
                u = (iu / u_segs_l) * 2.0 - 1.0  # -1..+1 spanning center-to-center between left & right eyelets
                dome = math.sqrt(max(0.05, 1.0 - (u * 0.85) ** 2))
                # Slight natural taper right where the flat lace enters each eyelet hole
                taper_end = 0.58 if abs(u) > 0.88 else 1.0
                hw_strap = 0.0027 * taper_end
                # Seed just above the tongue/eyestay surface so NEAREST_SURFACEPOINT snaps strictly to the front surface
                p_mid = pc + Vector((u * hw, 0.0, 0.0)) + t_out * (ry_approx * dome + 0.0012)
                row = []
                for iw in range(w_segs_l + 1):
                    w = (iw / w_segs_l) * 2.0 - 1.0
                    row.append(bm_lace.verts.new(p_mid + t_dir * (w * hw_strap)))
                l_grid.append(row)
            for iu in range(u_segs_l):
                for iw in range(w_segs_l):
                    v0, v1, v2, v3 = l_grid[iu][iw], l_grid[iu + 1][iw], l_grid[iu + 1][iw + 1], l_grid[iu][iw + 1]
                    if (v1.co - v0.co).cross(v2.co - v0.co).dot(t_out) >= 0:
                        bm_lace.faces.new((v0, v1, v2, v3))
                    else:
                        bm_lace.faces.new((v0, v3, v2, v1))

        # Bake eyelets (flush 0.65mm rings), dark holes (flush), and flat embedded matte lime laces (1.5mm proud, 0.7mm embedded)!
        _bake_shrinkwrapped_piece(
            f"{prefix}_ShoeEyelets_{side}",
            bm_eye_ring,
            comb_target,
            mats["shoe_eyelet"],
            col,
            arm_obj,
            f"Foot_{side}",
            sw_offset=0.00015,
            thickness=0.0009,
            sol_offset=0.45,
        )
        _bake_shrinkwrapped_piece(
            f"{prefix}_ShoeEyeletHoles_{side}",
            bm_eye_hole,
            comb_target,
            mats["shoe_hole"],
            col,
            arm_obj,
            f"Foot_{side}",
            sw_offset=0.00005,
            thickness=0.00045,
            sol_offset=0.30,
        )
        _bake_shrinkwrapped_piece(
            f"{prefix}_ShoeLaces_{side}",
            bm_lace,
            comb_target,
            mats["shoe_lime"],
            col,
            arm_obj,
            f"Foot_{side}",
            sw_offset=0.0000,
            thickness=0.0022,
            sol_offset=0.38,  # +1.52mm proud soft flat lace, -0.68mm embedded into tongue -> ZERO gap possible!
            bevel_width=0.00055,
        )

        # Clean up temporary Shrinkwrap target mesh/object
        tmp_mesh = comb_target.data
        bpy.data.objects.remove(comb_target, do_unlink=True)
        bpy.data.meshes.remove(tmp_mesh)


def build_charity_heart5_emblem(arm_obj, col, mats, center, prefix):
    """Stitched felt coral heart with crisp unmistakable bold white '5' (ZERO apple/leaf!)."""
    cx, cy, cz = center
    bm_heart = bmesh.new()
    steps = 34
    layers = [(-0.15, 0.58), (-0.08, 0.90), (0.0, 1.00), (0.08, 0.90), (0.15, 0.58)]
    sc = 0.035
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
    build_mesh_obj(f"{prefix}_FeltHeart", bm_heart, mats["felt_heart"], col, arm_obj, default_group="Chest", subsurf=1)

    bm5 = bmesh.new()
    s5 = 0.0162
    rad5 = (0.0032, 0.0027)

    def hpt(lx, lz):
        return Vector((cx, cy, cz)) + rot_h @ Vector((lx * s5, -0.0076, lz * s5))

    add_tube(bm5, [hpt(0.55, 0.72), hpt(0.05, 0.72), hpt(-0.44, 0.72)], [rad5] * 3, segs=12)
    add_tube(bm5, [hpt(-0.44, 0.72), hpt(-0.44, 0.40), hpt(-0.44, 0.12)], [rad5] * 3, segs=12)
    add_ellipsoid(bm5, hpt(-0.44, 0.72), (0.0033, 0.0029, 0.0033), u_segs=10, v_segs=8)
    b_pts = [
        hpt(-0.44, 0.12), hpt(-0.04, 0.22), hpt(0.40, 0.10),
        hpt(0.54, -0.22), hpt(0.35, -0.58), hpt(-0.08, -0.72), hpt(-0.48, -0.56),
    ]
    add_tube(bm5, b_pts, [rad5] * len(b_pts), segs=12)
    build_mesh_obj(f"{prefix}_FeltFive", bm5, mats["felt_white"], col, arm_obj, default_group="Chest", subsurf=0)


def build_hoodie_belly_and_arms(arm_obj, col, mats, hoodie_mat, rib_mat, cord_mat, paw_mat, prefix):
    """Full-body plush torso (z=0.225..0.565) with cream plush belly peek, cozy open-front
    knitted hoodie, sculpted ribbed cuffs/hem/placket, draped hood (ZERO neck gap!),
    lime knitted drawstrings, felt heart-5 patch, and rigged cozy mitten-paws."""
    z0 = 0.225

    def torso_w(_i, co):
        w = min(1.0, max(0.0, (co.z - (z0 + 0.025)) / 0.13))
        return [("Chest", w), ("Pelvis", 1.0 - w)]

    # 1. Plump Cream Plush Belly (with center running-stitch plush seam!)
    bm_belly = bmesh.new()
    uv_seam_b = bm_belly.loops.layers.uv.new("UV_Seam")
    b_u, b_v = 36, 22
    brows = []
    bseam = {}
    for iv in range(b_v + 1):
        t = iv / b_v
        phi = -math.pi * 0.46 + t * (math.pi * 0.92)
        cp, sp = math.cos(phi), math.sin(phi)
        z = (z0 + 0.172) + sp * 0.172
        rx = 0.166 * (0.35 + 0.65 * cp)
        ry = 0.154 * (0.35 + 0.65 * cp)
        row = []
        for iu in range(b_u):
            th = (iu / b_u) * 2.0 * math.pi
            pt = Vector((math.cos(th) * rx, -0.008 + math.sin(th) * ry, z))
            d_s = abs(pt.x) if pt.y < 0.0 else 1.0
            u_s = (pt.z - z0) * 1.0
            if d_s < 0.008:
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
    cb = bm_belly.verts.new((0.0, -0.008, z0 + 0.002))
    ct = bm_belly.verts.new((0.0, -0.008, z0 + 0.344))
    bseam[cb] = (1.0, 0.0)
    bseam[ct] = (1.0, 0.34)
    for iu in range(b_u):
        iun = (iu + 1) % b_u
        f0 = bm_belly.faces.new((cb, brows[0][iun], brows[0][iu]))
        f1 = bm_belly.faces.new((ct, brows[-1][iu], brows[-1][iun]))
        for f in (f0, f1):
            for loop in f.loops:
                loop[uv_seam_b].uv = bseam[loop.vert]
    build_mesh_obj(f"{prefix}_CreamBelly", bm_belly, mats["plush_cream_seamed"], col, arm_obj, weight_fn=torso_w, subsurf=1)

    # 2. Tailored Open-Front Knitted Hoodie Shell (~38 deg reveal of plump cream belly!)
    bm_hoodie = bmesh.new()
    z_steps, a_steps = 18, 42
    thickness = 0.017
    gap_half = math.radians(19.5)

    outer_rings, inner_rings = [], []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = (z0 + 0.034) + t * 0.304
        if t < 0.18:
            sub = t / 0.18
            prof = 0.96 + 0.07 * math.sin(sub * math.pi * 0.5)
        elif t < 0.70:
            sub = (t - 0.18) / 0.52
            prof = 1.03 + 0.03 * math.sin(sub * math.pi)
        else:
            sub = (t - 0.70) / 0.30
            prof = 1.03 - 0.21 * (sub * sub)

        local_gap = gap_half * (0.86 + 0.25 * t)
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
    build_mesh_obj(f"{prefix}_HoodieTorso", bm_hoodie, hoodie_mat, col, arm_obj, weight_fn=torso_w, subsurf=1)

    # 3. Sculpted Ribbed Waist Hem + Ribbed Front Plackets
    bm_hem = bmesh.new()
    rib_count = 54
    hem_steps = 4
    h_rings, h_in_rings = [], []
    for iz in range(hem_steps + 1):
        t = iz / hem_steps
        z = z0 + t * 0.042
        bulge = 1.0 + 0.03 * math.sin(t * math.pi)
        local_gap = gap_half * 0.86
        a0 = -math.pi * 0.5 + local_gap
        a1 = 1.5 * math.pi - local_gap
        ro, ri = [], []
        for ir in range(rib_count + 1):
            u = ir / rib_count
            ang = a0 + u * (a1 - a0)
            rib = 0.0042 if (ir % 2 == 0) else -0.0028
            ro.append(bm_hem.verts.new((math.cos(ang) * (0.178 + rib) * bulge, -0.006 + math.sin(ang) * (0.160 + rib) * bulge, z)))
            ri.append(bm_hem.verts.new((math.cos(ang) * 0.148, -0.006 + math.sin(ang) * 0.134, z)))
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
            z = (z0 + 0.020) + t * 0.316
            local_gap = gap_half * (0.86 + 0.25 * t)
            ang = (-math.pi * 0.5 + local_gap) if sx > 0 else (-math.pi * 0.5 - local_gap)
            prof = 0.96 + 0.07 * math.sin(min(1.0, t / 0.18) * math.pi * 0.5) if t < 0.18 else (
                1.03 + 0.03 * math.sin(((t - 0.18) / 0.52) * math.pi) if t < 0.70 else 1.03 - 0.21 * (((t - 0.70) / 0.30) ** 2)
            )
            rx = 0.176 * prof
            ry = 0.160 * prof
            y_off = -0.008 * math.sin(t * math.pi)
            p_pts.append((math.cos(ang) * rx, y_off + math.sin(ang) * ry, z))
            p_rads.append((0.0132, 0.0118))
        add_tube(bm_hem, p_pts, p_rads, segs=12)
    build_mesh_obj(f"{prefix}_HoodieRibHem", bm_hem, rib_mat, col, arm_obj, weight_fn=torso_w, subsurf=1)

    # 4. Cozy Draped Plush Knit Hood Collar (tucked snugly directly under cheeks -> ZERO neck!)
    bm_hood = bmesh.new()
    h_pts, h_rads = [], []
    n_h = 26
    for k in range(n_h):
        u = k / (n_h - 1)
        ang = math.radians(-68.0) + u * math.radians(316.0)
        ca, sa = math.cos(ang), math.sin(ang)
        rx = 0.154 + 0.026 * max(0.0, sa)
        ry = 0.150 + 0.032 * max(0.0, sa)
        z = (z0 + 0.336) + 0.016 * max(0.0, sa) - 0.010 * max(0.0, -sa)
        h_pts.append((ca * rx, sa * ry, z))
        tr = 0.035 + 0.015 * max(0.0, sa)
        h_rads.append((tr, tr * 0.85))
    add_tube(bm_hood, h_pts, h_rads, segs=18, cap_start=True, cap_end=True)
    add_ellipsoid(bm_hood, (0.0, 0.158, z0 + 0.296), (0.144, 0.068, 0.088), rot=(0.24, 0.0, 0.0), u_segs=22, v_segs=14)
    build_mesh_obj(f"{prefix}_HoodCollar", bm_hood, hoodie_mat, col, arm_obj, default_group="Chest", subsurf=1)

    # 5. Vibrant Lime Knitted Drawstrings with Plush Knotted Ends
    bm_cord = bmesh.new()
    for sx in (-1.0, 1.0):
        pts = [
            (sx * 0.068, -0.145, z0 + 0.328),
            (sx * 0.075, -0.168, z0 + 0.280),
            (sx * 0.079, -0.177, z0 + 0.226),
            (sx * 0.076, -0.175, z0 + 0.186),
        ]
        add_tube(bm_cord, pts, [(0.0072, 0.0072)] * 4, segs=12)
        add_ellipsoid(bm_cord, (sx * 0.076, -0.175, z0 + 0.178), (0.0110, 0.0106, 0.0130), u_segs=12, v_segs=8)
    build_mesh_obj(f"{prefix}_Drawstrings", bm_cord, cord_mat, col, arm_obj, default_group="Chest", subsurf=1)

    # 6. Stitched Felt Coral Heart + Bold White "5" Emblem
    build_charity_heart5_emblem(arm_obj, col, mats, (0.124, -0.152, z0 + 0.242), prefix)

    # 7. Rigged Knit Sleeves, Sculpted Ribbed Cuffs & Plush Mitten-Paws (clean diagonal rest for posing!)
    for side, sx in (("L", 1.0), ("R", -1.0)):
        bm_sl = bmesh.new()
        s_pts = [
            (sx * 0.136, 0.000, 0.495),
            (sx * 0.205, -0.004, 0.448),
            (sx * 0.262, -0.010, 0.400),
            (sx * 0.305, -0.016, 0.358),
        ]
        s_rads = [(0.074, 0.070), (0.067, 0.064), (0.059, 0.057), (0.053, 0.051)]
        add_tube(bm_sl, s_pts, s_rads, segs=22)

        def sleeve_w(_i, co, s_tag=side, sign=sx):
            ax = co.x * sign
            if ax < 0.168:
                w = min(1.0, max(0.0, (ax - 0.132) / 0.036))
                return [(f"UpperArm_{s_tag}", w), ("Chest", 1.0 - w)]
            if ax < 0.222:
                return [(f"UpperArm_{s_tag}", 1.0)]
            if ax < 0.262:
                w = (ax - 0.222) / 0.040
                return [(f"Forearm_{s_tag}", w), (f"UpperArm_{s_tag}", 1.0 - w)]
            return [(f"Forearm_{s_tag}", 1.0)]

        build_mesh_obj(f"{prefix}_Sleeve_{side}", bm_sl, hoodie_mat, col, arm_obj, weight_fn=sleeve_w, subsurf=1)

        cuff_dir = (Vector(s_pts[-1]) - Vector(s_pts[-2])).normalized()
        cuff_center = Vector(s_pts[-1]) + cuff_dir * 0.008
        bm_cf = bmesh.new()
        add_ribbed_cuff(bm_cf, cuff_center, cuff_dir, 0.051, 0.040, ribs=20, rib_depth=0.0044)
        build_mesh_obj(f"{prefix}_Cuff_{side}", bm_cf, rib_mat, col, arm_obj, default_group=f"Forearm_{side}", subsurf=1)

        # Cute Plush Mitten-Paw (ZERO realistic splayed fingers, zero pole artifacts!)
        bm_paw = bmesh.new()
        paw_c = cuff_center + cuff_dir * 0.048
        paw_rot = cuff_dir.to_track_quat("-Z", "Y").to_euler()
        add_ellipsoid(bm_paw, paw_c, (0.043, 0.039, 0.049), rot=paw_rot, u_segs=22, v_segs=14)
        thumb_c = paw_c + Vector((-sx * 0.025, -0.022, 0.014))
        add_ellipsoid(bm_paw, thumb_c, (0.0185, 0.0175, 0.0220), rot=(0.30, -sx * 0.35, 0.0), u_segs=14, v_segs=10)
        build_mesh_obj(f"{prefix}_MittenPaw_{side}", bm_paw, paw_mat, col, arm_obj, default_group=f"Hand_{side}", subsurf=1)


# ---------------------------------------------------------------------------
# Shared Plush Head Core (D plush seams/velour + C optical lens eyes & friendly expression!)
# ---------------------------------------------------------------------------
def build_plush_head_core(arm_obj, col, mats, head_mat, prefix, snout_protrude=0.034, hedgehog_snout=False):
    """Sculpted chubby-oval stuffed plush head (~44% of full standing height):
    - Smooth rounded plush cheeks, short rounded muzzle (or softly tapered hedgehog nose-snout),
      visible plush crown & cheek seams
    - C-style sculpted soft eyelid sockets + optical glossy black lens eyes (~19% head width,
      larger & friendlier than small beads, NOT giant saucers!) catching a big clean studio highlight
    - Neat plump embroidered cocoa nose + friendly warm C+D stitched smile (NO eyebrows!)"""
    hc = Vector((0.0, 0.0, 0.768))
    rx_base, ry_base, rz_base = 0.233, 0.215, 0.210

    # C-style eye placement & optical-axis socket specs on the ACTUAL deformed plush face!
    # Head width ~0.502 -> visible eye width ~0.098 (~19% head width, matching C v2's friendly eyes — NOT tiny beads, NOT saucers!)
    rad_h = 0.0495
    rad_v = 0.0525
    rad_d = 0.0385
    eye_specs = []
    for sx in (-1.0, 1.0):
        ex = sx * 0.088
        ez = hc.z - 0.015
        ux = ex / (rx_base * 1.04)
        uz = (ez - hc.z) / rz_base
        uy = -math.sqrt(max(0.05, 1.0 - ux * ux - uz * uz))
        # Account for forward cheek/muzzle plush fullness (-0.014 in Y) so lens is NEVER buried deep inside socket!
        ey = uy * ry_base - 0.014
        surf_pt = Vector((ex, ey, ez))
        axis_dir = Vector((sx * 0.13, -0.991, -0.02)).normalized()
        right_dir = Vector((0.0, 0.0, 1.0)).cross(axis_dir).normalized()
        up_dir = axis_dir.cross(right_dir).normalized()
        eye_specs.append((sx, surf_pt, axis_dir, right_dir, up_dir))

    bm = bmesh.new()
    uv_seam = bm.loops.layers.uv.new("UV_Seam")
    uv_mask = bm.loops.layers.uv.new("UV_Mask")

    u_segs, v_segs = 104, 66
    rings = []
    vert_seam = {}
    vert_mask = {}

    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)

        cheek_w = 1.0 + 0.085 * math.exp(-((sp + 0.22) / 0.48) ** 2)
        crown_soft = 1.0 - 0.035 * max(0.0, sp) ** 1.8
        rx = rx_base * cheek_w * crown_soft
        ry = ry_base * (1.0 + 0.040 * math.exp(-((sp + 0.20) / 0.45) ** 2))
        rz = rz_base

        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            front = max(0.0, -s_th)

            # Broad, smooth chubby plush cheeks
            cheek_lobe = (front ** 1.5) * math.exp(-((sp + 0.26) / 0.36) ** 2) * math.exp(-((abs(c_th) - 0.46) / 0.42) ** 2)
            pt.y -= 0.017 * cheek_lobe
            pt.x += (0.006 if c_th >= 0 else -0.006) * cheek_lobe

            # Rounded pillowy plush muzzle (for Hedgehog: cute softly-tapered forward nose-snout!)
            if hedgehog_snout:
                snout_base = (front ** 2.0) * math.exp(-((sp + 0.22) / 0.28) ** 2) * math.exp(-(c_th / 0.46) ** 2)
                snout_tip = (front ** 3.6) * math.exp(-((sp + 0.20) / 0.17) ** 2) * math.exp(-(c_th / 0.26) ** 2)
                pt.y -= (0.036 * snout_base + (snout_protrude - 0.036) * snout_tip)
                pt.z += 0.004 * snout_tip - 0.002 * snout_base
            else:
                snout_mask = (front ** 2.2) * math.exp(-((sp + 0.22) / 0.26) ** 2) * math.exp(-(c_th / 0.44) ** 2)
                pt.y -= snout_protrude * snout_mask
                pt.z -= 0.003 * snout_mask

            forehead_puff = (front ** 1.8) * math.exp(-((sp - 0.36) / 0.38) ** 2) * math.exp(-(c_th / 0.68) ** 2)
            pt.y -= 0.008 * forehead_puff

            # C-style sculpted soft recessed eye sockets with plush upper/lower eyelid rim!
            for _sx, surf_pt, axis_dir, right_dir, up_dir in eye_specs:
                delta = pt - surf_pt
                if delta.dot(axis_dir) > -0.09:
                    lx = delta.dot(right_dir)
                    lz = delta.dot(up_dir)
                    lz_eff = lz * (1.06 if lz < 0 else 1.0)
                    rn = math.sqrt((lx / (rad_h * 1.03)) ** 2 + (lz_eff / (rad_v * 1.03)) ** 2)
                    if rn < 1.52:
                        recess = 0.028 * math.exp(-((rn / 0.94) ** 5.2))
                        lid_profile = (
                            1.0
                            + 0.36 * max(0.0, lz / max(rad_v, 1e-4))
                            + 0.18 * max(0.0, -lz / max(rad_v, 1e-4))
                        )
                        rim = 0.0058 * lid_profile * math.exp(-(((rn - 1.06) / 0.14) ** 2))
                        pt += axis_dir * (rim - recess)

            # Soft smile dimple matching our friendly C+D curved smile!
            if pt.y < -0.15 and abs(pt.x) < 0.058 and (hc.z - 0.112) < pt.z < (hc.z - 0.035):
                ax = abs(pt.x)
                smile_z = (hc.z - 0.078) + 0.014 * ((ax / 0.039) ** 2)
                d_smile = abs(pt.z - smile_z) if ax < 0.044 else 1.0
                d_phil = math.hypot(pt.x, max(0.0, pt.z - (hc.z - 0.054)) + max(0.0, (hc.z - 0.076) - pt.z))
                d_m = min(d_smile, d_phil)
                if d_m < 0.013:
                    pt += (pt - hc).normalized() * (-0.0034 * math.exp(-((d_m / 0.0058) ** 2)))

            # Sagittal crown plush seam (fades neatly above eye line) + side gusset seams
            if pt.z > (hc.z + 0.024) or pt.y > 0.02:
                d_sag = abs(pt.x)
                u_sag = math.atan2(pt.z - hc.z, pt.y) * 0.22
                fore_fade = smoothstep(hc.z + 0.038, hc.z + 0.096, pt.z) if pt.y < -0.05 else 1.0
                d_sag = d_sag / max(0.04, fore_fade) if fore_fade < 0.99 else d_sag
            else:
                d_sag = 1.0
                u_sag = 0.0

            gusset_y = -0.012 + 0.065 * ((pt.z - hc.z) / 0.22) ** 2
            d_gus = abs(pt.y - gusset_y) if abs(pt.x) > 0.12 else 1.0
            u_gus = (pt.z - hc.z) * 1.15

            d_min, u_min = (d_sag, u_sag) if d_sag <= d_gus else (d_gus, u_gus)
            if d_min < 0.011:
                tuck = 0.0022 * math.exp(-((d_min / 0.0046) ** 2))
                pt -= (pt - hc).normalized() * tuck

            # Soft feathered cream face/muzzle mask:
            # - Squirrel: warm cream strictly on lower muzzle/chin below C eyes
            # - Hedgehog: classic cream face mask framing eyes/cheeks/snout, while forehead, crown & sides are chestnut-ginger!
            if hedgehog_snout:
                mz_x = pt.x / 0.166
                mz_z = (pt.z - (hc.z - 0.036)) / 0.132
                mz_r = math.sqrt(mz_x * mz_x + mz_z * mz_z)
                muzzle_front = smoothstep(-0.045, -0.145, pt.y)
                # Keep upper forehead & crown rich chestnut-ginger matching quills!
                forehead_guard = smoothstep(hc.z + 0.088, hc.z + 0.036, pt.z)
                cream_mask = (1.0 - smoothstep(0.80, 1.06, mz_r)) * muzzle_front * forehead_guard
            else:
                mz_x = pt.x / 0.130
                mz_z = (pt.z - (hc.z - 0.100)) / 0.080
                mz_r = math.sqrt(mz_x * mz_x + mz_z * mz_z)
                muzzle_front = smoothstep(-0.075, -0.170, pt.y)
                eye_guard = smoothstep(hc.z - 0.042, hc.z - 0.072, pt.z)
                cream_mask = (1.0 - smoothstep(0.78, 1.08, mz_r)) * muzzle_front * (0.25 + 0.75 * eye_guard)

            # Soft rosy cheek blush on plump lower cheeks below outer eye corners
            blush_l = math.exp(-(((pt.x - 0.136) / 0.046) ** 2 + ((pt.z - (hc.z - 0.066)) / 0.028) ** 2)) * muzzle_front
            blush_r = math.exp(-(((pt.x + 0.136) / 0.046) ** 2 + ((pt.z - (hc.z - 0.066)) / 0.028) ** 2)) * muzzle_front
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

    build_mesh_obj(f"{prefix}_Head", bm, head_mat, col, arm_obj, default_group="Head", subsurf=1)

    # --- C-Style Recessed Optical Black Lens Eyes (full ~19% friendly size, snug inside sculpted eyelid rims!) ---
    bm_eyes = bmesh.new()
    for _sx, surf_pt, axis_dir, _r, _u in eye_specs:
        # Seat lens dome cleanly flush with sculpted socket opening (NEVER swallowed deep inside!)
        lens_center = surf_pt - axis_dir * 0.021
        rot_e = axis_dir.to_track_quat("-Y", "Z").to_euler()
        add_ellipsoid(
            bm_eyes,
            lens_center,
            radii=(rad_h, rad_d, rad_v),
            rot=rot_e,
            u_segs=36,
            v_segs=24,
        )
    build_mesh_obj(f"{prefix}_EyesOpticalLens", bm_eyes, mats["bead_eye"], col, arm_obj, default_group="Head", subsurf=1)

    # --- Neat Plump Embroidered Cocoa Button-Nose (C's neat proportion + D's embroidery) ---
    bm_nose = bmesh.new()
    n_z = hc.z - (0.044 if hedgehog_snout else 0.050)
    n_y = -0.214 - snout_protrude
    if hedgehog_snout:
        # Cute plump dark cocoa hedgehog button-nose perched right at the tapered snout tip!
        add_ellipsoid(bm_nose, (0.0, n_y - 0.003, n_z), (0.0205, 0.0155, 0.0145), rot=(0.12, 0.0, 0.0), u_segs=22, v_segs=14)
    else:
        add_tube(
            bm_nose,
            [(-0.015, n_y + 0.005, n_z + 0.004), (0.0, n_y - 0.002, n_z + 0.005), (0.015, n_y + 0.005, n_z + 0.004)],
            [(0.0085, 0.0068), (0.0112, 0.0088), (0.0085, 0.0068)],
            segs=16,
        )
        add_ellipsoid(bm_nose, (0.0, n_y - 0.001, n_z - 0.002), (0.0180, 0.0108, 0.0112), rot=(0.18, 0.0, 0.0), u_segs=20, v_segs=12)
        add_ellipsoid(bm_nose, (0.0, n_y + 0.001, n_z - 0.007), (0.0102, 0.0078, 0.0072), u_segs=14, v_segs=10)
    build_mesh_obj(f"{prefix}_EmbroideredNose", bm_nose, mats["emb_nose"], col, arm_obj, default_group="Head", subsurf=1)

    # --- Friendly Warm C+D Stitched Smile (clearly visible warm upturned smile from BOTH front & 3/4!) ---
    bm_smile = bmesh.new()
    sy_base = (-0.262 if hedgehog_snout else (n_y + 0.001))
    sz_ref = (hc.z - 0.054) if hedgehog_snout else n_z
    # Delicate short vertical stitch connecting nose underside to warm smile
    add_tube(
        bm_smile,
        [(0.0, (n_y + sy_base) * 0.5 if hedgehog_snout else sy_base, sz_ref - 0.005),
         (0.0, sy_base - 0.003, sz_ref - 0.017),
         (0.0, sy_base - 0.002, sz_ref - 0.026)],
        [(0.0023, 0.0020), (0.0026, 0.0023), (0.0024, 0.0021)],
        segs=10,
    )
    # Warm friendly gently upturned stitched smile curve hugging outside the curved muzzle surface!
    s_pts = [
        (-0.042, sy_base + 0.009, sz_ref - 0.015),
        (-0.026, sy_base + 0.001, sz_ref - 0.025),
        (-0.011, sy_base - 0.002, sz_ref - 0.029),
        (0.000, sy_base - 0.002, sz_ref - 0.027),
        (0.011, sy_base - 0.002, sz_ref - 0.029),
        (0.026, sy_base + 0.001, sz_ref - 0.025),
        (0.042, sy_base + 0.009, sz_ref - 0.015),
    ]
    s_rads = [
        (0.0020, 0.0018), (0.0028, 0.0025), (0.0030, 0.0026),
        (0.0028, 0.0025), (0.0030, 0.0026), (0.0028, 0.0025), (0.0020, 0.0018),
    ]
    add_tube(bm_smile, s_pts, s_rads, segs=10)
    build_mesh_obj(f"{prefix}_StitchedSmile", bm_smile, mats["emb_smile"], col, arm_obj, default_group="Head", subsurf=1)
    return hc


# ---------------------------------------------------------------------------
# CHARACTER 1: SQUIRREL ("Белка-Выручайка" — Mix D + C Full Body)
# ---------------------------------------------------------------------------
def build_squirrel(col, mats):
    arm_obj = create_character_armature("Rig_Squirrel", col, has_tail=True)
    p = "SQ"

    build_pants_and_sneakers(arm_obj, col, mats, mats["knit_pants_charcoal"], p)
    build_hoodie_belly_and_arms(
        arm_obj, col, mats,
        hoodie_mat=mats["knit_x5_green"],
        rib_mat=mats["knit_x5_rib"],
        cord_mat=mats["knit_lime"],
        paw_mat=mats["sq_ginger"],
        prefix=p,
    )
    build_plush_head_core(arm_obj, col, mats, mats["sq_head"], p, snout_protrude=0.034)

    # --- Rounded Stuffed Squirrel Ears + Stitched Cream Inner + Chestnut-Ginger Pom-Poms ---
    bm_ears = bmesh.new()
    uv_seam_e = bm_ears.loops.layers.uv.new("UV_Seam")
    bm_inner = bmesh.new()
    uv_seam_in = bm_inner.loops.layers.uv.new("UV_Seam")
    bm_pom = bmesh.new()

    for sx in (-1.0, 1.0):
        ear_pivot = Vector((sx * 0.146, 0.004, 0.918))
        ear_rot = Euler((0.05, sx * 0.25, -sx * 0.14), "XYZ").to_matrix()

        u_e, v_e = 36, 20
        erows = []
        vseam = {}
        for iv in range(v_e + 1):
            t = iv / v_e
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
        vt = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.126)))
        vb = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, -0.036)))
        vseam[vt] = (0.0005, 0.24)
        vseam[vb] = (1.0, 0.0)
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            ft = bm_ears.faces.new((vt, erows[-1][iu], erows[-1][iun]))
            fb = bm_ears.faces.new((vb, erows[0][iun], erows[0][iu]))
            for f in (ft, fb):
                for loop in f.loops:
                    loop[uv_seam_e].uv = vseam[loop.vert]

        # Cream inner ear patch with neat perimeter seam
        in_u, in_v = 26, 14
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

        # Round plump chestnut-ginger velour pom-pom nestled onto ear tip
        pom_c = ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.130))
        pu, pv = 28, 18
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
                local = Vector((math.cos(th) * cp * 0.032 * puff, math.sin(th) * cp * 0.030 * puff, sp * 0.0295 * puff))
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

    build_mesh_obj(f"{p}_Ears", bm_ears, mats["sq_ginger_seamed"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_EarsInner", bm_inner, mats["plush_ear_inner"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_EarPompoms", bm_pom, mats["sq_pompom"], col, arm_obj, default_group="Head", subsurf=1)

    # --- Sculpted Two-Tone Curled S-Tail (rich ginger -> soft cream curled tip + stitched plush seam!) ---
    bm_tail = bmesh.new()
    uv_seam_t = bm_tail.loops.layers.uv.new("UV_Seam")
    uv_mask_t = bm_tail.loops.layers.uv.new("UV_Mask")

    spine = [
        (0.012, 0.140, 0.285),
        (0.088, 0.245, 0.365),
        (0.178, 0.320, 0.505),
        (0.240, 0.335, 0.675),
        (0.262, 0.285, 0.840),
        (0.252, 0.220, 0.960),
        (0.266, 0.210, 1.032),
        (0.305, 0.240, 1.042),
        (0.332, 0.285, 1.005),
        (0.336, 0.318, 0.955),
    ]
    radii = [
        (0.052, 0.050),
        (0.088, 0.082),
        (0.122, 0.112),
        (0.140, 0.126),
        (0.136, 0.122),
        (0.112, 0.102),
        (0.088, 0.080),
        (0.066, 0.060),
        (0.044, 0.040),
        (0.024, 0.022),
    ]
    vecs = [Vector(pt) for pt in spine]
    n = len(vecs)
    segs = 32
    rings = []
    vseam, vmask = {}, {}
    prev_nrm = None

    for i in range(n):
        if i == 0:
            tan = (vecs[1] - vecs[0]).normalized()
        elif i == n - 1:
            tan = (vecs[-1] - vecs[-2]).normalized()
        else:
            tan = (vecs[i + 1] - vecs[i - 1]).normalized()
        if prev_nrm is None:
            nrm = tan.cross(Vector((1, 0, 0))).normalized()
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

            # Predominantly rich warm ginger (~80% #D9662A!) — warm cream ONLY on curled tip & narrow inner rim!
            tip_cream = smoothstep(0.76, 0.94, t_len)
            inner_cream = smoothstep(0.72, 0.96, -ca) * smoothstep(0.18, 0.38, t_len) * 0.56
            cream_val = min(1.0, max(tip_cream, inner_cream))

            # Visible plush seam along outer ginger spine
            d_seam = abs(sa) * ry * 1.15 if ca > 0.25 else 1.0
            if d_seam < 0.009:
                tuck = 0.0020 * math.exp(-((d_seam / 0.0045) ** 2))
                pt -= (nrm * ca + binrm * sa) * tuck

            v = bm_tail.verts.new(pt)
            vseam[v] = (min(1.0, d_seam), t_len * 0.90)
            vmask[v] = (cream_val, 0.0)
            row.append(v)
        rings.append(row)

    for i in range(n - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_tail.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            for loop in f.loops:
                loop[uv_seam_t].uv = vseam[loop.vert]
                loop[uv_mask_t].uv = vmask[loop.vert]

    c0 = bm_tail.verts.new(vecs[0] - (vecs[1] - vecs[0]).normalized() * 0.026)
    c1 = bm_tail.verts.new(vecs[-1] + (vecs[-1] - vecs[-2]).normalized() * 0.022)
    vseam[c0], vmask[c0] = (1.0, 0.0), (0.0, 0.0)
    vseam[c1], vmask[c1] = (0.001, 0.94), (1.0, 0.0)
    for s in range(segs):
        sn = (s + 1) % segs
        for f in (bm_tail.faces.new((c0, rings[0][sn], rings[0][s])), bm_tail.faces.new((c1, rings[-1][s], rings[-1][sn]))):
            for loop in f.loops:
                loop[uv_seam_t].uv = vseam[loop.vert]
                loop[uv_mask_t].uv = vmask[loop.vert]

    def tail_w(_i, co):
        if co.z < 0.48:
            return [("Tail_01", 1.0)]
        if co.z < 0.76:
            w = (co.z - 0.48) / 0.28
            return [("Tail_02", w), ("Tail_01", 1.0 - w)]
        w = min(1.0, (co.z - 0.76) / 0.22)
        return [("Tail_03", w), ("Tail_02", 1.0 - w)]

    build_mesh_obj(f"{p}_PlushTail", bm_tail, mats["sq_tail"], col, arm_obj, weight_fn=tail_w, subsurf=1)
    return arm_obj


# ---------------------------------------------------------------------------
# CHARACTER 2: HEDGEHOG ("Ёжик-Выручайка" — Matching Mix D + C Plush Companion!)
# ---------------------------------------------------------------------------
def build_hedgehog(col, mats):
    arm_obj = create_character_armature("Rig_Hedgehog", col, has_tail=False)
    p = "HG"

    # Matching calm X5-green knitted hoodie (~#3FA535) like Squirrel + lime drawstrings + navy joggers!
    build_pants_and_sneakers(arm_obj, col, mats, mats["knit_pants_navy"], p)
    build_hoodie_belly_and_arms(
        arm_obj, col, mats,
        hoodie_mat=mats["knit_x5_green"],
        rib_mat=mats["knit_x5_rib"],
        cord_mat=mats["knit_lime"],
        paw_mat=mats["hg_paw"],
        prefix=p,
    )
    # Snout ~20% longer (0.078 -> 0.095) so hedgehog snout clearly protrudes in 3/4 & side!
    hc = build_plush_head_core(arm_obj, col, mats, mats["hg_head"], p, snout_protrude=0.095, hedgehog_snout=True)

    # --- Compact Small Rounded Plush Hedgehog Ears (~32% smaller & tucked lower so quill silhouette dominates!) ---
    bm_ears = bmesh.new()
    uv_seam_e = bm_ears.loops.layers.uv.new("UV_Seam")
    bm_inner = bmesh.new()
    uv_seam_in = bm_inner.loops.layers.uv.new("UV_Seam")

    for sx in (-1.0, 1.0):
        ep = Vector((sx * 0.214, -0.028, hc.z + 0.056))
        erot = Euler((0.04, sx * 0.22, -sx * 0.28), "XYZ").to_matrix()
        u_e, v_e = 26, 14
        erows = []
        vseam = {}
        for iv in range(v_e + 1):
            t = iv / v_e
            phi = -math.pi * 0.45 + t * math.pi * 0.90
            cp, sp = math.cos(phi), math.sin(phi)
            rx = 0.038 * cp
            ry = 0.022 * cp
            rz = 0.040 * sp
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                lx = ca * max(rx, 0.004)
                ly = sa * max(ry, 0.004)
                if sa < 0:
                    ly *= 0.80
                d_edge = abs(sa) * 0.020
                pt = ep + erot @ Vector((lx, ly, rz))
                v = bm_ears.verts.new(pt)
                vseam[v] = (min(1.0, d_edge), (t + (0.0 if ca >= 0 else 0.5)) * 0.14)
                row.append(v)
            erows.append(row)
        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                f = bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))
                for loop in f.loops:
                    loop[uv_seam_e].uv = vseam[loop.vert]
        vt = bm_ears.verts.new(ep + erot @ Vector((0, 0, 0.040)))
        vb = bm_ears.verts.new(ep + erot @ Vector((0, 0, -0.040)))
        vseam[vt] = (0.001, 0.15)
        vseam[vb] = (1.0, 0.0)
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            for f in (bm_ears.faces.new((vt, erows[-1][iu], erows[-1][iun])), bm_ears.faces.new((vb, erows[0][iun], erows[0][iu]))):
                for loop in f.loops:
                    loop[uv_seam_e].uv = vseam[loop.vert]

        # Small soft cream stitched inner ear pad
        iu_n, iv_n = 18, 10
        irows = []
        ivseam = {}
        for iv in range(iv_n + 1):
            t = iv / iv_n
            phi = -math.pi * 0.44 + t * math.pi * 0.88
            cp, sp = math.cos(phi), math.sin(phi)
            row = []
            for iu in range(iu_n):
                ang = (iu / iu_n) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                lx = ca * max(0.024 * cp, 0.003)
                ly = -0.013 + sa * max(0.009 * cp, 0.003)
                pt = ep + erot @ Vector((lx, ly, 0.025 * sp))
                v = bm_inner.verts.new(pt)
                ivseam[v] = (min(1.0, abs(sa + 0.25) * 0.014), t * 0.10)
                row.append(v)
            irows.append(row)
        for iv in range(iv_n):
            for iu in range(iu_n):
                iun = (iu + 1) % iu_n
                f = bm_inner.faces.new((irows[iv][iu], irows[iv][iun], irows[iv + 1][iun], irows[iv + 1][iu]))
                for loop in f.loops:
                    loop[uv_seam_in].uv = ivseam[loop.vert]
        vt_i = bm_inner.verts.new(ep + erot @ Vector((0, -0.013, 0.025)))
        vb_i = bm_inner.verts.new(ep + erot @ Vector((0, -0.013, -0.025)))
        ivseam[vt_i], ivseam[vb_i] = (0.001, 0.12), (0.001, 0.0)
        for iu in range(iu_n):
            iun = (iu + 1) % iu_n
            for f in (bm_inner.faces.new((vt_i, irows[-1][iu], irows[-1][iun])), bm_inner.faces.new((vb_i, irows[0][iun], irows[0][iu]))):
                for loop in f.loops:
                    loop[uv_seam_in].uv = ivseam[loop.vert]

    build_mesh_obj(f"{p}_Ears", bm_ears, mats["hg_ear_outer"], col, arm_obj, default_group="Head", subsurf=1)
    build_mesh_obj(f"{p}_EarsInner", bm_inner, mats["plush_ear_inner"], col, arm_obj, default_group="Head", subsurf=1)

    # --- Soft Stuffed Plush Velvet Petal/Teardrop Quills Sweeping Back & Down Occiput + Upper Back! ---
    # Inner plush velour cap covering crown, occiput & nape cleanly (zero scalp gaps!)
    bm_cap = bmesh.new()
    add_ellipsoid(bm_cap, (0.0, 0.044, hc.z + 0.022), (0.246, 0.244, 0.226), u_segs=28, v_segs=18)
    build_mesh_obj(f"{p}_PlushQuillCap", bm_cap, mats["hg_quill_cap"], col, arm_obj, default_group="Head", subsurf=1)

    bm_petals = bmesh.new()
    uv_seam_q = bm_petals.loops.layers.uv.new("UV_Seam")
    uv_mask_q = bm_petals.loops.layers.uv.new("UV_Mask")

    bm_back_petals = bmesh.new()
    uv_seam_bq = bm_back_petals.loops.layers.uv.new("UV_Seam")
    uv_mask_bq = bm_back_petals.loops.layers.uv.new("UV_Mask")

    def add_plush_petal(bm_t, uv_s, uv_m, base_pos, direction, length=0.135, width=0.056, thickness=0.036):
        """Plump, rounded, pillowy velour petal/teardrop swept backward like a true plush hedgehog
        (NOT a lion mane!): rich chestnut-brown base -> crisp warm cream rounded tip + perimeter seam."""
        d = direction.normalized()
        ref = Vector((0, 0, 1)) if abs(d.z) < 0.85 else Vector((1, 0, 0))
        side_u = d.cross(ref).normalized()
        thick_v = d.cross(side_u).normalized()

        u_seg = 16
        t_vals = [0.0, 0.22, 0.48, 0.72, 0.88, 0.97]
        w_prof = [0.76, 1.00, 0.95, 0.74, 0.46, 0.22]
        th_prof = [0.80, 1.00, 0.94, 0.72, 0.46, 0.24]

        prows = []
        vseam, vmask = {}, {}
        for k, t in enumerate(t_vals):
            center = base_pos + d * (t * length - 0.014)
            rw = width * w_prof[k]
            rt = thickness * th_prof[k]
            # Rich warm chestnut-brown body (~62%) transitioning cleanly to warm cream rounded tip!
            tip_cream = smoothstep(0.58, 0.90, t)
            row = []
            for s in range(u_seg):
                ang = (s / u_seg) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                pt = center + side_u * (ca * rw) + thick_v * (sa * rt)
                d_edge = abs(sa) * rt * 1.4
                v = bm_t.verts.new(pt)
                vseam[v] = (min(1.0, d_edge), t * length * 1.1)
                vmask[v] = (tip_cream, 0.0)
                row.append(v)
            prows.append(row)

        for k in range(len(prows) - 1):
            for s in range(u_seg):
                sn = (s + 1) % u_seg
                f = bm_t.faces.new((prows[k][s], prows[k][sn], prows[k + 1][sn], prows[k + 1][s]))
                for loop in f.loops:
                    loop[uv_s].uv = vseam[loop.vert]
                    loop[uv_m].uv = vmask[loop.vert]

        v_base = bm_t.verts.new(base_pos - d * 0.022)
        v_tip = bm_t.verts.new(base_pos + d * (length * 1.02 - 0.014))
        vseam[v_base], vmask[v_base] = (1.0, 0.0), (0.0, 0.0)
        vseam[v_tip], vmask[v_tip] = (0.001, length * 1.15), (1.0, 0.0)
        for s in range(u_seg):
            sn = (s + 1) % u_seg
            f0 = bm_t.faces.new((v_base, prows[0][sn], prows[0][s]))
            f1 = bm_t.faces.new((v_tip, prows[-1][s], prows[-1][sn]))
            for f in (f0, f1):
                for loop in f.loops:
                    loop[uv_s].uv = vseam[loop.vert]
                    loop[uv_m].uv = vmask[loop.vert]

    q_orig = Vector((0.0, 0.038, hc.z + 0.022))

    # Row 1: Front-crown plush petal fringe SWEPT BACKWARD (+Y strong!) -> unmistakable hedgehog, NOT lion mane!
    for i in range(7):
        t = (i / 6.0) * 2.0 - 1.0
        ang = -math.pi * 0.5 + t * 1.04
        el = 0.78 + (1.0 - abs(t)) * 0.14
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_orig + Vector((nrm.x * 0.210, nrm.y * 0.200, nrm.z * 0.195))
        d = Vector((nrm.x * 0.55, 0.82, 0.58)).normalized()
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, d, length=0.132, width=0.054, thickness=0.036)

    # Row 2: Upper-mid sides & top-back swept cleanly backward
    for i in range(9):
        t = (i / 8.0) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.44
        el = 0.52
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_orig + Vector((nrm.x * 0.222, nrm.y * 0.218, nrm.z * 0.198))
        d = Vector((nrm.x * 0.65, max(0.55, nrm.y + 0.52), 0.34)).normalized()
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, d, length=0.148, width=0.058, thickness=0.038)

    # Row 3: Mid equator occiput sweeping backward & slightly down
    for i in range(9):
        t = (i / 8.0) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.32
        el = 0.12
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_orig + Vector((nrm.x * 0.222, nrm.y * 0.222, nrm.z * 0.198))
        d = Vector((nrm.x * 0.62, max(0.65, nrm.y + 0.55), 0.04)).normalized()
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, d, length=0.152, width=0.060, thickness=0.039)

    # Row 4: Lower occiput sweeping backward & down
    for i in range(7):
        t = (i / 6.0) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 1.08
        el = -0.26
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_orig + Vector((nrm.x * 0.208, nrm.y * 0.215, nrm.z * 0.190))
        d = Vector((nrm.x * 0.55, 0.85, -0.24)).normalized()
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, d, length=0.145, width=0.058, thickness=0.038)

    # Row 5: Deep nape overlap cascading seamlessly toward the back!
    for i in range(7):
        t = (i / 6.0) * 2.0 - 1.0
        ang = math.pi * 0.5 + t * 0.92
        el = -0.58
        nrm = Vector((math.cos(ang) * math.cos(el), math.sin(ang) * math.cos(el), math.sin(el)))
        pos = q_orig + Vector((nrm.x * 0.188, nrm.y * 0.205, nrm.z * 0.175))
        d = Vector((nrm.x * 0.45, 0.82, -0.46)).normalized()
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, d, length=0.132, width=0.054, thickness=0.035)

    # Top-back crown cluster (swept cleanly back)
    for ox, oy in ((-0.072, 0.062), (0.072, 0.062), (0.0, 0.132)):
        pos = q_orig + Vector((ox, oy, 0.192))
        add_plush_petal(bm_petals, uv_seam_q, uv_mask_q, pos, Vector((ox * 0.8, 0.78, 0.72)), length=0.140, width=0.058, thickness=0.038)

    build_mesh_obj(f"{p}_PlushPetalQuills_Head", bm_petals, mats["hg_quill_petal"], col, arm_obj, default_group="Head", subsurf=1)

    # --- Back Quill Mantle Continuing Down the Back/Shoulders (gives unmistakable Hedgehog profile from side & back!) ---
    # Weighted to "Chest" so back petals move naturally with the torso in all poses!
    # Row 6 (Upper back over hood, z ~ 0.52)
    for i in range(5):
        t = (i / 4.0) * 2.0 - 1.0
        x = t * 0.118
        y = 0.196 - 0.028 * (t * t)
        z = 0.528 - 0.018 * (t * t)
        d = Vector((t * 0.34, 0.84, -0.44)).normalized()
        add_plush_petal(bm_back_petals, uv_seam_bq, uv_mask_bq, Vector((x, y, z)), d, length=0.136, width=0.054, thickness=0.035)

    # Row 7 (Mid back mantle, z ~ 0.435)
    for i in range(5):
        t = (i / 4.0) * 2.0 - 1.0
        x = t * 0.112
        y = 0.184 - 0.025 * (t * t)
        z = 0.438 - 0.016 * (t * t)
        d = Vector((t * 0.30, 0.80, -0.54)).normalized()
        add_plush_petal(bm_back_petals, uv_seam_bq, uv_mask_bq, Vector((x, y, z)), d, length=0.130, width=0.052, thickness=0.034)

    # Row 8 (Lower back mantle taper, z ~ 0.355)
    for i in range(3):
        t = (i / 2.0) * 2.0 - 1.0
        x = t * 0.068
        y = 0.172 - 0.014 * (t * t)
        z = 0.358 - 0.010 * (t * t)
        d = Vector((t * 0.22, 0.72, -0.66)).normalized()
        add_plush_petal(bm_back_petals, uv_seam_bq, uv_mask_bq, Vector((x, y, z)), d, length=0.114, width=0.048, thickness=0.032)

    build_mesh_obj(f"{p}_PlushPetalQuills_Back", bm_back_petals, mats["hg_quill_petal"], col, arm_obj, default_group="Chest", subsurf=1)
    return arm_obj


# ---------------------------------------------------------------------------
# Dark Graphite Seamless Studio Cyclorama, Volumetric 3-Point Lighting & Camera
# ---------------------------------------------------------------------------
def build_studio_stage(col_stage, mats):
    bm = bmesh.new()
    profile = []
    for y in (-3.2, -1.6, -0.3, 0.55):
        profile.append((y, 0.0))
    cove_r = 1.35
    cove_cy = 0.55
    cove_cz = cove_r
    cove_steps = 14
    for k in range(1, cove_steps + 1):
        ang = -math.pi * 0.5 + (k / cove_steps) * (math.pi * 0.5)
        profile.append((cove_cy + math.cos(ang) * cove_r, cove_cz + math.sin(ang) * cove_r))
    for z in (2.2, 3.2, 4.4):
        profile.append((cove_cy + cove_r, z))

    x_steps = 18
    grid = []
    for py, pz in profile:
        row = []
        for ix in range(x_steps + 1):
            u = (ix / x_steps) * 2.0 - 1.0
            row.append(bm.verts.new((u * 4.2, py, pz)))
        grid.append(row)
    for ir in range(len(grid) - 1):
        for ix in range(x_steps):
            bm.faces.new((grid[ir][ix], grid[ir][ix + 1], grid[ir + 1][ix + 1], grid[ir + 1][ix]))

    return build_mesh_obj("Studio_GraphiteCyclorama", bm, mats["studio"], col_stage, subsurf=1)


def setup_volumetric_3point_lighting(col_lights):
    """Volumetric 3-point studio lighting (Mix C's sculptural contrast + D's warm rim & dual eye sparkles)."""
    def add_area(name, loc, target, energy, sx, sy, color, shape="RECTANGLE", spread_deg=80.0, glossy=True, diffuse=True):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.shape = shape
        ld.size = sx
        if shape in ("RECTANGLE", "ELLIPSE"):
            ld.size_y = sy
        ld.color = color
        if hasattr(ld, "spread"):
            ld.spread = math.radians(spread_deg)
        lo = bpy.data.objects.new(name, ld)
        col_lights.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        if hasattr(lo, "visible_glossy"):
            lo.visible_glossy = glossy
        if hasattr(lo, "visible_diffuse"):
            lo.visible_diffuse = diffuse
        return lo

    target = (0.0, -0.02, 0.62)

    # 1. KEY: Elevated 45-deg Studio Octabox (diffuse sculptural modeling + soft chin-to-collar contact shadow)
    key_energy = 195.0
    add_area(
        "LGT_Key_Octabox45",
        loc=(-1.85, -1.85, 2.25),
        target=target,
        energy=key_energy,
        sx=1.40, sy=1.40,
        color=(1.0, 0.96, 0.90),
        shape="DISK", spread_deg=56.0, glossy=False, diffuse=True,
    )

    # 2. FILL: Broad soft side bounce (~34% of Key, diffuse-only -> deep velvety shadows, zero extra eye glare)
    add_area(
        "LGT_Fill_Soft34",
        loc=(2.65, -1.35, 1.05),
        target=target,
        energy=key_energy * 0.34,
        sx=2.35, sy=2.05,
        color=(0.98, 0.96, 0.94),
        shape="ELLIPSE", spread_deg=92.0, glossy=False, diffuse=True,
    )

    # 3A. RIM (shadow-side thin crisp warm golden strip -> aimed at ears/head/tail, keeps floor dark graphite!)
    add_area(
        "LGT_Rim_WarmR",
        loc=(1.35, 1.38, 1.56),
        target=(0.0, 0.0, 0.80),
        energy=260.0,
        sx=0.26, sy=1.85,
        color=(1.0, 0.87, 0.66),
        shape="RECTANGLE", spread_deg=40.0, glossy=True, diffuse=True,
    )

    # 3B. RIM (key-side thin warm strip -> golden edge along left ear, pom-pom & plush cheek!)
    add_area(
        "LGT_Rim_WarmL",
        loc=(-1.35, 1.38, 1.64),
        target=(0.0, 0.0, 0.84),
        energy=175.0,
        sx=0.26, sy=1.70,
        color=(1.0, 0.89, 0.70),
        shape="RECTANGLE", spread_deg=40.0, glossy=True, diffuse=True,
    )

    # 3C. CROWN RIM KICKER (gentle top-back separation for ears/pom-poms/quills)
    add_area(
        "LGT_Rim_Crown",
        loc=(0.0, 1.25, 2.38),
        target=(0.0, 0.0, 0.95),
        energy=72.0,
        sx=0.80, sy=0.26,
        color=(1.0, 0.93, 0.82),
        shape="RECTANGLE", spread_deg=44.0, glossy=False, diffuse=True,
    )

    # 4A. SINGLE BIG CLEAN STUDIO EYE CATCHLIGHT (matches C v2's iconic large softbox reflection in BOTH eyes!)
    add_area(
        "LGT_EyeCatchlight_Main",
        loc=(-0.78, -2.42, 1.72),
        target=(0.0, -0.20, 0.75),
        energy=225.0,
        sx=0.88, sy=0.88,
        color=(1.0, 0.99, 0.97),
        shape="DISK", spread_deg=68.0, glossy=True, diffuse=False,
    )

    # 4B. SUBTLE SECONDARY EYE CATCHLIGHT (tiny soft lower-right sparkle for extra warmth & depth)
    add_area(
        "LGT_EyeCatchlight_Sub",
        loc=(0.50, -2.48, 0.30),
        target=(0.0, -0.20, 0.75),
        energy=52.0,
        sx=0.16, sy=0.16,
        color=(1.0, 0.97, 0.92),
        shape="DISK", spread_deg=66.0, glossy=True, diffuse=False,
    )

    # 5. Subtle Neutral Backdrop Vignette Spot (places center graphite right near ~#1C1F22!)
    add_area(
        "LGT_BackdropVignette",
        loc=(0.0, 0.65, 0.74),
        target=(0.0, 1.90, 0.72),
        energy=18.0,
        sx=0.85, sy=0.85,
        color=(0.96, 0.96, 0.96),
        shape="DISK", spread_deg=56.0, glossy=False, diffuse=True,
    )

    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("MixStudioWorld")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#090A0B")
    bg.inputs["Strength"].default_value = 0.04


def add_fullbody_camera(col_cams):
    """80mm portrait lens framed cleanly for full-body mascot (z=0.00 shoes to z=1.18 ear pompoms + jump headroom)."""
    cd = bpy.data.cameras.new("CAM_MixFullBody")
    cd.lens = 80.0
    cd.sensor_width = 36.0
    co = bpy.data.objects.new("CAM_MixFullBody", cd)
    col_cams.objects.link(co)
    co.location = (0.04, -3.48, 0.68)
    target = Vector((0.035, 0.0, 0.59))
    co.rotation_euler = (target - co.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = co
    return co


def configure_cycles(samples=40, res_x=1280, res_y=1600, transparent=False):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = min(samples, 64)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.028
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "pixel_filter_type"):
        scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    if hasattr(scene.cycles, "filter_width"):
        scene.cycles.filter_width = 1.55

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
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.compression = 25

    # Filmic Medium Contrast -> pure rich warm ginger (~#D9662A), vibrant X5-green (~#3FA535), zero salmon!
    scene.view_settings.view_transform = "Filmic"
    for look_candidate in ("Filmic - Medium Contrast", "Medium Contrast", "None"):
        try:
            scene.view_settings.look = look_candidate
            break
        except Exception:
            continue
    scene.view_settings.exposure = -0.52
    scene.view_settings.gamma = 1.0


def set_stage_visible(stage_obj, visible: bool):
    stage_obj.hide_render = not visible
    stage_obj.hide_viewport = not visible


def build_scene_for_char(char_name: str):
    clear_scene()
    col_char = get_col("COL_Mascot")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    stage = build_studio_stage(col_stage, mats)
    setup_volumetric_3point_lighting(col_lights)
    arm = build_squirrel(col_char, mats) if char_name == "squirrel" else build_hedgehog(col_char, mats)
    cam = add_fullbody_camera(col_cams)
    return arm, stage, cam


SHOT_SPECS = [
    ("neutral_front", "neutral", 0.0),
    ("neutral_34", "neutral", -0.52),
    ("neutral_side", "neutral", -math.pi * 0.5),
    ("neutral_back", "neutral", math.pi),
    ("pose_arms_crossed_front", "arms_crossed", -0.16),
    ("pose_arms_crossed_back", "arms_crossed", math.pi - 0.16),
    ("pose_jump_wave_front", "jump_wave", -0.14),
    ("pose_jump_wave_back", "jump_wave", math.pi - 0.14),
    ("pose_hand_heart_front", "hand_heart", 0.0),
    ("pose_hand_heart_back", "hand_heart", math.pi),
]


def render_hero_pair(char_name: str, samples=48, res_x=1280, res_y=1600):
    arm, stage, _ = build_scene_for_char(char_name)
    out_dir = os.path.join(OUT_ROOT, char_name)
    os.makedirs(out_dir, exist_ok=True)
    configure_cycles(samples=samples, res_x=res_x, res_y=res_y, transparent=False)
    set_stage_visible(stage, True)
    apply_pose(arm, POSES["neutral"])

    for shot_name, rot_z in (("neutral_front", 0.0), ("neutral_34", -0.52)):
        t0 = time.time()
        arm.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        out_path = os.path.join(out_dir, f"{char_name}_{shot_name}_dark.png")
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


def render_full_pack(char_name: str, samples_dark=36, samples_rgba=32, res_x=1280, res_y=1600, force=False, skip_hero_dark=False):
    arm, stage, _ = build_scene_for_char(char_name)
    out_dir = os.path.join(OUT_ROOT, char_name)
    os.makedirs(out_dir, exist_ok=True)

    # Save clean compressed .blend in neutral pose (must be < 5 MB for IP gate!)
    apply_pose(arm, POSES["neutral"])
    arm.rotation_euler = (0.0, 0.0, 0.0)
    set_stage_visible(stage, True)
    blend_path = os.path.join(OUT_ROOT, f"{char_name}_final.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print(f"SAVED_BLEND {blend_path} ({os.path.getsize(blend_path)} bytes)", flush=True)

    # Pass 1: Dark graphite studio renders
    configure_cycles(samples=samples_dark, res_x=res_x, res_y=res_y, transparent=False)
    set_stage_visible(stage, True)
    for shot_name, pose_key, rot_z in SHOT_SPECS:
        out_path = os.path.join(out_dir, f"{char_name}_{shot_name}_dark.png")
        if skip_hero_dark and shot_name in ("neutral_front", "neutral_34") and os.path.exists(out_path) and os.path.getsize(out_path) > 100_000:
            print(f"KEEP_HERO_DARK {out_path}", flush=True)
            continue
        if (not force) and os.path.exists(out_path) and os.path.getsize(out_path) > 100_000:
            print(f"SKIP_EXISTING {out_path}", flush=True)
            continue
        t0 = time.time()
        apply_pose(arm, POSES[pose_key])
        arm.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)

    # Pass 2: Transparent RGBA renders (film_transparent=True, stage hidden!)
    configure_cycles(samples=samples_rgba, res_x=res_x, res_y=res_y, transparent=True)
    set_stage_visible(stage, False)
    for shot_name, pose_key, rot_z in SHOT_SPECS:
        out_path = os.path.join(out_dir, f"{char_name}_{shot_name}_rgba.png")
        if (not force) and os.path.exists(out_path) and os.path.getsize(out_path) > 100_000:
            print(f"SKIP_EXISTING {out_path}", flush=True)
            continue
        t0 = time.time()
        apply_pose(arm, POSES[pose_key])
        arm.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


MINIMAL_RGBA_SPECS = [
    ("neutral_front", "neutral", 0.0),
    ("neutral_34", "neutral", -0.52),
    ("pose_jump_wave_front", "jump_wave", -0.14),
    ("pose_hand_heart_front", "hand_heart", 0.0),
]


def render_minimal_rgba_pack(char_name: str, samples_rgba=32, res_x=1280, res_y=1600):
    arm, stage, _ = build_scene_for_char(char_name)
    out_dir = os.path.join(OUT_ROOT, char_name)
    os.makedirs(out_dir, exist_ok=True)

    # Save updated compressed .blend in neutral pose (< 5 MB)
    apply_pose(arm, POSES["neutral"])
    arm.rotation_euler = (0.0, 0.0, 0.0)
    set_stage_visible(stage, True)
    blend_path = os.path.join(OUT_ROOT, f"{char_name}_final.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print(f"SAVED_BLEND {blend_path} ({os.path.getsize(blend_path)} bytes)", flush=True)

    configure_cycles(samples=samples_rgba, res_x=res_x, res_y=res_y, transparent=True)
    set_stage_visible(stage, False)
    for shot_name, pose_key, rot_z in MINIMAL_RGBA_SPECS:
        t0 = time.time()
        apply_pose(arm, POSES[pose_key])
        arm.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        out_path = os.path.join(out_dir, f"{char_name}_{shot_name}_rgba.png")
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--mode",
        default="step1_squirrel",
        choices=["step1_squirrel", "step2_hedgehog", "check_shoes", "minimal_hedgehog", "minimal_squirrel", "full_squirrel", "full_hedgehog", "full_all"],
    )
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--samples-dark", type=int, default=36)
    parser.add_argument("--samples-rgba", type=int, default=32)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--skip-hero-dark", action="store_true")
    args = parser.parse_args(extra)

    os.makedirs(OUT_ROOT, exist_ok=True)
    if args.mode == "step1_squirrel":
        render_hero_pair("squirrel", samples=args.samples, res_x=args.res_x, res_y=args.res_y)
    elif args.mode == "step2_hedgehog":
        render_hero_pair("hedgehog", samples=args.samples, res_x=args.res_x, res_y=args.res_y)
    elif args.mode == "check_shoes":
        arm, stage, _ = build_scene_for_char("squirrel")
        out_dir = os.path.join(OUT_ROOT, "squirrel")
        os.makedirs(out_dir, exist_ok=True)
        configure_cycles(samples=args.samples_rgba, res_x=args.res_x, res_y=args.res_y, transparent=True)
        set_stage_visible(stage, False)
        apply_pose(arm, POSES["neutral"])
        arm.rotation_euler = (0.0, 0.0, -0.52)
        bpy.context.view_layer.update()
        t0 = time.time()
        out_path = os.path.join(out_dir, "squirrel_neutral_34_rgba.png")
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)
    elif args.mode == "minimal_hedgehog":
        render_minimal_rgba_pack("hedgehog", samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y)
    elif args.mode == "minimal_squirrel":
        render_minimal_rgba_pack("squirrel", samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y)
    elif args.mode == "full_squirrel":
        render_full_pack("squirrel", samples_dark=args.samples_dark, samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y, force=args.force, skip_hero_dark=args.skip_hero_dark)
    elif args.mode == "full_hedgehog":
        render_full_pack("hedgehog", samples_dark=args.samples_dark, samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y, force=args.force, skip_hero_dark=args.skip_hero_dark)
    elif args.mode == "full_all":
        render_full_pack("squirrel", samples_dark=args.samples_dark, samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y, force=args.force, skip_hero_dark=args.skip_hero_dark)
        render_full_pack("hedgehog", samples_dark=args.samples_dark, samples_rgba=args.samples_rgba, res_x=args.res_x, res_y=args.res_y, force=args.force, skip_hero_dark=args.skip_hero_dark)


if __name__ == "__main__":
    main()
