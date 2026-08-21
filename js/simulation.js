'use strict';

/**
 * Integrates Newton's law of universal gravitation (F = G m1 m2 / r^2) for an
 * arbitrary set of bodies using velocity Verlet, a symplectic integrator that
 * keeps total energy bounded over long simulated times instead of drifting
 * away as plain Euler integration would.
 *
 * The O(bodies^2) inner loops (acceleration, collision distance checks, potential
 * energy) work on raw numbers via reusable Float64Array scratch buffers instead of
 * allocating a Vector3D per pairwise interaction. Java's escape analysis absorbs
 * that allocation rate for free; V8 doesn't, and at a few hundred bodies the GC
 * pressure from millions of tiny per-frame objects is enough to visibly stall
 * the browser. Only one Vector3D is built per body per step (not per pair) — the
 * physics and its results are unchanged, this only avoids the allocation trap.
 */
class NewtonianSimulation {
    constructor(g, bodies) {
        this.g = g;
        this.softening = 0;
        this.collisionMergingEnabled = true;
        // Purely visual multiplier on axial spin rate — independent of the orbital time
        // acceleration (simulationSpeed), since rotation never feeds back into gravity.
        this.rotationSpeedMultiplier = 1.0;
        this.bodies = bodies;
        this.elapsedTime = 0;

        this._scratchSize = 0;
        this._ax = new Float64Array(0);
        this._ay = new Float64Array(0);
        this._az = new Float64Array(0);
        this._prevAx = new Float64Array(0);
        this._prevAy = new Float64Array(0);
        this._prevAz = new Float64Array(0);

        this._recomputeAccelerations();
    }

    getBodies() {
        return this.bodies;
    }

    getG() {
        return this.g;
    }

    setG(g) {
        this.g = g;
    }

    getSoftening() {
        return this.softening;
    }

    setSoftening(softening) {
        this.softening = Math.max(0, softening);
    }

    isCollisionMergingEnabled() {
        return this.collisionMergingEnabled;
    }

    setCollisionMergingEnabled(enabled) {
        this.collisionMergingEnabled = enabled;
    }

    getRotationSpeedMultiplier() {
        return this.rotationSpeedMultiplier;
    }

    setRotationSpeedMultiplier(multiplier) {
        this.rotationSpeedMultiplier = multiplier;
    }

    addBody(body) {
        this.bodies.push(body);
        this._recomputeAccelerations();
    }

    removeBody(body) {
        const idx = this.bodies.indexOf(body);
        if (idx >= 0) {
            this.bodies.splice(idx, 1);
        }
    }

    clearBodies() {
        this.bodies.length = 0;
    }

    loadBodies(newBodies) {
        this.bodies.length = 0;
        for (const b of newBodies) {
            this.bodies.push(b);
        }
        this._recomputeAccelerations();
        this.elapsedTime = 0;
    }

    getElapsedTime() {
        return this.elapsedTime;
    }

    /** Zeroes the simulated-time clock without touching bodies, G, or any other state. */
    resetElapsedTime() {
        this.elapsedTime = 0;
    }

    _ensureScratch(n) {
        if (this._scratchSize < n) {
            this._ax = new Float64Array(n);
            this._ay = new Float64Array(n);
            this._az = new Float64Array(n);
            this._prevAx = new Float64Array(n);
            this._prevAy = new Float64Array(n);
            this._prevAz = new Float64Array(n);
            this._scratchSize = n;
        }
    }

    step(dt) {
        if (this._handleCollisions()) {
            // A merge changed a survivor's mass/position without touching its stored
            // acceleration, which was computed for its old (pre-merge) self. Using that
            // stale value below would inject a phantom, un-cancelled kick — silently
            // breaking momentum conservation — so refresh it before integrating.
            this._recomputeAccelerations();
        }

        const bodies = this.bodies;
        const n = bodies.length;
        this._ensureScratch(n);
        const prevAx = this._prevAx, prevAy = this._prevAy, prevAz = this._prevAz;

        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            const a = b.acceleration;
            prevAx[i] = a.x;
            prevAy[i] = a.y;
            prevAz[i] = a.z;
            const p = b.position;
            const v = b.velocity;
            const halfDtDt = 0.5 * dt * dt;
            b.position = new Vector3D(
                p.x + v.x * dt + a.x * halfDtDt,
                p.y + v.y * dt + a.y * halfDtDt,
                p.z + v.z * dt + a.z * halfDtDt);
        }

        this._recomputeAccelerations();

        const rotMult = this.rotationSpeedMultiplier;
        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            const a = b.acceleration;
            const v = b.velocity;
            const halfDt = 0.5 * dt;
            b.velocity = new Vector3D(
                v.x + (prevAx[i] + a.x) * halfDt,
                v.y + (prevAy[i] + a.y) * halfDt,
                v.z + (prevAz[i] + a.z) * halfDt);
            if (b.rotationPeriodSeconds !== 0) {
                const angularSpeed = 2 * Math.PI / b.rotationPeriodSeconds;
                b.rotationAngle = mod(b.rotationAngle + angularSpeed * dt * rotMult, 2 * Math.PI);
            }
        }

        this.elapsedTime += dt;
    }

    _recomputeAccelerations() {
        const bodies = this.bodies;
        const n = bodies.length;
        this._ensureScratch(n);
        const ax = this._ax, ay = this._ay, az = this._az;
        ax.fill(0, 0, n);
        ay.fill(0, 0, n);
        az.fill(0, 0, n);

        const g = this.g;
        const softeningSq = this.softening * this.softening;

        for (let i = 0; i < n; i++) {
            const a = bodies[i];
            const apx = a.position.x, apy = a.position.y, apz = a.position.z;
            const aMass = a.mass;
            for (let j = i + 1; j < n; j++) {
                const b = bodies[j];

                const dx = b.position.x - apx;
                const dy = b.position.y - apy;
                const dz = b.position.z - apz;
                // Plummer softening: F = G m1 m2 r / (r^2 + eps^2)^1.5, the standard
                // way N-body codes avoid a diverging force at very close encounters
                // while leaving distant orbits (r >> eps) essentially unchanged.
                const softenedSquared = dx * dx + dy * dy + dz * dz + softeningSq + 1e-6;
                const invDist = 1.0 / Math.sqrt(softenedSquared);
                const ux = dx * invDist, uy = dy * invDist, uz = dz * invDist;

                // Acceleration a = G*otherMass/r^2 doesn't involve the accelerated body's
                // own mass at all (it would cancel out of F=ma), so computing it this way
                // — instead of a shared force divided by each mass — stays correct even
                // for a massless body (e.g. a photon), which a force-based formula could
                // only reach via a 0/0 division.
                const fa = g * b.mass / softenedSquared;
                const fb = g * aMass / softenedSquared;
                ax[i] += ux * fa; ay[i] += uy * fa; az[i] += uz * fa;
                ax[j] -= ux * fb; ay[j] -= uy * fb; az[j] -= uz * fb;
            }
        }

        for (let i = 0; i < n; i++) {
            bodies[i].acceleration = new Vector3D(ax[i], ay[i], az[i]);
        }
    }

    _handleCollisions() {
        if (!this.collisionMergingEnabled) {
            return false;
        }
        const bodies = this.bodies;
        let anyMerged = false;
        for (let i = 0; i < bodies.length; i++) {
            for (let j = bodies.length - 1; j > i; j--) {
                const a = bodies[i];
                const b = bodies[j];
                const dx = a.position.x - b.position.x;
                const dy = a.position.y - b.position.y;
                const dz = a.position.z - b.position.z;
                const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (distance < a.radius + b.radius) {
                    merge(a, b);
                    bodies.splice(j, 1);
                    anyMerged = true;
                }
            }
        }
        return anyMerged;
    }

    totalKineticEnergy() {
        let sum = 0;
        for (const b of this.bodies) {
            sum += b.kineticEnergy();
        }
        return sum;
    }

    totalPotentialEnergy() {
        let sum = 0;
        const bodies = this.bodies;
        const g = this.g;
        const softeningSq = this.softening * this.softening;
        for (let i = 0; i < bodies.length; i++) {
            const a = bodies[i];
            for (let j = i + 1; j < bodies.length; j++) {
                const b = bodies[j];
                const dx = a.position.x - b.position.x;
                const dy = a.position.y - b.position.y;
                const dz = a.position.z - b.position.z;
                const softenedDistance = Math.sqrt(dx * dx + dy * dy + dz * dz + softeningSq + 1e-6);
                sum -= g * a.mass * b.mass / softenedDistance;
            }
        }
        return sum;
    }

    totalEnergy() {
        return this.totalKineticEnergy() + this.totalPotentialEnergy();
    }

    totalMomentum() {
        let sum = Vector3D.ZERO;
        for (const b of this.bodies) {
            sum = sum.add(b.velocity.scale(b.mass));
        }
        return sum;
    }

    centerOfMass() {
        let totalMass = 0;
        let weighted = Vector3D.ZERO;
        for (const b of this.bodies) {
            weighted = weighted.add(b.position.scale(b.mass));
            totalMass += b.mass;
        }
        return weighted.scale(1.0 / totalMass);
    }
}

function mod(value, modulus) {
    return ((value % modulus) + modulus) % modulus;
}

/**
 * Merges b into a: conserves total mass, momentum and volume (assuming equal
 * density).
 */
function merge(a, b) {
    const totalMass = a.mass + b.mass;
    const mergedRadius = Math.cbrt(Math.pow(a.radius, 3) + Math.pow(b.radius, 3));

    if (totalMass > 0) {
        const momentum = a.velocity.scale(a.mass).add(b.velocity.scale(b.mass));
        a.position = a.position.scale(a.mass / totalMass).add(b.position.scale(b.mass / totalMass));
        a.velocity = momentum.scale(1.0 / totalMass);
    }
    // else: two massless bodies (e.g. photons) colliding — nothing to weight by,
    // so a simply keeps its own position/velocity instead of a 0/0 division.
    a.mass = totalMass;
    a.radius = mergedRadius;
}
