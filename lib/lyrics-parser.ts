export type LyricsLine = { time: number; text: string };

function parseTimestamp(minutes: string, seconds: string, fraction = "") {
  const minuteValue = Number(minutes);
  const secondValue = Number(seconds);
  if (!Number.isFinite(minuteValue) || !Number.isFinite(secondValue) || secondValue >= 60) return null;
  const fractionValue = fraction.length === 1 ? Number(fraction) / 10 : fraction.length === 2 ? Number(fraction) / 100 : Number(fraction) / 1000;
  const timestamp = minuteValue * 60 + secondValue + fractionValue;
  return Number.isFinite(timestamp) ? timestamp : null;
}
export function splitLyricsIntoSentences(value: string): string[] {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const sentences: string[] = [];
  let start = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    if (!".!?".includes(normalized[index])) continue;
    if (index < normalized.length - 1 && !/\s/.test(normalized[index + 1])) continue;
    const sentence = normalized.slice(start, index + 1).trim();
    if (sentence) sentences.push(sentence);
    while (index + 1 < normalized.length && /\s/.test(normalized[index + 1])) index += 1;
    start = index + 1;
  }
  if (start < normalized.length) sentences.push(normalized.slice(start).trim());
  return sentences.map((sentence) => sentence.trim().replace(/[.!?]+$/, "")).filter(Boolean).map((sentence) => `${sentence}.`);
}
export function parseLrc(value: string): LyricsLine[] {
  const parsed: LyricsLine[] = [];
  for (const rawLine of value.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
      .map((match) => parseTimestamp(match[1], match[2], match[3] ?? "")).filter((time): time is number => time !== null);
    const text = rawLine.replace(/\[(\d{1,3}):(\d{2})(?:[.:]\d{1,3})?\]/g, "").trim();
    if (!text || timestamps.length === 0) continue;
    const sentences = splitLyricsIntoSentences(text);
    for (const time of timestamps) for (const sentence of sentences) parsed.push({ time, text: sentence });
  }
  return parsed.sort((first, second) => first.time - second.time);
}
export function parsePlainLyrics(value: string): LyricsLine[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .flatMap((line) => splitLyricsIntoSentences(line).map((text) => ({ time: -1, text })));
}
/** Return the timestamped line in force at the playback position, without leading the vocal. */
export function getActiveLyricIndex(lines: LyricsLine[], currentTime: number) {
  if (lines.length === 0 || !Number.isFinite(currentTime)) return -1;
  // LRC lines are sorted once at parse time; use an upper-bound search so the
  // native player's frequent status updates do not scan the whole lyric.
  let low = 0;
  let high = lines.length - 1;
  let activeIndex = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const time = lines[middle].time;
    if (time < 0 || time > currentTime) {
      high = middle - 1;
    } else {
      activeIndex = middle;
      low = middle + 1;
    }
  }
  while (activeIndex > 0 && lines[activeIndex - 1].time === lines[activeIndex].time) activeIndex -= 1;
  return activeIndex;
}
/** Fraction of the current timed line elapsed before the next timestamp. */
export function getLyricProgress(lines: LyricsLine[], index: number, currentTime: number) {
  if (index < 0 || index >= lines.length || lines[index].time < 0) return 0;
  const start = lines[index].time;
  let end = start + 4;
  for (let next = index + 1; next < lines.length; next += 1) {
    if (lines[next].time > start) { end = lines[next].time; break; }
  }
  return Math.min(1, Math.max(0, (currentTime - start) / Math.max(0.25, end - start)));
}
