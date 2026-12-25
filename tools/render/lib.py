"""Shared Blender helpers: loads baked Catalyst Pod geometry and applies Cycles materials.
Site space is Y-up; Blender is Z-up: (x, y, z) -> (x, -z, y)."""
import bpy, json, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix
GEO = os.environ.get('GEO', 'geo'); OUT = os.environ.get('OUT', 'out'); Q = float(os.environ.get('Q', '1'))
os.makedirs(OUT, exist_ok=True)

def reset(samples=128, w=1920, h=1080, look='AgX - Medium High Contrast', exposure=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    c.samples = max(8, int(samples * Q)); c.use_adaptive_sampling = True; c.adaptive_threshold = 0.05
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = 8; c.transparent_max_bounces = 16; c.sample_clamp_indirect = 6; c.caustics_reflective = False; c.caustics_refractive = False
    k = min(1, Q) if Q < 1 else 1
    s.render.resolution_x = int(w * (.3 if Q < .2 else .5 if Q < .5 else 1)); s.render.resolution_y = int(h * (.3 if Q < .2 else .5 if Q < .5 else 1))
    s.view_settings.view_transform = 'AgX'
    try: s.view_settings.look = look
    except Exception: pass
    s.view_settings.exposure = exposure
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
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
    def noise(s, scale, detail=6, rough=0.55, vec=None, dim='3D'):
        n = s.n.new('ShaderNodeTexNoise'); n.noise_dimensions = dim; n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        if vec: s.l.new(vec, n.inputs['Vector'])
        return n.outputs[0]

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

SPEC = { # colour, roughness, metal, wear, coat
 'graphite': ('#26292c', .42, .1, .35, .25), 'graphite2': ('#17191b', .55, .1, .3, 0), 'titanium': ('#a9abab', .34, 1, .5, 0), 'steel': ('#c9cbca', .24, 1, .4, 0),
 'white': ('#e6e1d6', .4, 0, .35, .3), 'orange': ('#f04a0c', .42, 0, .3, .2), 'dark': ('#0b0c0d', .6, 0, .1, 0), 'rubber': ('#0e0f10', .75, 0, .2, 0),
 'copper': ('#b9724a', .28, 1, .4, 0), 'pcb': ('#13201b', .5, 0, .1, .3), 'coil': ('#8f9496', .45, .9, .2, 0), 'solar': ('#070b16', .12, .2, .05, 1),
 'foil': ('#c9ae80', .26, 1, .2, 0), 'concrete': ('#99958c', .9, 0, 1, 0)}
LED = 14.0
def material(name, led=None, underwater=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; g = N(m.node_tree); bs = g.n.get('Principled BSDF') or g.add('ShaderNodeBsdfPrincipled'); out = g.n.get('Material Output')
    if name in ('led', 'ledO'):
        col = hexc('#ffe2bd') if name == 'led' else hexc('#ff5512'); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = led or LED; g.l.new(e.outputs[0], out.inputs[0]); return m
    if name in ('glass', 'fluid'):
        bs.inputs['Base Color'].default_value = (*hexc('#eef4f4' if name == 'glass' else '#ffd9a0'), 1); bs.inputs['Roughness'].default_value = .03
        t = g.add('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (1, 1, 1, 1) if name == 'glass' else (*hexc('#fff0d8'), 1)
        fr = g.add('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.35; mx = g.add('ShaderNodeMixShader'); g.l.new(g.math('ADD', fr.outputs[0], .03 if name == 'glass' else .04), mx.inputs[0]); g.l.new(t.outputs[0], mx.inputs[1]); g.l.new(bs.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], out.inputs[0]); return m
    c, r, me, wear, coat = SPEC[name]; c = hexc(c)
    geo = g.add('ShaderNodeNewGeometry'); pos = geo.outputs['Position']
    n1 = g.noise(1.7, 8, .65, pos); n2 = g.noise(38, 4, .6, pos)
    dirt = g.ramp(n1, [(.42, (0, 0, 0)), (.75, (1, 1, 1))])
    col = g.mix(g.math('MULTIPLY', dirt, .28 * wear), c, tuple(x * .55 + .02 for x in c)); g.l.new(col, bs.inputs['Base Color'])
    rr = g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', n1, .5), .35 * wear), g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', n2, .5), .16), r), True); g.l.new(rr, bs.inputs['Roughness'])
    bs.inputs['Metallic'].default_value = me
    if coat: bs.inputs['Coat Weight'].default_value = coat; bs.inputs['Coat Roughness'].default_value = .12
    bv = g.add('ShaderNodeBevel', {'samples': 4}); bv.inputs[0].default_value = .008; bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = .05 if name != 'concrete' else .4; bp.inputs['Distance'].default_value = .01; g.l.new(n2, bp.inputs['Height']); g.l.new(bv.outputs[0], bp.inputs['Normal'])
    if name == 'foil': f = g.add('ShaderNodeTexVoronoi'); f.inputs['Scale'].default_value = 9; g.l.new(pos, f.inputs['Vector']); g.l.new(f.outputs[0], bp.inputs['Height']); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .03
    g.l.new(bp.outputs[0], bs.inputs['Normal']); return m

def load(name, explode=0, hide=(), show=None, only_sys=None, loc=(0, 0, 0), rotz=0, led=None, mats=None, fx=None):
    """returns root empty; hide = part-name prefixes; fx(part, sys) -> offset override"""
    idx = json.load(open(f'{GEO}/{name}.json')); buf = np.fromfile(f'{GEO}/{name}.bin', dtype=np.float32)
    root = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(root); mats = mats if mats is not None else {}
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
        if e['mat'] not in mats: mats[e['mat']] = material(e['mat'], led)
        me.materials.append(mats[e['mat']]); o = bpy.data.objects.new(e['part'], me); bpy.context.collection.objects.link(o); o.parent = root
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
def render(name):
    s = bpy.context.scene; s.render.image_settings.file_format = 'PNG'; s.render.filepath = f'{os.path.abspath(OUT)}/{name}.png'
    import time; t = time.time(); bpy.ops.render.render(write_still=True); print('RENDERED', name, round(time.time() - t, 1), flush=True)
