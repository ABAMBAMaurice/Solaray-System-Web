'use strict';

/**
 * Builds the side control panel as plain DOM, mirroring ControlPanel.java's layout,
 * sections, labels and slider ranges 1:1 (Swing JSlider/JTextField/JCheckBox/JButton
 * -> styled <input type="range">/<input type="text">/<input type="checkbox">/<button>).
 */
function buildControlPanel(root, sim) {
    root.innerHTML = '';
    root.classList.add('control-panel');

    const backLink = document.createElement('a');
    backLink.href = 'index.html';
    backLink.className = 'back-home-link';
    backLink.textContent = '← Accueil';
    root.appendChild(backLink);

    const title = el('div', 'title', 'Bac a sable gravitationnel');
    root.appendChild(title);

    const helpModal = buildHelpModal();
    const helpButton = button("Mode d'emploi détaillé", () => helpModal.open());
    helpButton.classList.add('help-button');
    root.appendChild(helpButton);

    // ---- Parametres ----
    const gSlider = new LogSlider('Constante G', 1e-10, 100000, sim.getG(), (v) => sim.setG(v));
    const massSlider0 = massSlider('Masse (nouveau)', 1, 1.0e21, 2000, (v) => sim.setSpawnMass(v));
    const sizeSlider0 = new LogSlider('Taille (nouveau, km)', 0.1, 2_000_000, 2.0, (v) => sim.setSpawnRadius(v));
    const speedSlider = new LogSlider('Vitesse simulation', 1e-6, 2_000_000_000, sim.getSimulationSpeed(), (v) => sim.setSimulationSpeed(v));
    const rotationSpeedSlider = new LogSlider('Vitesse de rotation (astres)', 0.001, 10_000, sim.getRotationSpeedMultiplier(), (v) => sim.setRotationSpeedMultiplier(v));
    const softeningSlider = new LinearSlider('Adoucissement gravitationnel', 0, 40, Math.trunc(sim.getSoftening()), (v) => sim.setSoftening(v));
    const photonCheckbox = checkBox('Lancer un photon (masse nulle, vitesse = c)', false, (v) => sim.setSpawnAsPhoton(v));

    root.appendChild(sectionCard('Parametres', [
        gSlider.element, massSlider0.element, sizeSlider0.element, speedSlider.element,
        rotationSpeedSlider.element, softeningSlider.element, photonCheckbox,
    ], true));

    // ---- Affichage ----
    const trailLengthSlider = new LinearSlider('Longueur des trainees', 0, 500, sim.getTrailLength(), (v) => sim.setTrailLength(v));
    const mergeCheckBox = checkBox('Fusionner les corps en collision', sim.isCollisionMergingEnabled(), (v) => sim.setCollisionMergingEnabled(v));

    root.appendChild(sectionCard('Affichage', [
        checkBox('Afficher la trainee des nouveaux corps', false, (v) => sim.setShowTrails(v)),
        trailLengthSlider.element,
        checkBox('Afficher les noms de tous les astres', false, (v) => sim.setShowAllNames(v)),
        mergeCheckBox,
    ], true));

    sim.setOnPresetLoaded(() => {
        gSlider.setValue(sim.getG());
        speedSlider.setValue(sim.getSimulationSpeed());
        trailLengthSlider.setValue(sim.getTrailLength());
        mergeCheckBox.checked = sim.isCollisionMergingEnabled();
    });

    // ---- Corps selectionne ----
    root.appendChild(sectionCard('Corps selectionne', [selectionCardBody(sim)]));

    // ---- Inserer un astre predefini ----
    root.appendChild(sectionCard('Inserer un astre predefini', [
        button('Soleil', () => sim.armPresetSpawn(PresetBodyKind.SOLEIL)),
        button('Terre', () => sim.armPresetSpawn(PresetBodyKind.TERRE)),
        button('Lune', () => sim.armPresetSpawn(PresetBodyKind.LUNE)),
        button('ISS', () => sim.armPresetSpawn(PresetBodyKind.ISS)),
        button('Satellite', () => sim.armPresetSpawn(PresetBodyKind.SATELLITE)),
        button('Planete', () => sim.armPresetSpawn(PresetBodyKind.PLANETE)),
        button('Asteroide', () => sim.armPresetSpawn(PresetBodyKind.ASTEROIDE)),
        helpText('Puis clic = pose immobile, glisser = pose avec vitesse.'),
    ], true));

    // ---- Trou noir ----
    const blackHoleDensityLabel = valueLabel();
    blackHoleDensityLabel.classList.add('muted');
    blackHoleDensityLabel.textContent = formatDensity(sim.getBlackHoleDensityKgPerM3());
    const blackHoleMassSlider = new LogSlider('Masse trou noir (kg)', 1e28, 1e42, sim.getBlackHoleMassKg(),
        (kg) => {
            sim.setBlackHoleMassKg(kg);
            blackHoleDensityLabel.textContent = formatDensity(sim.getBlackHoleDensityKgPerM3());
        }, Units.formatKg);
    const blackHoleRadiusSlider = new LogSlider('Rayon trou noir (km)', 0.001, 1_000_000, sim.getBlackHoleRadiusKm(),
        (km) => {
            sim.setBlackHoleRadiusKm(km);
            blackHoleDensityLabel.textContent = formatDensity(sim.getBlackHoleDensityKgPerM3());
        });

    root.appendChild(sectionCard('Trou noir (parametrable)', [
        blackHoleMassSlider.element, blackHoleRadiusSlider.element, blackHoleDensityLabel,
        button('Inserer un trou noir', () => sim.armBlackHoleSpawn()),
        helpText('Puis clic = pose immobile, glisser = pose avec vitesse.'),
    ], true));

    // ---- Action ----
    root.appendChild(sectionCard('Action', [
        button('Pause / Lecture', () => sim.togglePause()),
        button('Recentrer la camera', () => sim.recenterCamera()),
        button('Effacer tout', () => sim.clearBodies()),
        button('Reinitialiser le temps', () => sim.resetElapsedTime()),
        button('Reinitialiser le systeme', () => sim.resetSystem()),
    ]));

    // ---- Systemes predefinis ----
    const eclipseButton = button('Eclipse solaire (vue depuis la Terre)', () => sim.loadSolarEclipsePreset());
    eclipseButton.classList.add('special-button');
    root.appendChild(sectionCard('Systemes predefinis', [
        button('Binaire circulaire', () => sim.loadBinaryPreset()),
        button('Triangle de Lagrange (3 corps)', () => sim.loadThreeBodyPreset()),
        button('Systeme solaire (reel)', () => sim.loadStarSystemPreset()),
        button('Deviation de la lumiere (photon)', () => sim.loadPhotonDeflectionPreset()),
        button('Nuage gravitationnel', () => sim.loadGravityCloudPreset()),
        eclipseButton,
    ]));
}

function selectionCardBody(sim) {
    const wrap = el('div', 'selection-card');

    const none = el('div', 'muted help-text',
        'Clique sur un corps dans la simulation pour modifier son nom, sa couleur, sa masse, sa taille et sa vitesse.');

    const selected = el('div', 'selected-body-form');

    const nameField = editableField();
    nameField.classList.add('name-field');

    const commitName = () => {
        const trimmed = nameField.value.trim();
        const current = sim.getSelectedBody();
        if (current == null) {
            return;
        }
        if (trimmed !== '') {
            sim.setSelectedBodyName(trimmed);
        } else {
            nameField.value = current.name;
        }
    };
    nameField.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitName(); });
    nameField.addEventListener('blur', commitName);

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'color-input';
    colorInput.title = 'Couleur';
    colorInput.addEventListener('input', () => sim.setSelectedBodyColor(ColorUtil.hexToRgb(colorInput.value)));

    const nameRow = el('div', 'name-color-row');
    nameRow.appendChild(nameField);
    nameRow.appendChild(colorInput);

    const speedLabel = valueLabel();
    speedLabel.classList.add('muted');
    speedLabel.textContent = 'Vitesse actuelle : -';

    const speedSlider = speedSliderControl('Vitesse', 1, 50_000_000, 100000, (kmh) => sim.setSelectedBodySpeed(Units.kmPerHourToKmPerSecond(kmh)));
    const massSlider0 = massSlider('Masse', 1, 1.0e21, 1000, (v) => sim.setSelectedBodyMass(v));
    const sizeSlider = new LogSlider('Taille (km)', 0.1, 2_000_000, 2.0, (v) => sim.setSelectedBodySize(v));
    const trailCheckBox = checkBox('Afficher la trainee de ce corps', false, (v) => sim.setSelectedBodyShowTrail(v));

    selected.appendChild(nameRow);
    selected.appendChild(spacer(8));
    selected.appendChild(speedLabel);
    selected.appendChild(speedSlider.element);
    selected.appendChild(massSlider0.element);
    selected.appendChild(sizeSlider.element);
    selected.appendChild(trailCheckBox);
    selected.appendChild(spacer(8));
    selected.appendChild(button('Definir direction et vitesse (glisser)', () => sim.armVelocityAssignment()));
    selected.appendChild(button('Suivre / relacher la camera', () => sim.toggleFollowSelected()));
    selected.appendChild(button('Supprimer ce corps', () => sim.deleteSelectedBody()));

    wrap.appendChild(none);
    wrap.appendChild(selected);
    selected.style.display = 'none';

    sim.setOnSelectionChanged((body) => {
        if (body == null) {
            none.style.display = '';
            selected.style.display = 'none';
        } else {
            nameField.value = body.name;
            colorInput.value = ColorUtil.rgbToHex(body.color);
            speedSlider.setValue(Units.kmPerSecondToKmPerHour(body.speed()));
            massSlider0.setValue(Units.internalMassToKg(body.mass));
            sizeSlider.setValue(body.radius);
            trailCheckBox.checked = body.showTrail;
            none.style.display = 'none';
            selected.style.display = '';
        }
    });

    setInterval(() => {
        const current = sim.getSelectedBody();
        if (current != null) {
            const kmh = Units.kmPerSecondToKmPerHour(current.speed());
            speedLabel.textContent = `Vitesse actuelle : ${Fmt.grouped0(kmh)} km/h`;
        }
    }, 120);

    return wrap;
}

// ---- Small DOM helpers ----

function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
}

function spacer(px) {
    const s = el('div');
    s.style.height = px + 'px';
    return s;
}

/**
 * A collapsible section: clicking the header toggles a 'collapsed' class that hides
 * everything below it (see .card.collapsed in style.css) — how the side panel keeps
 * every setting reachable without a permanently long scroll. startCollapsed sets the
 * initial state; the panel is rebuilt fresh on load, so nothing needs to persist it.
 */
function sectionCard(titleText, children, startCollapsed = false) {
    const card = el('div', 'card');
    if (startCollapsed) {
        card.classList.add('collapsed');
    }

    const header = el('div', 'section-header');
    header.appendChild(el('div', 'section-label', titleText.toUpperCase()));
    header.appendChild(el('span', 'section-chevron', '▾'));
    header.addEventListener('click', () => card.classList.toggle('collapsed'));
    card.appendChild(header);

    // The extra inner wrapper is what makes the CSS grid-template-rows collapse
    // animation possible (see .section-content in style.css) — the outer element is
    // the animated grid track, the inner one is what gets clipped as it shrinks.
    const content = el('div', 'section-content');
    const inner = el('div', 'section-content-inner');
    for (const child of children) {
        inner.appendChild(child);
    }
    content.appendChild(inner);
    card.appendChild(content);

    return card;
}

function valueLabel() {
    return el('div', 'value-label');
}

function helpText(text) {
    return el('div', 'muted help-text', text);
}

function formatDensity(kgPerM3) {
    return `Densite : ${Fmt.sci(kgPerM3, 3)} kg/m³`;
}

function checkBox(label, initial, onChange) {
    const wrap = el('label', 'checkbox-row');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = initial;
    input.addEventListener('change', () => onChange(input.checked));
    const box = el('span', 'checkbox-box');
    const text = el('span', 'checkbox-label', label);
    wrap.appendChild(input);
    wrap.appendChild(box);
    wrap.appendChild(text);
    // Expose the underlying input's checked state directly on the wrapper for
    // callers that want to set it programmatically (mirrors JCheckBox.setSelected).
    Object.defineProperty(wrap, 'checked', {
        get: () => input.checked,
        set: (v) => { input.checked = v; },
    });
    return wrap;
}

function button(label, action) {
    const b = el('button', 'flat-button', label);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
}

function editableField() {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'text-field';
    return input;
}

/**
 * A LogSlider that operates on real kilograms while feeding the (unchanged)
 * internal mass unit to the simulation.
 */
function massSlider(label, minInternal, maxInternal, initialInternal, onInternalChange) {
    return new LogSlider(label,
        Units.internalMassToKg(minInternal), Units.internalMassToKg(maxInternal), Units.internalMassToKg(initialInternal),
        (kg) => onInternalChange(Units.kgToInternalMass(kg)), Units.formatKg);
}

/**
 * A LogSlider that operates on km/h while feeding km/s (the simulation's native
 * velocity unit) to the callback.
 */
function speedSliderControl(label, minKmh, maxKmh, initialKmh, onKmhChange) {
    return new LogSlider(label, minKmh, maxKmh, initialKmh, onKmhChange, (kmh) => `${Fmt.grouped0(kmh)} km/h`);
}

/**
 * A slider with a logarithmic mapping, for parameters that span a wide range (mass,
 * G, speed) — paired with a text field so exact values can be typed in directly.
 */
class LogSlider {
    static STEPS = 1000;

    constructor(label, min, max, initial, onChange, tooltipFn = null) {
        this.min = min;
        this.max = max;
        this.onChange = onChange;
        this.tooltipFn = tooltipFn;
        this.silent = false;
        this.lastValue = initial;

        this.element = el('div', 'slider-control');
        const nameLabel = valueLabel();
        nameLabel.textContent = label;

        this.field = editableField();
        this.range = document.createElement('input');
        this.range.type = 'range';
        this.range.min = '0';
        this.range.max = String(LogSlider.STEPS);
        this.range.step = '1';
        this.range.className = 'flat-range';

        this.field.addEventListener('keydown', (e) => { if (e.key === 'Enter') this._commitField(); });
        this.field.addEventListener('blur', () => this._commitField());
        this.range.addEventListener('input', () => {
            if (this.silent) return;
            const value = this._valueFromSlider(Number(this.range.value));
            this._updateDisplay(value);
            this.onChange(value);
        });

        this.element.appendChild(nameLabel);
        this.element.appendChild(this.field);
        this.element.appendChild(this.range);
        this.setValue(initial);
    }

    setValue(value) {
        const clamped = Math.max(this.min, Math.min(this.max, value));
        this.silent = true;
        this.range.value = String(this._sliderFromValue(clamped));
        this._updateFill();
        this.silent = false;
        this._updateDisplay(clamped);
    }

    _commitField() {
        const typed = parseFloat(this.field.value.trim());
        if (Number.isNaN(typed)) {
            this._updateDisplay(this.lastValue);
            return;
        }
        const clamped = Math.max(this.min, Math.min(this.max, typed));
        this.silent = true;
        this.range.value = String(this._sliderFromValue(clamped));
        this._updateFill();
        this.silent = false;
        this._updateDisplay(clamped);
        this.onChange(clamped);
    }

    _sliderFromValue(value) {
        const t = Math.log(value / this.min) / Math.log(this.max / this.min);
        return Math.round(t * LogSlider.STEPS);
    }

    _valueFromSlider(position) {
        const t = position / LogSlider.STEPS;
        return this.min * Math.pow(this.max / this.min, t);
    }

    _updateFill() {
        const pct = (Number(this.range.value) / LogSlider.STEPS) * 100;
        this.range.style.setProperty('--fill', pct + '%');
    }

    _updateDisplay(value) {
        this.lastValue = value;
        this.field.value = String(value);
        if (this.tooltipFn) {
            this.field.title = this.tooltipFn(value);
        }
        this._updateFill();
    }
}

/**
 * A slider with a plain linear mapping and an editable field, for naturally
 * bounded integer parameters.
 */
class LinearSlider {
    constructor(label, min, max, initial, onChange) {
        this.min = min;
        this.max = max;
        this.onChange = onChange;
        this.silent = false;

        this.element = el('div', 'slider-control');
        const nameLabel = valueLabel();
        nameLabel.textContent = label;

        this.field = editableField();
        this.range = document.createElement('input');
        this.range.type = 'range';
        this.range.min = String(min);
        this.range.max = String(max);
        this.range.step = '1';
        this.range.value = String(initial);
        this.range.className = 'flat-range';

        this.field.addEventListener('keydown', (e) => { if (e.key === 'Enter') this._commitField(); });
        this.field.addEventListener('blur', () => this._commitField());
        this.range.addEventListener('input', () => {
            if (this.silent) return;
            const value = Number(this.range.value);
            this.field.value = String(value);
            this._updateFill();
            this.onChange(value);
        });

        this.element.appendChild(nameLabel);
        this.element.appendChild(this.field);
        this.element.appendChild(this.range);
        this.field.value = String(initial);
        this._updateFill();
    }

    setValue(value) {
        const clamped = Math.max(this.min, Math.min(this.max, Math.round(value)));
        this.silent = true;
        this.range.value = String(clamped);
        this._updateFill();
        this.silent = false;
        this.field.value = String(clamped);
    }

    _commitField() {
        const typed = Math.round(parseFloat(this.field.value.trim()));
        if (Number.isNaN(typed)) {
            this.field.value = this.range.value;
            return;
        }
        const clamped = Math.max(this.min, Math.min(this.max, typed));
        this.silent = true;
        this.range.value = String(clamped);
        this._updateFill();
        this.silent = false;
        this.field.value = String(clamped);
        this.onChange(clamped);
    }

    _updateFill() {
        const pct = ((Number(this.range.value) - this.min) / (this.max - this.min)) * 100;
        this.range.style.setProperty('--fill', pct + '%');
    }
}

