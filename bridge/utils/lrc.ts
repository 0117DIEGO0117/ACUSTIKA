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
