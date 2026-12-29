import { getHourlyWindow } from '@/lib/hourly-window';
import type { Settings, WeatherCacheItem } from '@/lib/types';

export const hourlyChartMarkup = `
  <section class="card charts" id="hourly-chart" aria-labelledby="chart-title" data-series="temp">
    <div class="chart-header">
      <div>
        <h2 class="chart-title" id="chart-title">Next 24 hours</h2>
        <div class="chart-subtitle" id="chart-range"></div>
      </div>
      <div class="chart-summary" id="chart-summary" hidden>
        <span id="chart-summary-label"></span>
        <strong id="chart-summary-value"></strong>
      </div>
    </div>
    <div class="chart-tabs" id="chart-tabs" role="group" aria-label="Chart metric">
      <button class="chart-tab" data-metric="temp" type="button" aria-pressed="true">Temp</button>
      <button class="chart-tab" data-metric="wind" type="button" aria-pressed="false">Wind</button>
      <button class="chart-tab" data-metric="humidity" type="button" aria-pressed="false">Humidity</button>
      <button class="chart-tab" data-metric="precip" type="button" aria-pressed="false">Precip</button>
    </div>
    <div class="chart-surface">
      <div class="chart-y-axis" id="chart-y-axis" aria-hidden="true"></div>
      <div class="chart-plot" id="chart-plot" role="group" aria-label="Hourly forecast. Use the arrow keys to explore.">
        <svg class="chart-svg" id="chart-main" viewBox="0 0 320 112" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="chart-marker" id="chart-marker" hidden></div>
        <div class="chart-dot" id="chart-dot" hidden></div>
        <div class="chart-tooltip" id="chart-tooltip" role="status" hidden></div>
        <div class="chart-empty" id="chart-empty" hidden>No hourly data for this view.</div>
      </div>
      <div class="chart-x-axis" id="chart-x-axis" aria-hidden="true"></div>
    </div>
    <div class="chart-note">Times shown in the forecast location’s time zone</div>
  </section>
`;

const METRICS = {
  temp: { key: 'temperature', label: 'Temperature' },
  wind: { key: 'windSpeed', label: 'Wind speed' },
  humidity: { key: 'humidity', label: 'Humidity' },
  precip: { key: 'precipitation', label: 'Precipitation' },
} as const;
type Metric = keyof typeof METRICS;
type Point = { x: number; y: number; time: number; value: number };
type PointSeries = [Point, ...Point[]];
const WIDTH = 320;
const HEIGHT = 112;
const HOUR = 60 * 60 * 1000;
const axisTime = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', hour: 'numeric' });
const exactTime = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });

function valueFormatter(metric: Metric, settings: Settings) {
  const decimals = metric === 'precip' ? (settings.precipUnit === 'in' ? 2 : 1) : 0;
  const unit = {
    temp: `°${settings.tempUnit.toUpperCase()}`,
    wind: ` ${settings.windUnit === 'ms' ? 'm/s' : settings.windUnit === 'kph' ? 'km/h' : 'mph'}`,
    humidity: '%',
    precip: ` ${settings.precipUnit}`,
  }[metric];
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: decimals });
  return (value: number) => `${number.format(value)}${unit}`;
}

function getScale(min: number, max: number, metric: Metric, settings: Settings): [number, ...number[]] {
  if (metric === 'humidity') {
    return [0, 25, 50, 75, 100];
  }
  const minStep = metric === 'precip' ? (settings.precipUnit === 'in' ? 0.01 : 0.1) : 1;
  const low = metric === 'temp' ? min - Math.max(1, (max - min) * 0.06) : 0;
  const target = Math.max(minStep, (max - low) / 4);
  const power = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 5, 10].find((factor) => factor * power >= target) ?? 10) * power;
  const first = Math.floor(low / step);
  const last = Math.max(first + 3, Math.ceil(max / step));
  return [first * step, ...Array.from({ length: last - first }, (_, index) => (first + index + 1) * step)];
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function smoothPath(points: PointSeries) {
  const [first, ...rest] = points;
  const gradients: number[] = [];
  let previous = first;
  for (const point of rest) {
    gradients.push((point.y - previous.y) / (point.x - previous.x));
    previous = point;
  }
  // Use monotone tangents so the curve never overshoots the neighboring readings.
  const tangents = points.map((_, index) => {
    const left = gradients[index - 1];
    const right = gradients[index];
    if (left === undefined || right === undefined) return left ?? right ?? 0;
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
  let path = `M ${first.x},${first.y}`;
  previous = first;
  for (const [index, point] of rest.entries()) {
    const dx = (point.x - previous.x) / 3;
    const left = tangents[index] ?? 0;
    const right = tangents[index + 1] ?? 0;
    path += ` C ${previous.x + dx},${previous.y + dx * left} ${point.x - dx},${point.y - dx * right} ${point.x},${point.y}`;
    previous = point;
  }
  return path;
}

function drawSeries(root: SVGSVGElement, points: PointSeries, metric: Metric, span: number) {
  if (metric === 'precip') {
    const width = WIDTH * HOUR / span * 0.68;
    points.forEach(({ x, y, value }) => {
      if (value <= 0) return;
      root.append(svg('rect', { class: 'chart-bar', x: x - width / 2, y, width, height: HEIGHT - y, rx: 2 }));
    });
    if (points.every(({ value, time }, index) => value === 0 && (index === 0 || points[index - 1]?.time === time - HOUR))) {
      const start = points[0].x;
      const end = points.at(-1)?.x ?? start;
      root.append(svg('path', { class: 'chart-line chart-dry-line', d: `M ${start},${HEIGHT} H ${Math.max(start + 0.01, end)}` }));
    }
    return;
  }

  const defs = svg('defs', {});
  const gradient = svg('linearGradient', { id: 'hourly-fill', x1: '0', x2: '0', y1: '0', y2: HEIGHT, gradientUnits: 'userSpaceOnUse' });
  gradient.append(svg('stop', { offset: 0, 'stop-opacity': 0.32 }), svg('stop', { offset: 1, 'stop-opacity': 0.03 }));
  defs.append(gradient);
  root.append(defs);

  const segments: PointSeries[] = [];
  for (const point of points) {
    const segment = segments.at(-1);
    const previous = segment?.at(-1);
    if (segment && previous && point.x > previous.x && point.time - previous.time <= HOUR) {
      segment.push(point);
    } else {
      segments.push([point]);
    }
  }
  segments.forEach((segment) => {
    const start = segment[0];
    const end = segment.at(-1) ?? start;
    if (segment.length === 1) {
      // A round, non-scaling stroke keeps an isolated point circular on a responsive SVG.
      root.append(svg('path', { class: 'chart-line chart-single-point', d: `M ${start.x},${start.y} h 0.01` }));
      return;
    }
    const d = smoothPath(segment);
    root.append(
      svg('path', { class: 'chart-area', d: `${d} L ${end.x},${HEIGHT} H ${start.x} Z`, fill: 'url(#hourly-fill)' }),
      svg('path', { class: 'chart-line', d }),
    );
  });
}

export function setupHourlyChart(section: HTMLElement) {
  function required<T extends Element>(selector: string) {
    const element = section.querySelector<T>(selector);
    if (!element) throw new Error(`Missing chart element: ${selector}`);
    return element;
  }

  const title = required('#chart-title');
  const range = required('#chart-range');
  const summary = required<HTMLElement>('#chart-summary');
  const summaryLabel = required('#chart-summary-label');
  const summaryValue = required('#chart-summary-value');
  const xAxis = required('#chart-x-axis');
  const yAxis = required('#chart-y-axis');
  const plot = required<HTMLElement>('#chart-plot');
  const graphic = required<SVGSVGElement>('#chart-main');
  const marker = required<HTMLElement>('#chart-marker');
  const dot = required<HTMLElement>('#chart-dot');
  const tooltip = required<HTMLElement>('#chart-tooltip');
  const empty = required<HTMLElement>('#chart-empty');
  const tabs = Array.from(section.querySelectorAll<HTMLButtonElement>('.chart-tab'));
  let metric: Metric = 'temp';
  let points: Point[] = [];
  let selectedPoint = -1;
  let describePoint: (point: Point) => string;
  let view: { cache: WeatherCacheItem | null; settings: Settings | null; selectedDay?: string };

  function hidePoint() {
    marker.hidden = dot.hidden = tooltip.hidden = true;
    selectedPoint = -1;
  }

  function showPoint(index: number) {
    const point = points[index];
    if (!point) return;
    selectedPoint = index;
    const position = point.x / WIDTH;
    marker.style.left = dot.style.left = `${position * 100}%`;
    dot.style.top = `${point.y / HEIGHT * 100}%`;
    tooltip.textContent = describePoint(point);
    marker.hidden = dot.hidden = tooltip.hidden = false;
    // Clamp the tooltip's layout box, not just its painted position.
    const width = tooltip.getBoundingClientRect().width;
    const available = plot.getBoundingClientRect().width;
    const left = Math.max(0, Math.min(available - width, available * position - width / 2));
    tooltip.style.left = `${left}px`;
  }

  function draw() {
    const { cache, settings, selectedDay } = view;
    const window = cache && getHourlyWindow(cache.hourly?.time ?? [], cache.timezone, selectedDay);
    title.textContent = window && !window.rolling ? fullDate.format(window.start) : 'Next 24 hours';
    range.textContent = !window ? '' : window.rolling
      ? `${shortDate.format(window.start)}, ${exactTime.format(window.start)} → ${shortDate.format(window.end)}, ${exactTime.format(window.end)}`
      : 'Full day · midnight to midnight';
    graphic.replaceChildren();
    xAxis.replaceChildren();
    yAxis.replaceChildren();
    hidePoint();

    const values = cache?.hourly?.[METRICS[metric].key];
    const readings = window?.samples.flatMap((sample) => {
      const value = values?.[sample.index];
      return typeof value === 'number' && Number.isFinite(value) ? [{ ...sample, value }] : [];
    }) ?? [];
    const hasData = Boolean(settings && window && readings.length);
    summary.hidden = !hasData;
    empty.hidden = hasData;
    points = [];
    if (!settings || !window || readings.length === 0) {
      plot.removeAttribute('tabindex');
      return;
    }
    plot.tabIndex = 0;
    const formatValue = valueFormatter(metric, settings);
    describePoint = ({ time, value }) => `${window.rolling ? `${shortDate.format(time)}, ` : ''}${exactTime.format(time)} · ${formatValue(value)}`;
    const min = Math.min(...readings.map(({ value }) => value));
    const max = Math.max(...readings.map(({ value }) => value));
    summaryLabel.textContent = METRICS[metric].label;
    summaryValue.textContent = min === max ? formatValue(min) : `${formatValue(min)} – ${formatValue(max)}`;

    const ticks = getScale(min, max, metric, settings);
    const bottom = ticks[0];
    const top = ticks.at(-1) ?? max;
    const span = window.end - window.start;
    const yPosition = (value: number) => (top - value) / (top - bottom);
    ticks.forEach((value) => {
      const position = yPosition(value);
      const label = document.createElement('span');
      label.style.top = `${position * 100}%`;
      label.textContent = formatValue(value);
      yAxis.append(label);
      graphic.append(svg('line', { class: 'chart-grid', x1: 0, x2: WIDTH, y1: position * HEIGHT, y2: position * HEIGHT }));
    });
    window.ticks.forEach((time, index) => {
      const position = (time - window.start) / span;
      const label = document.createElement('span');
      label.style.left = `${position * 100}%`;
      label.textContent = window.rolling && index === 0 ? 'Now' : (time % HOUR === 0 ? axisTime : exactTime).format(time);
      xAxis.append(label);
      graphic.append(svg('line', { class: 'chart-grid chart-grid-vertical', x1: position * WIDTH, x2: position * WIDTH, y1: 0, y2: HEIGHT }));
    });
    points = readings.map(({ time, value, position }) => ({ time, value, x: position * WIDTH, y: yPosition(value) * HEIGHT }));
    const [first, ...rest] = points;
    if (first) drawSeries(graphic, [first, ...rest], metric, span);
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.metric as Metric;
    if (next === metric) return;
    metric = next;
    section.dataset.series = metric;
    tabs.forEach((button) => button.setAttribute('aria-pressed', String(button === tab)));
    draw();
  }));

  function showPointAtPointer(event: PointerEvent) {
    const rect = plot.getBoundingClientRect();
    const x = (event.clientX - rect.left) / (rect.width || 1) * WIDTH;
    let closest = -1;
    let shortestDistance = Infinity;
    for (const [index, point] of points.entries()) {
      const distance = Math.abs(point.x - x);
      if (distance < shortestDistance) {
        closest = index;
        shortestDistance = distance;
      }
    }
    if (closest !== selectedPoint) showPoint(closest);
  }

  plot.addEventListener('pointermove', showPointAtPointer);
  plot.addEventListener('pointerdown', showPointAtPointer);
  plot.addEventListener('pointerleave', () => {
    if (document.activeElement !== plot) hidePoint();
  });
  plot.addEventListener('focus', () => {
    if (selectedPoint < 0) showPoint(0);
  });
  plot.addEventListener('blur', hidePoint);
  plot.addEventListener('keydown', (event) => {
    const last = points.length - 1;
    const next = {
      ArrowLeft: Math.max(0, selectedPoint - 1),
      ArrowRight: Math.min(last, selectedPoint + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    showPoint(next);
  });

  return (cache: WeatherCacheItem | null, settings: Settings | null, selectedDay?: string) => {
    view = { cache, settings, selectedDay };
    draw();
  };
}
