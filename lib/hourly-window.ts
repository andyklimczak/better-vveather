const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Open-Meteo's ISO timestamps are local to the forecast location and have no offset.
// Use UTC as a neutral clock for comparing and formatting those wall times.
function parseWallTime(value: string) {
  return /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/.test(value)
    ? Date.parse(value.length === 10 ? `${value}T00:00Z` : `${value}Z`)
    : NaN;
}

function wallClock(timezone: string) {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  try {
    return new Intl.DateTimeFormat('en-CA', options);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
}

function toWallTime(formatter: Intl.DateTimeFormat, instant: number) {
  const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
  return parseWallTime(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`);
}

export function getHourlyWindow(times: string[], timezone: string, selectedDay?: string, now = Date.now()) {
  const clock = wallClock(timezone);
  const dayStart = selectedDay ? parseWallTime(selectedDay) : NaN;
  const rolling = !Number.isFinite(dayStart);
  const start = rolling ? toWallTime(clock, now) : dayStart;
  const end = rolling ? toWallTime(clock, now + DAY) : start + DAY;
  const duration = end - start;
  const samples = times.flatMap((label, index) => {
    const time = parseWallTime(label);
    return time >= start && time < end ? [{ index, time, position: (time - start) / duration }] : [];
  });

  const ticks = [start, ...[1, 2, 3].map((step) => Math.floor((start + step * duration / 4) / HOUR) * HOUR), end];
  return { start, end, rolling, samples, ticks };
}
