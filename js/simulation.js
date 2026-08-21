'use strict';

/**
 * Integrates Newton's law of universal gravitation (F = G m1 m2 / r^2) for an
 * arbitrary set of bodies, with special-relativistic dynamics on top: velocity is
 * integrated as momentum (p = gamma*m*v) rather than the classical v += a*dt, via a
 * kick-drift-kick leapfrog (the momentum-space equivalent of the velocity-Verlet
 * scheme this replaces — same 2nd-order accuracy and time-reversibility, same energy
 * behavior bounded over long simulated times instead of drifting away as plain Euler
 * integration would). No speed ever needs clamping: for any finite momentum kick, the
 * gamma->v conversion (see relativisticKick below) mathematically keeps |v| < c on its
 * own. Gravity itself is still the plain Newtonian force law above, not general
 * relativity (spacetime curvature) — this is "fast things can't exceed light speed",
 * not "mass bends spacetime".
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
        const c = Units.SPEED_OF_LIGHT_KM_S;
        const halfDt = 0.5 * dt;

        // Velocity is normally only ever changed by the relativistic kicks below, which
        // can't produce |v| >= c for a finite kick — but it can also be set directly,
        // bypassing this integrator entirely (drag-launch, the speed slider, "Definir
        // direction et vitesse"), and at extreme zoom-out a drag can in principle imply a
        // velocity at or past c. Clamp defensively before computing any gamma factor below,
        // which would otherwise divide by zero or go complex at v >= c.
        const cLimit = c * 0.999999;
        const cLimitSq = cLimit * cLimit;
        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            if (b.mass > 0 && b.velocity.magnitudeSquared() >= cLimitSq) {
                b.velocity = b.velocity.normalize().scale(cLimit);
            }
        }

        // Kick-drift-kick leapfrog: a half-step velocity kick from the acceleration at the
        // current positions, a full position drift using that half-kicked velocity, then a
        // second half-kick from the acceleration at the new positions. This is the
        // momentum-space equivalent of velocity-Verlet — same order, same
        // time-reversibility — generalized to relativistic kicks (see relativisticKick).
        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            b.velocity = b.mass > 0
                ? relativisticKick(b.velocity, b.acceleration, halfDt, c)
                : masslessKick(b.velocity, b.acceleration, halfDt, c);
        }

        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            const p = b.position;
            const v = b.velocity;
            b.position = new Vector3D(p.x + v.x * dt, p.y + v.y * dt, p.z + v.z * dt);
        }

        this._recomputeAccelerations();

        const rotMult = this.rotationSpeedMultiplier;
        for (let i = 0; i < n; i++) {
            const b = bodies[i];
            b.velocity = b.mass > 0
                ? relativisticKick(b.velocity, b.acceleration, halfDt, c)
                : masslessKick(b.velocity, b.acceleration, halfDt, c);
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
        const c = Units.SPEED_OF_LIGHT_KM_S;
        let sum = Vector3D.ZERO;
        for (const b of this.bodies) {
            if (b.mass > 0) {
                const gamma = 1 / Math.sqrt(1 - b.velocity.magnitudeSquared() / (c * c));
                sum = sum.add(b.velocity.scale(gamma * b.mass));
            } else {
                // A photon's momentum is E/c in its direction of travel; this sim has no
                // separate notion of photon energy, so (unlike a massive body, where mass
                // is still meaningful) there's nothing non-arbitrary to weight it by here.
                // Already the case classically (p = m*v = 0 for m = 0) — not a regression.
            }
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
 * Relativistic velocity kick for a massive body. Acceleration here is mass-independent
 * (see _recomputeAccelerations), i.e. it's exactly d(gamma*v)/dt — so kicking that
 * "specific momentum" u = gamma*v linearly by acceleration*dt and converting back to a
 * velocity is the exact relativistic equivalent of the Newtonian v += a*dt, and it keeps
 * |v| < c for any finite u with no separate clamping needed (see the u -> v conversion
 * below, which can only ever return a magnitude approaching but never reaching c).
 */
function relativisticKick(velocity, acceleration, dt, c) {
    const gamma = 1 / Math.sqrt(1 - velocity.magnitudeSquared() / (c * c));
    const u = velocity.scale(gamma).add(acceleration.scale(dt));
    const uMagSq = u.magnitudeSquared();
    return uMagSq > 0 ? u.scale(c / Math.sqrt(c * c + uMagSq)) : Vector3D.ZERO;
}

/**
 * A massless body (photon) always moves at exactly c: gravity can only bend its
 * direction, never its speed (a real photon's frequency/energy can shift near a mass, but
 * this sim doesn't model that). Nudging by acceleration*dt like the old Newtonian version
 * did, then renormalizing back to c, keeps the same deflection behavior while fixing the
 * small speed drift the non-relativistic version had.
 */
function masslessKick(velocity, acceleration, dt, c) {
    const nudged = velocity.add(acceleration.scale(dt));
    const mag = nudged.magnitude();
    return mag > 0 ? nudged.scale(c / mag) : velocity;
}

/**
 * Merges b into a: conserves total mass, relativistic momentum and volume (assuming
 * equal density).
 */
function merge(a, b) {
    const totalMass = a.mass + b.mass;
    const mergedRadius = Math.cbrt(Math.pow(a.radius, 3) + Math.pow(b.radius, 3));

    if (totalMass > 0) {
        const c = Units.SPEED_OF_LIGHT_KM_S;
        const gammaA = a.mass > 0 ? 1 / Math.sqrt(1 - a.velocity.magnitudeSquared() / (c * c)) : 0;
        const gammaB = b.mass > 0 ? 1 / Math.sqrt(1 - b.velocity.magnitudeSquared() / (c * c)) : 0;
        const momentum = a.velocity.scale(gammaA * a.mass).add(b.velocity.scale(gammaB * b.mass));
        a.position = a.position.scale(a.mass / totalMass).add(b.position.scale(b.mass / totalMass));
        // The merged body is massive (totalMass > 0 here), so its velocity comes from the
        // same u = gamma*v inversion relativisticKick uses, with u = momentum / totalMass.
        const u = momentum.scale(1.0 / totalMass);
        const uMagSq = u.magnitudeSquared();
        a.velocity = uMagSq > 0 ? u.scale(c / Math.sqrt(c * c + uMagSq)) : Vector3D.ZERO;
    }
    // else: two massless bodies (e.g. photons) colliding — nothing to weight by,
    // so a simply keeps its own position/velocity instead of a 0/0 division.
    a.mass = totalMass;
    a.radius = mergedRadius;
}
