import { describe, expect, it } from 'vitest';
import { getHourlyWindow } from '../hourly-window';

const labels = ['2026-01-12', '2026-01-13', '2026-01-14'].flatMap((date) =>
  Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`),
);

const now = Date.parse('2026-01-13T02:30Z');

function windowLabels(window: ReturnType<typeof getHourlyWindow>) {
  return window.samples.map(({ index }) => labels[index]);
}

describe('getHourlyWindow', () => {
  it('starts at the current minute in the forecast location and rolls into the next day', () => {
    const window = getHourlyWindow(labels, 'America/New_York', undefined, now);
    expect(window.rolling).toBe(true);
    expect(window.start).toBe(Date.parse('2026-01-12T21:30Z'));
    expect(window.end).toBe(Date.parse('2026-01-13T21:30Z'));
    expect(windowLabels(window)).toEqual(labels.slice(22, 46));
    expect(window.samples[0]?.position).toBeCloseTo(0.5 / 24);
  });

  it('plots a selected day from local midnight and excludes the next midnight', () => {
    const window = getHourlyWindow(labels, 'America/New_York', '2026-01-13', now);
    expect(window.rolling).toBe(false);
    expect(windowLabels(window)).toEqual(labels.slice(24, 48));
    expect(window.samples[0]?.position).toBe(0);
    expect(window.samples.at(-1)?.position).toBeCloseTo(23 / 24);
  });

  it('does not pull samples from outside the window when the forecast is incomplete', () => {
    const window = getHourlyWindow(['2026-01-12T21:00', '2026-01-13T22:00'], 'America/New_York', undefined, now);
    expect(window.samples).toEqual([]);
  });

  it('ends 24 elapsed hours after now, even if the location changes clocks', () => {
    const beforeSpringForward = Date.parse('2026-03-07T17:00Z');
    const window = getHourlyWindow([], 'America/New_York', undefined, beforeSpringForward);
    expect(window.start).toBe(Date.parse('2026-03-07T12:00Z'));
    expect(window.end).toBe(Date.parse('2026-03-08T13:00Z'));
  });
});
