"""Refait tous les modèles et les textures du jeu, depuis zéro.

python modeles/refaire.py [chemin de blender]
Télécharge les textures d'origine (CC0) dans modeles/originaux, cuit les modèles dans modeles/cuits,
puis écrit jeu/moteur/modeles.js et jeu/moteur/textures.js. Compter deux minutes."""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

ICI = os.path.dirname(os.path.abspath(__file__)); ORIG, CUIT = os.path.join(ICI, 'originaux'), os.path.join(ICI, 'cuits')
BLENDER = sys.argv[1] if len(sys.argv) > 1 else 'blender'; ENV = {**os.environ, 'LP_TEX': ORIG, 'LP_POLICE': os.path.join(ICI, '..', 'jeu', 'polices', 'goudy-bookletter-1911.woff2'), 'PYTHONDONTWRITEBYTECODE': '1'}


def lancer(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, errors='ignore', env=ENV)
    if r.returncode or 'Traceback' in r.stdout + r.stderr: sys.exit(f'Échec : {" ".join(cmd)}\n{(r.stdout + r.stderr)[-2000:]}')
    return r.stdout.strip().splitlines()[-1:] or ['']


def blender(script, *a): lancer(BLENDER, '-b', '-P', os.path.join(ICI, script), '--', *a); print('  ', script, *(a[:1] if script == 'soldats.py' else a[1:]), 'fait', flush=True)


os.makedirs(CUIT, exist_ok=True)
print('Textures d’origine', flush=True); lancer(sys.executable, os.path.join(ICI, 'textures.py'), ORIG, '--telecharger')
print('Modèles', flush=True)
LOTS = [('soldats.py', 'poilu', CUIT), ('soldats.py', 'allemand', CUIT), ('decor.py', CUIT), ('accessoires.py', CUIT, 'pioche', 'pelle', 'sifflet', 'cordon', 'sacoche', 'eclat0', 'eclat1'), ('accessoires.py', CUIT, 'boussole', 'montre', 'baionnette', 'casque', 'eclat2', 'eclat3'), ('accessoires.py', CUIT, 'barbeles', 'cisaille', 'plaque', 'eclat4', 'eclat5')]
with ThreadPoolExecutor(3) as ex: list(ex.map(lambda l: blender(*l), LOTS))
print('Assemblage'); print('  ', *lancer(sys.executable, os.path.join(ICI, 'textures.py'), ORIG, CUIT)); print('  ', *lancer('node', os.path.join(ICI, 'assembler.mjs'), CUIT))
