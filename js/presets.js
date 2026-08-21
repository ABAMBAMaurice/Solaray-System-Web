'use strict';

/**
 * Body-list generators for every preset system. Orbits are built in a flat, horizontal
 * XZ plane (Y is "up") using 2D-style circular-orbit math (position via cos/sin,
 * tangential velocity via perpendicularXZ), then tilted out of plane with rotateAroundX
 * so the 3D-ness is genuine — not just a flat scene viewed with a 3D camera. Two-body-style
 * orbits stay exactly planar under gravity regardless of tilt, so this rotation doesn't
 * change the physics, only its orientation in space.
 */
const Presets = (() => {
    const TOY_INCLINATION = 18 * Math.PI / 180;
    const ASTRONOMICAL_UNIT_KM = 149.6e6;
    // Toy presets don't have real-world rotation data, but still spin at a fixed
    // scene-scale period so the feature (and its speed slider) is visible everywhere.
    const TOY_ROTATION_PERIOD_SECONDS = 6.0;

    /**
     * Two comparable masses with zero net momentum: they orbit their common,
     * stationary barycenter.
     */
    function binaryBodies(g) {
        const m1 = 6000.0;
        const m2 = 3000.0;
        const totalMass = m1 + m2;
        const separationKm = 40.0;

        const relativeSpeed = Math.sqrt(g * totalMass / separationKm);
        const separationVector = new Vector3D(separationKm, 0, 0);
        const pos1 = separationVector.scale(-m2 / totalMass).rotateAroundX(TOY_INCLINATION);
        const pos2 = separationVector.scale(m1 / totalMass).rotateAroundX(TOY_INCLINATION);
        const tangent = separationVector.normalize().perpendicularXZ();
        const vel1 = tangent.scale(relativeSpeed * m2 / totalMass).rotateAroundX(TOY_INCLINATION);
        const vel2 = tangent.scale(-relativeSpeed * m1 / totalMass).rotateAroundX(TOY_INCLINATION);

        const a = new Body('Objet A', m1, 2.4, [255, 176, 59], pos1, vel1);
        const b = new Body('Objet B', m2, 1.8, [90, 190, 255], pos2, vel2);
        a.rotationPeriodSeconds = TOY_ROTATION_PERIOD_SECONDS;
        b.rotationPeriodSeconds = TOY_ROTATION_PERIOD_SECONDS * 0.7;
        a.surfaceSeed = randomSeed();
        b.surfaceSeed = randomSeed();
        return [a, b];
    }

    /**
     * Lagrange's equilateral-triangle solution: three equal masses at the vertices of an
     * equilateral triangle, each orbiting the common centroid on a circle of speed
     * sqrt(G*m/side) — an exact periodic Newtonian solution, not an approximation.
     */
    function threeBodyBodies(g) {
        const mass = 4000.0;
        const sideKm = 36.0;
        const circumradius = sideKm / Math.sqrt(3);
        const speed = Math.sqrt(g * mass / sideKm);
        const anglesDeg = [90, 210, 330];
        const colors = [[255, 120, 120], [120, 255, 150], [140, 160, 255]];

        const bodies = [];
        for (let i = 0; i < 3; i++) {
            const angle = anglesDeg[i] * Math.PI / 180;
            const flat = new Vector3D(Math.cos(angle), 0, Math.sin(angle));
            const pos = flat.scale(circumradius).rotateAroundX(TOY_INCLINATION);
            const vel = flat.perpendicularXZ().scale(speed).rotateAroundX(TOY_INCLINATION);
            const body = new Body('Corps ' + (i + 1), mass, 2.2, colors[i], pos, vel);
            body.rotationPeriodSeconds = TOY_ROTATION_PERIOD_SECONDS;
            body.surfaceSeed = randomSeed();
            bodies.push(body);
        }
        return bodies;
    }

    // Real semi-major axes, masses, (approximate, real) orbital inclinations and real
    // sidereal rotation periods (hours). axialTiltDeg is the real obliquity to orbit
    // (NASA/JPL) -- rendered as an actual tilt of the spin pole (see SimulationView's
    // _resolveTexture/_drawTexturedSphere and _drawRotationMarkers), not just a cosmetic
    // number. A few planets (Venus 177.4 deg, Uranus 97.8 deg) are tilted past 90 deg,
    // which alone makes their spin *look* retrograde once genuinely rendered around that
    // tilted pole -- so unlike some references, rotationPeriodHours here always stays
    // positive; flipping it too on top of the >90 deg tilt would cancel back out to a
    // (wrong) prograde-looking spin.
    // PlanetData: { name, massKg, radiusKm, distanceKm, angleDeg, inclinationDeg, rotationPeriodHours, axialTiltDeg, color, moons }
    // MoonData: { name, massKg, radiusKm, distanceKm, angleDeg, inclinationDeg, retrograde, color }
    const REAL_PLANETS = [
        { name: 'Mercure', massKg: 3.301e23, radiusKm: 2440, distanceKm: 57.9e6, angleDeg: 20, inclinationDeg: 7.00, rotationPeriodHours: 1407.6, axialTiltDeg: 0.03, color: [180, 170, 160], moons: [] },
        { name: 'Venus', massKg: 4.867e24, radiusKm: 6052, distanceKm: 108.2e6, angleDeg: 70, inclinationDeg: 3.39, rotationPeriodHours: 5832.6, axialTiltDeg: 177.4, color: [230, 200, 140], moons: [] },
        { name: 'Terre', massKg: 5.972e24, radiusKm: 6371, distanceKm: 149.6e6, angleDeg: 130, inclinationDeg: 0.00, rotationPeriodHours: 23.934, axialTiltDeg: 23.44, color: [90, 160, 255], moons: [
            { name: 'Lune', massKg: 7.342e22, radiusKm: 1737, distanceKm: 384400, angleDeg: 0, inclinationDeg: 5.14, retrograde: false, color: [210, 210, 210] },
        ] },
        { name: 'Mars', massKg: 6.417e23, radiusKm: 3390, distanceKm: 227.9e6, angleDeg: 190, inclinationDeg: 1.85, rotationPeriodHours: 24.623, axialTiltDeg: 25.19, color: [220, 100, 70], moons: [
            { name: 'Phobos', massKg: 1.0659e16, radiusKm: 11.3, distanceKm: 9376, angleDeg: 0, inclinationDeg: 1.1, retrograde: false, color: [190, 160, 140] },
            { name: 'Deimos', massKg: 1.4762e15, radiusKm: 6.2, distanceKm: 23463, angleDeg: 140, inclinationDeg: 1.8, retrograde: false, color: [190, 160, 140] },
        ] },
        // The largest object in the asteroid belt, and the only one massive enough to be
        // round under its own gravity (a dwarf planet, not just an asteroid).
        { name: 'Ceres', massKg: 9.393e20, radiusKm: 469.7, distanceKm: 414.02e6, angleDeg: 100, inclinationDeg: 10.59, rotationPeriodHours: 9.074, axialTiltDeg: 4.0, color: [170, 165, 160], moons: [] },
        { name: 'Jupiter', massKg: 1.898e27, radiusKm: 69911, distanceKm: 778.5e6, angleDeg: 240, inclinationDeg: 1.30, rotationPeriodHours: 9.925, axialTiltDeg: 3.13, color: [230, 180, 130], moons: [
            { name: 'Io', massKg: 8.9319e22, radiusKm: 1821.6, distanceKm: 421800, angleDeg: 0, inclinationDeg: 0.04, retrograde: false, color: [230, 220, 120] },
            { name: 'Europe', massKg: 4.7998e22, radiusKm: 1560.8, distanceKm: 671100, angleDeg: 80, inclinationDeg: 0.47, retrograde: false, color: [200, 190, 170] },
            { name: 'Ganymede', massKg: 1.4819e23, radiusKm: 2634.1, distanceKm: 1070400, angleDeg: 160, inclinationDeg: 0.20, retrograde: false, color: [170, 160, 150] },
            { name: 'Callisto', massKg: 1.0759e23, radiusKm: 2410.3, distanceKm: 1882700, angleDeg: 240, inclinationDeg: 0.19, retrograde: false, color: [130, 120, 110] },
        ] },
        { name: 'Saturne', massKg: 5.683e26, radiusKm: 58232, distanceKm: 1434.0e6, angleDeg: 290, inclinationDeg: 2.49, rotationPeriodHours: 10.656, axialTiltDeg: 26.73, color: [220, 200, 150], moons: [
            { name: 'Mimas', massKg: 3.75e19, radiusKm: 198.2, distanceKm: 185540, angleDeg: 0, inclinationDeg: 1.53, retrograde: false, color: [200, 200, 200] },
            { name: 'Enceladus', massKg: 1.08e20, radiusKm: 252.1, distanceKm: 237948, angleDeg: 51, inclinationDeg: 0.02, retrograde: false, color: [230, 230, 235] },
            { name: 'Tethys', massKg: 6.18e20, radiusKm: 531.1, distanceKm: 294619, angleDeg: 103, inclinationDeg: 1.09, retrograde: false, color: [210, 210, 210] },
            { name: 'Dione', massKg: 1.095e21, radiusKm: 561.4, distanceKm: 377396, angleDeg: 154, inclinationDeg: 0.02, retrograde: false, color: [200, 200, 200] },
            { name: 'Rhea', massKg: 2.31e21, radiusKm: 763.8, distanceKm: 527108, angleDeg: 206, inclinationDeg: 0.33, retrograde: false, color: [210, 205, 195] },
            { name: 'Titan', massKg: 1.3452e23, radiusKm: 2574.7, distanceKm: 1221870, angleDeg: 257, inclinationDeg: 0.35, retrograde: false, color: [220, 180, 100] },
            { name: 'Iapetus', massKg: 1.805e21, radiusKm: 734.5, distanceKm: 3560820, angleDeg: 309, inclinationDeg: 15.47, retrograde: false, color: [160, 150, 140] },
        ] },
        { name: 'Uranus', massKg: 8.681e25, radiusKm: 25362, distanceKm: 2871.0e6, angleDeg: 330, inclinationDeg: 0.77, rotationPeriodHours: 17.24, axialTiltDeg: 97.77, color: [160, 220, 230], moons: [
            { name: 'Miranda', massKg: 6.4e19, radiusKm: 235.8, distanceKm: 129900, angleDeg: 0, inclinationDeg: 4.34, retrograde: false, color: [190, 190, 195] },
            { name: 'Ariel', massKg: 1.251e21, radiusKm: 578.9, distanceKm: 190900, angleDeg: 72, inclinationDeg: 0.04, retrograde: false, color: [200, 200, 205] },
            { name: 'Umbriel', massKg: 1.275e21, radiusKm: 584.7, distanceKm: 266000, angleDeg: 144, inclinationDeg: 0.13, retrograde: false, color: [140, 140, 145] },
            { name: 'Titania', massKg: 3.4e21, radiusKm: 788.9, distanceKm: 436300, angleDeg: 216, inclinationDeg: 0.08, retrograde: false, color: [180, 175, 175] },
            { name: 'Oberon', massKg: 3.076e21, radiusKm: 761.4, distanceKm: 583500, angleDeg: 288, inclinationDeg: 0.07, retrograde: false, color: [170, 165, 165] },
        ] },
        { name: 'Neptune', massKg: 1.024e26, radiusKm: 24622, distanceKm: 4495.0e6, angleDeg: 10, inclinationDeg: 1.77, rotationPeriodHours: 16.11, axialTiltDeg: 28.32, color: [80, 110, 230], moons: [
            { name: 'Triton', massKg: 2.139e22, radiusKm: 1353.4, distanceKm: 354759, angleDeg: 0, inclinationDeg: 20.0, retrograde: true, color: [200, 220, 230] },
            { name: 'Nereide', massKg: 3.1e19, radiusKm: 178.5, distanceKm: 5513400, angleDeg: 120, inclinationDeg: 7.23, retrograde: false, color: [180, 180, 185] },
            { name: 'Proteus', massKg: 4.4e19, radiusKm: 210, distanceKm: 117647, angleDeg: 240, inclinationDeg: 0.04, retrograde: false, color: [150, 150, 150] },
        ] },
        // Dwarf planet, not one of the 8 IAU planets, but included alongside Ceres for the
        // same reason: a real, well-known body worth having in the scene. Its obliquity
        // (122.5 deg) is even more extreme than Uranus's -- Pluto spins almost on its side
        // too, tipped just past retrograde.
        { name: 'Pluton', massKg: 1.25e22, radiusKm: 1188.3, distanceKm: 5870.0e6, angleDeg: 200, inclinationDeg: 17.2, rotationPeriodHours: 153.3, axialTiltDeg: 122.5, color: [200, 180, 160], moons: [] },
    ];

    /**
     * The real Sun (mass 1.989e30 kg, radius 696000 km), its eight real planets at their
     * real distances/masses/orbital inclinations, on circular orbits at the exact speed
     * Kepler's law gives for the supplied (physically real) G, plus the major real moon of
     * every planet that has one — each moon orbits its planet (position/velocity of the
     * planet plus the moon's own orbit around it, also tilted by its own real inclination),
     * so its total motion is genuinely composed, not just visually offset. The Sun gets a
     * tiny compensating velocity so total system momentum stays zero, matching real physics.
     *
     * Trails are shown by default for planets and moons only (not the Sun or the asteroid
     * belt), so the orbital motion reads clearly without cluttering the view.
     */
    function realSolarSystemBodies(g) {
        const sunMassKg = 1.989e30;
        const sunMassInternal = Units.kgToInternalMass(sunMassKg);
        const muSun = g * sunMassInternal;

        const bodies = [];
        let systemMomentum = Vector3D.ZERO;

        for (const p of REAL_PLANETS) {
            const planetMassInternal = Units.kgToInternalMass(p.massKg);
            const planetSpeed = Math.sqrt(muSun / p.distanceKm);
            const planetAngle = p.angleDeg * Math.PI / 180;
            const planetIncl = p.inclinationDeg * Math.PI / 180;

            const flatPos = new Vector3D(Math.cos(planetAngle), 0, Math.sin(planetAngle)).scale(p.distanceKm);
            const planetPosition = flatPos.rotateAroundX(planetIncl);
            const planetVelocity = flatPos.normalize().perpendicularXZ().scale(planetSpeed).rotateAroundX(planetIncl);

            const planet = new Body(p.name, planetMassInternal, p.radiusKm, p.color, planetPosition, planetVelocity);
            planet.rotationPeriodSeconds = p.rotationPeriodHours * 3600.0;
            planet.rotationAngle = randomInitialPhase();
            planet.surfaceSeed = randomSeed();
            planet.showTrail = true;
            planet.kind = 'planet';
            planet.axialTiltDeg = p.axialTiltDeg;
            bodies.push(planet);
            systemMomentum = systemMomentum.add(planetVelocity.scale(planetMassInternal));

            const muPlanet = g * planetMassInternal;
            for (const m of p.moons) {
                const moonMassInternal = Units.kgToInternalMass(m.massKg);
                const moonSpeed = Math.sqrt(muPlanet / m.distanceKm);
                const moonAngle = m.angleDeg * Math.PI / 180;
                const moonIncl = m.inclinationDeg * Math.PI / 180;

                const flatOffset = new Vector3D(Math.cos(moonAngle), 0, Math.sin(moonAngle)).scale(m.distanceKm);
                const offset = flatOffset.rotateAroundX(moonIncl);
                const orbitalVelocity = flatOffset.normalize().perpendicularXZ()
                    .scale(m.retrograde ? -moonSpeed : moonSpeed).rotateAroundX(moonIncl);

                const moonPosition = planetPosition.add(offset);
                const moonVelocity = planetVelocity.add(orbitalVelocity);
                const moon = new Body(m.name, moonMassInternal, m.radiusKm, m.color, moonPosition, moonVelocity);
                // Virtually every close-in real moon is tidally locked (rotation period =
                // orbital period) — the same physics that keeps our own Moon's near side
                // always facing Earth.
                const orbitalPeriodSeconds = 2 * Math.PI * m.distanceKm / moonSpeed;
                moon.rotationPeriodSeconds = m.retrograde ? -orbitalPeriodSeconds : orbitalPeriodSeconds;
                // +PI, not just moonAngle: this makes texture-longitude 0 face the planet at
                // t=0, and since rotation and revolution now advance at the identical rate,
                // it keeps facing the planet forever — genuine tidal locking, not just a
                // matching period. drawTexturedSphere's mare placement relies on this.
                moon.rotationAngle = moonAngle + Math.PI;
                moon.surfaceSeed = randomSeed();
                moon.showTrail = true;
                moon.kind = 'moon';
                bodies.push(moon);
                systemMomentum = systemMomentum.add(moonVelocity.scale(moonMassInternal));
            }
        }

        systemMomentum = addAsteroidBelt(bodies, muSun, systemMomentum);

        const sunVelocity = systemMomentum.scale(-1.0 / sunMassInternal);
        const sun = new Body('Soleil', sunMassInternal, 696000, [255, 214, 100], Vector3D.ZERO, sunVelocity);
        sun.rotationPeriodSeconds = 609.12 * 3600.0; // ~25.4 days at the equator
        sun.rotationAngle = randomInitialPhase();
        sun.surfaceSeed = randomSeed();
        sun.kind = 'sun';
        sun.axialTiltDeg = 7.25; // to the ecliptic
        bodies.unshift(sun);

        return bodies;
    }

    /**
     * A representative scatter of small bodies between Mars and Jupiter (2.2-3.2 AU, the
     * real belt's span), each a genuine N-body participant on its own circular orbit rather
     * than a decorative overlay — physically negligible in mass (the real belt's total mass
     * is only ~4% of the Moon's) but still exerting (tiny) real gravity like everything else
     * here.
     */
    function addAsteroidBelt(bodies, muSun, systemMomentum) {
        const count = 180;
        const innerKm = 2.2 * ASTRONOMICAL_UNIT_KM;
        const outerKm = 3.2 * ASTRONOMICAL_UNIT_KM;
        const innerSquared = innerKm * innerKm;
        const outerSquared = outerKm * outerKm;

        for (let i = 0; i < count; i++) {
            // Interpolating in r^2 (not r) gives uniform density per unit *area* across the
            // ring, instead of clumping toward the inner edge the way uniform-in-r would.
            const distanceKm = Math.sqrt(innerSquared + Math.random() * (outerSquared - innerSquared));
            const angle = Math.random() * 2 * Math.PI;
            // Real belt inclinations mostly sit under ~20 degrees.
            const inclination = (Math.random() * 20) * Math.PI / 180;
            const massKg = Math.pow(10, 12 + Math.random() * 6);
            const radiusKm = 3 + Math.random() * 12;
            const shade = 130 + Math.floor(Math.random() * 50);
            const color = [shade, shade - 10, shade - 25];

            const massInternal = Units.kgToInternalMass(massKg);
            const speed = Math.sqrt(muSun / distanceKm);
            const flat = new Vector3D(Math.cos(angle), 0, Math.sin(angle)).scale(distanceKm);
            const position = flat.rotateAroundX(inclination);
            const velocity = flat.normalize().perpendicularXZ().scale(speed).rotateAroundX(inclination);

            const asteroid = new Body('Asteroide ' + (i + 1), massInternal, radiusKm, color, position, velocity);
            // Real asteroid rotation periods are typically a few hours, tumbling in either
            // direction.
            const rotationHours = 2 + Math.random() * 10;
            asteroid.rotationPeriodSeconds = (Math.random() < 0.5 ? 1 : -1) * rotationHours * 3600.0;
            asteroid.rotationAngle = randomInitialPhase();
            asteroid.surfaceSeed = randomSeed();
            asteroid.kind = 'asteroid';
            bodies.push(asteroid);
            systemMomentum = systemMomentum.add(velocity.scale(massInternal));
        }
        return systemMomentum;
    }

    /**
     * A photon (massless, launched at exactly c) grazing a compact mass, bent purely by
     * ordinary Newtonian gravity — no relativity involved, since a = G*M/r^2 never depended
     * on the accelerated body's own mass to begin with. This is exactly the calculation
     * Cavendish and von Soldner did in the 18th/19th century, before Einstein: it predicts
     * real light bending, but only half of general relativity's value (which is why the 1919
     * eclipse expedition measuring the GR value, not this one, was the famous confirmation).
     * The mass here is fictional and deliberately huge for a visibly dramatic bend — the
     * real Sun only deflects light by about 1.75 arcseconds, far too small to see by eye.
     * Tilted by a fixed angle so it reads as a 3D encounter rather than a flat scene — a
     * two-body trajectory stays exactly planar under gravity regardless of that tilt.
     */
    function photonDeflectionBodies() {
        const mass = new Body('Masse dense (fictive)', Units.kgToInternalMass(1.0e33), 500,
            [255, 140, 90], Vector3D.ZERO, Vector3D.ZERO);
        mass.rotationPeriodSeconds = TOY_ROTATION_PERIOD_SECONDS * 3;
        mass.surfaceSeed = randomSeed();
        // A photon has no rest mass and isn't a solid body — it doesn't spin.
        const photonPos = new Vector3D(-20000, 0, 2000).rotateAroundX(TOY_INCLINATION);
        const photonVel = new Vector3D(Units.SPEED_OF_LIGHT_KM_S, 0, 0).rotateAroundX(TOY_INCLINATION);
        const photon = new Body('Photon', 0, 40, [255, 255, 240], photonPos, photonVel);
        return [mass, photon];
    }

    /**
     * ~400 bodies of varied mass scattered through a sphere (uniform by volume, not just by
     * radius), given a collective rotation around the Y (vertical) axis at 70% of the
     * (point-mass approximated) circular speed — bound but sub-circular, so the cloud keeps
     * mixing and migrating rather than settling into a static shape. Every pair genuinely
     * pulls on every other (true N-body, not a fixed center).
     */
    function cloudBodies(g) {
        const count = 400;
        const sphereRadius = 100.0;
        const circularFraction = 0.7;

        const particles = [];
        let totalMass = 0;
        for (let i = 0; i < count; i++) {
            // cbrt(random) gives uniform density across the sphere's *volume*, instead of
            // bunching particles up near the center the way a plain uniform radius would.
            const r = sphereRadius * Math.cbrt(Math.random());
            const theta = Math.random() * 2 * Math.PI;
            const phi = Math.acos(2 * Math.random() - 1);
            const position = new Vector3D(
                r * Math.sin(phi) * Math.cos(theta),
                r * Math.cos(phi),
                r * Math.sin(phi) * Math.sin(theta));
            const mass = 300 + Math.random() * 1700;
            const radius = 0.8 + Math.random() * 1.0;
            const color = ColorUtil.hsbToRgb(Math.random(), 0.55 + Math.random() * 0.3, 1);
            particles.push({ position, mass, radius, color });
            totalMass += mass;
        }

        const bodies = [];
        let totalMomentum = Vector3D.ZERO;
        let index = 1;
        for (const p of particles) {
            // Rotation is around the Y (vertical) axis: only the XZ (cylindrical) radius sets
            // the tangential speed, and the tangent stays in the XZ plane (y-velocity = 0),
            // giving a spinning, slightly flattening cloud rather than a static ball.
            const cylindricalR = Math.hypot(p.position.x, p.position.z);
            const circularSpeed = cylindricalR > 0.1 ? Math.sqrt(g * totalMass / cylindricalR) : 0;
            const radialXZ = new Vector3D(p.position.x, 0, p.position.z);
            const tangent = cylindricalR > 0.1 ? radialXZ.normalize().perpendicularXZ() : Vector3D.ZERO;
            const velocity = tangent.scale(circularSpeed * circularFraction);

            const body = new Body('Corps ' + index++, p.mass, p.radius, p.color, p.position, velocity);
            body.rotationPeriodSeconds = (Math.random() < 0.5 ? 1 : -1) * (1.5 + Math.random() * 4);
            body.rotationAngle = randomInitialPhase();
            body.surfaceSeed = randomSeed();
            bodies.push(body);
            totalMomentum = totalMomentum.add(velocity.scale(p.mass));
        }

        const correction = totalMomentum.scale(-1.0 / totalMass);
        for (const b of bodies) {
            b.velocity = b.velocity.add(correction);
        }

        return bodies;
    }

    return { binaryBodies, threeBodyBodies, realSolarSystemBodies, photonDeflectionBodies, cloudBodies };
})();
