'use strict';

/** Small number/date formatting helpers matching the Java app's Locale.US String.format output. */
const Fmt = (() => {
    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    /** "%,.0f" — grouped thousands, no decimals. */
    function grouped0(n) {
        return Math.round(n).toLocaleString('en-US');
    }

    /** "%.Nf" — fixed decimals, no grouping. */
    function fixed(n, decimals) {
        return n.toFixed(decimals);
    }

    /** "%.Ne" — scientific notation with a 2-digit signed exponent, like Java's %e. */
    function sci(n, decimals) {
        if (n === 0) {
            return (0).toFixed(decimals) + 'e+00';
        }
        const exp = Math.floor(Math.log10(Math.abs(n)));
        const mantissa = n / Math.pow(10, exp);
        // Guard against rounding pushing the mantissa to 10.x.
        let m = mantissa;
        let e = exp;
        if (Math.abs(m).toFixed(decimals) === (10).toFixed(decimals)) {
            m /= 10;
            e += 1;
        }
        const sign = e < 0 ? '-' : '+';
        return `${m.toFixed(decimals)}e${sign}${String(Math.abs(e)).padStart(2, '0')}`;
    }

    // Howard Hinnant's civil_from_days / days_from_civil algorithm — a proleptic
    // Gregorian calendar (matches java.time.LocalDateTime's ISO calendar, including
    // year 0) done with plain integer math, so no Date object year-range quirks.
    function floorDiv(a, b) {
        return Math.floor(a / b);
    }

    function daysFromCivil(y, m, d) {
        y = m <= 2 ? y - 1 : y;
        // floorDiv is already a true floor division (unlike C++'s truncating "/", which
        // is what the classic Howard Hinnant algorithm's "y - 399" trick compensates
        // for) — applying that trick on top of Math.floor double-corrects and pushes
        // negative years into the wrong 400-year era. Plain floorDiv(y, 400) is correct.
        const era = floorDiv(y, 400);
        const yoe = y - era * 400;
        const doy = floorDiv(153 * (m + (m > 2 ? -3 : 9)) + 2, 5) + d - 1;
        const doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy;
        return era * 146097 + doe - 719468;
    }

    function civilFromDays(z) {
        z += 719468;
        // Same over-correction as daysFromCivil's era, mirrored at the 146097-day scale.
        const era = floorDiv(z, 146097);
        const doe = z - era * 146097;
        const yoe = floorDiv(doe - floorDiv(doe, 1460) + floorDiv(doe, 36524) - floorDiv(doe, 146096), 365);
        let y = yoe + era * 400;
        const doy = doe - (365 * yoe + floorDiv(yoe, 4) - floorDiv(yoe, 100));
        const mp = floorDiv(5 * doy + 2, 153);
        const d = doy - floorDiv(153 * mp + 2, 5) + 1;
        const m = mp + (mp < 10 ? 3 : -9);
        y = y + (m <= 2 ? 1 : 0);
        return { year: y, month: m, day: d };
    }

    const EPOCH_DAYS = daysFromCivil(0, 1, 1);

    /**
     * Elapsed simulated time as years/months/days/h:m:s, using the real (irregular)
     * calendar to break total days into whole years/months so longer runs read naturally
     * (e.g. "1a 01m 04j" after 400 days) instead of just a huge day count. Elapsed zero
     * lands on year 0 / month 1 / day 1 of the proleptic-Gregorian epoch (see
     * civilFromDays), so month/day are shown 1 short of that raw calendar value —
     * otherwise a fresh simulation would misleadingly read "day one, month one" instead
     * of "zero elapsed".
     */
    function formatElapsedTime(totalSecondsRaw) {
        const totalSeconds = Math.floor(totalSecondsRaw);
        const totalDays = Math.floor(totalSeconds / 86400);
        let secOfDay = totalSeconds - totalDays * 86400;
        const hour = Math.floor(secOfDay / 3600);
        const minute = Math.floor((secOfDay % 3600) / 60);
        const second = secOfDay % 60;
        const { year, month, day } = civilFromDays(EPOCH_DAYS + totalDays);
        return `${pad2(year)}a ${pad2(month - 1)}m ${pad2(day - 1)}j ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
    }

    return { pad2, grouped0, fixed, sci, formatElapsedTime };
})();
