'use strict';

/**
 * Real, CC-BY-4.0-licensed equirectangular photo textures (2k, Solar System Scope --
 * https://www.solarsystemscope.com/textures/, "use, adapt and share for any purpose, even
 * commercially") for the Sun, the 8 planets and the Moon. Loaded asynchronously from
 * images/textures/ (unlike SurfaceTextures' procedural Earth/Moon textures, which are
 * synchronous pure math) — SimulationView checks RealTextures.get(body.name) each frame and
 * simply keeps rendering the plain gradient sphere (or, for Earth/Moon, the procedural
 * texture) until an entry appears, so there's no loading state to manage explicitly.
 */
const RealTextures = (() => {
    const SOURCES = {
        Soleil: 'images/textures/2k_sun.jpg',
        Mercure: 'images/textures/2k_mercury.jpg',
        Venus: 'images/textures/2k_venus_surface.jpg',
        Terre: 'images/textures/2k_earth_daymap.jpg',
        Lune: 'images/textures/2k_moon.jpg',
        Mars: 'images/textures/2k_mars.jpg',
        Jupiter: 'images/textures/2k_jupiter.jpg',
        Saturne: 'images/textures/2k_saturn.jpg',
        Uranus: 'images/textures/2k_uranus.jpg',
        Neptune: 'images/textures/2k_neptune.jpg',
    };

    const ready = {};
    const offscreen = document.createElement('canvas');
    const offscreenCtx = offscreen.getContext('2d');

    function load(name, src) {
        const img = new Image();
        img.onload = () => {
            try {
                offscreen.width = img.naturalWidth;
                offscreen.height = img.naturalHeight;
                offscreenCtx.drawImage(img, 0, 0);
                const imageData = offscreenCtx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
                const rgba = imageData.data;
                const rgb = new Uint8ClampedArray(img.naturalWidth * img.naturalHeight * 3);
                for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) {
                    rgb[j] = rgba[i];
                    rgb[j + 1] = rgba[i + 1];
                    rgb[j + 2] = rgba[i + 2];
                }
                ready[name] = { width: img.naturalWidth, height: img.naturalHeight, pixels: rgb };
            } catch (err) {
                // getImageData taints under file:// in some browsers (Chrome treats every
                // file:// resource as opaque-origin) even for images in the same folder.
                // Silently skip this body's real texture rather than crash the render loop —
                // SimulationView already falls back to its existing look when no entry exists
                // here. Works normally over http(s), including the real deployed site.
            }
        };
        img.src = src;
    }

    for (const name in SOURCES) {
        load(name, SOURCES[name]);
    }

    /** Returns {width, height, pixels} once name's real texture has loaded, else null. */
    function get(name) {
        return ready[name] || null;
    }

    return { get };
})();
