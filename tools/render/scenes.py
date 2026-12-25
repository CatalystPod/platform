"""Supporting scenes and macro details."""
import heroes as H, studio as S
from lib import *
W = (2000, 1125)
def campus():
    H.L_ = W
    def ex(h): area((-20, -16, 14), (0, 8, 0), 14, 2600, '#ffd9b8')
    H.earth(0, 'earth-campus', 'earthCampus', ((19, -21, 11.5), (-1.5, 5, .6), 34), 70, extra=ex)
def station():
    H.L_ = W
    def ex(h):
        m = material('white'); o = material('orange'); g = material('graphite'); wl = material('led', 30)
        for x, y, r in ((-13, 9, 3.4), (-20, 14, 2.6)):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=(x, y, .9)); bpy.context.object.data.materials.append(m)
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r * 1.03, depth=1.6, location=(x, y, .3)); bpy.context.object.data.materials.append(o if r > 3 else g)
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x + r * .35, y - r * .93, 1.3)); q = bpy.context.object; q.scale = (.8, .1, .8); q.data.materials.append(wl)
    H.earth(0, 'station', 'earth20', ((10.5, -17, 2.6), (-3.6, 0, 1.9), 35), 70, style='snow', extra=ex)
def lunar():
    s = reset(80, *W, exposure=.1); world('#000000', 0)
    def h(x, y):
        z = (fbm(x * .05, y * .05, 6) - .47) * 2.4 * np.clip((np.sqrt(x * x + y * y) - 7) / 12, 0, 1) + (fbm(x * .8, y * .8, 4) - .47) * .12; r = np.random.default_rng(4)
        for _ in range(60):
            cx, cy = r.uniform(-60, 60), r.uniform(-12, 110); R = r.uniform(.6, 5); 
            if abs(cx) < 8 + R and abs(cy) < 6 + R: continue
            d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / R; z = z + R * .16 * (np.where(d < 1, d * d * 1.5 - 1.2, 0) + .35 * np.exp(-((d - 1.05) / .28) ** 2))
        return z + 26 * np.clip((y - 90) / 120, 0, 1) * fbm(x * .012 + 4, y * .012, 6)
    grid(900, 900, 420, 420, h, H.simple('reg', lambda g, b, o: H.ground(g, b, o, ('#8d8a86', '#5c5a58'), 1, 1.4, .5)), warp=2)
    rk = H.simple('rock', lambda g, b, o: H.ground(g, b, o, ('#77746f', '#4a4846'), 1, 1.6))
    rocks(700, lambda r: (lambda x, y: None if abs(x) < 7 and -5 < y < 4 else (x, y))(r.uniform(-30, 30), r.uniform(-12, 45)), rk, .03, .6, h, 3)
    for i, x in enumerate((-4.4, 0, 4.4)): load('space1', hide=('radiator nadir', 'solar', 'battery', 'earth obs', 'radio', 'aft') + (('radiator', 'service', 'optical') if i != 1 else ()), loc=(x, i * .0, 1.35), led=10)
    load('space', only_sys=('power',), hide=('battery',), loc=(3, 9, 3.2), rotz=.3)
    def berm(X, Y): return -.2 + 1.15 * np.clip(1 - np.abs(Y - .2) / 2.6, 0, 1) ** .7 * np.clip(1 - np.abs(X) / 9, 0, 1) ** .4 + (fbm(X * 1.5, Y * 1.5, 4) - .5) * .25
    grid(300, 120, 18, 6, berm, bpy.data.materials['reg'], loc=(0, .2, 0))
    sun(math.radians(16), math.radians(-150), 6, '#fff8ee', .5); area((8, -12, 6), (0, 0, 1), 10, 120, '#cfe0ff')
    cam((9.5, -14.5, 2.3), (0, 0, 2.2), 32); render('lunar')
def lower():
    H.L_ = W
    def ex():
        m = material('steel'); o = material('orange')
        for x in (-2.23, 2.23):
            a, b = Vector((x, 0, 9.0)), Vector((0, 0, 13.5)); d = b - a; bpy.ops.mesh.primitive_cylinder_add(radius=.035, depth=d.length, location=(a + b) / 2); q = bpy.context.object; q.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); q.data.materials.append(o)
        bpy.ops.mesh.primitive_cylinder_add(radius=.06, depth=20, location=(0, 0, 23.4)); bpy.context.object.data.materials.append(m)
    H.ocean(0, 'ocean-lower', ((10, -14.5, 2.4), (-.6, 0, 6.2), 30), 64, rov=((6.2, -2.4, 6.2), 2.9), extra=ex, lift=5)
def ocean_detail(): H.L_ = W; H.ocean(0, 'ocean-detail', ((7.6, -4.9, 2.2), (2.2, 0, 2.3), 36), 64, rov=((5.2, -1.9, 4.3), 3.5))
def space_wide(): H.L_ = W; H.space(0, 'space-wide', 'space5', ((17, -21, 6), (.5, 0, .2), 34), 80, att=(26, -8, -12))
def space_detail(): H.L_ = W; H.space(0, 'space-detail', 'space', ((7.2, -4.6, 1.5), (2.7, .1, -.05), 42), 80, att=(14, -4, 4), sunaz=-.75)
def macro(name, cp, look, lens, hide, dof, geo='earth20', led=9, k=1.0, f=2.0, samples=90):
    reset(samples, *W, exposure=.1); world('#efece4', .55); S.cyc('#efece4'); S.lights(k=k); load(geo, hide=hide, led=led); area((0, -3.4, 2.6), (0, .4, 1), 1.6, 60, '#ffe6c8'); cam(cp, look, lens, dof=dof, f=f); render(name)
OPEN = ('front wall', 'door', 'roof', 'dry', 'communications')
SHOTS = {'campus': campus, 'station': station, 'lunar': lunar, 'lower': lower, 'ocean-detail': ocean_detail, 'space-wide': space_wide, 'space-detail': space_detail,
 'tanks': lambda: macro('detail-tanks', (1.35, -1.75, 2.05), (-.15, .42, 1.12), 34, OPEN, 2.0),
 'cooler': lambda: macro('detail-cooler', (1.6, -3.3, 5.0), (-.75, -.1, 3.7), 48, (), 3.3, k=.8),
 'racks': lambda: macro('detail-racks', (.35, -1.75, 1.75), (2.15, .35, 1.25), 38, OPEN, 2.1)}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
