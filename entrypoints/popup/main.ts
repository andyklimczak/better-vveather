import './style.css';
import '@/assets/theme.css';
import { getActiveLocationId, getLocations, getSettings, getWeatherCache, setActiveLocationId } from '@/lib/storage';
import { describeWeatherCode } from '@/lib/weather-codes';
import { getIconPaths, pickWeatherIcon, pickWeatherIconNameByCode } from '@/lib/weather-icons';
import type { Location, Settings, WeatherCache, WeatherCacheItem } from '@/lib/types';
import { hourlyChartMarkup, setupHourlyChart } from './hourly-chart';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Missing app root');
}

app.innerHTML = `
  <div class="popup" id="popup">
    <header class="header">
      <div>
        <div class="title">Better VVeather</div>
        <div class="subtitle" id="location-label">No locations yet</div>
      </div>
      <div class="header-actions">
        <div class="nav" id="nav-controls">
          <button class="nav-btn" id="prev-btn" type="button" aria-label="Previous location">&lt;</button>
          <div class="nav-status" id="nav-status">0 / 0</div>
          <button class="nav-btn" id="next-btn" type="button" aria-label="Next location">&gt;</button>
        </div>
        <button class="icon-btn" id="refresh-btn" type="button" aria-label="Refresh" title="Refresh">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M19.5 12a7.5 7.5 0 1 1-2.1-5.2l-1.9 1.9h6V2.5l-2.2 2.2A9.5 9.5 0 1 0 21.5 12z"
              fill="currentColor"
            />
          </svg>
        </button>
      </div>
    </header>

    <section class="card hero">
      <div class="temp-row">
        <div class="icon-wrap">
          <img class="weather-icon" id="weather-icon" alt="" />
        </div>
        <div class="temp-meta">
          <div class="temp" id="temp-value">--</div>
          <div class="condition" id="condition">No data yet</div>
        </div>
      </div>
      <div class="sub-metrics">
        <div>
          <div class="label">Feels like</div>
          <div class="value" id="feels-like">--</div>
        </div>
        <div>
          <div class="label">Precip</div>
          <div class="value" id="precip">--</div>
        </div>
        <div>
          <div class="label">Wind</div>
          <div class="value" id="wind">--</div>
        </div>
        <div>
          <div class="label">Humidity</div>
          <div class="value" id="humidity">--</div>
        </div>
      </div>
    </section>

    <section class="card details">
      <div class="detail-grid">
        <div>
          <div class="label">High</div>
          <div class="value" id="temp-max">--</div>
        </div>
        <div>
          <div class="label">Low</div>
          <div class="value" id="temp-min">--</div>
        </div>
        <div>
          <div class="label">Sunrise</div>
          <div class="value" id="sunrise">--</div>
        </div>
        <div>
          <div class="label">Sunset</div>
          <div class="value" id="sunset">--</div>
        </div>
      </div>
    </section>

    <section class="card forecast">
      <div class="forecast-header">
        <div class="forecast-title">7-day outlook</div>
      </div>
      <div class="forecast-row" id="forecast-row"></div>
    </section>

    ${hourlyChartMarkup}

    <div class="status" id="status-line">Add locations in Options to get started.</div>
  </div>

  <div class="empty" id="empty-state">
    <div class="empty-card">
      <div class="empty-title">No locations yet</div>
      <div class="empty-subtitle">Add a location to see weather in the popup.</div>
      <button class="primary" id="open-options" type="button">Open Options</button>
    </div>
  </div>
`;

function getRequiredElement<T extends Element>(selector: string) {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element;
}

const popupEl = getRequiredElement<HTMLDivElement>('#popup');
const emptyEl = getRequiredElement<HTMLDivElement>('#empty-state');
const locationLabelEl = getRequiredElement<HTMLDivElement>('#location-label');
const navStatusEl = getRequiredElement<HTMLDivElement>('#nav-status');
const tempValueEl = getRequiredElement<HTMLDivElement>('#temp-value');
const conditionEl = getRequiredElement<HTMLDivElement>('#condition');
const iconImg = getRequiredElement<HTMLImageElement>('#weather-icon');
const feelsLikeEl = getRequiredElement<HTMLDivElement>('#feels-like');
const precipEl = getRequiredElement<HTMLDivElement>('#precip');
const windEl = getRequiredElement<HTMLDivElement>('#wind');
const humidityEl = getRequiredElement<HTMLDivElement>('#humidity');
const tempMaxEl = getRequiredElement<HTMLDivElement>('#temp-max');
const tempMinEl = getRequiredElement<HTMLDivElement>('#temp-min');
const sunriseEl = getRequiredElement<HTMLDivElement>('#sunrise');
const sunsetEl = getRequiredElement<HTMLDivElement>('#sunset');
const forecastRowEl = getRequiredElement<HTMLDivElement>('#forecast-row');
const renderHourlyChart = setupHourlyChart(getRequiredElement<HTMLElement>('#hourly-chart'));
const statusLineEl = getRequiredElement<HTMLDivElement>('#status-line');
const prevBtn = getRequiredElement<HTMLButtonElement>('#prev-btn');
const nextBtn = getRequiredElement<HTMLButtonElement>('#next-btn');
const refreshBtn = getRequiredElement<HTMLButtonElement>('#refresh-btn');
const openOptionsBtn = getRequiredElement<HTMLButtonElement>('#open-options');

const TEMP_UNIT_LABEL: Record<Settings['tempUnit'], string> = {
  c: 'C',
  f: 'F',
};
const WIND_UNIT_LABEL: Record<Settings['windUnit'], string> = {
  kph: 'kph',
  mph: 'mph',
  ms: 'm/s',
};
const PRECIP_UNIT_LABEL: Record<Settings['precipUnit'], string> = {
  mm: 'mm',
  in: 'in',
};

let locations: Location[] = [];
let settings: Settings | null = null;
let weatherCache: WeatherCache = {};
let activeIndex = 0;
let activeDayIndex = 0;
let activeLocationId: string | null = null;

function getLocationLabel(location: Location, index: number) {
  if (location.name && location.name.trim().length > 0) {
    return location.name.trim();
  }
  return `Location ${index + 1}`;
}

function formatTime(timestamp: number) {
  if (!Number.isFinite(timestamp)) {
    return '--';
  }
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatIsoTime(value: string | undefined) {
  if (!value) {
    return '--';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatWeekdayLabel(value: string | undefined, index: number) {
  if (index === 0) {
    return 'Today';
  }
  if (!value) {
    return '--';
  }
  const parsed = value.length <= 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString([], { weekday: 'short' });
}

function formatDailyTemp(value: number | undefined, unit: Settings['tempUnit']) {
  if (value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  return `${Math.round(value)}${TEMP_UNIT_LABEL[unit]}`;
}

function showEmptyState() {
  popupEl.classList.add('hidden');
  emptyEl.classList.remove('hidden');
}

function showPopup() {
  emptyEl.classList.add('hidden');
  popupEl.classList.remove('hidden');
}

function setStatusLine(text: string) {
  statusLineEl.textContent = text;
}

function formatValue(value: number | undefined, unit: string) {
  if (value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  return `${Math.round(value)} ${unit}`;
}

function formatPrecip(value: number | undefined, unit: Settings['precipUnit']) {
  if (value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  const decimals = unit === 'in' ? 2 : 1;
  return `${value.toFixed(decimals)} ${PRECIP_UNIT_LABEL[unit]}`;
}

function formatPercent(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  return `${Math.round(value)}%`;
}

function renderSelectedDayChart(cacheItem: WeatherCacheItem) {
  const selectedDay = activeDayIndex > 0 ? cacheItem.dailyForecast?.time[activeDayIndex] : undefined;
  renderHourlyChart(cacheItem, settings, selectedDay);
}

function pickPopupIconPath(iconName: string) {
  const iconPaths = getIconPaths(iconName);
  return (
    iconPaths[96] ??
    iconPaths[128] ??
    iconPaths[48] ??
    iconPaths[32] ??
    iconPaths[16] ??
    null
  );
}

function pickForecastIconPath(iconName: string) {
  const iconPaths = getIconPaths(iconName);
  return iconPaths[48] ?? iconPaths[32] ?? iconPaths[96] ?? iconPaths[16] ?? null;
}

function renderDailyForecast(cacheItem: WeatherCacheItem | null) {
  forecastRowEl.replaceChildren();
  if (!settings || !cacheItem?.dailyForecast) {
    const empty = document.createElement('div');
    empty.className = 'forecast-empty';
    empty.textContent = 'No forecast data yet.';
    forecastRowEl.appendChild(empty);
    return;
  }

  const { time, tempMax, tempMin, weatherCode } = cacheItem.dailyForecast;
  const dayCount = Math.min(time.length, tempMax.length, tempMin.length, weatherCode.length, 7);
  if (dayCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'forecast-empty';
    empty.textContent = 'No forecast data yet.';
    forecastRowEl.appendChild(empty);
    return;
  }

  if (activeDayIndex < 0 || activeDayIndex >= dayCount) {
    activeDayIndex = 0;
  }

  for (let i = 0; i < dayCount; i += 1) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'forecast-card';
    card.dataset.index = String(i);
    const isActive = i === activeDayIndex;
    card.classList.toggle('is-active', isActive);
    card.setAttribute('aria-pressed', isActive ? 'true' : 'false');

    const dayEl = document.createElement('div');
    dayEl.className = 'forecast-day';
    dayEl.textContent = formatWeekdayLabel(time[i], i);

    const icon = document.createElement('img');
    icon.className = 'forecast-icon';
    const iconName = pickWeatherIconNameByCode(Number(weatherCode[i]), true);
    const iconPath = pickForecastIconPath(iconName);
    if (iconPath) {
      const description = describeWeatherCode(Number(weatherCode[i]));
      icon.src = iconPath;
      icon.alt = description;
      icon.title = description;
    } else {
      icon.alt = '';
    }

    const temps = document.createElement('div');
    temps.className = 'forecast-temps';

    const highEl = document.createElement('div');
    highEl.className = 'forecast-high';
    highEl.textContent = formatDailyTemp(tempMax[i], settings.tempUnit);

    const lowEl = document.createElement('div');
    lowEl.className = 'forecast-low';
    lowEl.textContent = formatDailyTemp(tempMin[i], settings.tempUnit);

    temps.append(highEl, lowEl);
    card.append(dayEl, icon, temps);
    forecastRowEl.appendChild(card);
  }
}

function renderWeather(location: Location) {
  const cacheItem = weatherCache[location.id];
  if (!cacheItem || !settings) {
    tempValueEl.textContent = '--';
    conditionEl.textContent = cacheItem ? describeWeatherCode(cacheItem.weatherCode) : 'No data yet';
    iconImg.classList.add('hidden');
    iconImg.src = '';
    iconImg.alt = '';
    feelsLikeEl.textContent = '--';
    precipEl.textContent = '--';
    windEl.textContent = '--';
    humidityEl.textContent = '--';
    tempMaxEl.textContent = '--';
    tempMinEl.textContent = '--';
    sunriseEl.textContent = '--';
    sunsetEl.textContent = '--';
    renderDailyForecast(null);
    renderHourlyChart(null, settings);
    setStatusLine('Refresh to load weather data.');
    return;
  }

  tempValueEl.textContent = `${Math.round(cacheItem.current.temperature)}${TEMP_UNIT_LABEL[settings.tempUnit]}`;
  conditionEl.textContent = describeWeatherCode(cacheItem.weatherCode);
  const iconName = pickWeatherIcon(cacheItem);
  const iconPath = pickPopupIconPath(iconName);
  if (iconPath) {
    iconImg.src = iconPath;
    iconImg.alt = describeWeatherCode(cacheItem.weatherCode);
    iconImg.classList.remove('hidden');
  } else {
    iconImg.classList.add('hidden');
  }
  feelsLikeEl.textContent = formatValue(cacheItem.current.apparentTemperature, TEMP_UNIT_LABEL[settings.tempUnit]);
  precipEl.textContent = formatPrecip(cacheItem.current.precipitation, settings.precipUnit);
  windEl.textContent = formatValue(cacheItem.current.windSpeed, WIND_UNIT_LABEL[settings.windUnit]);
  humidityEl.textContent = formatPercent(cacheItem.current.humidity);
  tempMaxEl.textContent = formatValue(cacheItem.daily.tempMax, TEMP_UNIT_LABEL[settings.tempUnit]);
  tempMinEl.textContent = formatValue(cacheItem.daily.tempMin, TEMP_UNIT_LABEL[settings.tempUnit]);
  sunriseEl.textContent = formatIsoTime(cacheItem.daily.sunrise);
  sunsetEl.textContent = formatIsoTime(cacheItem.daily.sunset);
  renderDailyForecast(cacheItem);
  renderSelectedDayChart(cacheItem);
  setStatusLine(`Updated at ${formatTime(cacheItem.fetchedAt)} (${cacheItem.timezone})`);
}

function renderActiveLocation() {
  const safeIndex = Math.min(Math.max(activeIndex, 0), locations.length - 1);
  const location = locations[safeIndex];
  if (!location || !settings) {
    showEmptyState();
    return;
  }

  showPopup();
  activeIndex = safeIndex;
  if (location.id !== activeLocationId) {
    activeDayIndex = 0;
    activeLocationId = location.id;
  }
  locationLabelEl.textContent = getLocationLabel(location, activeIndex);
  navStatusEl.textContent = `${activeIndex + 1} / ${locations.length}`;

  prevBtn.disabled = locations.length < 2;
  nextBtn.disabled = locations.length < 2;

  renderWeather(location);
}

async function refreshActiveLocation() {
  const location = locations[activeIndex];
  if (!location) return;
  setStatusLine('Refreshing weather...');
  try {
    await browser.runtime.sendMessage({
      type: 'weather:refresh',
      locationId: location.id,
    });
  } catch (error) {
    console.warn('Refresh failed', error);
  }
  await loadData();
}

async function refreshAllLocations() {
  if (!locations.length) {
    return;
  }
  setStatusLine('Refreshing all locations...');
  try {
    await browser.runtime.sendMessage({
      type: 'weather:refresh',
    });
  } catch (error) {
    console.warn('Refresh failed', error);
  }
  await loadData();
}

async function loadData() {
  const [storedLocations, storedSettings, storedCache, storedActiveId] = await Promise.all([
    getLocations(),
    getSettings(),
    getWeatherCache(),
    getActiveLocationId(),
  ]);

  locations = storedLocations;
  settings = storedSettings;
  weatherCache = storedCache;

  if (storedActiveId) {
    const storedIndex = locations.findIndex((location) => location.id === storedActiveId);
    if (storedIndex >= 0) {
      activeIndex = storedIndex;
    }
  }

  renderActiveLocation();
}

prevBtn.addEventListener('click', async () => {
  if (!locations.length) {
    return;
  }
  activeIndex = (activeIndex - 1 + locations.length) % locations.length;
  const location = locations[activeIndex];
  if (!location) return;
  await setActiveLocationId(location.id);
  renderActiveLocation();
  void refreshActiveLocation();
});

nextBtn.addEventListener('click', async () => {
  if (!locations.length) {
    return;
  }
  activeIndex = (activeIndex + 1) % locations.length;
  const location = locations[activeIndex];
  if (!location) return;
  await setActiveLocationId(location.id);
  renderActiveLocation();
  void refreshActiveLocation();
});

refreshBtn.addEventListener('click', refreshActiveLocation);

openOptionsBtn.addEventListener('click', () => {
  void browser.runtime.openOptionsPage();
});

forecastRowEl.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>('.forecast-card');
  if (!button) {
    return;
  }
  const index = Number(button.dataset.index);
  if (!Number.isFinite(index) || index === activeDayIndex) {
    return;
  }
  activeDayIndex = index;
  forecastRowEl.querySelectorAll('.forecast-card').forEach((card) => {
    card.classList.toggle('is-active', card === button);
    card.setAttribute('aria-pressed', String(card === button));
  });
  const location = locations[activeIndex];
  const cacheItem = location && weatherCache[location.id];
  if (cacheItem) renderSelectedDayChart(cacheItem);
});

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') {
    return;
  }
  if (changes.locations || changes.settings || changes.weatherCache) {
    void loadData();
  }
});

void loadData().then(() => {
  if (locations.length) {
    void refreshAllLocations();
  }
});
