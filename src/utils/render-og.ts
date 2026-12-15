import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { resolve } from 'node:path';
import { OG_WIDTH, OG_HEIGHT } from './og';

interface Card {
  title: string;
  category: string;
  tags: string[];
}

const regularFamily = 'Blog OG Regular';
const boldFamily = 'Blog OG Bold';
let fontsReady = false;

function ensureFonts() {
  if (fontsReady) return;
  const directory = resolve(process.cwd(), '.og-fonts');
  const regular = GlobalFonts.registerFromPath(resolve(directory, 'NotoSansCJKkr-Regular.otf'), regularFamily);
  const bold = GlobalFonts.registerFromPath(resolve(directory, 'NotoSansCJKkr-Bold.otf'), boldFamily);
  if (!regular || !bold) {
    throw new Error('Could not register OG fonts. Run node scripts/prepare-og-fonts.mjs from the repository root.');
  }
  fontsReady = true;
}
const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), item => item.segment);
}

function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u)) {
    const candidate = line ? line + ' ' + word : word;
    if (measure(candidate) <= width) {
      line = candidate;
      continue;
    }
    if (line) { lines.push(line); line = ''; }
    for (const char of graphemes(word)) {
      if (line && measure(line + char) > width) { lines.push(line); line = ''; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function truncate(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const chars = graphemes(text);
  while (chars.length && measure(chars.join('') + '…') > width) chars.pop();
  return chars.join('') + '…';
}

export async function renderOg({ title, category, tags }: Card): Promise<Response> {
  ensureFonts();
  const canvas = createCanvas(OG_WIDTH, OG_HEIGHT);
  const ctx = canvas.getContext('2d');
  const font = (size: number, weight = 400) => { ctx.font = weight + ' ' + size + 'px "' + (weight >= 700 ? boldFamily : regularFamily) + '"'; };
  const measure = (value: string) => ctx.measureText(value).width;
  ctx.textBaseline = 'top';

  const gradient = ctx.createLinearGradient(0, 0, OG_WIDTH, OG_HEIGHT);
  gradient.addColorStop(0, '#0f1115');
  gradient.addColorStop(1, '#10251f');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT);

  // Subtle terminal grid and the blog's emerald accent.
  ctx.strokeStyle = '#ffffff09';
  ctx.lineWidth = 1;
  for (let x = 0; x < OG_WIDTH; x += 48) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, OG_HEIGHT); ctx.stroke();
  }
  for (let y = 0; y < OG_HEIGHT; y += 48) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(OG_WIDTH, y); ctx.stroke();
  }
  ctx.fillStyle = '#34d399';
  ctx.fillRect(0, 0, 10, OG_HEIGHT);

  const x = 72;
  const width = OG_WIDTH - x * 2;
  font(28, 700);
  ctx.fillText('>_ chosey0', x, 42);
  font(23);
  ctx.fillStyle = '#a1a1aa';
  ctx.textAlign = 'right';
  ctx.fillText('TECH BLOG', OG_WIDTH - x, 47);
  ctx.textAlign = 'left';

  font(28, 700);
  ctx.fillStyle = '#34d399';
  ctx.fillText(truncate(category, width, measure), x, 122);

  let size = 64;
  let lines: string[] = [];
  while (size >= 40) {
    font(size, 700);
    lines = wrap(title, width, measure);
    if (lines.length <= 3) break;
    size -= 4;
  }
  size = Math.max(40, size);
  font(size, 700);
  lines = wrap(title, width, measure);
  if (lines.length > 3) {
    lines = lines.slice(0, 3);
    lines[2] = truncate(lines[2] + '…', width, measure);
  }
  ctx.fillStyle = '#f4f4f5';
  const lineHeight = Math.ceil(size * 1.35);
  lines.forEach((line, index) => ctx.fillText(line, x, 188 + index * lineHeight));

  font(24);
  ctx.fillStyle = '#a7f3d0';
  ctx.fillText(truncate(tags.slice(0, 4).map(tag => '#' + tag).join('   '), width, measure), x, 478);
  ctx.fillStyle = '#ffffff20';
  ctx.fillRect(x, 540, width, 1);
  font(24);
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('chosey0.github.io', x, 562);
  ctx.textAlign = 'right';
  ctx.fillText('Splunk · Linux · Log Analysis', OG_WIDTH - x, 562);

  const png = await canvas.encode('png');
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
