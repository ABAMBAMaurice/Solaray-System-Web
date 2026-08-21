'use strict';

const MAX_TRAIL_POINTS = 500;

class Body {
    constructor(name, mass, radius, color, position, velocity) {
        this.name = name;
        this.color = color; // [r, g, b]
        this.mass = mass;
        this.radius = radius;
        this.position = position;
        this.velocity = velocity;
        this.acceleration = Vector3D.ZERO;

        /** Axial spin, purely visual (doesn't feed back into gravity). 0 = no rotation. Negative period = retrograde. */
        this.rotationAngle = 0;
        this.rotationPeriodSeconds = 0;
        /** Real obliquity to orbit, in degrees (0 = spin pole straight up, matching every
         * preset before axial tilt existed). Tilts the spin pole itself, not just a label —
         * see SimulationView's spin-basis helper. */
        this.axialTiltDeg = 0;
        /** Coarse category ('planet', 'moon', 'star', 'asteroid', 'satellite', 'other') — 'planet'/'moon' get their name shown by default (see SimulationView._drawBody). */
        this.kind = 'other';
        /** Seeds a small deterministic set of surface markings, stable frame to frame. */
        this.surfaceSeed = 0;
        /** Per-body trail visibility, set manually via the selected-body panel. Off by default. */
        this.showTrail = false;

        this._trail = [];
    }

    recordTrailPoint() {
        this._trail.push(this.position);
        if (this._trail.length > MAX_TRAIL_POINTS) {
            this._trail.shift();
        }
    }

    getTrail() {
        return this._trail;
    }

    speed() {
        return this.velocity.magnitude();
    }

    kineticEnergy() {
        return 0.5 * this.mass * this.velocity.magnitudeSquared();
    }
}
