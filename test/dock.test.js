'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeDockBounds, clampDockWidth } = require('../src/main/dock');
const {
  DEFAULT_WIDTH,
  MIN_WIDTH,
  MAX_WIDTH,
  COLLAPSED_WIDTH,
  COLLAPSED_HEIGHT
} = require('../src/main/constants');

const workArea = { x: 0, y: 25, width: 1440, height: 875 };

test('docked on the right fills the work area height and anchors to the right edge', () => {
  const bounds = computeDockBounds({
    workArea,
    side: 'right',
    width: DEFAULT_WIDTH,
    collapsed: false
  });
  assert.equal(bounds.x, workArea.x + workArea.width - DEFAULT_WIDTH);
  assert.equal(bounds.y, workArea.y);
  assert.equal(bounds.width, DEFAULT_WIDTH);
  assert.equal(bounds.height, workArea.height);
});

test('docked on the left anchors to the left edge', () => {
  const bounds = computeDockBounds({
    workArea,
    side: 'left',
    width: 460,
    collapsed: false
  });
  assert.equal(bounds.x, workArea.x);
  assert.equal(bounds.y, workArea.y);
  assert.equal(bounds.width, 460);
  assert.equal(bounds.height, workArea.height);
});

test('collapsed bounds are a narrow centered edge tab', () => {
  const bounds = computeDockBounds({
    workArea,
    side: 'right',
    width: 500,
    collapsed: true
  });
  assert.equal(bounds.width, COLLAPSED_WIDTH);
  assert.equal(bounds.height, COLLAPSED_HEIGHT);
  assert.equal(bounds.x, workArea.x + workArea.width - COLLAPSED_WIDTH);
  assert.equal(
    bounds.y,
    workArea.y + Math.round((workArea.height - COLLAPSED_HEIGHT) / 2)
  );
});

test('collapsed bounds use the left edge when docked left', () => {
  const bounds = computeDockBounds({
    workArea,
    side: 'left',
    width: 500,
    collapsed: true
  });
  assert.equal(bounds.x, workArea.x);
});

test('width is clamped between the minimum and maximum', () => {
  assert.equal(clampDockWidth(10, 1440), MIN_WIDTH);
  assert.equal(clampDockWidth(9999, 1440), MAX_WIDTH);
  assert.equal(clampDockWidth(480, 1440), 480);
});

test('width never exceeds 60 percent of a narrow work area', () => {
  const width = clampDockWidth(700, 1000);
  assert.equal(width, 600);
  assert.ok(width < MAX_WIDTH);
  assert.equal(clampDockWidth(650, 800), 480);
  assert.ok(clampDockWidth(700, 400) <= 240);
});

test('a work area with a display offset docks within that work area', () => {
  const offsetArea = { x: 1440, y: 0, width: 1280, height: 800 };
  const bounds = computeDockBounds({
    workArea: offsetArea,
    side: 'right',
    width: 400,
    collapsed: false
  });
  assert.equal(bounds.x, 1440 + 1280 - 400);
  assert.equal(bounds.y, 0);
});
