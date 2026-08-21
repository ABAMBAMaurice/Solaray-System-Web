'use strict';

window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('sim-canvas');
    const panel = document.getElementById('control-panel');

    const sim = new SimulationView(canvas);
    buildControlPanel(panel, sim);

    canvas.focus();

    // Mobile/tablet layout: the control panel becomes an off-canvas drawer (see the
    // max-width media query in style.css) toggled by this floating button, closable
    // via the backdrop or by touching the canvas to get back to the simulation.
    const panelToggle = document.getElementById('panel-toggle');
    const panelBackdrop = document.getElementById('panel-backdrop');
    if (panelToggle && panelBackdrop) {
        const setOpen = (open) => {
            panel.classList.toggle('open', open);
            panelBackdrop.classList.toggle('open', open);
            panelToggle.setAttribute('aria-expanded', String(open));
            panelToggle.textContent = open ? '✕' : '⚙';
        };
        panelToggle.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
        panelBackdrop.addEventListener('click', () => setOpen(false));
        canvas.addEventListener('touchstart', () => setOpen(false), { passive: true });
    }

    // Exposed for convenience (browser console tinkering), mirroring this being a sandbox tool.
    window.sim = sim;
});
