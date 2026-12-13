import mammoth from 'mammoth';
import type { ParsedQuestion, ParseResult } from './types.js';

function guessTitleFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/i, '').trim();
  return base.length > 0 ? base.slice(0, 200) : 'Word fayldan test';
}

function isQuestionLine(line: string): boolean {
  return /^\d{1,4}[\.\)]\s+\S/.test(line.trim());
}

function isOptionLine(line: string): boolean {
  const t = line.trim();
  if (/^[A-Za-zА-Яа-яЁё]\s*[\)\.\:]\s*\S/.test(t)) return true;
  if (/^\d{1,2}\s*[\)\.\:]\s*\S/.test(t)) return true;
  if (/^[-–—•●]\s+\S/.test(t)) return true;
  return false;
}

export function normalizeOptionStrings(rawLines: string[]): string[] {
  const items: string[] = [];
  const pushClean = (s: string) => {
    let t = s.trim();
    t = t.replace(/^\s*[A-Za-zА-Яа-яЁё]\s*[).:]\s*/i, '');
    t = t.replace(/^\s*\d+\s*[).:]\s*/, '');
    t = t.replace(/^\s*[-–—•●]\s+/u, '');
    t = t.trim();
    if (t.length > 0) items.push(t);
  };
  const splitByMarkers = (text: string): string[] => {
    const src = text.replace(/\r\n/g, '\n');
    const re = /(?:^|[\s\n])([A-Za-zА-Яа-яЁё]|\d{1,2})\s*[).:]/gi;
    const matches: Array<{ index: number; full: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      matches.push({ index: m.index, full: m[0] });
    }
    if (matches.length < 2) {
      const lines = src.split('\n');
      const hasBullets = lines.some((l) => /^\s*[-–—•●]\s+/u.test(l));
      if (hasBullets && lines.length >= 2) {
        return lines.map((l) => l.trim()).filter(Boolean);
      }
      return [src];
    }
    const parts: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const markerEnd = matches[i].index + matches[i].full.length;
      const end = i + 1 < matches.length ? matches[i + 1].index : src.length;
      const chunk = src.slice(markerEnd, end).trim();
      if (chunk) parts.push(chunk);
    }
    return parts.length >= 2 ? parts : [src];
  };
  for (const line of rawLines) {
    const pieces = splitByMarkers(line);
    for (const p of pieces) pushClean(p);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of items) {
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

export async function parseDocxBuffer(buffer: Buffer, filename: string): Promise<ParseResult> {
  const warnings: string[] = [];
  const result = await mammoth.extractRawText({ buffer });
  const raw = (result.value || '').replace(/\r\n/g, '\n');
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    warnings.push('Hujjatdan yetarli matn topilmadi.');
    return { title: guessTitleFromFilename(filename), questions: [], warnings };
  }

  const questions: ParsedQuestion[] = [];
  let currentQ: string[] = [];
  let currentOpts: string[] = [];

  const flush = () => {
    if (currentQ.length === 0 && currentOpts.length === 0) return;
    const qText = currentQ.join(' ').trim();
    if (!qText) {
      currentQ = [];
      currentOpts = [];
      return;
    }
    const optTexts = normalizeOptionStrings(currentOpts);
    if (optTexts.length >= 2) {
      questions.push({
        questionType: 'single_choice',
        questionText: qText,
        points: 1,
        correctTextAnswer: '',
        options: optTexts.map((optionText, i) => ({ optionText, isCorrect: i === 0 })),
      });
    } else {
      warnings.push(`Savol o‘tkazib yuborildi (variantlar kam): "${qText.slice(0, 60)}${qText.length > 60 ? '…' : ''}"`);
    }
    currentQ = [];
    currentOpts = [];
  };

  for (const line of lines) {
    if (isQuestionLine(line)) {
      flush();
      currentQ.push(line.replace(/^\d{1,4}[\.\)]\s*/, '').trim());
      continue;
    }
    if (isOptionLine(line)) {
      currentOpts.push(line);
      continue;
    }
    if (currentOpts.length > 0) {
      currentOpts[currentOpts.length - 1] += ' ' + line;
    } else if (currentQ.length > 0) {
      currentQ[currentQ.length - 1] += ' ' + line;
    } else {
      currentQ.push(line);
    }
  }
  flush();

  if (result.messages && result.messages.length > 0) {
    warnings.push(`Hujjat o‘qishda ogohlantirishlar (${result.messages.length}). Natijani tekshiring.`);
  }
  if (questions.length === 0) {
    warnings.push('Savollar topilmadi. Format: "1. Savol..." va "A) ..." qatorlari bo‘lsin.');
  }

  return {
    title: guessTitleFromFilename(filename),
    questions: questions.slice(0, 80),
    warnings,
  };
}
