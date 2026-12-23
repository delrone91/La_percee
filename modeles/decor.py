"""Le décor des tranchées. Matières répétées (UV en mètres) et ombrage cuit dans les couleurs des sommets.

blender -b -P decor.py -- <dossier de sortie> [apercu]"""
import os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from outils import *

sortie = args()[0]
vider(); random.seed(1916)

# matière -> (texture, taille en mètres) : les mêmes que dans src/affichage/decor.js
TAILLES = {'toile': ('hessian_230', .55), 'planche': ('weathered_planks', 1.5), 'bois': ('brown_planks_03', 1.2), 'brique': ('broken_brick_wall', 2.6), 'ecorce': ('bark_brown_01', 1.1), 'rouille': ('rusty_metal_02', .7), 'terre': ('brown_mud_03', 2.4), 'roche': ('rock_face', 1.6)}
M = {}
for k, (t, m) in TAILLES.items():
    x = Matiere(k); uv = x.noeud('ShaderNodeTexCoord').outputs['UV']
    im = x.noeud('ShaderNodeTexImage', {'Vector': uv}, image=image(t + '_d')); no = x.noeud('ShaderNodeTexImage', {'Vector': uv}, image=image(t + '_n', True))
    x.brancher(im.outputs[0], x.bsdf.inputs['Base Color']); x.brancher(.9, x.bsdf.inputs['Roughness'])
    x.brancher(x.noeud('ShaderNodeNormalMap', {'Color': no.outputs[0]}).outputs[0], x.bsdf.inputs['Normal']); M[k] = x.mat
W = {0: 1}
R = lambda ax, a: Matrix.Rotation(math.radians(a), 3, ax)
objets = {}


def fin(nom, p, angle=40, sens=None):
    """Maillage + UV par boîte, à l'échelle de chaque matière. sens='long' : fil du bois le long de la pièce."""
    ob = p.objet(nom, {k: M[k] for k in dict.fromkeys(p.m)}, angle=angle); me = ob.data
    uv = me.uv_layers.new(name='uv').data; noms = [m.name for m in me.materials]
    for f in me.polygons:
        t = TAILLES[noms[f.material_index]][1]; n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
        for li in f.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[a]
            uv[li].uv = (u / t, v / t)
    me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color_index = 0; me.color_attributes.render_color_index = 0
    objets[nom] = ob; return ob


# ---------------------------------------------------------------- sacs de sable
def sac(p, c, rot, g, k=12, l=7, t=(.31, .17, .105)):
    c = Vector(c)
    def d(n, q):
        x = q.x / t[0]; q.y *= 1 - .18 * abs(x) ** 3; q.z = q.z * (1 - .28 * abs(x) ** 4)
        q.z = max(q.z, -t[2] * .74) if q.z < 0 else min(q.z, t[2] * .86)
        return rot @ (q * (1 + .13 * bruit(n * 1.6 + Vector((g, g, g)), 1.4)))
    rings = []
    for i in range(l + 1):                       # pôles aux bouts du sac
        a = math.radians(-90 + 180 * i / l); x = math.sin(a); r = math.cos(a) ** .55 if abs(math.cos(a)) > 1e-6 else 0
        rings.append([c + d(Vector((x, math.cos(b) * r, math.sin(b) * r)), Vector((x * t[0], math.cos(b) * r * t[1], math.sin(b) * r * t[2]))) for b in [2 * math.pi * j / k for j in range(k)]])
    p.anneaux(rings, 'toile', W, (False, False))

for v in range(3):                               # parapet de 2 m : deux ou trois rangs croisés
    p = Piece()
    for rang in range(3):
        n = 4 if rang % 2 == 0 else 3
        for i in range(n):
            if rang == 2 and random.random() < .45: continue
            x = -1 + (i + .5) * 2 / n if n == 4 else -.75 + i * .75
            sac(p, (x + random.uniform(-.04, .04), random.uniform(-.05, .05) + rang * .03, .07 + rang * .155), R('Z', random.uniform(-9, 9)) @ R('X', random.uniform(-7, 7)), v * 20 + rang * 5 + i, 10, 6, (.29, .185, .112))
    fin(f'parapet{v}', p, 60)
p = Piece(); sac(p, (0, 0, .08), R('Z', 0), 3, 14, 9); fin('sac', p, 60)

# ---------------------------------------------------------------- bois des tranchées
p = Piece()                                       # caillebotis
for y in (-.22, .22): p.boite((0, y, .035), (2.0, .055, .07), 'bois', W, None, 0)
for i in range(10): p.boite((-.9 + i * .2 + random.uniform(-.012, .012), 0, .085), (.115, .62 + random.uniform(-.03, .03), .026), 'bois', W, R('Z', random.uniform(-3, 3)) @ R('X', random.uniform(-1.5, 1.5)), .005, 1)
fin('caillebotis', p)
for v in range(2):                                # coffrage : planches et piquets
    p = Piece()
    for i in range(7):
        if random.random() < .10: continue
        l = 2.02 - (random.random() < .25) * .5; p.boite((random.uniform(-.02, .02) + (l - 2.02) / 2, random.uniform(0, .02), .13 + i * .232), (l, .032, .215), 'planche', W, R('Y', random.uniform(-1, 1)) @ R('X', random.uniform(-2, 2)), .006, 1)
    for x in (-.72, .70): p.tube([(x, -.05, -.05), (x + random.uniform(-.03, .03), -.05, 1.0), (x + random.uniform(-.04, .04), -.045, 1.92 + random.uniform(-.1, .1))], [.052, .048, .042], 'ecorce', W, 7)
    fin(f'coffrage{v}', p)
p = Piece()                                       # échelle d'assaut
for x in (-.23, .23): p.tube([(x, 0, 0), (x * .94, 0, 2.6)], [.032, .028], 'bois', W, 6)
for i in range(8): p.tube([(-.26, -.02, .25 + i * .3), (.26, -.02, .25 + i * .3)], .02, 'bois', W, 6)
fin('echelle', p)

# ---------------------------------------------------------------- barbelés : 4,9 m, dans l'axe X
for v in range(2):
    p = Piece()
    for x in (-1.9, 0, 1.9):                      # chevalets en X
        for s in (1, -1): p.tube([(x + random.uniform(-.05, .05), -s * .50, -.12), (x + random.uniform(-.06, .06), s * .46, .98)], [.042, .034], 'ecorce', W, 6)
    p.tube([(-2.5, 0, .42), (0, .02, .45), (2.5, 0, .42)], .03, 'ecorce', W, 6)
    for b in range(3):                            # rouleaux de fil
        ph, r0, cy, cz, n = random.random() * 6, .36 + .08 * b, (-.28, .28, 0)[b], (.36, .38, .66)[b], 58; pts = []
        for i in range(n):
            t = i / (n - 1); a = ph + t * 2 * math.pi * 7.3; r = r0 * (1 + .22 * bruit((t * 9, b + v * 4, 0), 1)); pts.append((-2.55 + 5.1 * t + .10 * math.sin(a * .7), cy + r * math.cos(a), max(.02, cz + r * .85 * math.sin(a))))
        p.tube(pts, .0095, 'rouille', W, 3)
        for i in range(3, n - 2, 3):              # picots
            q = Vector(pts[i]); d = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1))).normalized() * .055; p.ajouter([q - d, q + d, q + Vector((0, 0, .014))], [(0, 1, 2)], 'rouille', W)
    fin(f'barbele{v}', p, 70)

# ---------------------------------------------------------------- arbres brisés
def branche(p, q, d, l, r, niveau):
    n = 6 if niveau == 0 else 4; pts, ray = [], []; q = Vector(q); d = Vector(d).normalized(); a = q.copy(); dd = d.copy(); fils = []
    for i in range(n + 1):
        t = i / n; pts.append(a.copy()); ray.append(r * (1 - .62 * t) * (1.35 if niveau == 0 and i == 0 else 1)); dd = (dd + Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-.3, .5))) * (.10 if niveau == 0 else .24)).normalized(); a = a + dd * l / n
        if t > .42 and niveau < 2 and random.random() < (.75 if niveau == 0 else .5): fils.append((pts[-1], dd.copy(), ray[-1]))
    p.tube(pts, ray, 'ecorce', W, 9 if niveau == 0 else 5, disp=lambda t, th: .14 * bruit((math.cos(th) * 2, math.sin(th) * 2, t * 5 + r * 90), 1))
    f, ax = pts[-1], (pts[-1] - pts[-2]).normalized()
    for _ in range(5 if niveau == 0 else 2):       # éclats au bout cassé
        e = Vector((random.uniform(-1, 1), random.uniform(-1, 1), 0)) * ray[-1] * .6; p.tube([f + e * .8 - ax * .1, f + e + ax * random.uniform(.18, .65) * (1 if niveau == 0 else .35)], [ray[-1] * .38, .004], 'bois', W, 4)
    for q2, d2, r2 in fils:
        a = random.random() * 6.28; c = Vector((math.cos(a), math.sin(a), random.uniform(.15, .75))); branche(p, q2, (d2 * .35 + c), l * random.uniform(.22, .48), r2 * .5, niveau + 1)
for v, (h, r, inc) in enumerate(((7.2, .23, .04), (5.0, .27, .10), (8.4, .21, .02), (2.3, .30, .06), (6.0, .19, .22))):
    p = Piece(); branche(p, (0, 0, -.25), (inc, inc * .4, 1), h, r, 0)
    for k in range(5): a = k * 1.256 + v; p.tube([(math.cos(a) * r * .5, math.sin(a) * r * .5, .28), (math.cos(a) * r * 1.5, math.sin(a) * r * 1.5, .03), (math.cos(a) * r * 2.5, math.sin(a) * r * 2.5, -.12)], [r * .42, r * .30, r * .10], 'ecorce', W, 6)
    fin(f'arbre{v}', p, 60)

# ---------------------------------------------------------------- la ferme en ruine (repère : centre de la ferme, x est, y nord)
U = .36; X, Y = 24 * U, 16 * U; EP = .40; CB, CH = .30, .16
p = Piece()
def mur(a, b, haut, trous=(), graine=0, ep=EP):
    a, b = Vector((*a, 0)), Vector((*b, 0)); L = (b - a).length; d = (b - a) / L; nrm = Vector((-d.y, d.x, 0)); nx = max(1, round(L / CB)); hs = []
    for i in range(nx):
        x = (i + .5) * CB; h = haut(x / L) + bruit((x * .8, graine, 0), 1.0) * 1.3 + bruit((x * 3.1, graine, 5), 1.0) * .45; hs.append(max(2, int(h / CH)))
    plein = lambda i, k: 0 <= i < nx and -2 <= k < hs[i] and not any(x0 < (i + .5) * CB < x1 and z0 < (k + .5) * CH < z1 for x0, x1, z0, z1 in trous)
    P = lambda i, k, s: a + d * (i * L / nx) + nrm * s * ep / 2 + Vector((0, 0, k * CH))
    v, f, idx = [], [], {}
    def s(i, k, c):
        if (i, k, c) not in idx: idx[i, k, c] = len(v); q = P(i, k, c); v.append(q + Vector((bruit(q, 2.3, 1), bruit(q, 2.3, 2), bruit(q, 2.3, 3))) * .05)
        return idx[i, k, c]
    for i in range(nx):
        for k in range(-2, 40):
            if not plein(i, k): continue
            f += [(s(i, k, 1), s(i, k + 1, 1), s(i + 1, k + 1, 1), s(i + 1, k, 1)), (s(i, k, -1), s(i + 1, k, -1), s(i + 1, k + 1, -1), s(i, k + 1, -1))]
            if not plein(i, k + 1): f.append((s(i, k + 1, 1), s(i, k + 1, -1), s(i + 1, k + 1, -1), s(i + 1, k + 1, 1)))
            if not plein(i, k - 1): f.append((s(i, k, 1), s(i + 1, k, 1), s(i + 1, k, -1), s(i, k, -1)))
            if not plein(i - 1, k): f.append((s(i, k, 1), s(i, k, -1), s(i, k + 1, -1), s(i, k + 1, 1)))
            if not plein(i + 1, k): f.append((s(i + 1, k, 1), s(i + 1, k + 1, 1), s(i + 1, k + 1, -1), s(i + 1, k, -1)))
    p.ajouter(v, f, 'brique', W)
fen = lambda x: (x - .5, x + .5, .95, 2.25)
mur((-X, Y), (-X + 17 * U, Y), lambda t: 4.6 - 3.4 * t, (fen(2.2),), 1)
mur((-X + 28 * U, Y), (X, Y), lambda t: 1.0 + 3.6 * t ** 1.4, (fen(5.6),), 2)
mur((X, Y), (X, -Y), lambda t: 5.6 - 2.2 * abs(t - .45) * 2 if t < .62 else 2.4 - 1.5 * t, (fen(2.6), fen(6.2)), 3)
mur((X, -Y), (X - 20 * U, -Y), lambda t: 1.6 - .5 * t + 1.2 * (t > .8), (), 4)
mur((-X + 18 * U, -Y), (-X, -Y), lambda t: 1.2 + 2.6 * t, (fen(3.6),), 5)
mur((-X, -Y), (-X, Y), lambda t: 3.2 + 3.4 * math.exp(-((t - .55) / .22) ** 2), (fen(2.4), fen(8.4)), 6)
mur((-X + 30 * U, Y), (-X + 30 * U, Y - 13 * U), lambda t: 3.0 - 2.1 * t, (), 7, .28)
mur((X - 1.3, .9), (X - 1.3, -.5), lambda t: 6.6, (), 8, .9)                       # souche de cheminée
for i in range(420):                                                               # briques tombées
    b = random.choice(((-X, Y), (X, Y), (X, -Y), (-X, -Y))); t = random.random(); s = random.choice((0, 1))
    c = Vector((b[0] * (1 if s else random.uniform(-1, 1)), b[1] * (random.uniform(-1, 1) if s else 1), 0)) + Vector((random.gauss(0, .85), random.gauss(0, .85), 0)); c.z = .03 + max(0, .30 - .22 * abs(random.gauss(0, 1)))
    p.boite(c, (.23, .11, .07), 'brique', W, Matrix.Rotation(random.random() * 6.28, 3, 'Z') @ Matrix.Rotation(random.gauss(0, .5), 3, 'X') @ Matrix.Rotation(random.gauss(0, .4), 3, 'Y'), 0)
for x, y, r, h in ((-X + 1.2, Y - 1.0, 1.7, .7), (X - 1.5, -Y + 1.2, 1.9, .8), (-X + 8, Y + .3, 1.5, .45), (X - 5.5, -Y - .4, 1.4, .4), (1.0, 1.4, 1.6, .4)):   # éboulis
    p.ellipsoide((x, y, -.05), (r, r * .8, h), 'brique', W, 14, 8, lambda d, q: q * (1 + .35 * bruit(q, 1.7, 3)), bas=0)
for a, b, r in (((-X + .3, Y - .3, 3.0), (-X + 5.6, 1.0, .15), .12), ((X - .4, Y - .5, 3.6), (X - 4.6, .2, .12), .12), ((X - .3, -1.4, 3.8), (X - 5.2, -2.6, .15), .11), ((-X + .2, 1.0, 4.2), (-X + 4.2, -1.8, .15), .12), ((X - .4, 1.9, 4.6), (-X + 30 * U, 2.2, 2.5), .11), ((-1.6, -1.8, .14), (2.6, -.6, .22), .10), ((-X - 1.6, -2.2, .1), (-X + .1, -.6, 1.7), .09)):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); p.tube([a, a.lerp(b, .5) + Vector((0, 0, -.06)), b], r, 'planche', W, 4, (0, .3, 1))   # poutres
for i in range(16):                                                                # voliges et lattes
    c = Vector((random.uniform(-X + 1, X - 1), random.uniform(-Y + .8, Y - .8), random.uniform(.05, .22))); p.boite(c, (random.uniform(.9, 2.2), .15, .025), 'bois', W, R('Z', random.uniform(0, 180)) @ R('Y', random.gauss(0, 7)), 0)
fin('ferme', p, 34)

# ---------------------------------------------------------------- poste de commandement (entrée vers -Y)
p = Piece()
for s in (1, -1):
    for i in range(5): p.tube([(s * 2.3, -1.2 + .0, .16 + i * .30), (s * 2.3, 2.4, .16 + i * .30)], .15, 'ecorce', W, 8, (0, 0, 1))
    for i in range(5): p.tube([(s * .62, -1.25, .16 + i * .30), (s * 2.45, -1.25, .16 + i * .30)], .15, 'ecorce', W, 8, (0, 0, 1))
for i in range(5): p.tube([(-2.4, 2.4, .16 + i * .30), (2.4, 2.4, .16 + i * .30)], .15, 'ecorce', W, 8, (0, 0, 1))
for i in range(13): p.tube([(-2.8 + random.uniform(-.1, .1), -1.45 + i * .33, 1.70), (2.8 + random.uniform(-.1, .1), -1.45 + i * .33, 1.70)], .165, 'ecorce', W, 8, (0, 0, 1))
p.boite((0, .5, 1.90), (5.3, 3.9, .16), 'planche', W, None, .02, 1)
p.ellipsoide((0, .55, 1.90), (2.75, 2.1, .85), 'terre', W, 24, 10, lambda d, q: q * (1 + .16 * bruit(q, 1.1, 3)), bas=0)
for x in (-.62, .62): p.boite((x, -1.42, .8), (.16, .16, 1.62), 'planche', W, None, .01, 1)
p.boite((0, -1.42, 1.58), (1.55, .18, .18), 'planche', W, None, .01, 1); p.boite((0, -1.1, .78), (1.1, .05, 1.5), 'rouille', W, None, 0)
g = 0
for x in [-2.5 + i * .55 for i in range(10)]:
    for rang in range(2): g += 1; sac(p, (x + rang * .26, -1.62 + rang * .05, 1.95 + rang * .16), R('Z', random.uniform(-10, 10)), g, 10, 6)
for s in (1, -1):
    for y in range(6):
        for rang in range(5 - y // 2): g += 1; sac(p, (s * (2.78 - rang * .03), -1.5 + y * .58 + (rang % 2) * .28, .08 + rang * .17), R('Z', 90 + random.uniform(-9, 9)), g, 9, 5)
    for i in range(3):
        for rang in range(4 - i): g += 1; sac(p, (s * (1.15 + (rang % 2) * .2), -1.75 - i * .55, .08 + rang * .17), R('Z', 90 + random.uniform(-10, 10)), g, 9, 5)
p.boite((1.95, -2.2, .22), (.75, .5, .42), 'planche', W, R('Z', 14), .012, 1); p.boite((1.85, -2.15, .60), (.65, .45, .34), 'bois', W, R('Z', -9), .012, 1)
p.tube([(-1.4, .2, 2.6), (-1.4, .2, 3.5)], .055, 'rouille', W, 8)
fin('poste', p, 45)
p = Piece(); p.tube([(0, 0, -.4), (0, 0, 2.4), (.02, 0, 5.2)], [.055, .05, .035], 'bois', W, 8); p.ellipsoide((.02, 0, 5.25), (.07, .07, .07), 'rouille', W, 8, 6); fin('mat', p)

# ---------------------------------------------------------------- débris
for v in range(3):
    p = Piece(); p.ellipsoide((0, 0, .02), (.34 + .1 * v, .26, .2), 'roche', W, 10, 7, lambda d, q, v=v: q * (1 + .5 * bruit(d, 1.7, v * 9 + 1))); fin(f'rocher{v}', p, 28)
p = Piece()
p.boite((0, 0, .17), (.62, .40, .32), 'planche', W, None, .01, 1)
for x in (-.24, .24): p.boite((x, 0, .17), (.05, .43, .35), 'bois', W, None, 0)
fin('caisse', p)
p = Piece()                                       # roue de charrette brisée
for i in range(20):
    a0, a1 = (2 * math.pi * k / 24 for k in (i, i + 1)); p.tube([(math.cos(a0) * .62, math.sin(a0) * .62, .08), (math.cos(a1) * .62, math.sin(a1) * .62, .08)], [(.05, .035)] * 2, 'planche', W, 5)
for i in range(9): a = i * .6981; p.tube([(math.cos(a) * .1, math.sin(a) * .1, .09), (math.cos(a) * .6, math.sin(a) * .6, .08)], .026, 'bois', W, 5)
p.tube([(0, 0, -.02), (0, 0, .22)], .11, 'planche', W, 9); fin('roue', p)
p = Piece()                                       # douilles d'obus
for i in range(7): a = random.random() * 6.28; c = Vector((random.gauss(0, .3), random.gauss(0, .3), .05)); d = Vector((math.cos(a), math.sin(a), 0)) * .17; p.tube([c - d, c + d * .9, c + d], [.047, .045, .04], 'rouille', W, 8)
fin('douilles', p)

p = Piece()                                       # pelle-bêche : poignée à l'origine, fer vers -Z
p.tube([(0, 0, .02), (0, 0, -.45), (0, .01, -.80)], [.017, .016, .018], 'bois', W, 8); p.tube([(-.06, 0, .03), (.06, 0, .03)], .015, 'bois', W, 7)
p.anneaux([[(x * r, y, z) for x, y in ((-1, .018), (-.4, .0), (.4, .0), (1, .018), (.4, .012), (-.4, .012))] for z, r in ((-.76, .055), (-.80, .095), (-.92, .10), (-1.02, .075), (-1.08, .012))], 'rouille', W)
fin('pelle', p)

# ---------------------------------------------------------------- ombrage, export
sol = bpy.data.objects.new('sol', bpy.data.meshes.new('sol')); sol.data.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)]); bpy.context.collection.objects.link(sol)
s = cycles(24); s.render.bake.target = 'VERTEX_COLORS'; s.world = bpy.data.worlds.new('w'); s.world.light_settings.distance = 1.5; total = 0; res = {}
for o in objets.values(): o.hide_render = True
for nom, ob in objets.items():
    ob.hide_render = False; sol.hide_render = nom in ('mat', 'pelle'); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO'); ob.hide_render = True
    res[nom] = exporter(ob, None, True); total += res[nom]['t']; print(nom, res[nom]['n'], res[nom]['t'], [g['mat'] for g in res[nom]['groupes']])
json.dump(res, open(os.path.join(sortie, 'decor.json'), 'w')); print('total', total)

if 'apercu' in args():
    place = {'parapet0': (-7, -3), 'parapet1': (-4.6, -3), 'caillebotis': (-2, -3.4), 'coffrage0': (.5, -3), 'coffrage1': (2.8, -3), 'echelle': (4.6, -3), 'barbele0': (8, -3), 'arbre0': (-12, 6), 'arbre1': (-9, 7), 'arbre2': (12, 9), 'arbre3': (-6, 0), 'arbre4': (15, 6), 'ferme': (0, 9), 'poste': (14, 0), 'caisse': (-9, -3), 'roue': (-10.4, -3), 'rocher0': (6, -5), 'rocher1': (7, -5), 'douilles': (-11, -4), 'mat': (10, 2)}
    for nom, ob in objets.items():
        if nom in place: ob.location = (*place[nom], 0); ob.hide_render = False
    sol.hide_render = False; sol.data.materials.append(M['terre']); u = sol.data.uv_layers.new(name='uv').data
    for i, c in enumerate(((0, 0), (50, 0), (50, 50), (0, 50))): u[i].uv = c
    apercu(os.path.join(sortie, 'apercu-decor.png'), (0, 2.5, .8), 27, ((0, 24), (-25, 40)), 900, 42, 40)
