// Draws the link-preview image, public/images/og-cover.png (1200×630): the site's name,
// address and a strip with a line for every event of public/data/events.json, styled as
// the timeline styles it. `npm run og-cover`; run it again when the address changes or
// enough events have been added that the strip looks out of date.
//
// Needs `rsvg-convert` (librsvg). The text is set in the site's own Sofia Sans, from
// src/assets/fonts/ttf, which a private fontconfig file points rsvg at.

import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const SITE_ADDRESS = 'vibe-nation.github.io/chernahronika';
const TITLE = ['Черна хроника', 'на прехода'];
const SUBTITLE = ['Убийства, покушения и съмнителни смърти от 1989 г. насам.'];

const W = 1200;
const H = 630;
const BG = '#0f1115';
const STRIP = { x0: 60, x1: 1140, top: 468, bottom: 578 };

/* The timeline's presets (src/app/services/chart/event-styles.ts), lightened for a dark
   background: its black `plain` hairline turns grey, its dark red a readable red. */
const RED = '#d32f2f';
const STYLES = {
  plain: { color: '#6b7280' },
  muted: { color: '#6b7280' },
  dashed: { color: RED, dash: '4 3' },
};
const styleOf = (name) => STYLES[name] ?? (name ? { color: RED } : STYLES.plain);

const events = JSON.parse(await readFile(join(root, 'public/data/events.json'), 'utf8'));
const times = events.map((event) => Date.parse(event.date)).filter(Number.isFinite);
const start = Date.parse('1989-11-10');
const end = Math.max(...times);
const xOf = (time) => STRIP.x0 + ((time - start) / (end - start)) * (STRIP.x1 - STRIP.x0);

const lines = events
  .filter((event) => Number.isFinite(Date.parse(event.date)))
  .map((event) => {
    const { color, dash } = styleOf(event.style);
    const x = xOf(Date.parse(event.date)).toFixed(1);
    return `<line x1="${x}" x2="${x}" y1="${STRIP.top}" y2="${STRIP.bottom}" stroke="${color}" stroke-width="1.5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  });

const favicon = (await readFile(join(root, 'public/favicon.svg'), 'utf8')).replace('<svg ', '<svg x="60" y="50" width="44" height="44" ');
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${BG}"/>
  <rect x="59" y="49" width="46" height="46" rx="8" fill="none" stroke="#3a3f4b" stroke-width="2"/>
  ${favicon}
  <text x="122" y="81" font-family="Sofia Sans" font-weight="600" font-size="24" fill="#d1d5db">${escape(SITE_ADDRESS)}</text>
  ${TITLE.map((line, i) => `<text x="58" y="${200 + i * 92}" font-family="Sofia Sans" font-weight="700" font-size="92" fill="#ffffff">${escape(line)}</text>`).join('\n  ')}
  ${SUBTITLE.map((line, i) => `<text x="60" y="${362 + i * 38}" font-family="Sofia Sans" font-size="28" fill="#c7cad1">${escape(line)}</text>`).join('\n  ')}
  ${lines.join('\n  ')}
  <line x1="${STRIP.x0}" x2="${STRIP.x1}" y1="${STRIP.bottom}" y2="${STRIP.bottom}" stroke="#2a2e37" stroke-width="2"/>
</svg>
`;

const work = await mkdtemp(join(tmpdir(), 'og-cover-'));
try {
  const fontsConf = join(work, 'fonts.conf');
  await writeFile(
    fontsConf,
    `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${join(root, 'src/assets/fonts/ttf')}</dir><cachedir>${join(work, 'cache')}</cachedir></fontconfig>`
  );
  const svgFile = join(work, 'og-cover.svg');
  await writeFile(svgFile, svg);
  const out = join(root, 'public/images/og-cover.png');
  execFileSync('rsvg-convert', ['-w', String(W), '-h', String(H), '-o', out, svgFile], {
    env: { ...process.env, FONTCONFIG_FILE: fontsConf },
    stdio: 'inherit',
  });
  console.log(`${out}: ${lines.length} events, ${new Date(start).getFullYear()}–${new Date(end).getFullYear()}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
