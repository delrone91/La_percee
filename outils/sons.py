"""Prépare les sons du jeu à partir d'enregistrements libres (CC0 ou domaine public).

python outils/sons.py <dossier des originaux> <chemin de ffmpeg>
Les originaux manquants sont téléchargés. Provenance et licences : docs/CREDITS.md."""
import base64, json, os, subprocess, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ORIG, FF = sys.argv[1:3]; RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); SORTIE = os.path.join(RACINE, 'jeu', 'moteur', 'sons.js')
ARMES = 'https://archive.org/download/the-free-firearm-sound-effects-library-by-still-north-media/Prepared%20SFX%20Library.zip/Prepared%20SFX%20Library%2F'
OGA = 'https://opengameart.org/sites/default/files/'
SOURCES = {
    'mosin1.wav': ARMES + 'Mosin%20Nagant%2FM_21P.wav', 'mosin2.wav': ARMES + 'Mosin%20Nagant%2FM_26P.wav', 'arisaka1.wav': ARMES + 'Arisaka%2FE_18P.wav', 'arisaka2.wav': ARMES + 'Arisaka%2FE_25P.wav', 'm1917a.wav': ARMES + '1917%2FB_16P.wav', 'm1917b.wav': ARMES + '1917%2FB_24P.wav',
    'pelle1.ogg': OGA + 'shovel_0.ogg', 'pelle2.mp3': OGA + 'dig_underground_1.mp3', 'epees.zip': OGA + 'sword_clash_-_starninjas_0.zip', 'foule.ogg': OGA + 'crowd_shouting_0.ogg', 'craie1.mp3': OGA + 'chalk_drawing_01.mp3', 'craie2.mp3': OGA + 'chalk_drawing_02.mp3',
    'canon.ogg': OGA + 'cannon_fire_1.ogg', 'impact.ogg': OGA + 'cannon_hit_wall_1.ogg', 'sourd.wav': OGA + 'NenadSimic%20-%20Muffled%20Distant%20Explosion.wav', 'vent.wav': OGA + 'wind1.wav',
    'kenney.zip': OGA + 'RPGsounds_Kenney.zip', 'eboulement.ogg': OGA + 'cave_in_-_starninjas_0.ogg',
    'marche.mp3': 'https://archive.org/download/loc-jukebox-11958-le-sambre-et-meuse/jukebox-11958_le-sambre-et-meuse.mp3',
}
# nom : (original, début, durée, débit en kbit/s, filtres)
FEU = 'highpass=f=35'
SONS = {
    'tir1': ('mosin1.wav', 1.02, 2.0, 80, FEU), 'tir2': ('mosin2.wav', 1.12, 2.0, 80, FEU), 'tir3': ('arisaka1.wav', .37, 1.9, 80, FEU), 'tir4': ('arisaka2.wav', .51, 1.9, 80, FEU), 'tir5': ('m1917a.wav', .59, 2.0, 80, FEU), 'tir6': ('m1917b.wav', 1.29, 2.0, 80, FEU),
    'pelle1': ('pelle1.ogg', 0, .8, 56, ''), 'pelle2': ('pelle2.mp3', 0, 1.0, 56, ''), 'pelle3': ('pelle2.mp3', 1.05, 1.0, 56, ''),
    **{f'acier{k}': (f'epees.zip:sword_clash.{n}.ogg', d, .55, 96, 'highpass=f=250') for k, (n, d) in enumerate(((1, .14), (3, .09), (5, .11), (9, .15), (10, .18)), 1)},
    'foule': ('foule.ogg', 1, 24, 48, 'highpass=f=120,lowpass=f=5200'), 'craie1': ('craie1.mp3', 0, .58, 48, ''), 'craie2': ('craie2.mp3', .25, .42, 48, ''),
    'explosion': ('canon.ogg', .36, 2.6, 80, ''), 'souffle': ('impact.ogg', 1.69, 1.3, 64, ''), 'lointain': ('sourd.wav', 0, 3.2, 72, 'lowpass=f=900'),
    'eboulement': ('eboulement.ogg', 0, 3.0, 72, ''),
    # Les bruits de l'interface : chaque objet a le sien.
    **{n: (f'kenney.zip:{f}.ogg', 0, d, 56, '') for n, f, d in (('cuir1', 'handleSmallLeather', .7), ('cuir2', 'handleSmallLeather2', .7), ('fer1', 'metalClick', .5), ('laiton1', 'metalLatch', .5), ('lame1', 'drawKnife1', .8), ('lame2', 'drawKnife3', .8), ('tole1', 'metalPot2', .7), ('tole2', 'metalPot3', .7), ('fil1', 'handleCoins', .6), ('fil2', 'handleCoins2', .6), ('pierre1', 'bookPlace1', .5), ('pierre2', 'bookPlace2', .5), ('toile1', 'cloth1', .7), ('toile2', 'cloth3', .7))},
    'vent': ('vent.wav', 2, 40, 40, 'highpass=f=70,lowpass=f=3800'), 'marche': ('marche.mp3', 0, 184, 56, 'highpass=f=90,lowpass=f=6200,afftdn=nr=8:nf=-32'),
}


def telecharger(item):
    nom, url = item; f = os.path.join(ORIG, nom)
    if not os.path.exists(f) or not os.path.getsize(f): open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read())


def pic(f, deb, dur, filtres):
    r = subprocess.run([FF, '-hide_banner', '-ss', str(deb), '-t', str(dur), '-i', f, '-ac', '1', '-af', (filtres + ',' if filtres else '') + 'volume=-14dB,volumedetect', '-f', 'null', '-'], capture_output=True, text=True, errors='ignore').stderr
    return float(next(l for l in r.splitlines() if 'max_volume' in l).split('max_volume:')[1].split('dB')[0]) + 14          # on baisse avant de mesurer : un original trop fort fausserait le pic


def preparer(item):
    nom, (src, deb, dur, debit, filtres) = item; f, _, dedans = src.partition(':'); f = os.path.join(ORIG, f)
    if dedans:
        import zipfile
        z = os.path.join(ORIG, dedans); a = zipfile.ZipFile(f); open(z, 'wb').write(a.read(next(n for n in a.namelist() if n.split('/')[-1] == dedans))); f = z
    fin = min(.35, dur * .3); af = ','.join(x for x in (filtres, f'volume={(-6 if nom.startswith(('acier', 'lointain')) else -3) - pic(f, deb, dur, filtres):.2f}dB', '' if nom in ('vent', 'foule') else f'afade=t=out:st={dur - fin:.2f}:d={fin:.2f}', 'alimiter=limit=0.84:level=disabled:attack=0.5:release=20') if x)
    o = subprocess.run([FF, '-v', 'error', '-ss', str(deb), '-t', str(dur), '-i', f, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-af', af, '-c:a', 'libopus', '-b:a', f'{debit}k', '-f', 'ogg', '-'], capture_output=True)
    if not o.stdout: raise RuntimeError(nom + ' : ' + o.stderr.decode(errors='ignore')[:300])
    return nom, o.stdout


if __name__ == '__main__':
    os.makedirs(ORIG, exist_ok=True)
    with ThreadPoolExecutor(6) as ex: list(ex.map(telecharger, SOURCES.items())); res = dict(ex.map(preparer, SONS.items()))
    with open(SORTIE, 'w', encoding='utf8', newline='\n') as f: f.write('// Généré par outils/sons.py. Enregistrements libres : voir docs/CREDITS.md.\nwindow.SONS = ' + json.dumps({k: base64.b64encode(v).decode() for k, v in res.items()}) + ';\n')
    print(len(res), 'sons', round(os.path.getsize(SORTIE) / 1e6, 2), 'Mo', {k: len(v) // 1000 for k, v in res.items()})
