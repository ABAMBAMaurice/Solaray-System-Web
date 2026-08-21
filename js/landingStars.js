'use strict';

/**
 * Standalone twinkling starfield for the landing page background — same visual idea as
 * SimulationView's starfield, but deliberately not sharing that code: this page doesn't
 * load the physics engine at all, and pulling in SimulationView just for its background
 * would mean loading the whole simulation stack for a static page.
 */
window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('starfield');
    if (canvas == null) {
        return;
    }
    const ctx = canvas.getContext('2d');
    const STAR_COUNT = 140;
    let stars = [];
    let width = 0;
    let height = 0;
    let dpr = 1;

    function resize() {
        dpr = window.devicePixelRatio || 1;
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
    }

    function generateStars() {
        stars = [];
        for (let i = 0; i < STAR_COUNT; i++) {
            stars.push({
                xFraction: Math.random(),
                yFraction: Math.random(),
                baseAlpha: 0.25 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                size: 1 + Math.random() * 1.6,
            });
        }
    }

    function draw(nowMs) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        const t = nowMs / 1000.0;
        ctx.fillStyle = '#ffffff';
        for (const star of stars) {
            const alpha = Math.max(0, Math.min(1, star.baseAlpha + 0.25 * Math.sin(t * 1.5 + star.phase)));
            ctx.globalAlpha = alpha;
            const x = star.xFraction * width;
            const y = star.yFraction * height;
            ctx.beginPath();
            ctx.ellipse(x, y, star.size / 2, star.size / 2, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        requestAnimationFrame(draw);
    }

    resize();
    generateStars();
    window.addEventListener('resize', () => {
        resize();
        generateStars();
    });
    requestAnimationFrame(draw);
});
