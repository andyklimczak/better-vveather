import { test, expect, type Page } from '@playwright/test';

// UI fixtures only: no real weather, extension storage, or AMO calls.
async function mockExtension(page: Page, empty = false) {
  // Jan 12, 9:30 PM in New York; charts shouldn't use the browser timezone or cache timestamp.
  await page.clock.setFixedTime(new Date('2026-01-13T02:30:00Z'));
  await page.addInitScript(({ empty }) => {
    const date = '2026-01-12';
    const dates = [date, '2026-01-13', '2026-01-14'];
    const hours = dates.flatMap((day) => Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, '0')}:00`));
    const store: Record<string, unknown> = {
      locations: empty ? [] : [
        { id: 'test-city', name: 'Test City', lat: 40, lon: -74, order: 0 },
        { id: 'test-city-2', name: 'Second City', lat: 41, lon: -73, order: 1 },
      ],
      settings: { tempUnit: 'c', windUnit: 'kph', precipUnit: 'mm', localeDefaulted: false },
      weatherCache: {
        'test-city': {
          fetchedAt: 1768219200000, timezone: 'America/New_York', weatherCode: 0,
          current: { time: `${date}T12:00`, temperature: 20, apparentTemperature: 19, precipitation: 0, windSpeed: 10, humidity: 50, isDay: true },
          daily: { tempMax: 22, tempMin: 12, sunrise: `${date}T07:00`, sunset: `${date}T17:00` },
          dailyForecast: { time: dates, tempMax: [22, 19, 21], tempMin: [12, 8, 10], weatherCode: [0, 61, 3] },
          hourly: {
            time: hours,
            temperature: hours.map((_, index) => 14 + 6 * Math.sin((index % 24 - 8) * Math.PI / 12)),
            windSpeed: hours.map((_, index) => 10 + index % 8),
            humidity: hours.map((_, index) => 55 + index % 20),
            precipitation: hours.map((_, index) => (index % 12 > 6 ? (index % 12 - 6) / 3 : 0)),
          },
        },
      },
    };
    const api = {
      runtime: { id: 'test-extension', getURL: (path: string) => new URL(path, window.location.href).href, sendMessage: async () => ({}), openOptionsPage: async () => {} },
      storage: {
        local: {
          get: async (key: string) => ({ [key]: store[key] }),
          set: async (values: Record<string, unknown>) => { Object.assign(store, values); },
        },
        onChanged: { addListener: () => {} },
      },
    };
    Object.defineProperty(window, 'browser', { value: api, configurable: true });
    Object.defineProperty(window, 'chrome', { value: api, configurable: true });
  }, { empty });
}

for (const theme of ['light', 'dark'] as const) {
  test(`popup weather, charts, and focus in ${theme} mode`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await mockExtension(page);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('popup.html');
    await expect(page.locator('#temp-value')).toHaveText('20C');
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await expect(page.locator('.hero')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(32, 42, 54)' : 'rgb(255, 248, 239)');
    for (const [metric, dark, light] of [
      ['temp', 'rgb(255, 161, 138)', 'rgb(198, 76, 49)'],
      ['wind', 'rgb(109, 211, 196)', 'rgb(22, 120, 110)'],
      ['humidity', 'rgb(165, 180, 255)', 'rgb(76, 97, 207)'],
      ['precip', 'rgb(133, 186, 255)', 'rgb(34, 102, 198)'],
    ] as const) {
      await page.locator(`[data-metric="${metric}"]`).click();
      const series = page.locator(metric === 'precip' ? '.chart-bar' : '.chart-line').first();
      await expect(series).toHaveCSS(metric === 'precip' ? 'fill' : 'stroke', theme === 'dark' ? dark : light);
      if (metric !== 'precip') await expect(series).toHaveAttribute('d', / C /);
    }
    await page.locator('#next-btn').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#refresh-btn')).toBeFocused();
    await expect(page.locator('#refresh-btn')).toHaveCSS('outline-style', 'solid');
    await page.locator('#next-btn').click();
    await expect(page.locator('#location-label')).toHaveText('Second City');
    await page.locator('#prev-btn').click();
    await expect(page.locator('#location-label')).toHaveText('Test City');
    expect(errors).toEqual([]);
  });

  test(`empty popup is visible in ${theme} mode`, async ({ page }) => {
    await mockExtension(page, true);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('popup.html');
    await expect(page.getByRole('button', { name: 'Open Options' })).toBeVisible();
    await expect(page.locator('#popup')).toBeHidden();
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
  });

  test(`Options inputs, suggestions, errors, and units in ${theme} mode`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await mockExtension(page);
    await page.route('https://geocoding-api.open-meteo.com/**', (route) => route.fulfill({
      json: { results: [{ id: 1, name: 'Lisbon', country: 'Portugal', latitude: 38.72, longitude: -9.14 }] },
    }));
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('options.html');
    await expect(page.locator('.location-row')).toHaveCount(2);
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await expect(page.locator('#location-query')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(24, 35, 48)' : 'rgb(255, 255, 255)');
    await page.getByRole('button', { name: 'Add location' }).click();
    await expect(page.locator('#add-error')).toHaveText('Select a location from the suggestions.');
    if (theme === 'dark') await expect(page.locator('#add-error')).toHaveCSS('color', 'rgb(255, 180, 165)');
    await page.locator('#location-query').fill('Lisbon');
    await expect(page.locator('.suggestion')).toHaveText('Lisbon, Portugal');
    await page.locator('.suggestion').click();
    await page.getByRole('button', { name: 'Add location' }).click();
    await expect(page.locator('.location-row')).toHaveCount(3);
    await page.locator('#temp-unit').selectOption('f');
    await expect(page.locator('#temp-unit')).toHaveValue('f');
    expect(errors).toEqual([]);
  });
}

test.describe('hourly forecast ranges', () => {
  test.use({ locale: 'en-US', timezoneId: 'Asia/Tokyo' });

  test('Today rolls across midnight, while a selected day covers midnight to midnight', async ({ page }) => {
    await mockExtension(page);
    await page.goto('popup.html');
    const title = page.locator('#chart-title');
    const range = page.locator('#chart-range');
    const plot = page.locator('#chart-plot');
    const tooltip = page.locator('#chart-tooltip');

    await expect(title).toHaveText('Next 24 hours');
    await expect(range).toHaveText('Jan 12, 9:30 PM → Jan 13, 9:30 PM');
    await expect(page.locator('#chart-x-axis span').first()).toHaveText('Now');
    await plot.press('Home');
    await expect(tooltip).toContainText('Jan 12, 10:00 PM');
    await plot.press('End');
    await expect(tooltip).toContainText('Jan 13, 9:00 PM');

    const tuesday = page.locator('.forecast-card').nth(1);
    await tuesday.click();
    await expect(tuesday).toBeFocused();
    await expect(title).toHaveText('Tuesday, Jan 13');
    await expect(range).toHaveText('Full day · midnight to midnight');
    await plot.press('Home');
    await expect(tooltip).toContainText('12:00 AM');
    await plot.press('End');
    await expect(tooltip).toContainText('11:00 PM');

    await page.locator('.forecast-card').first().click();
    await expect(title).toHaveText('Next 24 hours');
    await expect(range).toHaveText('Jan 12, 9:30 PM → Jan 13, 9:30 PM');
  });

  test('hovering at the right edge does not widen the popup', async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 900 });
    await mockExtension(page);
    await page.goto('popup.html');
    const plot = page.locator('#chart-plot');
    const tooltip = page.locator('#chart-tooltip');
    await expect(plot.locator('.chart-line').first()).toBeVisible();
    const popupWidth = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
    const initialWidth = await popupWidth();
    const { width, height } = await plot.evaluate((element) => ({ width: element.clientWidth, height: element.clientHeight }));
    await plot.hover({ position: { x: width - 2, y: height / 2 } });
    await expect(tooltip).toContainText('Jan 13, 9:00 PM');
    const tooltipRight = await tooltip.evaluate((element: HTMLElement) => element.offsetLeft + element.offsetWidth);
    expect(tooltipRight).toBeLessThanOrEqual(width + 1);
    expect(await popupWidth()).toBe(initialWidth);
  });
});

for (const entry of ['popup.html', 'options.html']) {
  test(`${entry} follows appearance changes without reloading`, async ({ page }) => {
    await mockExtension(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(entry);
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await expect(page.locator('.card').first()).toHaveCSS('background-color', 'rgb(32, 42, 54)');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  });
}
