import { describe, expect, it } from 'vitest';

import { describeWeatherCode } from '../weather-codes';

describe('describeWeatherCode', () => {
  it('returns labels for known codes', () => {
    expect(describeWeatherCode(0)).toBe('Clear sky');
    expect(describeWeatherCode(95)).toBe('Thunderstorm');
  });

  it('returns Unknown for invalid codes', () => {
    expect(describeWeatherCode(999)).toBe('Unknown');
    expect(describeWeatherCode(Number.NaN)).toBe('Unknown');
  });
});
