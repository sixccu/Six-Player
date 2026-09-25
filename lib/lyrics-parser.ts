export type LyricsLine = {
  time: number;
  text: string;
};

function parseTimestamp(minutes: string, seconds: string, fraction = "") {
  const minuteValue = Number(minutes);
  const secondValue = Number(seconds);
  if (!Number.isFinite(minuteValue) || !Number.isFinite(secondValue) || secondValue >= 60) return null;
  const fractionValue = fraction.length === 1
    ? Number(fraction) / 10
    : fraction.length === 2
      ? Number(fraction) / 100
      : Number(fraction) / 1000;
  const timestamp = minuteValue * 60 + secondValue + fractionValue;
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** Parse standard LRC lines, including lines with more than one timestamp. */
export function parseLrc(value: string): LyricsLine[] {
  const parsed: LyricsLine[] = [];
  for (const rawLine of value.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
      .map((match) => parseTimestamp(match[1], match[2], match[3] ?? ""))
      .filter((time): time is number => time !== null);
    const text = rawLine.replace(/\[(\d{1,3}):(\d{2})(?:[.:]\d{1,3})?\]/g, "").trim();
    if (!text || timestamps.length === 0) continue;
    for (const time of timestamps) parsed.push({ time, text });
  }
  return parsed.sort((first, second) => first.time - second.time);
}

export function parsePlainLyrics(value: string): LyricsLine[] {
  return value
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ time: -1, text }));
}

export function getActiveLyricIndex(lines: LyricsLine[], currentTime: number) {
  if (lines.length === 0) return -1;
  let activeIndex = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].time < 0 || lines[index].time <= currentTime + 0.12) activeIndex = index;
    else break;
  }
  return activeIndex;
}
