"""Shared Blender helpers: loads baked Catalyst Pod geometry and applies Cycles materials.
Site space is Y-up; Blender is Z-up: (x, y, z) -> (x, -z, y)."""
import bpy, json, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix
GEO = os.environ.get('GEO', 'geo'); OUT = os.environ.get('OUT', 'out'); Q = float(os.environ.get('Q', '1'))
os.makedirs(OUT, exist_ok=True)

_state = {'loads': 0}
def reset(samples=128, w=1920, h=1080, look='AgX - Medium High Contrast', exposure=0, threshold=.05, clamp=6, bounces=8):
    """new empty Cycles scene; also restores SURFACE and FINISH to their defaults.
    threshold = adaptive-sampling noise threshold, clamp = indirect sample clamp (lower both for cleaner dark, high-contrast frames)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    c.samples = max(8, int(samples * Q)); c.use_adaptive_sampling = True; c.adaptive_threshold = threshold
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = bounces; c.transparent_max_bounces = 16; c.sample_clamp_indirect = clamp; c.caustics_reflective = False; c.caustics_refractive = False
    s.render.resolution_x = int(w * (.3 if Q < .2 else .5 if Q < .5 else 1)); s.render.resolution_y = int(h * (.3 if Q < .2 else .5 if Q < .5 else 1))
    s.view_settings.view_transform = 'AgX'
    try: s.view_settings.look = look
    except Exception: pass
    s.view_settings.exposure = exposure
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    SURFACE.clear(); SURFACE.update(SURFACE_DEFAULTS); FINISH.clear(); FINISH.update(FINISH_DEFAULTS); _state['loads'] = 0
    return s

class N:
    """tiny node-graph helper"""
    def __init__(s, tree): s.t = tree; s.n = tree.nodes; s.l = tree.links
    def add(s, typ, props=None, **inp):
        n = s.n.new(typ)
        for k, v in (props or {}).items(): setattr(n, k, v)
        for k, v in inp.items(): s.set(n, k.replace('_', ' '), v)
        return n
    def set(s, n, k, v):
        i = n.inputs[int(k)] if k.strip().isdigit() else n.inputs[k]
        if hasattr(v, 'is_output'): s.l.new(v, i)
        else: i.default_value = v
    def math(s, op, a, b=0, clamp=False):
        n = s.n.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if hasattr(v, 'is_output'): s.l.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[0]
    def ramp(s, fac, stops, interp='LINEAR'):
        n = s.n.new('ShaderNodeValToRGB'); s.l.new(fac, n.inputs[0]); e = n.color_ramp.elements; n.color_ramp.interpolation = interp
        while len(e) < len(stops): e.new(0.5)
        for q, (p, c) in zip(e, stops): q.position = p; q.color = (*c, 1) if len(c) == 3 else c
        return n.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        n = s.n.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = mode
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, 'is_output'): s.l.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v if i == 0 else ((*v, 1) if len(v) == 3 else v)
        return n.outputs[2]
    def sep(s, vec):
        n = s.n.new('ShaderNodeSeparateXYZ'); s.l.new(vec, n.inputs[0]); return n.outputs
    def maprange(s, v, a, b, c, d, interp='SMOOTHSTEP'):
        n = s.n.new('ShaderNodeMapRange'); n.interpolation_type = interp; s.l.new(v, n.inputs[0])
        for i, x in enumerate((a, b, c, d)): n.inputs[i + 1].default_value = x
        return n.outputs[0]
    def noise(s, scale, detail=6, rough=0.55, vec=None, dim='3D'):
        n = s.n.new('ShaderNodeTexNoise'); n.noise_dimensions = dim; n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        if vec: s.l.new(vec, n.inputs['Vector'])
        return n.outputs[0]

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

SPEC = { # colour, roughness, metal, wear, coat
 'graphite': ('#26292c', .5, .1, .35, .08), 'graphite2': ('#17191b', .58, .1, .3, 0), 'titanium': ('#a9abab', .34, 1, .5, 0), 'steel': ('#c9cbca', .24, 1, .4, 0),
 'white': ('#e6e1d6', .42, 0, .35, .2), 'orange': ('#f04a0c', .44, 0, .3, .15), 'dark': ('#0b0c0d', .6, 0, .1, 0), 'rubber': ('#0e0f10', .75, 0, .2, 0),
 'copper': ('#b9724a', .28, 1, .4, 0), 'pcb': ('#13201b', .5, 0, .1, .3), 'coil': ('#8f9496', .45, .9, .2, 0), 'solar': ('#070b16', .12, .2, .05, 1),
 'foil': ('#c9ae80', .26, 1, .2, 0), 'concrete': ('#99958c', .9, 0, 1, 0)}
LED = 14.0
PAINT = ('graphite', 'graphite2', 'white', 'orange'); BARE = ('titanium', 'steel', 'copper'); NOSTREAK = ('solar', 'pcb', 'rubber', 'dark', 'foil')

# ---- surface condition -------------------------------------------------------------------------
# One dict drives every product material. Set it per scene with surface(...) after reset(), or per
# load()/material() call with surface=<preset name | dict> or keyword overrides. All amounts are 0..1.
SURFACE_DEFAULTS = dict(
 wear=1.0,            # master scale for blotches, roughness variation and edge wear (0 = factory new)
 var=1.0,             # low-frequency colour/roughness drift across large panels
 edge=1.0,            # rubbed/dusty edges from the bevel mask (0 = off)
 bevel=.012,          # edge rounding radius in metres (also the width of the edge-wear band)
 dust=0.0,            # dirt gradient by height (root space) + light settling on up-facing faces
 dust_h=(.15, 1.5),   # full dust below dust_h[0] metres, none above dust_h[1]
 dust_col='#6b6258',
 streaks=0.0,         # faint vertical run-off streaks on vertical faces (gravity = world Z; keep 0 in space)
 peel=0.0,            # orange-peel bump on painted parts; only visible in macro shots
 brushed=1.0,         # brushed roughness variation + anisotropy on bare titanium/steel/copper
 silt=0.0,            # sediment film on up-facing faces (underwater)
 silt_col='#8f8468',
 foul=0.0,            # speckled marine growth, strongest low on the unit
 foul_h=(.4, 2.0),    # full fouling below foul_h[0] metres (root space), none above foul_h[1]
 foul_col='#46523a',
 fluid_density=4.0,   # immersion coolant absorption per metre
 fluid_glow=.6,       # amber in-scatter of the coolant per metre (0 = perfectly clear fluid)
 panel=2.6,           # emission strength of large lit panels (door light); small LEDs use led=
 led_rim=.28)         # emission at the rim of an LED/strip relative to its core (1 = flat, as before)
PRESETS = {
 'new': dict(wear=.5, edge=.5),
 'studio': dict(wear=.8, edge=.8),
 'weather': dict(dust=.55, streaks=.5),                       # outdoor unit after a season on site
 'underwater': dict(silt=.3, foul=.3, streaks=.2, edge=.6),   # installed on the seabed
 'vacuum': dict(wear=.45, var=.5, edge=.25, dust=0, streaks=0, silt=0, foul=0)}  # clean, no weathering
SURFACE = dict(SURFACE_DEFAULTS)
def surface(preset=None, **kw):
    """set the scene-wide surface condition used by later load()/material() calls; returns the dict"""
    S = _surf(preset, False, kw); SURFACE.clear(); SURFACE.update(S); return SURFACE
def _surf(sel=None, underwater=False, kw=None):
    S = dict(SURFACE)
    if underwater: S.update(PRESETS['underwater'])
    if isinstance(sel, str): S.update(PRESETS[sel])
    elif sel: S.update(sel)
    S.update(kw or {}); bad = set(S) - set(SURFACE_DEFAULTS)
    if bad: raise KeyError(f'unknown surface option(s) {sorted(bad)}; see SURFACE_DEFAULTS')
    return S

def _led(g, out, name, led, S):
    """emitter with a hot core and dimmer rim per LED/strip (uses the el_* attributes written by load())"""
    col = hexc('#ffe2bd') if name == 'led' else hexc('#ff5512'); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1)
    at = lambda n: g.sep(g.add('ShaderNodeAttribute', {'attribute_name': n}).outputs['Vector'])
    u, sc, fl = at('el_uv'), at('el_s'), at('el_f'); nr = g.sep(g.add('ShaderNodeTexCoord').outputs['Normal']); prof = None
    for i in range(3):
        d = g.math('MULTIPLY', g.math('MINIMUM', u[i], g.math('SUBTRACT', 1, u[i])), sc[i], True); d = g.maprange(d, 0, 1, 0, 1)
        f = g.math('ADD', d, g.math('MULTIPLY', g.math('SUBTRACT', 1, d), g.math('MULTIPLY', nr[i], nr[i]), True), True)   # ignore the axis the face looks along
        prof = f if prof is None else g.math('MULTIPLY', prof, f)
    rim = S['led_rim']; k = g.math('ADD', g.math('MULTIPLY', prof, (1.3 if rim < 1 else 1) - rim), rim); k = g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', k, 1), fl[0]), 1)   # flat when attributes are missing
    small = g.math('MULTIPLY', k, led or LED); big = g.math('MULTIPLY', g.math('MULTIPLY', k, g.math('ADD', g.math('MULTIPLY', u[2], .5), .6)), S['panel'])
    g.l.new(g.math('ADD', small, g.math('MULTIPLY', g.math('SUBTRACT', big, small), fl[1])), e.inputs[1]); g.l.new(e.outputs[0], out.inputs[0])

def _clear(g, bs, out, name, S):
    """glass: a clear pane that reflects and refracts at its outer face only, as a tank wall wetted on the inside does;
    fluid: coolant with a refracting free surface, index-matched where it meets the tank walls, tinted by depth.
    Shadow rays pass through both so interiors stay lit."""
    pos = g.add('ShaderNodeTexCoord').outputs['Object']; bs.inputs['Transmission Weight'].default_value = 1; geo = g.add('ShaderNodeNewGeometry'); lp = g.add('ShaderNodeLightPath')
    if name == 'glass':
        bs.inputs['Base Color'].default_value = (.97, .99, .98, 1); bs.inputs['IOR'].default_value = 1.5; thru = geo.outputs['Backfacing']; sh = (.95, .975, .965, 1)
        g.l.new(g.math('ADD', g.math('MULTIPLY', g.ramp(g.noise(11, 4, .6, pos), [(.5, (0, 0, 0)), (.85, (1, 1, 1))]), .03), .006), bs.inputs['Roughness'])   # faint smudges
    else:
        tint = (1, .84, .58, 1); bs.inputs['Base Color'].default_value = (1, .8, .5, 1); bs.inputs['IOR'].default_value = 1.4; bs.inputs['Roughness'].default_value = .0; sh = tint; bs.inputs['Transmission Weight'].default_value = .94   # a trace of body colour at the surface   # tint per crossing: thin layers already read amber
        bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = .035; bp.inputs['Distance'].default_value = .01; g.l.new(g.noise(7, 2, .5, pos), bp.inputs['Height']); g.l.new(bp.outputs[0], bs.inputs['Normal'])
        ab = g.add('ShaderNodeVolumeAbsorption'); ab.inputs['Color'].default_value = (*hexc('#ffd9a0'), 1); ab.inputs['Density'].default_value = S['fluid_density']; em = g.add('ShaderNodeEmission'); em.inputs[0].default_value = (*hexc('#ffd9a0'), 1); em.inputs[1].default_value = S['fluid_glow']
        ad = g.add('ShaderNodeAddShader'); g.l.new(ab.outputs[0], ad.inputs[0]); g.l.new(em.outputs[0], ad.inputs[1]); g.l.new(ad.outputs[0], out.inputs['Volume'])   # the glow stands in for light scattered inside the coolant
        nz = g.sep(geo.outputs['True Normal'])[2]; thru = g.math('LESS_THAN', g.math('ABSOLUTE', nz), .7)   # only the free surface (up/down facing) refracts
    t = g.add('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = sh; mx = g.add('ShaderNodeMixShader')
    g.l.new(g.math('MAXIMUM', lp.outputs['Is Shadow Ray'], thru), mx.inputs[0]); g.l.new(bs.outputs[0], mx.inputs[1]); g.l.new(t.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], out.inputs[0])

SPACE_SWAP = {('solar wing', 'solar'): 'cells', ('solar wing', 'foil'): 'backsheet', ('solar wing', 'titanium'): 'cellbar', ('radiator', 'white'): 'osr', ('', 'foil'): 'mli', ('', 'white'): 'betacloth', ('optical', 'white'): 'white', ('radio', 'white'): 'white', ('battery', 'white'): 'betacloth'}
OCEAN_SWAP = {('support frame', 'foil'): 'anode', ('thermal exchange', 'copper'): 'cuni'}
EXTRA = ('cells', 'backsheet', 'cellbar', 'osr', 'mli', 'betacloth', 'anode', 'cuni')
def _extra(g, bs, name, P, S):
    """finishes that replace a model colour on particular parts: spacecraft skins, solar cells, subsea alloys. P = anchored object coordinates"""
    uv = g.sep(g.add('ShaderNodeAttribute', {'attribute_name': 'plane'}).outputs['Vector']); bp = g.add('ShaderNodeBump'); I = bs.inputs; put = lambda k, v: (g.l.new(v, I[k]) if hasattr(v, 'is_output') else setattr(I[k], 'default_value', (*v, 1) if isinstance(v, tuple) and len(v) == 3 else v))
    def warp(scale, amt):
        n = g.add('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 4; g.l.new(P, n.inputs['Vector']); v = g.add('ShaderNodeVectorMath', {'operation': 'MULTIPLY_ADD'}); g.l.new(n.outputs[1], v.inputs[0]); v.inputs[1].default_value = (amt,) * 3; g.l.new(P, v.inputs[2]); return v.outputs[0]
    def crease(scale, vec):
        v = g.add('ShaderNodeTexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}); v.inputs['Scale'].default_value = scale; g.l.new(vec, v.inputs['Vector']); return g.math('MINIMUM', g.math('MULTIPLY', v.outputs[0], 3.2), 1)
    def tile(a, b, pu, pv, gap):
        """cell id and gap mask of a pu x pv metre grid"""
        fu, fv = g.math('DIVIDE', a, pu), g.math('DIVIDE', b, pv); i = g.add('ShaderNodeCombineXYZ'); g.l.new(g.math('FLOOR', fu), i.inputs[0]); g.l.new(g.math('FLOOR', fv), i.inputs[1]); wn = g.add('ShaderNodeTexWhiteNoise', {'noise_dimensions': '2D'}); g.l.new(i.outputs[0], wn.inputs['Vector'])
        def edge(f, p): d = g.math('MULTIPLY', g.math('SUBTRACT', .5, g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', f), .5))), p); return g.maprange(d, gap * .35, gap * .75, 1, 0)
        return wn.outputs[0], g.math('MAXIMUM', edge(fu, pu), edge(fv, pv))
    if name == 'mli':      # crinkled metallised film, sewn in quilted squares
        w = warp(3.1, .22); h = g.math('ADD', g.math('ADD', crease(13, w), g.math('MULTIPLY', crease(31, w), .5)), g.math('MULTIPLY', crease(74, w), .22)); xyz = g.sep(P); d = g.math('ABSOLUTE', g.math('SINE', g.math('MULTIPLY', xyz[0], math.pi / .34))); seam = g.maprange(d, 0, .12, 0, 1)
        put('Base Color', g.mix(g.ramp(g.noise(2.3, 4, .6, P), [(.35, (0, 0, 0)), (.7, (1, 1, 1))]), hexc('#e0b36a'), hexc('#c58a3e'))); put('Metallic', 1.0); put('Roughness', g.math('ADD', g.math('MULTIPLY', g.noise(6, 4, .6, P), .22), .12)); put('Coat Weight', .25); put('Coat Roughness', .05)
        g.l.new(g.math('ADD', g.math('MULTIPLY', h, 1), g.math('MULTIPLY', seam, .9)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .85; bp.inputs['Distance'].default_value = .011
    elif name == 'cells':  # triple-junction cells under cover glass: slight tint per cell, dark gaps
        pv = g.math('SUBTRACT', g.math('ABSOLUTE', uv[1]), 1.5); r, gap = tile(uv[0], pv, .29375 / 3, .2416667 / 2, .006); base = g.mix(r, hexc('#0c1739'), hexc('#121e45')); col = g.mix(gap, base, hexc('#0a0b0d')); f = g.math('ABSOLUTE', g.math('SINE', g.math('MULTIPLY', uv[1], math.pi / .02))); near = g.maprange(g.add('ShaderNodeCameraData').outputs['View Distance'], 6, 11, 1, 0)   # contact fingers fade out where they would alias
        put('Base Color', g.mix(g.math('MULTIPLY', g.math('MULTIPLY', g.maprange(f, 0, .16, 1, 0), near), .3), col, (.35, .37, .40))); put('Metallic', 0.0); put('Roughness', .32); put('Coat Weight', 1.0); put('Coat Roughness', g.math('ADD', g.math('MULTIPLY', r, .012), .035)); put('Coat IOR', 1.45)
        g.l.new(g.math('MULTIPLY', gap, -.8), bp.inputs['Height']); bp.inputs['Strength'].default_value = .2; bp.inputs['Distance'].default_value = .0015
    elif name == 'backsheet':
        r, gap = tile(uv[0], uv[1], .235, .235, .012); put('Base Color', g.mix(gap, g.mix(r, hexc('#24211d'), hexc('#2f2a24')), hexc('#141312'))); put('Roughness', .5); put('Metallic', 0.0); g.l.new(gap, bp.inputs['Height']); bp.inputs['Strength'].default_value = .2; bp.inputs['Distance'].default_value = .002
    elif name == 'cellbar': put('Base Color', g.mix(g.noise(3, 3, .5, P), hexc('#6d7174'), hexc('#85898b'))); put('Metallic', .55); put('Roughness', .5); g.l.new(g.noise(40, 3, .5, P), bp.inputs['Height']); bp.inputs['Strength'].default_value = .04; bp.inputs['Distance'].default_value = .01
    elif name == 'osr':    # radiator facesheet: white tiles, faint flow tubes
        r, gap = tile(uv[0], uv[1], .152, .098, .0045); c = g.mix(r, hexc('#dfe2e2'), hexc('#eceeed')); put('Base Color', g.mix(g.math('MULTIPLY', gap, .45), c, hexc('#8d9293'))); put('Roughness', g.math('ADD', g.math('MULTIPLY', r, .10), .24)); put('Metallic', 0.0); put('Coat Weight', .5); put('Coat Roughness', .08)
        g.l.new(g.math('ADD', g.math('MULTIPLY', r, .5), g.math('MULTIPLY', g.noise(1.1, 3, .5, P), 5)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .0022
    elif name == 'betacloth':  # woven glass blanket: soft, slightly quilted between fasteners
        xyz = g.sep(P); q = g.math('MULTIPLY', g.math('ABSOLUTE', g.math('SINE', g.math('MULTIPLY', xyz[0], math.pi / .46))), 1); n = g.noise(1.3, 4, .55, P); f = g.noise(9, 5, .62, warp(2, .1)); tone = g.math('ADD', g.math('MULTIPLY', n, .7), g.math('MULTIPLY', f, .3))
        put('Base Color', g.mix(g.ramp(tone, [(.36, (0, 0, 0)), (.66, (1, 1, 1))]), hexc('#cfcabd'), hexc('#e7e3d8'))); put('Roughness', g.math('ADD', g.math('MULTIPLY', f, .2), .45)); put('Metallic', 0.0); put('Sheen Weight', .12)
        g.l.new(g.math('ADD', g.math('ADD', g.math('MULTIPLY', n, 1.6), g.math('MULTIPLY', f, .55)), g.math('MULTIPLY', g.math('POWER', q, .5), .35)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .012
    elif name == 'anode':  # zinc-aluminium, pitted and chalky
        v = g.add('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 46; g.l.new(P, v.inputs['Vector']); n = g.noise(9, 6, .65, P); put('Base Color', g.mix(n, hexc('#6f726e'), hexc('#a3a59f'))); put('Metallic', .25); put('Roughness', .82); g.l.new(g.math('ADD', v.outputs[0], g.math('MULTIPLY', n, .8)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .4; bp.inputs['Distance'].default_value = .005
    elif name == 'cuni':   # copper-nickel after a while in seawater
        n = g.ramp(g.noise(5, 6, .65, P), [(.38, (0, 0, 0)), (.66, (1, 1, 1))]); put('Base Color', g.mix(g.math('MULTIPLY', n, .75), hexc('#8b6547'), hexc('#5c7f70'))); put('Metallic', g.math('SUBTRACT', 1, g.math('MULTIPLY', n, .7))); put('Roughness', g.math('ADD', g.math('MULTIPLY', n, .3), .42)); g.l.new(n, bp.inputs['Height']); bp.inputs['Strength'].default_value = .12; bp.inputs['Distance'].default_value = .004
    g.l.new(bp.outputs[0], I['Normal'])

def material(name, led=None, underwater=False, ref=None, offset=(0, 0, 0), surface=None, **kw):
    """Product material by name. ref = object whose space anchors the procedural wear (load() passes its root, so the
    pattern travels with the unit); offset shifts the pattern (per-instance). surface/kw: see SURFACE_DEFAULTS."""
    S = _surf(surface, underwater, kw)
    m = bpy.data.materials.new(name); m.use_nodes = True; g = N(m.node_tree); bs = g.n.get('Principled BSDF') or g.add('ShaderNodeBsdfPrincipled'); out = g.n.get('Material Output')
    if name in ('led', 'ledO'): _led(g, out, name, led, S); return m
    if name in ('glass', 'fluid'): _clear(g, bs, out, name, S); return m
    if name in EXTRA:
        tc = g.add('ShaderNodeTexCoord'); tc.object = ref; mp = g.add('ShaderNodeMapping'); mp.inputs['Location'].default_value = offset; g.l.new(tc.outputs['Object'], mp.inputs[0]); _extra(g, bs, name, mp.outputs[0], S); return m
    c, r, me, w, coat = SPEC[name]; c = hexc(c); W = w * S['wear']; paint = name in PAINT; bare = name in BARE
    tc = g.add('ShaderNodeTexCoord'); tc.object = ref; mp = g.add('ShaderNodeMapping'); mp.inputs['Location'].default_value = offset; g.l.new(tc.outputs['Object'], mp.inputs[0]); P = mp.outputs[0]
    geo = g.add('ShaderNodeNewGeometry'); nz = g.sep(geo.outputs['Normal'])[2]; z = g.sep(tc.outputs['Object'])[2]
    n1 = g.noise(1.7, 6, .65, P); n2 = g.noise(38, 4, .6, P); n0 = g.noise(.28, 2, .5, P); n6 = g.noise(6.3, 4, .6, P); n6r = g.ramp(n6, [(.36, (0, 0, 0)), (.64, (1, 1, 1))])
    # base: darker blotches + slow value drift
    col = g.mix(g.math('MULTIPLY', g.ramp(n1, [(.42, (0, 0, 0)), (.75, (1, 1, 1))]), .28 * W), c, tuple(x * .55 + .02 for x in c))
    hv = g.add('ShaderNodeHueSaturation'); g.l.new(col, hv.inputs['Color']); g.l.new(g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', n0, .5), .32 * S['var'] * min(1, W * 3)), 1), hv.inputs['Value']); col = hv.outputs[0]
    rr = g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', n1, .5), .35 * W), g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', n2, .5), .16), r))
    rr = g.math('ADD', rr, g.math('MULTIPLY', g.math('SUBTRACT', n6, .5), .16 * S['var'] * min(1, W * 3))); cover = None
    def layer(f, tone, dr):
        nonlocal col, rr, cover
        col = g.mix(f, col, tone); rr = g.math('ADD', rr, g.math('MULTIPLY', f, dr)); cover = f if cover is None else g.math('MAXIMUM', cover, f)
    bv = g.add('ShaderNodeBevel', {'samples': 4}); bv.inputs[0].default_value = S['bevel']
    if S['edge'] > 0 and W > 0:   # edges: rubbed to primer on paint, polished on bare metal
        dt = g.add('ShaderNodeVectorMath', {'operation': 'DOT_PRODUCT'}); g.l.new(bv.outputs[0], dt.inputs[0]); g.l.new(geo.outputs['Normal'], dt.inputs[1])
        ef = g.math('MULTIPLY', g.math('MULTIPLY', g.ramp(g.math('SUBTRACT', 1, dt.outputs['Value']), [(.03, (0, 0, 0)), (.16, (1, 1, 1))]), g.math('ADD', g.math('MULTIPLY', n6r, .8), .2)), .28 * S['edge'] * min(1, W * 3))
        if bare: col = g.mix(g.math('MULTIPLY', ef, .6), col, tuple(min(1, x * 1.3) for x in c)); rr = g.math('SUBTRACT', rr, g.math('MULTIPLY', ef, .14))
        else: col = g.mix(g.math('MULTIPLY', ef, 1 if paint else .5), col, (.30, .29, .27)); rr = g.math('ADD', rr, g.math('MULTIPLY', ef, .1))
    if S['streaks'] > 0 and name not in NOSTREAK:   # vertical run-off, broken up by the blotch noise
        ms = g.add('ShaderNodeMapping'); ms.inputs['Scale'].default_value = (9, 9, .35); g.l.new(P, ms.inputs[0]); sr = g.ramp(g.noise(1, 4, .6, ms.outputs[0]), [(.5, (0, 0, 0)), (.74, (1, 1, 1))])
        side = g.math('SUBTRACT', 1, g.math('MULTIPLY', nz, nz), True); layer(g.math('MULTIPLY', g.math('MULTIPLY', sr, side), g.math('MULTIPLY', g.math('ADD', g.math('MULTIPLY', n1, .7), .3), .42 * S['streaks'])), hexc(S['dust_col']), .3)
    if S['dust'] > 0:   # dirt kicked up low on the unit + a little settled on top faces
        lo = g.math('MULTIPLY', g.maprange(z, S['dust_h'][0], S['dust_h'][1], 1, 0), g.math('ADD', g.math('MULTIPLY', n6r, .6), .4)); up = g.math('MULTIPLY', g.maprange(nz, .5, .95, 0, .55), g.math('ADD', g.math('MULTIPLY', n1, .6), .4))
        layer(g.math('MULTIPLY', g.math('MAXIMUM', lo, up), .6 * S['dust']), hexc(S['dust_col']), .35)
    if S['silt'] > 0:   # sediment film on up-facing faces
        layer(g.math('MULTIPLY', g.math('MULTIPLY', g.maprange(nz, .35, .9, 0, 1), g.math('ADD', g.math('MULTIPLY', g.ramp(g.noise(3, 4, .6, P), [(.3, (0, 0, 0)), (.7, (1, 1, 1))]), .7), .3)), S['silt']), hexc(S['silt_col']), .45)
    if S['foul'] > 0:   # speckled growth, heavier low down
        vo = g.add('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 14; g.l.new(P, vo.inputs['Vector']); sp = g.ramp(vo.outputs['Distance'], [(.05, (1, 1, 1)), (.32, (0, 0, 0))])
        ff = g.math('MULTIPLY', g.math('ADD', g.math('MULTIPLY', sp, g.math('ADD', g.math('MULTIPLY', n6r, .7), .3)), g.math('MULTIPLY', g.ramp(n1, [(.46, (0, 0, 0)), (.7, (1, 1, 1))]), .9), True), g.maprange(z, S['foul_h'][0], S['foul_h'][1], 1, .12))
        layer(g.math('MULTIPLY', ff, S['foul']), hexc(S['foul_col']), .3)
    g.l.new(col, bs.inputs['Base Color'])
    if bare and S['brushed'] > 0:   # brushed finish along the unit's long axis
        mb = g.add('ShaderNodeMapping'); mb.inputs['Scale'].default_value = (1.5, 230, 230); g.l.new(P, mb.inputs[0]); rr = g.math('ADD', rr, g.math('MULTIPLY', g.math('SUBTRACT', g.noise(1, 2, .5, mb.outputs[0]), .5), .13 * S['brushed']))
        bs.inputs['Anisotropic'].default_value = .3 * S['brushed']; tg = g.add('ShaderNodeTangent', {'direction_type': 'RADIAL', 'axis': 'X'}); g.l.new(tg.outputs[0], bs.inputs['Tangent'])
    g.l.new(g.math('MAXIMUM', g.math('MINIMUM', rr, 1), .04), bs.inputs['Roughness'])
    if me and cover is not None: g.l.new(g.math('MULTIPLY', g.math('SUBTRACT', 1, cover, True), me), bs.inputs['Metallic'])
    else: bs.inputs['Metallic'].default_value = me
    if coat: bs.inputs['Coat Weight'].default_value = coat; bs.inputs['Coat Roughness'].default_value = .12
    bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = .05 if name != 'concrete' else .4; bp.inputs['Distance'].default_value = .01; g.l.new(n2, bp.inputs['Height']); g.l.new(bv.outputs[0], bp.inputs['Normal'])
    if name == 'foil': f = g.add('ShaderNodeTexVoronoi'); f.inputs['Scale'].default_value = 9; g.l.new(P, f.inputs['Vector']); g.l.new(f.outputs[0], bp.inputs['Height']); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .03
    if name == 'concrete': g.l.new(g.math('ADD', g.math('MULTIPLY', n2, .6), g.math('MULTIPLY', g.noise(150, 2, .5, P), .4)), bp.inputs['Height'])
    nrm = bp.outputs[0]
    if paint and S['peel'] > 0:
        pb = g.add('ShaderNodeBump'); pb.inputs['Strength'].default_value = .1 * S['peel']; pb.inputs['Distance'].default_value = .0006; g.l.new(g.noise(320, 1, .5, P), pb.inputs['Height']); g.l.new(nrm, pb.inputs['Normal']); nrm = pb.outputs[0]
        if coat: g.l.new(nrm, bs.inputs['Coat Normal'])
    g.l.new(nrm, bs.inputs['Normal']); return m

def _elements(me, b, tris):
    """per-vertex attributes for emitters: position inside its own LED/strip (el_uv), edge falloff scale (el_s), flags (el_f = present, large panel)"""
    par = np.arange(len(b))
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for t in tris:
        r0 = find(t[0])
        for j in (t[1], t[2]):
            rj = find(j)
            if rj != r0: par[rj] = r0
    lab = np.array([find(i) for i in range(len(b))]); uv = np.zeros((len(b), 3), np.float32); sc = np.zeros_like(uv); fl = np.zeros_like(uv)
    for q in np.unique(lab):
        k = lab == q; lo = b[k].min(0); size = np.maximum(b[k].max(0) - lo, 1e-5); uv[k] = (b[k] - lo) / size; sc[k] = size / np.clip(.4 * size, .0015, .03); fl[k] = (1, float(np.sort(size)[1] > .15), 0)
    for n, a in (('el_uv', uv), ('el_s', sc), ('el_f', fl)): me.attributes.new(n, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', a.ravel())

def load(name, explode=0, hide=(), show=None, only_sys=None, loc=(0, 0, 0), rotz=0, led=None, mats=None, fx=None, surface=None, swap=None, **kw):
    """returns root empty; hide = part-name prefixes; fx(part, sys) -> offset override.
    surface = preset name or dict (see SURFACE_DEFAULTS), kw = single overrides, e.g. load('ocean', surface='underwater', foul=.3)
    swap = {(part prefix, model colour): finish} picks another finish for some parts, e.g. SPACE_SWAP; the longest matching prefix wins"""
    idx = json.load(open(f'{GEO}/{name}.json')); buf = np.fromfile(f'{GEO}/{name}.bin', dtype=np.float32)
    root = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(root); mats = mats if mats is not None else {}
    k = _state['loads']; _state['loads'] += 1; off = (k * 13.7, k * 7.3, k * 3.1); S = _surf(surface, False, kw)   # later instances get a shifted pattern, the first is always the same unit
    for i, e in enumerate(idx):
        if any(e['part'].startswith(h) for h in hide): continue
        if only_sys and e['system'] not in only_sys: continue
        v = buf[e['off'] // 4: e['off'] // 4 + e['n'] * 3].reshape(-1, 3)
        q = np.round(v, 5); u, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.reshape(-1, 3)
        ok = (inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 0] != inv[:, 2]); inv = inv[ok]
        b = np.stack([u[:, 0], -u[:, 2], u[:, 1]], 1)
        me = bpy.data.meshes.new(e['part']); me.from_pydata(b.tolist(), [], inv.tolist()); me.shade_smooth()
        try: me.set_sharp_from_angle(angle=math.radians(32))
        except Exception: pass
        mk = max(((len(p), t) for (p, c), t in (swap or {}).items() if c == e['mat'] and e['part'].startswith(p)), default=(0, e['mat']))[1]
        if mk not in mats: mats[mk] = material(mk, led, ref=root, offset=off, surface=S)
        if mk in EXTRA:   # coordinates in the plane of the part, for tiled finishes
            c = b - b.mean(0); ax = np.linalg.svd(c[::max(1, len(c) // 4000)], full_matrices=False)[2]; me.attributes.new('plane', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([c @ ax[1], c @ ax[0], c @ ax[2]], 1).astype(np.float32).ravel())
        if e['mat'] in ('led', 'ledO'): _elements(me, b, inv)
        me.materials.append(mats[mk]); o = bpy.data.objects.new(e['part'], me); bpy.context.collection.objects.link(o); o.parent = root
        x = e['explode'] or [0, 0, 0]; k = explode; o.location = (x[0] * k, -x[2] * k, x[1] * k); o['part'] = e['part']; o['system'] = e['system'] or ''
        if e['mat'] == 'glass': o.visible_shadow = False
    root.location = loc; root.rotation_euler[2] = rotz; return root

def cam(pos, look, lens=50, dof=None, f=2.8, roll=0, shift=(0, 0)):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); c.lens = lens; c.clip_end = 200000; c.shift_x, c.shift_y = shift
    d = Vector(look) - Vector(pos); o.location = pos; o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if roll: o.rotation_euler = (o.rotation_euler.to_matrix() @ Matrix.Rotation(roll, 3, 'Z')).to_euler()
    if dof: c.dof.use_dof = True; c.dof.focus_distance = dof; c.dof.aperture_fstop = f
    bpy.context.scene.camera = o; return o
def area(pos, look, size, power, color='#ffffff', sy=None, spread=180, vis=False):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.color = hexc(color); l.size = size; l.spread = math.radians(spread)
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    o = bpy.data.objects.new('a', l); bpy.context.collection.objects.link(o); o.location = pos; o.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = vis; return o
def spot(pos, look, power, angle=40, blend=.6, color='#ffffff', r=.05):
    l = bpy.data.lights.new('s', 'SPOT'); l.energy = power; l.color = hexc(color); l.spot_size = math.radians(angle); l.spot_blend = blend; l.shadow_soft_size = r
    o = bpy.data.objects.new('s', l); bpy.context.collection.objects.link(o); o.location = pos; o.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); return o
def sun(elev, azim, power, color='#ffffff', ang=.5):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.color = hexc(color); l.angle = math.radians(ang); o = bpy.data.objects.new('sun', l); bpy.context.collection.objects.link(o)
    d = Vector((math.cos(elev) * math.cos(azim), math.cos(elev) * math.sin(azim), math.sin(elev))); o.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); return o
def flag(pos, look, sx, sy=None, mirror=False):
    """mirror=True: seen only in reflections, blocks no light. black card (negative fill), invisible to the camera: place it where glass or a dark glossy part would otherwise mirror a bright backdrop"""
    m = bpy.data.materials.new('flag'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.004, .004, .004, 1); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
    bpy.ops.mesh.primitive_plane_add(size=1, location=pos); o = bpy.context.object; o.scale = (sx, sy or sx, 1); o.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('Z', 'Y').to_euler(); o.data.materials.append(m); o.visible_camera = False
    if mirror: o.visible_shadow = o.visible_diffuse = o.visible_transmission = False
    return o
def world(col, k=1):
    b = bpy.context.scene.world.node_tree.nodes['Background'] if 'Background' in bpy.context.scene.world.node_tree.nodes else bpy.context.scene.world.node_tree.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value = (*hexc(col), 1); b.inputs[1].default_value = k
def grid(nx, ny, sx, sy, fn, mat, loc=(0, 0, 0), smooth=True, warp=None):
    u = np.linspace(-.5, .5, nx); v = np.linspace(-.5, .5, ny)
    if warp: u = np.sign(u) * np.abs(u * 2) ** warp / 2; v = np.sign(v) * np.abs(v * 2) ** warp / 2
    X, Y = np.meshgrid(u * sx, v * sy, indexing='ij'); Z = fn(X + loc[0], Y + loc[1]); vs = np.stack([X, Y, Z], -1).reshape(-1, 3)
    i = np.arange(nx * ny).reshape(nx, ny); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('g'); me.from_pydata(vs.tolist(), [], f.tolist()); me.materials.append(mat)
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new('g', me); o.location = loc; bpy.context.collection.objects.link(o); return o
_rng = np.random.default_rng(7); _P = _rng.random((256, 256))
def vnoise(x, y):
    xi = np.floor(x).astype(int); yi = np.floor(y).astype(int); a = x - xi; b = y - yi; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); p = lambda i, j: _P[i % 256, j % 256]
    return (p(xi, yi) * (1 - a) + p(xi + 1, yi) * a) * (1 - b) + (p(xi, yi + 1) * (1 - a) + p(xi + 1, yi + 1) * a) * b
def fbm(x, y, o=5, ridged=False):
    s = 0; a = .5
    for _ in range(o):
        n = vnoise(x, y); s = s + a * ((1 - np.abs(2 * n - 1)) ** 2 if ridged else n); x, y = x * 1.6 + y * 1.2 + 17, y * 1.6 - x * 1.2 + 5; a *= .5
    return s
def rocks(n, area_fn, mat, smin=.05, smax=.5, zf=None, seed=1, flat=.65):
    r = random.Random(seed); protos = []
    for k in range(5):
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
        ph = r.random() * 50
        for v in bm.verts:
            c = v.co; d = fbm(np.array([c.x * 1.3 + ph]), np.array([c.y * 1.3 + c.z * 1.7 + ph]), 5)[0]; e = fbm(np.array([c.z * .8 + ph + 9]), np.array([c.x * .9 - c.y + ph]), 3, True)[0]; v.co = c * (.55 + .7 * d + .25 * e)
        me = bpy.data.meshes.new('rock'); bm.to_mesh(me); bm.free(); me.materials.append(mat); me.shade_smooth(); protos.append(me)
    for i in range(n):
        p = area_fn(r)
        if p is None: continue
        s = smin + (smax - smin) * r.random() ** 4; o = bpy.data.objects.new('rock', protos[i % 5]); bpy.context.collection.objects.link(o)
        z = float(zf(np.array([p[0]]), np.array([p[1]]))[0]) if zf else 0; o.location = (p[0], p[1], z + s * .12); o.scale = (s * (1 + r.random() * .6), s, s * flat); o.rotation_euler = (r.random() * .4, r.random() * .4, r.random() * 6.3)

# ---- camera finishing --------------------------------------------------------------------------
# Applied by render() to every image. Set per scene with finish(...) after reset(), or per image with
# render(name, grain=0, ...). A strength of 0 switches that effect off; finish(on=False) switches all off.
FINISH_DEFAULTS = dict(
 on=True,
 bloom=.1,            # glow around emitters and glints: compositor Glare (Bloom) on scene-linear data, before the view transform
 bloom_threshold=4.0, # scene-linear level above which pixels glow (lit white paint is about 1, LEDs 8 to 60)
 bloom_size=.45,      # 0..1, relative to the frame
 bloom_max=30.0,      # highlights are clamped to this before blooming so one lamp cannot wash the frame
 distort=.003,        # barrel distortion: relative radial displacement, corners stay fixed
 ca=.5,               # lateral chromatic aberration: red/blue shift in pixels at the corners of a 2000 px wide frame
 vignette=.14,        # fraction of light lost in the extreme corners (falls off with r^2.5)
 grain=.006,          # luminance grain sigma in display units (0..1); also dithers gradients
 grain_chroma=.3,     # colour part of the grain relative to luminance
 seed=None)           # grain seed; default is derived from the image name
FINISH = dict(FINISH_DEFAULTS)
def finish(**kw):
    """set the camera finishing for later render() calls in this scene; returns the dict"""
    FINISH.update(kw); _known(FINISH); return FINISH
def _known(f):
    bad = set(f) - set(FINISH_DEFAULTS)
    if bad: raise KeyError(f'unknown finish option(s) {sorted(bad)}; see FINISH_DEFAULTS')
def _glare(s, f):
    """Blender 5 compositor: a node group on scene.compositing_node_group with an Image output socket"""
    t = bpy.data.node_groups.new('finish', 'CompositorNodeTree'); t.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    rl = t.nodes.new('CompositorNodeRLayers'); rl.scene = s; gl = t.nodes.new('CompositorNodeGlare'); out = t.nodes.new('NodeGroupOutput')
    for k, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', f['bloom_threshold']), ('Smoothness', .5), ('Clamp', True), ('Maximum', f['bloom_max']), ('Strength', f['bloom']), ('Saturation', 1.0), ('Size', f['bloom_size'])): gl.inputs[k].default_value = v
    t.links.new(rl.outputs['Image'], gl.inputs['Image']); t.links.new(gl.outputs['Image'], out.inputs[0]); s.render.compositor_device = 'CPU'; s.compositing_node_group = t; s.render.use_compositing = True   # the GPU compositor aborts without a display
def _post(path, name, f):
    """lens and sensor character on the saved frame: distortion, chromatic aberration, vignette, grain; writes 8-bit PNG"""
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    a = np.clip(a.reshape(h, w, 4)[::-1, :, :3], 0, 1); on = f['on']; rng = np.random.default_rng(f['seed'] if f['seed'] is not None else sum(map(ord, name)) * 7919)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); cx, cy = (w - 1) / 2, (h - 1) / 2; dx, dy = x - cx, y - cy; r2 = (dx * dx + dy * dy) / (cx * cx + cy * cy)
    k = f['distort'] if on else 0; ca = (f['ca'] if on else 0) * w / 2000 / math.hypot(cx, cy)
    if k or ca:
        o = np.empty_like(a)
        for c, d in enumerate((ca, 0, -ca)):
            m = 1 + k * (r2 - 1) + d * (.3 + .7 * r2); sx = np.clip(cx + dx * m, 0, w - 1.001); sy = np.clip(cy + dy * m, 0, h - 1.001); x0 = sx.astype(np.int32); y0 = sy.astype(np.int32); fx = sx - x0; fy = sy - y0; q = a[:, :, c]
            o[:, :, c] = (q[y0, x0] * (1 - fx) + q[y0, x0 + 1] * fx) * (1 - fy) + (q[y0 + 1, x0] * (1 - fx) + q[y0 + 1, x0 + 1] * fx) * fy
        a = o
    if on and f['vignette']: a = (a ** 2.2 * (1 - f['vignette'] * r2 ** 1.25)[:, :, None]) ** (1 / 2.2)
    if on and f['grain']:
        n = rng.standard_normal((h, w)).astype(np.float32); n = .72 * n + .07 * (np.roll(n, 1, 0) + np.roll(n, -1, 0) + np.roll(n, 1, 1) + np.roll(n, -1, 1)); L = a @ np.array([.2126, .7152, .0722], np.float32)
        amp = f['grain'] * 1.35 * (1.25 - .75 * L) * (.12 + .88 * np.clip(L / .06, 0, 1)); a = a + amp[:, :, None] * (n[:, :, None] + f['grain_chroma'] * rng.standard_normal((h, w, 3)).astype(np.float32))
    a = a + (rng.random(a.shape, np.float32) - rng.random(a.shape, np.float32)) / 510   # dither the 16-bit render down to 8 bits
    b = np.empty((h, w, 4), np.uint8); b[:, :, :3] = np.clip(np.rint(a * 255), 0, 255); b[:, :, 3] = 255
    try:
        from PIL import Image; Image.fromarray(b).save(path)
    except ImportError:
        im = bpy.data.images.new('post', w, h, alpha=True); im.pixels.foreach_set((b[::-1].astype(np.float32) / 255).ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)
def render(name, **kw):
    """render OUT/name.png with the camera finishing in FINISH (kw = per-image overrides, e.g. render('x', vignette=0, grain=.01))"""
    f = dict(FINISH); f.update(kw); _known(f); s = bpy.context.scene; s.render.use_compositing = False; st = s.render.image_settings; st.file_format = 'PNG'; st.color_mode = 'RGBA'; st.color_depth = '16'; s.render.filepath = f'{os.path.abspath(OUT)}/{name}.png'
    if f['on'] and f['bloom'] > 0:
        try: _glare(s, f)
        except Exception as e: print('finish: compositor glare unavailable:', e, flush=True)
    crop = os.environ.get('CROP')   # "x0,y0,x1,y1" (0-1 from the top left): render only that patch, to judge detail at full size
    if crop: x0, y0, x1, y1 = map(float, crop.split(',')); r = s.render; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0; f.update(vignette=0, distort=0, ca=0)
    import time; t = time.time(); bpy.ops.render.render(write_still=True)
    try: _post(s.render.filepath, name, f)
    except Exception as e: print('finish: post step failed, frame left as rendered:', e, flush=True)
    print('RENDERED', name, round(time.time() - t, 1), flush=True)
