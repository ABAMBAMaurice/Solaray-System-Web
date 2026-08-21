'use strict';

/**
 * Detailed user-manual content, shown inside the modal built by buildHelpModal(). Kept as a
 * standalone HTML string (rather than built via DOM calls, like the rest of the app) since
 * it's static long-form text, not data-driven UI.
 */
const HELP_CONTENT_HTML = `
<div class="help-toc">
  <a data-target="s-intro">Principe</a>
  <a data-target="s-camera">Camera</a>
  <a data-target="s-select">Manipuler les corps</a>
  <a data-target="s-selected">Corps selectionne</a>
  <a data-target="s-spawn">Astres predefinis</a>
  <a data-target="s-blackhole">Trou noir</a>
  <a data-target="s-params">Parametres</a>
  <a data-target="s-display">Affichage</a>
  <a data-target="s-actions">Actions</a>
  <a data-target="s-presets">Systemes predefinis</a>
  <a data-target="s-hud">Tableau de bord</a>
  <a data-target="s-shortcuts">Raccourcis</a>
  <a data-target="s-limits">Limites</a>
</div>

<h4 id="s-intro">Principe de la simulation</h4>
<p>Cette simulation reproduit la gravitation newtonienne (F = G . m1 . m2 / r&sup2;) entre un
nombre quelconque de corps, integree avec un schema de Verlet symplectique -- une methode qui
garde l'energie totale du systeme quasi constante sur le long terme, contrairement a une
integration plus naive qui la ferait lentement deriver. Chaque corps attire tous les autres a
chaque pas de temps : rien n'est scripte, tout resulte du calcul des forces.</p>
<p>L'unite de longueur du monde est le kilometre, le temps simule est en secondes. Les masses
sont saisies en kilogrammes dans l'interface mais converties en interne dans l'unite propre au
moteur physique.</p>
<p>La dynamique est relativiste (relativite restreinte) : la quantite de mouvement suit
p = &gamma;mv au lieu de p = mv, ce qui plafonne physiquement la vitesse de tout corps a
celle de la lumiere (~299 792 km/s) -- plus un corps masse s'en approche, plus il devient
difficile de l'accelerer davantage. Un photon (masse nulle) se deplace toujours exactement
a c ; la gravite peut courber sa trajectoire mais jamais changer sa vitesse. La gravite
elle-meme reste la loi de Newton classique (pas de relativite generale -- voir Limites).</p>

<h4 id="s-camera">Navigation de la camera</h4>
<ul>
  <li><strong>Clic droit + glisser</strong> : oriente la camera autour du point vise (azimut et
  elevation), a distance fixe.</li>
  <li><strong>Molette</strong> (ou pincement trackpad) : zoome / dezoome, de l'echelle de
  l'asteroide a celle du systeme solaire complet.</li>
  <li><strong>Ctrl + clic gauche + glisser</strong> : deplace la vue en panoramique. Relache
  automatiquement le suivi d'un corps en cours, pour eviter que le recentrage automatique ne
  vienne contrarier le glisse.</li>
  <li><strong>C</strong> : recentre la camera sur l'origine avec l'angle de vue par defaut et
  arrete tout suivi.</li>
  <li><strong>Shift+C</strong> : suit le corps actuellement selectionne sans changer l'angle de
  vue -- pratique pour cadrer un autre corps sans perdre son orientation. Un second Shift+C sur
  le corps deja suivi relache le suivi (la camera reste ou elle est).</li>
  <li>Selectionner un corps (clic simple) active automatiquement son suivi : il semble alors
  immobile pendant que le reste du systeme evolue autour de lui.</li>
</ul>

<h4 id="s-select">Manipuler les corps</h4>
<ul>
  <li><strong>Clic simple sur un corps</strong> : le selectionne (ouvre le panneau "Corps
  selectionne" et active le suivi camera).</li>
  <li><strong>Glisser un corps existant</strong> : le deplace instantanement vers la nouvelle
  position, sans modifier sa vitesse.</li>
  <li><strong>Glisser dans le vide</strong> (aucun corps sous le curseur) : lance un nouveau
  corps. La longueur et la direction du glisse fixent sa vitesse initiale -- une fleche et sa
  vitesse en km/h s'affichent pendant le geste.</li>
  <li><strong>Shift + clic sur un second corps</strong> : le designe comme second corps
  selectionne (anneau bleu). Une ligne pointillee et la distance en km entre les deux corps
  s'affichent alors dans la vue et dans le tableau de bord.</li>
  <li><strong>Suppr / Retour arriere</strong> : supprime le corps actuellement selectionne.</li>
</ul>

<h4 id="s-selected">Le panneau "Corps selectionne"</h4>
<p>Il apparait des qu'un corps est selectionne et permet de le regler precisement :</p>
<ul>
  <li><strong>Nom</strong> : Entree ou clic ailleurs pour valider ; un nom vide est ignore et
  l'ancien nom est restaure.</li>
  <li><strong>Pastille de couleur</strong> (a cote du nom) : change la couleur du corps --
  visible sur sa lueur (halo) et sa trainee ; sans effet sur l'apparence de la sphere pour un
  corps a texture reelle (Soleil, planetes, Lune) ou pour un trou noir, qui l'ignorent
  tous les deux.</li>
  <li><strong>Vitesse actuelle</strong> : lecture seule, mise a jour plusieurs fois par
  seconde.</li>
  <li><strong>Curseur Vitesse</strong> : impose une nouvelle vitesse en km/h en conservant la
  direction de deplacement actuelle du corps.</li>
  <li><strong>Curseurs Masse / Taille</strong> : modifient respectivement la masse (kg) et le
  rayon (km) du corps, pris en compte immediatement dans le calcul de la gravite et des
  collisions.</li>
  <li><strong>Case "Afficher la trainee de ce corps"</strong> : active ou desactive la trainee
  de ce corps precis, independamment du reglage global de longueur de trainee.</li>
  <li><strong>Bouton "Definir direction et vitesse (glisser)"</strong> : arme un glisse dans la
  vue -- peu importe ou il commence a l'ecran, son point de depart et d'arrivee fixent
  respectivement la direction et la vitesse du corps selectionne, comme un joystick.</li>
</ul>

<h4 id="s-spawn">Inserer un astre predefini</h4>
<p>Chaque bouton de cette section arme une insertion en deux temps : le prochain clic simple
dans la vue pose le corps immobile a cet endroit ; le prochain glisse le pose avec une vitesse
initiale (meme logique que pour lancer un corps generique dans le vide).</p>
<ul>
  <li><strong>Soleil</strong> : masse et rayon reels (1,989&times;10&sup3;&sup0; kg,
  696 000 km) ; texture photo reelle.</li>
  <li><strong>Terre</strong> : masse et rayon reels ; texture photo reelle, avec cycle
  jour/nuit si un Soleil est present dans la scene.</li>
  <li><strong>Lune</strong> : masse et rayon reels ; texture photo reelle.</li>
  <li><strong>ISS</strong> : dimension reelle -- environ 109 m, donc invisible sauf zoom
  extreme (c'est attendu, pas un bug).</li>
  <li><strong>Satellite</strong> : petit corps generique a l'echelle d'un satellite
  artificiel.</li>
  <li><strong>Planete</strong> : gabarit de planete rocheuse (masse et rayon proches de
  Mars).</li>
  <li><strong>Asteroide</strong> : petit corps rocheux generique.</li>
</ul>

<h4 id="s-blackhole">Trou noir parametrable</h4>
<p>Le trou noir est un corps comme les autres (il obeit aux memes lois -- ce simulateur n'a pas
de relativite) mais tres dense et rendu differemment (horizon noir avec halo). Les curseurs
Masse et Rayon sont independants ; la densite affichee en dessous (kg/m&sup3;) n'est qu'une
lecture derivee des deux, pas un reglage a part. Par defaut : environ 5 masses solaires pour un
rayon proche de son propre rayon de Schwarzschild (~15 km) -- un point de depart physiquement
plausible, dont on peut librement s'ecarter avec les curseurs. Le bouton "Inserer un trou noir"
arme son insertion, avec la meme logique clic/glisse que les autres corps predefinis.</p>

<h4 id="s-params">Parametres globaux</h4>
<ul>
  <li><strong>Constante G</strong> : force de la gravite dans toute la scene. Curseur
  logarithmique (tres large plage) -- l'augmenter accelere et resserre toutes les orbites en
  cours.</li>
  <li><strong>Masse (nouveau) / Taille (nouveau, km)</strong> : masse et rayon appliques a tout
  nouveau corps lance dans le vide ; n'affecte pas les corps deja presents.</li>
  <li><strong>Vitesse simulation</strong> : multiplicateur du temps simule par rapport au temps
  reel. Indispensable par exemple pour le systeme solaire reel, ou une annee terrestre prendrait
  sinon une annee reelle a regarder.</li>
  <li><strong>Vitesse de rotation (astres)</strong> : multiplicateur purement visuel de la
  rotation des corps sur eux-memes -- aucun effet sur la gravite ni les orbites.</li>
  <li><strong>Adoucissement gravitationnel</strong> : evite que la force explose vers l'infini
  lors d'un rapprochement extreme entre deux corps, utile pour stabiliser des systemes denses
  comme le Nuage gravitationnel. A 0, la physique est "pure" mais plus sensible aux rencontres
  tres rapprochees.</li>
  <li><strong>Case "Lancer un photon"</strong> : les prochains corps lances par glisse dans le
  vide seront des photons -- masse nulle, vitesse fixee a la vitesse de la lumiere (seule la
  direction du glisse compte, pas sa longueur).</li>
</ul>

<h4 id="s-display">Affichage</h4>
<ul>
  <li><strong>Afficher la trainee des nouveaux corps</strong> : reglage par defaut applique a
  tout corps cree ensuite ; modifiable individuellement dans le panneau "Corps
  selectionne".</li>
  <li><strong>Longueur des trainees</strong> : nombre de points de trajectoire recents affiches
  (0 = aucune trainee, jusqu'a 500).</li>
  <li><strong>Afficher les noms de tous les astres</strong> : sinon, seuls les corps
  selectionnes affichent leur nom au-dessus d'eux.</li>
  <li><strong>Fusionner les corps en collision</strong> : quand deux corps se touchent, ils
  fusionnent en un seul (masse, quantite de mouvement et volume conserves) au lieu de se
  traverser.</li>
</ul>

<h4 id="s-actions">Actions</h4>
<ul>
  <li><strong>Pause / Lecture</strong> (aussi la touche Espace) : suspend ou reprend
  l'ecoulement du temps simule ; l'affichage et la camera restent interactifs pendant la
  pause.</li>
  <li><strong>Effacer tout</strong> : retire tous les corps de la scene et remet l'energie de
  reference a zero.</li>
  <li><strong>Reinitialiser le temps</strong> : remet a zero le chrono simule (t = ...) et le
  temps reel ecoule, sans toucher aux corps, a G ni a aucun autre reglage -- utilisable a
  n'importe quel moment.</li>
  <li><strong>Reinitialiser le systeme</strong> (aussi la touche R) : recharge integralement le
  systeme predefini actuellement charge (annule tout ajout ou deplacement), remet les horloges a
  zero, et met en pause.</li>
</ul>

<h4 id="s-presets">Les 5 systemes predefinis</h4>
<ul>
  <li><strong>Binaire circulaire</strong> : deux corps de masses differentes en orbite autour de
  leur centre de masse commun, immobile -- illustre qu'un systeme a deux corps orbite toujours
  autour d'un barycentre, jamais d'un corps "fixe".</li>
  <li><strong>Triangle de Lagrange (3 corps)</strong> : trois masses egales aux sommets d'un
  triangle equilateral, chacune en orbite circulaire autour du centroide commun -- une solution
  exacte et periodique des equations de Newton (pas une approximation), connue depuis Lagrange
  (1772).</li>
  <li><strong>Systeme solaire (reel)</strong> : le Soleil, ses huit planetes et Pluton (avec
  leurs principales lunes et une ceinture de 180 asteroides), masses/distances/inclinaisons
  orbitales reelles, G physiquement exact -- les periodes orbitales sont donc correctes (la
  Terre boucle en 365,25 jours simules). Chaque corps tourne aussi sur lui-meme avec sa vraie
  inclinaison d'axe (23,4&deg; pour la Terre ; Uranus et Pluton sont bascules presque sur le
  cote, a plus de 90&deg;, exactement comme en realite). Le Soleil et les 8 planetes affichent
  leur texture photo reelle (Pluton, les autres lunes que la notre et les asteroides gardent
  une sphere de couleur unie). La vitesse de simulation est tres fortement acceleree par
  defaut, sinon une orbite terrestre prendrait une annee reelle a observer.</li>
  <li><strong>Deviation de la lumiere (photon)</strong> : un photon (masse nulle, vitesse = c)
  frole une masse tres dense et sa trajectoire se courbe, uniquement par gravitation newtonienne
  classique -- le meme calcul que Cavendish et von Soldner au 18e/19e siecle, avant Einstein.
  Cette methode ne predit que la moitie de la deviation reelle donnee par la relativite
  generale ; la masse utilisee est aussi deliberement exageree pour que la courbure soit visible
  a l'oeil (le vrai Soleil ne devie la lumiere que d'environ 1,75 seconde d'arc).</li>
  <li><strong>Nuage gravitationnel</strong> : environ 400 corps repartis dans une sphere, avec
  une rotation d'ensemble legerement sous-circulaire et aucun corps central -- observe les
  fusions former des paires puis des corps de plus en plus gros au fil du temps. C'est le preset
  le plus lourd en calcul (interactions entre toutes les paires de corps a chaque sous-pas de
  physique) : il reste fluide sur un poste recent mais peut ramer sur du materiel modeste.</li>
</ul>

<h4 id="s-hud">Lire le tableau de bord (en haut a gauche)</h4>
<ul>
  <li><strong>t = ...</strong> : date/heure simulee, comptee depuis l'an 0 (horloge
  calendaire), suivie du multiplicateur de vitesse actuel et de l'etat PAUSE le cas
  echeant.</li>
  <li><strong>Temps reel ecoule</strong> : duree reelle passee a regarder tourner la simulation,
  independamment de la vitesse choisie.</li>
  <li><strong>G, adoucissement, corps</strong> : valeurs actuelles de la constante
  gravitationnelle, du parametre d'adoucissement, et du nombre total de corps presents.</li>
  <li><strong>Echelle</strong> : rapport pixels/kilometre courant (change avec le zoom).</li>
  <li><strong>Energie totale (derive ...%)</strong> : somme de l'energie cinetique et
  potentielle du systeme. Elle devrait rester constante ; l'ecart affiche par rapport a sa
  valeur au chargement du systeme est un indicateur de precision numerique -- une derive proche
  de 0% signifie une simulation stable, une derive qui grandit vite peut signaler un G ou une
  vitesse de simulation trop extremes pour le pas de temps courant.</li>
  <li><strong>Quantite de mouvement</strong> : somme vectorielle de la quantite de mouvement de
  tous les corps -- elle devrait elle aussi rester quasi nulle ou constante (loi de
  conservation), sauf juste apres un lancer manuel qui l'a deliberement modifiee.</li>
  <li><strong>Distance ...</strong> : distance en km entre les deux corps selectionnes, si les
  deux sont definis (voir Shift+clic).</li>
  <li><strong>Camera : suivi de ...</strong> : indique le corps actuellement suivi par la
  camera, s'il y en a un.</li>
</ul>

<h4 id="s-shortcuts">Raccourcis</h4>
<table>
  <tr><th>Touche / geste</th><th>Action</th></tr>
  <tr><td>Espace</td><td>Pause / Lecture</td></tr>
  <tr><td>R</td><td>Recharger le systeme predefini actuel</td></tr>
  <tr><td>Suppr / Retour arriere</td><td>Supprimer le corps selectionne</td></tr>
  <tr><td>C</td><td>Recentrer la camera et arreter le suivi</td></tr>
  <tr><td>Shift+C</td><td>Suivre / relacher le suivi du corps selectionne</td></tr>
  <tr><td>Clic gauche sur un corps</td><td>Selectionner (active le suivi camera)</td></tr>
  <tr><td>Clic gauche + glisser (vide)</td><td>Lancer un nouveau corps</td></tr>
  <tr><td>Clic gauche + glisser (sur un corps)</td><td>Deplacer ce corps</td></tr>
  <tr><td>Clic droit + glisser</td><td>Orienter la camera</td></tr>
  <tr><td>Ctrl + clic gauche + glisser</td><td>Panoramique (relache le suivi)</td></tr>
  <tr><td>Molette</td><td>Zoomer / dezoomer</td></tr>
  <tr><td>Shift + clic</td><td>Designer un second corps (mesure de distance)</td></tr>
</table>

<h4 id="s-limits">Limites et remarques</h4>
<ul>
  <li>Relativite restreinte, pas generale : la vitesse de tout corps reste physiquement
  plafonnee a c (voir plus haut), mais la gravite elle-meme reste la loi de Newton
  classique -- pas de courbure de l'espace-temps, donc pas d'effets comme la precession
  du perihelie de Mercure.</li>
  <li>L'adoucissement gravitationnel evite les forces infinies lors des rencontres tres
  rapprochees, mais reste une approximation : desactive (0), des collisions violentes peuvent
  produire des vitesses tres elevees.</li>
  <li>Le Nuage gravitationnel (400 corps, interactions completes a chaque sous-pas) est le
  preset le plus exigeant en calcul et peut ramer sur du materiel modeste.</li>
  <li>Eclipses : un corps a texture reelle proche d'un autre (typiquement une planete et ses
  lunes) peut projeter une vraie ombre avec penombre sur celui-ci -- observable par exemple
  en zoomant sur la Lune pendant une eclipse dans le preset "Systeme solaire (reel)". Ce test
  n'est fait qu'entre corps suffisamment proches, pas sur toute la scene.</li>
</ul>
`;

/**
 * Builds the help overlay once, appended directly to document.body (outside #app) so it floats
 * above both the canvas and the side panel regardless of their own layout/scroll state. Returns
 * {open, close} for the trigger button in ControlPanel to call.
 */
function buildHelpModal() {
    const overlay = document.createElement('div');
    overlay.className = 'help-overlay';

    const modal = document.createElement('div');
    modal.className = 'help-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', "Mode d'emploi");
    overlay.appendChild(modal);

    const header = document.createElement('div');
    header.className = 'help-header';
    const title = document.createElement('div');
    title.className = 'help-title';
    title.textContent = "Mode d'emploi";
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'help-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Fermer');
    header.appendChild(title);
    header.appendChild(closeBtn);
    modal.appendChild(header);

    const body = document.createElement('div');
    body.className = 'help-body';
    body.innerHTML = HELP_CONTENT_HTML;
    modal.appendChild(body);

    // SimulationView's keyboard shortcuts (Space, R, Delete...) listen on window
    // regardless of DOM overlays, so this flag is how it knows to stand down
    // while the modal covers the screen.
    function close() {
        overlay.classList.remove('open');
        document.body.classList.remove('help-modal-open');
    }
    function open() {
        overlay.classList.add('open');
        document.body.classList.add('help-modal-open');
        body.scrollTop = 0;
    }

    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            close();
        }
    });
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' && overlay.classList.contains('open')) {
            close();
        }
    });
    // Table-of-contents links scroll within the modal instead of navigating the page.
    body.addEventListener('click', (e) => {
        const link = e.target.closest('a[data-target]');
        if (link == null) {
            return;
        }
        e.preventDefault();
        const target = body.querySelector('#' + link.dataset.target);
        if (target != null) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    document.body.appendChild(overlay);

    return { open, close };
}
