"""Studio product shots on a warm-white cyclorama."""
from lib import *
def cyc(col='#efece4', y=9, r=5):
    m = bpy.data.materials.new('cyc'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*hexc(col), 1); b.inputs['Roughness'].default_value = .55
    def f(X, Y): d = np.clip(Y - y, 0, None); return np.where(d < r, r - np.sqrt(np.clip(r * r - d * d, 0, None)), r + (d - r) * 6)
    return grid(4, 400, 160, 80, f, m)
def lights(dark=False, k=1):
    area((-7, -8, 9), (0, 0, 1), 7, 1500 * k, '#fff6ea'); area((9, -4, 6), (0, 0, 1.4), 4, 700 * k, '#eaf1ff', 6); area((0, 3, 11), (0, 0, 1), 9, 1300 * k); area((-10, 5, 4), (0, 0, 2), 3, 700 * k, '#ffffff', 6)
def shot(name, geo, cp, look, lens=50, explode=0, hide=(), bg='#efece4', w=2000, h=1125, samples=96, zoff=0, k=1, wk=.75, exposure=.0, led=None, fx=None, rotz=0, floor=True, shift=(0,0)):
    reset(samples, w, h, exposure=exposure); world(bg, wk)
    if floor: cyc(bg)
    lights(k=k); r = load(geo, explode, hide, loc=(0, 0, zoff), rotz=rotz, led=led)
    if fx: fx(r)
    cam(cp, look, lens, shift=shift); render(name)
FRONT = ('front wall', 'door', 'roof', 'dry cooling', 'communications')
SHOTS = {
 'earth-studio': lambda: shot('earth-studio', 'earth20', (7.4, -11.4, 3.6), (.1, 0, 2.35), 36, shift=(-.17, 0)),
 'earth-cutaway': lambda: shot('earth-cutaway', 'earth20', (3.6, -8.9, 4.3), (0, -.2, 1.85), 40, hide=('front wall', 'door ', 'roof', 'dry', 'communications') + ('door',), led=9),
 'ocean-studio': lambda: shot('ocean-studio', 'ocean', (8.2, -12.2, 4.4), (-.2, 0, 1.95), 40),
 'space-studio': lambda: shot('space-studio', 'space', (8.4, -12.6, 6.6), (.5, 0, 3.7), 33, zoff=3.9),
}
if __name__ == '__main__':
    for n in (sys.argv[1:] or SHOTS): SHOTS[n]()
