import { describe, expect, it } from 'vitest';

import { buildOpenMeteoUrl } from '../open-meteo';
import type { Settings } from '../types';

describe('buildOpenMeteoUrl', () => {
  it('builds an Open-Meteo URL with unit parameters and forecast config', () => {
    const location = {
      id: 'loc-1',
      name: 'Test',
      lat: 40.1,
      lon: -83.0,
      order: 0,
    };
    const settings: Settings = {
      tempUnit: 'f',
      windUnit: 'mph',
      precipUnit: 'in',
      localeDefaulted: false,
    };

    const url = new URL(buildOpenMeteoUrl(location, settings));

    expect(`${url.origin}${url.pathname}`).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe(location.lat.toString());
    expect(url.searchParams.get('longitude')).toBe(location.lon.toString());
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
    expect(url.searchParams.get('wind_speed_unit')).toBe('mph');
    expect(url.searchParams.get('precipitation_unit')).toBe('inch');
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('timezone')).toBe('auto');

    const current = url.searchParams.get('current') ?? '';
    const daily = url.searchParams.get('daily') ?? '';
    expect(current).toContain('weather_code');
    expect(daily).toContain('weather_code');
  });

  it('uses metric unit mappings when configured', () => {
    const location = {
      id: 'loc-2',
      name: 'Metric',
      lat: 10,
      lon: 20,
      order: 0,
    };
    const settings: Settings = {
      tempUnit: 'c',
      windUnit: 'kph',
      precipUnit: 'mm',
      localeDefaulted: false,
    };

    const url = new URL(buildOpenMeteoUrl(location, settings));

    expect(url.searchParams.get('temperature_unit')).toBe('celsius');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kmh');
    expect(url.searchParams.get('precipitation_unit')).toBe('mm');
  });
});
