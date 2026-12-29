import { describe, expect, it } from 'vitest';

import { getIconPaths, pickWeatherIcon, pickWeatherIconNameByCode } from '../weather-icons';

describe('pickWeatherIconNameByCode', () => {
  it('picks day and night icons for known codes', () => {
    expect(pickWeatherIconNameByCode(0, true)).toBe('clear-day');
    expect(pickWeatherIconNameByCode(0, false)).toBe('clear-night');
  });

  it('uses single icon names for severe codes', () => {
    expect(pickWeatherIconNameByCode(96, true)).toBe('severe-thunderstorm');
  });

  it('falls back to cloudy when code is unknown', () => {
    expect(pickWeatherIconNameByCode(999, true)).toBe('cloudy-2-day');
  });
});

describe('getIconPaths', () => {
  it('returns paths for expected icon sizes', () => {
    const paths = getIconPaths('clear-day');
    expect(paths[16]).toBe('weather-icons/png/clear-day-16.png');
    expect(paths[32]).toBe('weather-icons/png/clear-day-32.png');
    expect(paths[48]).toBe('weather-icons/png/clear-day-48.png');
    expect(paths[96]).toBe('weather-icons/png/clear-day-96.png');
    expect(paths[128]).toBe('weather-icons/png/clear-day-128.png');
  });
});

describe('pickWeatherIcon', () => {
  it('picks the night icon when isDay is false', () => {
    const cacheItem = {
      fetchedAt: 0,
      timezone: 'UTC',
      weatherCode: 0,
      current: {
        time: '',
        temperature: 0,
        apparentTemperature: 0,
        precipitation: 0,
        windSpeed: 0,
        humidity: 0,
        isDay: false,
      },
      daily: {
        tempMax: 0,
        tempMin: 0,
        sunrise: '',
        sunset: '',
      },
      dailyForecast: {
        time: [],
        tempMax: [],
        tempMin: [],
        weatherCode: [],
      },
      hourly: {
        time: [],
        temperature: [],
        windSpeed: [],
        humidity: [],
        precipitation: [],
      },
    };

    expect(pickWeatherIcon(cacheItem)).toBe('clear-night');
  });
});
