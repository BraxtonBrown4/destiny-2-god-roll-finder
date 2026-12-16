import { expect, it } from '@jest/globals';
import { DARK_THEME, LIGHT_THEME } from './theme';

// WCAG relative luminance for opaque sRGB tokens.
function luminance(hex: string) {
  const linear = (offset: number) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

it.each([DARK_THEME, LIGHT_THEME])('keeps $appearance text and controls legible', (theme) => {
  for (const color of [theme.text, theme.error]) {
    expect(contrast(color, theme.background)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(theme.border, theme.background)).toBeGreaterThanOrEqual(3);
  for (const fill of [theme.action, theme.pressed, theme.disabled]) {
    expect(contrast(fill, theme.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(fill, theme.onAction)).toBeGreaterThanOrEqual(4.5);
  }
});
