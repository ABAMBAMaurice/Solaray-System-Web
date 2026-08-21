'use strict';

/**
 * A named, ready-to-place real-world body type for the "Corps predefinis" insertion buttons.
 * Naming one "Terre" or "Lune" also makes it pick up SimulationView's special textured
 * rendering for free, since that keys off the body's name.
 */
class PresetBodyKind {
    constructor(name, massKg, radiusKm, color, rotationPeriodHours, kind, axialTiltDeg = 0) {
        this.name = name;
        this.massKg = massKg;
        this.radiusKm = radiusKm;
        this.color = color;
        this.rotationPeriodHours = rotationPeriodHours;
        this.kind = kind;
        this.axialTiltDeg = axialTiltDeg;
    }

    create(position, velocity) {
        const body = new Body(this.name, Units.kgToInternalMass(this.massKg), this.radiusKm, this.color, position, velocity);
        body.rotationPeriodSeconds = this.rotationPeriodHours * 3600.0;
        body.rotationAngle = randomInitialPhase();
        body.surfaceSeed = randomSeed();
        body.kind = this.kind;
        body.axialTiltDeg = this.axialTiltDeg;
        return body;
    }
}

// Real masses/radii/rotation periods where they exist; ISS and Satellite use nominal
// real-world-scale values (a literal ISS is ~109m across, far too small to render as
// more than a speck except at extreme zoom — that's expected/realistic, not a bug).
// kind drives default name-label visibility (see SimulationView._drawBody): only
// 'planet'/'moon' bodies get their name shown without selecting them or ticking
// "Afficher les noms de tous les astres". axialTiltDeg is the real obliquity to orbit,
// same convention as Presets.js's REAL_PLANETS (see the comment there).
PresetBodyKind.SOLEIL = new PresetBodyKind('Soleil', 1.989e30, 696000, [255, 214, 100], 609.12, 'star', 7.25);
PresetBodyKind.TERRE = new PresetBodyKind('Terre', 5.972e24, 6371, [90, 160, 255], 23.934, 'planet', 23.44);
PresetBodyKind.LUNE = new PresetBodyKind('Lune', 7.342e22, 1737, [210, 210, 210], 655.7, 'moon');
PresetBodyKind.ISS = new PresetBodyKind('ISS', 419725, 0.109, [220, 220, 230], 1.585, 'satellite');
PresetBodyKind.SATELLITE = new PresetBodyKind('Satellite', 1500, 0.02, [200, 200, 210], 4.0, 'satellite');
PresetBodyKind.PLANETE = new PresetBodyKind('Planete', 6.417e23, 3390, [220, 100, 70], 24.623, 'planet', 25.19);
PresetBodyKind.ASTEROIDE = new PresetBodyKind('Asteroide', 1.0e16, 10, [150, 140, 125], 6.0, 'asteroid');
