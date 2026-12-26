"""Natural surroundings for the outdoor scenes: real mountains from public elevation data, a shore modelled at pixel
resolution around the camera, fractured rocks, instanced gravel and a lit cloud layer. Everything else stays procedural.
Elevation: AWS Terrain Tiles (USGS 3DEP, public domain) around Port Valdez, Alaska.  python nature.py prepare data"""
from lib import *
DEM = os.environ.get('DEM', 'data')
SEA = -1.5   # sea level in scene metres
sm = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mixc = lambda f, a, b: a + (b - a) * f[..., None]
C3 = lambda h: np.array(hexc(h), np.float32)

# ---- noise -------------------------------------------------------------------------------------
_R3 = np.random.default_rng(11).random((64, 64, 64)).astype(np.float32); _T = np.random.default_rng(5).random((4, 65536)).astype(np.float32)
def noise3(p):
    i = np.floor(p).astype(np.int32); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + _R3[(i[..., 0] + a) & 63, (i[..., 1] + b) & 63, (i[..., 2] + c) & 63] * (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
    return r
def fbm3(p, o=4, ridged=False):
    s = 0; a = .5; M = np.array([[0, 1.6, 1.2], [-1.6, .72, -.96], [-1.2, -.96, 1.28]], np.float32)
    for _ in range(o): n = noise3(p); s = s + a * ((1 - np.abs(2 * n - 1)) ** 2 if ridged else n); p = p @ M + 13.7; a *= .5
    return s
def cells(x, y, s, jitter=.9, seed=0):
    """Worley cells of s per metre: nearest and second distance (in cells) and two random values of the owner"""
    u = x * s; v = y * s; i = np.floor(u).astype(np.int64); j = np.floor(v).astype(np.int64); d1 = np.full(x.shape, 9., np.float32); d2 = d1.copy(); r1 = np.zeros_like(d1); r2 = np.zeros_like(d1)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            h = (((i + a) * 73856093) ^ ((j + b) * 19349663) ^ (seed * 83492791)) & 65535
            d = ((i + a + .5 + (_T[0][h] - .5) * jitter - u) ** 2 + (j + b + .5 + (_T[1][h] - .5) * jitter - v) ** 2).astype(np.float32); m = d < d1
            d2 = np.where(m, d1, np.minimum(d2, d)); r1 = np.where(m, _T[2][h], r1); r2 = np.where(m, _T[3][h], r2); d1 = np.where(m, d, d1)
    return np.sqrt(d1), np.sqrt(d2), r1, r2

# ---- meshes ------------------------------------------------------------------------------------
def surface_mesh(name, X, Y, Z, mat, **attr):
    """grid mesh from 2D arrays, fast for millions of vertices; attr = per-vertex arrays (n,) or colours (n,3)"""
    nx, ny = X.shape; n = nx * ny; me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co', np.stack([X, Y, Z], -1).astype(np.float32).ravel())
    i = np.arange(n, dtype=np.int32).reshape(nx, ny); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); me.update(calc_edges=True)
    me.shade_smooth(); attributes(me, attr); me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
def attributes(me, attr):
    for k, v in attr.items():
        v = np.asarray(v, np.float32)
        if v.ndim > 1 and v.shape[-1] == 3: v = v.reshape(-1, 3); me.attributes.new(k, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([v, np.ones((len(v), 1), np.float32)], 1).ravel())
        else: me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', v.ravel())
def polar(cam, az, r, na, nr):
    """grid that fans out from the camera, so the vertex spacing follows the pixel size"""
    A = np.radians(np.linspace(az[1], az[0], na)); K = np.geomspace(r[0], r[1], nr); a, k = np.meshgrid(A, K, indexing='ij'); return cam[0] + k * np.cos(a), cam[1] + k * np.sin(a), k * abs(A[1] - A[0])
def scatter(name, protos, P, scl, rot, pid):
    """instances of protos on points, built in one geometry-nodes modifier"""
    col = bpy.data.collections.new(name + '-src')
    for k, me in enumerate(protos): col.objects.link(bpy.data.objects.new(f'{name}{k:03d}', me))
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel())
    for k, v in (('scl', scl), ('rot', rot)): me.attributes.new(k, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(v, np.float32).ravel())
    me.attributes.new('pid', 'INT', 'POINT').data.foreach_set('value', np.asarray(pid, np.int32)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree'); ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); n, l = ng.nodes, ng.links
    a, z = n.new('NodeGroupInput'), n.new('NodeGroupOutput'); ip = n.new('GeometryNodeInstanceOnPoints'); ci = n.new('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value = col; ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True; ip.inputs['Pick Instance'].default_value = True
    def named(t, k): q = n.new('GeometryNodeInputNamedAttribute'); q.data_type = t; q.inputs['Name'].default_value = k; return next(s for s in q.outputs if s.enabled and s.name == 'Attribute')
    e = n.new('FunctionNodeEulerToRotation'); l.new(named('FLOAT_VECTOR', 'rot'), e.inputs[0]); l.new(e.outputs[0], ip.inputs['Rotation']); l.new(named('FLOAT_VECTOR', 'scl'), ip.inputs['Scale']); l.new(named('INT', 'pid'), ip.inputs['Instance Index'])
    l.new(a.outputs[0], ip.inputs['Points']); l.new(ci.outputs[0], ip.inputs['Instance']); l.new(ip.outputs[0], z.inputs[0]); o.modifiers.new('scatter', 'NODES').node_group = ng; return o

# ---- rocks -------------------------------------------------------------------------------------
_ico = {}
def sphere(sub):
    if sub not in _ico:
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); bm.verts.ensure_lookup_table(); _ico[sub] = (np.array([v.co[:] for v in bm.verts], np.float32), np.array([[v.index for v in f.verts] for f in bm.faces], np.int32)); bm.free()
    return _ico[sub]
def rock_mesh(mat, seed, sub=5, sharp=1.0):
    """broken stone: a rounded polytope of fracture planes, then bedding steps, chips and grain"""
    r = np.random.default_rng(seed); D, F = sphere(sub); k = r.integers(9, 15); n = r.normal(size=(k, 3)); n /= np.linalg.norm(n, axis=1)[:, None]; h = r.uniform(.60, 1.0, k); p = 11 + 15 * sharp
    R = (((np.maximum(D @ n.T.astype(np.float32), 0) / h) ** p).sum(1) + 1e-9) ** (-1 / p); R = np.minimum(R, 1.35); o = r.uniform(0, 50, 3).astype(np.float32); ax = r.normal(size=3); ax /= np.linalg.norm(ax); V = D * R[:, None]
    t = (V @ ax.astype(np.float32)) * r.uniform(3, 6) + 1.2 * noise3(V * 1.7 + o); step = np.abs(t - np.floor(t) - .5) * 2   # bedding
    R = R * (1 + .11 * (fbm3(V * 1.6 + o, 3) - .47) - .035 * sm(step, .8, 1.) + .05 * (fbm3(V * 4.5 + o, 3, True) - .4) * (sub > 3) + .022 * (fbm3(V * 13 + o, 3) - .47) * (sub > 3)); V = D * R[:, None] * np.array([1, r.uniform(.62, .95), r.uniform(.45, .8)], np.float32)
    me = bpy.data.meshes.new('rock'); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype=np.int32)); me.update(calc_edges=True); me.shade_smooth()
    try: me.set_sharp_from_angle(angle=math.radians(38))
    except Exception: pass
    me.materials.append(mat); return me
def place(P, smin, smax, zf, seed, protos, sink=.18, power=2.6, tilt=.35):
    """size follows a power law (many small, few large); returns scatter() arguments"""
    r = np.random.default_rng(seed); n = len(P); s = smin * (1 - r.random(n) * (1 - (smin / smax) ** power)) ** (-1 / power); z = zf(P[:, 0], P[:, 1]) + s * (.32 - sink); scl = np.stack([s * r.uniform(.8, 1.35, n), s * r.uniform(.8, 1.2, n), s * r.uniform(.7, 1.1, n)], 1); rot = np.stack([r.normal(0, tilt, n), r.normal(0, tilt, n), r.uniform(0, 6.3, n)], 1)
    return np.stack([P[:, 0], P[:, 1], z], 1), scl, rot, r.integers(0, protos, n)

# ---- materials ---------------------------------------------------------------------------------
def shader(name, fn):
    m = bpy.data.materials.new(name); m.use_nodes = True; g = N(m.node_tree); fn(g, g.n['Principled BSDF'], g.n['Material Output']); return m
def attr(g, k, colour=False): return g.add('ShaderNodeAttribute', {'attribute_name': k}).outputs['Color' if colour else 'Fac']
SKY = dict(elev=6.5, azim=2.0, air=1.0, aer=1.4, ozone=2.2, k=.3)
def sky_node(g):
    n = g.add('ShaderNodeTexSky'); n.sky_type = 'MULTIPLE_SCATTERING'; n.sun_disc = False; n.sun_elevation = math.radians(SKY['elev']); n.sun_rotation = math.radians(90 - SKY['azim']); n.air_density = SKY['air']; n.aerosol_density = SKY['aer']; n.ozone_density = SKY['ozone']; return n
def haze(g, o, shader_out, km=20.0, tint=(1, 1, 1)):
    """aerial perspective: the surface fades into the sky colour just above the horizon in the same direction"""
    geo = g.add('ShaderNodeNewGeometry'); v = g.add('ShaderNodeVectorMath', {'operation': 'MULTIPLY_ADD'}); g.l.new(geo.outputs['Incoming'], v.inputs[0]); v.inputs[1].default_value = (-1, -1, 0); v.inputs[2].default_value = (0, 0, .035); nn = g.add('ShaderNodeVectorMath', {'operation': 'NORMALIZE'}); g.l.new(v.outputs[0], nn.inputs[0]); sk = sky_node(g); g.l.new(nn.outputs[0], sk.inputs[0])
    e = g.add('ShaderNodeEmission'); g.l.new(g.mix(1, sk.outputs[0], tint, 'MULTIPLY'), e.inputs[0]); e.inputs[1].default_value = SKY['k']; d = g.add('ShaderNodeCameraData').outputs['View Distance']; f = g.math('SUBTRACT', 1, g.math('EXPONENT', g.math('MULTIPLY', d, -1 / (km * 1000)))); mx = g.add('ShaderNodeMixShader'); g.l.new(f, mx.inputs[0]); g.l.new(shader_out, mx.inputs[1]); g.l.new(e.outputs[0], mx.inputs[2]); g.l.new(mx.outputs[0], o.inputs[0])
def rock_mat(name, a='#6b6863', b='#34322f', dust='#7d7264', snow=0.0, lichen=.35, up=.5, cap=(.55, .95)):
    def f(g, b_, o):
        tc = g.add('ShaderNodeTexCoord').outputs['Object']; geo = g.add('ShaderNodeNewGeometry'); oi = g.add('ShaderNodeObjectInfo').outputs['Random']; nz = g.sep(geo.outputs['Normal'])[2]; n1 = g.noise(2.6, 8, .62, tc); n2 = g.noise(19, 6, .7, tc)
        c = g.mix(g.math('ADD', g.math('MULTIPLY', n1, .75), g.math('MULTIPLY', n2, .25)), hexc(b), hexc(a)); hv = g.add('ShaderNodeHueSaturation'); g.l.new(c, hv.inputs['Color']); g.l.new(g.math('ADD', g.math('MULTIPLY', oi, .7), .62), hv.inputs['Value']); g.l.new(g.math('ADD', g.math('MULTIPLY', g.math('FRACT', g.math('MULTIPLY', oi, 7.13)), .03), .485), hv.inputs['Hue']); c = hv.outputs[0]
        if lichen: l = g.math('MULTIPLY', g.ramp(g.noise(7, 6, .7, tc), [(.56, (0, 0, 0)), (.66, (1, 1, 1))]), g.maprange(nz, .1, .7, 0, lichen)); c = g.mix(l, c, hexc('#8f8f78'))
        d = g.math('MULTIPLY', g.maprange(nz, *cap, 0, up), g.ramp(g.noise(4, 5, .6, tc), [(.35, (.2, .2, .2)), (.65, (1, 1, 1))])); c = g.mix(d, c, hexc(dust))
        if snow: s = g.math('MULTIPLY', g.maprange(g.math('ADD', nz, g.math('MULTIPLY', g.math('SUBTRACT', n1, .5), .8)), .35, .6, 0, 1), snow); c = g.mix(s, c, hexc('#eef2f6'))
        g.l.new(c, b_.inputs['Base Color']); g.l.new(g.math('ADD', g.math('MULTIPLY', n2, .25), .66), b_.inputs['Roughness']); vo = g.add('ShaderNodeTexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}); vo.inputs['Scale'].default_value = 3.1; g.l.new(tc, vo.inputs['Vector'])
        bp = g.add('ShaderNodeBump'); g.l.new(g.math('ADD', g.math('MULTIPLY', n2, .8), g.math('ADD', g.math('MULTIPLY', g.noise(70, 4, .7, tc), .35), g.math('MULTIPLY', g.math('MINIMUM', g.math('MULTIPLY', vo.outputs[0], 14), 1), .35))), bp.inputs['Height']); bp.inputs['Strength'].default_value = .55; bp.inputs['Distance'].default_value = .05; g.l.new(bp.outputs[0], b_.inputs['Normal'])
    return shader(name, f)

# ---- terrain -----------------------------------------------------------------------------------
def box(x, y, b):   # signed distance to an axis-aligned rectangle (cx, cy, half width, half depth)
    qx = np.abs(x - b[0]) - b[2]; qy = np.abs(y - b[1]) - b[3]; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0)
def ledges(x, y, dist, near=7.0): return sm(fbm(x * .062 + 71, y * .075 + 13, 4), .50, .60) * sm(dist, near, near + 8) * sm(y, -6, 4)
def ground_height(x, y, S, res=None, detail=False):
    """shore height; detail=True also returns masks used for colour. res = local vertex spacing (features below it fade out)"""
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); d = box(x, y, S['pad']); dc = box(x, y, S['flat']); far = sm(dc, 0, 9); snow = S['snow']
    z = -2.5 * sm(y + 9 * (fbm(x * .04 + 3, y * .04 + 1, 4) - .47) - S['shore'], -26, 4) + (fbm(x * .11 + 40, y * .11 + 9, 5) - .48) * 1.5 * far + (fbm(x * .55 + 7, y * .55, 4) - .47) * .20 * sm(dc, 0, 4) + (fbm(x * 2.3, y * 2.3 + 5, 4) - .47) * .035
    fade = (lambda s: 1.0) if res is None else (lambda s: 1 - sm(res * s, .22, .42)); L = ledges(x, y, dc) * (.35 if snow else 1)
    if L.size and L.max() > 0:   # bedrock breaking through as cracked slabs
        a, b, r1, r2 = cells(x + .5 * fbm(x * .7, y * .7, 3) + .22 * fbm(x * 3.3 + 9, y * 3.3, 4), y * 1.35 + .22 * fbm(x * 3.3, y * 3.3 + 7, 4), .42, seed=3); st = 1 if snow else .10; z = z + L * (.42 * fbm(x * .12 + 5, y * .12, 3) + st * (.42 * r1 + .10 * (r2 - .5) * a)) - L * st * .30 * np.exp(-((b - a) / .055) ** 2) + L * .07 * (fbm(x * 3.1, y * 3.1, 4, True) - .4)   # bare shore: coast() adds the slabs as solid stone
    out = dict(ledge=L, rid=np.zeros_like(x), stone=np.zeros_like(x), dist=d)
    if snow:   # drifts against the slab, wind ridges
        z = z + .16 * np.exp(-((d - .5) / .7) ** 2) * sm(fbm(x * .35 + 9, y * .35, 3), .35, .6) + .05 * (fbm(x * .55, y * 2.4, 4, True) - .4) * sm(dc, 0, 2); G = .16 * sm(fbm(x * .16 + 31, y * .16 + 4, 4), .50, .66)
    else: G = sm(fbm(x * .23 + 31, y * .23 + 4, 4), .34, .60) * .75 + .25; G = np.maximum(G, np.exp(-(np.maximum(d, 0) / 1.1) ** 2))   # gravel cover, dense along the slab
    for s, seed, hh, thr in ((7.5, 11, .55, .62), (17, 12, .62, .42), (38, 13, .66, .25)):   # embedded stones down to a couple of centimetres
        w = fade(s)
        if np.max(w) <= 0: continue
        a, b, r1, r2 = cells(x, y, s, seed=seed); R = .20 + .30 * r1; dome = np.sqrt(np.maximum(R * R - a * a, 0)) / s * hh; on = (r2 < G * (1 - thr * .5)) * w * (1 - L * .8); z = z + dome * on; m = (a < R) * on; out['stone'] = np.maximum(out['stone'], m); out['rid'] = np.where(m > .4, r1 * .5 + r2 * .5 / np.maximum(G, .2), out['rid'])
    for mx, my, mr, mh in S.get('mounds', ()): e = np.hypot(x - mx, y - my) - mr; z = z + mh * np.exp(-(np.maximum(np.abs(e) - .15, 0) / (.55 + .5 * (e > 0))) ** 2) * (.55 + .9 * sm(fbm(x * .5 + 2, y * .5 + 6, 3), .30, .65))   # drifts against a round building
    if snow: z = np.minimum(z, .05 + .35 * np.maximum(d, 0))   # thins out to the slab, so no cut face shows
    lap = np.exp(-(np.maximum(d, 0) / .55) ** 2) * (.05 + .05 * (fbm(x * 1.7 + 3, y * 1.7, 3) - .45)); z = z + lap; z = np.where(d < -.05, -.25, z)
    return (z, out) if detail else z
def ground_colour(x, y, z, o, S):
    r = np.random.default_rng(3).random(x.shape).astype(np.float32); n = fbm(x * .5 + 2, y * .5 + 8, 5); f = fbm(x * 9, y * 9, 3)
    if S['snow']:
        c = mixc(sm(n, .35, .65), C3('#dfe6ee'), C3('#f3f6f9')); c = mixc(np.clip(o['stone'], 0, 1) * .85, c, C3('#4b4a4a')); c = mixc(o['ledge'] * sm(f, .5, .62) * .8, c, C3('#55534f')); return c * (.985 + .03 * r)[..., None], np.where(o['stone'] > .3, .8, .55)
    soil = mixc(sm(n, .33, .62), C3('#4c463f'), C3('#7a7064')); soil = soil * (.80 + .34 * r)[..., None] * (.82 + .36 * f)[..., None]
    pal = np.stack([C3(h) for h in ('#4a4948', '#625f5b', '#7d7871', '#393837', '#8d867b', '#6a5b4e', '#565350', '#9a958c')]); st = pal[(o['rid'] * 7.99).clip(0, 7).astype(int)] * (.86 + .24 * r)[..., None]; c = mixc(np.clip(o['stone'], 0, 1), soil, st)
    lg = mixc(sm(fbm(x * 1.3 + 4, y * 1.3, 5), .36, .6), C3('#3c3a38'), C3('#6d6963')); lg = mixc(sm(fbm(x * 2.2 + 40, y * 2.2, 5), .56, .63) * .55, lg, C3('#8e8d74')) * (.85 + .3 * r)[..., None]; c = mixc(np.clip(o['ledge'] * 1.3 - .15, 0, 1), c, lg)
    wet = sm(z + .10 * (f - .5), SEA + .55, SEA + .16); c = c * (1 - .58 * wet)[..., None]; foam = np.exp(-((z - SEA - .035 - .05 * (n - .5)) / .022) ** 2) * sm(fbm(x * 1.9, y * 1.9 + 3, 4), .38, .55); c = mixc(np.clip(foam, 0, 1), c, C3('#dfe5e8')); return c, .92 - .62 * wet
def ground_mat(snow):
    def f(g, b, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; g.l.new(attr(g, 'col', True), b.inputs['Base Color']); g.l.new(attr(g, 'rgh'), b.inputs['Roughness']); bp = g.add('ShaderNodeBump'); g.l.new(g.math('ADD', g.noise(55, 6, .7, P), g.math('MULTIPLY', g.noise(210, 3, .7, P), .5)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .45 if not snow else .22; bp.inputs['Distance'].default_value = .012; g.l.new(bp.outputs[0], b.inputs['Normal'])
        if not snow:   # vertex colours stretch on vertical faces, so steep rock takes its colour from solid noise
            st = g.maprange(g.sep(g.add('ShaderNodeNewGeometry').outputs['Normal'])[2], .50, .82, 1, 0); rk = g.ramp(g.math('ADD', g.math('MULTIPLY', g.noise(2.6, 8, .66, P), .6), g.math('MULTIPLY', g.noise(19, 6, .7, P), .4)), [(.36, C3('#2b2928')), (.50, C3('#57534e')), (.62, C3('#7b756d'))]); g.l.new(g.mix(st, attr(g, 'col', True), rk), b.inputs['Base Color'])
            b2 = g.add('ShaderNodeBump'); g.l.new(g.noise(7, 8, .68, P), b2.inputs['Height']); g.l.new(g.math('MULTIPLY', st, .9), b2.inputs['Strength']); b2.inputs['Distance'].default_value = .09; g.l.new(b2.outputs[0], bp.inputs['Normal'])
        if snow: b.inputs['Subsurface Weight'].default_value = .35; b.inputs['Subsurface Radius'].default_value = (.36, .20, .12); b.inputs['Subsurface Scale'].default_value = .05
        haze(g, o, b.outputs[0])
    return shader('ground', f)
def shore(cam, az, S, na=1500, nr=1200):
    k = 1 if Q >= .5 else .62; X, Y, res = polar(cam, az, (S.get('r0', 3.2), 420), int(na * k), int(nr * k)); Z, o = ground_height(X, Y, S, res, True); c, rg = ground_colour(X, Y, Z, o, S); m = ground_mat(S['snow']); surface_mesh('shore', X, Y, Z, m, col=c, rgh=rg)
    u = np.linspace(-1, 1, 420); u = np.sign(u) * np.abs(u) ** 2.2 * 300; X, Y = np.meshgrid(u + cam[0] * .3, u, indexing='ij'); Z, o = ground_height(X, Y, S, np.full_like(X, .5), True); c, rg = ground_colour(X, Y, Z, o, S); surface_mesh('shore-far', X, Y, Z - .16, m, col=c, rgh=rg).visible_camera = False   # light and reflections outside the frame
def mountains(cam, az, bearing=269.0, place_=(61.122, -146.36), snow=0.0, r=(1500, 25000), na=1100, nr=900):
    """bearing: compass direction = bearing - scene azimuth"""
    from scipy.ndimage import map_coordinates
    d = np.load(f'{DEM}/valdez13.npz'); h = np.maximum(d['h'], 0); rs = float(d['res']); n = 2 ** 13 * 256; k = 1 if Q >= .5 else .6
    f = lambda la, lo: ((lo + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n); a, b = f(61.07, -146.36), f(*place_); px, py = float(d['ox']) + b[0] - a[0], float(d['oy']) + b[1] - a[1]
    X, Y, res = polar((0, 0), az, r, int(na * k), int(nr * k)); R = np.hypot(X, Y); th = np.radians(bearing) - np.arctan2(Y, X); E, No = R * np.sin(th), R * np.cos(th); ii = np.stack([py - No / rs, px + E / rs]); ok = (ii[0] > 2) & (ii[1] > 2) & (ii[0] < h.shape[0] - 3) & (ii[1] < h.shape[1] - 3)
    Z = map_coordinates(h, ii, order=3, mode='nearest') * ok; hi = sm(Z, 30, 300); Z = Z + hi * (34 * (fbm(E * .0042, No * .0042, 5, True) - .42) + 9 * (fbm(E * .017, No * .017, 4, True) - .4)); Z = np.where(Z < 1.5, -30, Z) - R ** 2 / (2 * 6371000) * .87 + SEA
    gx = np.gradient(Z, axis=0) / np.maximum(res, 1); gy = np.gradient(Z, axis=1) / np.maximum(np.gradient(R, axis=1), 1); slope = np.hypot(gx, gy); n1 = fbm(E * .002 + 9, No * .002, 6); nn = fbm(E * .012, No * .012, 5)
    c = mixc(sm(nn, .32, .62), C3('#373434'), C3('#6f6a66')); veg = (1 - sm(Z + 260 * (n1 - .47), 260, 560)) * (1 - sm(slope, .9, 1.4)); c = mixc(veg * .85, c, mixc(sm(nn, .3, .65), C3('#23261f'), C3('#4a4a38'))); line = 620 - 560 * snow
    s = sm(Z + 420 * (n1 - .47) + 160 * (nn - .47), line, line + 190) * (1 - sm(slope + .5 * (nn - .47), .95, 1.35)); c = mixc(np.clip(s, 0, 1) * .93, c, C3('#e6ebf0'))
    def mt(g, b_, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; g.l.new(attr(g, 'col', True), b_.inputs['Base Color']); b_.inputs['Roughness'].default_value = .95; bp = g.add('ShaderNodeBump'); g.l.new(g.noise(.035, 9, .72, P), bp.inputs['Height']); bp.inputs['Strength'].default_value = .7; bp.inputs['Distance'].default_value = 9; g.l.new(bp.outputs[0], b_.inputs['Normal']); haze(g, o, b_.outputs[0], 34)
    surface_mesh('mountains', X, Y, Z, shader('mountain', mt), col=c)
def sea():
    def f(g, b, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; mp = g.add('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.55, 1, 1); g.l.new(P, mp.inputs[0]); q = mp.outputs[0]; dist = g.add('ShaderNodeCameraData').outputs['View Distance']; near = g.math('DIVIDE', 60, g.math('ADD', dist, 60))
        b.inputs['Base Color'].default_value = (*hexc('#0e2029'), 1); b.inputs['IOR'].default_value = 1.333; g.l.new(g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', 1, near), .16), .05), b.inputs['Roughness']); wind = g.ramp(g.noise(.012, 5, .6, q), [(.35, (.35, .35, .35)), (.65, (1, 1, 1))])
        h = g.math('ADD', g.math('MULTIPLY', g.noise(.32, 4, .55, q), 1.0), g.math('ADD', g.math('MULTIPLY', g.noise(1.4, 5, .6, q), .34), g.math('MULTIPLY', g.math('MULTIPLY', g.noise(6.5, 4, .6, q), .07), near))); bp = g.add('ShaderNodeBump'); g.l.new(h, bp.inputs['Height']); g.l.new(g.math('MULTIPLY', wind, .55), bp.inputs['Strength']); bp.inputs['Distance'].default_value = .55; g.l.new(bp.outputs[0], b.inputs['Normal']); haze(g, o, b.outputs[0], 26)
    grid(2, 2, 60000, 60000, lambda X, Y: X * 0, shader('water', f), loc=(0, 29000, SEA))

# ---- sky ---------------------------------------------------------------------------------------
def clouds(D, amount=1.0):
    """coverage and sun-facing light of two cloud decks seen along directions D, projected onto a curved sky so they converge at the horizon"""
    D = D.reshape(-1, 3); e = np.arcsin(np.clip(D[:, 2], -1, 1)); az = np.arctan2(D[:, 1], D[:, 0]); A = np.zeros(len(D), np.float32); Lt = np.zeros_like(A); up = e > .004; se, ce, ca, sa = np.sin(e[up]), np.cos(e[up]), np.cos(az[up]), np.sin(az[up]); s = np.array([math.cos(math.radians(SKY['azim'])), math.sin(math.radians(SKY['azim']))])
    def deck(H, fn, shift, k):
        t = -6371 * se + np.sqrt((6371 * se) ** 2 + 2 * 6371 * H + H * H); x, y = t * ce * ca, t * ce * sa; d = fn(x, y); return d, np.clip(.5 + (d - fn(x + s[0] * shift, y + s[1] * shift)) * k, 0, 1), t
    def cirrus(x, y): u, v = x * .80 + y * .60, y * .80 - x * .60; w = fbm(u * .03, v * .03 + 7, 3); return sm(fbm(u * .035 + 1.6 * w, v * .17 + 2.2 * w, 7), .44, .80) * sm(fbm(u * .012 + 5, v * .02, 3), .32, .62)
    def cumulus(x, y): w = fbm(x * .11 + 3, y * .11, 3); return sm(fbm(x * .16 + 1.1 * w + 12, y * .25 + 1.1 * w, 8), .535, .74) * sm(fbm(x * .022 + 8, y * .03 + 2, 3), .38, .60)
    d1, l1, t1 = deck(8.2, cirrus, 1.2, 2.2); d2, l2, t2 = deck(3.4, cumulus, .55, 2.6); a1 = d1 * .50 * amount; a2 = d2 * .86 * amount; a2 = a2 * sm(e[up], .012, .055); a1 = a1 * sm(e[up], .01, .07)
    A[up] = 1 - (1 - a1) * (1 - a2); Lt[up] = (a1 * (1 - a2) * (.55 + .35 * l1) + a2 * l2) / np.maximum(A[up], 1e-4); return A, Lt
def sky(pos, look, lens, shift=(0, 0), roll=0, amount=1.0):
    """physical dusk sky with the cloud layer drawn at camera resolution, plus a coarse copy for reflections"""
    import orbit
    s = bpy.context.scene; W, H = s.render.resolution_x, s.render.resolution_y; w = N(s.world.node_tree); bg = w.n.get('Background') or w.add('ShaderNodeBackground'); sk = sky_node(w); tc = w.add('ShaderNodeTexCoord')
    def image(n, D):
        h, q = D.shape[:2]; A, Lt = clouds(D, amount); im = bpy.data.images.new(n, q, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; px = np.zeros((h, q, 4), np.float32); px[..., 0] = A.reshape(h, q); px[..., 1] = Lt.reshape(h, q); px[..., 3] = 1; im.pixels.foreach_set(px[::-1].ravel()); im.update(); return im
    c = w.add('ShaderNodeTexImage', {'image': image('cloud-cam', orbit.rays(pos, look, lens, W, H, shift, roll, 1)[0]), 'extension': 'EXTEND'}); w.l.new(tc.outputs['Window'], c.inputs[0])
    u, v = np.meshgrid((np.arange(1024) + .5) / 1024, (np.arange(512) + .5) / 512); a = (.5 - u) * 2 * math.pi; th = v * math.pi; e = w.add('ShaderNodeTexEnvironment', {'image': image('cloud-env', np.stack([np.sin(th) * np.cos(a), np.sin(th) * np.sin(a), np.cos(th)], -1))}); w.l.new(tc.outputs['Generated'], e.inputs[0])
    m = w.sep(w.mix(w.add('ShaderNodeLightPath').outputs['Is Camera Ray'], e.outputs[0], c.outputs[0])); lit = w.mix(m[1], w.mix(1, sk.outputs[0], (.60, .56, .62), 'MULTIPLY'), w.mix(1, w.mix(1, sk.outputs[0], (1.05, .92, .86), 'MULTIPLY'), (5.2, 3.1, 1.95), 'ADD'))
    w.l.new(w.mix(m[0], sk.outputs[0], lit), bg.inputs[0]); bg.inputs[1].default_value = SKY['k']; o = w.n.get('World Output') or w.add('ShaderNodeOutputWorld'); w.l.new(bg.outputs[0], o.inputs[0])

# ---- seabed ------------------------------------------------------------------------------------
FEET = [(sx * 3.5, sy * 1.75) for sx in (-1, 1) for sy in (-1, 1)]   # where the support frame stands
def seabed_height(x, y, res=None, detail=False):
    """silty sand: long swells, current ripples that fork and fade, burrow mounds, scour around the feet"""
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); far = np.clip((np.hypot(x, y) - 6) / 12, 0, 1); fade = (lambda s: 1.0) if res is None else (lambda s: 1 - sm(res * s, .20, .45))
    z = (fbm(x * .05 + 3, y * .05 + 1, 5) - .47) * 2.2 * far + 7 * np.clip((np.abs(x + 4) - 22) / 30, 0, 1) * fbm(x * .06 + 8, y * .06, 5, True) + (fbm(x * .5 + 9, y * .5, 4) - .47) * .16
    w = fbm(x * .30 + 2, y * .30 + 6, 4) * 2.6 + fbm(x * 1.3, y * 1.3 + 8, 3) * .55; q = (y * .93 + x * .37); m = sm(fbm(x * .16 + 14, y * .16 + 2, 4), .36, .56)
    def ripple(lam, ph): p = (q / lam + w * ph) * 2 * math.pi; s = np.sin(p + .45 * np.sin(p)); return s * .5 + .5 - .25 * np.abs(np.cos(p * .5))
    rp = ripple(.21, 1.9); rl = ripple(1.05, .5); z = z + rl * .022 + rp * .0135 * m * fade(9) * 1.5 + (fbm(x * 7, y * 7, 4) - .47) * .014 * fade(12)
    a, b, r1, r2 = cells(x, y, .42, seed=31); d = a / .42; R = .10 + .16 * r1; on = (r2 < .42) * fade(5); z = z + on * R * .42 * np.exp(-(d / R) ** 2 * 1.6) - on * (R * .55) * np.exp(-(d / (R * .17)) ** 2)   # burrows
    for fx, fy in FEET: d = np.hypot(x - fx, y - fy); w = 1 - sm(np.maximum(np.abs(x - fx) - .64, np.abs(y - fy) - .54), 0, .38); z = z * (1 - w) + w * .046 + .045 * np.exp(-((d - 1.15) / .30) ** 2)   # the plates are bedded into the silt
    out = dict(ripple=rp * m, stone=np.zeros_like(x), rid=np.zeros_like(x))
    for s, seed, hh, thr in ((9, 41, .45, .10), (24, 42, .35, .16), (52, 43, .4, .22)):   # shell and stone fragments lying in the silt
        k = fade(s)
        if np.max(k) <= 0: continue
        a, b, r1, r2 = cells(x, y, s, seed=seed); R = .14 + .26 * r1; on = (r2 < thr * (.4 + 1.3 * sm(fbm(x * .4 + 5, y * .4, 3), .35, .62))) * k; z = z + np.sqrt(np.maximum(R * R - a * a, 0)) / s * hh * on; mm = (a < R) * on; out['stone'] = np.maximum(out['stone'], mm); out['rid'] = np.where(mm > .3, r1, out['rid'])
    return (z, out) if detail else z
def seabed(cam, az, na=1500, nr=1100):
    def colour(x, y, o):
        r = np.random.default_rng(8).random(x.shape).astype(np.float32); n = fbm(x * .35 + 4, y * .35, 5); f = fbm(x * 6, y * 6, 4); c = mixc(sm(n, .34, .62), C3('#6f6853'), C3('#978c72')); c = mixc(sm(o['ripple'], .12, .80), mixc(np.full(x.shape, .55, np.float32), c, C3('#3f3c30')), c * 1.16); c = mixc(sm(f, .56, .72) * .5, c, C3('#51503c')) * (.88 + .24 * r)[..., None]
        pal = np.stack([C3(h) for h in ('#a39c89', '#5b574c', '#b9b2a0', '#7d7466', '#4b483f', '#968c78', '#c9c2b1', '#6a6456')]); return mixc(np.clip(o['stone'], 0, 1), c, pal[(o['rid'] * 7.99).clip(0, 7).astype(int)])
    def f(g, b, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; g.l.new(attr(g, 'col', True), b.inputs['Base Color']); b.inputs['Roughness'].default_value = .92; b.inputs['Specular IOR Level'].default_value = .12; bp = g.add('ShaderNodeBump'); g.l.new(g.math('ADD', g.noise(48, 6, .7, P), g.math('MULTIPLY', g.noise(190, 3, .7, P), .5)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .012; g.l.new(bp.outputs[0], b.inputs['Normal'])
    m = shader('silt', f); k = 1 if Q >= .5 else .62; X, Y, res = polar(cam, az, (1.4, 75), int(na * k), int(nr * k)); Z, o = seabed_height(X, Y, res, True); surface_mesh('seabed', X, Y, Z, m, col=colour(X, Y, o))
    u = np.linspace(-1, 1, 360); u = np.sign(u) * np.abs(u) ** 1.8 * 90; X, Y = np.meshgrid(u, u, indexing='ij'); Z, o = seabed_height(X, Y, np.full_like(X, .5), True); surface_mesh('seabed-far', X, Y, Z - .12, m, col=colour(X, Y, o)).visible_camera = False
    r = np.random.default_rng(33); rk = rock_mat('seastone', '#6f6a5a', '#3d3c33', '#8f866d', lichen=.5, up=.95, cap=(.05, .6)); protos = [rock_mesh(rk, 140 + i, 6 if Q >= .5 else 5, .30 if i % 3 else .05) for i in range(8)]
    def field(n, rr, w):
        A = np.radians(r.uniform(*az, n)); R = np.sqrt(r.uniform(rr[0] ** 2, rr[1] ** 2, n)); P = np.stack([cam[0] + R * np.cos(A), cam[1] + R * np.sin(A)], 1); return P[(r.random(n) < w(P[:, 0], P[:, 1])) & ~((np.abs(P[:, 0]) < 5.6) & (np.abs(P[:, 1]) < 3.6))]
    clump = lambda x, y: sm(fbm(x * .13 + 27, y * .13 + 3, 4), .46, .64)
    P = field(420, (15, 60), clump); scatter('outcrop', protos, *place(P, .18, 1.7, seabed_height, 11, 8, .27, 1.5, .25)); P = field(1500, (4.5, 34), clump); scatter('cobbles', protos, *place(P, .025, .20, seabed_height, 12, 8, .14, 2.5, .22))
    sh = shader('shell', lambda g, b, o: (g.l.new(g.mix(g.add('ShaderNodeObjectInfo').outputs['Random'], hexc('#4d4738'), hexc('#a0967f')), b.inputs['Base Color']), setattr(b.inputs['Roughness'], 'default_value', .6))); bits = [rock_mesh(sh, 170 + i, 2, .8) for i in range(6)]; P = field(16000, (2.2, 15), lambda x, y: .05 + .5 * sm(fbm(x * .4 + 5, y * .4, 3), .42, .64)); a = place(P, .005, .017, seabed_height, 13, 6, .06, 2.6, .5); a[1][:, 2] *= .45; scatter('shells', bits, *a)
def marine_snow(pos, look, lens, shift, n=3200, beams=()):
    """drifting organic flakes: spread through the picture, denser in the lamp beams; never smaller than about a pixel"""
    import orbit
    s = bpy.context.scene; W, H = s.render.resolution_x, s.render.resolution_y; r = np.random.default_rng(17); D, px = orbit.rays(pos, look, lens, 280, round(280 * H / W), shift, 0, 1); D = D.reshape(-1, 3); d = r.uniform(1.1, 15, n) ; P = np.array(pos) + D[r.integers(0, len(D), n)] * d[:, None] + r.normal(0, .01, (n, 3)); L = [P]
    for o, v, half in beams: t = r.uniform(1.7, 7.5, 300); q = r.normal(size=(300, 3)); q -= (q @ v)[:, None] * v; q /= np.linalg.norm(q, axis=1)[:, None]; L.append(np.array(o) + v * t[:, None] + q * (t * math.tan(math.radians(half)) * np.sqrt(r.random(300)))[:, None])
    P = np.concatenate(L); P = P[P[:, 2] > .15]; d = np.linalg.norm(P - np.array(pos), axis=1); z = np.minimum(np.maximum(d * .00036, .0008) * np.exp(r.normal(0, .40, len(P))), .0042); m = shader('flake', lambda g, b, o: (setattr(b.inputs['Base Color'], 'default_value', (.72, .76, .70, 1)), setattr(b.inputs['Roughness'], 'default_value', 1.0), setattr(b.inputs['Subsurface Weight'], 'default_value', 0)))
    scatter('snow', [rock_mesh(m, 200 + i, 1, .3) for i in range(5)], P, np.stack([z * r.uniform(.7, 1.5, len(P)), z, z * r.uniform(.6, 1.2, len(P))], 1), r.uniform(0, 6.3, (len(P), 3)), r.integers(0, 5, len(P)))
def water_body(turbid=1.0, top=20, glow=(.03, .34, .50), gk=.0022):
    """clear-to-turbid coastal water: red disappears first, and a thin silty layer hangs over the bottom.
    glow stands in for light scattered many times: it fills shadows the way real water does"""
    def box_(name, z0, z1, sc, ab, ca):
        v = bpy.data.materials.new(name); v.use_nodes = True; g = N(v.node_tree); g.n.remove(g.n['Principled BSDF']); a = g.add('ShaderNodeVolumeScatter'); a.inputs['Color'].default_value = (*hexc('#a4c9dc'), 1); a.inputs['Density'].default_value = sc; a.inputs['Anisotropy'].default_value = .55; b = g.add('ShaderNodeVolumeAbsorption'); b.inputs['Color'].default_value = (*ca, 1); b.inputs['Density'].default_value = ab; q = g.add('ShaderNodeAddShader'); g.l.new(a.outputs[0], q.inputs[0]); g.l.new(b.outputs[0], q.inputs[1]); e = g.add('ShaderNodeEmission'); e.inputs[0].default_value = (*glow, 1); e.inputs[1].default_value = gk; q2 = g.add('ShaderNodeAddShader'); g.l.new(q.outputs[0], q2.inputs[0]); g.l.new(e.outputs[0], q2.inputs[1]); g.l.new(q2.outputs[0], g.n['Material Output'].inputs['Volume'])
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 10, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (190, 130, z1 - z0); o.data.materials.append(v); return o
    box_('water', -9, top, .024 * turbid, .085, (.10, .69, .81)); box_('nepheloid', -8.9, 1.1, .012 * turbid, .012, (.45, .62, .55))

# ---- moon --------------------------------------------------------------------------------------
def crater(d, k): return np.where(d < 1, (d * d - 1) * k * 1.25, 0) + .30 * k * np.exp(-((d - 1.04) / np.where(d < 1, .16, .42)) ** 2)
def track_x(y): return 5.6 + .23 * (y + 5) - 1.3 * np.sin((y + 9) * .17)   # centre line of the vehicle tracks
def moon_height(x, y, res=None, detail=False):
    """cratered regolith with a shielding berm along the modules and one pair of wheel tracks"""
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); far = np.clip((np.hypot(x * .8, y - 1) - 7) / 12, 0, 1); fade = (lambda s: 1.0) if res is None else (lambda s: 1 - sm(res * s, .22, .45))
    z = (fbm(x * .045, y * .045, 5) - .47) * 2.6 * far + (fbm(x * .5, y * .5, 5) - .47) * .20 + (fbm(x * 3, y * 3, 4) - .47) * .045 + (fbm(x * 13, y * 13, 3) - .47) * .012 * fade(14); r = np.random.default_rng(6)
    for _ in range(26):
        R = 1.0 * (1 - r.random() * .965) ** -.75; cx, cy = r.uniform(-55, 40), r.uniform(-9, 120)
        if abs(cx) < 8.5 + R and -6 - R < cy < 5 + R: continue
        z = z + R * crater(np.hypot(x - cx, y - cy) / R + .10 * (fbm(x / R + cx, y / R + cy, 3) - .47), .17 * r.uniform(.35, 1))
    near = np.exp(-np.maximum(box(x, y, (0, 0, 7.5, 3.4)), 0) * 0) * sm(box(x, y, (0, 0, 7.0, 3.0)), .3, 2)
    for s, seed, th in ((.22, 51, .6), (.7, 52, .55), (2.1, 53, .5), (6.0, 54, .4)):   # small craters, denser as they get smaller
        a, b, r1, r2 = cells(x, y, s, seed=seed); R = .12 + .26 * r1; z = z + R / s * crater(a / R, .13 * (.35 + r2)) * (r2 < th) * sm(b - a, 0, .22) * near * fade(s * 5)   # b - a: ease out where neighbours meet
    out = dict(stone=np.zeros_like(x), rid=np.zeros_like(x), track=np.zeros_like(x), d=box(x, y, (0, 0, 7.5, 3.4)))
    u = np.abs(x - track_x(y)); w = np.exp(-(np.maximum(np.abs(u - .82) - .13, 0) / .035) ** 2) * sm(y, 5.5, 3.5); tread = .5 + .5 * np.sin(2 * math.pi * (y / .13 + .8 * np.abs(np.abs(u - .82) / .13))); z = z - w * (.034 - .016 * tread * fade(20)) + .016 * np.exp(-((np.abs(u - .82) - .20) / .04) ** 2) * sm(y, 5.5, 3.5); out['track'] = w
    berm = 1.05 * np.clip(1 - np.abs(y - .25) / 2.7, 0, 1) ** .75 * np.clip(1 - np.abs(x) / 8.4, 0, 1) ** .35; z = np.where(berm > 0, np.maximum(z, z * .3 - .10 + berm + (fbm(x * 1.6, y * 1.6, 5) - .47) * .42 * np.minimum(berm * 2, 1)), z)
    for s, seed, hh, th in ((9, 61, .6, .12), (22, 62, .6, .20), (48, 63, .6, .28)):
        k = fade(s)
        if np.max(k) <= 0: continue
        a, b, r1, r2 = cells(x, y, s, seed=seed); R = .15 + .25 * r1; on = (r2 < th) * k * (1 - w); z = z + np.sqrt(np.maximum(R * R - a * a, 0)) / s * hh * on; mm = (a < R) * on; out['stone'] = np.maximum(out['stone'], mm); out['rid'] = np.where(mm > .3, r1, out['rid'])
    return (z, out) if detail else z
def moon(cam, az):
    def f(g, b, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; g.l.new(attr(g, 'col', True), b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = .05; bp = g.add('ShaderNodeBump'); g.l.new(g.math('ADD', g.noise(40, 7, .72, P), g.math('MULTIPLY', g.noise(170, 3, .7, P), .45)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .6; bp.inputs['Distance'].default_value = .014; g.l.new(bp.outputs[0], b.inputs['Normal'])
        try: b.inputs['Diffuse Roughness'].default_value = 1
        except KeyError: pass
    m = shader('regolith', f); k = 1 if Q >= .5 else .62
    def col(x, y, o):
        r = np.random.default_rng(9).random(x.shape).astype(np.float32); n = fbm(x * .22 + 3, y * .22, 5); c = mixc(sm(n, .32, .64), C3('#64605c'), C3('#827d77')); c = c * (.88 + .24 * r)[..., None]; c = mixc(o['track'] * .5, c, C3('#45423f')); return mixc(np.clip(o['stone'], 0, 1) * .8, c, mixc(o['rid'], C3('#4a4744'), C3('#8b867f')))
    X, Y, res = polar(cam, az, (4.0, 62), int(1500 * k), int(1000 * k)); Z, o = moon_height(X, Y, res, True); surface_mesh('regolith', X, Y, Z, m, col=col(X, Y, o))
    X, Y, res = polar(cam, az, (60, 7000), int(1300 * k), int(1500 * k)); Z, o = moon_height(X, Y, np.hypot(X - cam[0], Y - cam[1]) * .0035, True); R = np.hypot(X, Y); hi = sm(Y + 420 * (fbm(X * .0016 + 2, Y * .0016, 3) - .47), 1300, 3600); Z = Z * np.exp(-R / 900) - .1 - R ** 2 / (2 * 1737000) + hi * (780 * fbm(X * .00052 + 4.2, Y * .00052 + 1.7, 4) ** 1.6 + 46 * (fbm(X * .004, Y * .004, 4) - .47))
    for s, seed, dp in ((.0031, 61, .16), (.0075, 62, .13), (.019, 63, .10)): a, b, r1, r2 = cells(X + 30 * fbm(X * .01, Y * .01, 3), Y, s, seed=seed); q = .10 + .24 * r1; Z = Z + hi * q / s * crater(a / q, dp * (.35 + r2)) * (r2 < .55) * sm(b - a, 0, .22)
    nr = sm(R, 420, 90)[..., None]; far = mixc(sm(.6 * fbm(X * .0021 + 3, Y * .0021, 5) + .4 * fbm(X * .012, Y * .012 + 5, 4), .34, .60), C3('#67635e'), C3('#7e7973')); surface_mesh('highlands', X, Y, Z, m, col=col(X, Y, o) * nr + far * (1 - nr))
    u = np.linspace(-1, 1, 260); u = np.sign(u) * np.abs(u) ** 1.7 * 120; X, Y = np.meshgrid(u, u, indexing='ij'); Z, o = moon_height(X, Y, np.full_like(X, .8), True); surface_mesh('regolith-far', X, Y, Z - .15, m, col=col(X, Y, o)).visible_camera = False
    r = np.random.default_rng(41); rk = rock_mat('moonrock', '#7b766f', '#4b4844', '#66625d', lichen=0, up=.8, cap=(.25, .85)); protos = [rock_mesh(rk, 240 + i, 6 if Q >= .5 else 5, .9 if i % 3 else .5) for i in range(8)]; free = lambda P: P[(np.abs(P[:, 0]) > 6.8) | (np.abs(P[:, 1]) > 1.6)]
    def field(n, rr, w): A = np.radians(r.uniform(*az, n)); q = np.sqrt(r.uniform(rr[0] ** 2, rr[1] ** 2, n)); P = np.stack([cam[0] + q * np.cos(A), cam[1] + q * np.sin(A)], 1); P = P[r.random(n) < w(P[:, 0], P[:, 1])]; return P[np.abs(np.abs(P[:, 0] - track_x(P[:, 1])) - .82) > .32]
    clump = lambda x, y: sm(fbm(x * .09 + 7, y * .09 + 3, 4), .40, .62); P = field(520, (13, 90), clump); P = P[(np.abs(P[:, 0]) > 8) | (np.abs(P[:, 1]) > 4.5)]; scatter('boulders', protos, *place(P, .16, 1.5, moon_height, 21, 8, .22, 1.7, .3)); scatter('stones', protos, *place(free(field(5200, (6, 40), lambda x, y: .2 + .8 * clump(x, y))), .022, .20, moon_height, 22, 8, .16, 2.4, .5))
def earth_disc(path, toward, dist=5000, gain=1.0, nadir=(4, -72), heading=205, sun=None):
    """the real Earth (same satellite picture as the orbital scenes) as seen from the Moon, 1.9 degrees across. sun = (elevation, azimuth) of the scene's sun: sets the phase"""
    import orbit
    B = orbit.Bands(path, disc=True); d = np.array(toward, float); d /= np.linalg.norm(d); C = d * 362000.; D, px = orbit.rays((0, 0, 0), d, 18 / math.tan(math.radians(1.15)), 420, 420, ss=1); col, hit = orbit.view(B, (0, 0, 0), D, nadir, heading, C=tuple(C), R=6000., pix=px); col = np.nan_to_num(col) * hit[..., None]
    if sun: b = D @ C; t = b - np.sqrt(np.maximum(6000. ** 2 - (C @ C - b ** 2), 0)); n = (D * t[..., None] - C) / 6000.; e, a = map(math.radians, sun); col = col * sm(n @ np.array([math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)]), -.06, .55)[..., None]
    im = bpy.data.images.new('earth-disc', 420, 420, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; px_ = np.ones((420, 420, 4), np.float32); px_[..., :3] = col * gain; im.pixels.foreach_set(px_[::-1].ravel()); im.update()
    m = bpy.data.materials.new('disc'); m.use_nodes = True; g = N(m.node_tree); g.n.remove(g.n['Principled BSDF']); e = g.add('ShaderNodeEmission'); t = g.add('ShaderNodeTexImage', {'image': im}); g.l.new(g.add('ShaderNodeTexCoord').outputs['UV'], t.inputs[0]); g.l.new(t.outputs[0], e.inputs[0]); g.l.new(e.outputs[0], g.n['Material Output'].inputs[0]); bpy.ops.mesh.primitive_plane_add(size=2 * dist * math.tan(math.radians(1.15))); o = bpy.context.object; o.data.materials.append(m); return o, d
def cable(points, r, mat, zf=None):
    c = bpy.data.curves.new('cable', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4; s = c.splines.new('NURBS'); s.points.add(len(points) - 1); s.use_endpoint_u = True; s.order_u = 4
    for i, p in enumerate(points): z = p[2] if len(p) > 2 else float(zf(np.array([p[0]]), np.array([p[1]]))[0]) + r * .7; s.points[i].co = (p[0], p[1], z, 1)
    c.materials.append(mat); o = bpy.data.objects.new('cable', c); bpy.context.collection.objects.link(o); return o

# ---- the site ----------------------------------------------------------------------------------
def slab(b, snow=0.0, top=.06, joint=2.6):
    """cast concrete slab with saw-cut joints, a broom finish and weather stains"""
    def f(g, b_, o):
        P = g.add('ShaderNodeNewGeometry').outputs['Position']; x = g.sep(P); n = g.noise(.55, 8, .62, P); n2 = g.noise(7, 8, .7, P); c = g.mix(g.ramp(g.math('ADD', g.math('MULTIPLY', n, .7), g.math('MULTIPLY', n2, .3)), [(.36, (0, 0, 0)), (.62, (1, 1, 1))]), hexc('#66625b'), hexc('#97928a'))
        def cut(v, off): return g.maprange(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.math('ADD', g.math('DIVIDE', g.math('SUBTRACT', v, off), joint), .5)), .5)), .0010, .0030, 1, 0)
        j = g.math('MAXIMUM', cut(x[0], b[0]), cut(x[1], b[1] + joint / 2)); spots = g.ramp(g.noise(3.1, 5, .7, P), [(.60, (0, 0, 0)), (.72, (1, 1, 1))]); c = g.mix(g.math('MULTIPLY', spots, .35), c, hexc('#4d4943')); c = g.mix(g.math('MULTIPLY', j, .8), c, hexc('#24211e'))
        ex = g.math('SUBTRACT', b[2], g.math('ABSOLUTE', g.math('SUBTRACT', x[0], b[0]))); ey = g.math('SUBTRACT', b[3], g.math('ABSOLUTE', g.math('SUBTRACT', x[1], b[1]))); ed = g.math('MINIMUM', ex, ey); grit = g.math('MULTIPLY', g.maprange(ed, 0, .75, 1, 0), g.ramp(g.noise(5, 7, .7, P), [(.40, (0, 0, 0)), (.58, (1, 1, 1))])); c = g.mix(g.math('MULTIPLY', grit, .7), c, hexc('#625a4f'))
        r = g.math('ADD', g.math('MULTIPLY', n2, .2), .72)
        if snow: s = g.math('MULTIPLY', g.ramp(g.math('ADD', g.math('MULTIPLY', g.noise(.45, 6, .6, P), .75), g.math('MULTIPLY', n2, .25)), [(.40, (0, 0, 0)), (.50, (1, 1, 1))]), snow); c = g.mix(s, c, hexc('#eef2f6'))
        g.l.new(c, b_.inputs['Base Color']); g.l.new(r, b_.inputs['Roughness']); mp = g.add('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (120, 2.5, 1); g.l.new(P, mp.inputs[0]); bp = g.add('ShaderNodeBump'); g.l.new(g.math('ADD', g.math('ADD', g.math('MULTIPLY', n2, .7), g.math('MULTIPLY', g.noise(1, 3, .5, mp.outputs[0]), .25)), g.math('MULTIPLY', j, -1.6)), bp.inputs['Height']); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .012; g.l.new(bp.outputs[0], b_.inputs['Normal'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(b[0], b[1], top - .12)); q = bpy.context.object; q.scale = (b[2] * 2, b[3] * 2, .24); q.data.materials.append(shader('slab', f)); q.modifiers.new('b', 'BEVEL').width = .018; return q
def coast(cam, S, az=(88, 162)):
    """rocks and gravel around the site for a camera at cam (x, y, z)"""
    zf = lambda x, y: ground_height(x, y, S); snow = S['snow']; r = np.random.default_rng(21); free = lambda P, m: P[(box(P[:, 0], P[:, 1], S['pad']) > m) & (box(P[:, 0], P[:, 1], S['keep']) > m)]
    big = rock_mat('rock', snow=.95 if snow else 0); protos = [rock_mesh(big, 40 + k, 6 if Q >= .5 else 5, 1.0 if k % 3 else .5) for k in range(9)]; small = [rock_mesh(big, 90 + k, 3, .4 + .1 * (k % 6)) for k in range(12)]
    def field(n, a, rr, w=None, r=r):   # points in a wedge seen by the camera, optionally thinned by a density function
        A = np.radians(r.uniform(a[0], a[1], n)); R = np.sqrt(r.uniform(rr[0] ** 2, rr[1] ** 2, n)); P = np.stack([cam[0] + R * np.cos(A), cam[1] + R * np.sin(A)], 1); return P if w is None else P[r.random(n) < w(P[:, 0], P[:, 1])]
    clump = lambda x, y: sm(fbm(x * .11 + 17, y * .11 + 3, 4), .44, .62); shore_ = lambda x, y: np.clip(clump(x, y) + .8 * np.exp(-((y - S['shore'] + 6) / 7) ** 2), 0, 1); f = .10 if snow else 1
    if not snow:   # bedrock breaking through: overlapping slabs that share one strike and dip
        q = np.random.default_rng(77); P = free(field(1500, az, (15, 95), lambda x, y: ledges(x, y, box(x, y, S['flat'])) ** 1.3, q), 3); p, s_, ro, i = place(P, .8, 2.6, zf, 5, 9, .30, 1.5, .07); s_[:, 2] *= .62; ro[:, 0] += .10; ro[:, 2] = .5 + q.normal(0, .28, len(P)) + 3.14 * q.integers(0, 2, len(P)); scatter('outcrop', protos, p, s_, ro, i)
    P = free(field(int(900 * f), az, (13, 62), shore_), 1.6); scatter('boulder', protos, *place(P, .16, 1.25, zf, 1, 9, .22, 1.7)); P = free(field(int(26 * (1 if snow else 1)), az, (8.5, 14), clump), 1.2); scatter('near', protos, *place(P, .10, .34, zf, 2, 9, .16, 2.0))
    P = free(field(int(5200 * f), az, (6.5, 34), lambda x, y: .25 + .75 * clump(x, y)), .25); scatter('cobble', protos, *place(P, .035, .20, zf, 3, 9, .12, 2.6, .5))
    P = free(field(int(60000 * f), az, (5.5, 20), lambda x, y: .22 + .78 * sm(fbm(x * .23 + 31, y * .23 + 4, 4), .36, .60)), .02); scatter('gravel', small, *place(P, .011, .05, zf, 4, 12, .05, 2.4, .8))
    b = S['pad']; t = r.uniform(0, 1, 26000); side = r.integers(0, 4, len(t)); off = np.abs(r.normal(0, .22, len(t))) - .05; X = np.where(side < 2, b[0] + (t * 2 - 1) * b[2], b[0] + np.where(side == 2, 1, -1) * (b[2] + off)); Y = np.where(side < 2, b[1] + np.where(side == 0, 1, -1) * (b[3] + off), b[1] + (t * 2 - 1) * b[3])   # gravel that has spilled along the slab edge
    if not snow: a = place(np.stack([X, Y], 1), .010, .038, lambda x, y: np.where(box(x, y, b) < 0, .062, zf(x, y)), 5, 12, .06, 2.4, .8); scatter('edge', small, *a)
def prepare(folder):
    """download the elevation tiles once"""
    import io, urllib.request; from PIL import Image; from concurrent.futures import ThreadPoolExecutor
    la, lo, km, z = 61.07, -146.36, 26, 13; n = 2 ** z; cx, cy = (lo + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n; res = 156543.03392 * math.cos(math.radians(la)) / n; q = km * 500 / res / 256; xs = range(int(cx - q), int(cx + q) + 1); ys = range(int(cy - q), int(cy + q) + 1); H = np.zeros((len(ys) * 256, len(xs) * 256), np.float32)
    def get(p): return p, np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{p[0]}/{p[1]}.png', timeout=60).read())).convert('RGB')).astype(np.float32)
    with ThreadPoolExecutor(8) as ex:
        for (x, y), a in ex.map(get, [(x, y) for x in xs for y in ys]): H[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    os.makedirs(folder, exist_ok=True); np.savez_compressed(f'{folder}/valdez13.npz', h=H, res=res, ox=(cx - xs[0]) * 256, oy=(cy - ys[0]) * 256)
if __name__ == '__main__' and sys.argv[1:2] == ['prepare']: prepare(sys.argv[2])
