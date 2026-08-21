'use strict';

const Palette = {
    SPACE_TOP: 'rgb(6, 8, 20)',
    SPACE_BOTTOM: 'rgb(16, 14, 32)',

    // Flat elevation scale, each tier a touch lighter than the one below:
    // PANEL_BG (app background) < CARD (grouped section) < SURFACE (control,
    // e.g. a button or field at rest) < CARD_HOVER (that control, hovered/active).
    PANEL_BG: 'rgb(18, 20, 34)',
    CARD: 'rgb(28, 31, 48)',
    SURFACE: 'rgb(36, 40, 60)',
    CARD_HOVER: 'rgb(48, 53, 80)',

    ACCENT: 'rgb(122, 162, 255)',
    ACCENT_RGB: [122, 162, 255],
    TEXT: 'rgb(235, 236, 242)',
    TEXT_MUTED: 'rgb(150, 154, 172)',
    DIVIDER: 'rgba(255, 255, 255, 0.086)',

    withAlpha(rgb, alpha) {
        // rgb: [r,g,b], alpha: 0..1
        return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
    },
};
