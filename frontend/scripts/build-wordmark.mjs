// Generates src/stage/wordmark.json: the outlines of the letters D-A-T-E-S in Playfair Display Bold (the site's display
// face, SIL Open Font License), used by the 3D campaign stage to extrude the DATES wordmark. Run once after changing the
// word or the font:  node scripts/build-wordmark.mjs
// Output: path commands in font units scaled so the cap height is 1, with y pointing up (three.js convention).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const WORD = 'DATES';
const TRACKING = 0.18; // extra space between letters, in cap heights (the logo is widely tracked)
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const buf = readFileSync(here('../node_modules/@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff'));
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const cap = font.tables.os2.sCapHeight || font.unitsPerEm * 0.7;
const r = (n) => Math.round(n * 1e4) / 1e4;

let x = 0;
const glyphs = [];
for (const ch of WORD) {
  const g = font.charToGlyph(ch);
  const p = g.getPath(0, 0, font.unitsPerEm); // y down, baseline at 0
  const cmds = p.commands.map((c) => {
    const pt = (px, py) => [r((px / font.unitsPerEm) * font.unitsPerEm / cap), r((-py / font.unitsPerEm) * font.unitsPerEm / cap)];
    if (c.type === 'M' || c.type === 'L') return [c.type, ...pt(c.x, c.y)];
    if (c.type === 'Q') return ['Q', ...pt(c.x1, c.y1), ...pt(c.x, c.y)];
    if (c.type === 'C') return ['C', ...pt(c.x1, c.y1), ...pt(c.x2, c.y2), ...pt(c.x, c.y)];
    return ['Z'];
  });
  const adv = g.advanceWidth / cap;
  glyphs.push({ ch, x: r(x), w: r(adv), cmds });
  x += adv + TRACKING;
}
const width = r(x - TRACKING);
writeFileSync(here('../src/stage/wordmark.json'), JSON.stringify({ font: 'Playfair Display 700 (SIL OFL 1.1)', word: WORD, capHeight: 1, width, glyphs }));
console.log(`wordmark.json: ${glyphs.length} glyphs, width ${width} cap heights`);
