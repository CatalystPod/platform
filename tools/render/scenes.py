"""Supporting scenes and macro details."""
import heroes as H, studio as S
from lib import *
W = (2000, 1125)
def solid(kind, mat, loc, scale=(1, 1, 1), rot=(0, 0, 0), **kw):
    getattr(bpy.ops.mesh, f'primitive_{kind}_add')(location=loc, rotation=rot, **kw); o = bpy.context.object; o.scale = scale; o.data.materials.append(mat); return o
def rod(a, b, r, mat): a, b = Vector(a), Vector(b); d = b - a; o = solid('cylinder', mat, (a + b) / 2, radius=r, depth=d.length, vertices=16); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); return o
def campus():
    """four containers, batteries and solar on a gravel compound"""
    H.L_ = W; import nature as T
    def ex(h):
        st, wire = material('steel'), T.shader('mesh', lambda g, b, o: _mesh(g, b, o)); at = lambda x, y: float(h(np.array([x]), np.array([y]))[0]); run = [(-15.5, -13), (-15.5, 18), (11.5, 18)]
        for (ax, ay), (bx, by) in zip(run, run[1:]):
            L = math.hypot(bx - ax, by - ay); n = round(L / 2.5); P = [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n + 1)]
            for x, y in P: rod((x, y, at(x, y) - .2), (x, y, at(x, y) + 2.15), .03, st)
            for (x, y), (u, v) in zip(P, P[1:]):
                za, zb = at(x, y), at(u, v); rod((x, y, za + 2.1), (u, v, zb + 2.1), .02, st); me = bpy.data.meshes.new('mesh'); me.from_pydata([(x, y, za + .05), (u, v, zb + .05), (u, v, zb + 2.1), (x, y, za + 2.1)], [], [(0, 1, 2, 3)]); me.uv_layers.new().data.foreach_set('uv', [0, 0, 2.5, 0, 2.5, 2.05, 0, 2.05]); me.materials.append(wire); bpy.context.collection.objects.link(bpy.data.objects.new('mesh', me))
        o = material('orange')
        for x, y in ((8.6, -3.4), (8.6, 1.2), (8.6, 5.8), (8.6, 10.4)): solid('cylinder', o, (x, y, at(x, y) + .45), radius=.075, depth=1.1)
        blk = material('dark')
        for k in range(3): T.cable([(-8.0, .2 + .12 * k), (-7.6, .1 + .1 * k), (-7.0, -.9 + .1 * k), (-6.3, -1.45 + .1 * k), (-5.0, -1.6 + .1 * k)], .035, blk, h)
        T.cable([(-3.4, -3.0), (-3.2, -2.4), (-3.9, -2.0), (-4.6, -1.8), (-5.2, -1.6)], .03, blk, h)
    H.earth(0, 'earth-campus', 'earthCampus', ((20, -22, 9.6), (-1.7, 5, 1.9), 33), 70, extra=ex, fill=0, site=dict(pad=(0, 5.9, 7.4, 8.4), keep=(-2, 2.2, 14.2, 16.5), flat=(-2, 2.2, 14.6, 17), shore=54, r0=11))
def _mesh(g, b, o):   # chain-link: thin diagonal wires, transparent between them
    u = g.sep(g.add('ShaderNodeTexCoord').outputs['UV']); f = lambda v: g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.math('MULTIPLY', v, 14)), .5)); a, c = f(g.math('ADD', u[0], u[1])), f(g.math('SUBTRACT', u[0], u[1])); wire = g.math('MAXIMUM', g.maprange(a, .0, .10, 1, 0), g.maprange(c, .0, .10, 1, 0)); b.inputs['Base Color'].default_value = (.42, .43, .44, 1); b.inputs['Metallic'].default_value = .8; b.inputs['Roughness'].default_value = .5; g.l.new(wire, b.inputs['Alpha'])
def station():
    """the remote research station of the connection demonstration"""
    H.L_ = W; D = ((-13, 9, 3.4), (-20.5, 14.5, 2.6))
    def ex(h):
        skin = material('white'); st = material('titanium'); o = material('orange'); gr = material('graphite'); wl = material('led', 5)
        for x, y, r in D:
            z = float(h(np.array([x + r + 3]), np.array([y - r - 3]))[0]); q = solid('ico_sphere', skin, (x, y, z + 1.15), subdivisions=3, radius=r); f = solid('ico_sphere', st, (x, y, z + 1.15), subdivisions=3, radius=r * 1.004); w = f.modifiers.new('w', 'WIREFRAME'); w.thickness = .055; w.use_even_offset = True
            solid('cylinder', o if r > 3 else gr, (x, y, z + .45), vertices=64, radius=r * 1.01, depth=1.7); solid('cylinder', st, (x, y, z + 1.3), vertices=64, radius=r * 1.03, depth=.07)
            a = math.radians(-62); n = Vector((math.cos(a), math.sin(a), 0)); c = Vector((x, y, z)) + n * r * .98; solid('cube', gr, c + Vector((0, 0, 1.05)), (1.25, 1.5, 2.2), (0, 0, a), size=1); solid('cube', st, c + n * .64 + Vector((0, 0, 1.0)), (.05, .95, 1.95), (0, 0, a), size=1); solid('cube', wl, c + n * .675 + Vector((0, 0, 1.45)), (.02, .32, .42), (0, 0, a), size=1); area(tuple(c + n * .9 + Vector((0, 0, 1.6))), tuple(c + n * 4), .4, 30, '#ffd9a0')
    H.earth(0, 'station', 'earth20', ((10.5, -17, 2.6), (-3.6, 0, 1.9), 35), 70, style='snow', extra=ex, site=dict(mounds=[(x, y, r * 1.05, .55) for x, y, r in D]))
def lunar():
    """research concept: modules under regolith shielding"""
    import nature as T
    reset(84, *W, exposure=.05); surface('vacuum', dust=.6, dust_col='#5f5b57', dust_h=(.35, 1.9)); world('#000000', 0); cp, look, lens = (9.5, -14.5, 2.3), (0, 0, 2.2), 32; a = math.degrees(math.atan2(14.5, -9.5)); T.moon(cp, (a - 32, a + 32)); az = -128; dk = material('dark')
    for i, x in enumerate((-4.4, 0, 4.4)): load('space1', hide=('radiator nadir', 'solar', 'battery', 'earth obs', 'radio', 'aft') + (('radiator', 'service', 'optical', 'thermal loop') if i != 1 else ()), loc=(x, 0, 1.35), led=10, swap={k: v for k, v in SPACE_SWAP.items() if v in ('mli', 'cells')})
    cell, frame = material('cells'), material('titanium')
    for x, y, turn in ((5.0, 13.5, 52), (-16.5, 14.5, 16)):   # roll-out arrays turned toward the low sun
        z = float(T.moon_height(np.array([x]), np.array([y]))[0]); r = math.radians(az + 90 + turn); ux = Vector((math.cos(r), math.sin(r), 0)); rod((x, y, z - .3), (x, y, z + 6.3), .06, frame)
        for k in range(3): q = r + k * 2.09; rod((x, y, z + 1.1), (x + 1.1 * math.cos(q), y + 1.1 * math.sin(q), z - .05), .03, frame)
        for s in (-1, 1):
            c = Vector((x, y, z)) + ux * s * 1.08; me = bpy.data.meshes.new('blanket'); V = [c + ux * a_ + Vector((0, 0, b_)) for a_, b_ in ((-.92, 1.5), (.92, 1.5), (.92, 6.0), (-.92, 6.0))]; me.from_pydata([tuple(v) for v in V], [], [(0, 1, 2, 3)]); me.attributes.new('plane', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', [-.92, 0, 0, .92, 0, 0, .92, 4.5, 0, -.92, 4.5, 0]); me.materials.append(cell); bpy.context.collection.objects.link(bpy.data.objects.new('blanket', me))
            for h_ in (1.5, 6.0): rod(Vector((x, y, z + h_)), c + ux * s * .98 + Vector((0, 0, h_)), .04, frame)   # booms from the mast hold the blanket
            for k in range(1, 8): rod(c - ux * .92 + Vector((0, 0, 1.5 + k * .5625)), c + ux * .92 + Vector((0, 0, 1.5 + k * .5625)), .011, frame)
        T.cable([(x, y - .2), (x - .8, y - 3), (x + .4, y - 6), (x * .6 + .3, 4.5), (x * .35, 2.6)], .028, dk, T.moon_height)
    o, d = T.earth_disc(H.EARTH, (math.cos(math.radians(a + 13)) * .97, math.sin(math.radians(a + 13)) * .97, .150), gain=2.3, sun=(11, az)); o.location = Vector(cp) + Vector(d) * 5000; o.rotation_euler = (-Vector(d)).to_track_quat('Z', 'Y').to_euler()
    sun(math.radians(11), math.radians(az), 7.6, '#fff9f0', .53); cam(cp, look, lens, shift=(0, -.085)); render('lunar', bloom=.03)   # room for a heading below the modules
def lower():
    """the vessel on its way down, under a two-leg sling"""
    H.L_ = W
    def ex():
        st = material('steel'); o = material('orange'); top = Vector((0, 0, 12.4))
        for x in (-2.23, 2.23): rod((x, 0, 9.05), top, .028, o)
        solid('torus', st, tuple(top + Vector((0, 0, .14))), rot=(math.pi / 2, 0, 0), major_radius=.15, minor_radius=.032); solid('uv_sphere', o, tuple(top + Vector((0, 0, .62))), (.17, .17, .27), radius=1); rod(top + Vector((0, 0, .2)), top + Vector((0, 0, .5)), .05, st); rod(top + Vector((0, 0, .8)), top + Vector((0, 0, 16)), .022, st)
    H.ocean(0, 'ocean-lower', ((10, -14.5, 2.4), (-.6, 0, 6.6), 30), 64, rov=((7.4, -3.2, 6.9), 2.9), extra=ex, lift=5, hide=('subsea power', 'subsea fiber'), surf=dict(silt=0, foul=.12, streaks=.15), lamps=(((4.5, -8.5, 6.5), (.4, 0, 1.7), 4600),))
def ocean_detail(): H.L_ = W; H.ocean(0, 'ocean-detail', ((7.6, -4.9, 2.2), (2.2, 0, 2.3), 36), 64, rov=((5.2, -1.9, 4.3), 3.5), key=260, surf=dict(foul=.5), lamps=(((9.6, -8.0, 5.6), (2.4, 0, 1.9), 2300),))
def space_wide(): H.L_ = W; H.space(0, 'space-wide', 'space5', ((17, -21, 6), (.5, 0, .2), 34), 80, att=(26, -8, -12), nadir=(19, -72), heading=5)
def space_detail(): H.L_ = W; H.space(0, 'space-detail', 'space', ((7.2, -4.6, 1.5), (2.7, .1, -.05), 42), 80, att=(14, -4, 4), nadir=(22, -68), heading=335)
def macro(name, cp, look, lens, hide, dof, geo='earth20', led=9, k=1.0, f=2.0, samples=90, unseen=('frame', 'service end')):
    reset(samples, *W, exposure=.1); world('#efece4', .55); S.cyc('#efece4'); S.lights(k=k); load(geo, hide=hide, led=led, swap={('dry cooling', 'titanium'): 'graphite2'} if 'dry' not in hide else None); area((0, -3.4, 2.6), (0, .4, 1), 1.6, 60, '#ffe6c8')
    for o in bpy.data.objects: o.visible_glossy = o.get('part') not in unseen   # parts outside the picture that would mirror in the tank glass
    cam(cp, look, lens, dof=dof, f=f); render(name)
OPEN = ('front wall', 'door', 'roof', 'dry', 'communications')
SHOTS = {'campus': campus, 'station': station, 'lunar': lunar, 'lower': lower, 'ocean-detail': ocean_detail, 'space-wide': space_wide, 'space-detail': space_detail,
 'tanks': lambda: macro('detail-tanks', (1.35, -1.75, 2.05), (-.15, .42, 1.12), 34, OPEN, 2.0),
 'cooler': lambda: macro('detail-cooler', (1.6, -3.3, 5.0), (-.75, -.1, 3.7), 48, (), 3.3, k=.8),
 'racks': lambda: macro('detail-racks', (.35, -1.75, 1.75), (2.15, .35, 1.25), 38, OPEN, 2.1)}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
