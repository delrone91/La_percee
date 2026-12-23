"""Les objets du mur et de l'interface : pioche, pelle, sifflet, sacoche, boussole, baïonnette, casque,
barbelés, cisaille, montre, plaque et éclats de roche. Unité : 100 points de l'écran 1440 x 810.
L'objet est posé contre le mur et regarde vers -Y.

LP_POLICE=goudy.ttf blender -b -P accessoires.py -- <dossier de sortie> <nom> [<nom> ...] [apercu]"""
import os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from outils import *

sortie, *noms = args(); voir = 'apercu' in noms; noms = [n for n in noms if n != 'apercu']; W = {0: 1}
R = lambda ax, a: Matrix.Rotation(math.radians(a), 3, ax)
cercle = lambda r, n=48, y=0, cx=0, cz=0, a0=0: [(cx + r * math.cos(a0 + 2 * math.pi * i / n), y, cz + r * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]


# --------------------------------------------------------------------------- matières
def fer(nom='fer', base='#35312e', rouille='#8a5030', part=.52, use=1.0, ech=1.0):
    m = Matiere(nom); g = m.bruit(1.6 * ech, 8, .68); f = m.bruit(9 * ech, 7, .7); r = m.plage(m.math('ADD', m.math('MULTIPLY', g, .7), m.math('MULTIPLY', f, .3)), part, part + .13)
    c = m.mel(m.plage(m.bruit(5 * ech, 5), .3, .7), srgb(base), m.mel(.5, srgb(base), srgb('#5c5650')))
    c = m.mel(r, c, m.mel(m.plage(m.bruit(14 * ech, 6), .3, .7), srgb(rouille), srgb('#4b2a1a')))
    u = m.math('MULTIPLY', m.plage(m.aretes(), .515, .575), m.plage(m.bruit(7 * ech, 5), .35, .6)); u = m.math('MULTIPLY', u, use)
    c = m.mel(u, c, srgb('#b7b0a4'))
    ray = m.noeud('ShaderNodeTexNoise', {'Vector': m.noeud('ShaderNodeMapping', {'Vector': m.co, 'Scale': (40 * ech, 40 * ech, 2.5 * ech), 'Rotation': (0, .35, 0)}).outputs[0], 'Scale': 1.0, 'Detail': 3}).outputs[0]
    c = m.mel(m.math('MULTIPLY', m.plage(ray, .66, .74), .35), c, srgb('#8f887d'))
    rel = m.math('ADD', m.math('MULTIPLY', m.bruit(3.2 * ech, 4), 1.0), m.math('MULTIPLY', m.math('MULTIPLY', r, f), .9))
    return m.finir(c, m.mel(r, m.mel(u, (.46,) * 3 + (1,), (.28,) * 3 + (1,)), (.88,) * 3 + (1,)), rel, .55, .05 / ech, m.math('SUBTRACT', 1.0, m.math('MULTIPLY', r, .92)))


def laiton(nom='laiton', teinte='#c79a45', ech=1.0):
    m = Matiere(nom); t = m.plage(m.bruit(3 * ech, 8, .66), .46, .70); c = m.mel(m.plage(m.bruit(8 * ech, 5), .3, .7), srgb(teinte), srgb('#a87a30'))
    c = m.mel(m.math('MULTIPLY', t, .75), c, srgb('#5a4422')); c = m.mel(m.plage(m.aretes(), .515, .57), c, srgb('#f2d38a'))
    return m.finir(c, m.math('ADD', .20, m.math('MULTIPLY', t, .42)), m.bruit(26 * ech, 4), .10, .02 / ech, m.math('SUBTRACT', 1.0, m.math('MULTIPLY', t, .25)))


def cuir(nom='cuir', teinte='#7d4825', ech=1.0):
    m = Matiere(nom); g = m.gris(m.tex('brown_leather_h', 1.1 * ech, True)); c = m.mel(m.plage(m.bruit(1.7 * ech, 6, .62), .30, .72), srgb(teinte), m.mel(.62, srgb(teinte), (.01, .004, 0, 1)))
    c = m.mel(m.plage(m.aretes(), .515, .575, 0, .7), c, srgb('#b98554')); c = m.mel(m.plage(m.bruit(4 * ech, 9, .72), .60, .74, 0, .5), c, srgb('#2c170b'))
    pli = m.bruit(3.4 * ech, 8, .7)
    return m.finir(c, m.plage(m.bruit(5 * ech, 5), .3, .7, .42, .68), m.math('ADD', m.math('MULTIPLY', g, .8), m.math('MULTIPLY', pli, .9)), .45, .03 / ech)


def bois(nom='bois', teinte='#b98a52', axe=2, ech=1.0):
    m = Matiere(nom); s = [11 * ech] * 3; s[axe] = .9 * ech; f = m.noeud('ShaderNodeTexNoise', {'Vector': m.noeud('ShaderNodeMapping', {'Vector': m.co, 'Scale': tuple(s)}).outputs[0], 'Scale': 1.0, 'Detail': 8, 'Roughness': .62, 'Distortion': .5}).outputs[0]
    c = m.mel(m.plage(f, .32, .68), srgb(teinte), m.mel(.55, srgb(teinte), srgb('#4a2a12'))); c = m.mel(m.plage(m.bruit(1.8 * ech, 7, .7), .52, .74, 0, .62), c, srgb('#3a2412'))
    return m.finir(c, m.plage(f, .3, .7, .42, .66), f, .28, .03 / ech)


def uni(nom, teinte, rug=.5, metal=0.0, tache=.25, ech=1.0):
    m = Matiere(nom); c = m.mel(m.plage(m.bruit(3 * ech, 7, .66), .45, .75, 0, tache), srgb(teinte), m.mel(.7, srgb(teinte), (.06, .04, .02, 1))); return m.finir(c, rug, m.bruit(30 * ech, 4), .06, .02 / ech, metal)


def corde(nom='corde', teinte='#b39a68'):
    m = Matiere(nom); f = m.bruit(22, 6, .7); return m.finir(m.mel(m.plage(f, .3, .7), srgb(teinte), srgb('#6b5633')), .92, f, .6, .03)


def roche(nom='roche', t='marble_rock_01', ech=.34, clair=1.0):
    m = Matiere(nom); c = m.tex(t + '_d', ech); c = m.mel(.45, c, m.gris(c)); c = m.mel(1, c, (1.0 * clair, .95 * clair, .84 * clair, 1), 'MULTIPLY'); return m.finir(c, .92, m.gris(m.tex(t + '_h', ech, True)), .7, .12)


# --------------------------------------------------------------------------- aides
def lettre(p, txt, x, z, h, mat, y, ang=0):
    """Une inscription, à plat, tournée vers -Y."""
    c = bpy.data.curves.new('t', 'FONT'); c.body = txt; c.font = lettre.f = getattr(lettre, 'f', None) or bpy.data.fonts.load(os.environ['LP_POLICE']); c.size = h; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .004; c.resolution_u = 4
    o = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(o); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); a = math.radians(ang)
    p.ajouter([(x + v.co.x * math.cos(a) - v.co.y * math.sin(a), y - v.co.z, z + v.co.x * math.sin(a) + v.co.y * math.cos(a)) for v in me.vertices], [tuple(f.vertices) for f in me.polygons], mat, W); bpy.data.objects.remove(o)


def tour(p, profil, mat, k=48, c=(0, 0, 0), bouts=(True, True)):
    """Pièce tournée autour de l'axe Y : profil = [(rayon, y)]."""
    p.anneaux([[(c[0] + r * math.cos(2 * math.pi * j / k), c[1] + y, c[2] + r * math.sin(2 * math.pi * j / k)) for j in range(k)] for r, y in profil], mat, W, bouts)


def tour_z(p, profil, mat, k=32, c=(0, 0, 0)): p.anneaux([[(c[0] + r * math.cos(2 * math.pi * j / k), c[1] + r * math.sin(2 * math.pi * j / k), c[2] + z) for j in range(k)] for r, z in profil], mat, W)


def anneau(p, c, R_, r, mat, plan='xz', k=40, s=10, incl=0):
    q = []
    for i in range(k + 1):
        a = 2 * math.pi * i / k; v = Vector((math.cos(a) * R_, 0, math.sin(a) * R_)) if plan == 'xz' else Vector((math.cos(a) * R_, math.sin(a) * R_, 0)) if plan == 'xy' else Vector((0, math.cos(a) * R_, math.sin(a) * R_)); q.append(Vector(c) + R('X', incl) @ v)
    p.tube(q, r, mat, W, s, (0, 1, .01) if plan == 'xz' else (0, 0, 1) if plan == 'xy' else (1, 0, 0), bouts=(False, False))


def couture(p, pts, y, mat='fil', pas=.075, r=.011):
    P_ = [Vector((x, y(x, z) if callable(y) else y, z)) for x, z in pts]; L = 0; d = [0]
    for a, b in zip(P_, P_[1:]): L += (b - a).length; d.append(L)
    def en(s):
        for i in range(len(d) - 1):
            if s <= d[i + 1]: return P_[i].lerp(P_[i + 1], (s - d[i]) / max(1e-6, d[i + 1] - d[i]))
        return P_[-1]
    for k in range(int(L / pas)): a, b = en(k * pas + pas * .15), en(k * pas + pas * .80); p.tube([a + Vector((0, .010, 0)), a.lerp(b, .5) + Vector((0, -.006, 0)), b + Vector((0, .010, 0))], r, mat, W, 5)


# --------------------------------------------------------------------------- les objets
def pioche():
    p = Piece(); M = {'fer': fer(ech=.9, part=.455, base='#2b2725', rouille='#8f5230'), 'bois': bois(axe=0)}
    pts, ray = [], []
    for i in range(65):
        t = i / 64; z = 4.05 - 8.35 * t; b = max(0, -z) / 4.3; h = max(0, z) / 4.05
        x = -1.30 * b ** 2.1 - .42 * h ** 2.0; w = .58 - .52 * b ** 1.35 - .10 * h; d = .43 - .37 * b ** 1.5 - .24 * h ** 1.4
        e = math.exp(-(z / .62) ** 4); w += .10 * e; d += .14 * e
        for k in (.80, -.80): w += .035 * math.exp(-((z - k) / .06) ** 2); d += .035 * math.exp(-((z - k) / .06) ** 2)
        pts.append((x, 0, z)); ray.append((d, w))
    p.tube(pts, ray, 'fer', W, 28, (0, 1, 0), disp=lambda t, th: .05 * bruit((math.cos(th) * 1.4, math.sin(th) * 1.4, t * 16), 1) + .018 * bruit((math.cos(th) * 4, math.sin(th) * 4, t * 60), 1), carre=3.4)
    p.tube([(.50, 0, 0), (.86, 0, 0), (.90, 0, 0)], [(.34, .46), (.33, .45), (.29, .41)], 'bois', W, 24, (0, 1, 0)); p.boite((.895, 0, 0), (.03, .10, .62), 'fer', W, None, .008)
    return p, M, 2048, 1


def pelle():
    p = Piece(); M = {'fer': fer('fer', '#3b3735', part=.56, ech=1.6), 'cuir': cuir('cuir', '#7a4524', 1.3), 'bois': bois('bois', '#c2935a', 2, 1.4), 'laiton': laiton(ech=2), 'fil': corde('fil', '#d8c9a0')}
    haut = lambda x: .72 - .16 * (x / .50) ** 2
    N = 16; g = [[(-.50 + i / N, -.05 - .05 * math.cos((i / N - .5) * 3), -.66 + (haut(-.50 + i / N) + .66) * j / N) for i in range(N + 1)] for j in range(N + 1)]
    v = [q for r in g for q in r]; f = [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(N) for i in range(N)]; p.ajouter(v, f, 'fer', W)
    bord = [(-.53, -.68), (-.55, 0), (-.53, .55)] + [(-.53 + 1.06 * k / 10, haut((-.53 + 1.06 * k / 10) * .94) + .02) for k in range(11)] + [(.53, .55), (.55, 0), (.53, -.68), (0, -.72), (-.53, -.68)]
    p.tube([(x, -.09, z) for x, z in bord], [(.055, .115)] * len(bord), 'cuir', W, 10, (0, 1, 0), carre=3.5)
    for s in (1, -1):
        p.tube([(s * -.50, -.13, .58), (s * -.24, -.17, .26), (0, -.185, 0), (s * .24, -.17, -.30), (s * .50, -.13, -.62)], [(.022, .075)] * 5, 'cuir', W, 8, (0, 1, 0), carre=4)
        for k in (-1, 1): couture(p, [(s * (-.48 + k * .05), .58), (s * k * .05, 0), (s * (.48 + k * .05), -.60)], lambda x, z: -.168 - .035 * (1 - abs(z) / .62), r=.008, pas=.085)
    couture(p, [(-.545, -.60), (-.565, 0), (-.545, .52)], -.150); couture(p, [(.545, -.60), (.565, 0), (.545, .52)], -.150); couture(p, [(-.46 + .92 * k / 12, haut((-.46 + .92 * k / 12) * .94) + .03) for k in range(13)], -.150); couture(p, [(-.46, -.70), (.46, -.70)], -.150)
    anneau(p, (0, -.225, 0), .105, .020, 'laiton'); p.tube([(-.10, -.235, 0), (.10, -.235, 0)], .015, 'laiton', W, 8)
    for x, z in ((-.47, .52), (.47, .52), (-.47, -.6), (.47, -.6)): p.ellipsoide((x, -.16, z), (.026, .018, .026), 'laiton', W, 12, 6)
    tour_z(p, [(.055, -.55), (.075, -.62), (.110, -.95), (.128, -1.35), (.135, -1.40), (.128, -1.43)], 'fer', 24, (0, -.10, 0))
    for z in (-1.05, -1.25): p.ellipsoide((0, -.225, z), (.024, .016, .024), 'fer', W, 10, 6)
    tour_z(p, [(.120, -1.36), (.122, -1.8), (.128, -2.4), (.132, -2.9), (.140, -3.15), (.175, -3.34), (.185, -3.44), (.165, -3.55), (.09, -3.61)], 'bois', 28, (0, -.10, 0))
    return p, M, 1024, 1


def sifflet():
    p = Piece(); M = {'laiton': laiton(ech=2.4), 'noir': uni('noir', '#0b0906', .9), 'corde': corde()}
    tour_z(p, [(.05, -.86), (.17, -.85), (.215, -.80), (.225, -.74), (.205, -.70), (.225, -.66), (.205, -.62), (.205, -.28), (.222, -.25), (.222, -.19), (.205, -.16), (.205, .22), (.225, .26), (.225, .33), (.195, .36), (.150, .38), (.140, .44), (.150, .47), (.140, .50), (.128, .80), (.135, .86), (.150, .90), (.150, .96), (.12, .985)], 'laiton', 40)
    p.boite((0, -.185, .06), (.20, .08, .17), 'noir', W, None, .01); p.boite((0, -.205, -.035), (.23, .05, .022), 'laiton', W, None, .006)
    tour_z(p, [(.03, -.98), (.045, -.97), (.045, -.86)], 'laiton', 14); anneau(p, (0, 0, -1.13), .155, .026, 'laiton')
    return p, M, 1024, 1


def cordon():
    """Le cordon du sifflet : trois torons vrillés, le long d'une boucle qui pend jusqu'à la sacoche."""
    p = Piece(); M = {'corde': corde()}; ctrl = [(0, 0), (-.30, -.22), (-.38, -.55), (-.05, -.86), (.55, -.86), (1.00, -.52), (1.18, -.02), (1.55, .38), (1.66, .78), (1.50, 1.30), (1.12, 1.62), (.66, 1.55), (.46, 1.14), (.56, .62), (.34, .18), (.10, .02)]; P_ = [Vector((x, 0, z)) for x, z in ctrl]; pts = []
    for i in range(len(P_) - 1):
        a, b, c, d = P_[max(0, i - 1)], P_[i], P_[i + 1], P_[min(len(P_) - 1, i + 2)]
        for k in range(26): t = k / 26; pts.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    L = 0; brins = [[], [], []]
    for i, q in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); n = Vector((0, 1, 0)); b = t.cross(n); L += (q - pts[i - 1]).length if i else 0
        for k in range(3): a = L / .20 * 2 * math.pi + k * 2.0944; brins[k].append(q + (n * math.cos(a) + b * math.sin(a)) * .034)
    for l in brins: p.tube(l, .040, 'corde', W, 7, (0, 1, 0))
    return p, M, 512, 1


def sacoche():
    p = Piece(); M = {'cuir': cuir('cuir', '#8a5029', .95), 'laiton': laiton(ech=2), 'fil': corde('fil', '#dccda6')}
    def corps(c): q = c.copy(); f = 1 - max(abs(c.x) / 1.0, abs(c.z) / .84) ** 2; q.y -= .10 * max(0, f) * (c.y < 0); q += c.normalized() * bruit(c, 1.6, 3) * .05; return q
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=26, y_segments=22, size=.5); av = [Vector((v.co.x * 1.90, 0, v.co.y * 1.60)) for v in bm.verts]; fa = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
    bomb = lambda x, z: max(0, 1 - abs(x / .97) ** 5) * max(0, 1 - abs(z / .82) ** 5)
    p.ajouter([(q.x, -.10 - .24 * bomb(q.x, q.z) - .03 * bruit(q, 1.5), q.z) for q in av], fa, 'cuir', W); p.boite((0, .02, 0), (1.92, .28, 1.62), 'cuir', W, None, .06, 3)
    bas = lambda x: -.34 - .20 * (1 - (x / .98) ** 2); NX, NZ = 30, 22; ys = lambda x, z: -.15 - .25 * bomb(x, z) - .035 * bruit((x, 0, z), 1.6, 5) - .012 * bruit((x, 0, z), 5, 8)
    for e, sens in ((0, 1), (.045, -1)):
        v = [(-.985 + 1.97 * i / NX, ys(-.985 + 1.97 * i / NX, .84 + (bas(-.985 + 1.97 * i / NX) - .84) * j / NZ) + e, .84 + (bas(-.985 + 1.97 * i / NX) - .84) * j / NZ) for j in range(NZ + 1) for i in range(NX + 1)]; p.ajouter(v, [(j * (NX + 1) + i, j * (NX + 1) + i + 1, (j + 1) * (NX + 1) + i + 1, (j + 1) * (NX + 1) + i)[::sens] for j in range(NZ) for i in range(NX)], 'cuir', W)
    lis = [(-.985 + 1.97 * i / 30, bas(-.985 + 1.97 * i / 30)) for i in range(31)]; p.tube([(x, ys(x, z) + .02, z) for x, z in lis], (.032, .020), 'cuir', W, 8, (0, 1, 0)); p.tube([(-.985, -.10, .84), (0, -.13, .855), (.985, -.10, .84)], .05, 'cuir', W, 10)
    couture(p, [(x * .96, z + .085) for x, z in lis], lambda x, z: ys(x, z) - .006, pas=.080)
    for s in (1, -1): couture(p, [(s * .915, .76), (s * .915, -.26)], lambda x, z: ys(x, z) - .006, pas=.080)
    p.tube([(0, ys(0, .08) - .02, .10), (0, ys(0, -.2) - .035, -.2), (0, ys(0, -.45) - .045, -.46), (0, -.36, -.66)], [(.020, .085)] * 4, 'cuir', W, 8, (0, 1, 0), carre=4); p.boite((0, ys(0, .05) - .035, .10), (.26, .035, .13), 'cuir', W, None, .012)
    anneau(p, (0, ys(0, -.45) - .085, -.50), .155, .024, 'laiton'); p.tube([(-.15, ys(0, -.45) - .10, -.50), (.15, ys(0, -.45) - .10, -.50)], .017, 'laiton', W, 8)
    for x, z in ((-.80, .66), (.80, .66)): p.ellipsoide((x, ys(x, z) - .012, z), (.042, .028, .042), 'laiton', W, 16, 8)
    for x in (-.08, .08): p.ellipsoide((x, ys(0, .05) - .055, .10), (.020, .014, .020), 'laiton', W, 10, 6)
    return p, M, 1024, 1


def cadran(p, nb, textes, r, y, petits):
    for i in range(nb):
        a = 2 * math.pi * i / nb; g = i % petits == 0; r0, r1 = r * (.86 if g else .90), r * .95; e = .012 if g else .006; d = Vector((math.sin(a), 0, math.cos(a))); n = Vector((d.z, 0, -d.x)); p.ajouter([d * r0 - n * e + Vector((0, y, 0)), d * r0 + n * e + Vector((0, y, 0)), d * r1 + n * e + Vector((0, y, 0)), d * r1 - n * e + Vector((0, y, 0))], [(0, 1, 2, 3)], 'encre', W)
    for t, a, h, mat in textes: b = math.radians(a); lettre(p, t, math.sin(b) * r * .70, math.cos(b) * r * .70, h, mat, y)


def boussole():
    p = Piece(); M = {'laiton': laiton(ech=1.5), 'email': uni('email', '#ece4cf', .35, 0, .35), 'encre': uni('encre', '#1b150d', .6), 'bleu': uni('bleu', '#1f55a8', .35, .2), 'acier': uni('acier', '#c9c4b8', .25, .9)}
    tour(p, [(.80, .22), (.90, .20), (.93, .10), (.93, -.06), (.90, -.13), (.85, -.16), (.80, -.13), (.78, -.06)], 'laiton', 64, bouts=(True, False)); tour(p, [(.79, -.055), (0.01, -.056)], 'email', 64, bouts=(False, False))
    for i in range(72): a = 2 * math.pi * i / 72; p.boite((.935 * math.cos(a), .02, .935 * math.sin(a)), (.022, .14, .022), 'laiton', W, R('Y', -math.degrees(a)), 0)
    cadran(p, 72, [('N', 0, .30, 'bleu'), ('E', 90, .26, 'encre'), ('S', 180, .26, 'encre'), ('O', 270, .26, 'encre')], .78, -.060, 6)
    for r in (.34, .345): anneau(p, (0, -.058, 0), r, .003, 'encre', k=48, s=4)
    a = math.radians(32); d, n = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    for s, m in ((1, 'bleu'), (-1, 'acier')): o = Vector((0, -.10, 0)); p.ajouter([o + n * .055, o - n * .055, o + d * s * .60, o + Vector((0, -.022, 0))], [(0, 3, 2), (3, 1, 2), (0, 2, 1)], m, W)
    p.ellipsoide((0, -.12, 0), (.05, .03, .05), 'laiton', W, 16, 8); tour_z(p, [(.07, .90), (.09, .94), (.085, 1.02), (.10, 1.05), (.06, 1.08)], 'laiton', 20, (0, .03, 0)); anneau(p, (0, .03, 1.27), .21, .036, 'laiton')
    return p, M, 1024, 1


def montre():
    p = Piece(); M = {'acier': fer('acier', '#8d8a84', '#6a5a48', .74, .9, 1.4), 'email': uni('email', '#f1ead8', .3, 0, .22), 'encre': uni('encre', '#1b150d', .6)}
    tour(p, [(.84, .22), (.95, .19), (1.0, .08), (1.0, -.05), (.97, -.13), (.90, -.17), (.84, -.13), (.82, -.05)], 'acier', 72, bouts=(True, False)); tour(p, [(.83, -.045), (.01, -.046)], 'email', 72, bouts=(False, False))
    cadran(p, 100, [(str(k if k else 20), k * 18, .205, 'encre') for k in range(0, 20, 2)], .82, -.050, 5)
    tour_z(p, [(.09, .96), (.12, 1.0), (.10, 1.05), (.155, 1.08), (.165, 1.20), (.155, 1.24), (.08, 1.26)], 'acier', 24, (0, .03, 0)); anneau(p, (0, .03, 1.36), .24, .040, 'acier')
    return p, M, 1024, 1


def baionnette():
    p = Piece(); M = {'acier': fer('acier', '#6e6c68', '#7a5236', .66, 1.0, 1.6), 'laiton': laiton(ech=2), 'fer': fer('fer', '#2c2927', part=.60, ech=1.6)}
    p.tube([(0, 0, .35), (0, 0, 1.5), (0, 0, 2.5), (0, 0, 2.62)], [(.055, .055), (.045, .045), (.018, .018), (.003, .003)], 'acier', W, 16, (0, 1, 0), disp=lambda t, th: -.28 * abs(math.sin(2 * th)) ** .8, carre=1.4)
    tour_z(p, [(.10, .30), (.13, .31), (.13, .37), (.09, .39)], 'laiton', 20); p.boite((.10, 0, .335), (.42, .10, .065), 'laiton', W, None, .02); p.tube([(.30, 0, .335), (.36, 0, .42), (.34, 0, .50)], .03, 'laiton', W, 10)
    tour_z(p, [(.075, .30), (.095, .18), (.100, -.10), (.095, -.35), (.105, -.52), (.115, -.58), (.115, -.66), (.06, -.69)], 'laiton', 24)
    for z in (-.3, -.1, .1): p.tube([(math.cos(a) * .101, math.sin(a) * .101, z) for a in [2 * math.pi * k / 24 for k in range(25)]], .006, 'fer', W, 5, (0, 0, 1))
    c = Vector((.34, .05, .10)); p.tube([c + Vector((0, 0, -.62)), c + Vector((0, 0, .8)), c + Vector((0, 0, 2.0)), c + Vector((0, 0, 2.08))], [(.085, .085), (.072, .072), (.042, .042), (.02, .02)], 'fer', W, 18, (0, 1, 0)); tour_z(p, [(.095, -.66), (.105, -.62), (.105, -.50), (.09, -.47)], 'laiton', 20, tuple(c)); p.ellipsoide(c + Vector((0, 0, 2.10)), (.045, .045, .045), 'laiton', W, 12, 8)
    return p, M, 1024, 1


def casque():
    p = Piece(); M = {'tole': None, 'cuir': cuir('cuir', '#5a3318', 1.2), 'laiton': laiton(ech=2)}
    m = Matiere('tole'); u = m.plage(m.aretes(), .512, .565); e = m.plage(m.bruit(5, 9, .74), .60, .68); c = m.mel(m.plage(m.bruit(1.6, 6), .3, .7), srgb('#7d9ab8'), srgb('#5f7e9e')); c = m.mel(m.math('MULTIPLY', m.math('MAXIMUM', u, m.math('MULTIPLY', e, .85)), .85), c, srgb('#54483c')); c = m.mel(m.plage(m.bruit(2.2, 9, .7), .55, .76, 0, .5), c, srgb('#6b5a42'))
    M['tole'] = m.finir(c, m.plage(m.bruit(4, 5), .3, .7, .40, .62), m.math('ADD', m.bruit(1.3, 3), m.math('MULTIPLY', m.bruit(24, 4), .08)), .30, .10, 0.0)
    K = 64; ov = lambda rx, ry, z: [(rx * math.cos(2 * math.pi * j / K), ry * math.sin(2 * math.pi * j / K), z(2 * math.pi * j / K) if callable(z) else z) for j in range(K)]; dev = lambda k: (lambda a: -k * (.6 * max(0, -math.sin(a)) + max(0, math.sin(a))))
    p.anneaux([ov(.80, .96, .02), ov(.92, 1.16, dev(.10)), ov(1.06, 1.34, dev(.20)), ov(1.09, 1.375, dev(.21)), ov(1.09, 1.375, lambda a: .035 + dev(.21)(a)), ov(1.06, 1.34, lambda a: .05 + dev(.195)(a)), ov(.94, 1.17, lambda a: .07 + dev(.10)(a)), ov(.88, 1.07, .10), ov(.87, 1.055, .18), ov(.865, 1.045, .32), ov(.83, 1.0, .50), ov(.75, .91, .68), ov(.62, .76, .84), ov(.44, .55, .95), ov(.22, .28, 1.005), ov(.03, .04, 1.015)], 'tole', W, (False, True))
    pts, ray = [], []
    for i in range(33): a = math.radians(-66 + 132 * i / 32); pts.append((0, 1.02 * math.sin(a), .10 + .915 * math.cos(a) ** .92)); s = math.sin(math.pi * min(1, (i + .8) / 33.6)) ** .45; ray.append((.15 * s + .01, .105 * s + .01))
    p.tube(pts, ray, 'tole', W, 14, (0, 0, 1), carre=2.8); p.tube([(x, y, z + .13) for x, y, z in pts[3:-3]], .022, 'tole', W, 8, (1, 0, 0))
    p.ellipsoide((0, -1.045, .36), (.15, .05, .17), 'tole', W, 20, 12); p.ellipsoide((0, -1.03, .56), (.075, .05, .11), 'tole', W, 14, 10)
    for k in range(5): a = math.radians(-60 + 30 * k); p.tube([(math.sin(a) * .04, -1.05, .56 + math.cos(a) * .06), (math.sin(a) * .13, -1.02, .60 + math.cos(a) * .15)], [.018, .004], 'tole', W, 6)
    for s in (1, -1): p.ellipsoide((s * .885, .10, .17), (.02, .035, .035), 'laiton', W, 10, 6)
    p.tube([(-.93, .05, .02), (-1.02, -.10, -.22), (-.86, -.42, -.50), (-.40, -.74, -.62), (.10, -.80, -.60), (.60, -.62, -.48), (.95, -.22, -.24), (.93, .05, .02)], [(.018, .055)] * 8, 'cuir', W, 8, (0, 0, 1), carre=4); p.boite((.10, -.82, -.60), (.16, .04, .12), 'laiton', W, R('X', 12), .015)
    return p, M, 1024, 1


def barbeles():
    random.seed(7); p = Piece(); M = {'fer': fer('fer', '#4a4038', '#80492a', .44, .8, 2.2), 'corde': corde('corde', '#c2a468')}
    for k in range(11):
        ph, r0 = random.random() * 6.28, .86 + random.uniform(-.13, .13); pts = []
        for i in range(73): a = 2 * math.pi * i / 72; r = r0 + .035 * math.sin(3 * a + ph) + .02 * math.sin(7 * a + ph * 2); pts.append(Vector((r * math.cos(a), .12 * math.sin(2 * a + ph) + (k % 4 - 1.5) * .055, r * math.sin(a))))
        for s in (0, 1): p.tube([q + Vector((math.cos(i * 1.3 + s * math.pi) * .010, math.sin(i * 1.3 + s * math.pi) * .014, 0)) for i, q in enumerate(pts)], .013, 'fer', W, 5, bouts=(False, False))
        for i in range(k % 3, 72, 7):
            q = pts[i]; t = (pts[i + 1] - pts[i - 1]).normalized(); n = Vector((random.uniform(-1, 1), random.uniform(-1, .4), random.uniform(-1, 1))); n = (n - t * n.dot(t)).normalized(); b = t.cross(n); p.tube([q + n * .10 + t * .03, q + b * .022, q - n * .022 + t * .012, q - b * .022, q - n * .10 - t * .03], [.004, .011, .011, .011, .004], 'fer', W, 4)
    for a in (52, 172, 292):
        a = math.radians(a); c = Vector((.86 * math.cos(a), 0, .86 * math.sin(a))); d, t = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        for w in range(5): p.tube([c + t * (w - 2) * .055 + d * .20 * math.cos(b) + Vector((0, .19 * math.sin(b), 0)) for b in [2 * math.pi * i / 20 for i in range(21)]], .030, 'corde', W, 7, tuple(t), bouts=(False, False))
    return p, M, 1024, 1


def cisaille():
    p = Piece(); M = {'fer': fer('fer', '#26221f', '#6e4128', .56, 1.2, 1.5)}
    for s in (1, -1):
        y = -.045 * s; p.tube([(s * .16, y, -1.95), (s * .27, y, -1.6), (s * .30, y, -1.0), (s * .22, y, -.35), (s * .07, y, .12), (-s * .06, y, .32)], [(.055, .060), (.068, .075), (.066, .078), (.066, .085), (.070, .105), (.070, .12)], 'fer', W, 16, (0, 1, 0), disp=lambda t, th: .04 * bruit((math.cos(th), math.sin(th), t * 9), 1.2), carre=2.6)
        R_ = [[(-s * (.06 + a), y + b * .8, z) for a, b in ((-.02, -.07), (.17 * w, -.06), (.17 * w, .06), (-.02, .07))] for z, w in ((.30, 1.0), (.46, 1.35), (.62, 1.25), (.76, .85), (.86, .35))]; p.anneaux([[tuple(q) for q in r] for r in R_], 'fer', W)
        p.ellipsoide((s * .15, y, -1.98), (.07, .06, .07), 'fer', W, 12, 8)
    tour(p, [(.12, .12), (.13, .10), (.13, -.12), (.10, -.15), (.03, -.155)], 'fer', 24, (0, 0, .28))
    return p, M, 1024, 1


def plaque():
    """La pierre taillée de l'interface : bords éclatés, centre plat pour graver."""
    p = Piece(); M = {'roche': roche('roche', 'marble_rock_02', .30, .92), 'taille': roche('taille', 'grey_plaster_03', .11, 1.12)}; NX, NZ = 96, 40; LX, LZ = 3.6, 1.18; v, f, mats = [], [], []
    def bord(x, z):
        t = max(abs(x) / (LX / 2), 0); u = abs(z) / (LZ / 2); d = min((1 - t) * LX / 2, (1 - u) * LZ / 2); return d + .10 * bruit((x * 1.6, 0, z * 1.6), 1.7) + .05 * bruit((x * 5, 0, z * 5), 1.6)
    pos = {}
    for j in range(NZ + 1):
        for i in range(NX + 1):
            x, z = -LX / 2 - .06 + (LX + .12) * i / NX, -LZ / 2 - .06 + (LZ + .12) * j / NZ; b = bord(x, z)
            if b < -.015: continue
            plat = lisse(.10, .20, b); y = -.16 * lisse(-.03, .07, b) - (1 - plat) * (.10 * abs(bruit((x * 3.1, 1, z * 3.1), 1.8)) + .05 * bruit((x * 9, 1, z * 9), 1.4)) + plat * .02; pos[i, j] = len(v); v.append((x, y, z))
    for j in range(NZ):
        for i in range(NX):
            q = [pos.get(k) for k in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            if None not in q: x, z = v[q[0]][0], v[q[0]][2]; f.append(tuple(q)); mats.append('taille')
    ar0 = {}                                                  # on arrondit le contour, sinon il suit la grille en escalier
    for a in f:
        for k in range(4): e = (a[k], a[(k + 1) % 4]); ar0[e] = 1
    vois = {}
    for a, b in ar0:
        if (b, a) not in ar0: vois.setdefault(a, []).append(b); vois.setdefault(b, []).append(a)
    for _ in range(6): v2 = list(v); [v2.__setitem__(i, tuple(v[i][c] * .4 + .6 * sum(v[j][c] for j in n) / len(n) for c in range(3))) for i, n in vois.items()]; v = v2
    n = p.ajouter(v, f, 'roche', W); p.m = mats; ar = {}
    for a in f:
        for k in range(4): e = (a[k], a[(k + 1) % 4]); ar[e] = ar.get(e, 0) + 1
    libres = [e for e in ar if (e[1], e[0]) not in ar]; dos = {}
    for a, b in libres:
        for q in (a, b):
            if q not in dos: x, y, z = v[q]; dos[q] = len(p.v); p.v.append((x * .985, .10, z * .97)); p.w.append(W)
        p.f.append((b, a, dos[a], dos[b])); p.m.append('roche')
    return p, M, 1024, 1


def eclat(k):
    random.seed(100 + k); p = Piece(); M = {'roche': roche('roche', 'marble_rock_01' if k % 2 else 'marble_rock_02', .36, .95)}; bm = bmesh.new(); L = random.uniform(.9, 1.5); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * L, v.co.y * random.uniform(.5, .7), v.co.z * random.uniform(.55, .85)))
    for _ in range(13):                                       # on taille le bloc à grands plans, comme une vraie cassure
        n = Vector((random.gauss(0, 1), random.gauss(0, .8), random.gauss(0, 1))).normalized(); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * random.uniform(.24, .42), plane_no=n, clear_outer=True); e = [x for x in bm.edges if x.is_boundary]
        if e: bmesh.ops.contextual_create(bm, geom=e)
    bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=3, use_grid_fill=True)
    for v in bm.verts: v.co += Vector((bruit(v.co, 3.1, k), bruit(v.co, 3.1, k + 1), bruit(v.co, 3.1, k + 2))) * .030 + Vector((bruit(v.co, 9, k), bruit(v.co, 9, k + 1), bruit(v.co, 9, k + 2))) * .010
    bm.verts.index_update(); p.ajouter([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], 'roche', W); bm.free(); return p, M, 512, 1


OBJETS = {f.__name__: f for f in (pioche, pelle, sifflet, cordon, sacoche, boussole, montre, baionnette, casque, barbeles, cisaille, plaque)}; OBJETS.update({f'eclat{k}': (lambda k=k: eclat(k)) for k in range(6)})
for nom in noms:
    vider(); lettre.f = None; p, M, taille, ratio = OBJETS[nom](); ob = p.objet(nom, M, angle=34 if nom.startswith('eclat') else 80 if nom == 'plaque' else 42)
    if voir: apercu(os.path.join(sortie, f'apercu-{nom}.png'), (0, 0, -.9 if nom == 'pelle' else 0), {'pioche': 17, 'pelle': 9, 'plaque': 7}.get(nom, 6.2), ((8, 6), (40, 25)), 420, 50, 32, 4.5); print(nom, 'triangles', sum(len(f.vertices) - 2 for f in ob.data.polygons)); continue
    deplier(ob, .003, 82 if nom == 'plaque' else 62); c = cuire(ob, taille, sortie, 64); me = cuire_entree(ob, taille, 'Metallic')[..., :1]; ao = np.clip(c['ao'][..., :1], 0, 1)
    enregistrer(np.clip(c['couleur'][..., :3] * (.55 + .45 * ao), 0, 1), os.path.join(sortie, f'{nom}_couleur.png')); enregistrer(c['normale'][..., :3], os.path.join(sortie, f'{nom}_normale.png')); enregistrer(np.concatenate([ao, c['rugosite'][..., 1:2], me], 2), os.path.join(sortie, f'{nom}_arm.png'))
    d = exporter(ob); d['groupes'] = []; json.dump(d, open(os.path.join(sortie, f'{nom}.json'), 'w')); print(nom, d['n'], d['t'], flush=True)
