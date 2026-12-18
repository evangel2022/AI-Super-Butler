"""Materials for the G1 living room. All texture paths live in public/assets/room/textures."""
from __future__ import annotations

from roomlib import hex_rgba, rgb01, make_material, make_pbr_material


def build_materials() -> dict:
    M = {}

    # ---- architecture -----------------------------------------------------
    M["floor"] = make_pbr_material(
        "M_WoodFloor_OakHerringbone", "wood_floor_diffuse.jpg", "wood_floor_normal.jpg",
        "wood_floor_rough.jpg", normal_strength=0.90)
    M["wall"] = make_pbr_material(
        "M_Wall_Plaster_Ivory", "wall_plaster_diffuse.jpg", "wall_plaster_normal.jpg",
        "wall_plaster_rough.jpg", normal_strength=0.80)
    M["walnut"] = make_pbr_material(
        "M_Wood_Walnut", "walnut_diffuse.jpg", "walnut_normal.jpg", "walnut_rough.jpg",
        normal_strength=1.0)
    M["travertine"] = make_pbr_material(
        "M_Stone_Travertine", "travertine_diffuse.jpg", "travertine_normal.jpg",
        "travertine_rough.jpg", normal_strength=1.1)
    M["skirting"] = make_material("M_Skirting_WarmWhite", hex_rgba("#dfd6c8"), roughness=0.46)
    M["felt"] = make_material("M_SlatBacking_Felt", hex_rgba("#1b1511"), roughness=0.94)
    M["tv_frame"] = make_material("M_TV_Frame_Graphite", hex_rgba("#0d0e10"), roughness=0.32, metallic=0.55)
    M["tv_body"] = make_material("M_TV_Body", hex_rgba("#1c1d20"), roughness=0.5, metallic=0.3)
    M["black_metal"] = make_material("M_Metal_Black", hex_rgba("#151618"), roughness=0.34, metallic=0.75)
    M["brass"] = make_material("M_Metal_Brass", hex_rgba("#c9a166"), roughness=0.26, metallic=1.0)
    M["brass_brushed"] = make_material("M_Metal_BrassBrushed", hex_rgba("#bd9560"), roughness=0.36, metallic=1.0)
    M["bronze"] = make_material("M_Metal_DarkBronze", hex_rgba("#4a3e32"), roughness=0.40, metallic=0.9)
    M["glass"] = make_material("M_WindowGlass", rgb01(0.80, 0.88, 0.88), roughness=0.04, metallic=0.0,
                               alpha=0.07, blend=True, double_sided=True)
    M["sheer"] = make_pbr_material(
        "M_Sheer_Linen", "linen_diffuse.jpg", "linen_normal.jpg", "linen_rough.jpg",
        normal_strength=0.45, alpha=0.27, blend=True, double_sided=True)
    M["cove_glow"] = make_material("M_CoveGlow_Warm", hex_rgba("#ffe0bc"), roughness=0.5,
                                   emission=hex_rgba("#ffd2a2"), emission_strength=2.2)
    M["entry_glow"] = make_material("M_EntryGlow_Warm", hex_rgba("#ffe3c4"), roughness=0.35,
                                    emission=hex_rgba("#ffd2a2"), emission_strength=2.4)
    M["ac_body"] = make_material("M_AC_Body", hex_rgba("#e8e5df"), roughness=0.30, metallic=0.0)
    M["ac_vent"] = make_material("M_AC_Vent", hex_rgba("#111214"), roughness=0.48, metallic=0.25)
    M["ac_led"] = make_pbr_material("M_AC_LED", "ac_display.jpg", roughness=0.28,
                                    emission=(0.72, 0.90, 0.96, 1.0), emission_strength=1.5)

    # ---- upholstery / textiles -------------------------------------------
    M["boucle"] = make_pbr_material(
        "M_Fabric_BoucleCream", "boucle_diffuse.jpg", "boucle_normal.jpg", "boucle_rough.jpg",
        normal_strength=1.15)
    M["linen"] = make_pbr_material(
        "M_Fabric_LinenOatmeal", "linen_diffuse.jpg", "linen_normal.jpg", "linen_rough.jpg",
        normal_strength=1.0, double_sided=True)
    M["linen_olive"] = make_pbr_material(
        "M_Fabric_LinenOlive", "linen_olive_diffuse.jpg", "linen_normal.jpg", "linen_rough.jpg",
        normal_strength=1.0)
    M["linen_rust"] = make_pbr_material(
        "M_Fabric_LinenRust", "linen_rust_diffuse.jpg", "linen_normal.jpg", "linen_rough.jpg",
        normal_strength=1.0)
    M["kilim"] = make_pbr_material(
        "M_Fabric_Kilim", "kilim_diffuse.jpg", "woven_normal.jpg", "woven_rough.jpg",
        normal_strength=1.1)
    M["waffle"] = make_pbr_material(
        "M_Fabric_WaffleTerracotta", "waffle_diffuse.jpg", "waffle_normal.jpg", "waffle_rough.jpg",
        normal_strength=1.0, double_sided=True)
    M["leather"] = make_pbr_material(
        "M_Leather_Cognac", "leather_diffuse.jpg", "leather_normal.jpg", "leather_rough.jpg",
        normal_strength=1.0)
    M["rug"] = make_pbr_material(
        "M_Rug_WoolOatmeal", "rug_diffuse.jpg", "rug_normal.jpg", "rug_rough.jpg",
        normal_strength=1.0)
    M["fringe"] = make_material("M_Rug_FringeYarn", hex_rgba("#cbbca2"), roughness=0.92)

    # ---- art / books / ceramics / plants ---------------------------------
    M["art_main"] = make_pbr_material(
        "M_Art_Solstice", "art_main_diffuse.jpg", "art_main_normal.jpg", roughness=0.80,
        normal_strength=0.9)
    M["art_entry"] = make_pbr_material(
        "M_Art_QuietArch", "art_entry_diffuse.jpg", "art_entry_normal.jpg", roughness=0.82,
        normal_strength=0.9)
    M["leaf"] = make_pbr_material(
        "M_Leaf_FiddleFig", "leaf_diffuse.jpg", roughness=0.40, double_sided=True)
    M["bark"] = make_pbr_material(
        "M_Bark_FiddleFig", "bark_diffuse.jpg", "bark_normal.jpg", "bark_rough.jpg",
        normal_strength=1.2)
    M["ceramic_cream"] = make_pbr_material("M_Ceramic_Cream", "ceramic_cream_diffuse.jpg", roughness=0.48)
    M["ceramic_rust"] = make_pbr_material("M_Ceramic_Rust", "ceramic_rust_diffuse.jpg", roughness=0.36)
    M["ceramic_olive"] = make_pbr_material("M_Ceramic_Olive", "ceramic_olive_diffuse.jpg", roughness=0.38)
    M["soil"] = make_material("M_Soil", hex_rgba("#2a2018"), roughness=0.96)
    M["pebble"] = make_material("M_Pebble", hex_rgba("#b6aa96"), roughness=0.72)
    M["pages"] = make_material("M_BookPages", hex_rgba("#e8dfcc"), roughness=0.86)
    M["cloth_charcoal"] = make_material("M_BookCloth_Charcoal", hex_rgba("#33312d"), roughness=0.78)
    M["cloth_rust"] = make_material("M_BookCloth_Rust", hex_rgba("#a05840"), roughness=0.78)
    M["cloth_olive"] = make_material("M_BookCloth_Olive", hex_rgba("#77765b"), roughness=0.78)
    M["book_materia"] = make_pbr_material("M_Book_Materia", "book_materia.jpg", roughness=0.62)
    M["book_quietform"] = make_pbr_material("M_Book_QuietForm", "book_quietform.jpg", roughness=0.62)
    M["book_terra"] = make_pbr_material("M_Book_Terra", "book_terra.jpg", roughness=0.62)
    M["candle"] = make_material("M_CandleWax", hex_rgba("#eadcc2"), roughness=0.52)
    M["wick"] = make_material("M_CandleWick", hex_rgba("#2a221b"), roughness=0.9)
    M["diffuser"] = make_material("M_DiffuserGlass", hex_rgba("#8b4a21"), roughness=0.14, coat=0.6)
    M["reed"] = make_material("M_ReedStick", hex_rgba("#5a4530"), roughness=0.86)
    M["speaker"] = make_material("M_SpeakerFabric", hex_rgba("#1d1c1b"), roughness=0.86)
    M["olive_leaf"] = make_material("M_OliveLeaf", hex_rgba("#6d7358"), roughness=0.82, double_sided=True)
    M["eucalyptus_leaf"] = make_material("M_EucalyptusLeaf", hex_rgba("#87927b"), roughness=0.80, double_sided=True)
    M["olive_fruit"] = make_material("M_OliveFruit", hex_rgba("#27291d"), roughness=0.52)
    M["dried_stem"] = make_material("M_DriedStem", hex_rgba("#4d3b2a"), roughness=0.84)
    M["twine"] = make_material("M_Twine", hex_rgba("#a58e6e"), roughness=0.9)
    M["dark_cloth"] = make_material("M_DarkCloth", hex_rgba("#27221d"), roughness=0.92)

    # ---- interaction materials -------------------------------------------
    M["main_glow"] = make_material(
        "M_MainLightGlow", hex_rgba("#f2e5d2"), roughness=0.22, metallic=0.0,
        emission=hex_rgba("#ffd9a6"), emission_strength=1.0)
    M["floor_glow"] = make_pbr_material(
        "M_FloorLampGlow", "linen_diffuse.jpg", normal="linen_normal.jpg", rough="linen_rough.jpg",
        normal_strength=0.6, roughness=0.85, double_sided=True,
        emission=hex_rgba("#ffd8a8"), emission_strength=0.8)
    M["tv_screen"] = make_material(
        "M_TV_Screen", rgb01(0.022, 0.024, 0.028), roughness=0.16, metallic=0.25,
        emission=(0.0, 0.0, 0.0, 1.0), emission_strength=0.0)
    return M


# anchor metadata (Three.js coordinates) written onto root nodes as extras
ANCHORS_THREE = {
    "main": [-0.65, 2.42, -0.85],
    "floor": [-2.78, 1.58, 0.42],
    "ac": [0.95, 2.64, -3.34],
    "tv": [-0.55, 1.66, -3.225],
    "curtain_left": [-3.60, 3.06, -3.16],
    "curtain_right": [-3.60, 3.06, 0.88],
}


def t2b(p):
    """Three.js (x, y, z) -> Blender (x, -z, y)."""
    return (p[0], -p[2], p[1])
