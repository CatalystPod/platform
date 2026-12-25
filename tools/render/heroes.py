"""Hero environments: earth (coast at dusk), ocean (seabed), space (orbit). Landscape + portrait."""
from lib import *
L_, P_ = (2240, 1260), (990, 1760)

def simple(name, fn):
    m = bpy.data.materials.new(name); m.use_nodes = True; g = N(m.node_tree); fn(g, g.n['Principled BSDF'], g.n['Material Output']); return m
def ground(g, b, o, base=('#6d645a', '#3a3531'), rough=.95, scale=1.0, bump=.6):
    pos = g.add('ShaderNodeNewGeometry').outputs['Position']; a = g.noise(.35 * scale, 10, .65, pos); c = g.noise(6 * scale, 8, .7, pos)
    f = g.math('ADD', g.math('MULTIPLY', a, .65), g.math('MULTIPLY', c, .35)); g.l.new(g.ramp(f, [(.34, hexc(base[1])), (.62, hexc(base[0]))]), b.inputs['Base Color']); b.inputs['Roughness'].default_value = rough
    bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .08; g.l.new(g.noise(14 * scale, 10, .72, pos), bp.inputs['Height']); g.l.new(bp.outputs[0], b.inputs['Normal'])

def earth(port, name='hero-earth', geo='earth20open', camera=None, samples=80, style='coast', extra=None):
    s = reset(samples, *(P_ if port else L_), exposure=.25)
    w = N(s.world.node_tree); bg = w.n.get('Background') or w.add('ShaderNodeBackground'); sky = w.add('ShaderNodeTexSky')
    try: sky.sky_type = 'MULTIPLE_SCATTERING'
    except Exception: pass
    sky.sun_elevation = math.radians(4.2); sky.sun_rotation = math.radians(38); sky.sun_disc = False; sky.air_density = 1.2
    for a, v in (('aerosol_density', 1.6), ('dust_density', 1.6), ('ozone_density', 3)):
        if hasattr(sky, a): setattr(sky, a, v)
    # thin high cloud
    tc = w.add('ShaderNodeTexCoord'); mp = w.add('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.2, 1.2, 9); w.l.new(tc.outputs['Generated'], mp.inputs[0]); cl = w.ramp(w.noise(1.9, 9, .62, mp.outputs[0]), [(.47, (0, 0, 0)), (.78, (1, 1, 1))])
    w.l.new(w.mix(w.math('MULTIPLY', cl, .42), sky.outputs[0], (.62, .40, .30)), bg.inputs[0]); bg.inputs[1].default_value = .62
    out = w.n.get('World Output') or w.add('ShaderNodeOutputWorld'); w.l.new(bg.outputs[0], out.inputs[0])
    sun(math.radians(7), math.radians(24), 5.0, '#ffa466', 1.2)
    snow = style == 'snow'
    if snow: sky.sun_elevation = math.radians(2.2); bg.inputs[1].default_value = .5
    def h(x, y):
        d = np.sqrt((x * .8) ** 2 + (y * 1.1) ** 2); f = np.clip((d - 6) / 14, 0, 1); f = f * f * (3 - 2 * f)
        z = (fbm(x * .07 + 40, y * .07 + 9, 6) - .47) * 3.2 * f + (fbm(x * .9, y * .9, 4) - .47) * .09 * np.clip((d - 4.5) / 3, 0, 1)
        shore = np.clip((y - 24 - 8 * fbm(x * .03, x * 0 + 3, 3)) / 16, 0, 1); z = z - shore * 4.2
        far = np.clip((np.abs(x + 10) - 45) / 60, 0, 1) * np.clip((y + 5) / 40, 0, 1); return z + far * 9 * fbm(x * .03 + 3, y * .03, 6, True)
    gm = simple('ground', (lambda g, b, o: ground(g, b, o, ('#eef2f6', '#cfd9e3'), .6, .7, .35)) if snow else (lambda g, b, o: ground(g, b, o))); grid(620, 620, 420, 420, h, gm, warp=2.2)
    pad = simple('pad', lambda g, b, o: ground(g, b, o, ('#8b867d', '#5f5b55'), .8, .8, .12)); bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -.2, -.02)); q = bpy.context.object; q.scale = (10.4, 6.4, .16); q.data.materials.append(pad); q.modifiers.new('b', 'BEVEL').width = .03
    rk = simple('rock', lambda g, b, o: ground(g, b, o, ('#5f574f', '#282523'), .9, 1.6))
    def place(r):
        x = r.uniform(-34, 34); y = r.uniform(-11, 24); return None if (abs(x) < 6.4 and -4.6 < y < 4) or (y < -4 and (-9 < x)) else (x, y)
    rocks(150 if snow else 900, place, rk, .05, .7 if snow else 1.0, h)
    def small(r):
        x = r.uniform(-14, 14); y = r.uniform(-12, 5); return None if abs(x) < 5.6 and -3.8 < y < 3.4 else (x, y)
    if not snow: rocks(700, small, rk, .02, .24, h, 9)
    def water(g, b, o):
        b.inputs['Base Color'].default_value = (*hexc('#10222b'), 1); b.inputs['Roughness'].default_value = .07; b.inputs['IOR'].default_value = 1.33; p = g.add('ShaderNodeNewGeometry').outputs['Position']; mp = g.add('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.35, 1, 1); g.l.new(p, mp.inputs[0])
        bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .35; g.l.new(g.noise(1.1, 7, .6, mp.outputs[0]), bp.inputs['Height']); g.l.new(bp.outputs[0], b.inputs['Normal'])
    grid(2, 2, 9000, 9000, lambda X, Y: X * 0, simple('water', water), loc=(0, 4300, -1.5))
    mt = simple('mt', lambda g, b, o: ground(g, b, o, ('#cdd6e0', '#5a6270') if snow else ('#5d5a5c', '#3b3b40'), 1, .004, .2))
    grid(500, 160, 5200, 900, lambda X, Y: 330 * fbm(X * .0016 + 7, Y * .0022, 8, True) * np.clip(1 - np.abs((Y - 2700) / 450), 0, 1) ** .8 * np.clip(.25 + np.abs(X + 250) / 1500, 0, 1.1) - 25, mt, loc=(0, 2700, 0))
    # aerial haze: large faint emissive sheet in front of mountains
    hz = bpy.data.materials.new('haze'); hz.use_nodes = True; g = N(hz.node_tree); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*hexc('#c98f6c'), 1); e.inputs[1].default_value = .5; t = g.add('ShaderNodeBsdfTransparent'); mx = g.add('ShaderNodeMixShader'); z = g.add('ShaderNodeSeparateXYZ'); g.l.new(g.add('ShaderNodeNewGeometry').outputs['Position'], z.inputs[0])
    fz = g.add('ShaderNodeMapRange'); g.l.new(z.outputs[2], fz.inputs[0]); fz.inputs[1].default_value = -5; fz.inputs[2].default_value = 260; fz.inputs[3].default_value = .62; fz.inputs[4].default_value = 0; g.l.new(fz.outputs[0], mx.inputs[0]); g.l.new(t.outputs[0], mx.inputs[1]); g.l.new(e.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], g.n['Material Output'].inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 2150, 130), rotation=(math.pi / 2, 0, 0)); q = bpy.context.object; q.scale = (40000, 270, 1); q.data.materials.append(hz); q.visible_diffuse = q.visible_glossy = q.visible_shadow = False
    load(geo, led=16) if geo else None
    area((-9, -11, 5), (0, 0, 1.5), 6, 420, '#ffd9b8'); area((1.95, -.6, 2.2), (1.95, -5, .2), .8, 60, '#ffdcb0', 1.6, 120); area((-2, 0, 2.7), (-2, 0, 0), 2, 40, '#ffe2bd')
    if extra: extra(h)
    if camera: cam(*camera[:3], **(camera[3] if len(camera) > 3 else {}))
    elif port: cam((7.6, -14.5, 2.2), (.35, 0, 2.05), 47, shift=(0, -.13))
    else: cam((6.6, -13.2, 1.55), (.2, 0, 1.9), 38, shift=(-.19, .035))
    render(name + ('-p' if port else ''))

def ocean(port, name='hero-ocean', camera=None, samples=72, rov=((2.9, -3.2, 4.35), 2.75), extra=None, lift=0):
    s = reset(samples, *(P_ if port else L_), exposure=.6); world('#02090c', .25); s.cycles.volume_bounces = 0; s.cycles.volume_step_rate = 4 if hasattr(s.cycles, 'volume_step_rate') else 1
    def h(x, y): return (fbm(x * .05 + 3, y * .05 + 1, 5) - .47) * 2.2 * np.clip((np.sqrt(x * x + y * y) - 6) / 12, 0, 1) + .035 * np.sin((y * .9 + x * .35) * 5 + 5 * fbm(x * .22, y * .22, 3)) + (fbm(x * 1.4, y * 1.4, 3) - .47) * .05 + 7 * np.clip((np.abs(x + 4) - 22) / 30, 0, 1) * fbm(x * .06 + 8, y * .06, 5, True)
    grid(900, 900, 170, 170, h, simple('sand', lambda g, b, o: ground(g, b, o, ('#a5977d', '#6f6553'), 1, .8, .35)), warp=1.7)
    rk = simple('rock', lambda g, b, o: ground(g, b, o, ('#4c4a42', '#23241f'), 1, 1.6))
    def place(r):
        x = r.uniform(-30, 30); y = r.uniform(-12, 40); return None if abs(x) < 9.5 and -5 < y < 4 else (x, y)
    rocks(420, place, rk, .05, 1.3, h, 5)
    v = bpy.data.materials.new('vol'); v.use_nodes = True; g = N(v.node_tree); g.n.remove(g.n['Principled BSDF']); sc = g.add('ShaderNodeVolumeScatter'); sc.inputs['Color'].default_value = (*hexc('#4aa3bd'), 1); sc.inputs['Density'].default_value = .034; sc.inputs['Anisotropy'].default_value = .45
    ab = g.add('ShaderNodeVolumeAbsorption'); ab.inputs['Color'].default_value = (*hexc('#3fa9c4'), 1); ab.inputs['Density'].default_value = .055; ad = g.add('ShaderNodeAddShader'); g.l.new(sc.outputs[0], ad.inputs[0]); g.l.new(ab.outputs[0], ad.inputs[1]); g.l.new(ad.outputs[0], g.n['Material Output'].inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 10, 12)); q = bpy.context.object; q.scale = (190, 130, 40); q.data.materials.append(v)
    area((-6, 14, 30), (0, 4, 0), 26, 30000, '#5fc0dc'); area((-13, -7, 11), (0, 0, 2), 6, 1500, '#c8f4ff')
    load('ocean', led=20, loc=(0, 0, lift))
    if rov:
        load('rov', loc=rov[0], rotz=rov[1], led=60); p = Vector(rov[0]); d = Matrix.Rotation(rov[1], 3, 'Z')
        for y in (-.34, .34): a = p + d @ Vector((.9, y, .36)); spot(a, a + d @ Vector((8, 0, -2.4)), 2600, 44, .7, '#fff1d8')
    area((9.5, -10, 6), (1, 0, 1.6), 3, 900, '#ffe9cf')
    if extra: extra()
    if camera: cam(*camera)
    elif port: cam((9.4, -16.5, 2.4), (.6, 0, 2.5), 40, shift=(0, -.13))
    else: cam((7.4, -13.4, 1.5), (0, 0, 2.3), 33, shift=(-.19, .02))
    render(name + ('-p' if port else ''))

def space(port, name='hero-space', geo='space', camera=None, samples=90, att=(34, -6, -9), sunaz=-1.15):
    s = reset(samples, *(P_ if port else L_), look='AgX - Medium High Contrast', exposure=0)
    w = N(s.world.node_tree); bg = w.n.get('Background') or w.add('ShaderNodeBackground'); tc = w.add('ShaderNodeTexCoord'); vo = w.add('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 150; w.l.new(tc.outputs['Generated'], vo.inputs['Vector'])
    st = w.math('POWER', w.math('SUBTRACT', 1, vo.outputs[0], True), 90); pick = w.math('POWER', w.noise(60, 2, .5, tc.outputs['Generated']), 5); w.l.new(w.math('MULTIPLY', w.math('MULTIPLY', st, pick), 26), bg.inputs[1]); bg.inputs[0].default_value = (.95, .96, 1, 1); out = w.n.get('World Output') or w.add('ShaderNodeOutputWorld'); w.l.new(bg.outputs[0], out.inputs[0])
    R = 6000; C = Vector((0, 1500, -R - 420))
    def surf(g, b, o):
        p = g.add('ShaderNodeNewGeometry').outputs['Position']; mp = g.add('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.001,) * 3; g.l.new(p, mp.inputs[0]); q = mp.outputs[0]
        land = g.ramp(g.noise(.55, 12, .6, q), [(.53, (0, 0, 0)), (.555, (1, 1, 1))]); lc = g.ramp(g.noise(2.2, 10, .7, q), [(.35, hexc('#2f3a26')), (.55, hexc('#7a6547')), (.7, hexc('#a08a66'))]); col = g.mix(land, hexc('#06203c'), lc)
        warp = g.add('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value = .9; warp.inputs['Detail'].default_value = 5; g.l.new(q, warp.inputs['Vector']); vm = g.add('ShaderNodeVectorMath', {'operation': 'MULTIPLY_ADD'}); g.l.new(warp.outputs[1], vm.inputs[0]); vm.inputs[1].default_value = (1.1, 1.1, 1.1); g.l.new(q, vm.inputs[2])
        c1 = g.noise(1.5, 14, .66, vm.outputs[0]); c2 = g.noise(9, 10, .7, vm.outputs[0]); cl = g.ramp(g.math('ADD', g.math('MULTIPLY', c1, .8), g.math('MULTIPLY', c2, .2)), [(.47, (0, 0, 0)), (.6, (.55, .55, .55)), (.72, (1, 1, 1))])
        g.l.new(g.mix(cl, col, (.86, .88, .9)), b.inputs['Base Color']); b.inputs['Roughness'].default_value = .6; bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = 14; g.l.new(cl, bp.inputs['Height']); g.l.new(bp.outputs[0], b.inputs['Normal'])
        # aerial perspective towards the limb
        lw = g.add('ShaderNodeLayerWeight'); f = g.math('POWER', lw.outputs['Facing'], 26); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*hexc('#5aa6e8'), 1); e.inputs[1].default_value = .75; mx = g.add('ShaderNodeMixShader'); g.l.new(g.math('MULTIPLY', f, .9), mx.inputs[0]); g.l.new(b.outputs[0], mx.inputs[1]); g.l.new(e.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], o.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=512, ring_count=256, radius=R, location=C); q = bpy.context.object; q.data.shade_smooth(); q.data.materials.append(simple('planet', surf)); q.visible_shadow = False
    for k, (hh, st_, c) in enumerate(((60, .5, '#4d9bea'), (28, .8, '#9cd0ff'))):
        a = bpy.data.materials.new('atm'); a.use_nodes = True; g = N(a.node_tree); lw = g.add('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .5; gr = g.math('SUBTRACT', 1, lw.outputs['Facing'], True); lim = math.sqrt(1 - (R / (R + hh)) ** 2)
        f = g.math('MULTIPLY', g.math('POWER', g.math('MULTIPLY', gr, 1 / lim, True), 2.6), g.math('POWER', g.math('SUBTRACT', 1, g.math('MULTIPLY', g.math('SUBTRACT', gr, lim, True), 3.2, True), True), 5)); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*hexc(c), 1); e.inputs[1].default_value = 1.5; t = g.add('ShaderNodeBsdfTransparent'); mx = g.add('ShaderNodeMixShader'); g.l.new(g.math('MULTIPLY', f, st_), mx.inputs[0]); g.l.new(t.outputs[0], mx.inputs[1]); g.l.new(e.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], g.n['Material Output'].inputs[0])
        bpy.ops.mesh.primitive_uv_sphere_add(segments=512, ring_count=256, radius=R + hh, location=C); q = bpy.context.object; q.data.shade_smooth(); q.data.materials.append(a); q.visible_shadow = q.visible_diffuse = q.visible_glossy = False
    sun(math.radians(34), math.radians(math.degrees(sunaz)), 5.2, '#fff6ea', .5)
    area((0, 4, -12), (0, 0, 0), 14, 900, '#7fb8f0'); area((-10, -10, 0), (0, 0, 0), 8, 160, '#a8ccff')
    r = load(geo, led=8); r.rotation_euler = (math.radians(att[0]), math.radians(att[1]), math.radians(att[2]))
    if camera: cam(*camera)
    elif port: cam((11, -17, 5.4), (.2, 0, .1), 40, shift=(0, -.13), roll=.1)
    else: cam((8.8, -13.6, 3.4), (.2, 0, .1), 30, shift=(-.19, .02), roll=.05)
    render(name + ('-p' if port else ''))
SHOTS = {'earth': lambda: earth(0), 'ocean': lambda: ocean(0), 'space': lambda: space(0), 'earth-p': lambda: earth(1), 'ocean-p': lambda: ocean(1), 'space-p': lambda: space(1)}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
