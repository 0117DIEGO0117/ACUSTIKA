import type { LrcLine, LrcWord } from '../types';

const TAG_RE = /^\[(?<tag>\w+):\s*(?<value>.+?)\s*]$/;
const TS_RE = /^\[(?<min>\d+):(?<sec>\d+)\.(?<cs>\d+)]/;
const WORD_RE = /<(?<min>\d+):(?<sec>\d+)\.(?<cs>\d+)> *(?<word>\S+)/g;

export interface ParsedLrc {
  lines: LrcLine[];
}

export function parseLrc(raw: string): ParsedLrc {
  const lines: LrcLine[] = [];
  let offsetMs = 0;

  for (let rawLine of raw.split(/\r?\n/)) {
    rawLine = rawLine.trim();
    if (!rawLine.startsWith('[')) continue;

    const timestamps: Array<{ time: string; timeInMs: number }> = [];
    while (true) {
      const m = TS_RE.exec(rawLine);
      if (!m?.groups) break;
      const { min, sec, cs } = m.groups;
      const ms = cs.slice(0, 3).padEnd(3, '0');
      const timeInMs =
        parseInt(min, 10) * 60_000 + parseInt(sec, 10) * 1000 + parseInt(ms, 10);
      timestamps.push({ time: `${min}:${sec}:${cs}`, timeInMs });
      rawLine = rawLine.replace(TS_RE, '');
    }

    if (!timestamps.length) {
      const tag = TAG_RE.exec(rawLine)?.groups;
      if (tag?.tag === 'offset') {
        const parsedOffset = parseInt(tag.value, 10);
        if (Number.isFinite(parsedOffset)) offsetMs = parsedOffset;
      }
      continue;
    }

    let text = rawLine.trim();
    const words: LrcWord[] = [];
    for (const match of text.matchAll(WORD_RE)) {
      if (!match.groups) continue;
      const { min, sec, cs, word } = match.groups;
      const ms = cs.slice(0, 3).padEnd(3, '0');
      words.push({
        timeInMs:
          parseInt(min, 10) * 60_000 + parseInt(sec, 10) * 1000 + parseInt(ms, 10),
        word,
      });
    }
    if (words.length) {
      text = words.map((w) => w.word).join(' ');
    }

    for (const { time, timeInMs } of timestamps) {
      lines.push({
        time,
        timeInMs,
        text,
        words,
        duration: Infinity,
      });
    }
  }

  lines.sort((a, b) => a.timeInMs - b.timeInMs);
  for (let i = 0; i < lines.length; i++) {
    lines[i].timeInMs = Math.max(0, lines[i].timeInMs + offsetMs);
    if (i + 1 < lines.length) {
      lines[i].duration = Math.max(0, lines[i + 1].timeInMs - lines[i].timeInMs);
    }
  }

  if (lines[0] && lines[0].timeInMs > 300) {
    lines.unshift({
      time: '00:00:00',
      timeInMs: 0,
      duration: lines[0].timeInMs,
      text: '',
      words: [],
    });
  }

  return { lines };
}

export function buildTimedWordsForLine(
  line: LrcLine,
  nextTimeMs?: number,
  fallbackDurationMs = 3600,
): LrcWord[] {
  if (line.words.length > 0) return line.words;
  const tokens = line.text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  const rawGap =
    typeof nextTimeMs === 'number' && nextTimeMs > line.timeInMs
      ? nextTimeMs - line.timeInMs
      : Number.isFinite(line.duration) && line.duration > 0
        ? line.duration
        : fallbackDurationMs;
  const spanMs = Math.max(480, Math.min(5400, rawGap * 0.84));
  const weights = tokens.map((w) => Math.max(2, w.length + 1));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursorMs = line.timeInMs;
  return tokens.map((word, idx) => {
    const startMs = Math.round(cursorMs);
    cursorMs += (spanMs * weights[idx]) / totalWeight;
    return { word, timeInMs: startMs };
  });
}

export interface TimedPhrase {
  text: string;
  timeInMs: number;
}

const GLUE_WORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'y', 'e', 'o', 'u', 'ni', 'que', 'de', 'del', 'al', 'a',
  'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre',
  'si', 'no', 'me', 'te', 'se', 'le', 'les', 'nos', 'mi', 'mis', 'tu', 'tus', 'su', 'sus',
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'by', 'from',
  'my', 'your', 'our', 'their', 'is', 'are', 'was', 'i', 'you', 'we',
]);

function normalizeToken(tok: string): string {
  return tok.toLowerCase().replace(/^[("'¿¡.,;:!?-]+|[)"'.,;:!?-]+$/g, '');
}

/** Groups a line into natural 2-4 word meaningful micro-phrases without orphan articles. */
export function buildTimedPhrasesForLine(
  line: LrcLine,
  nextTimeMs?: number,
  fallbackDurationMs = 3600,
): TimedPhrase[] {
  const words = buildTimedWordsForLine(line, nextTimeMs, fallbackDurationMs);
  if (!words.length) return [];
  if (words.length <= 3) {
    return [{ text: words.map((w) => w.word).join(' '), timeInMs: words[0].timeInMs }];
  }

  const groups: LrcWord[][] = [];
  let i = 0;

  while (i < words.length) {
    const remaining = words.length - i;
    if (remaining <= 3) {
      groups.push(words.slice(i));
      break;
    }

    // Keep short parentheticals together as one unit when 2-4 words
    if (words[i].word.startsWith('(') || words[i].word.startsWith('¿') || words[i].word.startsWith('"')) {
      let closeIdx = -1;
      const limit = Math.min(words.length - 1, i + 3);
      for (let j = i; j <= limit; j++) {
        if (/[)?"]$/.test(words[j].word)) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx > i && words.length - (closeIdx + 1) !== 1) {
        groups.push(words.slice(i, closeIdx + 1));
        i = closeIdx + 1;
        continue;
      }
    }

    let take = remaining === 4 ? 2 : 3;
    const minCut = Math.min(words.length, i + 4);
    for (let j = i + 1; j < minCut; j++) {
      if (/[,;.!?)]$/.test(words[j].word)) {
        const cand = j - i + 1;
        if (cand >= 2 && words.length - (i + cand) !== 1) {
          take = cand;
          break;
        }
      }
    }

    // Avoid ending a phrase on a lone article/preposition (e.g. "el", "de", "y")
    const endWord = normalizeToken(words[i + take - 1].word);
    if (GLUE_WORDS.has(endWord)) {
      if (i + take < words.length && take < 4 && words.length - (i + take + 1) !== 1) {
        take += 1;
      } else if (take >= 3) {
        take -= 1;
      }
    }

    // Avoid leaving a single dangling word after this cut
    if (words.length - (i + take) === 1) {
      if (take < 4) take += 1;
      else if (take > 2) take -= 1;
    }

    groups.push(words.slice(i, i + take));
    i += take;
  }

  return groups.map((g) => ({
    text: g.map((w) => w.word).join(' '),
    timeInMs: g[0].timeInMs,
  }));
}
