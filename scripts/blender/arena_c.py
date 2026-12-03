"""X5 Mascot Style Arena — Direction C v2: "Premium Studio" Squirrel (Bust / Waist-Up).

Built 100% procedurally in Blender 5.x (bpy + bmesh + Subdivision Surface + Cycles).
Writes strictly to art/mascots/arena/C/ (default prefix: squirrel_c_v2 -> _front.png & _34.png
at 1280x1600, leaving v1 untouched).

Curator v2 upgrades (keeping the approved friendly face, eye size <=1/5, nose, smile):
1. Rich warm squirrel ginger (~#D2601F..#E07A2E in render) + soft creamy muzzle/lower-cheeks/
   mouth area (~#F6E3C8) with a smooth organic feathered transition (NO hard plastic mask).
2. Visible yet subtle tactile velvet pile (dual-scale fine noise bump + roughness/sheen micro-
   variation, zero messy fur strands) on top of matte skin with Principled Sheen 0.40, ZERO SSS.
3. Higher-contrast volumetric 3-point studio lighting: stronger elevated 45-deg Key casting a
   soft contact shadow from the head onto the hoodie collar, ~28% side Fill, and crisp thin
   cool/warm Rim strips clearly outlining head, ears & tail against the dark graphite backdrop.
4. Richer, true vibrant X5-green knitted hoodie (~#3FA535 in render) + bright lime drawstrings
   and matching matte knit headband.
5. Sculpted two-tone fluffy squirrel tail (rich ginger -> soft cream curled tip) with real 3D
   S-curl volume and organic fur-lobe sculpting (no flat paddle).
6. Softer, plumper, darker chestnut ear-tip tufts with seamless root-to-tip gradient.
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
OUT_DIR = os.path.join(REPO_ROOT, "art", "mascots", "arena", "C")


# ---------------------------------------------------------------------------
# Color & Scene Helpers
# ---------------------------------------------------------------------------
def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str) -> tuple:
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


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
        bpy.data.fonts,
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
# Velvet Pile Helper (Subtle Tactile Peach-Fuzz Noise Bump — Zero Strands!)
# ---------------------------------------------------------------------------
def add_velvet_pile_nodes(nt, tc_node, bsdf, base_roughness=0.80, base_sheen=0.42, bump_strength=0.14):
    """Add visible-yet-refined two-scale velvet pile bump + subtle tonal/roughness/sheen micro-texture."""
    # Primary tactile velvet grain (clearly legible at 1280x1600 after 64-sample OIDN, zero fur strands!)
    n_med = nt.nodes.new("ShaderNodeTexNoise")
    n_med.inputs["Scale"].default_value = 165.0
    n_med.inputs["Detail"].default_value = 6.0
    n_med.inputs["Roughness"].default_value = 0.74
    nt.links.new(tc_node.outputs["Object"], n_med.inputs["Vector"])

    # Fine peach-fuzz micro grain
    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.inputs["Scale"].default_value = 420.0
    n_fine.inputs["Detail"].default_value = 3.0
    n_fine.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc_node.outputs["Object"], n_fine.inputs["Vector"])

    # Blend 72% tactile + 28% micro
    m_fine = nt.nodes.new("ShaderNodeMath")
    m_fine.operation = "MULTIPLY"
    m_fine.inputs[1].default_value = 0.28
    nt.links.new(n_fine.outputs["Fac"], m_fine.inputs[0])

    pile_h = nt.nodes.new("ShaderNodeMath")
    pile_h.operation = "MULTIPLY_ADD"
    pile_h.inputs[1].default_value = 0.72
    nt.links.new(n_med.outputs["Fac"], pile_h.inputs[0])
    nt.links.new(m_fine.outputs["Value"], pile_h.inputs[2])

    # Subtle roughness modulation for realistic velvet light absorption
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.22
    r_map.inputs["From Max"].default_value = 0.78
    r_map.inputs["To Min"].default_value = max(0.70, base_roughness - 0.06)
    r_map.inputs["To Max"].default_value = min(0.96, base_roughness + 0.07)
    nt.links.new(pile_h.outputs["Value"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    # Subtle sheen variation so rim & peach-fuzz feel alive
    if "Sheen Weight" in bsdf.inputs:
        s_map = nt.nodes.new("ShaderNodeMapRange")
        s_map.clamp = True
        s_map.inputs["From Min"].default_value = 0.22
        s_map.inputs["From Max"].default_value = 0.78
        s_map.inputs["To Min"].default_value = max(0.28, base_sheen - 0.07)
        s_map.inputs["To Max"].default_value = min(0.50, base_sheen + 0.06)
        nt.links.new(pile_h.outputs["Value"], s_map.inputs["Value"])
        nt.links.new(s_map.outputs["Result"], bsdf.inputs["Sheen Weight"])

    bnode = nt.nodes.new("ShaderNodeBump")
    bnode.inputs["Strength"].default_value = bump_strength
    bnode.inputs["Distance"].default_value = 0.0022
    nt.links.new(pile_h.outputs["Value"], bnode.inputs["Height"])
    nt.links.new(bnode.outputs["Normal"], bsdf.inputs["Normal"])
    return pile_h.outputs["Value"]


# ---------------------------------------------------------------------------
# Premium Studio Materials
# ---------------------------------------------------------------------------
def make_velvet_fur_mat(
    name: str,
    base_hex: str,
    sheen_tint_hex: str = "#F08C46",
    roughness: float = 0.80,
    sheen_weight: float = 0.42,
    sheen_roughness: float = 0.54,
    specular: float = 0.14,
    bump_strength: float = 0.090,
):
    """Matte velvety peach-fuzz fur: Principled Sheen 0.35–0.48, tactile velvet noise bump, ZERO SSS/Coat."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_col = hex_rgba(base_hex)
    sheen_col = hex_rgba(sheen_tint_hex)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    macro = nt.nodes.new("ShaderNodeTexNoise")
    macro.inputs["Scale"].default_value = 14.0
    macro.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], macro.inputs["Vector"])

    darker_col = (base_col[0] * 0.86, base_col[1] * 0.84, base_col[2] * 0.82, 1.0)
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = darker_col
    mix_col.inputs["B"].default_value = base_col
    mr_c = nt.nodes.new("ShaderNodeMapRange")
    mr_c.clamp = True
    mr_c.inputs["From Min"].default_value = 0.25
    mr_c.inputs["From Max"].default_value = 0.75
    nt.links.new(macro.outputs["Fac"], mr_c.inputs["Value"])
    nt.links.new(mr_c.outputs["Result"], mix_col.inputs["Factor"])

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = sheen_roughness
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = sheen_col

    pile_sock = add_velvet_pile_nodes(
        nt, tc, bsdf, base_roughness=roughness, base_sheen=sheen_weight, bump_strength=bump_strength
    )

    # Subtle +/-4% tonal velvet micro-grain so OIDN preserves tactile velvet texture cleanly
    pile_tone = nt.nodes.new("ShaderNodeMapRange")
    pile_tone.clamp = True
    pile_tone.inputs["From Min"].default_value = 0.25
    pile_tone.inputs["From Max"].default_value = 0.75
    pile_tone.inputs["To Min"].default_value = 0.92
    pile_tone.inputs["To Max"].default_value = 1.04
    nt.links.new(pile_sock, pile_tone.inputs["Value"])

    mul_vel = nt.nodes.new("ShaderNodeMix")
    mul_vel.data_type = "RGBA"
    mul_vel.blend_type = "MULTIPLY"
    mul_vel.inputs["Factor"].default_value = 1.0
    nt.links.new(mix_col.outputs["Result"], mul_vel.inputs["A"])
    nt.links.new(pile_tone.outputs["Result"], mul_vel.inputs["B"])
    nt.links.new(mul_vel.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_squirrel_head_two_tone_mat():
    """Rich warm squirrel ginger (#D2601F..#E07A2E in render) with a super-soft, feathered
    warm cream (#F6E3C8 in render) muzzle, lower cheeks, mouth & chin — ZERO harsh mask edge!
    """
    mat = make_velvet_fur_mat(
        "Mat_SqHeadTwoTone",
        base_hex="#A43207",
        sheen_tint_hex="#E87C38",
        roughness=0.81,
        sheen_weight=0.42,
        sheen_roughness=0.54,
        specular=0.14,
        bump_strength=0.14,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = next(n for n in nt.nodes if n.type == "TEX_COORD")

    # Add tiny organic feather noise to coordinates so ginger->cream edge feels like natural plush fur
    edge_n = nt.nodes.new("ShaderNodeTexNoise")
    edge_n.inputs["Scale"].default_value = 26.0
    edge_n.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], edge_n.inputs["Vector"])

    # Compute smooth ellipsoidal distance around lower muzzle / mouth / soft lower cheeks:
    # Center: (0.0, -0.225, 0.635), semi-axes: (0.165, 0.135, 0.072) -> stays cleanly BELOW eye sockets!
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # dx = x / 0.165
    div_x = nt.nodes.new("ShaderNodeMath")
    div_x.operation = "DIVIDE"
    div_x.inputs[1].default_value = 0.168
    nt.links.new(sep.outputs["X"], div_x.inputs[0])

    # dy = (y + 0.215) / 0.155
    add_y = nt.nodes.new("ShaderNodeMath")
    add_y.operation = "ADD"
    add_y.inputs[1].default_value = 0.215
    nt.links.new(sep.outputs["Y"], add_y.inputs[0])
    div_y = nt.nodes.new("ShaderNodeMath")
    div_y.operation = "DIVIDE"
    div_y.inputs[1].default_value = 0.155
    nt.links.new(add_y.outputs["Value"], div_y.inputs[0])

    # dz = (z - 0.618) / 0.080  (reaches gently up toward nose bridge & lower cheek apples, stops cleanly below eyes!)
    sub_z = nt.nodes.new("ShaderNodeMath")
    sub_z.operation = "SUBTRACT"
    sub_z.inputs[1].default_value = 0.618
    nt.links.new(sep.outputs["Z"], sub_z.inputs[0])
    div_z = nt.nodes.new("ShaderNodeMath")
    div_z.operation = "DIVIDE"
    div_z.inputs[1].default_value = 0.082
    nt.links.new(sub_z.outputs["Value"], div_z.inputs[0])

    def sq(sock):
        m = nt.nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY"
        nt.links.new(sock, m.inputs[0])
        nt.links.new(sock, m.inputs[1])
        return m.outputs["Value"]

    add_xy = nt.nodes.new("ShaderNodeMath")
    add_xy.operation = "ADD"
    nt.links.new(sq(div_x.outputs["Value"]), add_xy.inputs[0])
    nt.links.new(sq(div_y.outputs["Value"]), add_xy.inputs[1])

    add_xyz = nt.nodes.new("ShaderNodeMath")
    add_xyz.operation = "ADD"
    nt.links.new(add_xy.outputs["Value"], add_xyz.inputs[0])
    nt.links.new(sq(div_z.outputs["Value"]), add_xyz.inputs[1])

    dist = nt.nodes.new("ShaderNodeMath")
    dist.operation = "SQRT"
    nt.links.new(add_xyz.outputs["Value"], dist.inputs[0])

    # Organic fur feathering (+/- 0.05)
    n_off = nt.nodes.new("ShaderNodeMapRange")
    n_off.inputs["From Min"].default_value = 0.0
    n_off.inputs["From Max"].default_value = 1.0
    n_off.inputs["To Min"].default_value = -0.055
    n_off.inputs["To Max"].default_value = 0.055
    nt.links.new(edge_n.outputs["Fac"], n_off.inputs["Value"])

    dist_f = nt.nodes.new("ShaderNodeMath")
    dist_f.operation = "ADD"
    nt.links.new(dist.outputs["Value"], dist_f.inputs[0])
    nt.links.new(n_off.outputs["Result"], dist_f.inputs[1])

    # Ultra-soft wide feathered falloff: warm cream near mouth/chin, fading smoothly to pure ginger
    mr_mask = nt.nodes.new("ShaderNodeMapRange")
    mr_mask.clamp = True
    mr_mask.interpolation_type = "SMOOTHSTEP"
    mr_mask.inputs["From Min"].default_value = 1.24
    mr_mask.inputs["From Max"].default_value = 0.44
    mr_mask.inputs["To Min"].default_value = 0.0
    mr_mask.inputs["To Max"].default_value = 0.84
    nt.links.new(dist_f.outputs["Value"], mr_mask.inputs["Value"])

    # Protect upper-eye zone explicitly (keep z > 0.695 rich warm ginger!)
    mr_eye_guard = nt.nodes.new("ShaderNodeMapRange")
    mr_eye_guard.clamp = True
    mr_eye_guard.interpolation_type = "SMOOTHSTEP"
    mr_eye_guard.inputs["From Min"].default_value = 0.705
    mr_eye_guard.inputs["From Max"].default_value = 0.658
    nt.links.new(sep.outputs["Z"], mr_eye_guard.inputs["Value"])

    final_fac = nt.nodes.new("ShaderNodeMath")
    final_fac.operation = "MULTIPLY"
    nt.links.new(mr_mask.outputs["Result"], final_fac.inputs[0])
    nt.links.new(mr_eye_guard.outputs["Result"], final_fac.inputs[1])

    # Blend rich ginger with warm soft cream (#CFA87C -> renders as warm unclipped #F6E3C8 under Filmic!)
    orig_link = bsdf.inputs["Base Color"].links[0]
    orig_sock = orig_link.from_socket
    nt.links.remove(orig_link)

    mix_muzzle = nt.nodes.new("ShaderNodeMix")
    mix_muzzle.data_type = "RGBA"
    mix_muzzle.inputs["B"].default_value = hex_rgba("#CFA87C")
    nt.links.new(orig_sock, mix_muzzle.inputs["A"])
    nt.links.new(final_fac.outputs["Value"], mix_muzzle.inputs["Factor"])
    nt.links.new(mix_muzzle.outputs["Result"], bsdf.inputs["Base Color"])

    if "Sheen Tint" in bsdf.inputs:
        mix_sheen = nt.nodes.new("ShaderNodeMix")
        mix_sheen.data_type = "RGBA"
        mix_sheen.inputs["A"].default_value = hex_rgba("#E87C38")
        mix_sheen.inputs["B"].default_value = hex_rgba("#F8E2C2")
        nt.links.new(final_fac.outputs["Value"], mix_sheen.inputs["Factor"])
        nt.links.new(mix_sheen.outputs["Result"], bsdf.inputs["Sheen Tint"])

    return mat


def make_ear_tuft_chestnut_mat():
    """Seamless Z-gradient from warm ginger at ear tip into rich dark chestnut (#240B03) plush tufts."""
    mat = make_velvet_fur_mat(
        "Mat_SqEarTuftChestnut",
        base_hex="#A43207",
        sheen_tint_hex="#823C1E",
        roughness=0.84,
        sheen_weight=0.36,
        sheen_roughness=0.60,
        specular=0.10,
        bump_strength=0.14,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = next(n for n in nt.nodes if n.type == "TEX_COORD")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Lower Z start so the plush tufts clearly read deep rich chestnut (never pale tan!)
    mr_z = nt.nodes.new("ShaderNodeMapRange")
    mr_z.clamp = True
    mr_z.interpolation_type = "SMOOTHSTEP"
    mr_z.inputs["From Min"].default_value = 0.968
    mr_z.inputs["From Max"].default_value = 1.055
    nt.links.new(sep.outputs["Z"], mr_z.inputs["Value"])

    orig_link = bsdf.inputs["Base Color"].links[0]
    orig_sock = orig_link.from_socket
    nt.links.remove(orig_link)

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.inputs["B"].default_value = hex_rgba("#240B03")  # Deep dark chestnut!
    nt.links.new(orig_sock, mix_g.inputs["A"])
    nt.links.new(mr_z.outputs["Result"], mix_g.inputs["Factor"])
    nt.links.new(mix_g.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_tail_two_tone_mat():
    """Two-tone plush squirrel tail: rich warm ginger body -> soft feathered warm cream curled tip (#F6E3C8)."""
    mat = make_velvet_fur_mat(
        "Mat_TailTwoTone",
        base_hex="#A03007",
        sheen_tint_hex="#E87C38",
        roughness=0.82,
        sheen_weight=0.44,
        sheen_roughness=0.55,
        specular=0.12,
        bump_strength=0.15,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = next(n for n in nt.nodes if n.type == "TEX_COORD")

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    tip_n = nt.nodes.new("ShaderNodeTexNoise")
    tip_n.inputs["Scale"].default_value = 18.0
    tip_n.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], tip_n.inputs["Vector"])

    n_off = nt.nodes.new("ShaderNodeMapRange")
    n_off.inputs["From Min"].default_value = 0.0
    n_off.inputs["From Max"].default_value = 1.0
    n_off.inputs["To Min"].default_value = -0.045
    n_off.inputs["To Max"].default_value = 0.045
    nt.links.new(tip_n.outputs["Fac"], n_off.inputs["Value"])

    z_jitter = nt.nodes.new("ShaderNodeMath")
    z_jitter.operation = "ADD"
    nt.links.new(sep.outputs["Z"], z_jitter.inputs[0])
    nt.links.new(n_off.outputs["Result"], z_jitter.inputs[1])

    mr_tip = nt.nodes.new("ShaderNodeMapRange")
    mr_tip.clamp = True
    mr_tip.interpolation_type = "SMOOTHSTEP"
    mr_tip.inputs["From Min"].default_value = 0.86
    mr_tip.inputs["From Max"].default_value = 1.04
    mr_tip.inputs["To Max"].default_value = 0.90
    nt.links.new(z_jitter.outputs["Value"], mr_tip.inputs["Value"])

    orig_link = bsdf.inputs["Base Color"].links[0]
    orig_sock = orig_link.from_socket
    nt.links.remove(orig_link)

    mix_t = nt.nodes.new("ShaderNodeMix")
    mix_t.data_type = "RGBA"
    mix_t.inputs["B"].default_value = hex_rgba("#C8A072")  # Renders as warm velvety cream ~#F6E3C8, ZERO white clipping!
    nt.links.new(orig_sock, mix_t.inputs["A"])
    nt.links.new(mr_tip.outputs["Result"], mix_t.inputs["Factor"])
    nt.links.new(mix_t.outputs["Result"], bsdf.inputs["Base Color"])

    if "Sheen Tint" in bsdf.inputs:
        mix_sh = nt.nodes.new("ShaderNodeMix")
        mix_sh.data_type = "RGBA"
        mix_sh.inputs["A"].default_value = hex_rgba("#E87C38")
        mix_sh.inputs["B"].default_value = hex_rgba("#F5DEC0")
        nt.links.new(mr_tip.outputs["Result"], mix_sh.inputs["Factor"])
        nt.links.new(mix_sh.outputs["Result"], bsdf.inputs["Sheen Tint"])
    return mat


def make_knit_fabric_mat(
    name: str,
    color_hex: str,
    sheen_tint_hex: str,
    roughness: float = 0.86,
    sheen_weight: float = 0.30,
    stitch_scale: float = 175.0,
    bump_strength: float = 0.30,
):
    """Tactile fine procedural knitted jersey/fleece fabric for X5 hoodie & headband."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    col = hex_rgba(color_hex)
    col_dark = (col[0] * 0.74, col[1] * 0.74, col[2] * 0.74, 1.0)

    tc = nt.nodes.new("ShaderNodeTexCoord")

    w_x = nt.nodes.new("ShaderNodeTexWave")
    w_x.wave_type = "BANDS"
    w_x.bands_direction = "X"
    w_x.wave_profile = "SIN"
    w_x.inputs["Scale"].default_value = stitch_scale
    w_x.inputs["Distortion"].default_value = 1.9
    w_x.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w_x.inputs["Vector"])

    w_z = nt.nodes.new("ShaderNodeTexWave")
    w_z.wave_type = "BANDS"
    w_z.bands_direction = "Z"
    w_z.wave_profile = "SIN"
    w_z.inputs["Scale"].default_value = stitch_scale * 1.28
    w_z.inputs["Distortion"].default_value = 1.6
    w_z.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w_z.inputs["Vector"])

    knit_mul = nt.nodes.new("ShaderNodeMath")
    knit_mul.operation = "MULTIPLY"
    nt.links.new(w_x.outputs["Fac"], knit_mul.inputs[0])
    nt.links.new(w_z.outputs["Fac"], knit_mul.inputs[1])

    fiber_noise = nt.nodes.new("ShaderNodeTexNoise")
    fiber_noise.inputs["Scale"].default_value = 340.0
    fiber_noise.inputs["Detail"].default_value = 4.0
    fiber_noise.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], fiber_noise.inputs["Vector"])

    knit_mix = nt.nodes.new("ShaderNodeMath")
    knit_mix.operation = "MULTIPLY_ADD"
    knit_mix.inputs[1].default_value = 0.72
    nt.links.new(knit_mul.outputs["Value"], knit_mix.inputs[0])

    fn_scale = nt.nodes.new("ShaderNodeMath")
    fn_scale.operation = "MULTIPLY"
    fn_scale.inputs[1].default_value = 0.28
    nt.links.new(fiber_noise.outputs["Fac"], fn_scale.inputs[0])
    nt.links.new(fn_scale.outputs["Value"], knit_mix.inputs[2])

    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = col_dark
    col_mix.inputs["B"].default_value = col
    nt.links.new(knit_mix.outputs["Value"], col_mix.inputs["Factor"])
    nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.0
    r_map.inputs["From Max"].default_value = 1.0
    r_map.inputs["To Min"].default_value = max(0.70, roughness - 0.06)
    r_map.inputs["To Max"].default_value = min(0.96, roughness + 0.06)
    nt.links.new(knit_mix.outputs["Value"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.64
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = hex_rgba(sheen_tint_hex)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(knit_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_eye_lens_mat():
    mat = bpy.data.materials.new(name="Mat_EyeOpticalLens")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.003, 0.003, 0.004, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.014
    bsdf.inputs["IOR"].default_value = 1.56
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.88
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.008
    return mat


def make_satin_detail_mat(
    name: str, color_hex: str, roughness: float = 0.38, specular: float = 0.30, coat: float = 0.0, metallic: float = 0.0
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    return mat


def make_graphite_vignette_backdrop_mat():
    """Deep dark studio graphite core with a subtle emerald-green vignette so rim light pops cleanly."""
    mat = bpy.data.materials.new(name="Mat_GraphiteBackdrop")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.98
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.01

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    sub_z = nt.nodes.new("ShaderNodeMath")
    sub_z.operation = "SUBTRACT"
    sub_z.inputs[1].default_value = 0.70
    nt.links.new(sep.outputs["Z"], sub_z.inputs[0])

    mul_x = nt.nodes.new("ShaderNodeMath")
    mul_x.operation = "MULTIPLY"
    nt.links.new(sep.outputs["X"], mul_x.inputs[0])
    nt.links.new(sep.outputs["X"], mul_x.inputs[1])

    mul_z = nt.nodes.new("ShaderNodeMath")
    mul_z.operation = "MULTIPLY"
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[0])
    nt.links.new(sub_z.outputs["Value"], mul_z.inputs[1])

    scale_z = nt.nodes.new("ShaderNodeMath")
    scale_z.operation = "MULTIPLY"
    scale_z.inputs[1].default_value = 0.62
    nt.links.new(mul_z.outputs["Value"], scale_z.inputs[0])

    add_r2 = nt.nodes.new("ShaderNodeMath")
    add_r2.operation = "ADD"
    nt.links.new(mul_x.outputs["Value"], add_r2.inputs[0])
    nt.links.new(scale_z.outputs["Value"], add_r2.inputs[1])

    sqrt_r = nt.nodes.new("ShaderNodeMath")
    sqrt_r.operation = "SQRT"
    nt.links.new(add_r2.outputs["Value"], sqrt_r.inputs[0])

    mr_mid = nt.nodes.new("ShaderNodeMapRange")
    mr_mid.clamp = True
    mr_mid.interpolation_type = "SMOOTHSTEP"
    mr_mid.inputs["From Min"].default_value = 0.22
    mr_mid.inputs["From Max"].default_value = 1.45
    nt.links.new(sqrt_r.outputs["Value"], mr_mid.inputs["Value"])

    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = "RGBA"
    mix1.inputs["A"].default_value = hex_rgba("#1E2227")  # Deep dark neutral studio graphite center
    mix1.inputs["B"].default_value = hex_rgba("#091B12")  # Subtle muted emerald vignette
    nt.links.new(mr_mid.outputs["Result"], mix1.inputs["Factor"])

    mr_edge = nt.nodes.new("ShaderNodeMapRange")
    mr_edge.clamp = True
    mr_edge.interpolation_type = "SMOOTHSTEP"
    mr_edge.inputs["From Min"].default_value = 1.05
    mr_edge.inputs["From Max"].default_value = 2.35
    nt.links.new(sqrt_r.outputs["Value"], mr_edge.inputs["Value"])

    mix2 = nt.nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    mix2.inputs["B"].default_value = hex_rgba("#040806")
    nt.links.new(mix1.outputs["Result"], mix2.inputs["A"])
    nt.links.new(mr_edge.outputs["Result"], mix2.inputs["Factor"])

    bsdf.inputs["Base Color"].default_value = hex_rgba("#050708")
    if "Emission Color" in bsdf.inputs:
        nt.links.new(mix2.outputs["Result"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 0.72

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_materials():
    return {
        # Head: rich warm ginger + soft feathered cream muzzle/lower cheeks
        "sq_head": make_squirrel_head_two_tone_mat(),
        # Ears & paws: matching rich warm ginger velvet with tactile pile
        "sq_fur": make_velvet_fur_mat(
            "Mat_SqVelvetFur",
            base_hex="#A43207",
            sheen_tint_hex="#E87C38",
            roughness=0.81,
            sheen_weight=0.42,
            sheen_roughness=0.54,
            specular=0.14,
            bump_strength=0.14,
        ),
        # Warm soft cream fur for cozy chest-collar fluff peek under chin (unclipped!)
        "sq_cream": make_velvet_fur_mat(
            "Mat_SqCreamChest",
            base_hex="#C69D70",
            sheen_tint_hex="#F2D8B8",
            roughness=0.84,
            sheen_weight=0.38,
            sheen_roughness=0.58,
            specular=0.10,
            bump_strength=0.14,
        ),
        "sq_tuft": make_ear_tuft_chestnut_mat(),
        "sq_ear_in": make_velvet_fur_mat(
            "Mat_SqEarInner",
            base_hex="#D29D72",
            sheen_tint_hex="#F0CAA6",
            roughness=0.83,
            sheen_weight=0.34,
            sheen_roughness=0.58,
            specular=0.12,
            bump_strength=0.09,
        ),
        "sq_tail": make_tail_two_tone_mat(),
        # Eyes, nose, smile
        "eye_lens": make_eye_lens_mat(),
        "nose": make_satin_detail_mat("Mat_NoseCocoa", "#3A1C12", roughness=0.34, specular=0.36, coat=0.10),
        "smile": make_satin_detail_mat("Mat_SmileRecess", "#33160B", roughness=0.74, specular=0.08, coat=0.0),
        # Signature X5 matte knitted headband (rich lime knit, zero washout!)
        "headband": make_knit_fabric_mat(
            "Mat_HeadbandX5Lime",
            color_hex="#4BA61A",
            sheen_tint_hex="#8AD650",
            roughness=0.85,
            sheen_weight=0.30,
            stitch_scale=230.0,
            bump_strength=0.26,
        ),
        "headband_trim": make_knit_fabric_mat(
            "Mat_HeadbandTrim",
            color_hex="#31740F",
            sheen_tint_hex="#68B238",
            roughness=0.86,
            sheen_weight=0.26,
            stitch_scale=260.0,
            bump_strength=0.20,
        ),
        # Rich vibrant X5-green knitted hoodie (~#3FA535 in render!)
        "hoodie_main": make_knit_fabric_mat(
            "Mat_HoodieX5Green",
            color_hex="#157614",
            sheen_tint_hex="#4AB842",
            roughness=0.87,
            sheen_weight=0.30,
            stitch_scale=175.0,
            bump_strength=0.30,
        ),
        "hoodie_rib": make_knit_fabric_mat(
            "Mat_HoodieX5Rib",
            color_hex="#0C500C",
            sheen_tint_hex="#2E8A28",
            roughness=0.89,
            sheen_weight=0.26,
            stitch_scale=210.0,
            bump_strength=0.26,
        ),
        "hoodie_seam": make_knit_fabric_mat(
            "Mat_HoodieSeam",
            color_hex="#105E10",
            sheen_tint_hex="#389830",
            roughness=0.88,
            sheen_weight=0.25,
            stitch_scale=240.0,
            bump_strength=0.18,
        ),
        "hoodie_cord": make_knit_fabric_mat(
            "Mat_HoodieCordLime",
            color_hex="#6DC81D",
            sheen_tint_hex="#ACE864",
            roughness=0.82,
            sheen_weight=0.28,
            stitch_scale=290.0,
            bump_strength=0.16,
        ),
        "metal_eyelet": make_satin_detail_mat("Mat_EyeletMetal", "#9EA69E", roughness=0.32, specular=0.50, metallic=0.85),
        "cord_tip": make_satin_detail_mat("Mat_CordTip", "#D2E4B8", roughness=0.38, specular=0.30, metallic=0.15),
        # Refined matte-satin X5 charity emblem
        "heart_coral": make_satin_detail_mat("Mat_HeartCoral", "#D83A32", roughness=0.38, specular=0.30, coat=0.08),
        "white_clean": make_satin_detail_mat("Mat_WhiteClean", "#F2F2EC", roughness=0.40, specular=0.22),
        # Studio backdrop
        "backdrop": make_graphite_vignette_backdrop_mat(),
    }


# ---------------------------------------------------------------------------
# Procedural BMesh Geometry Primitives
# ---------------------------------------------------------------------------
def build_mesh_obj(name: str, bm, mat, col, parent=None, subsurf: int = 1):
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


def add_ellipsoid(bm, center, radii, rot=(0.0, 0.0, 0.0), u_segs=32, v_segs=20):
    cx, cy, cz = center
    rx, ry, rz = radii
    rot_m = Euler(rot, "XYZ").to_matrix()
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            local = Vector((math.cos(th) * cp * rx, math.sin(th) * cp * ry, sp * rz))
            row.append(bm.verts.new(Vector((cx, cy, cz)) + rot_m @ local))
        rings.append(row)
    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))


def add_tube(bm, pts, radii_xy, segs=24, cap_start=True, cap_end=True, closed_loop=False):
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
        c0 = bm.verts.new(vecs[0] - tan0 * (min(radii_xy[0]) * 0.45))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c0, rings[0][sn], rings[0][s]))
    if not closed_loop and cap_end:
        tan1 = (vecs[-1] - vecs[-2]).normalized()
        c1 = bm.verts.new(vecs[-1] + tan1 * (min(radii_xy[-1]) * 0.45))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c1, rings[-1][s], rings[-1][sn]))


def add_sculpted_fluffy_tail(bm, pts, radii_xy, segs=40):
    """Volumetric sculpted squirrel tail with graceful S-curl and organic plush fur lobes (NO flat paddle!)."""
    vecs = [Vector(p) for p in pts]
    n = len(vecs)
    rings = []
    prev_nrm = None
    for i in range(n):
        t = i / (n - 1)
        if i == 0:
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
            nrm.normalize()
        binrm = tan.cross(nrm).normalized()
        prev_nrm = nrm

        rx, ry = radii_xy[i]
        lobe_env = math.sin(t * math.pi)
        ring = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            # Tactile 6-lobe swirling plush sculpting that catches rim & key light cleanly
            fluff = 1.0 + 0.080 * lobe_env * math.cos(6.0 * ang + t * 3.1) + 0.030 * lobe_env * math.sin(3.0 * ang - t * 2.0)
            pt = vecs[i] + nrm * (math.cos(ang) * rx * fluff) + binrm * (math.sin(ang) * ry * fluff)
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))

    tan0 = (vecs[1] - vecs[0]).normalized()
    c0 = bm.verts.new(vecs[0] - tan0 * (min(radii_xy[0]) * 0.45))
    tan1 = (vecs[-1] - vecs[-2]).normalized()
    c1 = bm.verts.new(vecs[-1] + tan1 * (min(radii_xy[-1]) * 0.65))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((c0, rings[0][sn], rings[0][s]))
        bm.faces.new((c1, rings[-1][s], rings[-1][sn]))


def add_ribbed_cuff(bm, center, axis_dir, radius_inner, length, ribs=26, rib_depth=0.0036):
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
        profile = 1.0 - 0.07 * (2.0 * t) ** 2
        row = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            rib = rib_depth if (s % 2 == 0) else -rib_depth * 0.65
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


def add_torus_ring(bm, center, axis_dir, major_r, minor_r, maj_segs=20, min_segs=10):
    axis = Vector(axis_dir).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.85 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    rings = []
    for i in range(maj_segs):
        a = (i / maj_segs) * 2.0 * math.pi
        radial = u * math.cos(a) + v * math.sin(a)
        rc = c + radial * major_r
        row = []
        for j in range(min_segs):
            b = (j / min_segs) * 2.0 * math.pi
            pt = rc + radial * (math.cos(b) * minor_r) + axis * (math.sin(b) * minor_r)
            row.append(bm.verts.new(pt))
        rings.append(row)
    for i in range(maj_segs):
        inext = (i + 1) % maj_segs
        for j in range(min_segs):
            jnext = (j + 1) % min_segs
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))


def add_seamless_button_nose(bm, center, rx=0.025, ry=0.017, rz=0.016):
    cx, cy, cz = center
    u_segs, v_segs = 32, 20
    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        taper_x = 1.0 + 0.24 * sp - 0.14 * (sp * sp)
        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            lx = c_th * cp * rx * taper_x
            ly = s_th * cp * ry
            lz = sp * rz
            if lz > 0.005:
                lz -= 0.18 * (lz - 0.005)
            ly += 0.14 * ((lx / max(rx, 1e-4)) ** 2) * ry
            row.append(bm.verts.new((cx + lx, cy + ly, cz + lz)))
        rings.append(row)
    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))


# ---------------------------------------------------------------------------
# Squirrel Builder — Direction C v2 ("Premium Studio")
# ---------------------------------------------------------------------------
def build_emblem(root, col, mats, center):
    cx, cy, cz = center
    bm = bmesh.new()
    steps = 40
    layers = [(-0.15, 0.55), (-0.08, 0.90), (0.0, 1.00), (0.08, 0.90), (0.15, 0.55)]
    sc = 0.034
    rings = []
    for dy, k in layers:
        ring = []
        for i in range(steps):
            t = (i / steps) * 2.0 * math.pi
            hx = 16.0 * (math.sin(t) ** 3) / 17.0
            hz = (13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)) / 17.0
            ring.append(bm.verts.new((cx + hx * sc * k, cy + dy * sc, cz + hz * sc * k)))
        rings.append(ring)
    for li in range(len(rings) - 1):
        for i in range(steps):
            inext = (i + 1) % steps
            bm.faces.new((rings[li][i], rings[li][inext], rings[li + 1][inext], rings[li + 1][i]))
    cb = bm.verts.new((cx, cy - 0.19 * sc, cz + 0.04 * sc))
    cf = bm.verts.new((cx, cy + 0.19 * sc, cz + 0.04 * sc))
    for i in range(steps):
        inext = (i + 1) % steps
        bm.faces.new((cb, rings[0][inext], rings[0][i]))
        bm.faces.new((cf, rings[-1][i], rings[-1][inext]))
    build_mesh_obj("SQC_CharityHeart", bm, mats["heart_coral"], col, parent=root, subsurf=1)

    bm5 = bmesh.new()
    y5 = cy - 0.0076
    s5 = 0.0165
    rad5 = (0.0032, 0.0026)
    add_tube(
        bm5,
        [(cx + 0.54 * s5, y5, cz + 0.72 * s5), (cx + 0.04 * s5, y5, cz + 0.72 * s5), (cx - 0.44 * s5, y5, cz + 0.72 * s5)],
        [rad5, rad5, rad5],
        segs=14,
    )
    add_tube(
        bm5,
        [(cx - 0.44 * s5, y5, cz + 0.72 * s5), (cx - 0.44 * s5, y5, cz + 0.40 * s5), (cx - 0.44 * s5, y5, cz + 0.12 * s5)],
        [rad5, rad5, rad5],
        segs=14,
    )
    add_ellipsoid(bm5, (cx - 0.44 * s5, y5, cz + 0.72 * s5), (0.0034, 0.0028, 0.0034), u_segs=12, v_segs=8)
    belly = [
        (cx - 0.44 * s5, y5, cz + 0.12 * s5),
        (cx - 0.05 * s5, y5, cz + 0.22 * s5),
        (cx + 0.40 * s5, y5, cz + 0.10 * s5),
        (cx + 0.56 * s5, y5, cz - 0.22 * s5),
        (cx + 0.36 * s5, y5, cz - 0.58 * s5),
        (cx - 0.08 * s5, y5, cz - 0.72 * s5),
        (cx - 0.50 * s5, y5, cz - 0.56 * s5),
    ]
    add_tube(bm5, belly, [rad5] * len(belly), segs=14)
    build_mesh_obj("SQC_CharityFive", bm5, mats["white_clean"], col, parent=root, subsurf=0)


def build_squirrel_c(col, mats):
    """Build bust/waist-up Squirrel C v2 preserving the approved friendly face + 6 curator upgrades."""
    root = bpy.data.objects.new("Squirrel_C_Root", None)
    col.objects.link(root)

    # -----------------------------------------------------------------------
    # 1. HEAD: Preserved approved facial proportions (eyes ~17.5% <= 1/5, friendly smile,
    #    button nose) + soft two-tone ginger-to-cream fur shader + tactile velvet pile!
    # -----------------------------------------------------------------------
    bm_head = bmesh.new()
    u_segs, v_segs = 112, 72
    hc = Vector((0.0, 0.0, 0.748))
    rx_base, ry_base, rz_base = 0.278, 0.252, 0.234

    eye_specs = []
    for sx in (-1.0, 1.0):
        ex = sx * 0.095
        ez = 0.730
        ux = ex / (rx_base * 1.03)
        uz = (ez - hc.z) / rz_base
        uy = -math.sqrt(max(0.05, 1.0 - ux * ux - uz * uz))
        ey = uy * ry_base
        surf_pt = Vector((ex, ey, ez))
        axis_dir = Vector((sx * 0.11, -0.993, -0.02)).normalized()
        right_dir = Vector((0.0, 0.0, 1.0)).cross(axis_dir).normalized()
        up_dir = axis_dir.cross(right_dir).normalized()
        eye_specs.append((sx, surf_pt, axis_dir, right_dir, up_dir))

    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)

        cheek_bulge = 0.072 * math.exp(-((sp + 0.28) / 0.30) ** 2)
        crown_round = -0.014 * math.exp(-((sp - 0.65) / 0.32) ** 2)
        rx = rx_base * (1.0 + cheek_bulge + crown_round)
        ry = ry_base * (1.0 + 0.032 * math.exp(-((sp + 0.22) / 0.30) ** 2))
        rz = rz_base

        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, hc.z + sp * rz))

            front = max(0.0, -s_th)

            muzzle = (front ** 2.6) * math.exp(-((sp + 0.30) / 0.23) ** 2) * math.exp(-(c_th / 0.46) ** 2)
            bridge = (front ** 3.0) * math.exp(-((sp + 0.12) / 0.18) ** 2) * math.exp(-(c_th / 0.24) ** 2)
            pt.y -= 0.022 * muzzle + 0.010 * bridge
            pt.z -= 0.002 * muzzle

            cheek_apple = (
                (front ** 2.4)
                * math.exp(-((sp + 0.32) / 0.20) ** 2)
                * math.exp(-((abs(c_th) - 0.48) / 0.24) ** 2)
            )
            pt.y -= 0.015 * cheek_apple
            pt.z += 0.005 * cheek_apple
            pt.x += (1.0 if c_th >= 0 else -1.0) * 0.007 * cheek_apple

            brow_arch = (
                (front ** 2.8)
                * math.exp(-((sp - 0.22) / 0.14) ** 2)
                * math.exp(-((abs(c_th) - 0.36) / 0.20) ** 2)
            )
            pt.y -= 0.007 * brow_arch

            for _sx, surf_pt, axis_dir, right_dir, up_dir in eye_specs:
                delta = pt - surf_pt
                if delta.dot(axis_dir) > -0.10:
                    lx = delta.dot(right_dir)
                    lz = delta.dot(up_dir)
                    rad_h = 0.053
                    rad_v = 0.056
                    lz_eff = lz * (1.08 if lz < 0 else 1.0)
                    rn = math.sqrt((lx / rad_h) ** 2 + (lz_eff / rad_v) ** 2)
                    if rn < 1.52:
                        recess = 0.031 * math.exp(-((rn / 0.90) ** 4.8))
                        lid_profile = 1.0 + 0.40 * max(0.0, lz / max(rad_v, 1e-4)) + 0.22 * max(0.0, -lz / max(rad_v, 1e-4))
                        rim = 0.0074 * lid_profile * math.exp(-(((rn - 1.05) / 0.14) ** 2))
                        pt += axis_dir * (rim - recess)

            if pt.y < -0.16 and abs(pt.x) < 0.064 and 0.608 < pt.z < 0.662:
                smile_z = 0.630 + 0.015 * ((pt.x / 0.038) ** 2)
                dz_s = pt.z - smile_z
                x_env = math.exp(-((pt.x / 0.036) ** 4.0))
                z_env = math.exp(-((dz_s / 0.0055) ** 2.0))
                pt.y += 0.0056 * x_env * z_env

            row.append(bm_head.verts.new(pt))
        rings.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            if iv == 0:
                bm_head.faces.new((rings[iv][iu], rings[iv + 1][iun], rings[iv + 1][iu]))
            elif iv == v_segs - 1:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun]))
            else:
                bm_head.faces.new((rings[iv][iu], rings[iv][iun], rings[iv + 1][iun], rings[iv + 1][iu]))

    build_mesh_obj("SQC_Head", bm_head, mats["sq_head"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 2. RECESSED OPTICAL LENS EYES (~17.5% head width, snug inside eyelid rims)
    # -----------------------------------------------------------------------
    bm_eyes = bmesh.new()
    for _sx, surf_pt, axis_dir, _r, _u in eye_specs:
        lens_center = surf_pt - axis_dir * 0.031
        rot_e = axis_dir.to_track_quat("-Y", "Z").to_euler()
        add_ellipsoid(
            bm_eyes,
            lens_center,
            radii=(0.053, 0.039, 0.056),
            rot=rot_e,
            u_segs=44,
            v_segs=28,
        )
    build_mesh_obj("SQC_EyesOpticalLens", bm_eyes, mats["eye_lens"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 3. SEAMLESS BUTTON NOSE + FRIENDLY SMILE ACCENT
    # -----------------------------------------------------------------------
    bm_nose = bmesh.new()
    add_seamless_button_nose(bm_nose, center=(0.0, -0.258, 0.672), rx=0.025, ry=0.017, rz=0.016)
    build_mesh_obj("SQC_Nose", bm_nose, mats["nose"], col, parent=root, subsurf=1)

    bm_mouth = bmesh.new()
    m_pts = [
        (-0.035, -0.243, 0.641),
        (-0.018, -0.253, 0.633),
        (0.000, -0.257, 0.630),
        (0.018, -0.253, 0.633),
        (0.035, -0.243, 0.641),
    ]
    m_rads = [(0.0012, 0.0012), (0.0019, 0.0019), (0.0021, 0.0021), (0.0019, 0.0019), (0.0012, 0.0012)]
    add_tube(bm_mouth, m_pts, m_rads, segs=10)
    build_mesh_obj("SQC_SmileAccent", bm_mouth, mats["smile"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 4. REFINED MATTE KNITTED X5 HEADBAND
    # -----------------------------------------------------------------------
    bm_hb, bm_hb_trim = bmesh.new(), bmesh.new()
    steps_hb = 56
    hb_pts, hb_rads = [], []
    trim_top_pts, trim_bot_pts = [], []
    for i in range(steps_hb):
        ang = (i / steps_hb) * 2.0 * math.pi
        frontness = -math.sin(ang)
        z = 0.805 + frontness * 0.088
        sp = max(-0.92, min(0.92, (z - hc.z) / rz_base))
        cp = math.sqrt(max(0.05, 1.0 - sp * sp))
        cheek_b = 0.072 * math.exp(-((sp + 0.28) / 0.30) ** 2)
        crown_r = -0.014 * math.exp(-((sp - 0.65) / 0.32) ** 2)
        rx = rx_base * (1.0 + cheek_b + crown_r) * cp + 0.007
        ry = ry_base * (1.0 + 0.032 * math.exp(-((sp + 0.22) / 0.30) ** 2)) * cp + 0.007
        px, py = math.cos(ang) * rx, math.sin(ang) * ry
        hb_pts.append((px, py, z))
        w_band = 0.022 + max(0.0, frontness) * 0.009
        hb_rads.append((0.010, w_band))
        trim_top_pts.append((px * 0.992, py * 0.992, z + w_band * 0.78))
        trim_bot_pts.append((px * 1.004, py * 1.004, z - w_band * 0.78))

    add_tube(bm_hb, hb_pts, hb_rads, segs=20, closed_loop=True)
    add_tube(bm_hb_trim, trim_top_pts, [(0.0042, 0.0042)] * steps_hb, segs=12, closed_loop=True)
    add_tube(bm_hb_trim, trim_bot_pts, [(0.0042, 0.0042)] * steps_hb, segs=12, closed_loop=True)
    build_mesh_obj("SQC_Headband", bm_hb, mats["headband"], col, parent=root, subsurf=1)
    build_mesh_obj("SQC_HeadbandTrim", bm_hb_trim, mats["headband_trim"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 5. SCULPTED SQUIRREL EARS + SOFTER DARK CHESTNUT PLUSH TUFTS + CROWN CURLS
    # -----------------------------------------------------------------------
    bm_ears, bm_ear_in, bm_tuft = bmesh.new(), bmesh.new(), bmesh.new()
    for sx in (-1.0, 1.0):
        ear_pivot = Vector((sx * 0.168, -0.002, 0.905))
        ear_rot = Euler((0.06, sx * 0.27, -sx * 0.14), "XYZ").to_matrix()
        u_e, v_e = 36, 20
        erows = []
        for iv in range(v_e + 1):
            t = iv / v_e
            w_x = 0.074 * math.sin(t * math.pi * 0.86 + 0.20) * (1.0 - 0.34 * (t ** 1.9))
            d_y = 0.035 * math.sin(t * math.pi * 0.85 + 0.22)
            z_l = t * 0.182 - 0.030
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                lx = math.cos(ang) * max(w_x, 0.014)
                ly = math.sin(ang) * max(d_y, 0.010)
                if math.sin(ang) < 0 and 0.14 < t < 0.84:
                    dish = (-math.sin(ang)) * math.sin(((t - 0.14) / 0.70) * math.pi)
                    ly += 0.015 * dish
                helix = (abs(math.cos(ang)) ** 4.0) * math.sin(t * math.pi)
                ly -= 0.005 * helix
                row.append(bm_ears.verts.new(ear_pivot + ear_rot @ Vector((lx, ly, z_l))))
            erows.append(row)
        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))
        tip_v = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.160)))
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            bm_ears.faces.new((tip_v, erows[-1][iu], erows[-1][iun]))

        in_c = ear_pivot + ear_rot @ Vector((0.0, -0.014, 0.062))
        add_ellipsoid(
            bm_ear_in,
            in_c,
            (0.041, 0.012, 0.062),
            rot=(0.06, sx * 0.27, -sx * 0.14),
            u_segs=24,
            v_segs=14,
        )

        # Softer, plumper, rounded dark-chestnut ear tufts (3 cozy overlapping velvet feather-drops)
        tp_main = [
            ear_pivot + ear_rot @ Vector((0.0, 0.002, 0.112)),
            ear_pivot + ear_rot @ Vector((0.0, 0.004, 0.148)),
            ear_pivot + ear_rot @ Vector((sx * 0.004, 0.008, 0.180)),
            ear_pivot + ear_rot @ Vector((sx * 0.009, 0.012, 0.200)),
        ]
        add_tube(bm_tuft, tp_main, [(0.032, 0.024), (0.027, 0.021), (0.019, 0.016), (0.010, 0.009)], segs=20)

        tp_outer = [
            ear_pivot + ear_rot @ Vector((sx * 0.010, 0.004, 0.118)),
            ear_pivot + ear_rot @ Vector((sx * 0.022, 0.007, 0.152)),
            ear_pivot + ear_rot @ Vector((sx * 0.028, 0.010, 0.176)),
        ]
        add_tube(bm_tuft, tp_outer, [(0.021, 0.017), (0.016, 0.013), (0.008, 0.008)], segs=16)

        tp_inner = [
            ear_pivot + ear_rot @ Vector((-sx * 0.008, 0.003, 0.120)),
            ear_pivot + ear_rot @ Vector((-sx * 0.016, 0.006, 0.150)),
            ear_pivot + ear_rot @ Vector((-sx * 0.018, 0.009, 0.172)),
        ]
        add_tube(bm_tuft, tp_inner, [(0.019, 0.015), (0.015, 0.012), (0.008, 0.007)], segs=16)

    # Playful sculpted plush crown curls emerging above the knitted headband
    add_tube(
        bm_ears,
        [(-0.016, -0.030, 0.964), (0.012, -0.040, 1.004), (0.052, -0.032, 1.016), (0.082, -0.022, 1.000)],
        [(0.030, 0.022), (0.028, 0.021), (0.020, 0.016), (0.007, 0.006)],
        segs=18,
    )
    add_tube(
        bm_ears,
        [(-0.034, -0.010, 0.965), (-0.008, -0.016, 0.996), (0.026, -0.010, 1.002)],
        [(0.024, 0.018), (0.021, 0.016), (0.008, 0.007)],
        segs=16,
    )
    add_tube(
        bm_ears,
        [(0.006, -0.052, 0.958), (0.032, -0.060, 0.986), (0.062, -0.050, 0.986)],
        [(0.021, 0.016), (0.016, 0.013), (0.006, 0.005)],
        segs=14,
    )

    build_mesh_obj("SQC_Ears", bm_ears, mats["sq_fur"], col, parent=root, subsurf=1)
    build_mesh_obj("SQC_EarInner", bm_ear_in, mats["sq_ear_in"], col, parent=root, subsurf=1)
    build_mesh_obj("SQC_EarTufts", bm_tuft, mats["sq_tuft"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 6. RICH X5-GREEN KNITTED HOODIE (with soft cream chest fluff tucking into V-collar,
    #    ZERO exposed neck! Head casts soft contact shadow directly onto collar & shoulders.)
    # -----------------------------------------------------------------------
    bm_torso = bmesh.new()
    z_steps, a_steps = 22, 48
    t_rings = []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = 0.210 + t * 0.335
        if t < 0.14:
            sub = t / 0.14
            prof = 0.93 + 0.09 * math.sin(sub * math.pi * 0.5)
        elif t < 0.66:
            sub = (t - 0.14) / 0.52
            prof = 1.02 + 0.05 * math.sin(sub * math.pi)
        else:
            sub = (t - 0.66) / 0.34
            prof = 1.02 - 0.20 * (sub * sub)
        rx = 0.194 * prof
        ry = 0.166 * prof
        y_off = -0.008 * math.sin(t * math.pi)
        row = []
        for ia in range(a_steps):
            ang = (ia / a_steps) * 2.0 * math.pi
            row.append(bm_torso.verts.new((math.cos(ang) * rx, y_off + math.sin(ang) * ry, z)))
        t_rings.append(row)
    for iz in range(z_steps):
        for ia in range(a_steps):
            ian = (ia + 1) % a_steps
            bm_torso.faces.new((t_rings[iz][ia], t_rings[iz][ian], t_rings[iz + 1][ian], t_rings[iz + 1][ia]))
    cb = bm_torso.verts.new((0.0, 0.0, 0.205))
    ct = bm_torso.verts.new((0.0, 0.0, 0.548))
    for ia in range(a_steps):
        ian = (ia + 1) % a_steps
        bm_torso.faces.new((cb, t_rings[0][ian], t_rings[0][ia]))
        bm_torso.faces.new((ct, t_rings[-1][ia], t_rings[-1][ian]))
    build_mesh_obj("SQC_HoodieTorso", bm_torso, mats["hoodie_main"], col, parent=root, subsurf=1)

    bm_hem = bmesh.new()
    add_ribbed_cuff(bm_hem, (0.0, -0.002, 0.218), (0.0, 0.0, 1.0), 0.182, 0.044, ribs=42, rib_depth=0.0038)
    for v in bm_hem.verts:
        v.co.y *= 0.87
    build_mesh_obj("SQC_HoodieHem", bm_hem, mats["hoodie_rib"], col, parent=root, subsurf=1)

    # Cozy V-collar of hoodie hugging snugly under chin (slight V-notch reveals tiny cozy cream chest-fluff!)
    bm_hood = bmesh.new()
    for sx, y_bias in ((-1.0, -0.005), (1.0, 0.005)):
        pts_c = [
            (-sx * 0.012, -0.155 + y_bias, 0.486),
            (sx * 0.068, -0.150 + y_bias, 0.520),
            (sx * 0.140, -0.092, 0.544),
            (sx * 0.168, 0.025, 0.536),
            (sx * 0.132, 0.145, 0.506),
            (0.0, 0.184, 0.476),
        ]
        rads_c = [
            (0.025, 0.023),
            (0.035, 0.029),
            (0.043, 0.035),
            (0.052, 0.042),
            (0.058, 0.048),
            (0.062, 0.052),
        ]
        add_tube(bm_hood, pts_c, rads_c, segs=22)
    add_ellipsoid(bm_hood, (0.0, 0.170, 0.463), (0.152, 0.065, 0.070), rot=(0.24, 0.0, 0.0), u_segs=26, v_segs=16)
    build_mesh_obj("SQC_HoodCollar", bm_hood, mats["hoodie_main"], col, parent=root, subsurf=1)

    # Subtle cozy cream chest fluff tucked deep inside front V-collar (in chin contact shadow, never harsh white!)
    bm_chest = bmesh.new()
    add_ellipsoid(bm_chest, (0.0, -0.136, 0.514), (0.044, 0.022, 0.026), rot=(0.22, 0.0, 0.0), u_segs=20, v_segs=12)
    build_mesh_obj("SQC_CreamChestFluff", bm_chest, mats["sq_cream"], col, parent=root, subsurf=1)

    # Crafted front kangaroo pocket + stitched side welts
    bm_pock = bmesh.new()
    p_rows = []
    for iz in range(7):
        tz = iz / 6
        z = 0.258 + tz * 0.090
        half_ang = 0.55 - tz * 0.17
        row = []
        for ix in range(13):
            tx = (ix / 12) * 2.0 - 1.0
            ang = -math.pi * 0.5 + tx * half_ang
            row.append(bm_pock.verts.new((math.cos(ang) * 0.210, -0.008 + math.sin(ang) * 0.182, z)))
        p_rows.append(row)
    for iz in range(6):
        for ix in range(12):
            bm_pock.faces.new((p_rows[iz][ix], p_rows[iz][ix + 1], p_rows[iz + 1][ix + 1], p_rows[iz + 1][ix]))
    pock_obj = build_mesh_obj("SQC_KangarooPocket", bm_pock, mats["hoodie_main"], col, parent=root, subsurf=0)
    sol = pock_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.011
    sol.offset = -1.0
    sub = pock_obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1

    bm_seams = bmesh.new()
    for sx in (-1.0, 1.0):
        w_pts = []
        for iz in range(7):
            tz = iz / 6
            z = 0.258 + tz * 0.090
            ang = -math.pi * 0.5 + sx * (0.55 - tz * 0.17)
            w_pts.append((math.cos(ang) * 0.213, -0.008 + math.sin(ang) * 0.185, z))
        add_tube(bm_seams, w_pts, [(0.0046, 0.0046)] * len(w_pts), segs=10)
    build_mesh_obj("SQC_HoodieSeams", bm_seams, mats["hoodie_seam"], col, parent=root, subsurf=1)

    # Metallic matte eyelets + lime knitted drawstrings + aglets
    bm_eyelet, bm_cord, bm_tips = bmesh.new(), bmesh.new(), bmesh.new()
    for sx in (-1.0, 1.0):
        add_torus_ring(
            bm_eyelet,
            center=(sx * 0.028, -0.156, 0.502),
            axis_dir=(sx * 0.18, -0.96, 0.18),
            major_r=0.0086,
            minor_r=0.0023,
            maj_segs=20,
            min_segs=10,
        )
    build_mesh_obj("SQC_DrawstringEyelets", bm_eyelet, mats["metal_eyelet"], col, parent=root, subsurf=1)

    cord_specs = [
        [
            (-0.028, -0.154, 0.502),
            (-0.034, -0.177, 0.470),
            (-0.040, -0.186, 0.432),
            (-0.035, -0.189, 0.398),
        ],
        [
            (0.028, -0.154, 0.502),
            (0.036, -0.177, 0.468),
            (0.038, -0.187, 0.428),
            (0.043, -0.189, 0.394),
        ],
    ]
    for pts in cord_specs:
        add_tube(bm_cord, pts, [(0.0066, 0.0066), (0.0064, 0.0064), (0.0062, 0.0062), (0.0060, 0.0060)], segs=14)
        end_p = Vector(pts[-1])
        add_ellipsoid(bm_tips, end_p + Vector((0.0, 0.0, -0.009)), (0.0068, 0.0068, 0.011), u_segs=14, v_segs=10)
    build_mesh_obj("SQC_Drawstrings", bm_cord, mats["hoodie_cord"], col, parent=root, subsurf=1)
    build_mesh_obj("SQC_DrawstringTips", bm_tips, mats["cord_tip"], col, parent=root, subsurf=1)

    build_emblem(root, col, mats, (0.096, -0.166, 0.434))

    # -----------------------------------------------------------------------
    # 7. COZY SLEEVES + PLUSH MITTEN PAWS
    # -----------------------------------------------------------------------
    for side, sx in (("L", 1.0), ("R", -1.0)):
        bm_sl = bmesh.new()
        s_pts = [
            (sx * 0.142, 0.002, 0.466),
            (sx * 0.214, -0.008, 0.412),
            (sx * 0.262, -0.024, 0.348),
            (sx * 0.284, -0.040, 0.288),
        ]
        s_rads = [(0.075, 0.071), (0.067, 0.065), (0.061, 0.059), (0.055, 0.054)]
        add_tube(bm_sl, s_pts, s_rads, segs=24)
        build_mesh_obj(f"SQC_Sleeve_{side}", bm_sl, mats["hoodie_main"], col, parent=root, subsurf=1)

        cuff_dir = (Vector(s_pts[-1]) - Vector(s_pts[-2])).normalized()
        bm_cf = bmesh.new()
        add_ribbed_cuff(bm_cf, s_pts[-1], cuff_dir, 0.053, 0.036, ribs=22, rib_depth=0.0036)
        build_mesh_obj(f"SQC_Cuff_{side}", bm_cf, mats["hoodie_rib"], col, parent=root, subsurf=1)

        bm_paw = bmesh.new()
        paw_base = Vector(s_pts[-1]) + cuff_dir * 0.034
        paw_rot = cuff_dir.to_track_quat("-Z", "Y").to_euler()
        add_ellipsoid(bm_paw, paw_base, (0.043, 0.037, 0.052), rot=paw_rot, u_segs=26, v_segs=18)
        thumb_pos = paw_base + Vector((-sx * 0.026, -0.020, 0.008))
        add_ellipsoid(bm_paw, thumb_pos, (0.020, 0.018, 0.025), rot=(0.35, -sx * 0.42, 0.0), u_segs=18, v_segs=12)
        build_mesh_obj(f"SQC_MittenPaw_{side}", bm_paw, mats["sq_fur"], col, parent=root, subsurf=1)

    # -----------------------------------------------------------------------
    # 8. SCULPTED TWO-TONE CURLED SQUIRREL TAIL (smooth graceful S-curl + cream tip,
    #    framed completely inside BOTH front & 3/4 shots with zero cropping!)
    # -----------------------------------------------------------------------
    bm_tail = bmesh.new()
    t_pts = [
        (0.015, 0.145, 0.255),  # root at lower back
        (0.072, 0.245, 0.340),  # sweeps out behind hip
        (0.155, 0.335, 0.490),  # rises & swells into lush lower belly
        (0.228, 0.355, 0.675),  # widest plush mid-arc
        (0.262, 0.305, 0.855),  # arches gracefully upward
        (0.258, 0.240, 0.985),  # smooth crest of curl
        (0.278, 0.215, 1.055),  # smooth upper curl peak
        (0.322, 0.235, 1.068),  # graceful outward hook
        (0.358, 0.275, 1.035),  # tapering cream tip curling softly
        (0.372, 0.312, 0.982),  # soft tapered plush cream tip!
    ]
    t_rads = [
        (0.050, 0.048),
        (0.088, 0.082),
        (0.130, 0.120),
        (0.154, 0.140),
        (0.148, 0.134),
        (0.120, 0.110),
        (0.095, 0.088),
        (0.070, 0.064),
        (0.044, 0.040),
        (0.020, 0.018),
    ]
    add_sculpted_fluffy_tail(bm_tail, t_pts, t_rads, segs=40)
    build_mesh_obj("SQC_SculptedTail", bm_tail, mats["sq_tail"], col, parent=root, subsurf=2)

    return root


# ---------------------------------------------------------------------------
# High-Contrast Volumetric Studio Stage, Classic 3-Point Lighting & Camera
# ---------------------------------------------------------------------------
def build_studio_backdrop(col_stage, mats):
    bm_w = bmesh.new()
    rows = []
    for k in range(16):
        t = k / 15
        ang = -0.85 + t * 1.70
        x = math.sin(ang) * 5.2
        y = 3.2 + (1.0 - math.cos(ang)) * -1.4
        rows.append((bm_w.verts.new((x, y, -0.8)), bm_w.verts.new((x, y, 3.8))))
    for k in range(len(rows) - 1):
        bm_w.faces.new((rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]))
    return build_mesh_obj("Studio_GraphiteBackdrop", bm_w, mats["backdrop"], col_stage, subsurf=1)


def setup_3point_studio_lighting(col_lights):
    """High-contrast volumetric 3-point portrait studio lighting:
    1. Stronger elevated 45-deg Octabox Key (spread 52 deg) -> rich sculptural facial modeling +
       soft realistic contact shadow of the head falling directly onto hoodie collar & chest!
    2. Restrained broad side Fill (~28% of Key power, visible_glossy=False) -> deep velvety shadows.
    3. Crisp narrow Rim strips (cool shadow-side + warm key-side + subtle crown kicker) -> razor-clean
       luminous velvet rim separating head, ears & tail from dark graphite backdrop.
    """
    def add_area(name, loc, target, energy, sx, sy, color, shape="RECTANGLE", spread_deg=85.0, glossy=True):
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
        return lo

    target = (0.0, -0.02, 0.68)

    # 1. KEY: Elevated 45-deg studio Octabox (casts clear soft contact shadow of chin/head onto hoodie!)
    key_energy = 205.0
    add_area(
        "LGT_Key_Octabox45",
        loc=(-1.95, -1.85, 2.25),
        target=target,
        energy=key_energy,
        sx=1.45,
        sy=1.45,
        color=(1.0, 0.978, 0.948),
        shape="DISK",
        spread_deg=52.0,
        glossy=True,
    )

    # 2. FILL: Controlled soft side bounce (~27% of Key) — keeps strong volumetric contrast & deep shadow under head!
    add_area(
        "LGT_Fill_Soft27",
        loc=(2.85, -1.15, 1.02),
        target=target,
        energy=key_energy * 0.27,
        sx=2.40,
        sy=2.10,
        color=(0.88, 0.955, 1.0),
        shape="ELLIPSE",
        spread_deg=92.0,
        glossy=False,
    )

    # 3A. RIM (shadow-side crisp thin cool strip — continuous edge light along right ear, cheek, shoulder & tail!)
    add_area(
        "LGT_Rim_CoolEdge",
        loc=(1.32, 1.25, 1.38),
        target=(0.0, 0.0, 0.72),
        energy=410.0,
        sx=0.28,
        sy=2.35,
        color=(0.85, 0.945, 1.0),
        shape="RECTANGLE",
        spread_deg=44.0,
        glossy=True,
    )

    # 3B. RIM (key-side thin warm strip — crisp golden separation along left ear, tuft & cheek!)
    add_area(
        "LGT_Rim_WarmEdge",
        loc=(-1.35, 1.40, 1.55),
        target=(0.0, 0.0, 0.76),
        energy=220.0,
        sx=0.30,
        sy=2.05,
        color=(1.0, 0.86, 0.64),
        shape="RECTANGLE",
        spread_deg=44.0,
        glossy=False,
    )

    # 3C. HAIR/EAR CROWN RIM (gentle top-back kicker separating crown curls from backdrop without bleaching cream tail)
    add_area(
        "LGT_Rim_CrownTop",
        loc=(-0.10, 1.25, 2.35),
        target=(0.0, 0.0, 0.95),
        energy=75.0,
        sx=0.80,
        sy=0.28,
        color=(0.98, 0.94, 0.88),
        shape="RECTANGLE",
        spread_deg=42.0,
        glossy=False,
    )

    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("StudioWorld_C")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#090C0F")
    bg.inputs["Strength"].default_value = 0.035


def add_portrait_camera(col_cams):
    """85mm studio portrait camera framed cleanly waist-up with generous room for the curled two-tone tail."""
    cd = bpy.data.cameras.new("CAM_StudioPortrait")
    cd.lens = 85.0
    cd.sensor_width = 36.0

    cd.dof.use_dof = True
    cd.dof.aperture_fstop = 4.8

    co = bpy.data.objects.new("CAM_StudioPortrait", cd)
    col_cams.objects.link(co)
    cam_loc = Vector((0.03, -2.66, 0.745))
    cam_target = Vector((0.03, 0.0, 0.715))
    co.location = cam_loc
    co.rotation_euler = (cam_target - cam_loc).to_track_quat("-Z", "Y").to_euler()
    cd.dof.focus_distance = (Vector((0.0, -0.22, 0.73)) - cam_loc).length
    return co


def configure_cycles(samples=64, res_x=1280, res_y=1600):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = min(samples, 64)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.020
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "denoising_prefilter"):
        scene.cycles.denoising_prefilter = "ACCURATE"

    # Slightly crisper than 1.85 so delicate velvet pile & knit stitch stay cleanly legible
    if hasattr(scene.cycles, "pixel_filter_type"):
        scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    if hasattr(scene.cycles, "filter_width"):
        scene.cycles.filter_width = 1.55

    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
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

    scene.view_settings.view_transform = "Filmic"
    for look_candidate in ("Filmic - Medium Contrast", "Medium Contrast", "None"):
        try:
            scene.view_settings.look = look_candidate
            break
        except Exception:
            continue
    scene.view_settings.exposure = -0.50
    scene.view_settings.gamma = 1.0
    print(
        f"COLOR_MGMT transform={scene.view_settings.view_transform} "
        f"look={scene.view_settings.look} exposure={scene.view_settings.exposure}",
        flush=True,
    )


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--prefix", default="squirrel_c_v2")
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    args = parser.parse_args(extra)

    os.makedirs(OUT_DIR, exist_ok=True)
    clear_scene()

    col_char = get_col("COL_Squirrel_C")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    build_studio_backdrop(col_stage, mats)
    setup_3point_studio_lighting(col_lights)
    root = build_squirrel_c(col_char, mats)
    cam = add_portrait_camera(col_cams)
    bpy.context.scene.camera = cam
    configure_cycles(samples=args.samples, res_x=args.res_x, res_y=args.res_y)

    shots = [
        (f"{args.prefix}_front.png", 0.0),
        (f"{args.prefix}_34.png", -0.52),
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
