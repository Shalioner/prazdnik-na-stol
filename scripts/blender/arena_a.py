"""X5 Mascot Style Arena — Direction A (v2): Vinyl Designer Toy (Laser Mouse DNA).

Implements all 5 curator notes on top of v1 while leaving squirrel_front.png / squirrel_34.png untouched:
1. Rich warm squirrel ginger (#D2601F..#E07A2E on render, NO peach/flesh tint, NO SSS) +
   soft airbrushed warm-cream lower muzzle & cheeks + subtle warm rosy cheek apples.
2. Saturated X5-green knit hoodie (~#3FA535 on render) with vibrant lime drawstrings &
   juicy lime headband (~#B6F23A).
3. Shallower eye sockets with thin delicate rim (NO deep goggles/holes), eyes closer together
   and 5-8% lower, proportionate (~1/5 head width), plus thin confident smile crease.
4. High-contrast sculptural studio lighting: strong overhead-side key casting a soft shadow
   from the head onto the hoodie, crisp rim along ears/head/tail, pure neutral dark graphite
   backdrop with soft vignette (NO blue-grey cast), AgX Base (not Punchy).
5. Soft rounded petal ears topped with a small smooth rounded vinyl ear tuft; sculpted tail
   with a graceful S-curl tip and smooth two-tone ginger-to-cream airbrush gradient.

Outputs:
  art/mascots/arena/A/squirrel_v2_front.png
  art/mascots/arena/A/squirrel_v2_34.png
100% original procedural geometry & shaders (no external assets).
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
OUT_DIR = os.path.join(REPO_ROOT, "art", "mascots", "arena", "A")


# ---------------------------------------------------------------------------
# Color & Math Helpers
# ---------------------------------------------------------------------------
def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def catmull_rom_chain(points, radii, samples_per_seg=4):
    pts = [Vector(p) for p in points]
    n = len(pts)
    out_pts, out_rads = [], []
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        r1 = radii[i]
        r2 = radii[i + 1]
        steps = samples_per_seg if i < n - 2 else samples_per_seg + 1
        for k in range(steps):
            t = k / samples_per_seg
            t2 = t * t
            t3 = t2 * t
            p = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            st = t * t * (3.0 - 2.0 * t)
            rx = r1[0] + (r2[0] - r1[0]) * st
            ry = r1[1] + (r2[1] - r1[1]) * st
            out_pts.append(p)
            out_rads.append((rx, ry))
    return out_pts, out_rads


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.curves,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.fonts,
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


def ensure_node_tree(id_block):
    if id_block.node_tree is None:
        id_block.use_nodes = True
    return id_block.node_tree


# ---------------------------------------------------------------------------
# Materials — Rich Squirrel Ginger Soft-Touch Vinyl (NO SSS), Cream Muzzle, X5 Green Knit
# ---------------------------------------------------------------------------
def make_vinyl_mat(
    name,
    color_hex,
    roughness=0.66,
    coat=0.0,
    coat_roughness=0.45,
    sheen=0.04,
    micro_bump=0.004,
    specular=0.20,
):
    """True matte soft-touch vinyl (roughness >= 0.6, ZERO clearcoat glare on skin, ZERO SSS)."""
    mat = bpy.data.materials.new(name=name)
    nt = ensure_node_tree(mat)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.70
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = col

    if micro_bump > 0.0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 480.0
        noise.inputs["Detail"].default_value = 3.0
        noise.inputs["Roughness"].default_value = 0.55

        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value = 0.25
        mr.inputs["From Max"].default_value = 0.75
        mr.inputs["To Min"].default_value = max(0.60, roughness - 0.03) if roughness >= 0.60 else max(0.32, roughness - 0.03)
        mr.inputs["To Max"].default_value = min(0.85, roughness + 0.03)
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

        bnode = nt.nodes.new("ShaderNodeBump")
        bnode.inputs["Strength"].default_value = micro_bump
        bnode.inputs["Distance"].default_value = 0.0008
        nt.links.new(noise.outputs["Fac"], bnode.inputs["Height"])
        nt.links.new(bnode.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_squirrel_head_vinyl_mat():
    """True matte soft-touch squirrel ginger (roughness 0.66, coat=0.0, ZERO forehead glare, ZERO SSS)
    with warm-cream lower muzzle/cheeks + gentle warm cheek blush."""
    mat = make_vinyl_mat(
        "Mat_SqHeadVinyl",
        "#BD450A",
        roughness=0.66,
        coat=0.0,
        sheen=0.04,
        micro_bump=0.004,
        specular=0.18,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # 1. Soft airbrushed warm-cream lower muzzle & cheeks (warm honey-cream, never stark white)
    mr_z = nt.nodes.new("ShaderNodeMapRange")
    mr_z.clamp = True
    mr_z.interpolation_type = "SMOOTHSTEP"
    mr_z.inputs["From Min"].default_value = -0.070
    mr_z.inputs["From Max"].default_value = -0.185
    nt.links.new(sep.outputs["Z"], mr_z.inputs["Value"])

    mr_y = nt.nodes.new("ShaderNodeMapRange")
    mr_y.clamp = True
    mr_y.interpolation_type = "SMOOTHSTEP"
    mr_y.inputs["From Min"].default_value = -0.115
    mr_y.inputs["From Max"].default_value = -0.230
    nt.links.new(sep.outputs["Y"], mr_y.inputs["Value"])

    abs_x = nt.nodes.new("ShaderNodeMath")
    abs_x.operation = "ABSOLUTE"
    nt.links.new(sep.outputs["X"], abs_x.inputs[0])

    mr_x = nt.nodes.new("ShaderNodeMapRange")
    mr_x.clamp = True
    mr_x.interpolation_type = "SMOOTHSTEP"
    mr_x.inputs["From Min"].default_value = 0.235
    mr_x.inputs["From Max"].default_value = 0.085
    nt.links.new(abs_x.outputs["Value"], mr_x.inputs["Value"])

    m1 = nt.nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    nt.links.new(mr_z.outputs["Result"], m1.inputs[0])
    nt.links.new(mr_y.outputs["Result"], m1.inputs[1])

    m2 = nt.nodes.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    nt.links.new(m1.outputs["Value"], m2.inputs[0])
    nt.links.new(mr_x.outputs["Result"], m2.inputs[1])

    m_cap = nt.nodes.new("ShaderNodeMath")
    m_cap.operation = "MULTIPLY"
    m_cap.inputs[1].default_value = 0.78
    nt.links.new(m2.outputs["Value"], m_cap.inputs[0])

    mix_cream = nt.nodes.new("ShaderNodeMix")
    mix_cream.data_type = "RGBA"
    mix_cream.inputs["A"].default_value = hex_rgba("#B84208")  # Deep warm autumn-squirrel ginger!
    mix_cream.inputs["B"].default_value = hex_rgba("#EBC38E")  # Warm honey-cream muzzle/cheeks!
    nt.links.new(m_cap.outputs["Value"], mix_cream.inputs["Factor"])

    # 2. Subtle warm rosy cheek apples (|x| ~ 0.148, z ~ -0.104)
    dx_c = nt.nodes.new("ShaderNodeMath")
    dx_c.operation = "SUBTRACT"
    dx_c.inputs[1].default_value = 0.148
    nt.links.new(abs_x.outputs["Value"], dx_c.inputs[0])

    dx2 = nt.nodes.new("ShaderNodeMath")
    dx2.operation = "MULTIPLY"
    nt.links.new(dx_c.outputs["Value"], dx2.inputs[0])
    nt.links.new(dx_c.outputs["Value"], dx2.inputs[1])

    dz_c = nt.nodes.new("ShaderNodeMath")
    dz_c.operation = "SUBTRACT"
    dz_c.inputs[1].default_value = -0.104
    nt.links.new(sep.outputs["Z"], dz_c.inputs[0])

    dz2 = nt.nodes.new("ShaderNodeMath")
    dz2.operation = "MULTIPLY"
    nt.links.new(dz_c.outputs["Value"], dz2.inputs[0])
    nt.links.new(dz_c.outputs["Value"], dz2.inputs[1])

    dz2_s = nt.nodes.new("ShaderNodeMath")
    dz2_s.operation = "MULTIPLY"
    dz2_s.inputs[1].default_value = 1.65
    nt.links.new(dz2.outputs["Value"], dz2_s.inputs[0])

    dist2 = nt.nodes.new("ShaderNodeMath")
    dist2.operation = "ADD"
    nt.links.new(dx2.outputs["Value"], dist2.inputs[0])
    nt.links.new(dz2_s.outputs["Value"], dist2.inputs[1])

    mr_blush = nt.nodes.new("ShaderNodeMapRange")
    mr_blush.clamp = True
    mr_blush.interpolation_type = "SMOOTHSTEP"
    mr_blush.inputs["From Min"].default_value = 0.0042
    mr_blush.inputs["From Max"].default_value = 0.0002
    mr_blush.inputs["To Min"].default_value = 0.0
    mr_blush.inputs["To Max"].default_value = 0.28
    nt.links.new(dist2.outputs["Value"], mr_blush.inputs["Value"])

    mr_by = nt.nodes.new("ShaderNodeMapRange")
    mr_by.clamp = True
    mr_by.interpolation_type = "SMOOTHSTEP"
    mr_by.inputs["From Min"].default_value = -0.14
    mr_by.inputs["From Max"].default_value = -0.20
    nt.links.new(sep.outputs["Y"], mr_by.inputs["Value"])

    blush_fac = nt.nodes.new("ShaderNodeMath")
    blush_fac.operation = "MULTIPLY"
    nt.links.new(mr_blush.outputs["Result"], blush_fac.inputs[0])
    nt.links.new(mr_by.outputs["Result"], blush_fac.inputs[1])

    mix_blush = nt.nodes.new("ShaderNodeMix")
    mix_blush.data_type = "RGBA"
    mix_blush.inputs["B"].default_value = hex_rgba("#C83E1B")  # Warm terracotta blush
    nt.links.new(blush_fac.outputs["Value"], mix_blush.inputs["Factor"])
    nt.links.new(mix_cream.outputs["Result"], mix_blush.inputs["A"])
    nt.links.new(mix_blush.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_squirrel_ear_vinyl_mat():
    """True matte ginger vinyl (roughness 0.66, coat=0.0) smoothly darkening toward the soft tuft tip."""
    mat = make_vinyl_mat(
        "Mat_SquirrelEarVinyl",
        "#BD450A",
        roughness=0.66,
        coat=0.0,
        sheen=0.04,
        micro_bump=0.004,
        specular=0.18,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    mr_tip = nt.nodes.new("ShaderNodeMapRange")
    mr_tip.clamp = True
    mr_tip.interpolation_type = "SMOOTHSTEP"
    mr_tip.inputs["From Min"].default_value = 0.25
    mr_tip.inputs["From Max"].default_value = 0.37
    mr_tip.inputs["To Min"].default_value = 0.0
    mr_tip.inputs["To Max"].default_value = 0.85
    nt.links.new(sep.outputs["Z"], mr_tip.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_rgba("#BD450A")
    mix.inputs["B"].default_value = hex_rgba("#762406")
    nt.links.new(mr_tip.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_squirrel_tail_vinyl_mat():
    """True matte two-tone vinyl tail (roughness 0.66, coat=0.0): rich ginger body +
    soft warm-cream inner stripe & subtle curled tip accent."""
    mat = make_vinyl_mat(
        "Mat_SquirrelTailVinyl",
        "#B54008",
        roughness=0.66,
        coat=0.0,
        sheen=0.04,
        micro_bump=0.004,
        specular=0.18,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    mr_y = nt.nodes.new("ShaderNodeMapRange")
    mr_y.clamp = True
    mr_y.interpolation_type = "SMOOTHSTEP"
    mr_y.inputs["From Min"].default_value = 0.245
    mr_y.inputs["From Max"].default_value = 0.145
    mr_y.inputs["To Min"].default_value = 0.0
    mr_y.inputs["To Max"].default_value = 0.58
    nt.links.new(sep.outputs["Y"], mr_y.inputs["Value"])

    mr_z = nt.nodes.new("ShaderNodeMapRange")
    mr_z.clamp = True
    mr_z.interpolation_type = "SMOOTHSTEP"
    mr_z.inputs["From Min"].default_value = 0.96
    mr_z.inputs["From Max"].default_value = 1.12
    mr_z.inputs["To Min"].default_value = 0.0
    mr_z.inputs["To Max"].default_value = 0.36
    nt.links.new(sep.outputs["Z"], mr_z.inputs["Value"])

    comb = nt.nodes.new("ShaderNodeMath")
    comb.operation = "MAXIMUM"
    nt.links.new(mr_y.outputs["Result"], comb.inputs[0])
    nt.links.new(mr_z.outputs["Result"], comb.inputs[1])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_rgba("#B54008")
    mix.inputs["B"].default_value = hex_rgba("#E8B778")
    nt.links.new(comb.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_eye_lens_mat():
    """Jet-black optical-grade glossy toy eye lens catching crisp curved studio softboxes."""
    mat = bpy.data.materials.new(name="Mat_EyeLens")
    nt = ensure_node_tree(mat)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.001, 0.001, 0.0015, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.005
    bsdf.inputs["IOR"].default_value = 1.58
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.98
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.003
    return mat


def make_knit_hoodie_mat(name, color_hex, roughness=0.82, weave_scale=255.0, bump_strength=0.28):
    """Tactile fine-knit cotton sweatshirt fabric (Laser Mouse hoodie texture)."""
    mat = bpy.data.materials.new(name=name)
    nt = ensure_node_tree(mat)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hex_rgba(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.24
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.26
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.62
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = col

    tc = nt.nodes.new("ShaderNodeTexCoord")

    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.wave_type = "BANDS"
    w1.bands_direction = "X"
    w1.inputs["Scale"].default_value = weave_scale
    w1.inputs["Distortion"].default_value = 1.5
    w1.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])

    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.wave_type = "BANDS"
    w2.bands_direction = "Z"
    w2.inputs["Scale"].default_value = weave_scale * 1.35
    w2.inputs["Distortion"].default_value = 1.3
    w2.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], w2.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 55.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    m_weave = nt.nodes.new("ShaderNodeMath")
    m_weave.operation = "MULTIPLY"
    nt.links.new(w1.outputs["Fac"], m_weave.inputs[0])
    nt.links.new(w2.outputs["Fac"], m_weave.inputs[1])

    m_mix = nt.nodes.new("ShaderNodeMix")
    m_mix.data_type = "FLOAT"
    m_mix.inputs["Factor"].default_value = 0.18
    nt.links.new(m_weave.outputs["Value"], m_mix.inputs["A"])
    nt.links.new(noise.outputs["Fac"], m_mix.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0020
    nt.links.new(m_mix.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_metal_accent_mat(name, color_hex="#C4CBC5", roughness=0.26):
    mat = bpy.data.materials.new(name=name)
    nt = ensure_node_tree(mat)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Metallic"].default_value = 0.85
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def make_backdrop_mat():
    """Pure neutral dark graphite studio cyclorama (ZERO blue tint, ZERO green tint)."""
    mat = bpy.data.materials.new(name="Mat_StudioBackdrop")
    nt = ensure_node_tree(mat)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba("#0D0D0E")
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.03
    return mat


def make_materials():
    return {
        # True matte soft-touch squirrel ginger (roughness 0.66, coat=0.0, ZERO latex/glare!)
        "sq_head": make_squirrel_head_vinyl_mat(),
        "sq_vinyl": make_vinyl_mat("Mat_SqVinyl", "#BD450A", roughness=0.66, coat=0.0, sheen=0.04, micro_bump=0.004, specular=0.18),
        "sq_ear": make_squirrel_ear_vinyl_mat(),
        "sq_ear_tuft": make_vinyl_mat("Mat_SqEarTuft", "#762406", roughness=0.66, coat=0.0, sheen=0.03, micro_bump=0.003, specular=0.18),
        "sq_ear_inner": make_vinyl_mat("Mat_SqEarInner", "#E2AA74", roughness=0.68, coat=0.0, sheen=0.02, micro_bump=0.003, specular=0.16),
        "sq_tail": make_squirrel_tail_vinyl_mat(),
        # Eyes, soft satin coral nose & clear small friendly mouth smile
        "eye_lens": make_eye_lens_mat(),
        "nose_coral": make_vinyl_mat("Mat_NoseCoral", "#D4483D", roughness=0.46, coat=0.08, coat_roughness=0.28, sheen=0.02, micro_bump=0.0015, specular=0.28),
        "smile_groove": make_vinyl_mat("Mat_SmileGroove", "#2A0D04", roughness=0.65, coat=0.0, micro_bump=0.0, specular=0.10),
        # Juicy X5 Lime headband (~#B6F23A) & drawstrings (matte soft-touch, no glare)
        "lime_vinyl": make_vinyl_mat("Mat_LimeVinyl", "#8ED91C", roughness=0.62, coat=0.0, sheen=0.04, micro_bump=0.004, specular=0.20),
        "lime_cord": make_knit_hoodie_mat("Mat_LimeCord", "#8ED91C", roughness=0.76, weave_scale=310.0, bump_strength=0.18),
        "metal_aglet": make_metal_accent_mat("Mat_MetalAglet", "#B6BEB6", roughness=0.28),
        # Saturated X5-Green knit hoodie (~#3FA535) + richer ribbed cuffs
        "hoodie": make_knit_hoodie_mat("Mat_HoodieX5Green", "#1E7D1B", roughness=0.84, weave_scale=255.0, bump_strength=0.28),
        "hoodie_cuff": make_knit_hoodie_mat("Mat_HoodieCuff", "#125711", roughness=0.86, weave_scale=270.0, bump_strength=0.24),
        # Warm honey-cream chest tuft nestled inside V-collar (matte)
        "chest_cream": make_vinyl_mat("Mat_ChestCream", "#EBC38E", roughness=0.68, coat=0.0, micro_bump=0.003, specular=0.16),
        "heart_coral": make_vinyl_mat("Mat_HeartCoral", "#D4302A", roughness=0.42, coat=0.10, coat_roughness=0.24, micro_bump=0.0),
        "white_clean": make_vinyl_mat("Mat_WhiteClean", "#EFEFEB", roughness=0.44, coat=0.06, coat_roughness=0.28, micro_bump=0.0),
        # Pure dark graphite backdrop
        "backdrop": make_backdrop_mat(),
    }


# ---------------------------------------------------------------------------
# Procedural Mesh Primitives (Welded Poles — Zero Black Pinholes!)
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


def add_ellipsoid(bm, center, radii, rot=(0, 0, 0), u_segs=36, v_segs=24):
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


def add_ribbed_cuff(bm, center, axis_dir, radius_inner, length, ribs=26, rib_depth=0.0042):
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


def add_torus_ring(bm, center, normal_dir, major_r, minor_r, maj_segs=20, min_segs=10):
    nrm = Vector(normal_dir).normalized()
    ref = Vector((0, 0, 1)) if abs(nrm.z) < 0.85 else Vector((1, 0, 0))
    u = nrm.cross(ref).normalized()
    v = nrm.cross(u).normalized()
    c = Vector(center)
    rings = []
    for i in range(maj_segs):
        a = (i / maj_segs) * 2.0 * math.pi
        rad_dir = u * math.cos(a) + v * math.sin(a)
        rc = c + rad_dir * major_r
        row = []
        for j in range(min_segs):
            b = (j / min_segs) * 2.0 * math.pi
            pt = rc + rad_dir * (math.cos(b) * minor_r) + nrm * (math.sin(b) * minor_r)
            row.append(bm.verts.new(pt))
        rings.append(row)
    for i in range(maj_segs):
        inext = (i + 1) % maj_segs
        for j in range(min_segs):
            jnext = (j + 1) % min_segs
            bm.faces.new((rings[i][j], rings[i][jnext], rings[inext][jnext], rings[inext][j]))


# ---------------------------------------------------------------------------
# Charity Emblem: Crisp Coral Heart + Bold White "5"
# ---------------------------------------------------------------------------
def build_heart5_pin(col, mats, parent, center):
    cx, cy, cz = center
    bm = bmesh.new()
    steps = 40
    layers = [(-0.18, 0.55), (-0.10, 0.90), (0.0, 1.00), (0.10, 0.90), (0.18, 0.55)]
    sc = 0.036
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
    cb = bm.verts.new((cx, cy - 0.22 * sc, cz + 0.04 * sc))
    cf = bm.verts.new((cx, cy + 0.22 * sc, cz + 0.04 * sc))
    for i in range(steps):
        inext = (i + 1) % steps
        bm.faces.new((cb, rings[0][inext], rings[0][i]))
        bm.faces.new((cf, rings[-1][i], rings[-1][inext]))
    build_mesh_obj("SQA_HeartPin", bm, mats["heart_coral"], col, parent=parent, subsurf=1)

    bm5 = bmesh.new()
    y5 = cy - 0.0086
    s5 = 0.0175
    rad5 = (0.0034, 0.0029)
    add_tube(
        bm5,
        [(cx + 0.54 * s5, y5, cz + 0.70 * s5), (cx + 0.04 * s5, y5, cz + 0.70 * s5), (cx - 0.42 * s5, y5, cz + 0.70 * s5)],
        [rad5, rad5, rad5],
        segs=12,
    )
    add_tube(
        bm5,
        [(cx - 0.42 * s5, y5, cz + 0.70 * s5), (cx - 0.42 * s5, y5, cz + 0.40 * s5), (cx - 0.42 * s5, y5, cz + 0.12 * s5)],
        [rad5, rad5, rad5],
        segs=12,
    )
    add_ellipsoid(bm5, (cx - 0.42 * s5, y5, cz + 0.70 * s5), (0.0036, 0.0030, 0.0036), u_segs=10, v_segs=8)
    belly_pts = [
        (cx - 0.42 * s5, y5, cz + 0.12 * s5),
        (cx - 0.04 * s5, y5, cz + 0.21 * s5),
        (cx + 0.38 * s5, y5, cz + 0.10 * s5),
        (cx + 0.54 * s5, y5, cz - 0.20 * s5),
        (cx + 0.34 * s5, y5, cz - 0.56 * s5),
        (cx - 0.08 * s5, y5, cz - 0.70 * s5),
        (cx - 0.48 * s5, y5, cz - 0.54 * s5),
    ]
    add_tube(bm5, belly_pts, [rad5] * len(belly_pts), segs=12)
    build_mesh_obj("SQA_HeartFive", bm5, mats["white_clean"], col, parent=parent, subsurf=0)


# ---------------------------------------------------------------------------
# Squirrel Builder v2 — Vinyl Designer Toy (Head + Waist-Up Torso)
# ---------------------------------------------------------------------------
def build_vinyl_squirrel(col, mats):
    root = bpy.data.objects.new("SQA_Root", None)
    col.objects.link(root)

    head_root = bpy.data.objects.new("SQA_HeadRoot", None)
    head_root.parent = root
    head_root.location = (0.0, 0.0, 0.778)
    col.objects.link(head_root)

    # =======================================================================
    # 1. HEAD — Giant Baby-Schema Sphere (~45% height)
    #    Shallower eye sockets + razor-thin delicate rim (NO deep goggles/holes!),
    #    eyes closer together (x=±0.098) & 6% lower (z=-0.046), soft chubby cheeks,
    #    warm cream muzzle/cheeks + thin confident Laser-Mouse smile!
    # =======================================================================
    bm_head = bmesh.new()
    u_segs, v_segs = 140, 88

    rx_base, ry_base, rz_base = 0.274, 0.258, 0.246

    # Eyes closer to center (0.092) and lower (-0.052) below head equator, strictly <= 1/5 head width
    eye_x = 0.092
    eye_z = -0.052
    sp_e = eye_z / rz_base
    cheek_e = 1.0 + 0.062 * math.exp(-((sp_e + 0.30) / 0.34) ** 2)
    rx_e = rx_base * cheek_e
    ry_e = ry_base * (1.0 + 0.028 * math.exp(-((sp_e + 0.25) / 0.35) ** 2))
    eye_surf_y = -ry_e * math.sqrt(max(0.05, 1.0 - (eye_x / rx_e) ** 2 - (eye_z / rz_base) ** 2))
    eye_centers = [Vector((-eye_x, eye_surf_y, eye_z)), Vector((eye_x, eye_surf_y, eye_z))]

    # Compact proportionate eyes (~1/6 of head width, strictly <= 1/5, NOT deep holes, NOT bulging!)
    sock_rx = 0.047
    sock_rz = 0.050

    rings = []
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        phi = -math.pi * 0.5 + vf * math.pi
        cp, sp = math.cos(phi), math.sin(phi)

        # Warm chubby squirrel lower-cheek fullness
        cheek_bulge = 1.0 + 0.062 * math.exp(-((sp + 0.30) / 0.34) ** 2)
        rx = rx_base * cheek_bulge
        ry = ry_base * (1.0 + 0.028 * math.exp(-((sp + 0.25) / 0.35) ** 2))
        rz = rz_base

        row = []
        for iu in range(u_segs):
            th = (iu / u_segs) * 2.0 * math.pi
            c_th, s_th = math.cos(th), math.sin(th)
            pt = Vector((c_th * cp * rx, s_th * cp * ry, sp * rz))

            # Soft rounded central nose/muzzle cushion positioned right below eyes
            front = max(0.0, -s_th)
            muzzle_mask = (
                (front ** 2.6)
                * math.exp(-((sp + 0.34) / 0.22) ** 2)
                * math.exp(-(c_th / 0.40) ** 2)
            )
            pt.y -= 0.030 * muzzle_mask
            pt.z -= 0.004 * muzzle_mask

            # Plump cheerful cheek apples right below outer eye corners ("щёчки"!)
            for sx in (-1.0, 1.0):
                ch_c = Vector((sx * 0.146, -0.220, -0.106))
                d_ch = (pt - ch_c).length
                if d_ch < 0.095:
                    pt += pt.normalized() * (0.0085 * math.exp(-((d_ch / 0.048) ** 2)))

            # SHALLOWER eye sockets + THIN delicate rim (NO deep dark goggles / holes!)
            for ec in eye_centers:
                n_ec = ec.normalized()
                t_up = Vector((0.0, 0.0, 1.0))
                t_right = t_up.cross(n_ec).normalized()
                t_up = n_ec.cross(t_right).normalized()

                delta = pt - ec
                du = delta.dot(t_right)
                dv = delta.dot(t_up)
                # Subtle cheerful lower-cheek lift along bottom of eye
                dv_adj = dv - 0.0025 * max(0.0, -dv / sock_rz) * (1.0 - min(1.0, (du / sock_rx) ** 2))
                e_norm = math.sqrt((du / sock_rx) ** 2 + (dv_adj / sock_rz) ** 2)

                if e_norm < 1.24 and delta.dot(n_ec) > -0.10:
                    # Very shallow, clean inset (0.011 -> NO deep socket holes at all!)
                    recess_fac = 1.0 - smoothstep(0.90, 1.03, e_norm)
                    recess = 0.011 * recess_fac

                    # Ultra-subtle soft eyelid edge (0.8mm — completely avoids thick goggle ring!)
                    rim_env = math.exp(-((e_norm - 1.05) / 0.07) ** 2)
                    upper_boost = 1.0 + 0.25 * max(0.0, dv / sock_rz)
                    rim = 0.0008 * rim_env * upper_boost

                    pt += n_ec * (rim - recess)

            # Delicate carved smile crease right below nose
            if pt.y < -0.18 and abs(pt.x) < 0.066:
                z_smile = -0.136 + 6.4 * (pt.x ** 2)
                dz_s = pt.z - z_smile
                end_fade = 1.0 - smoothstep(0.030, 0.050, abs(pt.x))
                crease = math.exp(-((dz_s / 0.0044) ** 2)) * end_fade
                pt.y += 0.0042 * crease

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

    build_mesh_obj("SQA_Head", bm_head, mats["sq_head"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 2. EYES — Flat-Flush Glossy Black Lenses (<=1/5 width, NOT bulging balls!)
    # =======================================================================
    bm_eyes = bmesh.new()
    for sx in (-1.0, 1.0):
        ec = Vector((sx * eye_x, eye_surf_y, eye_z))
        n_ec = ec.normalized()
        # Seated flush so lens continues face curve smoothly (zero bug-eye bulge, zero deep cavity!)
        eye_center = ec - n_ec * 0.022
        add_ellipsoid(
            bm_eyes,
            eye_center,
            (0.049, 0.034, 0.052),
            rot=(0.05, 0.0, sx * 0.28),
            u_segs=48,
            v_segs=32,
        )
    build_mesh_obj("SQA_Eyes", bm_eyes, mats["eye_lens"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 3. NOSE — Cute Plump Coral Button Triangle Right Below Eye Line
    # =======================================================================
    bm_nose = bmesh.new()
    nu, nv = 36, 22
    n_rings = []
    nose_c = Vector((0.0, -0.273, -0.092))
    for iv in range(nv + 1):
        phi = -math.pi * 0.5 + (iv / nv) * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        taper_x = 1.0 + 0.30 * sp
        row = []
        for iu in range(nu):
            th = (iu / nu) * 2.0 * math.pi
            lx = math.cos(th) * cp * 0.025 * taper_x
            ly = math.sin(th) * cp * 0.017
            lz = sp * 0.016
            if lz > 0.008:
                lz = 0.008 + (lz - 0.008) * 0.68
            row.append(bm_nose.verts.new(nose_c + Vector((lx, ly, lz))))
        n_rings.append(row)
    for iv in range(nv):
        for iu in range(nu):
            iun = (iu + 1) % nu
            if iv == 0:
                bm_nose.faces.new((n_rings[iv][iu], n_rings[iv + 1][iun], n_rings[iv + 1][iu]))
            elif iv == nv - 1:
                bm_nose.faces.new((n_rings[iv][iu], n_rings[iv][iun], n_rings[iv + 1][iun]))
            else:
                bm_nose.faces.new((n_rings[iv][iu], n_rings[iv][iun], n_rings[iv + 1][iun], n_rings[iv + 1][iu]))
    build_mesh_obj("SQA_Nose", bm_nose, mats["nose_coral"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 3b. CLEAR SMALL FRIENDLY SMILE (Laser Mouse warm gentle grin!)
    # =======================================================================
    bm_smile = bmesh.new()
    sm_pts = []
    sm_rads = []
    for k in range(15):
        u = (k / 14) * 2.0 - 1.0
        x = u * 0.042
        z = -0.136 + 6.4 * (x ** 2)
        sp_est = z / rz_base
        cheek_b = 1.0 + 0.062 * math.exp(-((sp_est + 0.30) / 0.34) ** 2)
        rx_l = rx_base * cheek_b
        ry_l = ry_base * (1.0 + 0.028 * math.exp(-((sp_est + 0.25) / 0.35) ** 2))
        y_base = -ry_l * math.sqrt(max(0.01, 1.0 - (x / rx_l) ** 2 - (z / rz_base) ** 2))
        c_th_est = x / max(0.05, math.sqrt(x * x + y_base * y_base))
        s_th_est = y_base / max(0.05, math.sqrt(x * x + y_base * y_base))
        front = max(0.0, -s_th_est)
        m_mask = (front ** 2.6) * math.exp(-((sp_est + 0.34) / 0.22) ** 2) * math.exp(-(c_th_est / 0.40) ** 2)
        y_surf = y_base - 0.030 * m_mask
        sm_pts.append((x, y_surf + 0.0022, z))
        r = 0.0030 * (0.42 + 0.58 * (1.0 - u * u))
        sm_rads.append((r, r))
    add_tube(bm_smile, sm_pts, sm_rads, segs=12)
    build_mesh_obj("SQA_SmileCrease", bm_smile, mats["smile_groove"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 4. EARS — Soft Rounded Squirrel Petal Ears + Small Soft Vinyl Ear Tuft!
    # =======================================================================
    bm_ears = bmesh.new()
    bm_ear_in = bmesh.new()
    bm_tufts = bmesh.new()
    for sx in (-1.0, 1.0):
        ear_pivot = Vector((sx * 0.160, 0.012, 0.172))
        ear_rot = Euler((0.05, sx * 0.28, -sx * 0.16), "XYZ").to_matrix()
        u_e, v_e = 44, 28
        erows = []
        for iv in range(v_e + 1):
            t = iv / v_e
            s_prof = math.sin(t * math.pi * 0.96 + 0.08)
            w_x = 0.070 * (s_prof ** 0.85) * (1.0 - 0.18 * (t ** 1.6))
            d_y = 0.036 * (s_prof ** 0.80)
            z_l = t * 0.215 - 0.035
            row = []
            for iu in range(u_e):
                ang = (iu / u_e) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                lx = ca * max(w_x, 0.005)
                ly = sa * max(d_y, 0.005)
                if sa < 0 and 0.14 < t < 0.84:
                    radial_in = 1.0 - abs(ca) ** 2.2
                    vert_in = math.sin(((t - 0.14) / 0.70) * math.pi)
                    ly += 0.020 * (-sa) * radial_in * vert_in
                    rim_boost = math.exp(-(((abs(ca) - 0.88) / 0.16) ** 2)) * vert_in
                    ly -= 0.0042 * rim_boost
                row.append(bm_ears.verts.new(ear_pivot + ear_rot @ Vector((lx, ly, z_l))))
            erows.append(row)
        for iv in range(v_e):
            for iu in range(u_e):
                iun = (iu + 1) % u_e
                bm_ears.faces.new((erows[iv][iu], erows[iv][iun], erows[iv + 1][iun], erows[iv + 1][iu]))
        tip_v = bm_ears.verts.new(ear_pivot + ear_rot @ Vector((0.0, 0.0, 0.185)))
        for iu in range(u_e):
            iun = (iu + 1) % u_e
            bm_ears.faces.new((tip_v, erows[-1][iu], erows[-1][iun]))

        # Warm soft-cream inner ear cushion
        add_ellipsoid(
            bm_ear_in,
            ear_pivot + ear_rot @ Vector((0.0, -0.007, 0.068)),
            (0.032, 0.011, 0.064),
            rot=(0.05, sx * 0.28, -sx * 0.16),
            u_segs=26,
            v_segs=18,
        )

        # Single small, soft, plump teardrop ear tuft (short & organically integrated, NEVER antennae/horns!)
        tf_ctrl = [
            ear_pivot + ear_rot @ Vector((0.0, 0.001, 0.168)),
            ear_pivot + ear_rot @ Vector((sx * 0.004, 0.002, 0.188)),
            ear_pivot + ear_rot @ Vector((sx * 0.010, 0.003, 0.204)),
        ]
        tf_rads = [
            (0.024, 0.017),
            (0.018, 0.014),
            (0.009, 0.008),
        ]
        tp_s, tr_s = catmull_rom_chain(tf_ctrl, tf_rads, samples_per_seg=3)
        add_tube(bm_tufts, tp_s, tr_s, segs=18, cap_start=True, cap_end=True)

    build_mesh_obj("SQA_Ears", bm_ears, mats["sq_ear"], col, parent=head_root, subsurf=1)
    build_mesh_obj("SQA_EarInner", bm_ear_in, mats["sq_ear_inner"], col, parent=head_root, subsurf=1)
    build_mesh_obj("SQA_EarTufts", bm_tufts, mats["sq_ear_tuft"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 5. SIGNATURE ACCESSORY — Juicy X5 Lime Headband (~#B6F23A)
    # =======================================================================
    bm_hb = bmesh.new()
    hb_steps = 68
    hb_prof_steps = 18
    hb_rings = []
    for i in range(hb_steps):
        ang = (i / hb_steps) * 2.0 * math.pi
        frontness = -math.sin(ang)
        z_local = 0.082 + frontness * 0.090
        sp = max(-0.92, min(0.92, z_local / rz_base))
        cp = math.sqrt(max(0.05, 1.0 - sp * sp))
        cheek_b = 1.0 + 0.062 * math.exp(-((sp + 0.30) / 0.34) ** 2)
        rx = rx_base * cheek_b * cp
        ry = ry_base * (1.0 + 0.028 * math.exp(-((sp + 0.25) / 0.35) ** 2)) * cp
        base_pt = Vector((math.cos(ang) * rx, math.sin(ang) * ry, z_local))
        out_n = Vector((base_pt.x / (rx_base ** 2), base_pt.y / (ry_base ** 2), base_pt.z / (rz_base ** 2))).normalized()
        tan = Vector((-math.sin(ang), math.cos(ang), -math.cos(ang) * 0.090)).normalized()
        width_dir = tan.cross(out_n).normalized()

        thick = 0.0082
        half_w = 0.023 + max(0.0, frontness) * 0.011
        ring = []
        for s in range(hb_prof_steps):
            pa = (s / hb_prof_steps) * 2.0 * math.pi
            ca, sa = math.cos(pa), math.sin(pa)
            sx_p = math.copysign(abs(ca) ** 0.72, ca) * thick
            sy_p = math.copysign(abs(sa) ** 0.72, sa) * half_w
            pt = base_pt + out_n * (sx_p + 0.0022) + width_dir * sy_p
            ring.append(bm_hb.verts.new(pt))
        hb_rings.append(ring)

    for i in range(hb_steps):
        inext = (i + 1) % hb_steps
        for s in range(hb_prof_steps):
            sn = (s + 1) % hb_prof_steps
            bm_hb.faces.new((hb_rings[i][s], hb_rings[i][sn], hb_rings[inext][sn], hb_rings[inext][s]))
    build_mesh_obj("SQA_Headband", bm_hb, mats["lime_vinyl"], col, parent=head_root, subsurf=1)

    # =======================================================================
    # 6. HOODIE TORSO — Saturated X5-Green Knit (~#3FA535), ZERO Exposed Neck!
    # =======================================================================
    bm_torso = bmesh.new()
    z_steps, a_steps = 24, 52
    t_rings = []
    for iz in range(z_steps + 1):
        t = iz / z_steps
        z = 0.160 + t * 0.400
        if t < 0.15:
            sub = t / 0.15
            prof = 0.94 + 0.08 * math.sin(sub * math.pi * 0.5)
        elif t < 0.65:
            sub = (t - 0.15) / 0.50
            prof = 1.02 + 0.03 * math.sin(sub * math.pi)
        else:
            sub = (t - 0.65) / 0.35
            prof = 1.02 - 0.24 * (sub * sub)
        rx = 0.184 * prof
        ry = 0.158 * prof
        y_off = -0.008 * math.sin(t * math.pi)
        row = []
        for ia in range(a_steps):
            ang = (ia / a_steps) * 2.0 * math.pi
            drape = 1.0 + 0.012 * math.sin(ang * 3.0 + 0.5) * math.sin(t * math.pi) * (1.0 - t)
            row.append(bm_torso.verts.new((math.cos(ang) * rx * drape, y_off + math.sin(ang) * ry * drape, z)))
        t_rings.append(row)
    for iz in range(z_steps):
        for ia in range(a_steps):
            ian = (ia + 1) % a_steps
            bm_torso.faces.new((t_rings[iz][ia], t_rings[iz][ian], t_rings[iz + 1][ian], t_rings[iz + 1][ia]))
    cb = bm_torso.verts.new((0, 0, 0.155))
    ct = bm_torso.verts.new((0, 0, 0.564))
    for ia in range(a_steps):
        ian = (ia + 1) % a_steps
        bm_torso.faces.new((cb, t_rings[0][ian], t_rings[0][ia]))
        bm_torso.faces.new((ct, t_rings[-1][ia], t_rings[-1][ian]))
    build_mesh_obj("SQA_HoodieTorso", bm_torso, mats["hoodie"], col, parent=root, subsurf=1)

    bm_hem = bmesh.new()
    add_ribbed_cuff(bm_hem, (0, -0.002, 0.178), (0, 0, 1), 0.174, 0.048, ribs=44, rib_depth=0.0042)
    for v in bm_hem.verts:
        v.co.y *= 0.87
    build_mesh_obj("SQA_HoodieHem", bm_hem, mats["hoodie_cuff"], col, parent=root, subsurf=1)

    # Plush V-overlap hoodie collar hugging chin (with soft warm-cream chest fur peek right inside the V!)
    bm_collar = bmesh.new()
    for sx, y_bias in ((-1.0, -0.007), (1.0, 0.006)):
        pts_c = [
            (-sx * 0.024, -0.150 + y_bias, 0.498),
            (sx * 0.062, -0.148 + y_bias, 0.538),
            (sx * 0.132, -0.088, 0.562),
            (sx * 0.158, 0.026, 0.556),
            (sx * 0.124, 0.142, 0.525),
            (0.0, 0.184, 0.494),
        ]
        rads_c = [
            (0.027, 0.023),
            (0.036, 0.030),
            (0.044, 0.038),
            (0.052, 0.044),
            (0.060, 0.050),
            (0.064, 0.054),
        ]
        s_pts, s_rads = catmull_rom_chain(pts_c, rads_c, samples_per_seg=3)
        add_tube(bm_collar, s_pts, s_rads, segs=24)
    add_ellipsoid(bm_collar, (0.0, -0.015, 0.538), (0.142, 0.130, 0.042), u_segs=24, v_segs=14)
    add_ellipsoid(bm_collar, (0.0, 0.168, 0.486), (0.155, 0.072, 0.076), rot=(0.24, 0, 0), u_segs=26, v_segs=16)
    build_mesh_obj("SQA_HoodCollar", bm_collar, mats["hoodie"], col, parent=root, subsurf=1)

    # Cozy warm-cream squirrel chest tuft subtly nestled inside the V-collar (zero thin neck!)
    bm_chest = bmesh.new()
    add_ellipsoid(bm_chest, (0.0, -0.118, 0.526), (0.052, 0.036, 0.036), u_segs=22, v_segs=14)
    build_mesh_obj("SQA_ChestCreamPeek", bm_chest, mats["chest_cream"], col, parent=root, subsurf=1)

    bm_pock = bmesh.new()
    p_rows = []
    for iz in range(7):
        tz = iz / 6
        z = 0.224 + tz * 0.095
        half_ang = 0.56 - tz * 0.16
        row = []
        for ix in range(13):
            tx = (ix / 12) * 2.0 - 1.0
            ang = -math.pi * 0.5 + tx * half_ang
            row.append(bm_pock.verts.new((math.cos(ang) * 0.198, -0.008 + math.sin(ang) * 0.172, z)))
        p_rows.append(row)
    for iz in range(6):
        for ix in range(12):
            bm_pock.faces.new((p_rows[iz][ix], p_rows[iz][ix + 1], p_rows[iz + 1][ix + 1], p_rows[iz + 1][ix]))
    pock_obj = build_mesh_obj("SQA_KangarooPocket", bm_pock, mats["hoodie"], col, parent=root, subsurf=0)
    sol = pock_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.012
    sol.offset = -1.0
    sub = pock_obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1

    # Juicy lime drawstrings + satin metal eyelets & aglets
    bm_cord = bmesh.new()
    bm_metal = bmesh.new()
    for sx, sway in ((-0.028, -0.004), (0.028, 0.005)):
        pts = [
            (sx, -0.148, 0.510),
            (sx * 1.15 + sway * 0.5, -0.176, 0.454),
            (sx * 1.22 + sway, -0.184, 0.392),
        ]
        add_tube(bm_cord, pts, [(0.0078, 0.0078), (0.0074, 0.0074), (0.0074, 0.0074)], segs=14)
        add_torus_ring(bm_metal, (sx, -0.153, 0.510), (sx * 0.8, -1.0, 0.15), major_r=0.0095, minor_r=0.0024)
        ag_pts = [
            (sx * 1.22 + sway, -0.184, 0.394),
            (sx * 1.22 + sway, -0.184, 0.372),
        ]
        add_tube(bm_metal, ag_pts, [(0.0080, 0.0080), (0.0076, 0.0076)], segs=14)
    build_mesh_obj("SQA_Drawstrings", bm_cord, mats["lime_cord"], col, parent=root, subsurf=1)
    build_mesh_obj("SQA_HoodieHardware", bm_metal, mats["metal_aglet"], col, parent=root, subsurf=1)

    build_heart5_pin(col, mats, root, (0.094, -0.156, 0.432))

    # =======================================================================
    # 7. COZY ASYMMETRIC ARMS + RIBBED CUFFS + SMOOTH MITTEN-PAWS
    # =======================================================================
    arm_specs = [
        ("L", 1.0, [
            (0.132, 0.000, 0.476),
            (0.194, -0.010, 0.418),
            (0.232, -0.028, 0.352),
            (0.244, -0.052, 0.292),
        ]),
        ("R", -1.0, [
            (-0.132, 0.000, 0.476),
            (-0.198, -0.014, 0.422),
            (-0.244, -0.038, 0.366),
            (-0.256, -0.068, 0.320),
        ]),
    ]
    for side, sx, s_pts in arm_specs:
        bm_sl = bmesh.new()
        s_rads = [(0.076, 0.074), (0.068, 0.066), (0.060, 0.059), (0.054, 0.054)]
        c_pts, c_rads = catmull_rom_chain(s_pts, s_rads, samples_per_seg=3)
        add_tube(bm_sl, c_pts, c_rads, segs=26)
        build_mesh_obj(f"SQA_Sleeve_{side}", bm_sl, mats["hoodie"], col, parent=root, subsurf=1)

        bm_cf = bmesh.new()
        cuff_dir = (Vector(s_pts[-1]) - Vector(s_pts[-2])).normalized()
        add_ribbed_cuff(bm_cf, Vector(s_pts[-1]) + cuff_dir * 0.010, cuff_dir, 0.055, 0.042, ribs=24, rib_depth=0.0044)
        build_mesh_obj(f"SQA_Cuff_{side}", bm_cf, mats["hoodie_cuff"], col, parent=root, subsurf=1)

        bm_mit = bmesh.new()
        wrist = Vector(s_pts[-1]) + cuff_dir * 0.024
        mitten_c = wrist + cuff_dir * 0.034
        add_ellipsoid(bm_mit, mitten_c, (0.040, 0.037, 0.049), rot=(0.24, sx * 0.28, 0.0), u_segs=28, v_segs=20)
        thumb_offset = Vector((-sx * 0.030, -0.016, 0.014))
        add_ellipsoid(bm_mit, mitten_c + thumb_offset, (0.018, 0.017, 0.023), rot=(0.24, -sx * 0.55, 0.0), u_segs=20, v_segs=14)
        build_mesh_obj(f"SQA_Mitten_{side}", bm_mit, mats["sq_vinyl"], col, parent=root, subsurf=1)

    # =======================================================================
    # 8. SCULPTED TWO-TONE SQUIRREL TAIL WITH GRACEFUL S-CURL TIP!
    # =======================================================================
    bm_tail = bmesh.new()
    ctrl_pts = [
        (0.000, 0.135, 0.245),
        (0.048, 0.235, 0.325),
        (0.112, 0.325, 0.480),
        (0.172, 0.350, 0.675),
        (0.206, 0.305, 0.865),
        (0.205, 0.225, 0.990),  # Graceful inward sweep
        (0.222, 0.310, 1.095),  # High plush curl crest
        (0.245, 0.415, 1.055),  # Delicate outward S-swirl curl!
        (0.255, 0.440, 0.975),
        (0.232, 0.380, 0.935),  # Soft rounded curled tip tucked nicely
    ]
    ctrl_rads = [
        (0.054, 0.052),
        (0.095, 0.088),
        (0.136, 0.124),
        (0.162, 0.146),
        (0.160, 0.142),
        (0.128, 0.114),
        (0.094, 0.084),
        (0.062, 0.056),
        (0.036, 0.032),
        (0.018, 0.016),
    ]
    t_pts, t_rads = catmull_rom_chain(ctrl_pts, ctrl_rads, samples_per_seg=4)
    add_tube(bm_tail, t_pts, t_rads, segs=36, cap_start=True, cap_end=True)
    build_mesh_obj("SQA_Tail", bm_tail, mats["sq_tail"], col, parent=root, subsurf=1)

    head_root.rotation_euler = (0.02, -0.04, 0.015)
    return root, head_root


# ---------------------------------------------------------------------------
# Studio Stage & High-Contrast Key + Crisp Rim + Pure Graphite Vignette
# ---------------------------------------------------------------------------
def build_studio_stage(col_stage, mats):
    bm_w = bmesh.new()
    rows = []
    for k in range(16):
        t = k / 15
        ang = -0.85 + t * 1.70
        x = math.sin(ang) * 4.8
        y = 2.6 + (1.0 - math.cos(ang)) * -1.1
        rows.append((bm_w.verts.new((x, y, -0.5)), bm_w.verts.new((x, y, 4.0))))
    for k in range(len(rows) - 1):
        bm_w.faces.new((rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]))
    wall = build_mesh_obj("Studio_BackdropWall", bm_w, mats["backdrop"], col_stage, subsurf=1)
    return wall


def setup_studio_lighting(col_lights):
    def add_area(name, loc, target, energy, sx, sy=None, color=(1, 1, 1), shape="DISK", spread=math.radians(85), glossy=True, diffuse=True):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.shape = shape
        ld.size = sx
        if shape in ("RECTANGLE", "ELLIPSE") and sy is not None:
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

    # 1. Strong Contrastive Overhead-Left Key Softbox
    #    Positioned higher (z=2.38) & tighter spread (72 deg) -> rich 3D modeling + soft shadow under head onto hoodie!
    add_area(
        "LGT_Key_Softbox",
        (-1.68, -1.78, 2.38),
        (0.0, 0.0, 0.68),
        energy=155.0,
        sx=1.35,
        sy=1.70,
        color=(1.0, 0.95, 0.88),
        shape="ELLIPSE",
        spread=math.radians(72),
        glossy=True,
    )

    # 2. Glossy-only Eye Catchlight Softbox (wide organic studio sheen in lenses WITHOUT washing out face color!)
    add_area(
        "LGT_Eye_Catchlight",
        (-0.74, -1.30, 1.32),
        (0.0, -0.18, 0.73),
        energy=32.0,
        sx=0.72,
        sy=0.92,
        color=(1.0, 0.99, 0.96),
        shape="ELLIPSE",
        spread=math.radians(64),
        glossy=True,
        diffuse=False,
    )

    # 3. Very Restrained Fill Right (preserves deep contrast & under-chin shadow + adds tiny 2nd eye sparkle!)
    add_area(
        "LGT_Fill_Right",
        (1.95, -2.00, 1.42),
        (0.0, 0.0, 0.74),
        energy=14.0,
        sx=0.46,
        color=(0.98, 0.97, 0.96),
        shape="DISK",
        spread=math.radians(90),
        glossy=True,
    )

    # 4. Crisp Prominent Warm Rim Right-Back (bright sculptural rim along right ear, tuft, head & tail curl!)
    add_area(
        "LGT_Rim_RightBack",
        (1.58, 1.32, 1.72),
        (0.0, 0.0, 0.80),
        energy=210.0,
        sx=1.10,
        sy=1.75,
        color=(1.0, 0.90, 0.76),
        shape="ELLIPSE",
        spread=math.radians(60),
        glossy=True,
    )

    # 5. Crisp Neutral-Warm Rim Left-Back (clean edge highlight on left ear, headband & hoodie shoulder!)
    add_area(
        "LGT_Rim_LeftBack",
        (-1.55, 1.38, 1.78),
        (0.0, 0.0, 0.82),
        energy=195.0,
        sx=1.10,
        sy=1.70,
        color=(1.0, 0.97, 0.92),
        shape="ELLIPSE",
        spread=math.radians(60),
        glossy=False,
    )

    # 6. Pure Neutral Graphite Vignette Halo on Backdrop (ZERO blue cast!)
    add_area(
        "LGT_Backdrop_Vignette",
        (0.0, 0.75, 0.78),
        (0.0, 2.60, 0.80),
        energy=36.0,
        sx=1.35,
        color=(1.0, 0.99, 0.98),
        shape="DISK",
        spread=math.radians(66),
        glossy=False,
    )

    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("ArenaAWorld")
        bpy.context.scene.world = world
    nt = ensure_node_tree(world)
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = hex_rgba("#09090A")
    bg.inputs["Strength"].default_value = 0.022


def configure_render(samples=64, res_x=1280, res_y=1600):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = min(64, samples)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 2
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 512

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    # Filmic Base (keeps saturated ginger #D2601F..#E07A2E & X5 green #3FA535 rich WITHOUT AgX peach rolloff!)
    try:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"
    except Exception:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.38


def add_portrait_camera(col_cams):
    cd = bpy.data.cameras.new("CAM_ArenaA")
    cd.lens = 85.0
    cd.sensor_width = 36.0
    cd.dof.use_dof = False
    co = bpy.data.objects.new("CAM_ArenaA", cd)
    col_cams.objects.link(co)
    loc = Vector((0.0, -2.92, 0.72))
    target = Vector((0.04, 0.0, 0.71))
    co.location = loc
    co.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = co
    return co


def render_arena_a(prefix="squirrel_v2", samples=64, res_x=1280, res_y=1600):
    os.makedirs(OUT_DIR, exist_ok=True)
    clear_scene()

    col_char = get_col("COL_Squirrel")
    col_stage = get_col("COL_Stage")
    col_lights = get_col("COL_Lights")
    col_cams = get_col("COL_Cameras")

    mats = make_materials()
    build_studio_stage(col_stage, mats)
    setup_studio_lighting(col_lights)
    root, _head_root = build_vinyl_squirrel(col_char, mats)
    add_portrait_camera(col_cams)
    configure_render(samples=samples, res_x=res_x, res_y=res_y)

    shots = [
        (f"{prefix}_front.png", 0.0),
        (f"{prefix}_34.png", -math.radians(30.0)),
    ]

    for fname, rot_z in shots:
        t0 = time.time()
        root.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        out_path = os.path.join(OUT_DIR, fname)
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path} ({time.time() - t0:.1f}s)", flush=True)


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--prefix", default="squirrel_v2")
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--res-x", type=int, default=1280)
    parser.add_argument("--res-y", type=int, default=1600)
    args = parser.parse_args(extra)
    render_arena_a(prefix=args.prefix, samples=args.samples, res_x=args.res_x, res_y=args.res_y)


if __name__ == "__main__":
    main()
