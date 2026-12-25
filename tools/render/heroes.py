"""Hero environments: earth (coast at dusk), ocean (seabed), space (orbit). Landscape + portrait."""
from lib import *
EARTH = os.environ.get('EARTH', 'data/earth.npz')   # made once by: python orbit.py prepare data
L_, P_ = (2240, 1260), (990, 1760)

def simple(name, fn):
    m = bpy.data.materials.new(name); m.use_nodes = True; g = N(m.node_tree); fn(g, g.n['Principled BSDF'], g.n['Material Output']); return m
def ground(g, b, o, base=('#6d645a', '#3a3531'), rough=.95, scale=1.0, bump=.6):
    pos = g.add('ShaderNodeNewGeometry').outputs['Position']; a = g.noise(.35 * scale, 10, .65, pos); c = g.noise(6 * scale, 8, .7, pos)
    f = g.math('ADD', g.math('MULTIPLY', a, .65), g.math('MULTIPLY', c, .35)); g.l.new(g.ramp(f, [(.34, hexc(base[1])), (.62, hexc(base[0]))]), b.inputs['Base Color']); b.inputs['Roughness'].default_value = rough
    bp = g.add('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .08; g.l.new(g.noise(14 * scale, 10, .72, pos), bp.inputs['Height']); g.l.new(bp.outputs[0], b.inputs['Normal'])

def earth(port, name='hero-earth', geo='earth20open', camera=None, samples=80, style='coast', extra=None, site=None, fill=100):
    """dusk on a rocky shore. site: pad/keep/flat rectangles (cx, cy, half width, half depth) and shore = distance to the waterline"""
    import nature as T
    snow = style == 'snow'; T.SKY.update(dict(elev=6.5, azim=-24.0, k=.31) if snow else dict(elev=8.0, azim=-27.0, k=.27))
    reset(samples, *(P_ if port else L_), exposure=.30); surface('weather')
    S = dict(pad=(0, -.2, 5.2, 3.2), keep=(0, -.2, 5.2, 3.2), flat=(0, -.2, 6.4, 4.4), shore=36, snow=snow); S.update(site or {})
    if camera: c = (*camera[:3], (0, 0))
    elif port: c = ((7.6, -14.5, 2.2), (.35, 0, 2.05), 40, (0, -.02))
    else: c = ((6.6, -13.2, 1.55), (.2, 0, 1.9), 38, (-.19, .035))
    az = math.degrees(math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])); half = math.degrees(math.atan((.5 + abs(c[3][0])) * 36 / c[2])) + 3; az = (az - half, az + half)
    T.sky(c[0], c[1], c[2], c[3]); T.shore(c[0], az, S); T.mountains(c[0], (min(az[0], 90), max(az[1], 165)), snow=.55 if snow else 0.0); T.sea(); T.slab(S['pad'], .85 if snow else 0); T.coast(c[0], S, az)
    sun(math.radians(T.SKY['elev'] + 1.0), math.radians(T.SKY['azim']), 6.2, '#ffb27c', .9)
    load(geo, led=16) if geo else None
    if fill: area((-9, -13, 7), (0, 0, 1.5), 9, fill, '#b9cdf5').visible_glossy = False
    area((1.95, -.6, 2.2), (1.95, -5, .2), .8, 60, '#ffdcb0', 1.6, 120); area((-2, 0, 2.7), (-2, 0, 0), 2, 40, '#ffe2bd')
    if extra: extra(lambda x, y: T.ground_height(x, y, S))
    cam(c[0], c[1], c[2], shift=c[3], dof=14.5, f=2.4) if not camera else cam(*c[:3])
    render(name + ('-p' if port else ''))

def ocean(port, name='hero-ocean', camera=None, samples=72, rov=((2.9, -3.2, 4.35), 2.75), extra=None, lift=0, hide=(), key=420, surf=None, lamps=(((6.2, -7.2, 6.2), (.4, 0, 1.5), 4600), ((8.3, -5.6, 3.4), (3.2, 0, 1.3), 1300))):
    """the vessel on a silty shelf, lit by faint daylight from above and by the vehicle's lamps"""
    import nature as T
    s = reset(samples, *(P_ if port else L_), exposure=.75); world('#01070a', .2); s.cycles.volume_bounces = 0; surface('underwater', **{**dict(silt=.7, foul=.85, foul_h=(.6, 3.9), foul_col='#4f523c', streaks=.6), **(surf or {})})
    if camera: c = (*camera[:3], (0, 0))
    elif port: c = ((9.4, -16.5, 2.4), (.6, 0, 2.5), 40, (0, -.13))
    else: c = ((7.4, -13.4, 1.5), (0, 0, 2.3), 33, (-.19, .02))
    az = math.degrees(math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])); half = math.degrees(math.atan((.5 + abs(c[3][0])) * 36 / c[2])) + 4
    T.seabed(c[0], (az - half, az + half)); T.water_body(); sun(math.radians(46), math.radians(68), 4.4, '#c4e6f2', 9)
    load('ocean', led=22, loc=(0, 0, lift), swap=OCEAN_SWAP, hide=hide); beams = []
    if rov:
        load('rov', loc=rov[0], rotz=rov[1], led=60, surface='weather'); p = Vector(rov[0]); d = Matrix.Rotation(rov[1], 3, 'Z')
        for y in (-.34, .34): a = p + d @ Vector((.9, y, .36)); b = a + d @ Vector((8, 0, -2.4)); spot(a, b, 2400, 60, 1, '#fff3de', .09); beams.append((np.array(a), np.array((b - a).normalized()), 22))
    T.marine_snow(c[0], c[1], c[2], c[3], beams=beams)
    area((-13, -9, 10), (0, 0, 2.2), 6, key, '#cdeef8')
    for a, b, w in lamps: spot(Vector(a) + Vector((0, 0, lift)), Vector(b) + Vector((0, 0, lift)), w, 78, 1, '#fff0dc', .16)
    if extra: extra()
    cam(c[0], c[1], c[2], shift=c[3], dof=14.5 if not camera else None, f=2.2); render(name + ('-p' if port else ''))

def orbit_world(pos, look, lens, shift=(0, 0), roll=0, nadir=(20, -68), heading=350, E=5.2):
    """world shader: the real Earth as seen by this camera, plus the same view as a low-resolution environment for light and reflections"""
    import orbit
    s = bpy.context.scene; W, H = s.render.resolution_x, s.render.resolution_y; B = orbit.Bands(EARTH); k = E / math.pi
    def image(n, c):
        h, w = c.shape[:2]; im = bpy.data.images.new(n, w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; px = np.ones((h, w, 4), np.float32); px[..., :3] = c; im.pixels.foreach_set(px[::-1].ravel()); im.update(); return im
    D, px = orbit.rays(pos, look, lens, W, H, shift, roll, 2); cam_ = np.concatenate([orbit.view(B, pos, D[r:r + 256], nadir, heading, pix=px)[0] for r in range(0, len(D), 256)])
    u, v = np.meshgrid((np.arange(1024) + .5) / 1024, (np.arange(512) + .5) / 512); a = (.5 - u) * 2 * math.pi; th = v * math.pi; De = np.stack([np.sin(th) * np.cos(a), np.sin(th) * np.sin(a), np.cos(th)], -1); env_ = orbit.view(B, (0, 0, 0), De, nadir, heading, pix=2 * math.pi / 1024)[0]
    w = N(s.world.node_tree); bg = w.n.get('Background') or w.add('ShaderNodeBackground'); tc = w.add('ShaderNodeTexCoord'); c = w.add('ShaderNodeTexImage', {'image': image('earth-cam', cam_ * k), 'extension': 'EXTEND'}); w.l.new(tc.outputs['Window'], c.inputs[0]); e = w.add('ShaderNodeTexEnvironment', {'image': image('earth-env', env_ * k)}); w.l.new(tc.outputs['Generated'], e.inputs[0])
    w.l.new(w.mix(w.add('ShaderNodeLightPath').outputs['Is Camera Ray'], e.outputs[0], c.outputs[0]), bg.inputs[0]); bg.inputs[1].default_value = 1; out = w.n.get('World Output') or w.add('ShaderNodeOutputWorld'); w.l.new(bg.outputs[0], out.inputs[0])
    el, az = orbit.sun_in_scene(nadir, heading); sun(math.radians(el), math.radians(az), E, '#fffaf2', .53); return el, az

def space(port, name='hero-space', geo='space', camera=None, samples=90, att=(34, -6, -9), nadir=(20, -68), heading=350, exposure=0):
    reset(samples, *(P_ if port else L_), look='AgX - Medium High Contrast', exposure=exposure, clamp=4); surface('vacuum')
    if camera: c = (*camera[:3], (0, 0), 0)
    elif port: c = ((11, -17, 5.4), (.2, 0, .1), 40, (0, -.13), .1)
    else: c = ((8.8, -13.6, 3.4), (.2, 0, .1), 30, (-.19, .02), .05)
    print('sun', orbit_world(c[0], c[1], c[2], c[3], c[4], nadir, heading)); cam(c[0], c[1], c[2], shift=c[3], roll=c[4])
    r = load(geo, led=8, swap=SPACE_SWAP); r.rotation_euler = tuple(math.radians(a) for a in att)
    render(name + ('-p' if port else ''))
SHOTS = {'earth': lambda: earth(0), 'ocean': lambda: ocean(0), 'space': lambda: space(0), 'earth-p': lambda: earth(1), 'ocean-p': lambda: ocean(1), 'space-p': lambda: space(1)}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
