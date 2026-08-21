# Simulation newtonienne - bac a sable gravitationnel (version Web)

Portage web (HTML/CSS/JavaScript, sans dependance ni etape de build) de
l'application Java "Solar System" : meme moteur physique de base (integrateur
symplectique, N corps), meme camera 3D orbitale dessinee a la main, memes
5 systemes predefinis, et le meme panneau de controle -- avec depuis quelques
ajouts qui vont au-dela du portage original : textures photo reelles,
inclinaisons d'axe reelles, ombres/eclipses par recouvrement de disques, et
une dynamique relativiste restreinte (vitesse plafonnee a c).

## Lancer en local

`index.html` est la page d'accueil ; elle mene a `simulation.html` (le bac a
sable lui-meme) via le bouton "Lancer la simulation". Ouvrir l'un ou l'autre
directement dans un navigateur fonctionne dans la plupart
des cas (aucun `fetch`/module ES n'est utilise). Pour un rendu fidele a un
hebergement reel, servez plutot le dossier avec un petit serveur statique,
par exemple :

```bash
python -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Hebergement

Ce dossier est un site statique pur (`index.html`, `css/`, `js/`) : il suffit
de le deposer tel quel sur n'importe quel hebergeur statique (GitHub Pages,
Netlify, Vercel, Cloudflare Pages, un simple hebergement mutualise, etc.),
sans etape de build.

## Structure

- `index.html` - page d'accueil (presentation du projet, bouton vers la simulation)
- `simulation.html` - page de l'application : canvas + conteneur du panneau lateral
- `css/landing.css` - theme et mise en page de la page d'accueil
- `css/style.css` - theme sombre de la simulation (memes couleurs que la version Java)
- `js/landingStars.js` - champ d'etoiles anime en fond de la page d'accueil
- `js/vector3d.js`, `units.js`, `body.js`, `simulation.js` - coeur physique
- `js/presets.js`, `presetBodyKind.js` - donnees et generateurs des systemes
- `js/surfaceTextures.js` - textures procedurales Terre/Lune
- `js/simulationView.js` - camera 3D, rendu Canvas 2D, interactions souris/clavier
- `js/helpModal.js` - mode d'emploi detaille (fenetre modale)
- `js/controlPanel.js` - panneau lateral (sliders, cases, boutons)
- `js/main.js` - point d'entree de la simulation
- `images/` - illustrations utilisees par la page d'accueil et le favicon
- `images/textures/` - textures photo reelles (Soleil, planetes, Lune) du systeme solaire

## Credits

Les textures photo reelles du Soleil, des 8 planetes et de la Lune
(`images/textures/`) viennent de [Solar System
Scope](https://www.solarsystemscope.com/textures/), sous licence [Attribution
4.0 International (CC BY
4.0)](https://creativecommons.org/licenses/by/4.0/).

## A savoir

Le preset "Nuage gravitationnel" (1000 corps, interactions N² a chaque
sous-pas de physique) est le plus lourd des cinq : il reste fluide sur un
poste recent mais peut ramer sur du materiel modeste, la ou l'app Java
profite du JIT et de l'echappement d'allocation de la JVM. Le reste
(binaire, triangle de Lagrange, systeme solaire reel, deviation de la
lumiere) tourne sans souci.
