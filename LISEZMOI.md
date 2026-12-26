# La Percée

Jeu de tranchées en temps réel, dans le navigateur. Le titre est provisoire.

**Pour jouer : double-clique sur `index.html`.** Rien à installer, rien à lancer, pas besoin d'internet. Il faut Chrome, Edge ou Firefox à jour, avec la 3D activée.

Le jeu lui-même (règles, ordres, prototype, questions ouvertes) est décrit dans `docs/CONCEPT.md`.

## Le dossier

| Dossier | Contenu |
| --- | --- |
| `index.html` | Lance le jeu |
| `jeu/` | Tout ce qu'il faut pour jouer, prêt à copier ou à mettre en ligne |
| `src/` | Le code du jeu, à modifier ici |
| `modeles/` | Les modèles 3D et les textures (scripts Blender et Python) |
| `outils/` | Construction, sons, photos, mesures d'équilibre, carte 2D des batailles |
| `tests/` | Les tests des règles et du navigateur |
| `docs/` | Concept, maquettes d'origine, crédits et licences |

Dans `src/` : `commun/` est partagé par tous, `bataille/` calcule (aucun affichage), `affichage/` dessine le champ de bataille, `menu/` le mur et ses écrans, `interface/` gère la souris, le clavier, la roue et les plaques, `son/` joue les bruits, `commun/` est partagé. **Toutes les valeurs à ajuster sont dans `src/commun/regles.js`.**

## Modifier le jeu

Il faut [Node.js](https://nodejs.org) 22 ou plus. La première fois : `npm install`.

| Commande | Effet |
| --- | --- |
| `npm run construire` | Assemble `src/` dans `jeu/moteur/jeu.js`. **À relancer après chaque changement** |
| `npm run verifier` | Cherche le code inutile, les noms inconnus et la mauvaise mise en forme |
| `npm run ranger` | Remet le code en forme |
| `node outils/empreinte.mjs <autre copie du dépôt>` | Rejoue sept batailles avec les deux versions du code et dit si le jeu a changé. À lancer après avoir réorganisé du code |
| `npm run tests:regles` | Teste les règles, l'IA, le réseau et l'équilibre |
| `npm run tests:navigateur` | Teste les menus, la souris, le clavier, les sons, toutes les formes de fenêtre et des parties entières |
| `npm run tests` | Tout d'un coup |
| `npm run equilibre` | Mesure l'attaque contre la défense |
| `npm run parties` | Fait jouer l'IA contre elle-même et donne la durée des parties |
| `npm run carte` | Dessine une bataille en 2D, vue de dessus (voir plus bas) |

Pour aller droit à la bataille : `jeu/index.html?bataille&soldats=100&ia=agressive&graine=5&vitesse=4`. La même graine redonne la même bataille, `vitesse` accélère le temps, `duree=20` fixe une limite en minutes. Sans elle, on se bat jusqu'à la prise d'un poste ou au dernier homme. `?sansintro` saute le coup de pioche.

## Une seule page, tout en 3D

`jeu/index.html` contient tout le jeu, dessiné en temps réel avec Three.js. Il n'y a aucune image posée dans la page.

| Écran | Adresse | Où sur le mur |
| --- | --- | --- |
| Accueil | `#accueil` | Au centre, avec la brèche |
| Commandes | `#commandes` | À gauche |
| Réglages | `#reglages` | En bas |
| Préparer la bataille | `#preparation` | À droite |
| Victoire ou défaite | `#fin` | Plus à droite |

- **Le mur** (`src/menu/mur.js`) a un vrai relief. On y taille des plaques et on y grave les textes (`gravure.js`), que la lumière éclaire comme de la pierre creusée.
- **Derrière la brèche, c'est le vrai jeu** : une bataille entre deux IA, en direct (`fenetre.js`). « Lancer la bataille » fait passer la caméra à travers le trou.
- **Les écrans** sont décrits dans `ecrans.js`, en deux mises en page : large et étroite.
- **Le titre** se change en une ligne : `JEU`, dans `ecrans.js`. Il se grave tout seul sur le manche de la pioche.

Tout s'adapte à la fenêtre, sans bandes : la caméra recule pour montrer la suite du mur, et en bataille l'interface s'accroche aux coins (`src/interface/cadre.js`). Chaque zone sensible est aussi un vrai bouton, pour le clavier et les lecteurs d'écran.

## Les règles du style

- **Un outil, un ordre.** Chaque ordre est un objet, jamais une icône abstraite.
- **Pierre brute autour, pierre taillée sous les textes.** Ne jamais écrire sur la pierre brute.
- **Le texte est gravé** : couleur sombre, reflet clair d'un pixel dessous.
- **La craie bleue** montre ce qui est choisi et ce qui est à toi. **La craie rouge** montre l'ennemi. Pas d'autre couleur.
- **Ce qu'on ne voit pas est sous une fumée grise** : c'est le brouillard de guerre, un vrai volume éclairé par le soleil (`src/affichage/fumee.js`).
- **Goudy Bookletter 1911** pour les titres, les noms et les chiffres. **Libre Franklin** pour les petits textes, jamais sous 15 px.

## En bataille : on commande en regardant le terrain

Pas de barre d'ordres ni de page à part. Le terrain prend tout l'écran.

1. Le joueur sélectionne ses soldats. Leur socle devient bleu et une petite étiquette dit combien ils sont.
2. Il garde le clic droit sur le terrain : les outils apparaissent **autour de la souris**, à cet endroit (`src/interface/roue.js`).
3. Il glisse vers un outil et relâche : la roue disparaît, l'étiquette de l'ordre reste au sol. Un point de craie montre la place de chaque soldat.

Un clic droit court suffit pour « aller ». L'option « Clic droit sur un ennemi », dans les réglages, permet d'en faire un ordre d'attaque ; la souris devient alors un viseur au-dessus d'un ennemi. Les touches donnent l'ordre sans ouvrir la roue.

Quand un groupe doit traverser des barbelés, le premier arrivé s'agenouille et les coupe. Les autres n'attendent pas : ils se faufilent dans les fils, lentement, et prennent la brèche dès qu'elle est ouverte (`src/bataille/franchir.js`). Un soldat seul se faufile sans couper.

Pour « Aller » et « Se cacher », les soldats passent par les tranchées tant que le détour reste raisonnable (`src/bataille/chemins.js`). Un assaut va tout droit.

**La forme de la troupe.** Pendant qu'un groupe marche ou attaque en terrain libre, une barre propose ligne, rectangle, carré, colonne ou rond, et deux poignées sur ses côtés l'élargissent, la resserrent ou la tournent. La forme choisie sert aussi aux ordres suivants (`src/commun/formation.js`, `src/interface/forme.js`).

**Dans les yeux d'un soldat.** V, ou le bouton en bas à droite, met la caméra dans la tête d'un soldat choisi : on voit ses mains, son arme, ses camarades. La souris tourne la tête, la molette rapproche, et les ordres partent du centre de l'écran, pour lui ou pour tout son groupe. Il continue d'obéir et de se battre seul. S'il meurt, on tombe avec lui, puis la vue remonte. T fait remonter aussi : une tranchée se dessine vue d'en haut (`src/affichage/regard.js` pour la caméra, `src/interface/yeux.js` pour les commandes).

**Sous le feu.** Au fond d'une tranchée, un soldat est très dur à toucher de loin ; la protection fond quand l'ennemi approche, et de près c'est du 50/50, au tir comme au corps à corps. Les soldats obéissent toujours, sauf des isolés : à 3 ou moins, à découvert et sous un feu nourri, ils courent à l'abri le plus proche (`src/bataille/combat.js`, réglages dans `src/commun/regles.js`).

**À la fin de la bataille**, victoire ou défaite, le résultat est arrêté mais on garde la main : les soldats obéissent toujours, et l'ennemi qui reste se bat encore. Le bouton « Voir le bilan » ouvre la page de fin quand on veut.

**Le secteur grandit avec les troupes.** Jusqu'à 500 soldats par camp, on se bat dans le secteur de la ferme. À 1000, dans le grand secteur : presque trois fois plus de terrain, trois lignes et une dizaine de boyaux par camp, six positions (`src/commun/secteurs.js`). Après un changement de ce fichier, `node outils/carte-gravee.mjs` redessine sa carte.

**L'IA apprend de ses pertes.** Elle retient où ses hommes tombent, y envoie moins de monde, cherche ailleurs, puis oublie en quelques minutes (`src/bataille/ia.js`).

Un soldat tué s'effondre comme un pantin articulé, dans le sens du coup et selon le terrain (`src/affichage/pantin.js`). C'est seulement visuel : la bataille n'en dépend pas.

La roue change selon la situation : la cisaille (« Couper ») n'apparaît que près des barbelés ou d'une mine repérée.

Pour « Creuser », le jeu ne propose rien : le joueur dessine ses tranchées, d'un trait à la souris ou point par point, aussi longues et aussi nombreuses qu'il veut, d'un seul ordre : la troupe se partage et s'entraide. Les tranchées d'un même ordre forment **un seul chantier** : elles s'ouvrent l'une dans l'autre aux carrefours, un clic les prend toutes, et on les renforce ou on les annule ensemble. Elles peuvent partir de n'importe où. Pendant le dessin, les tranchées existantes, prévues ou à peine dessinées montrent des **points d'attache** : le tracé s'y accroche au départ comme à l'arrivée (`src/interface/trace.js`). Un clic sur une tranchée prévue montre son avancement et permet d'y envoyer les soldats choisis ou de l'annuler ; ce qui est déjà creusé reste. Une fois la tranchée finie, ceux qui l'ont creusée se postent dedans ; s'il n'y a pas de place pour tous, les autres vont dans la plus proche. Dans la roue, « Creuser » devient « Rejoindre » au-dessus d'une tranchée prévue.

Les outils sont en 3D et font chacun leur bruit au survol : laiton, lame, tôle, fil de fer. `roue.js` envoie un événement à chaque ordre :

```js
document.addEventListener('ordre', (e) => {
  const { outil, x, y, maj } = e.detail; // x et y dans le cadre de l'interface
});
```

## Touches

| Touche | Action |
| --- | --- |
| Clic droit | Aller |
| Clic droit sur un ennemi | Aller (ou attaquer, si on l'a choisi dans les réglages) |
| Clic droit maintenu | Ouvrir les outils à cet endroit |
| A | Attaquer |
| C | Se cacher |
| T | Dessiner une tranchée (encore T ou Entrée pour valider) |
| Clic sur une tranchée prévue | Y envoyer les soldats choisis, ou l'annuler |
| P | Piéger |
| F | Couper les barbelés, désamorcer une mine |
| Maj + clic droit | Ajouter une étape |
| Maj + chiffre, puis chiffre | Enregistrer un groupe, puis le rappeler (deux fois : y aller) |
| Z Q S D, molette, clic molette | Déplacer, zoomer, tourner la caméra |
| Maj + Z Q S D | Déplacer la caméra bien plus vite |
| V | Voir par les yeux d'un soldat choisi, puis en sortir |
| Q et D, dans ses yeux | Passer au voisin de gauche ou de droite |
| Échap | Annuler |
| Espace | Aller à la dernière alerte |

## Voir une bataille en 2D

`outils/carte/` rejoue une bataille sans l'afficher et en fait une page, à ouvrir d'un double-clic : trajets, chemins calculés, ordres, morts, tranchées creusées et anomalies (soldat coincé, dans un mur, IA sans ordre). Une barre de temps permet de la revoir ; un clic suit un soldat. Les pages vont dans `outils/carte/sorties/`, hors de git.

```sh
node outils/carte/carte.mjs partie graine=5 ia=agressive ouvrir=oui        # une partie entière
node outils/carte/carte.mjs trajet de=190,194 vers=110,195 soldats=12       # un seul ordre, pour juger un chemin
node outils/carte/carte.mjs bilan parties=20 ia=equilibree                  # beaucoup de parties : où on passe, où on meurt
```

`avant=<dossier>` compare avec une autre copie du projet, `image=oui` enregistre aussi une capture.

## Prévu pour le jeu en ligne

Les deux règles de `CONCEPT.md` sont respectées.

- **La bataille est calculée à part**, dans un processus séparé de la page (`src/bataille/ouvrier.js`). Le même `serveur.js` peut tourner sur un vrai serveur.
- **Chaque fichier de `src/bataille/` a un seul rôle** : `ordres.js` vérifie les ordres, `missions.js` les déroule, `placement.js` donne sa place à chacun, `taches.js` partage mines et barbelés, `combat.js` fait agir chaque soldat, `tir.js` et `genie.js` font tirer, creuser et sauter, `regards.js` et `vision.js` disent qui voit quoi, `objectifs.js` décide de la victoire. Les nombres à régler sont dans `src/commun/regles.js`.
- **Les règles ne connaissent pas l'affichage** : `tests/unitaires/architecture.test.mjs` le vérifie, et refuse les fichiers qui dépendent l'un de l'autre en boucle.
- **Une seule taille de carte à la fois** : la carte en cours est commune à tout le programme (`src/commun/terrain.js`). Deux batailles de tailles différentes en même temps donnent une erreur.
- **Chaque ordre est un message**, vérifié à l'arrivée, même en solo. L'IA joue avec les mêmes messages et ne voit que ce que ses soldats voient.

Les positions partent dix fois par seconde, à 8 octets par soldat. Un ennemi caché n'est jamais envoyé.

## Refaire les modèles et les sons

Seulement si on veut les changer : tout est déjà dans `jeu/moteur/`. Il faut Python avec Pillow, et Blender 5.1 pour les modèles ou ffmpeg pour les sons.

```sh
python modeles/refaire.py "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe"
python outils/sons.py modeles/originaux/sons ffmpeg
```

Les originaux libres de droits se téléchargent tout seuls dans `modeles/originaux`. Leur provenance, leurs auteurs et leurs licences sont dans `docs/CREDITS.md`, copié dans `jeu/` à chaque construction.
