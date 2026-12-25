"""Studio product shots on a warm-white cyclorama."""
from lib import *
def cyc(col='#efece4', y=14, r=9):
    """seamless sweep: flat floor, cove of radius r starting y metres behind the product, then the back wall"""
    m = bpy.data.materials.new('cyc'); m.use_nodes = True; g = N(m.node_tree); b = g.n['Principled BSDF']; p = g.add('ShaderNodeTexCoord').outputs['Object']; c = hexc(col)
    g.l.new(g.mix(g.ramp(g.noise(.5, 3, .5, p), [(.3, (0, 0, 0)), (.7, (1, 1, 1))]), tuple(x * .95 for x in c), c), b.inputs['Base Color'])   # faint uneven paint
    g.l.new(g.math('ADD', g.math('MULTIPLY', g.noise(2, 4, .6, p), .12), .44), b.inputs['Roughness'])   # satin floor: soft reflection, readable contact shadow
    def f(X, Y): d = np.clip(Y - y, 0, None); return np.where(d < r, r - np.sqrt(np.clip(r * r - d * d, 0, None)), r + (d - r) * 6)
    return grid(4, 500, 200, 100, f, m)
def lights(dark=False, k=1, z=0, rig='flat', key=1, top=1, fill=1, rim=1, strip=1):
    """rig='flat' (default, used by the interior macros): the even four-light set that fills an opened pod.
    rig='product' (used by shot()): one dominant key from camera-left (a broad soft sun that also washes floor and back wall
    evenly, plus a softbox for the highlights), a weak cool fill on the other side (about 4:1 on the camera-side faces), an
    overhead softbox set slightly behind the product for the roof gradient and the contact shadow, a narrow rim strip, and a
    low strip that draws a highlight along the front. z raises the rig for a product that is not on the floor; key/top/fill/
    rim/strip scale single lights of the product rig (0 = off)."""
    if rig == 'flat':
        area((-7, -8, 9), (0, 0, 1), 7, 1500 * k, '#fff6ea'); area((9, -4, 6), (0, 0, 1.4), 4, 700 * k, '#eaf1ff', 6); area((0, 3, 11), (0, 0, 1), 9, 1300 * k); area((-10, 5, 4), (0, 0, 2), 3, 700 * k, '#ffffff', 6); return
    t = (0, 0, 1.4 + z)
    if key: sun(math.radians(45), math.radians(-105), 2.7 * k * key, '#fff6ec', 18); area((-8, -9, 9 + z), t, 6, 800 * k * key, '#fff4e6')
    if top: area((0, 2.5, 12 + z), (0, 0, 1 + z), 12, 1100 * k * top, '#ffffff', 8)
    if fill: area((9.5, -5, 4.5 + z), t, 5, 380 * k * fill, '#eaf1ff')
    if rim: area((-11, 8, 7 + z), (0, 0, 2.2 + z), 1.5, 900 * k * rim, '#ffffff', 6, 70)   # narrow spread: no spill pool on the floor
    if strip: area((-1.5, -8, 1 + z), (0, -1.2, 1.6 + z), 10, 140 * k * strip, '#fff8f0', .8, 90)
def shot(name, geo, cp, look, lens=50, explode=0, hide=(), bg='#efece4', w=2000, h=1125, samples=96, zoff=0, k=1, wk=.3, exposure=.0, led=None, fx=None, rotz=0, floor=True, shift=(0,0), surf='studio', practical=0, fin=None, rig=None, swap=None):
    reset(samples, w, h, exposure=exposure); world(bg, wk); surface(surf); finish(vignette=0, **(fin or {}))   # no lens vignette on a studio sweep
    if floor: cyc(bg)
    lights(k=k, z=zoff, rig='product', **(rig or {})); r = load(geo, explode, hide, loc=(0, 0, zoff), rotz=rotz, led=led, swap=swap)
    if practical: area((0, -.1, 2.8), (0, -.1, 0), 3.4, practical, '#ffe6c8', .5, 150)   # warm ceiling light so an opened interior is lit from within
    if fx: fx(r)
    cam(cp, look, lens, shift=shift); render(name)
def slung(root):
    """spacecraft hang from an integration crane: four thin slings from the frame rings, two black cards to shape the reflections"""
    m = material('steel'); z = root.location[2]
    for x in (-1.98, 1.98):
        for y in (-.72, .72): bpy.ops.mesh.primitive_cylinder_add(radius=.011, depth=9, location=(x, y * .97, z + .98 + 4.5)); bpy.context.object.data.materials.append(m)
    flag((3.6, 2.4, z + 6), (3.2, -5, z), 10, 8, mirror=True); flag((7.5, 3.5, 4.0), (1, 0, z), 3.0, mirror=True)
FRONT = ('front wall', 'door', 'roof', 'dry cooling', 'communications')
SHOTS = {
 'earth-studio': lambda: shot('earth-studio', 'earth20', (7.4, -11.4, 3.6), (.1, 0, 2.35), 36, shift=(-.17, 0)),
 'earth-cutaway': lambda: shot('earth-cutaway', 'earth20', (3.6, -8.9, 4.3), (0, -.2, 1.85), 40, hide=('front wall', 'door ', 'roof', 'dry', 'communications') + ('door',), led=9, practical=80),
 'ocean-studio': lambda: shot('ocean-studio', 'ocean', (8.2, -12.2, 4.4), (-.2, 0, 1.95), 40, swap={('support frame', 'foil'): 'anode'}, rig=dict(key=.8, fill=.6, top=.85)),   # white hull: softer key, darker underside
 'space-studio': lambda: shot('space-studio', 'space', (8.4, -12.6, 6.6), (.5, 0, 3.7), 33, zoff=3.9, surf='vacuum', wk=.34, swap=SPACE_SWAP, fx=slung, rig=dict(key=1.05, fill=.5, top=.9)),
}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
