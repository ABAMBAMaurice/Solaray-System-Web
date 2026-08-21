'use strict';

/**
 * Procedurally generated equirectangular textures for Earth and the Moon — no real imagery,
 * just stylized continent/mare blobs plus craters, generated once at load time and reused
 * every frame. Not geographically accurate, but recognizably "Earth-like" and "Moon-like"
 * when mapped onto a sphere by SimulationView.
 */
const SurfaceTextures = (() => {
    // lat, lon, radiusDeg, strength
    const EARTH_LAND = [
        [45, -100, 20, 1.0],  // North America
        [5, -75, 14, 0.9],    // Central America / N. South America
        [-15, -60, 16, 0.9],  // South America
        [20, 10, 20, 1.0],    // North Africa
        [-10, 22, 16, 0.9],   // Central/South Africa
        [52, 20, 13, 0.85],   // Europe
        [55, 90, 26, 1.0],    // Siberia / North Asia
        [30, 100, 20, 0.95],  // East/Central Asia
        [18, 78, 11, 0.8],    // India
        [-25, 135, 13, 0.85], // Australia
    ];

    // Mare (dark "seas") clustered near texture longitude 0 — Presets.js sets the Moon's
    // initial rotationAngle so that longitude 0 always faces Earth (genuine tidal lock), so
    // this placement means the near side is the one showing the maria, matching reality.
    const MOON_MARIA = [
        [20, -5, 22, 1.0],
        [5, 25, 16, 0.8],
        [-15, -20, 18, 0.85],
        [35, 10, 12, 0.6],
    ];

    const EARTH_TEX_W = 240;
    const EARTH_TEX_H = 120;
    const MOON_TEX_W = 200;
    const MOON_TEX_H = 100;

    function clampByte(v) {
        return Math.max(0, Math.min(255, v));
    }

    function angularDistanceDeg(lat1, lon1, lat2, lon2) {
        const lat1r = lat1 * Math.PI / 180;
        const lat2r = lat2 * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const cosCentral = Math.sin(lat1r) * Math.sin(lat2r) + Math.cos(lat1r) * Math.cos(lat2r) * Math.cos(dLon);
        return Math.acos(Math.max(-1, Math.min(1, cosCentral))) * 180 / Math.PI;
    }

    /** Deterministic multi-frequency sinusoid sum standing in for real Perlin/value noise. */
    function fakeNoise(lat, lon) {
        const latR = lat * Math.PI / 180;
        const lonR = lon * Math.PI / 180;
        const a = Math.sin(latR * 7.3 + Math.cos(lonR * 3.1));
        const b = Math.sin(lonR * 5.9 - latR * 2.3);
        const c = Math.sin(latR * 13.1 + lonR * 8.7);
        return (a + b + c) / 3.0;
    }

    /** 1 well inside the radius, smoothly falling to 0 by the edge — a defined coastline, not a blur. */
    function smoothEdge(distanceDeg, radiusDeg) {
        const innerRadius = radiusDeg * 0.65;
        if (distanceDeg <= innerRadius) {
            return 1.0;
        }
        if (distanceDeg >= radiusDeg) {
            return 0.0;
        }
        const t = (radiusDeg - distanceDeg) / (radiusDeg - innerRadius);
        return t * t * (3 - 2 * t);
    }

    function landColor(land) {
        const r = clampByte(70 + land * 30);
        const g = clampByte(90 + land * 40);
        const b = 40;
        return [r, g, b];
    }

    function oceanColor(lat) {
        const b = clampByte(120 + (90 - Math.abs(lat)) * 0.3);
        return [20, 60, b];
    }

    function blend(colorA, colorB, t) {
        t = Math.max(0, Math.min(1, t));
        return [
            colorA[0] + (colorB[0] - colorA[0]) * t,
            colorA[1] + (colorB[1] - colorA[1]) * t,
            colorA[2] + (colorB[2] - colorA[2]) * t,
        ];
    }

    function generateEarthTexture() {
        const pixels = new Uint8ClampedArray(EARTH_TEX_W * EARTH_TEX_H * 3);
        for (let v = 0; v < EARTH_TEX_H; v++) {
            const lat = 90.0 - (v + 0.5) / EARTH_TEX_H * 180.0;
            for (let u = 0; u < EARTH_TEX_W; u++) {
                const lon = (u + 0.5) / EARTH_TEX_W * 360.0 - 180.0;

                // MAX, not sum: nearby blobs shouldn't compound into one supercontinent —
                // each landmass's own edge is independent of how many others are nearby.
                let land = 0;
                for (const c of EARTH_LAND) {
                    const d = angularDistanceDeg(lat, lon, c[0], c[1]);
                    land = Math.max(land, c[3] * smoothEdge(d, c[2]));
                }
                // Small coastline irregularity only — kept subtle so it doesn't dominate
                // the shape the way a larger amplitude did (that read as diagonal streaks).
                land += fakeNoise(lat, lon) * 0.06;

                let base = land > 0.45 ? landColor(land) : oceanColor(lat);
                if (Math.abs(lat) > 70) {
                    const iceFactor = Math.min(1, (Math.abs(lat) - 70) / 12.0);
                    base = blend(base, [0xF0, 0xF4, 0xF8], iceFactor);
                }
                const idx = (v * EARTH_TEX_W + u) * 3;
                pixels[idx] = base[0];
                pixels[idx + 1] = base[1];
                pixels[idx + 2] = base[2];
            }
        }
        return pixels;
    }

    function generateMoonTexture() {
        const pixels = new Uint8ClampedArray(MOON_TEX_W * MOON_TEX_H * 3);

        // Fixed seed: generated once and cached, so it's deterministic across runs, not
        // random per app launch.
        const craterRandom = new SeededRandom(42);
        const craterCount = 90;
        const craterLat = new Float64Array(craterCount);
        const craterLon = new Float64Array(craterCount);
        const craterRadius = new Float64Array(craterCount);
        for (let i = 0; i < craterCount; i++) {
            craterLat[i] = Math.asin(craterRandom.nextDouble() * 2 - 1) * 180 / Math.PI;
            craterLon[i] = craterRandom.nextDouble() * 360 - 180;
            craterRadius[i] = 2 + craterRandom.nextDouble() * 10;
        }

        for (let v = 0; v < MOON_TEX_H; v++) {
            const lat = 90.0 - (v + 0.5) / MOON_TEX_H * 180.0;
            for (let u = 0; u < MOON_TEX_W; u++) {
                const lon = (u + 0.5) / MOON_TEX_W * 360.0 - 180.0;

                let mareValue = 0;
                for (const m of MOON_MARIA) {
                    const d = angularDistanceDeg(lat, lon, m[0], m[1]);
                    mareValue += m[3] * Math.exp(-(d * d) / (2 * m[2] * m[2]));
                }
                mareValue += fakeNoise(lat * 1.7, lon * 1.7) * 0.12;

                let base = clampByte(150 + fakeNoise(lat * 3, lon * 3) * 15);
                let gray = mareValue > 0.3 ? clampByte(base - 55) : base;

                for (let i = 0; i < craterCount; i++) {
                    const d = angularDistanceDeg(lat, lon, craterLat[i], craterLon[i]);
                    if (d < craterRadius[i]) {
                        const t = d / craterRadius[i];
                        gray = t > 0.75 ? clampByte(gray + 25) : clampByte(gray - 35);
                        break;
                    }
                }
                const idx = (v * MOON_TEX_W + u) * 3;
                pixels[idx] = gray;
                pixels[idx + 1] = gray;
                pixels[idx + 2] = gray;
            }
        }
        return pixels;
    }

    const EARTH_TEXTURE = generateEarthTexture();
    const MOON_TEXTURE = generateMoonTexture();

    return {
        EARTH_TEX_W, EARTH_TEX_H, EARTH_TEXTURE,
        MOON_TEX_W, MOON_TEX_H, MOON_TEXTURE,
    };
})();
