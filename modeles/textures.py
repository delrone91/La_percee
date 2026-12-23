"""Prépare les textures du jeu : télécharge les originaux libres de droits (CC0, polyhaven.com),
ajuste les teintes et écrit jeu/moteur/textures.js.

python textures.py <dossier des originaux> <dossier des modèles cuits>
python textures.py <dossier des originaux> --telecharger      (seulement les originaux)"""
import base64, io, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageEnhance

ORIG, CUIT = sys.argv[1:3]
SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jeu', 'moteur', 'textures.js')

# nom dans le jeu : (original, taille, saturation, luminosité, teinte (r, v, b), relief)
SOLS = {
    'boue': ('brown_mud_03', 1024, .95, 1.18, (1.06, .99, .90), True), 'terre': ('brown_mud_02', 1024, .9, 1.22, (1.05, .99, .91), True),
    'brique': ('broken_brick_wall', 1024, .62, .86, (1.0, .99, .97), True),
    'planche': ('weathered_planks', 512, .9, 1.15, (1.05, 1, .93), True), 'bois': ('brown_planks_03', 512, .8, .95, (1.06, 1, .90), True),
    'ecorce': ('bark_brown_01', 512, .38, .62, (1, .98, .95), True), 'toile': ('hessian_230', 512, .8, .92, (1.02, 1, .93), True),
    'rouille': ('rusty_metal_02', 512, .55, .42, (1, .93, .86), False), 'roche': ('rock_face', 512, .35, .95, (1, 1, 1), True),
}


# Le mur des menus. relief : taille de la carte de hauteur, lue par src/menu/mur.js.
PAROIS = {'falaise': ('marble_cliff_06', 2048, 512, '2k'), 'roc': ('marble_rock_01', 1024, 512, '1k'), 'taille': ('grey_plaster_03', 1024, 0, '1k'), 'manche': ('oak_veneer_01', 1024, 0, '1k')}
OBJETS = {'pioche': 1024, 'pelle': 1024, 'sifflet': 512, 'cordon': 512, 'sacoche': 1024, 'boussole': 1024, 'montre': 1024, 'baionnette': 512, 'casque': 1024, 'barbeles': 1024, 'cisaille': 512, 'plaque': 1024, **{f'eclat{k}': 256 for k in range(6)}}

# Ce dont Blender a besoin en plus : relief du drap, du cuir et de la toile.
RELIEFS = {'caban': 'h', 'brown_leather': 'h', 'hessian_230': 'h', 'marble_rock_01': 'h', 'marble_rock_02': 'dh', 'marble_cliff_06': 'h', 'grey_plaster_03': 'h'}


def telecharger(nom):
    UA = {'User-Agent': 'Mozilla/5.0'}; lire = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()
    manque = [s for s in ('dn' if nom in {v[0] for v in (*SOLS.values(), *PAROIS.values())} else '') + RELIEFS.get(nom, '') if not os.path.exists(f'{ORIG}/{nom}_{s}.jpg')]
    if not manque: return
    d = json.loads(lire('https://api.polyhaven.com/files/' + nom))
    for s in manque: open(f'{ORIG}/{nom}_{s}.jpg', 'wb').write(lire(d[{'d': 'Diffuse', 'n': 'nor_gl', 'h': 'Displacement'}[s]]['2k' if nom == 'marble_cliff_06' else '1k']['jpg']['url']))


def coder(im, q):
    t = io.BytesIO(); im.save(t, 'WEBP', quality=q, method=6); return 'data:image/webp;base64,' + base64.b64encode(t.getvalue()).decode()


def sol(item):
    nom, (orig, taille, sat, lum, teinte, relief) = item; res = {}
    im = Image.open(f'{ORIG}/{orig}_d.jpg').convert('RGB').resize((taille, taille), Image.LANCZOS)
    im = ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(sat)).enhance(lum)
    im = Image.merge('RGB', [c.point(lambda v, k=k: min(255, int(v * k))) for c, k in zip(im.split(), teinte)]); res[nom] = coder(im, 82)
    if relief: res[nom + '_n'] = coder(Image.open(f'{ORIG}/{orig}_n.jpg').convert('RGB').resize((taille, taille), Image.LANCZOS), 84)
    return res


def paroi(item):
    nom, (orig, taille, relief, _) = item; o = lambda s, t: Image.open(f'{ORIG}/{orig}_{s}.jpg').convert('RGB').resize((t, t), Image.LANCZOS); res = {nom: coder(o('d', taille), 82), nom + '_n': coder(o('n', taille), 80)}
    if relief: res[nom + '_h'] = coder(o('h', relief).convert('L').convert('RGB'), 92)
    return res


def objet(item):
    nom, t = item; o = lambda s, k: Image.open(f'{CUIT}/{nom}_{s}.png').convert('RGB').resize((k, k), Image.LANCZOS); return {nom: coder(o('couleur', t), 86), nom + '_n': coder(o('normale', t), 84), nom + '_arm': coder(o('arm', max(256, t // 2)), 82)}


def soldat(nom):
    o = lambda s: Image.open(f'{CUIT}/{nom}_{s}.png').convert('RGB'); return {nom: coder(o('couleur'), 88), nom + '_n': coder(o('normale'), 86), nom + '_arm': coder(o('arm').resize((512, 512), Image.LANCZOS), 82)}


if __name__ == '__main__':
    os.makedirs(ORIG, exist_ok=True); tout = {}
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(telecharger, dict.fromkeys([v[0] for v in (*SOLS.values(), *PAROIS.values())] + list(RELIEFS))))
        if CUIT == '--telecharger': sys.exit()
        for r in list(ex.map(sol, SOLS.items())) + list(ex.map(paroi, PAROIS.items())) + list(ex.map(objet, OBJETS.items())) + list(ex.map(soldat, ('poilu', 'allemand'))): tout.update(r)
    with open(SORTIE, 'w', encoding='utf8', newline='\n') as f: f.write('// Généré par modeles/textures.py. Textures de sol et de matière : Poly Haven, CC0.\nwindow.TEXTURES = ' + json.dumps(tout) + ';\n')
    print(len(tout), 'textures', round(os.path.getsize(SORTIE) / 1e6, 1), 'Mo')
