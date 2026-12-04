import { describe, expect, it } from 'vitest';
import { FRAME_MS, frameDue, shouldAnimate } from '../src/office/loop';

describe('render loop', () => {
  it('runs only while the page is visible and the office is not paused (hidden tab)', () => {
    expect(shouldAnimate({ pageHidden: false, paused: false })).toBe(true);
    expect(shouldAnimate({ pageHidden: true, paused: false })).toBe(false);
    expect(shouldAnimate({ pageHidden: false, paused: true })).toBe(false);
    expect(shouldAnimate({ pageHidden: true, paused: true })).toBe(false);
  });

  it('draws at most 30 frames per second', () => {
    expect(FRAME_MS).toBeCloseTo(1000 / 30, 9);
    expect(frameDue(1000, 1000 - FRAME_MS)).toBe(true);
    expect(frameDue(1000, 990)).toBe(false);
    expect(frameDue(16, 0)).toBe(false);
  });
});
