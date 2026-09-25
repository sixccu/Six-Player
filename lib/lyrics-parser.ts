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

/** Split a lyric stanza into readable, punctuated sentence lines. */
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
  return sentences
    .map((sentence) => sentence.trim().replace(/[.!?]+$/, ""))
    .filter(Boolean)
    .map((sentence) => `${sentence}.`);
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
    const sentences = splitLyricsIntoSentences(text);
    for (const time of timestamps) {
      for (const sentence of sentences) parsed.push({ time, text: sentence });
    }
  }
  return parsed.sort((first, second) => first.time - second.time);
}

export function parsePlainLyrics(value: string): LyricsLine[] {
  return value
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter(Boolean)
    .flatMap((text) => splitLyricsIntoSentences(text).map((sentence) => ({ time: -1, text: sentence })));
}

export function getActiveLyricIndex(lines: LyricsLine[], currentTime: number) {
  if (lines.length === 0) return -1;
  let activeIndex = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].time < 0) {
      activeIndex = index;
    } else if (lines[index].time <= currentTime + 0.12) {
      if (lines[index].time > lines[activeIndex].time || index === 0) activeIndex = index;
    } else {
      break;
    }
  }
  return activeIndex;
}
