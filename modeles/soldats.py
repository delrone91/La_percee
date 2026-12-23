"""Le poilu et le soldat allemand : modèle, squelette, textures cuites et trois niveaux de détail.

blender -b -P soldats.py -- poilu|allemand <dossier de sortie> [apercu]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from outils import *

OS = ['bassin', 'torse', 'tete', 'brasG', 'avbG', 'brasD', 'avbD', 'cuisseG', 'jambeG', 'piedG', 'cuisseD', 'jambeD', 'piedD', 'fusil']
BA, TO, TE, BG, AG, BD, AD, CG, JG, PG, CD, JD, PD, FU = range(14)

qui, sortie = args()[:2]
poilu = qui == 'poilu'
vider()


# ---------------------------------------------------------------- matières
def drap(nom, clair, sombre, boue=.55, trame=9, usure=.10):
    m = Matiere(nom)
    c = m.mel(m.plage(m.bruit(5), .3, .7), srgb(sombre), srgb(clair))
    c = m.mel(m.plage(m.bruit(38, 6), .35, .75, 0, .35), c, m.mel(.5, c, (0.02, .02, .02, 1)))
    c = m.mel(m.math('MULTIPLY', m.plage(m.aretes(), .505, .56), usure), c, srgb('#c9cdca'))
    sale = m.math('MULTIPLY', m.plage(m.hauteur(), boue + .28, boue - .2), m.plage(m.bruit(11, 8, .65), .36, .56))
    c = m.mel(m.math('MULTIPLY', sale, .85), c, m.tex('brown_mud_03_d', 2.5))
    r = m.math('ADD', m.math('MULTIPLY', m.gris(m.tex('caban_h', trame, True)), .6), m.math('MULTIPLY', m.bruit(17, 5), 1.4))
    return m.finir(c, .93, r, .55, .006)


def cuir(nom, teinte, rug=.55):
    m = Matiere(nom); g = m.gris(m.tex('brown_leather_h', 5, True))
    c = m.mel(m.plage(m.bruit(14, 5), .3, .7), srgb(teinte), m.mel(.55, srgb(teinte), (0, 0, 0, 1)))
    c = m.mel(m.plage(m.aretes(), .52, .62, 0, .28), c, srgb('#8a6a48'))
    return m.finir(c, m.plage(m.bruit(20), .3, .7, rug - .12, rug + .15), g, .35, .003)


def cuir_boueux(nom, teinte, z=.13):
    m = Matiere(nom); g = m.bruit(24, 6)
    c = m.mel(m.plage(m.bruit(14, 5), .3, .7), srgb(teinte), m.mel(.5, srgb(teinte), (0, 0, 0, 1)))
    s = m.math('MULTIPLY', m.plage(m.hauteur(), z + .16, z - .1), m.plage(m.bruit(16, 8, .7), .3, .5))
    c = m.mel(m.math('MULTIPLY', s, .92), c, m.tex('brown_mud_03_d', 3))
    return m.finir(c, m.mel(s, (.5,) * 3 + (1,), (.92,) * 3 + (1,)), g, .5, .006)


def toile(nom, teinte, ech=7):
    m = Matiere(nom); t = m.tex('hessian_230_d', ech)
    c = m.mel(.72, srgb(teinte), m.mel(1, srgb(teinte), t, 'MULTIPLY')); c = m.mel(m.plage(m.bruit(9, 6), .45, .75, 0, .5), c, m.mel(.7, c, (.02, .015, .01, 1)))
    return m.finir(c, .95, m.gris(m.tex('hessian_230_h', ech, True)), .5, .004)


def metal(nom, teinte, peint=True, rug=.5):
    m = Matiere(nom); u = m.plage(m.aretes(), .52, .62); e = m.plage(m.bruit(45, 6, .7), .62, .7)
    c = m.mel(m.plage(m.bruit(8, 5), .3, .7), srgb(teinte), m.mel(.3, srgb(teinte), (0.03, .03, .03, 1)))
    c = m.mel(m.math('MULTIPLY', m.math('MAXIMUM', u, m.math('MULTIPLY', e, .7)), .75 if peint else .35), c, srgb('#6f6a62' if peint else '#c8c4ba'))
    c = m.mel(m.plage(m.bruit(6, 8, .7), .56, .74, 0, .55), c, srgb('#5b4a37'))
    return m.finir(c, m.plage(m.bruit(18, 5), .3, .7, rug - .1, rug + .15), m.bruit(60, 3), .12, .002, 0.0 if peint else .85)


def bois(nom, teinte):
    m = Matiere(nom)
    f = m.noeud('ShaderNodeTexNoise', {'Vector': m.noeud('ShaderNodeMapping', {'Vector': m.co, 'Scale': (60, 5, 60)}).outputs[0], 'Scale': 1.0, 'Detail': 6}).outputs[0]
    c = m.mel(m.plage(f, .3, .7), srgb(teinte), m.mel(.65, srgb(teinte), (.01, .005, 0, 1)))
    return m.finir(c, .5, f, .25, .002)


def peau():
    m = Matiere('peau'); z = m.hauteur()
    c = m.mel(m.plage(m.bruit(22, 5), .35, .7), srgb('#d0a184'), srgb('#b27c60'))
    c = m.mel(m.plage(m.bruit(9, 6, .7), .5, .75, 0, .6), c, srgb('#6a4c38'))
    return m.finir(c, .6, m.bruit(60, 5), .2, .002)


if poilu:
    M = {'drap': drap('drap', '#8fa6bb', '#64809c'), 'pantalon': drap('pantalon', '#8095aa', '#58708a', .6), 'bande': drap('bande', '#7d92a6', '#566c84', .42, 12),
         'casque': metal('casque', '#6f8ba6'), 'cuir': cuir('cuir', '#54331b'), 'chaussure': cuir_boueux('chaussure', '#3a2416'),
         'toile': toile('toile', '#a08c62'), 'sac': toile('sac', '#6b573f'), 'couverture': drap('couverture', '#84745a', '#5d4f3a', -1),
         'gamelle': metal('gamelle', '#8d8f8c', False, .42), 'acier': metal('acier', '#3c3e41', False, .35), 'bois': bois('bois', '#7a4b28'), 'peau': peau(), 'poil': drap('poil', '#4a3322', '#2c1d12', -1, usure=0)}
else:
    M = {'drap': drap('drap', '#7f8870', '#586350'), 'pantalon': drap('pantalon', '#767d6e', '#505a50', .5), 'bande': cuir_boueux('bande', '#33271d', .2),
         'casque': metal('casque', '#5d6650'), 'cuir': cuir('cuir', '#3e2a1b'), 'chaussure': cuir_boueux('chaussure', '#2c2018'),
         'toile': toile('toile', '#8f8765'), 'sac': drap('sac', '#8a6a4c', '#4a3322', -1), 'couverture': drap('couverture', '#6d6a55', '#4a4838', -1),
         'gamelle': metal('gamelle', '#59604e', True, .5), 'acier': metal('acier', '#3a3c3f', False, .35), 'bois': bois('bois', '#8a5a33'), 'peau': peau(), 'poil': drap('poil', '#6b4c2c', '#3d2a18', -1, usure=0)}

p = Piece()


def plis(amp, f=16, g=0):
    return lambda q: bruit(q, f, g) * amp


# ---------------------------------------------------------------- manteau ou vareuse
K = 40
if poilu:
    PROFIL = [(1.495, .062, .066, .012), (1.475, .078, .078, .01), (1.455, .108, .09, .006), (1.435, .158, .102, .004), (1.405, .19, .114, .002), (1.35, .197, .127, -.002), (1.27, .19, .132, -.004),
              (1.18, .177, .128, -.002), (1.10, .166, .121, 0), (1.045, .160, .117, 0), (1.01, .168, .124, 0), (.95, .186, .140, 0), (.87, .200, .154, .004), (.78, .214, .168, .008), (.68, .229, .183, .012), (.58, .243, .197, .016), (.505, .252, .207, .018)]
    OURLET, BAS = .505, .30
else:
    PROFIL = [(1.495, .062, .066, .012), (1.475, .076, .076, .01), (1.455, .106, .09, .006), (1.435, .156, .102, .004), (1.405, .188, .114, .002), (1.35, .195, .128, -.002), (1.27, .188, .133, -.004),
              (1.18, .175, .128, -.002), (1.10, .164, .121, 0), (1.045, .158, .117, 0), (1.01, .166, .123, 0), (.95, .183, .138, 0), (.88, .194, .150, .002), (.82, .201, .158, .004), (.775, .205, .162, .006)]
    OURLET, BAS = .775, .05


def contour(z, rx, ry, cy, retrait=0):
    ring, w = [], []
    for j in range(K):
        th = 2 * math.pi * j / K; c, s = math.cos(th), math.sin(th)     # s = -1 : devant
        k = lisse(1.0, OURLET, z)
        r = 1 + k * (.075 if poilu else .035) * math.cos(9 * th + 1.3 + 2 * bruit((c, s, 0), 1.5)) * (.45 + .55 * k)
        devant = max(0, -s) ** 14                                        # le pli de fermeture, puis l'ouverture du bas
        zz = z + devant * BAS * lisse(.98, OURLET, z) * .9
        x, y = rx * c * r, ry * s * r + cy
        if 1.05 < z < 1.46: y -= .010 * math.exp(-((x - .012) / .012) ** 2) * (s < 0)
        q = Vector((x, y, zz)); q += Vector((c, s, .2)) * (bruit(q, 13, 2) * .010 + bruit(q, 30, 5) * .004) * (.35 if z > 1.42 else 1)
        if 1.02 < z < 1.09: q -= Vector((c, s, 0)) * .006
        if retrait: q -= Vector((c, s, 0)) * retrait
        ring.append(q)
        if z >= 1.06: w.append({TO: 1})
        elif z >= .98: a = lisse(1.06, .98, z); w.append({TO: 1 - a, BA: a})
        else:
            a = lisse(.98, .62, z) * .82 * min(1, abs(x) / .07); w.append({BA: 1 - a, (CG if x > 0 else CD): a})
    return ring, w


R = [contour(*a) for a in PROFIL]
z, rx, ry, cy = PROFIL[-1]
R += [contour(z + .002, rx, ry, cy, .016), contour(z + .14, rx - .02, ry - .02, cy, .02)]
p.anneaux([r[0] for r in R], 'drap', [r[1] for r in R], (True, True))
# col rabattu
for s in (1, -1):
    p.tube([(s * .012, -.082, 1.462), (s * .05, -.078, 1.478), (s * .078, -.03, 1.49), (s * .072, .035, 1.5), (0, .078, 1.503)], [(.010, .022), (.012, .026), (.012, .026), (.011, .025), (.011, .024)], 'drap', {TO: 1}, 8, (0, 0, 1), carre=2.6)
if poilu:  # pans relevés et boutonnés sur les côtés
    for s in (1, -1):
        c = CG if s > 0 else CD
        pts = [(s * .055, -.158, .90), (s * .10, -.176, .82), (s * .155, -.172, .72), (s * .205, -.150, .62), (s * .235, -.110, .545)]
        p.tube(pts, [(.006, .012), (.010, .040), (.012, .064), (.011, .062), (.008, .03)], 'drap', [{BA: .8, c: .2}, {BA: .6, c: .4}, {BA: .45, c: .55}, {BA: .3, c: .7}, {BA: .25, c: .75}], 10, (0, 1, .15), carre=3)
# boutons
for i, z in enumerate([1.40, 1.32, 1.24, 1.16] + ([.97] if poilu else [1.10, .97])):
    for s in ((1, -1) if poilu and z > 1.1 else (1,)):
        x = s * (.055 if poilu else .012); y = -(.118 if z < 1.39 else .108) - (.012 if z < 1.0 else 0)
        p.ellipsoide((x, y, z), (.009, .006, .009), 'gamelle', {TO: 1} if z > 1.02 else {BA: 1}, 8, 4)

# ---------------------------------------------------------------- bras
for s, B, A in ((1, BG, AG), (-1, BD, AD)):
    E, C, P_ = Vector((s * .178, .008, 1.405)), Vector((s * .262, .02, 1.145)), Vector((s * .302, -.018, .905))
    pts, ray, w = [], [], []
    for i in range(17):
        t = i / 16; q = E.lerp(C, t * 2) if t < .5 else C.lerp(P_, t * 2 - 1); pts.append(q)
        r = .058 + .012 * math.exp(-((t - .1) / .12) ** 2) - .008 * t + .006 * math.exp(-((t - .5) / .1) ** 2); ray.append((r * 1.04, r))
        b = lisse(.42, .58, t); e = lisse(.10, 0, t) * .55
        w.append({B: 1 - b, A: b} if t > .12 else {B: 1 - e, TO: e})
    p.tube(pts, ray, 'drap', w, 18, disp=lambda t, th, s=s: .07 * bruit((math.cos(th) + s, math.sin(th), t * 7), 1.6) + .09 * math.exp(-((t - .5) / .09) ** 2) * math.sin(t * 95 + math.cos(th)) * (math.sin(th) * s > -.3))
    d = (P_ - C).normalized()
    p.tube([P_ - d * .085, P_ - d * .08, P_ - d * .005, P_ + d * .004], [.052, .060, .061, .050], 'drap', {A: 1}, 18)
    # épaulette
    p.tube([E + Vector((-s * .075, 0, .046)), E + Vector((-s * .02, 0, .062)), E + Vector((s * .022, 0, .052))], [(.026, .008)] * 3, 'drap', {TO: .7, B: .3}, 8, carre=3)
    # main fermée, prête à tenir le fusil
    h = P_ + d * .055; m = Matrix((Vector((1, 0, 0)).cross(d).normalized(), d.cross(Vector((1, 0, 0)).cross(d)).normalized(), d)).transposed()
    def main(co, h=h):
        n = co.length or 1; g = .0035 * math.cos(co.x * 260) * (co.z > -.02); return co * (1 + g / n * 1.0)
    p.boite(h, (.072, .046, .088), 'peau', {A: 1}, m, .02, 4, main)
    p.tube([h + m @ Vector((-.03, -.02 * s, -.03)), h + m @ Vector((-.045, -.034 * s, .0)), h + m @ Vector((-.028, -.036 * s, .03))], [.014, .014, .010], 'peau', {A: 1}, 8)

# ---------------------------------------------------------------- jambes
for s, C, J, F in ((1, CG, JG, PG), (-1, CD, JD, PD)):
    H, G, V = Vector((s * .092, .004, .945)), Vector((s * .105, -.008, .50)), Vector((s * .112, .014, .10))
    pts, ray, w = [], [], []
    for i in range(13):
        t = i / 12; q = H.lerp(G + Vector((0, 0, -.035)), t); pts.append(q); r = .094 - .024 * t + .012 * math.exp(-((t - .85) / .12) ** 2); ray.append((r * 1.08, r * .98))
        b = lisse(.82, 1.0, t) * .6; w.append({C: 1 - b, J: b} if t > .15 else {BA: .5, C: .5})
    p.tube(pts, ray, 'pantalon', w, 18, disp=lambda t, th, s=s: .08 * bruit((math.cos(th), math.sin(th) + s * 3, t * 6), 1.7) + .05 * math.exp(-((t - .86) / .1) ** 2) * math.sin(t * 60 + th))
    pts, ray, w = [], [], []; n = 40 if poilu else 22
    for i in range(n):
        t = i / (n - 1); q = (G + Vector((0, 0, -.015))).lerp(V + Vector((0, 0, -.015)), t); pts.append(q + Vector((0, .014 * math.sin(t * 3.14), 0)))
        r = (.066 - .003 * t + .008 * math.exp(-((t - .25) / .2) ** 2) - .014 * lisse(.45, .95, t)) if poilu else (.074 - .014 * lisse(.1, .9, t) + .006 * math.exp(-((t - .3) / .2) ** 2)); ray.append(r)
        b = lisse(.86, 1, t) * .5; a = lisse(.10, 0, t) * .4; w.append({J: 1 - b, F: b} if t > .12 else {J: 1 - a, C: a})
    if poilu:  # bandes molletières en spirale
        p.tube(pts, ray, 'bande', w, 20, disp=lambda t, th, s=s: .10 * (((t * 9 + s * th / 6.2832) % 1) ** 1.5) - .05)
    else:      # bottes
        p.tube(pts, ray, 'bande', w, 18, disp=lambda t, th: .05 * lisse(.6, .95, t) * math.sin(t * 46) + .03 * bruit((math.cos(th), math.sin(th), t * 5), 1.5))
    # godillot
    c = V + Vector((0, 0, -.10)); mat = 'chaussure'
    prof = [(.062, .030, .052, .058), (.050, .038, .080, .062), (.020, .042, .098, .062), (-.02, .043, .092, .056), (-.06, .046, .074, .046), (-.10, .049, .060, .040), (-.135, .046, .054, .036), (-.160, .034, .044, .030), (-.172, .016, .028, .022)]
    R = []
    for y, rx, hz, cz in prof:
        R.append([c + Vector((rx * math.cos(a) * (1 + .1 * (math.sin(a) < 0)), y, max(.014, cz + (hz * .55) * math.sin(a)))) for a in [2 * math.pi * j / 14 for j in range(14)]])
    p.anneaux(R, mat, {F: 1})
    S = [[c + Vector((x, y, z)) for x, z in ((-r, 0), (r, 0), (r * 1.03, .018), (-r * 1.03, .018))] for y, r in ((.066, .030), (.052, .040), (.0, .042), (-.06, .049), (-.11, .053), (-.150, .044), (-.176, .022))]
    p.anneaux(S, 'cuir', {F: 1})

# ---------------------------------------------------------------- tête
def visage(d, q):
    x, y, z = d; f = max(0, -y)
    q.x *= 1 - .20 * lisse(-.1, -1, z) + .03 * (z > .2); q.y *= 1 - .10 * lisse(-.35, -1, z) * (y > 0)
    q.y -= .024 * math.exp(-(x / .17) ** 2 - ((z + .10) / .20) ** 2) * (f > .5) * (1 + .7 * lisse(.15, -.22, z))   # nez
    q.y += .013 * f * (math.exp(-((x - .36) / .16) ** 2 - ((z - .10) / .11) ** 2) + math.exp(-((x + .36) / .16) ** 2 - ((z - .10) / .11) ** 2))   # orbites
    q.y -= .007 * f * math.exp(-((z - .27) / .1) ** 2)                                                               # arcades
    q.y -= .010 * f * math.exp(-(x / .32) ** 2 - ((z + .80) / .16) ** 2)                                             # menton
    q.x += .006 * math.copysign(1, x) * math.exp(-((abs(x) - .7) / .2) ** 2 - ((z + .12) / .2) ** 2)                 # pommettes
    q.y += .005 * f * math.exp(-(x / .3) ** 2 - ((z + .48) / .04) ** 2)                                              # bouche
    return q
T = Vector((0, -.006, 1.605))
p.tube([(0, .014, 1.44), (0, .012, 1.50), (0, .006, 1.56)], [.060, .055, .058], 'peau', [{TO: 1}, {TO: .5, TE: .5}, {TE: 1}], 16)
p.ellipsoide(T, (.083, .102, .125), 'peau', {TE: 1}, 32, 24, visage)
for s in (1, -1):
    p.ellipsoide(T + Vector((s * .083, .012, -.012)), (.010, .020, .032), 'peau', {TE: 1}, 10, 8)
    p.ellipsoide(T + Vector((s * .030, -.086, .012)), (.011, .008, .007), 'poil', {TE: 1}, 8, 6)
    p.tube([T + Vector((s * .012, -.100, .034)), T + Vector((s * .034, -.095, .040)), T + Vector((s * .052, -.080, .032))], [.005, .007, .004], 'poil', {TE: 1}, 6)
if poilu:  # la moustache
    for s in (1, -1):
        p.tube([T + Vector((s * .000, -.112, -.042)), T + Vector((s * .022, -.111, -.046)), T + Vector((s * .046, -.096, -.052)), T + Vector((s * .058, -.082, -.044))], [.011, .013, .010, .003], 'poil', {TE: 1}, 8)
p.ellipsoide(T + Vector((0, .016, .02)), (.087, .096, .115), 'poil', {TE: 1}, 20, 12, lambda d, q: q if d.y > -.25 or d.z > .5 else q * .86)

# ---------------------------------------------------------------- casque
KC = 36
def calotte(profil, mat):
    R = []
    for r, z in profil:
        R.append([T + Vector(r(2 * math.pi * j / KC)) + Vector((0, 0, z(2 * math.pi * j / KC) if callable(z) else z)) for j in range(KC)])
    return p.anneaux(R, mat, {TE: 1}, (False, True))
ov = lambda rx, ry, cy=0: (lambda a: (rx * math.cos(a), ry * math.sin(a) + cy, 0))
if poilu:   # casque Adrian
    zb = .052
    dev = lambda a: -.010 * max(0, -math.sin(a)) - .014 * max(0, math.sin(a))
    calotte([(ov(.098, .117, .004), zb - .006), (ov(.112, .142, .003), lambda a: zb - .006 + dev(a)), (ov(.128, .163, .002), lambda a: zb - .010 + dev(a) * 1.8), (ov(.131, .166, .002), lambda a: zb - .006 + dev(a) * 1.8), (ov(.128, .162, .002), lambda a: zb - .002 + dev(a) * 1.7),
             (ov(.114, .142, .003), lambda a: zb + .003 + dev(a)), (ov(.107, .130, .004), zb + .008), (ov(.106, .128, .004), zb + .02), (ov(.104, .126, .004), zb + .045), (ov(.098, .119, .004), zb + .070), (ov(.084, .103, .004), zb + .092), (ov(.062, .078, .004), zb + .108), (ov(.032, .042, .004), zb + .117), (ov(.008, .01, .004), zb + .119)], 'casque')
    pts, ray = [], []
    for i in range(15):                                                  # le cimier
        a = math.radians(-62 + 124 * i / 14); pts.append(T + Vector((0, .004 + .124 * math.sin(a) * 1.0, zb + .013 + .107 * math.cos(a)))); e = math.sin(math.pi * min(1, max(0, (i + .6) / 15.2))) ** .5; ray.append((.016 * e + .002, .019 * e + .003))
    p.tube(pts, ray, 'casque', {TE: 1}, 10, (0, .0, 1), carre=2.6)
    p.ellipsoide(T + Vector((0, -.124, zb + .036)), (.017, .008, .021), 'casque', {TE: 1}, 12, 8)
    p.ellipsoide(T + Vector((0, -.121, zb + .058)), (.009, .007, .012), 'casque', {TE: 1}, 8, 6)
else:       # casque d'acier modèle 1916
    zb = .030
    bas = lambda a: -.052 * lisse(-.25, .35, math.sin(a)) + .012 * max(0, -math.sin(a)) ** 3
    calotte([(ov(.100, .122, .006), lambda a: zb + bas(a) + .006), (ov(.124, .158, .008), lambda a: zb + bas(a) - .008), (ov(.128, .163, .008), lambda a: zb + bas(a) - .006), (ov(.126, .160, .008), lambda a: zb + bas(a) + .000),
             (ov(.116, .145, .007), lambda a: zb + bas(a) * .72 + .012), (ov(.111, .134, .006), lambda a: zb + .026 + bas(a) * .35), (ov(.110, .131, .006), zb + .045), (ov(.108, .128, .006), zb + .068), (ov(.101, .120, .006), zb + .092), (ov(.086, .103, .006), zb + .113), (ov(.062, .077, .006), zb + .127), (ov(.030, .040, .006), zb + .134), (ov(.007, .009, .006), zb + .135)], 'casque')
    for s in (1, -1): p.tube([T + Vector((s * .104, -.012, zb + .066)), T + Vector((s * .124, -.013, zb + .066))], [.010, .009], 'casque', {TE: 1}, 10)
# jugulaire
p.tube([T + Vector((math.sin(a) * .090, -.024 - .046 * (1 - abs(math.sin(a))) , .045 - .172 * math.cos(a) ** 1 if math.cos(a) > 0 else .045)) for a in [math.radians(-88 + 176 * i / 16) for i in range(17)]], [(.007, .003)] * 17, 'cuir', {TE: 1}, 6, (0, 1, 0))

# ---------------------------------------------------------------- équipement
def ceinture(z, h, ep, mat, w):
    rx, ry = .163 if poilu else .161, .120
    R = [[Vector(((rx + e) * math.cos(a), (ry + e) * math.sin(a), z + dz)) for a in [2 * math.pi * j / 36 for j in range(36)]] for e, dz in ((0, -h), (ep, -h), (ep, h), (0, h))]
    p.anneaux(R + [R[0]], mat, w, (False, False))
ceinture(1.045, .022, .009, 'cuir', {TO: .7, BA: .3})
p.boite((0, -.130, 1.045), (.05, .008, .042), 'gamelle', {TO: .7, BA: .3}, None, .003)
taille = {TO: .6, BA: .4}
rz = lambda a: Matrix.Rotation(math.radians(a), 3, 'Z')
if poilu:   # cartouchières modèle 1888
    for x, y, a in ((.092, -.122, 24), (-.092, -.122, -24)):
        p.boite((x, y, 1.036), (.098, .046, .078), 'cuir', taille, rz(a), .008, 3); p.boite((x * 1.03, y * 1.10, 1.052), (.102, .040, .05), 'cuir', taille, rz(a), .006, 2)
        p.ellipsoide((x * 1.07, y * 1.30, 1.018), (.005, .004, .005), 'gamelle', taille, 6, 4)
    p.boite((0, .140, 1.035), (.10, .045, .075), 'cuir', taille, None, .008, 3)
else:       # cartouchières à trois poches
    for s in (1, -1):
        for k, (x, y, a) in enumerate(((.050, -.134, 8), (.098, -.122, 26), (.138, -.094, 46))):
            p.boite((s * x, y, 1.030), (.046, .036, .070), 'cuir', taille, rz(a * s), .007, 3); p.boite((s * x * 1.03, y * 1.06, 1.046), (.049, .034, .038), 'cuir', taille, rz(a * s), .005, 2)
# bretelles
for s in (1, -1):
    p.tube([(s * .088, -.136, 1.06), (s * .100, -.146, 1.18), (s * .108, -.142, 1.30), (s * .112, -.112, 1.41), (s * .108, -.03, 1.468), (s * .098, .06, 1.452), (s * .07, .128, 1.36), (s * .03, .142, 1.22), (s * .012, .134, 1.07)], [(.004, .013)] * 9, 'cuir', {TO: 1}, 6, (0, 1, .3), carre=3)
# courroies croisées : musette et bidon
for s in (1, -1):
    p.tube([(-s * .10, -.06, 1.462), (-s * .06, -.135, 1.38), (0, -.152, 1.27), (s * .075, -.148, 1.16), (s * .150, -.095, 1.05), (s * .196, -.02, .97)], [(.004, .012)] * 6, 'toile', [{TO: 1}] * 4 + [taille, {BA: 1}], 6, (0, 1, .2), carre=3)
# musette à gauche
p.boite((.205, .045, .885), (.075, .20, .20), 'toile', {BA: .75, CG: .25}, rz(-8), .026, 4, lambda c: c + c.normalized() * bruit(c, 22, 3) * .016)
p.boite((.226, .045, .925), (.045, .205, .13), 'toile', {BA: .75, CG: .25}, rz(-8), .014, 3, lambda c: c + c.normalized() * bruit(c, 20, 8) * .010)
if poilu:   # bidon de deux litres
    p.ellipsoide((-.212, .035, .90), (.044, .085, .082), 'couverture', {BA: .8, CD: .2}, 18, 12)
    for y in (0.0, .06): p.tube([(-.212, .035 + (y - .03), .965), (-.212, .035 + (y - .03) * 1.25, 1.0)], [.011, .009], 'gamelle', {BA: .8, CD: .2}, 8)
else:       # boîte à masque et pelle
    p.tube([(-.205, .10, .82), (-.205, .10, 1.0)], [.058, .058], 'gamelle', {BA: .8, CD: .2}, 18); p.tube([(-.205, .10, 1.0), (-.205, .10, 1.018)], [.061, .058], 'gamelle', {BA: .8, CD: .2}, 18)
    p.boite((.09, .165, .90), (.13, .012, .16), 'acier', {BA: 1}, None, .02, 3); p.tube([(.09, .172, .82), (.09, .176, .66)], [.014, .014], 'bois', {BA: .9, CG: .1}, 8)

# sac à dos
yb = .205
if poilu:   # l'as de carreau
    p.boite((0, yb, 1.275), (.30, .115, .31), 'sac', {TO: 1}, None, .022, 4, lambda c: c + Vector((bruit(c, 11, 1), bruit(c, 11, 2), bruit(c, 11, 3))) * .010)
    p.boite((0, yb + .052, 1.29), (.27, .04, .24), 'sac', {TO: 1}, None, .014, 3, lambda c: c + Vector((bruit(c, 13, 4), bruit(c, 13, 5), 0)) * .008)
    fer = [(-.185, 1.13), (-.188, 1.24), (-.182, 1.36), (-.145, 1.448), (-.06, 1.475), (.06, 1.475), (.145, 1.448), (.182, 1.36), (.188, 1.24), (.185, 1.13)]
    p.tube([(x, yb - .002, z) for x, z in fer], .054, 'couverture', {TO: 1}, 14, disp=lambda t, th: .05 * bruit((math.cos(th), math.sin(th), t * 22), 1.4) + .05 * math.sin(th * 2 + t * 30) * .5)
    for t in (2, 7): p.tube([(fer[t][0] + .056 * math.cos(a), yb + .058 * math.sin(a), fer[t][1]) for a in [2 * math.pi * i / 14 for i in range(15)]], [(.009, .004)] * 15, 'cuir', {TO: 1}, 6, (0, 0, 1))
    p.tube([(0, yb + .03, 1.52), (0, yb + .03, 1.60)], [(.082, .056), (.078, .052)], 'gamelle', {TO: 1}, 20); p.tube([(0, yb + .03, 1.60), (0, yb + .03, 1.612)], [(.085, .058), (.074, .048)], 'gamelle', {TO: 1}, 20)
    for x in (-.09, .09): p.boite((x, yb + .074, 1.29), (.018, .008, .30), 'cuir', {TO: 1}, None, .002, 1)
else:       # le Tornister, avec la capote roulée
    p.boite((0, yb - .005, 1.27), (.29, .11, .31), 'sac', {TO: 1}, None, .02, 4, lambda c: c + c.normalized() * (bruit(c, 70, 1) * .008 + bruit(c, 12, 2) * .008))
    fer = [(-.172, 1.12), (-.176, 1.25), (-.168, 1.38), (-.12, 1.452), (0, 1.468), (.12, 1.452), (.168, 1.38), (.176, 1.25), (.172, 1.12)]
    p.tube([(x, yb - .004, z) for x, z in fer], .043, 'couverture', {TO: 1}, 14, disp=lambda t, th: .06 * bruit((math.cos(th), math.sin(th), t * 20), 1.4))
    for t in (1, 4, 7):
        d = Vector((1, 0, 0)) if t != 4 else Vector((0, 0, 1)); p.tube([Vector((fer[t][0], yb - .004, fer[t][1])) + d * .046 * math.cos(a) + Vector((0, 1, 0)) * .046 * math.sin(a) for a in [2 * math.pi * i / 14 for i in range(15)]], [(.008, .004)] * 15, 'cuir', {TO: 1}, 6, (0, 0, 1) if t != 4 else (1, 0, 0))
    p.tube([(0, yb + .055, 1.24), (0, yb + .095, 1.24)], [(.075, .062), (.070, .058)], 'gamelle', {TO: 1}, 18, (1, 0, 0))

# ---------------------------------------------------------------- fusil et baïonnette (à part, pour la cuisson)
O = Vector((.75, 0, 1.0)); fz = {FU: 1}
F = lambda *a: O + Vector(a)
L = .80 if poilu else .74
p.tube([F(0, .37, -.075), F(0, .36, -.072), F(0, .25, -.052), F(0, .12, -.034), F(0, .05, -.022), F(0, -.02, -.012), F(0, -.12, -.008), F(0, -.30, -.006), F(0, -L + .16, -.002), F(0, -L + .14, 0)],
       [(.050, .017), (.060, .020), (.052, .020), (.034, .018), (.024, .017), (.026, .019), (.025, .018), (.022, .016), (.018, .013), (.012, .009)], 'bois', fz, 14, (0, 0, 1), carre=2.6)
p.boite(F(0, .372, -.075), (.036, .010, .118), 'acier', fz, None, .003)
p.boite(F(0, -.045, .014), (.030, .17, .034), 'acier', fz, None, .008, 3)
p.tube([F(0, .035, .016), F(0, .10, .012)], [.011, .008], 'acier', fz, 10)
p.tube([F(0, .03, .016), F(-.03, .034, .006), F(-.052, .036, -.012)], [.006, .005, .005], 'acier', fz, 8); p.ellipsoide(F(-.056, .037, -.016), (.010, .010, .010), 'acier', fz, 8, 6)
p.tube([F(0, .02, -.036), F(0, .012, -.062), F(0, -.03, -.064), F(0, -.046, -.036)], [.003] * 4, 'acier', fz, 6, (1, 0, 0)); p.tube([F(0, -.008, -.036), F(0, -.002, -.056)], [.003, .002], 'acier', fz, 6)
p.tube([F(0, -.12, .014), F(0, -.30, .013), F(0, -L, .012)], [.0125, .010, .0085], 'acier', fz, 12)
for y in (-.34, -L + .17): p.tube([F(0, y, .003), F(0, y - .022, .003)], [(.026, .019), (.025, .018)], 'acier', fz, 12, (0, 0, 1))
p.boite(F(0, -L + .012, .026), (.004, .012, .018), 'acier', fz, None, .001, 1); p.boite(F(0, -.15, .034), (.014, .035, .014), 'acier', fz, None, .003, 1)
if not poilu: p.boite(F(0, -.05, -.032), (.022, .075, .022), 'acier', fz, None, .003, 1)
# bretelle de fusil
p.tube([F(0, .24, -.108), F(0, .10, -.098), F(0, -.10, -.075), F(0, -.33, -.034)], [(.003, .013)] * 4, 'cuir', fz, 6, (0, 0, 1), carre=3)
if poilu:   # Rosalie : longue aiguille
    p.tube([F(0, -L + .02, -.010), F(0, -L - .10, -.010)], [.010, .010], 'gamelle', fz, 10); p.tube([F(0, -L - .10, -.010), F(0, -L - .60, -.006)], [(.0085, .0085), (.002, .002)], 'gamelle', fz, 8, carre=1.2)
else:
    p.boite(F(0, -L - .03, -.014), (.020, .11, .026), 'bois', fz, None, .005, 2); p.boite(F(0, -L - .09, -.006), (.012, .010, .055), 'acier', fz, None, .002, 1)
    R = [[F(x, -L - .09 - y, -.014 + z) for x, z in ((0, h), (.004, 0), (0, -h), (-.004, 0))] for y, h in ((0, .012), (.10, .012), (.26, .015), (.33, .011), (.38, .001))]; p.anneaux(R, 'gamelle', fz)

# ---------------------------------------------------------------- objet, poids, dépliage
me = bpy.data.meshes.new(qui); me.from_pydata(p.v, [], p.f); ob = bpy.data.objects.new(qui, me); bpy.context.collection.objects.link(ob)
noms = list(M)
for k in noms: me.materials.append(M[k])
me.polygons.foreach_set('material_index', [noms.index(k) for k in p.m]); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
poser_poids(ob, p, OS)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free()
me.set_sharp_from_angle(angle=math.radians(42))
print('triangles', sum(len(f.vertices) - 2 for f in me.polygons))

if 'apercu' in args():
    apercu(os.path.join(sortie, f'apercu-{qui}.png'), cible=(.12, 0, .88), dist=3.6)
    sys.exit()

deplier(ob)
cuit = cuire(ob, 1024, sortie)
ao = np.clip(cuit['ao'][..., :1], 0, 1)
enregistrer(np.clip(cuit['couleur'][..., :3] * (.35 + .65 * ao), 0, 1), os.path.join(sortie, f'{qui}_couleur.png'))
enregistrer(cuit['normale'][..., :3], os.path.join(sortie, f'{qui}_normale.png'))
enregistrer(np.concatenate([ao, cuit['rugosite'][..., 1:2], ao * 0], 2), os.path.join(sortie, f'{qui}_arm.png'))
niveaux = []
for i, r in enumerate((.55, .16, .045)):
    d = exporter(reduire(ob, r, f'{qui}{i}'), OS); d['groupes'] = []; niveaux.append(d); print('niveau', i, d['n'], 'sommets', d['t'], 'triangles')
json.dump({'niveaux': niveaux, 'os': OS}, open(os.path.join(sortie, f'{qui}.json'), 'w'))
