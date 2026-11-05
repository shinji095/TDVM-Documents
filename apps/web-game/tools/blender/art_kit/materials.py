"""Procedural materials. Everything is parametrized by a civilization Palette, so a
new civ reuses these shaders and only swaps colours and tile/masonry proportions.

All textured shaders read the world-scale UVs written by geometry.world_uv(), so
one UV unit is one tile and masonry/tile rows stay level on any wall or roof slope.
"""

from dataclasses import dataclass, field, fields, replace

import bpy


def srgb(hex_color):
    value = hex_color.lstrip("#")
    channels = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return (*linear, 1.0)


@dataclass
class Palette:
    stone: str
    stone_alt: str
    stone_dark: str
    stone_mortar: str
    trim: str
    roof: str
    roof_dark: str
    roof_light: str
    wood: str
    wood_dark: str
    plaster: str
    metal: str
    gold: str
    cloth_primary: str
    cloth_secondary: str
    cloth_awning: str
    grass: str
    grass_dark: str
    grass_light: str
    dirt: str
    cobble: str
    cobble_dark: str
    leaf: str
    leaf_dark: str
    bark: str
    water: str
    rock: str
    ashlar_rows: float = 26.0  # masonry courses per tile of wall height
    tile_rows: float = 24.0  # roof tile rows per tile of slope
    extras: dict = field(default_factory=dict)


def _ramp(nodes, links, fac, low, high, color_low, color_high):
    node = nodes.new("ShaderNodeValToRGB")
    node.color_ramp.elements[0].position = low
    node.color_ramp.elements[0].color = color_low
    node.color_ramp.elements[1].position = high
    node.color_ramp.elements[1].color = color_high
    links.new(fac, node.inputs["Fac"])
    return node.outputs["Color"]


def _multiply(nodes, links, a, b):
    node = nodes.new("ShaderNodeMixRGB")
    node.blend_type = "MULTIPLY"
    node.inputs["Fac"].default_value = 1.0
    links.new(a, node.inputs[1])
    links.new(b, node.inputs[2])
    return node.outputs["Color"]


def weather(mat, color_socket, occlusion=0.55, grime=0.0, ground=0.0):
    """Ages a surface: dirt collected in crevices, rain streaks, soil splash at the foot
    of walls. This absence of wear is the main thing that makes CG read as a toy."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    output = color_socket

    occ = nodes.new("ShaderNodeAmbientOcclusion")
    occ.inputs["Distance"].default_value = 0.11
    occ.samples = 6
    dark = 1.0 - occlusion
    output = _multiply(nodes, links, output, _ramp(
        nodes, links, occ.outputs["AO"], 0.15, 0.95,
        (dark, dark * 0.93, dark * 0.84, 1), (1, 1, 1, 1),
    ))

    geometry = nodes.new("ShaderNodeNewGeometry")
    if grime:
        # Noise stretched vertically reads as water stains running down masonry.
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (26.0, 26.0, 2.4)
        links.new(geometry.outputs["Position"], mapping.inputs["Vector"])
        streak = nodes.new("ShaderNodeTexNoise")
        streak.inputs["Scale"].default_value = 1.0
        streak.inputs["Detail"].default_value = 7.0
        links.new(mapping.outputs["Vector"], streak.inputs["Vector"])
        low = 1.0 - grime
        output = _multiply(nodes, links, output, _ramp(
            nodes, links, streak.outputs["Fac"], 0.42, 0.66,
            (low, low * 0.95, low * 0.86, 1), (1, 1, 1, 1),
        ))
    if ground:
        split = nodes.new("ShaderNodeSeparateXYZ")
        links.new(geometry.outputs["Position"], split.inputs["Vector"])
        tone = 1.0 - ground
        output = _multiply(nodes, links, output, _ramp(
            nodes, links, split.outputs["Z"], 0.0, 0.2,
            (tone, tone * 0.9, tone * 0.76, 1), (1, 1, 1, 1),
        ))
    return output


def _fine_detail(mat, scale=70.0):
    """High-frequency value for pitting and micro relief."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new("ShaderNodeNewGeometry")
    node = nodes.new("ShaderNodeTexNoise")
    node.inputs["Scale"].default_value = scale
    node.inputs["Detail"].default_value = 6.0
    links.new(coord.outputs["Position"], node.inputs["Vector"])
    return node.outputs["Fac"]


@dataclass
class EraStyle:
    """How a period builds. Walls, roofs and openings all read this, so one building
    composition picks up the right construction for whichever era it is rendered in."""

    wall: str = "ashlar"  # daub | plaster | rubble | ashlar | marble | mudbrick | brick | lacquer
    trim: str = "stone"  # wood | stone | marble
    roof: str = "tile"  # thatch | shingle | tile | flat | curved
    arches: bool = True
    arch_kind: str = "round"  # round | pointed
    cornice: bool = True
    half_timber: bool = False
    plinth: str = "stone"  # wood | rubble | stone
    batter: float = 0.0  # inward lean of wall tops
    pediment: bool = True
    column: str = "classic"  # classic | lotus | lacquer | slim
    tower_cap: str = "crenel"  # crenel | roof | dome
    stockade: str = "logs"  # logs | wall
    colors: dict = field(default_factory=dict)  # palette overrides for this era


class Materials:
    """Lazily builds and caches one Blender material per shader/palette entry."""

    def __init__(self, palette: Palette, style: EraStyle = None):
        self.style = style or EraStyle()
        self.palette = _palette_for(palette, self.style)
        self._cache = {}

    @property
    def mudbrick(self):
        p = self.palette
        return self._brick("mudbrick", p.extras["mud"], p.extras["mud_dark"], p.extras["mud_dark"], rows=20.0, aspect=2.2, mortar=0.05, bump=0.6, occlusion=0.5, grime=0.3, ground=0.4)

    @property
    def brick(self):
        p = self.palette
        return self._brick("brick", p.stone, p.stone_alt, p.stone_mortar, rows=36.0, aspect=2.8, mortar=0.06, bump=0.5, occlusion=0.5, grime=0.22, ground=0.25)

    @property
    def lacquer(self):
        p = self.palette
        return self._noisy("lacquer", p.extras["lacquer"], p.extras["lacquer_dark"], 14.0, 0.2, True, 0.2, 0.25)

    @property
    def glazed(self):
        p = self.palette
        return self._brick("glazed", p.extras["glaze"], p.extras["glaze_alt"], p.extras["glaze_joint"], rows=26.0, aspect=1.0, mortar=0.03, bump=0.2, occlusion=0.4)

    @property
    def column_material(self):
        return self.lacquer if self.style.column == "lacquer" else self.trim

    @property
    def wall(self):
        return getattr(self, self.style.wall)

    @property
    def plinth(self):
        return {"wood": self.wood_dark, "rubble": self.rubble, "stone": self.stone_dark}[self.style.plinth]

    @property
    def ridge(self):
        p = self.palette
        if self.style.roof == "curved":
            return self.flat("ridge_curved", p.roof_light, 0.5)
        if self.style.roof == "thatch":
            return self.flat("ridge_thatch", p.extras["thatch_dark"], 0.95)
        if self.style.roof == "shingle":
            return self.flat("ridge_shingle", p.extras["shingle_dark"], 0.9)
        return self.flat("ridge", p.roof)

    @property
    def rubble(self):
        p = self.palette
        return self._voronoi("rubble", p.stone, p.stone_dark, p.stone_mortar, 19.0, 0.55, 0.3, 0.35)

    @property
    def daub(self):
        p = self.palette
        return self._noisy("daub", p.extras["mud"], p.extras["mud_dark"], 9.0, 0.7, True, 0.35, 0.5)

    @property
    def marble(self):
        p = self.palette
        return self._brick(
            "marble", p.extras["marble"], p.extras["marble_alt"], p.extras["marble_joint"],
            rows=12.0, aspect=2.4, mortar=0.022, bump=0.25, occlusion=0.42, grime=0.1, ground=0.14,
        )

    @property
    def marble_trim(self):
        p = self.palette
        return self._noisy("marble_trim", p.extras["marble"], p.extras["marble_alt"], 18.0, 0.3, True, 0.1)

    @property
    def paving(self):
        p = self.palette
        return self._brick(
            "paving", p.extras["marble_alt"], p.stone, p.extras["marble_joint"],
            rows=11.0, aspect=1.7, mortar=0.045, bump=0.4, occlusion=0.5,
        )


    def _cached(self, name, build):
        if name not in self._cache:
            self._cache[name] = build(name)
        return self._cache[name]

    # ---- plain ----------------------------------------------------------

    def flat(self, name, color, roughness=0.8, metallic=0.0):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            tone = _ramp(nodes, links, _fine_detail(mat, 45.0), 0.3, 0.7, tuple(c * 0.74 for c in srgb(color)[:3]) + (1,), srgb(color))
            links.new(weather(mat, tone, occlusion=0.5), bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = roughness
            bsdf.inputs["Metallic"].default_value = metallic
            return mat

        return self._cached(name, build)

    @property
    def trim(self):
        if self.style.trim == "wood":
            return self.wood
        if self.style.trim == "marble":
            return self.marble_trim
        return self._noisy("trim", self.palette.trim, self.palette.stone_alt, 30.0, bump=0.5, grime=0.3, object_space=True)

    @property
    def dark(self):
        return self.flat("dark", "#1b1410", 0.95)

    @property
    def metal(self):
        return self.flat("metal", self.palette.metal, 0.45, 0.8)

    @property
    def gold(self):
        return self.flat("gold", self.palette.gold, 0.32, 1.0)

    @property
    def cloth_primary(self):
        return self.flat("cloth_primary", self.palette.cloth_primary, 0.9)

    @property
    def stone_dark(self):
        return self._noisy("stone_dark", self.palette.stone_dark, self.palette.stone_mortar, 22.0, bump=0.6, grime=0.25, object_space=True)

    @property
    def plaster(self):
        return self._noisy("plaster", self.palette.plaster, self.palette.stone_alt, 12.0, bump=0.35, grime=0.4, ground=0.4, object_space=True)

    @property
    def rock(self):
        return self._noisy("rock", self.palette.rock, self.palette.stone_dark, 15.0, bump=1.3, object_space=True)

    @property
    def bark(self):
        return self._noisy("bark", self.palette.bark, self.palette.wood_dark, 30.0)

    @property
    def cards(self):
        """Foliage and grass cards, coloured per element, with light glowing through."""

        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            attribute = nodes.new("ShaderNodeAttribute")
            attribute.attribute_name = "Col"
            links.new(weather(mat, attribute.outputs["Color"], occlusion=0.65), bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.6
            translucent = nodes.new("ShaderNodeBsdfTranslucent")
            links.new(attribute.outputs["Color"], translucent.inputs["Color"])
            mixer = nodes.new("ShaderNodeMixShader")
            mixer.inputs["Fac"].default_value = 0.28
            links.new(bsdf.outputs["BSDF"], mixer.inputs[1])
            links.new(translucent.outputs["BSDF"], mixer.inputs[2])
            links.new(mixer.outputs["Shader"], nodes["Material Output"].inputs["Surface"])
            return mat

        return self._cached("cards", build)

    @property
    def barrel_tile(self):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            attribute = nodes.new("ShaderNodeAttribute")
            attribute.attribute_name = "Col"
            pitted = _ramp(nodes, links, _fine_detail(mat, 90.0), 0.32, 0.68, (0.74, 0.72, 0.7, 1), (1.05, 1.03, 1.0, 1))
            links.new(weather(mat, _multiply(nodes, links, attribute.outputs["Color"], pitted), occlusion=0.72), bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.75
            return mat

        return self._cached("barrel_tile", build)

    def linear(self, hex_color):
        return srgb(hex_color)

    @property
    def wood(self):
        return self._grain("wood", self.palette.wood, self.palette.wood_dark)

    @property
    def wood_dark(self):
        return self._grain("wood_dark", self.palette.wood_dark, "#20130b")

    @property
    def water(self):
        def build(key):
            mat, bsdf = _new_material(key)
            bsdf.inputs["Base Color"].default_value = srgb(self.palette.water)
            bsdf.inputs["Roughness"].default_value = 0.22
            return mat

        return self._cached("water", build)

    # ---- textured -------------------------------------------------------

    @property
    def ashlar(self):
        """Dressed limestone blocks with recessed mortar."""
        return self._brick(
            "ashlar", self.palette.stone, self.palette.stone_alt, self.palette.stone_mortar,
            rows=self.palette.ashlar_rows, aspect=2.1, mortar=0.05, bump=0.5, occlusion=0.5, grime=0.28, ground=0.3,
        )

    @property
    def cut_rock(self):
        """Quarried bedrock: same courses as ashlar but raw, darker and weathered."""
        return self._brick(
            "cut_rock", self.palette.rock, self.palette.stone_dark, self.palette.extras.get("rock_seam", "#5e574c"),
            rows=9.0, aspect=2.6, mortar=0.03, bump=1.0,
        )

    @property
    def tiles(self):
        """Overlapping terracotta rows; per-tile colour variation gives the painted roof look."""
        return self._brick(
            "tiles", self.palette.roof, self.palette.roof_light, self.palette.roof_dark,
            rows=self.palette.tile_rows, aspect=0.8, mortar=0.1, bump=1.2,
        )

    @property
    def cobble(self):
        """Irregular rounded setts: Voronoi cells rather than a tidy brick grid."""
        p = self.palette
        return self._voronoi("cobble", p.cobble, p.cobble_dark, "#4f4130", 26.0, 0.6, 0.0, 0.0)

    def _voronoi(self, name, color_a, color_b, joint, scale, occlusion, grime, ground):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coord = nodes.new("ShaderNodeTexCoord")
            cells = nodes.new("ShaderNodeTexVoronoi")
            cells.feature = "F1"
            cells.inputs["Scale"].default_value = scale
            links.new(coord.outputs["UV"], cells.inputs["Vector"])
            edges = nodes.new("ShaderNodeTexVoronoi")
            edges.feature = "DISTANCE_TO_EDGE"
            edges.inputs["Scale"].default_value = scale
            links.new(coord.outputs["UV"], edges.inputs["Vector"])
            split = nodes.new("ShaderNodeSeparateColor")
            links.new(cells.outputs["Color"], split.inputs["Color"])
            stone = _ramp(nodes, links, split.outputs[0], 0.1, 0.9, srgb(color_b), srgb(color_a))
            joints = _ramp(nodes, links, edges.outputs["Distance"], 0.03, 0.12, srgb(joint), (1, 1, 1, 1))
            links.new(weather(mat, _multiply(nodes, links, stone, joints), occlusion, grime, ground), bsdf.inputs["Base Color"])
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = 1.0
            bump.inputs["Distance"].default_value = 0.05
            links.new(edges.outputs["Distance"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
            bsdf.inputs["Roughness"].default_value = 0.9
            return mat

        return self._cached(name, build)

    @property
    def planks(self):
        return self._brick(
            "planks", self.palette.wood, self.palette.wood_dark, "#1e120a",
            rows=9.0, aspect=7.0, mortar=0.05, bump=0.5,
        )

    @property
    def grass(self):
        return self._noisy("grass_patch", self.palette.grass, self.palette.grass_dark, 11.0, bump=0.5)

    @property
    def dirt(self):
        return self._noisy("dirt", self.palette.dirt, self.palette.cobble_dark, 16.0, bump=0.5)

    def striped(self, name, color_a, color_b, stripes=8.0):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            uv = nodes.new("ShaderNodeTexCoord")
            wave = nodes.new("ShaderNodeTexChecker")
            mapping = nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (stripes, 0.0, 1.0)
            wave.inputs["Color1"].default_value = srgb(color_a)
            wave.inputs["Color2"].default_value = srgb(color_b)
            wave.inputs["Scale"].default_value = 1.0
            links.new(uv.outputs["UV"], mapping.inputs["Vector"])
            links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
            links.new(wave.outputs["Color"], bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.9
            return mat

        return self._cached(name, build)

    # ---- shader builders ------------------------------------------------

    def _brick(self, name, color_a, color_b, mortar_color, rows, aspect, mortar, bump, occlusion=0.55, grime=0.0, ground=0.0):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coord = nodes.new("ShaderNodeTexCoord")
            brick = nodes.new("ShaderNodeTexBrick")
            brick.inputs["Color1"].default_value = srgb(color_a)
            brick.inputs["Color2"].default_value = srgb(color_b)
            brick.inputs["Mortar"].default_value = srgb(mortar_color)
            brick.inputs["Scale"].default_value = rows
            brick.inputs["Mortar Size"].default_value = mortar
            brick.inputs["Mortar Smooth"].default_value = 0.25
            brick.inputs["Brick Width"].default_value = aspect
            brick.inputs["Row Height"].default_value = 1.0
            brick.offset = 0.5
            # Slightly wobbled coordinates: hand-cut courses, never ruler straight.
            wobble = nodes.new("ShaderNodeTexNoise")
            wobble.inputs["Scale"].default_value = 11.0
            wobble.inputs["Detail"].default_value = 3.0
            links.new(coord.outputs["UV"], wobble.inputs["Vector"])
            shift = nodes.new("ShaderNodeVectorMath")
            shift.operation = "MULTIPLY_ADD"
            links.new(wobble.outputs["Color"], shift.inputs[0])
            shift.inputs[1].default_value = (0.022, 0.022, 0.0)
            links.new(coord.outputs["UV"], shift.inputs[2])
            links.new(shift.outputs[0], brick.inputs["Vector"])

            # Large-scale weathering so big surfaces don't look machine-uniform.
            noise = nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 3.0
            noise.inputs["Detail"].default_value = 6.0
            links.new(coord.outputs["UV"], noise.inputs["Vector"])
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.32
            ramp.color_ramp.elements[0].color = (0.74, 0.70, 0.66, 1)
            ramp.color_ramp.elements[1].position = 0.68
            ramp.color_ramp.elements[1].color = (1.08, 1.05, 1.0, 1)
            links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            mix = nodes.new("ShaderNodeMixRGB")
            mix.blend_type = "MULTIPLY"
            mix.inputs["Fac"].default_value = 1.0
            links.new(brick.outputs["Color"], mix.inputs[1])
            links.new(ramp.outputs["Color"], mix.inputs[2])
            pitted = _ramp(nodes, links, _fine_detail(mat), 0.3, 0.7, (0.76, 0.74, 0.7, 1), (1.04, 1.03, 1.0, 1))
            aged = weather(mat, _multiply(nodes, links, mix.outputs["Color"], pitted), occlusion, grime, ground)
            links.new(aged, bsdf.inputs["Base Color"])

            # Mortar relief plus surface pitting.
            relief = nodes.new("ShaderNodeMath")
            relief.operation = "MULTIPLY_ADD"
            links.new(_fine_detail(mat, 80.0), relief.inputs[0])
            relief.inputs[1].default_value = 0.22
            links.new(brick.outputs["Fac"], relief.inputs[2])
            bump_node = nodes.new("ShaderNodeBump")
            bump_node.inputs["Strength"].default_value = bump
            bump_node.inputs["Distance"].default_value = 0.04
            links.new(relief.outputs[0], bump_node.inputs["Height"])
            links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
            bsdf.inputs["Roughness"].default_value = 0.85
            return mat

        return self._cached(name, build)

    def _noisy(self, name, color_a, color_b, scale, bump=0.25, object_space=False, grime=0.0, ground=0.0):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coord = nodes.new("ShaderNodeTexCoord")
            noise = nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = scale
            noise.inputs["Detail"].default_value = 8.0
            noise.inputs["Roughness"].default_value = 0.6
            links.new(coord.outputs["Object" if object_space else "UV"], noise.inputs["Vector"])
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.34
            ramp.color_ramp.elements[0].color = srgb(color_b)
            ramp.color_ramp.elements[1].position = 0.66
            ramp.color_ramp.elements[1].color = srgb(color_a)
            links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            links.new(weather(mat, ramp.outputs["Color"], 0.55, grime, ground), bsdf.inputs["Base Color"])
            bump_node = nodes.new("ShaderNodeBump")
            bump_node.inputs["Strength"].default_value = bump
            bump_node.inputs["Distance"].default_value = 0.05
            links.new(noise.outputs["Fac"], bump_node.inputs["Height"])
            links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
            bsdf.inputs["Roughness"].default_value = 0.9
            return mat

        return self._cached(name, build)

    def _grain(self, name, color_a, color_b):
        def build(key):
            mat, bsdf = _new_material(key)
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coord = nodes.new("ShaderNodeTexCoord")
            mapping = nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (1.5, 30.0, 1.0)
            noise = nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 3.0
            noise.inputs["Detail"].default_value = 5.0
            links.new(coord.outputs["UV"], mapping.inputs["Vector"])
            links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.35
            ramp.color_ramp.elements[0].color = srgb(color_b)
            ramp.color_ramp.elements[1].position = 0.65
            ramp.color_ramp.elements[1].color = srgb(color_a)
            links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            links.new(weather(mat, ramp.outputs["Color"], 0.6), bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.8
            return mat

        return self._cached(name, build)


def _palette_for(palette, style):
    if not style.colors:
        return palette
    names = {f.name for f in fields(Palette)}
    direct = {k: v for k, v in style.colors.items() if k in names}
    extras = {**palette.extras, **{k: v for k, v in style.colors.items() if k not in names}}
    return replace(palette, extras=extras, **direct)


def _new_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes["Principled BSDF"]
