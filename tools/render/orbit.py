"""Real Earth behind Catalyst Space. Projects a NOAA GOES-16 full-disk scene (public domain, NOAA Open Data
Dissemination) into the render camera and adds single-scattering atmosphere, so the limb, haze and clouds are photographic.
Prepare once:  python orbit.py prepare <folder>   (downloads about 640 MB and writes <folder>/earth.npz)"""
import math, os, re, sys, urllib.parse, urllib.request
import numpy as np
SRC = 'https://noaa-goes16.s3.amazonaws.com/'; DAY = ('2023/075/14', 3)   # 16 March 2023, 14:30 UTC: Florida, the Bahamas, open-cell cloud over the Atlantic
RE, RP, HG, L0 = 6378137., 6356752.31414, 42164160., math.radians(-75.0); E2 = 1 - (RP / RE) ** 2
SUN = None

def prepare(folder):
    import h5py
    os.makedirs(folder, exist_ok=True); out = {}
    for c in ('C01', 'C02', 'C03'):
        f = f'{folder}/fd_{c}.nc'
        if not os.path.exists(f):
            t = urllib.request.urlopen(SRC + '?list-type=2&prefix=' + urllib.parse.quote(f'ABI-L2-CMIPF/{DAY[0]}/OR_ABI-L2-CMIPF-M6{c}'), timeout=60).read().decode()
            urllib.request.urlretrieve(SRC + re.findall(r'<Key>([^<]+)', t)[DAY[1]], f)
        n = h5py.File(f, 'r'); d = n['CMI']; q = 2 if c == 'C02' else 1; N = d.shape[0]; a, b = int(N * .02), int(N * .60)   # north of about 17 S
        v = d[a:b, int(N * .14):int(N * .98)]; v = np.where(v < 0, 0, v).astype(np.float32) * float(d.attrs['scale_factor'][0])
        out[c] = v.astype(np.float16); g = lambda k: (float(n[k].attrs['add_offset'][0]), float(n[k].attrs['scale_factor'][0]))
        (x0, dx), (y0, dy) = g('x'), g('y'); out[c + '_g'] = np.array([x0 + dx * int(N * .14), dx, y0 + dy * a, dy]); out.update(_disc(d, c, x0, dx, y0, dy))
    np.savez(f'{folder}/earth.npz', **out)

def _disc(d, c, x0, dx, y0, dy, size=1356):
    """the whole globe at a small size, for the Earth in the lunar sky"""
    k = d.shape[0] // size; v = np.zeros((size, size), np.float32)
    for j in range(size): r = d[j * k:(j + 1) * k].astype(np.float32); v[j] = np.maximum(r, 0).reshape(k, size, k).mean((0, 2))
    s = float(d.attrs['scale_factor'][0]); return {c + '_d': (v * s).astype(np.float16), c + '_dg': np.array([x0 + dx * (k - 1) / 2, dx * k, y0 + dy * (k - 1) / 2, dy * k])}

class Bands:
    def __init__(s, path, disc=False):
        z = np.load(path); q = 'd' if disc else ''; s.g = {c: z[c + '_' + q + 'g'] for c in ('C01', 'C02', 'C03')}; s.p = {}
        for c in s.g:
            v = z[c + ('_d' if disc else '')].astype(np.float32); s.p[c] = [v]
            for _ in range(5): v = v[:v.shape[0] // 2 * 2, :v.shape[1] // 2 * 2]; v = (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) * .25; s.p[c].append(v)
    def sample(s, c, x, y, foot):
        """bilinear lookup at scan angle x,y; foot = footprint in radians (chooses the mip level)"""
        x0, dx, y0, dy = s.g[c]; lod = np.clip(np.log2(np.maximum(foot / abs(dx), 1e-3)), 0, 5); l0 = np.floor(lod).astype(int); fr = lod - l0; out = np.zeros_like(x)
        for l in range(6):
            for w, m in (((1 - fr), l0 == l), (fr, (l0 + 1 == l) & (l0 < 5))):
                if not m.any(): continue
                im = s.p[c][l]; k = 2 ** l; u = ((x[m] - x0) / dx - (k - 1) / 2) / k; v = ((y[m] - y0) / dy - (k - 1) / 2) / k
                u = np.clip(u, 0, im.shape[1] - 1.001); v = np.clip(v, 0, im.shape[0] - 1.001); i = u.astype(np.int32); j = v.astype(np.int32); a = (u - i).astype(np.float32); b = (v - j).astype(np.float32)
                out[m] += w[m] * ((im[j, i] * (1 - a) + im[j, i + 1] * a) * (1 - b) + (im[j + 1, i] * (1 - a) + im[j + 1, i + 1] * a) * b)
        return out

def sunvec(day=75, utc=14.55):
    g = 2 * math.pi / 365 * (day - 1 + (utc - 12) / 24); eq = 229.18 * (.000075 + .001868 * math.cos(g) - .032077 * math.sin(g) - .014615 * math.cos(2 * g) - .040849 * math.sin(2 * g))
    dec = .006918 - .399912 * math.cos(g) + .070257 * math.sin(g) - .006758 * math.cos(2 * g) + .000907 * math.sin(2 * g); lon = math.radians(-15 * (utc - 12 + eq / 60))
    return np.array([math.cos(dec) * math.cos(lon), math.cos(dec) * math.sin(lon), math.sin(dec)])

TR = np.array([.0559, .1087, .2206]); TM = np.array([.018, .020, .022]); TO = np.array([.030, .026, .002]); HR, HM = 8.0, 1.6; MS = np.array([1.05, 1.08, 1.14])
def _lut(h_craft, mu=.62, R=6371., top=90., n=160):
    """radiance (reflectance units) and transmission against impact parameter, for a spacecraft at h_craft km"""
    h = np.concatenate([np.linspace(-700, 0, 420)[:-1], np.linspace(0, 100, 700)]); b = R + h; IR = np.zeros((len(b), 3)); IM = np.zeros_like(IR); T = np.ones_like(IR)
    rt = R + top; s1 = np.sqrt(np.maximum(rt ** 2 - b ** 2, 0)); hit = b < R; s0 = np.where(hit, np.sqrt(np.maximum(R ** 2 - b ** 2, 0)), -s1)   # path coordinate: from +s1 (near side) to s0
    t = np.linspace(0, 1, n + 1); t = t ** 1.0; tau = np.zeros((len(b), 3))
    for k in range(n):
        s = s1 + (s0 - s1) * (t[k] + t[k + 1]) / 2; ds = (s1 - s0) * (t[k + 1] - t[k]); z = np.maximum(np.sqrt(b ** 2 + s ** 2) - R, 0); dr = np.exp(-z / HR)[:, None]; dm = np.exp(-z / HM)[:, None]; do = (np.exp(-((z - 22) / 7) ** 2) / (7 * math.sqrt(math.pi)))[:, None]
        e = TR / HR * dr + TM / HM * dm + TO * do; dt = e * ds[:, None]; sun = np.exp(-(TR * dr + TM * dm + TO * (z < 22)[:, None]) / mu); q = np.exp(-tau) * (1 - np.exp(-dt)) / np.maximum(e, 1e-12) * sun
        IR += q * TR / HR * dr * MS / 4; IM += q * TM / HM * dm / 4; tau += dt
    k = 1 + .75 * (1 - np.exp(-.45 * tau)) * (h[:, None] < 0) + .25 * (1 - np.exp(-tau)) * (h[:, None] >= 0)   # multiple scattering fills in long, optically thick paths
    return b, IR * k, IM * k, np.exp(-tau)

def view(B, o, D, nadir=(22.5, -73.5), heading=330., C=(0, 1500, -6420), R=6000., pix=5e-4, gain=1.0, mu=.62, clouds=1.0):
    """scene-linear RGB seen from point o (scene units) along unit directions D (...,3). heading = compass bearing of scene +Y. Also returns the hit mask."""
    sh = D.shape[:-1]; D = D.reshape(-1, 3).astype(np.float64); o = np.array(o, float); C = np.array(C, float); km = 6371. / R; oc = o - C; dist = np.linalg.norm(oc); up = -C / np.linalg.norm(C)
    tm = -(D @ oc); b = np.sqrt(np.maximum(dist ** 2 - tm ** 2, 0)); hit = (b < R) & (tm > 0); b_km = np.where(tm > 0, b, 1e9) * km
    # geographic frame at the point under the spacecraft
    la, lo = map(math.radians, nadir); U = np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)]); Ea = np.array([-math.sin(lo), math.cos(lo), 0]); No = np.cross(U, Ea); hd = math.radians(heading)
    f = np.array([0, 1., 0]); f = f - up * (f @ up); f /= np.linalg.norm(f); r = np.cross(f, up); M = np.outer(U, up) + np.outer(No * math.cos(hd) + Ea * math.sin(hd), f) + np.outer(Ea * math.cos(hd) - No * math.sin(hd), r)   # scene -> Earth-fixed
    S = sunvec(); lb, IR, IM, T = _lut((dist - R) * km, mu); out = np.zeros((len(D), 3)); cs = D @ (M.T @ S); PR = .75 * (1 + cs ** 2); g = .7; PM = (1 - g * g) / (1 + g * g - 2 * g * cs) ** 1.5   # phase functions (sun direction to view direction)
    sel = b_km < lb[-1]; atm = np.zeros_like(out); tr = np.ones_like(out)
    for c in range(3): atm[sel, c] = np.interp(b_km[sel], lb, IR[:, c]) * PR[sel] + np.interp(b_km[sel], lb, IM[:, c]) * PM[sel]; tr[sel, c] = np.interp(b_km[sel], lb, T[:, c])
    i = np.nonzero(hit)[0]; t = tm[i] - np.sqrt(R * R - b[i] ** 2); P = oc + D[i] * t[:, None]; n = (P / R) @ M.T; lat = np.arcsin(np.clip(n[:, 2], -1, 1)); lon = np.arctan2(n[:, 1], n[:, 0])
    pc = np.arctan((RP / RE) ** 2 * np.tan(lat)); rc = RP / np.sqrt(1 - E2 * np.cos(pc) ** 2); sx = HG - rc * np.cos(pc) * np.cos(lon - L0); sy = -rc * np.cos(pc) * np.sin(lon - L0); sz = rc * np.sin(pc); rg = np.sqrt(sx ** 2 + sy ** 2 + sz ** 2); y = np.arctan(sz / sx); x = np.arcsin(-sy / rg)
    foot = pix * t * km * 1e3 / 3.6e7; c0 = np.clip(n @ S, .16, 1); sat = np.stack([sx, sy, -sz], 1) / rg[:, None]; gs = np.array([math.cos(L0), math.sin(L0), 0]) * HG; vs = gs - n * RE; vs /= np.linalg.norm(vs, axis=1)[:, None]; cv = np.clip(np.sum(vs * n, 1), .1, 1); sc = -(vs @ S)
    ray = .75 * (1 + sc ** 2) / (4 * cv) * np.exp(-.12 / c0); lo_ = np.maximum(foot, 3e-5); a = {}
    for c, tau in (('C01', .184), ('C02', .052), ('C03', .0155)): a[c] = np.maximum(B.sample(c, x, y, lo_) - tau * ray, 0.0)
    hi = np.maximum(B.sample('C02', x, y, foot) - .052 * ray, 0.0); sharp = np.clip((hi + .012) / (a['C02'] + .012), .3, 3); bl, rd, nir = a['C01'], a['C02'], a['C03']; gr = .45 * rd + .10 * nir + .45 * bl
    col = np.stack([rd, gr, bl], 1) * sharp[:, None] / c0[:, None]; col = np.maximum(col, 0); lum = col @ np.array([.3, .55, .15]); col = np.maximum(lum[:, None] + (col - lum[:, None]) * 1.18, 0) * (.35 + .65 * c0[:, None])   # keep the real light falloff, a little saturation lost to haze restored
    out[i] = col * gain * tr[i]; out += atm * (.75 * gain); return out.reshape(*sh, 3).astype(np.float32), hit.reshape(sh)

def rays(pos, look, lens, W, H, shift=(0, 0), roll=0.0, ss=1):
    """directions through the pixel grid of lib.cam(); pixel (0,0) is top left"""
    d = np.array(look, float) - np.array(pos, float); d /= np.linalg.norm(d); r = np.cross(d, (0, 0, 1)); r /= np.linalg.norm(r); u = np.cross(r, d)
    c, s = math.cos(roll), math.sin(roll); r, u = r * c + u * s, u * c - r * s   # same sense as cam(roll=)
    k = 36. / lens / max(W, H); X = (np.arange(W * ss) + .5) / ss - W / 2 + shift[0] * max(W, H); Y = H / 2 - (np.arange(H * ss) + .5) / ss + shift[1] * max(W, H); X, Y = np.meshgrid(X * k, Y * k)
    D = d + X[..., None] * r + Y[..., None] * u; return D / np.linalg.norm(D, axis=-1, keepdims=True), k / ss
def sun_in_scene(nadir=(22.5, -73.5), heading=330., C=(0, 1500, -6420)):
    """(elevation, azimuth) in degrees of the real sun of the satellite scene, in render coordinates, for lib.sun()"""
    C = np.array(C, float); up = -C / np.linalg.norm(C); la, lo = map(math.radians, nadir); U = np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)]); Ea = np.array([-math.sin(lo), math.cos(lo), 0]); No = np.cross(U, Ea); hd = math.radians(heading)
    f = np.array([0, 1., 0]); f = f - up * (f @ up); f /= np.linalg.norm(f); r = np.cross(f, up); S = sunvec(); s = up * (U @ S) + f * ((No * math.cos(hd) + Ea * math.sin(hd)) @ S) + r * ((Ea * math.cos(hd) - No * math.sin(hd)) @ S)
    return math.degrees(math.asin(s[2])), math.degrees(math.atan2(s[1], s[0]))
def tonemap(c): return np.clip(1 - np.exp(-c * 2.6), 0, 1) ** (1 / 2.2)
if __name__ == '__main__' and sys.argv[1:2] == ['prepare']: prepare(sys.argv[2])
