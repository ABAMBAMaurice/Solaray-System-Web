'use strict';

/**
 * A hand-rolled 3D engine drawn entirely with Canvas 2D: an orbit camera
 * (azimuth/elevation around a focus point, fixed distance), a perspective
 * projection, and a painter's-algorithm depth sort. Mirrors SimulationPanel.java
 * (Swing/Graphics2D) 1:1, swapping AWT drawing calls for their Canvas 2D
 * equivalents.
 */
class SimulationView {
    // High enough that fast-orbiting moons (e.g. Phobos, 7h39 period) still get
    // ~100+ integration steps per orbit even at the solar-system preset's large
    // time acceleration; body counts here are small enough that this stays cheap.
    static PHYSICS_SUBSTEPS_PER_FRAME = 64;
    static SUBSTEP_REFERENCE_SPEED = 1_000_000.0;
    static MAX_SUBSTEP_MULTIPLIER = 4;
    static TARGET_FRAME_SECONDS = 1.0 / 60.0;
    static MAX_FRAME_DT = 0.1;
    static DRAG_VELOCITY_SCALE = 3.0;
    static DEFAULT_SPAWN_ROTATION_PERIOD_SECONDS = 6.0;
    static MIN_RADIUS_FOR_ROTATION_MARKER = 6;
    static MIN_RADIUS_FOR_TEXTURE = 8;
    static MAX_TEXTURE_RENDER_SIZE = 260;
    // A generous cutoff for "close enough to plausibly cast a shadow" (km) -- comfortably
    // covers every real planet-moon pair here (the widest, Neptune-Nereide, is ~5.5M km,
    // the rest under 2M km) while safely excluding other planets' systems, which sit tens
    // to thousands of millions of km apart. Not a precise umbra-cone-length calculation —
    // just a cheap pre-filter so the expensive per-pixel shadow test only runs for bodies
    // that actually have a nearby candidate occluder.
    static SHADOW_CANDIDATE_DISTANCE_KM = 6_000_000;
    static GIZMO_RADIUS = 34;
    static GIZMO_MARGIN = 60;
    // Keep in sync with the "@media (max-width: 900px)" block in style.css, which is
    // where the floating mobile panel-toggle button (top-right, fixed, ~46px + margins)
    // starts showing over the canvas — see _drawHud's reserveForToggle.
    static MOBILE_PANEL_BREAKPOINT_PX = 900;
    static MOBILE_TOGGLE_RESERVED_PX = 74;
    static STAR_COUNT = 180;
    static PHOTON_COLOR = [255, 255, 240];
    // Presets are tuned in real kilometres; this keeps them readable on load
    // regardless of whatever zoom the user leaves pixelsPerUnit at otherwise.
    static PRESET_PIXELS_PER_KM = 10.0;

    static CAMERA_DISTANCE = 1400.0;
    static FOCAL_LENGTH = 900.0;
    static NEAR_CLIP = 5.0;
    static DEFAULT_AZIMUTH = 35 * Math.PI / 180;
    static DEFAULT_ELEVATION = 22 * Math.PI / 180;
    static MAX_ELEVATION = 85 * Math.PI / 180;

    static GIZMO_AXES = [
        { label: 'X', direction: new Vector3D(1, 0, 0), color: [230, 90, 90] },
        { label: 'Y', direction: new Vector3D(0, 1, 0), color: [110, 210, 110] },
        { label: 'Z', direction: new Vector3D(0, 0, 1), color: [100, 150, 240] },
    ];

    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 1000;
        this.height = 750;
        this._dpr = 1;

        this.simulation = new NewtonianSimulation(6000.0, []);
        this.currentPresetLoader = () => this.loadBinaryPreset();
        this.stars = [];

        this.initialEnergy = 0;
        // Real (wall-clock) time the sim has been running, independent of
        // simulationSpeed — accumulated directly from real frame durations rather
        // than derived by dividing simulation.getElapsedTime() by the current
        // speed, since that speed can change mid-run and would then misrepresent
        // past time.
        this.realElapsedSeconds = 0;
        this.lastTickMillis = -1;
        this.simulationSpeed = 1.0;
        this.spawnMass = 2000;
        // Default: ~5 solar masses, radius close to its own Schwarzschild radius
        // (2GM/c^2 ~= 14.8km for this mass) — a physically-plausible starting point
        // the user can then freely detune away from (this sim has no relativity,
        // so nothing enforces that relationship).
        this.blackHoleMassKg = 1.0e31;
        this.blackHoleRadiusKm = 15.0;
        this.spawnRadius = 2.0;
        this.paused = false;
        // No longer a rendering gate itself (trail visibility is per-body, see
        // Body.showTrail) — this is now just the default applied to bodies added
        // via drag-spawn/preset-insert.
        this.showTrails = false;
        this.showAllNames = false;
        // Normally false; loadSolarEclipsePreset sets it, since at that view's exact
        // dead-center Sun/Moon alignment their name labels land on top of each other.
        this.suppressBodyLabels = false;
        this.spawnAsPhoton = false;
        this.trailLength = 0;
        this.pixelsPerUnit = Units.DEFAULT_PIXELS_PER_KM;
        this.spawnCounter = 1;
        this.photonCounter = 1;
        // A per-instance "lens" length, normally equal to the FOCAL_LENGTH constant --
        // overridable per scenario (see loadSolarEclipsePreset) for a telephoto-style
        // zoom without touching pixelsPerUnit, which would zoom every body's *position*
        // too. Reset to the default in _afterPresetLoaded and recenterCamera.
        this.focalLength = SimulationView.FOCAL_LENGTH;

        this.selectedBody = null;
        this.secondarySelectedBody = null;
        this.onSelectionChanged = () => {};
        this.onPresetLoaded = () => {};

        this.cameraAzimuth = SimulationView.DEFAULT_AZIMUTH;
        this.cameraElevation = SimulationView.DEFAULT_ELEVATION;
        this.cameraCenter = Vector3D.ZERO;
        this.followedBody = null;

        this.cameraPos = Vector3D.ZERO;
        this.camForward = new Vector3D(0, 0, 1);
        this.camRight = new Vector3D(1, 0, 0);
        this.camUp = new Vector3D(0, 1, 0);

        this.dragStartWorld = null;
        this.dragStartScreen = null;
        this.dragCurrentScreen = null;
        this.dragging = false;
        this.pressedOnExistingBody = false;

        this.orbitStartScreen = null;
        this.orbitStartAzimuth = 0;
        this.orbitStartElevation = 0;
        this.orbitingCamera = false;

        this.panStartScreen = null;
        this.panStartCameraCenter = null;
        this.panningCamera = false;

        // Touch equivalents of the mouse-only gestures above: one finger mirrors the
        // primary (left) button (select/drag/spawn/assign-velocity), two fingers orbit
        // + pinch-zoom together (no right button on touch), three fingers pan (no Ctrl
        // key on touch). See _bindTouchEvents. this._touchMode tracks which of those is
        // currently active so touchmove knows how to interpret finger movement.
        this._touchMode = 'none';
        this._pinchStartDistance = 0;
        this._pinchStartScale = 1;
        this._isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

        // Two-step preset insertion: click a "Corps predefinis" button to arm
        // pendingSpawn, then click (rest) or drag (with velocity) in the view to
        // place it. assigningVelocity arms a similar drag gesture that sets an
        // already-placed selected body's velocity afterward.
        this.pendingSpawn = null;
        this.assigningVelocity = false;

        this._textureCanvas = document.createElement('canvas');
        this._textureCtx = this._textureCanvas.getContext('2d');

        this._resize();
        this._generateStarfield();
        this._updateCameraBasis();
        this.loadBinaryPreset();

        this._bindEvents();

        const ro = new ResizeObserver(() => this._resize());
        ro.observe(canvas);

        requestAnimationFrame((t) => this._onTick(t));
    }

    // ---- Public API used by ControlPanel ----

    getG() { return this.simulation.getG(); }
    setG(g) { this.simulation.setG(g); }
    getSoftening() { return this.simulation.getSoftening(); }
    setSoftening(softening) { this.simulation.setSoftening(softening); }
    setCollisionMergingEnabled(enabled) { this.simulation.setCollisionMergingEnabled(enabled); }
    isCollisionMergingEnabled() { return this.simulation.isCollisionMergingEnabled(); }
    getRotationSpeedMultiplier() { return this.simulation.getRotationSpeedMultiplier(); }
    setRotationSpeedMultiplier(multiplier) { this.simulation.setRotationSpeedMultiplier(multiplier); }
    setSpawnMass(mass) { this.spawnMass = mass; }
    setSpawnRadius(radiusKm) { this.spawnRadius = radiusKm; }
    setSpawnAsPhoton(photon) { this.spawnAsPhoton = photon; }

    /** Arms the next click/drag in the view to place this preset body. */
    armPresetSpawn(kind) {
        this.pendingSpawn = kind;
    }

    /** Arms the next drag in the view to set the currently selected body's direction/speed. No-op if nothing is selected. */
    armVelocityAssignment() {
        if (this.selectedBody != null) {
            this.assigningVelocity = true;
        }
    }

    setBlackHoleMassKg(massKg) { this.blackHoleMassKg = massKg; }
    getBlackHoleMassKg() { return this.blackHoleMassKg; }
    setBlackHoleRadiusKm(radiusKm) { this.blackHoleRadiusKm = Math.max(1e-6, radiusKm); }
    getBlackHoleRadiusKm() { return this.blackHoleRadiusKm; }

    /** kg/m^3 — a live readout next to the mass/radius sliders, not an independently settable value. */
    getBlackHoleDensityKgPerM3() {
        const radiusM = this.blackHoleRadiusKm * 1000.0;
        const volumeM3 = (4.0 / 3.0) * Math.PI * radiusM * radiusM * radiusM;
        return volumeM3 > 0 ? this.blackHoleMassKg / volumeM3 : 0;
    }

    /** Arms placement of a black hole built from the current mass/radius sliders. */
    armBlackHoleSpawn() {
        this.pendingSpawn = new PresetBodyKind('Trou noir', this.blackHoleMassKg, this.blackHoleRadiusKm, [0, 0, 0], 0);
    }

    getSimulationSpeed() { return this.simulationSpeed; }
    setSimulationSpeed(speed) { this.simulationSpeed = speed; }
    setOnPresetLoaded(listener) { this.onPresetLoaded = listener; }
    setShowTrails(show) { this.showTrails = show; }
    setShowAllNames(show) { this.showAllNames = show; }
    getTrailLength() { return this.trailLength; }
    setTrailLength(length) { this.trailLength = length; }

    togglePause() { this.paused = !this.paused; }

    clearBodies() {
        this.simulation.clearBodies();
        this._setSelectedBody(null);
        this.initialEnergy = 0;
    }

    /**
     * Zeroes both time readouts (simulated "t = ..." and real elapsed) without touching
     * bodies, G, speed or anything else — usable at any moment, unlike resetSystem()
     * below which reloads the whole preset.
     */
    resetElapsedTime() {
        this.simulation.resetElapsedTime();
        this.realElapsedSeconds = 0;
    }

    /**
     * Full reset: reloads the current preset from scratch (discarding any
     * added/moved bodies and restoring G, speed, trail length etc. to that
     * preset's defaults — the same mechanism the R key already uses), zeroing
     * both the simulated and real-elapsed clocks along the way, and pauses so
     * the reset state holds until the user explicitly resumes.
     */
    resetSystem() {
        this.currentPresetLoader();
        this.paused = true;
    }

    setOnSelectionChanged(listener) { this.onSelectionChanged = listener; }
    getSelectedBody() { return this.selectedBody; }

    setSelectedBodyMass(mass) {
        if (this.selectedBody != null) {
            this.selectedBody.mass = mass;
        }
    }

    setSelectedBodySize(radiusKm) {
        if (this.selectedBody != null) {
            this.selectedBody.radius = radiusKm;
        }
    }

    setSelectedBodyName(name) {
        if (this.selectedBody != null) {
            this.selectedBody.name = name;
        }
    }

    /** rgbColor: [r,g,b]. No-op for a body currently rendered by a real/procedural texture
     * or as a black hole (both ignore body.color for the sphere itself), but it still
     * affects that body's halo glow and trail. */
    setSelectedBodyColor(rgbColor) {
        if (this.selectedBody != null) {
            this.selectedBody.color = rgbColor;
        }
    }

    setSelectedBodyShowTrail(show) {
        if (this.selectedBody != null) {
            this.selectedBody.showTrail = show;
        }
    }

    /** Sets the selected body's speed while keeping its current direction of travel. */
    setSelectedBodySpeed(speedKmPerSecond) {
        if (this.selectedBody != null) {
            const direction = this.selectedBody.velocity.magnitude() > 1e-9
                ? this.selectedBody.velocity.normalize()
                : new Vector3D(1, 0, 0);
            this.selectedBody.velocity = direction.scale(speedKmPerSecond);
        }
    }

    loadBinaryPreset() {
        this.currentPresetLoader = () => this.loadBinaryPreset();
        // A toy-scale value, not Units.G_INTERNAL_REAL: at this preset's toy
        // masses/distances (thousands of mass-units, tens of km), the real
        // gravitational constant (~2e-9) produces negligible acceleration — the
        // orbit would be effectively frozen. Tuned so the pair completes a full
        // circular orbit in ~3.5s at simulationSpeed=1.
        const g = Units.G_INTERNAL_REAL;
        this.simulation.setG(g);
        this.simulation.loadBodies(Presets.binaryBodies(g));
        this.simulation.setCollisionMergingEnabled(false);
        this.pixelsPerUnit = SimulationView.PRESET_PIXELS_PER_KM;
        this.simulationSpeed = 1.0;
        this.trailLength = 10;
        this._afterPresetLoaded();
    }

    loadThreeBodyPreset() {
        this.currentPresetLoader = () => this.loadThreeBodyPreset();
        const g = Units.G_INTERNAL_REAL;
        this.simulation.setG(g);
        this.simulation.loadBodies(Presets.threeBodyBodies(g));
        this.simulation.setCollisionMergingEnabled(false);
        this.pixelsPerUnit = SimulationView.PRESET_PIXELS_PER_KM;
        this.simulationSpeed = 1.0;
        this.trailLength = 10;
        this._afterPresetLoaded();
    }

    /**
     * The real Sun and its eight planets: real masses, real orbital distances and
     * inclinations, and G derived from the real gravitational constant — so
     * orbital periods come out physically correct (Earth = 365.2 simulated days).
     * At 1x speed that's unwatchable in real time, hence the large default time
     * acceleration.
     */
    loadStarSystemPreset() {
        this.currentPresetLoader = () => this.loadStarSystemPreset();
        const g = Units.G_INTERNAL_REAL;
        this.simulation.setG(g);
        this.simulation.loadBodies(Presets.realSolarSystemBodies(g));
        this.simulation.setCollisionMergingEnabled(false);
        this.pixelsPerUnit = 6e-8;
        this.simulationSpeed = 1_000_000.0;
        this.trailLength = 10;
        this._afterPresetLoaded();
    }

    /**
     * The real solar system, staged for a total solar eclipse as seen from Earth's
     * surface. A real eclipse needs a new moon *and* the Moon near a lunar node at the
     * same time -- rare enough that letting the simulation run to one isn't practical --
     * so this poses the alignment directly: the Moon is placed on the Sun-Earth line at
     * its current orbital radius, and the camera at the point on Earth's surface facing
     * the Sun, looking straight along that line.
     *
     * The Sun and Moon's real angular sizes as seen from Earth are both only ~0.5deg --
     * accurate, but far too small to read as a dramatic close-up at this app's normal
     * field of view (a few pixels). Real eclipse photos are telephoto shots for exactly
     * that reason, so this bumps focalLength (only here, reset by every other preset and
     * by recenterCamera) rather than pixelsPerUnit, which would zoom every body's
     * *position* too and pull the rest of the system out of proportion.
     */
    loadSolarEclipsePreset() {
        this.loadStarSystemPreset();
        this.currentPresetLoader = () => this.loadSolarEclipsePreset();

        const sun = this.simulation.getBodies().find((b) => b.name === 'Soleil');
        const earth = this.simulation.getBodies().find((b) => b.name === 'Terre');
        const moon = this.simulation.getBodies().find((b) => b.name === 'Lune');
        if (sun == null || earth == null || moon == null) {
            return;
        }

        const earthMoonDistance = moon.position.subtract(earth.position).magnitude();
        // Points from the Sun through Earth (and, once placed, through the Moon too) --
        // "away from the Sun" as seen from that line.
        const awayFromSun = earth.position.subtract(sun.position).normalize();
        moon.position = earth.position.subtract(awayFromSun.scale(earthMoonDistance));

        // A small margin outside Earth's radius so the camera sits just above the
        // surface, sun-facing side, rather than exactly at Earth's center.
        const margin = earth.radius * 1.05;
        const cameraToMoonDistance = earthMoonDistance - margin;
        this.pixelsPerUnit = SimulationView.CAMERA_DISTANCE / cameraToMoonDistance;
        this.cameraCenter = moon.position;
        this.cameraAzimuth = Math.atan2(awayFromSun.x, awayFromSun.z);
        this.cameraElevation = Math.max(-SimulationView.MAX_ELEVATION, Math.min(SimulationView.MAX_ELEVATION, Math.asin(awayFromSun.y)));
        this.followedBody = null;

        // Telephoto zoom: solves for the focalLength that renders the Moon (sitting
        // exactly at the camera's focus point, cameraToMoonDistance away) at roughly
        // this apparent radius. The Sun, genuinely ~150M km away regardless of this
        // eclipse staging, comes out at very nearly the same apparent size at that same
        // focalLength -- the real coincidence that makes total eclipses possible.
        const targetMoonApparentRadiusPx = 220;
        this.focalLength = targetMoonApparentRadiusPx * cameraToMoonDistance / moon.radius;

        // The Sun and Moon land dead-center on top of each other at this exact
        // alignment, which would otherwise draw their name labels on top of each other too.
        this.suppressBodyLabels = true;

        this.paused = true;
    }

    /**
     * A photon (massless, launched at exactly c) grazing a compact mass, bent
     * purely by ordinary Newtonian gravity.
     */
    loadPhotonDeflectionPreset() {
        this.currentPresetLoader = () => this.loadPhotonDeflectionPreset();
        const g = Units.G_INTERNAL_REAL;
        this.simulation.setG(g);
        this.simulation.loadBodies(Presets.photonDeflectionBodies());
        this.simulation.setCollisionMergingEnabled(false);
        this.pixelsPerUnit = 0.02;
        this.simulationSpeed = 0.015;
        this.trailLength = 10;
        this._afterPresetLoaded();
    }

    /**
     * ~400 (here: 1000) bodies of varied mass scattered through a sphere, given a
     * collective sub-circular rotation — bound but mixing, with collision merging
     * enabled so temporary binaries and accretion emerge on their own.
     */
    loadGravityCloudPreset() {
        this.currentPresetLoader = () => this.loadGravityCloudPreset();
        const g = Units.G_INTERNAL_REAL;
        this.simulation.setG(g);
        this.simulation.loadBodies(Presets.cloudBodies(g));
        this.simulation.setCollisionMergingEnabled(true);
        this.pixelsPerUnit = 6.0;
        this.simulationSpeed = 1.0;
        this.trailLength = 10;
        this._afterPresetLoaded();
    }

    _afterPresetLoaded() {
        this.initialEnergy = this.simulation.totalEnergy();
        this.realElapsedSeconds = 0;
        this.spawnCounter = 1;
        this.cameraCenter = Vector3D.ZERO;
        this.cameraAzimuth = SimulationView.DEFAULT_AZIMUTH;
        this.cameraElevation = SimulationView.DEFAULT_ELEVATION;
        this.focalLength = SimulationView.FOCAL_LENGTH;
        this.suppressBodyLabels = false;
        this.followedBody = null;
        this._setSelectedBody(null);
        this.secondarySelectedBody = null;
        this.onPresetLoaded();
    }

    // ---- Selection ----

    _setSelectedBody(body) {
        if (this.selectedBody !== body) {
            this.selectedBody = body;
            this.onSelectionChanged(body);
            // Selecting a body keeps the camera locked onto it every frame (see
            // _onTick), so it appears to stand still while everything else moves
            // around it. Deselecting (body == null) releases the camera, which
            // stays parked in place.
            this.followedBody = body;
            if (body != null) {
                this.cameraCenter = body.position;
            }
        }
    }

    _deleteSelectedBody() {
        if (this.selectedBody != null) {
            this.simulation.removeBody(this.selectedBody);
            this._setSelectedBody(null);
        }
    }

    /** Public wrapper around _deleteSelectedBody, for UI controls that have no Delete key (e.g. touch). */
    deleteSelectedBody() {
        this._deleteSelectedBody();
    }

    /** Releases any camera follow and resets to the default framing. Same as the 'C' key. */
    recenterCamera() {
        this.followedBody = null;
        this.cameraCenter = Vector3D.ZERO;
        this.cameraAzimuth = SimulationView.DEFAULT_AZIMUTH;
        this.cameraElevation = SimulationView.DEFAULT_ELEVATION;
        this.focalLength = SimulationView.FOCAL_LENGTH;
        this.suppressBodyLabels = false;
    }

    /**
     * Re-targets the orbit focus on the selected body without touching the current
     * viewing angle, or releases the follow if that body is already being followed.
     * Same as Shift+C.
     */
    toggleFollowSelected() {
        if (this.followedBody != null && this.followedBody === this.selectedBody) {
            this.followedBody = null;
        } else if (this.selectedBody != null) {
            this.followedBody = this.selectedBody;
            this.cameraCenter = this.selectedBody.position;
        }
    }

    _hitTestBody(screenPoint) {
        let closest = null;
        let closestDistance = Infinity;
        for (const body of this.simulation.getBodies()) {
            const proj = this._project(body.position);
            if (proj.depth < SimulationView.NEAR_CLIP) {
                continue;
            }
            const screenRadius = this._apparentRadius(body, proj) + 4;
            const dx = screenPoint.x - proj.screenX;
            const dy = screenPoint.y - proj.screenY;
            const distance = Math.hypot(dx, dy);
            if (distance <= screenRadius && distance < closestDistance) {
                closest = body;
                closestDistance = distance;
            }
        }
        return closest;
    }

    static _randomColor() {
        return ColorUtil.hsbToRgb(Math.random(), 0.65, 1);
    }

    // ---- Simulation loop ----

    _onTick(nowMs) {
        // Measured, not assumed: rAF's requested period is nominal, not a
        // guarantee, and actual firing jitters with render/layout load. Clamped
        // so a stall (e.g. the tab being backgrounded) doesn't inject one huge
        // catch-up jump into the physics.
        const actualDtRaw = this.lastTickMillis < 0
            ? SimulationView.TARGET_FRAME_SECONDS
            : (nowMs - this.lastTickMillis) / 1000.0;
        this.lastTickMillis = nowMs;
        const actualDt = Math.min(actualDtRaw, SimulationView.MAX_FRAME_DT);

        if (!this.paused) {
            this.realElapsedSeconds += actualDt;
            const frameDt = actualDt * this.simulationSpeed;
            const substeps = SimulationView._substepsForSpeed(this.simulationSpeed);
            const substepDt = frameDt / substeps;
            for (let i = 0; i < substeps; i++) {
                this.simulation.step(substepDt);
            }
            // Recorded once per frame, not per substep: with substeps as high as
            // 256 at extreme speeds, recording every substep would let the fixed
            // 500-point trail cap represent well under a second of real playback.
            // One point per frame ties trail history to real time regardless of
            // substep count.
            for (const b of this.simulation.getBodies()) {
                b.recordTrailPoint();
            }
            if (this.selectedBody != null && !this.simulation.getBodies().includes(this.selectedBody)) {
                this._setSelectedBody(null);
            }
            if (this.secondarySelectedBody != null && !this.simulation.getBodies().includes(this.secondarySelectedBody)) {
                this.secondarySelectedBody = null;
            }
            if (this.followedBody != null && !this.simulation.getBodies().includes(this.followedBody)) {
                this.followedBody = null;
            }
        }
        // Skipped while actively dragging the followed body itself: recentering
        // on its live position mid-drag would shift the very reference frame the
        // drag math uses for the next mouse position, compounding into a runaway
        // feedback loop.
        if (this.followedBody != null && !(this.dragging && this.pressedOnExistingBody)) {
            this.cameraCenter = this.followedBody.position;
        }
        this._render();
        requestAnimationFrame((t) => this._onTick(t));
    }

    /**
     * More substeps at higher simulationSpeed keep per-substep dt from growing
     * without bound — otherwise fast orbiters (e.g. Phobos) go unresolved and fly
     * apart well before reaching the top of the speed slider. Scaling as
     * sqrt(speed) balances resolution against the O(bodies^2) cost of each extra
     * substep. Never drops below the original tuned baseline.
     */
    static _substepsForSpeed(speed) {
        const multiplier = Math.min(SimulationView.MAX_SUBSTEP_MULTIPLIER, Math.sqrt(speed / SimulationView.SUBSTEP_REFERENCE_SPEED));
        return Math.round(Math.max(SimulationView.PHYSICS_SUBSTEPS_PER_FRAME, SimulationView.PHYSICS_SUBSTEPS_PER_FRAME * multiplier));
    }

    // ---- Camera and projection ----

    _updateCameraBasis() {
        const worldUp = new Vector3D(0, 1, 0);
        const direction = new Vector3D(
            Math.cos(this.cameraElevation) * Math.sin(this.cameraAzimuth),
            Math.sin(this.cameraElevation),
            Math.cos(this.cameraElevation) * Math.cos(this.cameraAzimuth));
        const sceneCameraCenter = this.cameraCenter.scale(this.pixelsPerUnit);
        this.cameraPos = sceneCameraCenter.add(direction.scale(SimulationView.CAMERA_DISTANCE));
        this.camForward = sceneCameraCenter.subtract(this.cameraPos).normalize();
        this.camRight = this.camForward.cross(worldUp).normalize();
        this.camUp = this.camRight.cross(this.camForward);
    }

    _project(worldPointKm) {
        const scenePoint = worldPointKm.scale(this.pixelsPerUnit);
        const relative = scenePoint.subtract(this.cameraPos);
        const camX = relative.dot(this.camRight);
        const camY = relative.dot(this.camUp);
        const camZ = relative.dot(this.camForward);
        const originX = this.width / 2.0;
        const originY = this.height / 2.0;
        const screenX = originX + (camX / camZ) * this.focalLength;
        const screenY = originY - (camY / camZ) * this.focalLength;
        return { screenX, screenY, depth: camZ };
    }

    _apparentRadius(body, proj) {
        return Math.max(2, (body.radius * this.pixelsPerUnit / proj.depth) * this.focalLength);
    }

    /** Intersects the camera ray through screenPoint with the plane through planePointKm facing the camera. */
    _screenToWorldOnPlane(screenPoint, planePointKm) {
        const originX = this.width / 2.0;
        const originY = this.height / 2.0;
        const ndcX = (screenPoint.x - originX) / this.focalLength;
        const ndcY = -(screenPoint.y - originY) / this.focalLength;
        const rayDir = this.camForward.add(this.camRight.scale(ndcX)).add(this.camUp.scale(ndcY)).normalize();

        const scenePlanePoint = planePointKm.scale(this.pixelsPerUnit);
        const denom = rayDir.dot(this.camForward);
        if (Math.abs(denom) < 1e-9) {
            return planePointKm;
        }
        const t = scenePlanePoint.subtract(this.cameraPos).dot(this.camForward) / denom;
        const sceneWorldPoint = this.cameraPos.add(rayDir.scale(t));
        return sceneWorldPoint.scale(1.0 / this.pixelsPerUnit);
    }

    // ---- Rendering ----

    _resize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        this.width = Math.max(1, Math.round(rect.width));
        this.height = Math.max(1, Math.round(rect.height));
        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);
        this._dpr = dpr;
    }

    _generateStarfield() {
        for (let i = 0; i < SimulationView.STAR_COUNT; i++) {
            this.stars.push({
                xFraction: Math.random(),
                yFraction: Math.random(),
                baseAlpha: 0.3 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                size: 1 + Math.random() * 1.6,
            });
        }
    }

    _render() {
        const ctx = this.ctx;
        ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);

        this._updateCameraBasis();
        this._drawBackground(ctx);

        const bodies = this.simulation.getBodies();
        const projections = new Map();
        for (const body of bodies) {
            projections.set(body, this._project(body.position));
        }

        for (const body of bodies) {
            if (body.showTrail) {
                this._drawTrail(ctx, body);
            }
        }

        const drawOrder = bodies.slice();
        drawOrder.sort((a, b) => projections.get(b).depth - projections.get(a).depth);
        for (const body of drawOrder) {
            const proj = projections.get(body);
            if (proj.depth >= SimulationView.NEAR_CLIP) {
                this._drawBody(ctx, body, proj);
            }
        }

        if (this.dragging && !this.pressedOnExistingBody) {
            this._drawDragArrow(ctx);
        }
        this._drawDistanceMeasurement(ctx);

        this._drawHud(ctx);
        this._drawAxisGizmo(ctx);
    }

    _drawBackground(ctx) {
        const gradient = ctx.createLinearGradient(0, 0, 0, this.height);
        gradient.addColorStop(0, Palette.SPACE_TOP);
        gradient.addColorStop(1, Palette.SPACE_BOTTOM);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, this.width, this.height);

        const t = Date.now() / 1000.0;
        ctx.fillStyle = '#ffffff';
        for (const star of this.stars) {
            const alpha = Math.max(0, Math.min(1, star.baseAlpha + 0.25 * Math.sin(t * 1.5 + star.phase)));
            ctx.globalAlpha = alpha;
            const x = star.xFraction * this.width;
            const y = star.yFraction * this.height;
            ctx.beginPath();
            ctx.ellipse(x + star.size / 2, y + star.size / 2, star.size / 2, star.size / 2, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    _drawTrail(ctx, body) {
        const points = body.getTrail();
        const start = Math.max(0, points.length - this.trailLength);
        const count = points.length - start;
        if (count < 2) {
            return;
        }

        ctx.lineWidth = 2;
        let previous = this._project(points[start]);
        for (let i = start + 1; i < points.length; i++) {
            const current = this._project(points[i]);
            if (previous.depth >= SimulationView.NEAR_CLIP && current.depth >= SimulationView.NEAR_CLIP) {
                const alpha = (i - start) / count;
                ctx.globalAlpha = alpha * 0.7;
                ctx.strokeStyle = ColorUtil.rgb(body.color);
                ctx.beginPath();
                ctx.moveTo(previous.screenX, previous.screenY);
                ctx.lineTo(current.screenX, current.screenY);
                ctx.stroke();
            }
            previous = current;
        }
        ctx.globalAlpha = 1;
    }

    _drawBody(ctx, body, proj) {
        const radius = this._apparentRadius(body, proj);
        const center = { x: proj.screenX, y: proj.screenY };

        if (body.name === 'Trou noir') {
            this._drawBlackHole(ctx, center, radius);
        } else {
            const haloRadius = radius * 2.2;
            const haloGrad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, haloRadius);
            haloGrad.addColorStop(0, ColorUtil.rgba(body.color, 100 / 255));
            haloGrad.addColorStop(1, ColorUtil.rgba(body.color, 0));
            ctx.fillStyle = haloGrad;
            ctx.beginPath();
            ctx.ellipse(center.x, center.y, haloRadius, haloRadius, 0, 0, Math.PI * 2);
            ctx.fill();

            const tex = this._resolveTexture(body);
            const textured = radius >= SimulationView.MIN_RADIUS_FOR_TEXTURE && tex != null;
            if (textured) {
                this._drawTexturedSphere(ctx, body, center, radius, tex);
            } else {
                const sphereGrad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
                sphereGrad.addColorStop(0, ColorUtil.rgb(ColorUtil.brighten(body.color)));
                sphereGrad.addColorStop(1, ColorUtil.rgb(body.color));
                ctx.fillStyle = sphereGrad;
                ctx.beginPath();
                ctx.ellipse(center.x, center.y, radius, radius, 0, 0, Math.PI * 2);
                ctx.fill();
                this._drawRotationMarkers(ctx, body, center, radius);
            }
        }

        // "Marching ants": the dash pattern itself is static, only its offset crawls
        // over time (same Date.now()-driven approach as the starfield twinkle above),
        // which reads as the ring rotating without needing to redraw a rotated ellipse.
        const antsOffset = -(Date.now() / 1000.0 * 16) % 8;
        if (body === this.selectedBody) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 4]);
            ctx.lineDashOffset = antsOffset;
            const ring = radius + 6;
            ctx.beginPath();
            ctx.ellipse(center.x, center.y, ring, ring, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineDashOffset = 0;
        }
        if (body === this.secondarySelectedBody) {
            ctx.strokeStyle = Palette.ACCENT;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 4]);
            ctx.lineDashOffset = antsOffset;
            const ring = radius + (body === this.selectedBody ? 11 : 6);
            ctx.beginPath();
            ctx.ellipse(center.x, center.y, ring, ring, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineDashOffset = 0;
        }

        const isPlanetOrMoonOrSun = body.kind === 'planet' || body.kind === 'moon' || body.kind === 'sun';
        if (!this.suppressBodyLabels && (this.showAllNames || isPlanetOrMoonOrSun || body === this.selectedBody || body === this.secondarySelectedBody)) {
            ctx.fillStyle = Palette.TEXT;
            ctx.font = '13px "Segoe UI", sans-serif';
            ctx.textBaseline = 'alphabetic';
            ctx.textAlign = 'left';
            ctx.fillText(body.name, center.x + radius + 6, center.y + 4);
        }
    }

    /**
     * A solid black event horizon with a bright, warm accretion-glow rim —
     * distinct from the normal radial-gradient sphere look, since a black hole
     * with body.color = black would otherwise just render as a nearly-invisible
     * dark blob against the starfield.
     */
    _drawBlackHole(ctx, center, radius) {
        const haloRadius = radius * 3.2;
        const glow = [255, 170, 70];
        const grad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, haloRadius);
        grad.addColorStop(0, ColorUtil.rgba(glow, 110 / 255));
        grad.addColorStop(0.4, ColorUtil.rgba(glow, 45 / 255));
        grad.addColorStop(1, ColorUtil.rgba(glow, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, haloRadius, haloRadius, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, radius, radius, 0, 0, Math.PI * 2);
        ctx.fill();

        const strokeWidth = Math.max(1.2, radius * 0.08);
        const rimRadius = radius - strokeWidth / 2;
        ctx.strokeStyle = ColorUtil.rgba(glow, 230 / 255);
        ctx.lineWidth = strokeWidth;
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, rimRadius, rimRadius, 0, 0, Math.PI * 2);
        ctx.stroke();
    }

    /**
     * Orthonormal (pole, refX, refZ) frame for a body's spin: refX/refZ span its equatorial
     * plane, pole is its spin axis, tilted away from world-up by its real axialTiltDeg (0 =
     * untilted, reducing exactly to the world X/Y/Z axes every rotating body used before
     * axial tilt existed). Recomputed from scratch each call rather than cached on the body
     * — three cheap vector ops, not worth the staleness risk of caching a value derived from
     * a field (axialTiltDeg) nothing currently guards against being changed later.
     */
    _spinBasis(body) {
        const tiltRad = body.axialTiltDeg * Math.PI / 180;
        const pole = new Vector3D(0, 1, 0).rotateAroundX(tiltRad);
        const refX = new Vector3D(1, 0, 0);
        const refZ = refX.cross(pole);
        return { pole, refX, refZ };
    }

    /**
     * A handful of small surface blotches at seeded (stable per body)
     * latitude/longitude offsets, each projected via the same 3D pipeline as
     * everything else and culled to the camera-facing hemisphere — cheaper than
     * a full textured sphere but still reads as a genuine rotating, 3D surface.
     * Used for every rotating body except Earth/Moon, which get the full
     * per-pixel texture instead.
     */
    _drawRotationMarkers(ctx, body, center, radius) {
        if (body.rotationPeriodSeconds === 0 || radius < SimulationView.MIN_RADIUS_FOR_ROTATION_MARKER) {
            return;
        }
        const { pole, refX, refZ } = this._spinBasis(body);
        const random = new SeededRandom(body.surfaceSeed);
        const count = 3 + random.nextInt(2);
        for (let i = 0; i < count; i++) {
            const latRad = (random.nextDouble() * 140 - 70) * Math.PI / 180;
            const lonOffset = random.nextDouble() * 360 * Math.PI / 180;
            const blotchLon = lonOffset + body.rotationAngle;

            const outward = refX.scale(Math.cos(latRad) * Math.cos(blotchLon))
                .add(refZ.scale(Math.cos(latRad) * Math.sin(blotchLon)))
                .add(pole.scale(Math.sin(latRad)));
            // Visible only on the camera-facing hemisphere: a surface point's
            // outward normal must point roughly toward the camera, i.e. against
            // camForward (which points from the camera into the scene).
            if (outward.dot(this.camForward) >= 0) {
                continue;
            }
            const markerWorldPos = body.position.add(outward.scale(body.radius));
            const markerProj = this._project(markerWorldPos);
            if (markerProj.depth < SimulationView.NEAR_CLIP) {
                continue;
            }
            const markerRadius = Math.max(1.2, radius * (0.10 + random.nextFloat() * 0.10));
            const markerColor = random.nextBoolean() ? ColorUtil.darker2(body.color) : ColorUtil.brighten(body.color);
            ctx.fillStyle = ColorUtil.rgba(markerColor, 190 / 255);
            ctx.beginPath();
            ctx.ellipse(markerProj.screenX, markerProj.screenY, markerRadius, markerRadius, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    /**
     * Resolves which texture buffer (if any) a body should render with, real photo textures
     * (RealTextures, loaded async from images/textures/) taking priority over the procedural
     * Earth/Moon fallback (SurfaceTextures, always instantly ready) over nothing at all —
     * same {width, height, pixels} shape either way, so _drawTexturedSphere doesn't need to
     * know which source it got.
     */
    _resolveTexture(body) {
        const real = RealTextures.get(body.name);
        if (real != null) {
            return real;
        }
        if (body.name === 'Terre') {
            return { width: SurfaceTextures.EARTH_TEX_W, height: SurfaceTextures.EARTH_TEX_H, pixels: SurfaceTextures.EARTH_TEXTURE };
        }
        if (body.name === 'Lune') {
            return { width: SurfaceTextures.MOON_TEX_W, height: SurfaceTextures.MOON_TEX_H, pixels: SurfaceTextures.MOON_TEXTURE };
        }
        return null;
    }

    /**
     * Genuine per-pixel sphere texture mapping: for each pixel of the body's on-screen
     * circle, back-project to the corresponding point on the unit sphere, convert to
     * latitude/longitude relative to the spin axis (offset by the live rotationAngle),
     * sample tex there, and shade by the real direction to the Sun — so a textured planet
     * genuinely shows a day/night terminator that rotates as it spins, not a fixed
     * painted-on highlight. The Sun itself is self-luminous, not lit by anything, so it
     * skips that shading and always renders at full brightness.
     *
     * On top of that base shading, any nearby body (see _findShadowCasters) can eclipse
     * this one: for each pixel, _circleLitFraction treats the Sun as the small-but-real
     * disk it is (not a point source) to get a genuine soft-edged penumbra, not just a
     * hard in/out-of-shadow boundary.
     */
    _drawTexturedSphere(ctx, body, center, radius, tex) {
        const { pixels: texture, width: texW, height: texH } = tex;
        const isSun = body.name === 'Soleil';
        const sunBody = isSun ? null : this._findSunBody();
        const lightDir = sunBody == null ? null : sunBody.position.subtract(body.position).normalize();
        const { pole, refX, refZ } = this._spinBasis(body);

        // Shadow casters (see _findShadowCasters): gathered once here, not per pixel — the
        // per-pixel loop below only pays for the actual angular-overlap math when this is
        // non-empty, which for most bodies most of the time it isn't.
        const casters = sunBody == null ? [] : this._findShadowCasters(body);
        const sunPosX = sunBody != null ? sunBody.position.x : 0;
        const sunPosY = sunBody != null ? sunBody.position.y : 0;
        const sunPosZ = sunBody != null ? sunBody.position.z : 0;
        const sunRadiusKm = sunBody != null ? sunBody.radius : 0;
        const bodyPosX = body.position.x, bodyPosY = body.position.y, bodyPosZ = body.position.z;
        const bodyRadiusKm = body.radius;

        const size = Math.min(SimulationView.MAX_TEXTURE_RENDER_SIZE, Math.ceil(radius * 2) + 2);
        const sphereRadiusPx = size / 2.0 - 1;

        const off = this._textureCanvas;
        off.width = size;
        off.height = size;
        const offCtx = this._textureCtx;
        const imageData = offCtx.createImageData(size, size);
        const pixels = imageData.data;

        const rotDeg = body.rotationAngle * 180 / Math.PI;

        for (let py = 0; py < size; py++) {
            // Negated: py runs top-to-bottom (screen/image row order) but dy here feeds
            // camUp, which points toward world "up" — without this flip the sampled
            // latitude was mirrored top-to-bottom (e.g. Earth's continents upside down).
            const dy = -(py - size / 2.0 + 0.5) / sphereRadiusPx;
            for (let px = 0; px < size; px++) {
                const idx = (py * size + px) * 4;
                const dx = (px - size / 2.0 + 0.5) / sphereRadiusPx;
                const distSquared = dx * dx + dy * dy;
                if (distSquared > 1.0) {
                    continue; // leaves alpha 0 (transparent), matching the Java ARGB buffer default
                }
                const dz = Math.sqrt(1.0 - distSquared);
                const nx = this.camRight.x * dx + this.camUp.x * dy - this.camForward.x * dz;
                const ny = this.camRight.y * dx + this.camUp.y * dy - this.camForward.y * dz;
                const nz = this.camRight.z * dx + this.camUp.z * dy - this.camForward.z * dz;

                // Latitude/longitude relative to the body's own (possibly tilted) spin
                // axis, not assumed to be world-up — see _spinBasis.
                const poleComponent = nx * pole.x + ny * pole.y + nz * pole.z;
                const lonXComponent = nx * refX.x + ny * refX.y + nz * refX.z;
                const lonZComponent = nx * refZ.x + ny * refZ.y + nz * refZ.z;
                const lat = Math.asin(Math.max(-1, Math.min(1, poleComponent))) * 180 / Math.PI;
                // Negated lonZComponent: an equirectangular texture reads west-to-east
                // left-to-right (increasing u = increasing real-world longitude), but
                // refX/refZ (see _spinBasis) form a basis where atan2(lonZ, lonX) sweeps the
                // opposite way across the camera-facing hemisphere -- left unnegated, every
                // textured body (continents, surface features) rendered as a left-right
                // mirror image, which also flipped the apparent spin direction over time.
                const worldLonDeg = Math.atan2(-lonZComponent, lonXComponent) * 180 / Math.PI;
                const textureLonDeg = worldLonDeg - rotDeg;
                const u = (((textureLonDeg + 180) % 360 + 360) % 360) / 360.0;
                const v = (90 - lat) / 180.0;

                const tx = Math.min(texW - 1, Math.floor(u * texW));
                const ty = Math.min(texH - 1, Math.floor(v * texH));
                const texIdx = (ty * texW + tx) * 3;

                const baseShade = isSun ? 1.0
                    : lightDir == null ? 0.85
                    : Math.max(0.12, nx * lightDir.x + ny * lightDir.y + nz * lightDir.z);

                // Eclipse shadow: only computed when a nearby occluder actually exists
                // (casters non-empty) — every other body pays nothing extra here.
                let shade = baseShade;
                if (casters.length > 0) {
                    const pointX = bodyPosX + nx * bodyRadiusKm;
                    const pointY = bodyPosY + ny * bodyRadiusKm;
                    const pointZ = bodyPosZ + nz * bodyRadiusKm;
                    const toSunX = sunPosX - pointX, toSunY = sunPosY - pointY, toSunZ = sunPosZ - pointZ;
                    const distToSun = Math.sqrt(toSunX * toSunX + toSunY * toSunY + toSunZ * toSunZ);
                    const sunAngularRadius = Math.atan(sunRadiusKm / distToSun);
                    let litFraction = 1.0;
                    for (const caster of casters) {
                        const toOccX = caster.position.x - pointX;
                        const toOccY = caster.position.y - pointY;
                        const toOccZ = caster.position.z - pointZ;
                        const distToOcc = Math.sqrt(toOccX * toOccX + toOccY * toOccY + toOccZ * toOccZ);
                        if (distToOcc < 1e-6) {
                            continue;
                        }
                        const occAngularRadius = Math.atan(caster.radius / distToOcc);
                        const cosSep = (toSunX * toOccX + toSunY * toOccY + toSunZ * toOccZ) / (distToSun * distToOcc);
                        const angularSep = Math.acos(Math.max(-1, Math.min(1, cosSep)));
                        const lit = SimulationView._circleLitFraction(sunAngularRadius, occAngularRadius, angularSep);
                        if (lit < litFraction) {
                            litFraction = lit;
                        }
                    }
                    shade = Math.max(0.04, baseShade * litFraction);
                }
                pixels[idx] = ColorUtil.clampByte(texture[texIdx] * shade);
                pixels[idx + 1] = ColorUtil.clampByte(texture[texIdx + 1] * shade);
                pixels[idx + 2] = ColorUtil.clampByte(texture[texIdx + 2] * shade);
                pixels[idx + 3] = 255;
            }
        }

        offCtx.putImageData(imageData, 0, 0);

        // Drawn at the body's true apparent diameter, not at the (possibly
        // capped) buffer size: once radius exceeds MAX_TEXTURE_RENDER_SIZE/2 the
        // buffer stays capped for performance while the display size keeps
        // growing — stretching it here (with smoothing) keeps the texture's
        // apparent size correct at any zoom.
        const displayDiameter = Math.round(radius * 2);
        const prevSmoothing = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, 0, 0, size, size,
            Math.round(center.x - radius), Math.round(center.y - radius), displayDiameter, displayDiameter);
        ctx.imageSmoothingEnabled = prevSmoothing;
    }

    /** Null if the Sun isn't present in the current preset (only the star system has one). */
    _findSunBody() {
        for (const b of this.simulation.getBodies()) {
            if (b.name === 'Soleil') {
                return b;
            }
        }
        return null;
    }

    /**
     * Other bodies close enough to body (see SHADOW_CANDIDATE_DISTANCE_KM) to be worth a
     * real per-pixel shadow test — typically its own planet/moons, occasionally empty.
     * Cheap (O(bodies), no allocation) and run once per textured body per frame, not per
     * pixel; the expensive part (_circleLitFraction) only ever runs against this shortlist.
     */
    _findShadowCasters(body) {
        const casters = [];
        for (const other of this.simulation.getBodies()) {
            if (other === body || other.name === 'Soleil') {
                continue;
            }
            const dx = other.position.x - body.position.x;
            const dy = other.position.y - body.position.y;
            const dz = other.position.z - body.position.z;
            if (dx * dx + dy * dy + dz * dz < SimulationView.SHADOW_CANDIDATE_DISTANCE_KM * SimulationView.SHADOW_CANDIDATE_DISTANCE_KM) {
                casters.push(other);
            }
        }
        return casters;
    }

    /**
     * Fraction of the Sun's angular disk still visible from a surface point, given one
     * occluder's angular disk — i.e. 1.0 = fully lit, 0.0 = total eclipse, anything between
     * = penumbra. sunR/occR/d are all angular radii/separation in radians, seen from that
     * point (real distances involved are astronomical, so a point source would only ever
     * give a hard-edged shadow; treating the Sun as the small-but-nonzero disk it really is
     * — this same overlap-area technique is a standard soft-shadow approximation — is what
     * produces a genuine penumbra instead of a binary in/out-of-shadow edge).
     */
    static _circleLitFraction(sunR, occR, d) {
        if (d >= sunR + occR) {
            return 1.0;
        }
        if (d <= Math.abs(sunR - occR)) {
            return occR >= sunR ? 0.0 : 1.0 - (occR * occR) / (sunR * sunR);
        }
        const sunR2 = sunR * sunR;
        const occR2 = occR * occR;
        const d2 = d * d;
        const part1 = sunR2 * Math.acos(Math.max(-1, Math.min(1, (d2 + sunR2 - occR2) / (2 * d * sunR))));
        const part2 = occR2 * Math.acos(Math.max(-1, Math.min(1, (d2 + occR2 - sunR2) / (2 * d * occR))));
        const part3 = 0.5 * Math.sqrt(Math.max(0, (-d + sunR + occR) * (d + sunR - occR) * (d - sunR + occR) * (d + sunR + occR)));
        const overlapArea = part1 + part2 - part3;
        return Math.max(0, 1.0 - overlapArea / (Math.PI * sunR2));
    }

    _drawDistanceMeasurement(ctx) {
        if (this.selectedBody == null || this.secondarySelectedBody == null) {
            return;
        }
        const from = this._project(this.selectedBody.position);
        const to = this._project(this.secondarySelectedBody.position);
        if (from.depth < SimulationView.NEAR_CLIP || to.depth < SimulationView.NEAR_CLIP) {
            return;
        }

        ctx.strokeStyle = ColorUtil.rgba(Palette.ACCENT_RGB, 200 / 255);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(from.screenX, from.screenY);
        ctx.lineTo(to.screenX, to.screenY);
        ctx.stroke();
        ctx.setLineDash([]);

        const distanceKm = this.selectedBody.position.subtract(this.secondarySelectedBody.position).magnitude();
        const label = `${Fmt.grouped0(distanceKm)} km`;
        const midX = (from.screenX + to.screenX) / 2;
        const midY = (from.screenY + to.screenY) / 2;

        ctx.font = '13px "Segoe UI", sans-serif';
        const textWidth = ctx.measureText(label).width;
        const lineHeight = 16;
        ctx.fillStyle = ColorUtil.rgba([18, 20, 34], 220 / 255);
        drawRoundRect(ctx, midX - textWidth / 2 - 6, midY - 12, textWidth + 12, lineHeight + 4, 8);
        ctx.fill();
        ctx.fillStyle = Palette.TEXT;
        ctx.textAlign = 'left';
        ctx.fillText(label, midX - textWidth / 2, midY + 3);
    }

    _drawDragArrow(ctx) {
        const from = this._project(this.dragStartWorld);
        if (from.depth < SimulationView.NEAR_CLIP) {
            return;
        }
        const to = this.dragCurrentScreen;

        ctx.strokeStyle = ColorUtil.rgba(Palette.ACCENT_RGB, 220 / 255);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(from.screenX, from.screenY);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();

        const angle = Math.atan2(to.y - from.screenY, to.x - from.screenX);
        const arrowSize = 10;
        for (const sign of [-1, 1]) {
            const a = angle + sign * (150 * Math.PI / 180);
            ctx.beginPath();
            ctx.moveTo(to.x, to.y);
            ctx.lineTo(to.x + arrowSize * Math.cos(a), to.y + arrowSize * Math.sin(a));
            ctx.stroke();
        }

        const velocity = this._screenToWorldOnPlane(to, this.dragStartWorld).subtract(this.dragStartWorld)
            .scale(SimulationView.DRAG_VELOCITY_SCALE);
        const kmh = Units.kmPerSecondToKmPerHour(velocity.magnitude());
        ctx.fillStyle = Palette.TEXT;
        ctx.font = '13px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`v = ${Fmt.grouped0(kmh)} km/h`, to.x + 12, to.y + 4);
    }

    _drawHud(ctx) {
        const momentum = this.simulation.totalMomentum();
        const energy = this.simulation.totalEnergy();
        const energyDriftPercent = this.initialEnergy === 0 ? 0 : 100.0 * (energy - this.initialEnergy) / Math.abs(this.initialEnergy);

        const lines = [];
        lines.push(`t = ${Fmt.formatElapsedTime(this.simulation.getElapsedTime())}   x${this.simulationSpeed.toFixed(2)}   ${this.paused ? 'PAUSE' : ''}`);
        lines.push('Temps reel ecoule (sans multiplicateur) = ' + Fmt.formatElapsedTime(this.realElapsedSeconds));
        const gValue = this.simulation.getG();
        const gText = gValue >= 0.01 ? gValue.toFixed(2) : Fmt.sci(gValue, 4);
        lines.push(`G = ${gText}   adoucissement = ${this.simulation.getSoftening().toFixed(1)} km   corps = ${this.simulation.getBodies().length}`);
        lines.push(this.pixelsPerUnit >= 1
            ? `Echelle : ${this.pixelsPerUnit.toFixed(2)} px/km`
            : `Echelle : ${Fmt.grouped0(1.0 / this.pixelsPerUnit)} km/px`);
        lines.push(`Energie totale = ${energy.toFixed(1)}  (derive ${energyDriftPercent.toFixed(3)}%)`);
        lines.push(`Quantite de mouvement = (${momentum.x.toFixed(3)}, ${momentum.y.toFixed(3)}, ${momentum.z.toFixed(3)})`);
        if (this.selectedBody != null && this.secondarySelectedBody != null) {
            const distanceKm = this.selectedBody.position.subtract(this.secondarySelectedBody.position).magnitude();
            lines.push(`Distance ${this.selectedBody.name} - ${this.secondarySelectedBody.name} = ${Fmt.grouped0(distanceKm)} km`);
        }
        if (this.followedBody != null) {
            lines.push('Camera : suivi de ' + this.followedBody.name);
        }
        if (this.pendingSpawn != null) {
            lines.push('Pret a inserer : ' + this.pendingSpawn.name + ' (clic = pose immobile, glisser = pose + vitesse)');
        }
        if (this.assigningVelocity && this.selectedBody != null) {
            lines.push('Glisser pour definir la direction et la vitesse de ' + this.selectedBody.name);
        }

        const hint = this._isTouchDevice
            ? 'Toucher: selectionner (suivi camera) | Glisser: deplacer/lancer | 2 doigts: orbite + zoom | 3 doigts: panoramique'
            : 'Clic: selectionner (suivi camera) | Glisser: deplacer/lancer | Shift-clic: 2e corps | '
                + 'Clic droit: orbite | Ctrl+clic gauche: panoramique (relache le suivi) | C: recentrer | Shift+C: reprendre/relacher le suivi';

        // Narrow (phone-width) canvases get a smaller font and a box clamped to the
        // available width, with every line word-wrapped instead of running off-screen.
        const isNarrow = this.width < 480;
        const fontSize = isNarrow ? 11 : 13;
        const lineHeight = isNarrow ? 15 : 17;
        const hintFontSize = 11;
        const hintLineHeight = 15;
        const padding = isNarrow ? 10 : 12;
        // Below the width where style.css's max-width media query shows the floating
        // mobile panel-toggle button (top-right, fixed), reserve room so this box's own
        // top-right corner doesn't run underneath it.
        const reserveForToggle = this.width <= SimulationView.MOBILE_PANEL_BREAKPOINT_PX
            ? SimulationView.MOBILE_TOGGLE_RESERVED_PX : 0;
        const boxWidth = Math.max(200, Math.min(520, this.width - 28 - reserveForToggle));
        // A few px of slack below the true content width so a line that measures right at
        // the boundary still wraps instead of visually touching/crossing the box's edge.
        const contentWidth = boxWidth - padding * 2 - 6;

        ctx.font = `${fontSize}px "Segoe UI", sans-serif`;
        const wrappedLines = [];
        for (const line of lines) {
            wrappedLines.push(...SimulationView._wrapText(ctx, line, contentWidth));
        }

        ctx.font = `${hintFontSize}px "Segoe UI", sans-serif`;
        const hintLines = SimulationView._wrapText(ctx, hint, contentWidth);

        const boxHeight = padding * 2 + lineHeight * wrappedLines.length + 10 + hintLineHeight * hintLines.length;

        ctx.fillStyle = ColorUtil.rgba([18, 20, 34], 215 / 255);
        drawRoundRect(ctx, 14, 14, boxWidth, boxHeight, 14);
        ctx.fill();

        ctx.fillStyle = Palette.TEXT;
        ctx.font = `${fontSize}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'left';
        let y = 14 + padding + lineHeight - 5;
        for (const line of wrappedLines) {
            ctx.fillText(line, 14 + padding, y);
            y += lineHeight;
        }

        ctx.strokeStyle = Palette.DIVIDER;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(14 + padding, y - 4);
        ctx.lineTo(14 + boxWidth - padding, y - 4);
        ctx.stroke();
        y += 6;

        ctx.fillStyle = Palette.TEXT_MUTED;
        ctx.font = `${hintFontSize}px "Segoe UI", sans-serif`;
        for (const hintLine of hintLines) {
            ctx.fillText(hintLine, 14 + padding, y + 8);
            y += hintLineHeight;
        }
    }

    /** Greedy word-wrap of text into lines no wider than maxWidth, measured with ctx's current font. */
    static _wrapText(ctx, text, maxWidth) {
        const words = text.split(' ');
        const lines = [];
        let current = '';
        for (const word of words) {
            const candidate = current === '' ? word : current + ' ' + word;
            if (current !== '' && ctx.measureText(candidate).width > maxWidth) {
                lines.push(current);
                current = word;
            } else {
                current = candidate;
            }
        }
        if (current !== '') {
            lines.push(current);
        }
        return lines;
    }

    /**
     * A small fixed-size orientation gizmo in the bottom-left corner: the world
     * X/Y/Z axes projected through the camera's current orthonormal basis (no
     * perspective divide — a pure orientation indicator, not a scene object),
     * updating live as the camera orbits. Positive directions are bright,
     * labeled dots; negative directions are dim, unlabeled hollow dots.
     */
    _drawAxisGizmo(ctx) {
        const cx = SimulationView.GIZMO_MARGIN;
        const cy = this.height - SimulationView.GIZMO_MARGIN;

        const arms = [];
        for (const axis of SimulationView.GIZMO_AXES) {
            for (const sign of [1, -1]) {
                const dir = axis.direction.scale(sign);
                const camX = dir.dot(this.camRight);
                const camY = dir.dot(this.camUp);
                const camZ = dir.dot(this.camForward);
                const screenX = cx + camX * SimulationView.GIZMO_RADIUS;
                const screenY = cy - camY * SimulationView.GIZMO_RADIUS;
                arms.push({ screenX, screenY, depth: camZ, color: axis.color, label: axis.label, positive: sign > 0 });
            }
        }
        // Painter's algorithm: farthest arm first so nearer ones draw on top where they overlap.
        arms.sort((a, b) => b.depth - a.depth);

        const backdropRadius = SimulationView.GIZMO_RADIUS + 16;
        ctx.fillStyle = ColorUtil.rgba([18, 20, 34], 160 / 255);
        ctx.beginPath();
        ctx.ellipse(cx, cy, backdropRadius, backdropRadius, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.lineWidth = 2;
        for (const arm of arms) {
            ctx.strokeStyle = ColorUtil.rgba(arm.color, (arm.positive ? 255 : 110) / 255);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(arm.screenX, arm.screenY);
            ctx.stroke();
            if (arm.positive) {
                const dotRadius = 6;
                ctx.fillStyle = ctx.strokeStyle;
                ctx.beginPath();
                ctx.ellipse(arm.screenX, arm.screenY, dotRadius, dotRadius, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = '12px "Segoe UI", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(arm.label, arm.screenX, arm.screenY + 4);
                ctx.textAlign = 'left';
            } else {
                const dotRadius = 4;
                ctx.fillStyle = Palette.SPACE_TOP;
                ctx.beginPath();
                ctx.ellipse(arm.screenX, arm.screenY, dotRadius, dotRadius, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = ColorUtil.rgba(arm.color, 150 / 255);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(arm.screenX, arm.screenY, dotRadius, dotRadius, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.lineWidth = 2;
            }
        }
    }

    // ---- Interaction ----

    _canvasPoint(e) {
        const rect = this.canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    _touchPoint(touch) {
        const rect = this.canvas.getBoundingClientRect();
        return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
    }

    _touchCentroid(touches) {
        let x = 0, y = 0;
        for (let i = 0; i < touches.length; i++) {
            const p = this._touchPoint(touches[i]);
            x += p.x;
            y += p.y;
        }
        return { x: x / touches.length, y: y / touches.length };
    }

    _touchDistance(touches) {
        const a = this._touchPoint(touches[0]);
        const b = this._touchPoint(touches[1]);
        return Math.hypot(b.x - a.x, b.y - a.y);
    }

    // ---- Primary pointer gesture (mouse left button / one finger) ----
    // Shared by mousedown/mousemove/mouseup and single-finger touch so both input
    // types get identical select/drag/spawn/assign-velocity behavior.

    _primaryPointerDown(p, shiftKey = false) {
        if (this.assigningVelocity && this.selectedBody != null) {
            // The drag can start anywhere — it's a pure direction+magnitude
            // input (like a joystick), always anchored at the body's own
            // position, not wherever the cursor happens to be.
            this.dragStartWorld = this.selectedBody.position;
            this.dragStartScreen = p;
            this.dragCurrentScreen = p;
            this.dragging = true;
            this.pressedOnExistingBody = false;
            return;
        }
        if (shiftKey) {
            this.secondarySelectedBody = this._hitTestBody(p);
            return;
        }
        const hit = this._hitTestBody(p);
        this.pressedOnExistingBody = hit != null;
        this._setSelectedBody(hit);
        this.dragStartWorld = hit != null ? hit.position : this._screenToWorldOnPlane(p, this.cameraCenter);
        this.dragStartScreen = p;
        this.dragCurrentScreen = p;
        this.dragging = true;
    }

    _primaryPointerMove(p) {
        if (!this.dragging) {
            return;
        }
        this.dragCurrentScreen = p;
        if (this.pressedOnExistingBody && this.selectedBody != null) {
            this.selectedBody.position = this._screenToWorldOnPlane(this.dragCurrentScreen, this.dragStartWorld);
        }
    }

    _primaryPointerUp(p) {
        if (this.assigningVelocity) {
            this.assigningVelocity = false;
            this.dragging = false;
            if (this.selectedBody != null) {
                const releaseWorld = this._screenToWorldOnPlane(p, this.dragStartWorld);
                this.selectedBody.velocity = releaseWorld.subtract(this.dragStartWorld).scale(SimulationView.DRAG_VELOCITY_SCALE);
                this.initialEnergy = this.simulation.totalEnergy();
            }
            return;
        }
        if (!this.dragging) {
            return;
        }
        this.dragging = false;
        if (this.pressedOnExistingBody) {
            this.pressedOnExistingBody = false;
            return;
        }
        const releaseScreen = p;
        const dx0 = releaseScreen.x - this.dragStartScreen.x;
        const dy0 = releaseScreen.y - this.dragStartScreen.y;
        const isClick = Math.hypot(dx0, dy0) < 5;
        if (this.pendingSpawn != null) {
            // Preset bodies can be placed at rest (a plain click) as well as
            // with an initial velocity (a drag) — the click case is the
            // "insert without velocity, set direction/speed afterward" workflow.
            const releaseWorld = this._screenToWorldOnPlane(releaseScreen, this.dragStartWorld);
            const velocity = isClick ? Vector3D.ZERO
                : releaseWorld.subtract(this.dragStartWorld).scale(SimulationView.DRAG_VELOCITY_SCALE);
            const placed = this.pendingSpawn.create(this.dragStartWorld, velocity);
            placed.showTrail = this.showTrails;
            this.simulation.addBody(placed);
            this.initialEnergy = this.simulation.totalEnergy();
            this._setSelectedBody(placed);
            this.pendingSpawn = null;
            return;
        }
        if (isClick) {
            return;
        }
        const releaseWorld = this._screenToWorldOnPlane(releaseScreen, this.dragStartWorld);
        let body;
        if (this.spawnAsPhoton) {
            // A photon has no rest mass, so only the drag's direction
            // matters — its speed is fixed at c, not scaled by how far you
            // dragged.
            const direction = releaseWorld.subtract(this.dragStartWorld).normalize();
            const velocity = direction.scale(Units.SPEED_OF_LIGHT_KM_S);
            body = new Body('Photon ' + this.photonCounter++, 0, this.spawnRadius, SimulationView.PHOTON_COLOR, this.dragStartWorld, velocity);
        } else {
            const velocity = releaseWorld.subtract(this.dragStartWorld).scale(SimulationView.DRAG_VELOCITY_SCALE);
            body = new Body('Ajout ' + this.spawnCounter++, this.spawnMass, this.spawnRadius, SimulationView._randomColor(), this.dragStartWorld, velocity);
            body.rotationPeriodSeconds = SimulationView.DEFAULT_SPAWN_ROTATION_PERIOD_SECONDS;
            body.surfaceSeed = randomSeed();
        }
        body.showTrail = this.showTrails;
        this.simulation.addBody(body);
        this.initialEnergy = this.simulation.totalEnergy();
    }

    /** Abandons an in-progress single-finger drag without committing it (spawn/velocity-assign
     * stay armed for a clean retry) — used when a second or third finger touches down mid-gesture. */
    _cancelPrimaryDrag() {
        this.dragging = false;
        this.pressedOnExistingBody = false;
    }

    // ---- Touch gestures ----
    // One finger: primary pointer (see above). Two fingers: orbit (from centroid
    // movement) + pinch-zoom (from distance change) together, since there's no right
    // mouse button on touch. Three fingers: pan, since there's no Ctrl key on touch.

    _beginTouchGesture(touches) {
        if (touches.length === 1) {
            this._touchMode = 'primary';
            this._primaryPointerDown(this._touchPoint(touches[0]));
        } else if (touches.length === 2) {
            this._touchMode = 'orbitZoom';
            this.orbitStartScreen = this._touchCentroid(touches);
            this.orbitStartAzimuth = this.cameraAzimuth;
            this.orbitStartElevation = this.cameraElevation;
            this._pinchStartDistance = this._touchDistance(touches);
            this._pinchStartScale = this.pixelsPerUnit;
        } else if (touches.length >= 3) {
            this._touchMode = 'pan';
            // A manual pan overrides any active follow — otherwise the next
            // frame's auto-recenter would immediately fight the drag.
            this.followedBody = null;
            this.panStartScreen = this._touchCentroid(touches);
            this.panStartCameraCenter = this.cameraCenter;
        } else {
            this._touchMode = 'none';
        }
    }

    _endActiveTouchGesture() {
        if (this._touchMode === 'primary') {
            this._cancelPrimaryDrag();
        }
        this._touchMode = 'none';
    }

    _bindTouchEvents(canvas) {
        canvas.addEventListener('touchstart', (e) => {
            canvas.focus();
            e.preventDefault();
            this._endActiveTouchGesture();
            this._beginTouchGesture(e.touches);
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            if (this._touchMode === 'primary' && e.touches.length === 1) {
                this._primaryPointerMove(this._touchPoint(e.touches[0]));
            } else if (this._touchMode === 'orbitZoom' && e.touches.length === 2) {
                const centroid = this._touchCentroid(e.touches);
                const dx = centroid.x - this.orbitStartScreen.x;
                const dy = centroid.y - this.orbitStartScreen.y;
                this.cameraAzimuth = this.orbitStartAzimuth + dx * 0.008;
                const newElevation = this.orbitStartElevation - dy * 0.008;
                this.cameraElevation = Math.max(-SimulationView.MAX_ELEVATION, Math.min(SimulationView.MAX_ELEVATION, newElevation));

                const distance = this._touchDistance(e.touches);
                if (this._pinchStartDistance > 1e-6) {
                    const factor = distance / this._pinchStartDistance;
                    this.pixelsPerUnit = Math.max(1e-20, Math.min(200.0, this._pinchStartScale * factor));
                }
            } else if (this._touchMode === 'pan' && e.touches.length >= 3) {
                const centroid = this._touchCentroid(e.touches);
                const dx = centroid.x - this.panStartScreen.x;
                const dy = centroid.y - this.panStartScreen.y;
                const sceneShiftRight = dx * SimulationView.CAMERA_DISTANCE / this.focalLength;
                const sceneShiftUp = -dy * SimulationView.CAMERA_DISTANCE / this.focalLength;
                const sceneShift = this.camRight.scale(sceneShiftRight).add(this.camUp.scale(sceneShiftUp));
                this.cameraCenter = this.panStartCameraCenter.subtract(sceneShift.scale(1.0 / this.pixelsPerUnit));
            }
        }, { passive: false });

        const onTouchEnd = (e) => {
            e.preventDefault();
            if (this._touchMode === 'primary') {
                this._primaryPointerUp(this._touchPoint(e.changedTouches[0]));
            }
            this._touchMode = 'none';
            // Fingers still down after this one lifted (e.g. 3 -> 2 -> 1) start a
            // fresh gesture for whatever mode that remaining count now means.
            this._beginTouchGesture(e.touches);
        };
        canvas.addEventListener('touchend', onTouchEnd, { passive: false });
        canvas.addEventListener('touchcancel', (e) => {
            e.preventDefault();
            this._endActiveTouchGesture();
        }, { passive: false });
    }

    _bindEvents() {
        const canvas = this.canvas;
        canvas.tabIndex = 0;
        canvas.style.outline = 'none';
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            // Normalized so one typical mouse-wheel notch (~100px of deltaY)
            // matches Java's getWheelRotation() == 1, but fractional trackpad
            // deltas still zoom smoothly instead of being dropped.
            const rotation = e.deltaY / 100;
            const factor = Math.pow(1.1, -rotation);
            this.pixelsPerUnit = Math.max(1e-20, Math.min(200.0, this.pixelsPerUnit * factor));
        }, { passive: false });

        canvas.addEventListener('mousedown', (e) => {
            canvas.focus();
            const p = this._canvasPoint(e);
            if (e.button === 2) {
                this.orbitingCamera = true;
                this.orbitStartScreen = p;
                this.orbitStartAzimuth = this.cameraAzimuth;
                this.orbitStartElevation = this.cameraElevation;
                return;
            }
            if (e.button === 0 && e.ctrlKey) {
                // A manual pan overrides any active follow — otherwise the next
                // frame's auto-recenter would immediately fight the drag.
                this.followedBody = null;
                this.panningCamera = true;
                this.panStartScreen = p;
                this.panStartCameraCenter = this.cameraCenter;
                return;
            }
            if (e.button !== 0) {
                return;
            }
            this._primaryPointerDown(p, e.shiftKey);
        });

        window.addEventListener('mouseup', (e) => {
            if (e.button === 2) {
                this.orbitingCamera = false;
                return;
            }
            if (this.panningCamera) {
                // Checked via the flag (not button/modifier) since Ctrl may
                // already be released by the time this fires, even though it
                // was a left button.
                this.panningCamera = false;
                return;
            }
            this._primaryPointerUp(this._canvasPoint(e));
        });

        window.addEventListener('mousemove', (e) => {
            if (this.orbitingCamera) {
                const p = this._canvasPoint(e);
                const dx = p.x - this.orbitStartScreen.x;
                const dy = p.y - this.orbitStartScreen.y;
                this.cameraAzimuth = this.orbitStartAzimuth + dx * 0.008;
                const newElevation = this.orbitStartElevation - dy * 0.008;
                this.cameraElevation = Math.max(-SimulationView.MAX_ELEVATION, Math.min(SimulationView.MAX_ELEVATION, newElevation));
                return;
            }
            if (this.panningCamera) {
                // Screen-space pan: shift the focus point so that, at its own
                // depth (exactly CAMERA_DISTANCE from the camera), scene content
                // tracks the cursor 1:1 — the same "grab the canvas" feel as a 2D pan.
                const p = this._canvasPoint(e);
                const dx = p.x - this.panStartScreen.x;
                const dy = p.y - this.panStartScreen.y;
                const sceneShiftRight = dx * SimulationView.CAMERA_DISTANCE / this.focalLength;
                const sceneShiftUp = -dy * SimulationView.CAMERA_DISTANCE / this.focalLength;
                const sceneShift = this.camRight.scale(sceneShiftRight).add(this.camUp.scale(sceneShiftUp));
                this.cameraCenter = this.panStartCameraCenter.subtract(sceneShift.scale(1.0 / this.pixelsPerUnit));
                return;
            }
            this._primaryPointerMove(this._canvasPoint(e));
        });

        this._bindTouchEvents(canvas);

        window.addEventListener('keydown', (e) => {
            if (document.body.classList.contains('help-modal-open')) {
                return;
            }
            const active = document.activeElement;
            const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
            if (typing) {
                return;
            }
            switch (e.code) {
                case 'Space':
                    e.preventDefault();
                    this.togglePause();
                    break;
                case 'KeyR':
                    this.currentPresetLoader();
                    break;
                case 'Delete':
                case 'Backspace':
                    this._deleteSelectedBody();
                    break;
                case 'KeyC':
                    if (e.shiftKey) {
                        this.toggleFollowSelected();
                    } else {
                        this.recenterCamera();
                    }
                    break;
                default:
                    break;
            }
        });
    }
}

/** ctx.roundRect isn't universally available yet; a tiny manual fallback. */
function drawRoundRect(ctx, x, y, width, height, radius) {
    if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, radius);
        return;
    }
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
}
