'use strict';

window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('sim-canvas');
    const panel = document.getElementById('control-panel');

    const sim = new SimulationView(canvas);
    buildControlPanel(panel, sim);

    canvas.focus();

    // Exposed for convenience (browser console tinkering), mirroring this being a sandbox tool.
    window.sim = sim;
});
