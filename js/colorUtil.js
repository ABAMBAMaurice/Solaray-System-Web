'use strict';

/**
 * Small helpers for working with [r,g,b] triplets, filling in for java.awt.Color's
 * brighter()/darker() and rgba-string formatting used throughout the renderer.
 */
const ColorUtil = (() => {
    function clampByte(v) {
        return Math.max(0, Math.min(255, v));
    }

    function rgb(c) {
        return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }

    function rgba(c, alpha) {
        return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
    }

    /** Matches SimulationPanel.brighten: +80 per channel, clamped. */
    function brighten(c) {
        return [clampByte(c[0] + 80), clampByte(c[1] + 80), clampByte(c[2] + 80)];
    }

    // java.awt.Color#darker() multiplies each channel by ~0.7.
    const DARKER_FACTOR = 0.7;

    function darker(c) {
        return [
            Math.max(0, Math.floor(c[0] * DARKER_FACTOR)),
            Math.max(0, Math.floor(c[1] * DARKER_FACTOR)),
            Math.max(0, Math.floor(c[2] * DARKER_FACTOR)),
        ];
    }

    function darker2(c) {
        return darker(darker(c));
    }

    /** HSB -> [r,g,b], matching java.awt.Color.getHSBColor / HSBtoRGB. */
    function hsbToRgb(h, s, b) {
        h = ((h % 1) + 1) % 1;
        let r = 0, g = 0, bch = 0;
        if (s === 0) {
            r = g = bch = Math.round(b * 255 + 0.5);
        } else {
            const hh = (h - Math.floor(h)) * 6.0;
            const f = hh - Math.floor(hh);
            const p = b * (1.0 - s);
            const q = b * (1.0 - s * f);
            const t = b * (1.0 - s * (1.0 - f));
            switch (Math.floor(hh)) {
                case 0: r = b; g = t; bch = p; break;
                case 1: r = q; g = b; bch = p; break;
                case 2: r = p; g = b; bch = t; break;
                case 3: r = p; g = q; bch = b; break;
                case 4: r = t; g = p; bch = b; break;
                default: r = b; g = p; bch = q; break;
            }
            r = Math.round(r * 255 + 0.5);
            g = Math.round(g * 255 + 0.5);
            bch = Math.round(bch * 255 + 0.5);
        }
        return [clampByte(r), clampByte(g), clampByte(bch)];
    }

    function toHex2(n) {
        return clampByte(Math.round(n)).toString(16).padStart(2, '0');
    }

    /** [r,g,b] -> "#rrggbb", for feeding an <input type="color">. */
    function rgbToHex(c) {
        return `#${toHex2(c[0])}${toHex2(c[1])}${toHex2(c[2])}`;
    }

    /** "#rrggbb" -> [r,g,b], the inverse of rgbToHex. */
    function hexToRgb(hex) {
        const clean = hex.replace('#', '');
        return [
            parseInt(clean.substring(0, 2), 16),
            parseInt(clean.substring(2, 4), 16),
            parseInt(clean.substring(4, 6), 16),
        ];
    }

    return { clampByte, rgb, rgba, brighten, darker, darker2, hsbToRgb, rgbToHex, hexToRgb };
})();
