export type LyricsWord = { time: number; text: string };
export type LyricsLine = { time: number; text: string; words?: LyricsWord[] };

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
      .map((match) => parseTimestamp(match[1], match[2], match[3] ?? ""))
      .filter((time): time is number => time !== null);
    const body = rawLine.replace(/\[(\d{1,3}):(\d{2})(?:[.:]\d{1,3})?\]/g, "").trim();
    if (!body || timestamps.length === 0) continue;

    // Enhanced LRC places <mm:ss.xx> markers before the word/segment that starts there.
    // Keep those timestamps only when at least two timed segments are available; otherwise
    // retain the normal line-level behavior rather than implying word synchronization.
    const wordTags = [...body.matchAll(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g)]
      .map((match) => ({ index: match.index ?? 0, length: match[0].length, time: parseTimestamp(match[1], match[2], match[3] ?? "") }))
      .filter((tag): tag is { index: number; length: number; time: number } => tag.time !== null);
    if (wordTags.length > 0) {
      const words: LyricsWord[] = [];
      let segmentStart = 0;
      let segmentTime = timestamps[0];
      for (const tag of wordTags) {
        const segment = body.slice(segmentStart, tag.index);
        if (segment.trim()) words.push({ time: segmentTime, text: segment });
        segmentTime = tag.time;
        segmentStart = tag.index + tag.length;
      }
      const trailing = body.slice(segmentStart);
      if (trailing.trim()) words.push({ time: segmentTime, text: trailing });
      let text = "";
      let textCursor = 0;
      for (const tag of wordTags) {
        text += body.slice(textCursor, tag.index);
        textCursor = tag.index + tag.length;
      }
      text = `${text}${body.slice(textCursor)}`.trim();
      if (!text) continue;
      const baseTime = timestamps[0];
      for (const time of timestamps) {
        const offset = time - baseTime;
        const shiftedWords = words.map((word) => ({ ...word, time: word.time + offset }));
        parsed.push({ time, text, ...(shiftedWords.length > 1 ? { words: shiftedWords } : {}) });
      }
      continue;
    }

    // Preserve the existing standard-LRC behavior, including sentence splitting.
    const sentences = splitLyricsIntoSentences(body);
    for (const time of timestamps) for (const sentence of sentences) parsed.push({ time, text: sentence });
  }
  const sorted = parsed.sort((first, second) => first.time - second.time);
  const grouped: LyricsLine[] = [];
  for (const line of sorted) {
    const previous = grouped[grouped.length - 1];
    if (previous && previous.time === line.time && !previous.words && !line.words) {
      if (previous.text !== line.text) previous.text = `${previous.text} ${line.text}`;
      continue;
    }
    grouped.push(line);
  }
  return grouped;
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
    if (time < 0 || time > currentTime) high = middle - 1;
    else { activeIndex = middle; low = middle + 1; }
  }
  while (activeIndex > 0 && lines[activeIndex - 1].time === lines[activeIndex].time) activeIndex -= 1;
  return activeIndex;
}

/** Find the word segment in force at the audio clock, using its word timestamps. */
export function getActiveLyricWordIndex(words: LyricsWord[], currentTime: number) {
  if (words.length === 0 || !Number.isFinite(currentTime)) return -1;
  let low = 0;
  let high = words.length - 1;
  let activeIndex = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (words[middle].time > currentTime) high = middle - 1;
    else { activeIndex = middle; low = middle + 1; }
  }
  while (activeIndex > 0 && words[activeIndex - 1].time === words[activeIndex].time) activeIndex -= 1;
  return activeIndex;
}

/** Return the next distinct LRCLIB line timestamp without inventing a duration. */
export function getNextLyricTimestamp(lines: LyricsLine[], index: number) {
  if (index < 0 || index >= lines.length) return null;
  const start = lines[index].time;
  let low = index + 1;
  let high = lines.length - 1;
  let nextTime: number | null = null;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (lines[middle].time <= start) low = middle + 1;
    else { nextTime = lines[middle].time; high = middle - 1; }
  }
  return nextTime;
}

/** Fraction of the current timed line elapsed before the next timestamp. */
export function getLyricProgress(lines: LyricsLine[], index: number, currentTime: number) {
  if (index < 0 || index >= lines.length || lines[index].time < 0) return 0;
  const start = lines[index].time;
  const end = getNextLyricTimestamp(lines, index);
  if (end === null || end <= start) return 0;
  return Math.min(1, Math.max(0, (currentTime - start) / Math.max(0.25, end - start)));
}

export type LyricKaraokeSegment = { text: string; progress: number };

/** Divide a linha em palavras, mantendo o espaço colado à palavra anterior. */
export function getLyricWordTokens(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

/**
 * Tempo estimado de cada palavra de uma linha LRC simples.
 *
 * O LRCLIB quase sempre só traz o tempo da linha. Para o branco acompanhar a
 * "fala" (e não a linha inteira de uma vez), o intervalo até a próxima linha é
 * distribuído proporcionalmente ao número de letras de cada palavra.
 */
export function getEstimatedLyricWords(text: string, start: number, end: number): LyricsWord[] {
  const tokens = getLyricWordTokens(text);
  const total = tokens.reduce((sum, token) => sum + token.trim().length, 0);
  const span = Math.max(0.25, end - start);
  let elapsed = 0;
  return tokens.map((token) => {
    const weight = token.trim().length;
    const time = start + (total > 0 ? (elapsed / total) * span : 0);
    elapsed += weight;
    return { time, text: token };
  });
}

/**
 * Compute karaoke fill from the audio clock. Enhanced LRC uses actual word
 * cues; ordinary LRC estimates word times from the line interval so the white
 * fill follows the words instead of filling the whole line at once.
 */
export function getLyricKaraokeSegments(lines: LyricsLine[], index: number, currentTime: number): LyricKaraokeSegment[] {
  const line = lines[index];
  if (!line || !Number.isFinite(currentTime)) return [];

  const nextLineTime = getNextLyricTimestamp(lines, index);
  const words = line.words?.length
    ? line.words
    : nextLineTime !== null && nextLineTime > line.time
      ? getEstimatedLyricWords(line.text, line.time, nextLineTime)
      : [];

  if (words.length > 0) {
    const activeWordIndex = getActiveLyricWordIndex(words, currentTime);
    return words.map((word, wordIndex) => {
      if (wordIndex < activeWordIndex) return { text: word.text, progress: 1 };
      if (wordIndex !== activeWordIndex) return { text: word.text, progress: 0 };

      const nextWordTime = words[wordIndex + 1]?.time;
      const end = Number.isFinite(nextWordTime) && Number(nextWordTime) > word.time
        ? Number(nextWordTime)
        : nextLineTime;
      if (end === null || end <= word.time) return { text: word.text, progress: 1 };
      return { text: word.text, progress: Math.min(1, Math.max(0, (currentTime - word.time) / (end - word.time))) };
    }).filter((segment) => segment.text.length > 0);
  }

  return [{ text: line.text, progress: getLyricProgress(lines, index, currentTime) }];
}
