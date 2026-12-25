# Fiche de concept : jeu de tranchées

Dec 23, 2026 · @delrone

## Le jeu en bref

Deux commandants s’affrontent en temps réel, chacun derrière sa ligne de tranchées. Le premier qui prend le poste de commandement ennemi gagne.

| Sujet | Décision |
| --- | --- |
| Époque | Première Guerre mondiale, ambiance Verdun |
| Vue | 3D, caméra en hauteur que l’on peut incliner |
| Adversaire | Une IA, hors ligne. Le jeu en ligne à deux viendra peut-être plus tard |
| Rythme | Temps réel, sans pause |
| Camps | Les deux ont leur ligne et cherchent à percer |
| Tranchées | Petit réseau de départ, que chaque joueur prolonge comme il veut |
| Troupes | 100 par camp au début, sans renforts. Au choix ensuite, de 50 à 1000 par camp |
| Contrôle | N’importe quel nombre de soldats, de 1 à tous, avec les mêmes ordres |
| Durée | Environ 20 minutes, sans limite de temps |
| Style | Pierre calcaire taillée, outils d’époque, craie bleue pour toi et rouge pour l’ennemi |

## Déroulement d’une partie

Une partie monte en pression en quatre temps. Les durées sont une proposition à tester.

1. **Installation (0 à 3 min)** : placer ses hommes, prolonger ses tranchées, envoyer des éclaireurs.
2. **Usure (3 à 10 min)** : sonder la ligne adverse, creuser vers l’avant, poser des pièges, faire diversion.
3. **Percée (10 à 17 min)** : concentrer ses forces sur le point faible et envoyer les réserves.
4. **Dénouement (17 à 20 min)** : exploiter la brèche, ou contre-attaquer pour la refermer.

**Le risque principal est l’attente.** Si défendre est plus facile qu’attaquer, les deux joueurs restent dans leur trou et il ne se passe rien.

Solution proposée : des positions à prendre entre les deux lignes (une ferme en ruine, une crête, un grand cratère). Les tenir permet de voir dans la ligne adverse, donc celui qui attend joue à l’aveugle. Des renforts ou des obus pourront s’ajouter plus tard.

## Contrôle des soldats

On commande 1 soldat exactement comme on en commande 1000 : on sélectionne, puis on donne un ordre. Il n’y a pas d’escouade imposée, c’est le joueur qui forme ses groupes.

**Sélectionner**

- Clic : un soldat
- Cadre à la souris : tous ceux qui sont dedans
- Maj + chiffre : enregistrer un groupe, puis le rappeler avec le chiffre

**Donner un ordre**

On donne les ordres en regardant le terrain. Un clic droit fait apparaître les outils autour de la souris, à cet endroit : boussole pour aller, baïonnette pour attaquer, casque pour se cacher, pelle pour creuser, barbelés pour piéger. Il n’y a ni barre d’ordres ni page à part.

| Ordre | Avec 1 soldat | Avec 10 soldats | Avec 100 soldats ou plus |
| --- | --- | --- | --- |
| Aller | Un éclaireur se faufile | Un petit groupe se déplace espacé | Une vague avance en ligne |
| Attaquer | Un tireur vise une cible | Un raid sur un bout de tranchée | Un assaut général |
| Se cacher | Il prend le meilleur abri proche | Chacun trouve son propre abri | La troupe se répartit dans les tranchées |
| Creuser | Un trou individuel, lentement | Un boyau vers l’avant | Une nouvelle ligne, rapidement |
| Piéger | Une mine ou un fil | Une zone minée | Peu utile |

**Deux règles rendent ça jouable sans pause**

- **L’ordre se répartit tout seul.** Si 100 hommes doivent se cacher, chacun cherche sa place sans que le joueur s’en occupe.
- **Les soldats ont des réflexes.** Sans ordre, ils tirent sur un ennemi visible, se baissent sous le feu et reculent si les pertes sont trop lourdes.

On peut aussi enchaîner les ordres avec Maj : va là, creuse, puis tiens la position.

## Tranchées et tactiques

Le joueur trace une ligne au sol et les soldats sélectionnés la creusent. Plus ils sont nombreux, plus ça va vite, mais ceux qui creusent ne tirent pas.

Chaque camp ne voit que ce que ses soldats voient. C’est ce qui rend possibles les surprises et les pièges.

| Tactique | Ce qu’elle apporte | Comment l’adversaire y répond |
| --- | --- | --- |
| Creuser vers l’avant | Approcher à couvert avant l’assaut | Repérer le boyau et tirer dessus |
| Diversion | Attirer les réserves au mauvais endroit | Garder des hommes en retrait |
| Artillerie | Clouer l’ennemi au sol et ouvrir une brèche | Se disperser, s’abriter en profondeur |
| Fumigène | Traverser le terrain découvert sans être vu | Tirer à l’aveugle, contre-attaquer |
| Barbelés et mines | Ralentir et canaliser l’attaque | Envoyer un soldat déminer avant |
| Abandon de tranchée | Laisser l’ennemi entrer, puis l’encercler | Envoyer un éclaireur avant d’occuper |

## Jeu en ligne

Le jeu en ligne n’est pas dans le prototype, mais le code le prévoit dès le départ pour ne pas avoir à tout réécrire.

Un seul ordinateur, le serveur, calcule la bataille. Il envoie la position des soldats à chaque joueur une dizaine de fois par seconde, et chaque écran lisse le mouvement entre deux envois.

| Format pour 1000 soldats | Par soldat | Débit à 10 envois par seconde |
| --- | --- | --- |
| Texte | environ 40 octets | environ 3,2 Mbit/s |
| Binaire compact | environ 8 octets | environ 0,6 Mbit/s |

La hauteur du soldat n’a pas besoin d’être envoyée, puisque le terrain la donne.

Deux règles à respecter dès le prototype :

- **Séparer la bataille calculée de ce qui s’affiche**, pour pouvoir déplacer le calcul sur un serveur.
- **Traiter chaque ordre comme un message**, même en solo.

Le serveur n’envoie à chaque joueur que les ennemis visibles, ce qui empêche de tricher pour voir les troupes cachées.

## Premier prototype

Le prototype répond à une seule question : est-ce amusant de percer une ligne en commandant aussi bien 1 soldat que 100 ?

Il contient une carte, 100 soldats par camp, un seul type de soldat et quatre ordres (aller, attaquer, se cacher, creuser). L’adversaire est une IA simple. Les écrans sont décrits dans les [maquettes](https://claude.ai/artifact/JNv2Yf2B67pKag8Bd5R1NB), à valider avant de coder.

1. Terrain 3D, caméra inclinable et 200 soldats affichés
2. Sélection de 1 à 100 soldats et ordre « aller »
3. Tirs et abris. Seuls des isolés (3 ou moins), à découvert et sous le feu, se replient
4. Creusement des tranchées
5. IA adverse et condition de victoire
6. Réglage du nombre de soldats, en montant vers 1000

Artillerie, fumigènes, mines, renforts et jeu en ligne viennent ensuite, une fois que la base est amusante.

## Questions ouvertes

- [x] **Victoire** : que veut dire « percer » ? Proposition : prendre le poste de commandement placé derrière la ligne adverse.
- [x] **Renforts** : aucun dans le prototype.
- [x] **Nombre** : 100 par camp pour commencer, à ajuster selon les tests.
- [x] **Hors ligne** : oui, le jeu est d’abord un jeu solo contre l’IA.
- [ ] **Plateforme** : navigateur ou jeu à télécharger ? Proposition : navigateur avec Three.js, puis une version à télécharger tirée du même code. Rust seulement si le calcul de la bataille devient trop lent.
- [x] **Fin du temps** : pas de limite. Les 20 minutes sont une estimation ; on se bat jusqu’à la prise d’un poste ou au dernier homme.
