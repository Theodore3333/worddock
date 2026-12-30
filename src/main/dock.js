'use strict';

const {
  DEFAULT_WIDTH,
  MIN_WIDTH,
  MAX_WIDTH,
  COLLAPSED_WIDTH,
  COLLAPSED_HEIGHT
} = require('./constants');

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Width is allowed to grow up to 60% of the usable screen, but never beyond
 * MAX_WIDTH and never below MIN_WIDTH (unless the display itself is tiny).
 */
function clampDockWidth(width, workAreaWidth) {
  const areaWidth = Math.max(200, Number(workAreaWidth) || 1440);
  const maxWidth = Math.max(
    220,
    Math.min(MAX_WIDTH, Math.floor(areaWidth * 0.6))
  );
  const minWidth = Math.min(MIN_WIDTH, maxWidth);
  const numeric = Number(width);
  const candidate = Number.isFinite(numeric) ? numeric : DEFAULT_WIDTH;
  return Math.round(clampNumber(candidate, minWidth, maxWidth));
}

/**
 * Compute the always-docked window bounds for a side, width and collapse
 * state. The panel is anchored to the inner edge of the display work area;
 * collapsed mode becomes a slim vertical tab centered on the edge.
 */
function computeDockBounds({ workArea, side, width, collapsed }) {
  const area = workArea || { x: 0, y: 0, width: 1440, height: 900 };
  const dockSide = side === 'left' ? 'left' : 'right';

  if (collapsed) {
    const w = Math.min(COLLAPSED_WIDTH, area.width);
    const h = Math.min(COLLAPSED_HEIGHT, area.height);
    return {
      x: dockSide === 'left' ? area.x : area.x + area.width - w,
      y: area.y + Math.round((area.height - h) / 2),
      width: w,
      height: h
    };
  }

  const w = clampDockWidth(width, area.width);
  return {
    x: dockSide === 'left' ? area.x : area.x + area.width - w,
    y: area.y,
    width: w,
    height: area.height
  };
}

module.exports = {
  clampDockWidth,
  computeDockBounds
};
