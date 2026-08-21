'use strict';

/**
 * A small seeded PRNG (mulberry32) standing in for java.util.Random — used wherever a
 * body's surfaceSeed must reproduce the exact same scatter of rotation-marker blotches
 * or moon craters on every frame, without needing bit-identical output to the Java
 * version (purely cosmetic, so that's not required).
 */
class SeededRandom {
    constructor(seed) {
        this._state = (seed >>> 0) || 1;
    }

    _next() {
        this._state |= 0;
        this._state = (this._state + 0x6D2B79F5) | 0;
        let t = this._state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    nextDouble() {
        return this._next();
    }

    nextFloat() {
        return this._next();
    }

    nextInt(bound) {
        return Math.floor(this._next() * bound);
    }

    nextBoolean() {
        return this._next() < 0.5;
    }
}

function randomSeed() {
    return Math.floor(Math.random() * 0xFFFFFFFF);
}

function randomInitialPhase() {
    return Math.random() * 2 * Math.PI;
}
