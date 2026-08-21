'use strict';

/**
 * The simulation's world unit is the kilometre; simulated time is in seconds
 * (as already shown by the "t = ... s" HUD readout). A world-space velocity
 * of 1 km per simulated second is therefore exactly 1 km/s, which this class
 * converts to km/h for display.
 *
 * Body.mass and the gravitational constant G stay in their existing, tuned
 * simulation units internally — the physics and the presets' orbits are
 * unchanged. KG_PER_MASS_UNIT only converts those numbers for display/input,
 * chosen so a body's mass in kilograms lands in the same ballpark a rocky
 * sphere of its km-scale radius would have at ~3000 kg/m3 (a few-km asteroid
 * is realistically 10^12-10^15 kg, which is what this scale produces).
 */
const Units = (() => {
    const DEFAULT_PIXELS_PER_KM = 0.1;
    const KG_PER_MASS_UNIT = 3.0e10;

    // The real gravitational constant (6.674e-11 m^3 kg^-1 s^-2), re-derived for
    // this simulation's units (km, seconds, mass in KG_PER_MASS_UNIT-sized units).
    // Used only by the real-solar-system preset — every other preset keeps its
    // own tuned, non-physical G for a faster-paced toy orbit.
    const REAL_G_SI = 6.674e-11;
    const M3_PER_KM3 = 1.0e9;
    const G_INTERNAL_REAL = REAL_G_SI / M3_PER_KM3 * KG_PER_MASS_UNIT;

    /** Speed of light in vacuum, in km/s — exact by definition. */
    const SPEED_OF_LIGHT_KM_S = 299792.458;

    const SUPERSCRIPT_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

    function kmPerSecondToKmPerHour(kmPerSecond) {
        return kmPerSecond * 3600.0;
    }

    function kmPerHourToKmPerSecond(kmPerHour) {
        return kmPerHour / 3600.0;
    }

    function internalMassToKg(internalMass) {
        return internalMass * KG_PER_MASS_UNIT;
    }

    function kgToInternalMass(kg) {
        return kg / KG_PER_MASS_UNIT;
    }

    function superscript(exponent) {
        let sb = '';
        if (exponent < 0) {
            sb += '⁻';
        }
        const digits = String(Math.abs(exponent));
        for (let i = 0; i < digits.length; i++) {
            sb += SUPERSCRIPT_DIGITS[digits.charCodeAt(i) - '0'.charCodeAt(0)];
        }
        return sb;
    }

    /** Formats a kilogram mass in scientific notation, e.g. "1.80×10¹⁴ kg". */
    function formatKg(kg) {
        if (kg <= 0) {
            return '0 kg';
        }
        const exponent = Math.floor(Math.log10(kg));
        const mantissa = kg / Math.pow(10, exponent);
        return `${mantissa.toFixed(2)}×10${superscript(exponent)} kg`;
    }

    return {
        DEFAULT_PIXELS_PER_KM,
        KG_PER_MASS_UNIT,
        G_INTERNAL_REAL,
        SPEED_OF_LIGHT_KM_S,
        kmPerSecondToKmPerHour,
        kmPerHourToKmPerSecond,
        internalMassToKg,
        kgToInternalMass,
        formatKg,
    };
})();
