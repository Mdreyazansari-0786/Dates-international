// Vector garment illustrations used to generate DEMO product imagery.
// Every builder draws on a 1200 x 1500 canvas, centred on x = 600.

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const NECK_FRONT = 'M420,230 C470,265 530,282 600,282 C670,282 730,265 780,230';
const NECK_BACK = 'M420,230 C470,245 530,252 600,252 C670,252 730,245 780,230';

function palm(x, y, s, colour) {
  // small stylised palm emblem
  const leaf = (rot) =>
    `<path transform="rotate(${rot} 0 0)" d="M0,0 C10,-14 30,-20 46,-14 C30,-12 16,-6 0,0 Z" fill="${colour}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-2,4 C0,30 -6,58 -14,84 L-6,86 C2,60 6,32 4,4 Z" fill="${colour}"/>
    <g>${[-20, 15, 55, 160, 200, 235].map((r) => leaf(r)).join('')}</g>
    <circle cx="0" cy="2" r="5" fill="${colour}"/>
  </g>`;
}

function wordmark(x, y, size, colour) {
  return `<text x="${x}" y="${y}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" letter-spacing="${size * 0.18}" text-anchor="middle" fill="${colour}">DATES</text>`;
}

function stitch(d, colour, w = 3) {
  return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-dasharray="10 8" stroke-linecap="round" opacity="0.75"/>`;
}
function line(d, colour, w = 3, op = 0.55) {
  return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
}

// ---------- tops ----------
function tshirt(o) {
  const neck = o.view === 'back' ? NECK_BACK : NECK_FRONT;
  const body = `${neck} L930,285 C990,310 1040,380 1075,470 L955,540 L900,470 L900,1240 C800,1262 400,1262 300,1240 L300,470 L245,540 L125,470 C160,380 210,310 270,285 Z`;
  const pre = o.view === 'back' ? '' :
    `<path d="M420,230 C480,214 530,208 600,208 C670,208 720,214 780,230 C730,265 670,282 600,282 C530,282 470,265 420,230 Z" fill="${mix(o.c, '#000000', 0.35)}"/>`;
  let post = line(neck.replace('M', 'M').replace(/(\d+),(\d+)/g, (m, x, y) => `${x},${+y + 16}`), o.d, 3, 0.4);
  post += `<path d="${neck}" fill="none" stroke="${mix(o.c, '#000000', 0.12)}" stroke-width="22" stroke-linecap="round"/>`;
  post += stitch('M310,1215 C420,1232 780,1232 890,1215', o.d);
  post += stitch('M262,522 L140,458', o.d) + stitch('M938,522 L1060,458', o.d);
  post += line('M300,470 C330,700 320,900 330,1180', o.d, 2, 0.18) + line('M900,470 C870,700 880,900 870,1180', o.d, 2, 0.18);
  post += line('M470,700 C520,760 560,820 560,950', o.d, 2, 0.14) + line('M760,620 C720,700 700,780 720,900', o.d, 2, 0.14);
  if (o.view === 'front' && o.accent) post += palm(o.emblemCentre ? 600 : 735, o.emblemCentre ? 470 : 420, o.emblemCentre ? 2.2 : 1.1, o.accent);
  if (o.view === 'front' && o.wordmark) post += wordmark(600, 520, 74, o.accent || o.d);
  return { pre, shapes: [body], post };
}

function top(o) {
  const square = !o.cami;
  let body;
  if (o.cami) {
    body = 'M470,330 C520,360 680,360 730,330 L790,420 C800,560 780,700 800,860 L840,1080 C760,1100 440,1100 360,1080 L400,860 C420,700 400,560 410,420 Z';
  } else {
    body = `M450,250 L520,250 L520,${o.view === 'back' ? 280 : 340} L680,${o.view === 'back' ? 280 : 340} L680,250 L750,250 L860,290 C900,320 925,360 940,410 L862,452 L830,420 C820,560 800,700 820,860 L840,1080 C760,1100 440,1100 360,1080 L380,860 C400,700 380,560 370,420 L338,452 L260,410 C275,360 300,320 340,290 Z`;
  }
  let pre = '', post = '';
  if (o.cami) {
    pre += line('M480,335 L455,170', mix(o.c, '#000000', 0.2), 7, 1) + line('M720,335 L745,170', mix(o.c, '#000000', 0.2), 7, 1);
    post += line('M470,330 C520,360 680,360 730,330', o.d, 4, 0.5);
    post += line('M460,520 C540,640 600,780 560,1080', '#ffffff', 10, 0.12) + line('M700,480 C660,640 660,820 700,1080', '#ffffff', 8, 0.1);
  } else {
    if (o.view === 'front') pre = `<path d="M520,250 L680,250 L680,340 L520,340 Z" fill="${mix(o.c, '#000000', 0.35)}"/>`;
    // rib texture
    for (let x = 400; x <= 800; x += 22) post += line(`M${x},${o.view === 'back' ? 300 : 360} C${x - 6},700 ${x + 4},900 ${x - 10},1070`, o.d, 2, 0.12);
    post += stitch('M370,1060 C460,1076 740,1076 830,1060', o.d);
  }
  if (o.view === 'front' && o.accent) post += palm(o.emblemCentre ? 600 : 700, 470, o.emblemCentre ? 1.8 : 1, o.accent);
  return { pre, shapes: [body], post };
}

function longSleeveBody(o, hemTop = 1150) {
  const neck = o.view === 'back' ? NECK_BACK : NECK_FRONT;
  return `${neck} L930,285 C1000,315 1030,380 1050,470 L1110,1050 L985,1075 L915,560 L905,${hemTop} L905,1230 L295,1230 L295,${hemTop} L285,560 L215,1075 L90,1050 L150,470 C170,380 200,315 270,285 Z`;
}
function cuffsAndHem(o, rib = true) {
  const dark = mix(o.c, '#000000', 0.1);
  let s = '';
  s += `<path d="M100,975 L224,998 L215,1075 L90,1050 Z" fill="${dark}"/>`;
  s += `<path d="M1100,975 L976,998 L985,1075 L1110,1050 Z" fill="${dark}"/>`;
  if (rib) {
    s += `<path d="M295,1150 L905,1150 L905,1230 L295,1230 Z" fill="${dark}"/>`;
    for (let x = 310; x < 900; x += 16) s += line(`M${x},1156 L${x},1224`, o.d, 2, 0.22);
    for (let i = 0; i < 8; i++) {
      s += line(`M${104 + i * 15},${980 + i * 3} L${95 + i * 15},${1050 + i * 3}`, o.d, 2, 0.22);
      s += line(`M${1096 - i * 15},${980 + i * 3} L${1105 - i * 15},${1050 + i * 3}`, o.d, 2, 0.22);
    }
  }
  return s;
}

function sweatshirt(o) {
  const body = longSleeveBody(o);
  let pre = o.view === 'back' ? '' :
    `<path d="M420,230 C480,214 530,208 600,208 C670,208 720,214 780,230 C730,265 670,282 600,282 C530,282 470,265 420,230 Z" fill="${mix(o.c, '#000000', 0.35)}"/>`;
  let post = cuffsAndHem(o);
  const neck = o.view === 'back' ? NECK_BACK : NECK_FRONT;
  post += `<path d="${neck}" fill="none" stroke="${mix(o.c, '#000000', 0.1)}" stroke-width="26" stroke-linecap="round"/>`;
  if (o.halfZip && o.view === 'front') {
    post += `<path d="M600,282 L600,560" stroke="${mix(o.c, '#000000', 0.45)}" stroke-width="10"/>`;
    post += `<rect x="588" y="300" width="24" height="44" rx="6" fill="#c9c6bf"/>`;
    post += `<path d="M520,235 L560,200 L640,200 L680,235" fill="none" stroke="${mix(o.c, '#000000', 0.1)}" stroke-width="22"/>`;
  }
  if (o.view === 'front' && !o.halfZip) post += `<path d="M570,290 L600,340 L630,290 Z" fill="${mix(o.c, '#000000', 0.1)}"/>`;
  post += line('M330,560 C380,700 360,900 380,1140', o.d, 2, 0.16) + line('M870,560 C820,700 840,900 820,1140', o.d, 2, 0.16);
  post += line('M200,600 C220,760 200,900 190,1000', o.d, 2, 0.16) + line('M1000,600 C980,760 1000,900 1010,1000', o.d, 2, 0.16);
  if (o.view === 'front' && o.accent) post += palm(o.emblemCentre ? 600 : 735, 470, o.emblemCentre ? 2 : 1.1, o.accent);
  if (o.view === 'front' && o.wordmark) post += wordmark(600, 560, 88, o.accent || o.d);
  return { pre, shapes: [body], post };
}

function hoodie(o) {
  const body = longSleeveBody(o);
  const hoodBack = 'M420,250 C400,120 490,50 600,50 C710,50 800,120 780,250 C730,300 670,320 600,320 C530,320 470,300 420,250 Z';
  let pre = '', post = '';
  const hoodRear = 'M400,300 C380,150 480,70 600,70 C720,70 820,150 800,300 C760,420 680,470 600,470 C520,470 440,420 400,300 Z';
  if (o.view === 'front') {
    post += `<path d="M465,245 C470,150 525,100 600,100 C675,100 730,150 735,245 C690,280 650,295 600,295 C550,295 510,280 465,245 Z" fill="${mix(o.c, '#000000', 0.4)}"/>`;
    post += `<path d="M420,250 C470,300 530,320 600,320 C670,320 730,300 780,250" fill="none" stroke="${mix(o.c, '#000000', 0.08)}" stroke-width="28"/>`;
    if (o.zip) {
      post += `<path d="M600,320 L600,1230" stroke="${mix(o.c, '#000000', 0.5)}" stroke-width="10"/>`;
      post += `<rect x="588" y="340" width="24" height="46" rx="6" fill="#bdbab2"/>`;
      post += `<path d="M400,820 L470,1120 M800,820 L730,1120" stroke="${o.d}" stroke-width="4" opacity="0.5"/>`;
    } else {
      post += `<path d="M410,840 L790,840 L840,1130 L360,1130 Z" fill="${mix(o.c, '#000000', 0.04)}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      post += stitch('M425,858 L775,858', o.d, 2);
      post += line('M410,840 C390,950 380,1050 360,1130', o.d, 3, 0.35) + line('M790,840 C810,950 820,1050 840,1130', o.d, 3, 0.35);
    }
    post += `<path d="M560,318 C556,380 552,430 548,480" stroke="${mix(o.c, '#ffffff', 0.5)}" stroke-width="8" fill="none" stroke-linecap="round"/>`;
    post += `<path d="M640,318 C644,380 648,430 652,480" stroke="${mix(o.c, '#ffffff', 0.5)}" stroke-width="8" fill="none" stroke-linecap="round"/>`;
    post += `<rect x="540" y="476" width="16" height="30" rx="4" fill="#bdbab2"/><rect x="644" y="476" width="16" height="30" rx="4" fill="#bdbab2"/>`;
  } else {
    post += line('M600,72 L600,468', o.d, 3, 0.4);
    post += line('M420,330 C470,420 540,460 600,468', o.d, 2, 0.2);
  }
  post += cuffsAndHem(o);
  post += line('M200,600 C220,760 200,900 190,1000', o.d, 2, 0.16) + line('M1000,600 C980,760 1000,900 1010,1000', o.d, 2, 0.16);
  if (o.view === 'front' && o.wordmark && !o.zip) post += wordmark(600, 640, 86, o.accent || o.d);
  return { pre, shapes: o.view === 'front' ? [hoodBack, body] : [body, hoodRear], post };
}

function shirt(o) {
  const body = `M440,225 C500,250 700,250 760,225 L930,285 C1000,315 1030,380 1050,470 L1110,1050 L985,1075 L915,560 L905,1180 C905,1262 820,1272 750,1240 C680,1272 520,1272 450,1240 C380,1272 295,1262 295,1180 L285,560 L215,1075 L90,1050 L150,470 C170,380 200,315 270,285 Z`;
  let pre = '', post = '';
  const dark = mix(o.c, '#000000', 0.12);
  if (o.view === 'front') {
    pre = `<path d="M450,220 C500,190 700,190 750,220 L700,300 L500,300 Z" fill="${mix(o.c, '#000000', 0.3)}"/>`;
    if (o.camp) {
      post += `<path d="M445,225 L585,300 L500,470 L400,330 Z" fill="${dark}"/>`;
      post += `<path d="M755,225 L615,300 L700,470 L800,330 Z" fill="${dark}"/>`;
    } else {
      post += `<path d="M450,222 L600,300 L535,400 L420,300 Z" fill="${dark}"/>`;
      post += `<path d="M750,222 L600,300 L665,400 L780,300 Z" fill="${dark}"/>`;
      post += line('M450,222 L600,300 L535,400 L420,300 Z', o.d, 2, 0.35) + line('M750,222 L600,300 L665,400 L780,300 Z', o.d, 2, 0.35);
    }
    if (!o.concealed) {
      post += line('M585,300 L585,1250', o.d, 2, 0.35) + line('M615,300 L615,1250', o.d, 2, 0.35);
      for (let y = 360; y < 1220; y += 120) post += `<circle cx="600" cy="${y}" r="9" fill="${mix(o.c, '#ffffff', 0.55)}" stroke="${o.d}" stroke-width="1.5" stroke-opacity="0.4"/>`;
    } else post += line('M600,300 L600,1250', o.d, 2, 0.3);
    if (!o.camp && !o.concealed) post += `<path d="M390,520 L520,520 L520,660 L455,680 L390,660 Z" fill="none" stroke="${o.d}" stroke-width="3" stroke-opacity="0.45"/>`;
  } else {
    post += line('M290,420 C450,460 750,460 910,420', o.d, 3, 0.35);
    post += line('M600,450 L600,520', o.d, 3, 0.35);
    post += `<path d="M445,225 C500,200 700,200 755,225 L740,262 C690,245 510,245 460,262 Z" fill="${dark}"/>`;
  }
  post += `<path d="M100,975 L224,998 L215,1075 L90,1050 Z" fill="${dark}"/><path d="M1100,975 L976,998 L985,1075 L1110,1050 Z" fill="${dark}"/>`;
  post += line('M330,560 C380,700 360,900 380,1150', o.d, 2, 0.14) + line('M870,560 C820,700 840,900 820,1150', o.d, 2, 0.14);
  if (o.check) {
    let g = '';
    for (let x = 100; x < 1120; x += 70) g += `<path d="M${x},180 L${x},1300" stroke="${o.check}" stroke-width="18" opacity="0.32"/>`;
    for (let y = 200; y < 1300; y += 70) g += `<path d="M60,${y} L1140,${y}" stroke="${o.check}" stroke-width="18" opacity="0.32"/>`;
    return { pre, shapes: [body], post, pattern: g };
  }
  return { pre, shapes: [body], post };
}

function jacket(o) {
  const body = longSleeveBody(o, o.bomber || o.puffer ? 1150 : 1230);
  let pre = '', post = '';
  const dark = mix(o.c, '#000000', 0.15);
  if (o.view === 'front') {
    pre = `<path d="M420,230 C480,214 530,208 600,208 C670,208 720,214 780,230 L640,600 L560,600 Z" fill="${mix(o.c, '#000000', 0.45)}"/>`;
    if (o.blazer) {
      post += `<path d="M430,228 L590,640 L520,560 L470,380 L400,330 Z" fill="${dark}"/>`;
      post += `<path d="M770,228 L610,640 L680,560 L730,380 L800,330 Z" fill="${dark}"/>`;
      post += line('M600,640 L600,1230', o.d, 3, 0.4);
      post += `<circle cx="630" cy="820" r="12" fill="${mix(o.c, '#000000', 0.4)}"/>`;
      post += line('M370,940 L500,930', o.d, 4, 0.45) + line('M700,930 L830,940', o.d, 4, 0.45);
      post += line('M700,520 L800,515', o.d, 3, 0.4);
    } else if (o.bomber || o.puffer) {
      post += `<path d="M420,232 C480,270 720,270 780,232 L770,200 C700,230 500,230 430,200 Z" fill="${dark}"/>`;
      post += `<path d="M600,262 L600,1230" stroke="${mix(o.c, '#000000', 0.55)}" stroke-width="10"/>`;
      post += `<rect x="588" y="280" width="24" height="46" rx="6" fill="#bdbab2"/>`;
      post += cuffsAndHem(o);
      if (o.puffer) for (let y = 380; y < 1140; y += 130) post += line(`M300,${y} C450,${y + 26} 750,${y + 26} 900,${y}`, o.d, 4, 0.35);
      else post += line('M430,820 L480,1060', o.d, 4, 0.45) + line('M770,820 L720,1060', o.d, 4, 0.45);
      if (o.puffer) for (let y = 620; y < 1000; y += 130) {
        post += line(`M160,${y} L240,${y + 30}`, o.d, 3, 0.3) + line(`M1040,${y} L960,${y + 30}`, o.d, 3, 0.3);
      }
    } else {
      // overshirt / trucker
      post += `<path d="M440,222 L600,300 L540,400 L410,300 Z" fill="${dark}"/><path d="M760,222 L600,300 L660,400 L790,300 Z" fill="${dark}"/>`;
      post += line('M600,300 L600,1230', o.d, 3, 0.45);
      for (let y = 380; y < 1200; y += 140) post += `<circle cx="625" cy="${y}" r="11" fill="${o.trucker ? '#b38b4a' : mix(o.c, '#000000', 0.45)}"/>`;
      post += `<path d="M380,500 L520,500 L520,580 L450,600 L380,580 Z" fill="${dark}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      post += `<path d="M680,500 L820,500 L820,580 L750,600 L680,580 Z" fill="${dark}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      if (o.trucker) {
        post += stitch('M300,440 C450,470 750,470 900,440', '#c8962e') + stitch('M300,1100 L900,1100', '#c8962e');
      }
      post += `<path d="M100,975 L224,998 L215,1075 L90,1050 Z" fill="${dark}"/><path d="M1100,975 L976,998 L985,1075 L1110,1050 Z" fill="${dark}"/>`;
    }
  } else {
    post += line('M290,430 C450,470 750,470 910,430', o.d, 3, 0.35);
    post += `<path d="M430,228 C500,206 700,206 770,228 L760,262 C700,244 500,244 440,262 Z" fill="${dark}"/>`;
    if (o.bomber || o.puffer) post += cuffsAndHem(o);
    if (o.puffer) for (let y = 380; y < 1140; y += 130) post += line(`M300,${y} C450,${y + 26} 750,${y + 26} 900,${y}`, o.d, 4, 0.35);
  }
  post += line('M200,600 C220,760 200,900 190,1000', o.d, 2, 0.16) + line('M1000,600 C980,760 1000,900 1010,1000', o.d, 2, 0.16);
  return { pre, shapes: [body], post };
}

// ---------- bottoms ----------
function legs(o) {
  const wide = o.wide, straight = !o.wide;
  const hemOutL = wide ? 280 : o.taper ? 400 : 345, hemInL = wide ? 575 : o.taper ? 560 : 565;
  const hemOutR = 1200 - hemOutL, hemInR = 1200 - hemInL;
  const bottom = o.shorts ? 860 : 1320;
  const hipOutL = 362, hipOutR = 838;
  const scaleY = (y) => (o.shorts ? 200 + (y - 200) * 0.6 : y);
  const sOut = o.shorts ? 330 : hemOutL, sIn = o.shorts ? 585 : hemInL;
  const d = `M390,200 L810,200 L${hipOutR},560 L${o.shorts ? 1200 - sOut : hemOutR},${bottom} L${o.shorts ? 1200 - sIn : hemInR},${bottom} L606,${o.shorts ? 600 : 640} L594,${o.shorts ? 600 : 640} L${o.shorts ? sIn : hemInL},${bottom} L${o.shorts ? sOut : hemOutL},${bottom} L${hipOutL},560 Z`;
  return { d, bottom, hemOutL: o.shorts ? sOut : hemOutL, hemInL: o.shorts ? sIn : hemInL, straight, scaleY };
}

function jeans(o) {
  const L = legs(o);
  const gold = '#c8962e';
  let post = '';
  post += `<path d="M390,200 L810,200 L812,262 L388,262 Z" fill="${mix(o.c, '#000000', 0.12)}"/>`;
  post += stitch('M392,250 L808,250', gold, 2.5) + stitch('M392,212 L808,212', gold, 2.5);
  for (const x of [420, 520, 680, 780]) post += `<rect x="${x - 9}" y="196" width="18" height="74" rx="4" fill="${mix(o.c, '#000000', 0.18)}"/>`;
  if (o.view === 'front') {
    post += `<circle cx="600" cy="231" r="13" fill="#b38b4a"/>`;
    post += stitch('M600,262 L600,520 C600,560 640,580 655,540 L655,262', gold, 2.5);
    post += stitch('M400,268 C430,330 470,370 520,388', gold) + stitch('M800,268 C770,330 730,370 680,388', gold);
    post += stitch('M690,276 L760,276 L765,330 L695,334 Z', gold, 2);
    for (const [x, y] of [[520, 388], [680, 388], [405, 272], [795, 272]]) post += `<circle cx="${x}" cy="${y}" r="6" fill="#b38b4a"/>`;
  } else {
    post += stitch('M380,330 C480,380 720,380 820,330', gold);
    post += `<path d="M420,420 L560,410 L570,580 L495,620 L430,585 Z" fill="none" stroke="${gold}" stroke-width="3" stroke-dasharray="10 8"/>`;
    post += `<path d="M780,420 L640,410 L630,580 L705,620 L770,585 Z" fill="none" stroke="${gold}" stroke-width="3" stroke-dasharray="10 8"/>`;
    post += `<rect x="720" y="215" width="70" height="34" rx="3" fill="#b3926a"/>`;
  }
  post += stitch(`M${L.hemOutL + 8},${L.bottom - 26} L${L.hemInL - 6},${L.bottom - 26}`, gold);
  post += stitch(`M${1200 - L.hemOutL - 8},${L.bottom - 26} L${1200 - L.hemInL + 6},${L.bottom - 26}`, gold);
  // fades / whiskers
  post += line('M470,420 C500,440 540,450 570,450', '#ffffff', 6, 0.18) + line('M730,420 C700,440 660,450 630,450', '#ffffff', 6, 0.18);
  post += line(`M${(L.hemOutL + L.hemInL) / 2},640 L${(L.hemOutL + L.hemInL) / 2},${L.bottom - 60}`, '#ffffff', 40, 0.08);
  post += line(`M${1200 - (L.hemOutL + L.hemInL) / 2},640 L${1200 - (L.hemOutL + L.hemInL) / 2},${L.bottom - 60}`, '#ffffff', 40, 0.08);
  return { pre: '', shapes: [L.d], post, denim: true };
}

function trousers(o) {
  const L = legs(o);
  let post = `<path d="M390,200 L810,200 L812,262 L388,262 Z" fill="${mix(o.c, '#000000', 0.12)}"/>`;
  for (const x of [420, 520, 680, 780]) post += `<rect x="${x - 8}" y="196" width="16" height="72" rx="4" fill="${mix(o.c, '#000000', 0.18)}"/>`;
  if (o.view === 'front') {
    post += `<circle cx="618" cy="231" r="10" fill="${mix(o.c, '#000000', 0.5)}"/>`;
    post += line('M600,262 L600,560 C600,590 630,600 640,570', o.d, 3, 0.4);
    post += line('M400,268 L470,470', o.d, 3, 0.45) + line('M800,268 L730,470', o.d, 3, 0.45);
    if (o.pleat) post += line('M500,262 L505,420', o.d, 3, 0.35) + line('M700,262 L695,420', o.d, 3, 0.35);
    if (o.cargo) {
      post += `<path d="M330,640 L470,640 L475,820 L335,820 Z" fill="${mix(o.c, '#000000', 0.06)}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      post += `<path d="M870,640 L730,640 L725,820 L865,820 Z" fill="${mix(o.c, '#000000', 0.06)}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      post += line('M330,690 L470,690', o.d, 3, 0.4) + line('M870,690 L730,690', o.d, 3, 0.4);
    }
  } else {
    post += line('M430,420 L560,415', o.d, 4, 0.45) + line('M770,420 L640,415', o.d, 4, 0.45);
  }
  if (!o.cargo) {
    post += line(`M${(L.hemOutL + L.hemInL) / 2 + 20},300 L${(L.hemOutL + L.hemInL) / 2},${L.bottom - 10}`, o.d, 2.5, 0.35);
    post += line(`M${1200 - (L.hemOutL + L.hemInL) / 2 - 20},300 L${1200 - (L.hemOutL + L.hemInL) / 2},${L.bottom - 10}`, o.d, 2.5, 0.35);
  }
  return { pre: '', shapes: [L.d], post };
}

function joggers(o) {
  const L = legs({ ...o, taper: !o.shorts });
  let post = `<path d="M385,200 L815,200 L818,280 L382,280 Z" fill="${mix(o.c, '#000000', 0.1)}"/>`;
  for (let x = 395; x < 810; x += 16) post += line(`M${x},206 L${x},274`, o.d, 2, 0.22);
  if (o.view === 'front') {
    post += `<path d="M570,280 C560,330 555,360 548,400 M630,280 C640,330 645,360 652,400" stroke="${mix(o.c, '#ffffff', 0.5)}" stroke-width="7" fill="none" stroke-linecap="round"/>`;
    if (o.shorts) {
      post += `<path d="M350,470 L470,470 L475,640 L355,640 Z" fill="${mix(o.c, '#000000', 0.06)}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
      post += `<path d="M850,470 L730,470 L725,640 L845,640 Z" fill="${mix(o.c, '#000000', 0.06)}" stroke="${o.d}" stroke-width="3" stroke-opacity="0.4"/>`;
    } else post += line('M400,290 L460,450', o.d, 3, 0.4) + line('M800,290 L740,450', o.d, 3, 0.4);
  }
  if (!o.shorts) {
    const cuff = mix(o.c, '#000000', 0.1);
    post += `<path d="M${L.hemOutL},${L.bottom - 90} L${L.hemInL},${L.bottom - 90} L${L.hemInL},${L.bottom} L${L.hemOutL},${L.bottom} Z" fill="${cuff}"/>`;
    post += `<path d="M${1200 - L.hemOutL},${L.bottom - 90} L${1200 - L.hemInL},${L.bottom - 90} L${1200 - L.hemInL},${L.bottom} L${1200 - L.hemOutL},${L.bottom} Z" fill="${cuff}"/>`;
    post += line(`M${L.hemOutL + 40},700 C${L.hemOutL + 60},900 ${L.hemOutL + 50},1050 ${L.hemOutL + 60},1200`, o.d, 2, 0.16);
  } else {
    post += stitch(`M${L.hemOutL + 6},${L.bottom - 24} L${L.hemInL - 6},${L.bottom - 24}`, o.d) + stitch(`M${1200 - L.hemOutL - 6},${L.bottom - 24} L${1200 - L.hemInL + 6},${L.bottom - 24}`, o.d);
  }
  return { pre: '', shapes: [L.d], post };
}

function skirt(o) {
  const body = o.pleated
    ? 'M420,270 L780,270 L930,1260 C720,1290 480,1290 270,1260 Z'
    : 'M430,270 L770,270 L840,1260 C700,1285 500,1285 360,1260 Z';
  let post = `<path d="M420,210 L780,210 L782,272 L418,272 Z" fill="${mix(o.c, '#000000', 0.12)}"/>`;
  if (o.pleated) {
    for (let i = 1; i < 12; i++) {
      const xt = 420 + (360 / 12) * i, xb = 270 + (660 / 12) * i;
      post += line(`M${xt},272 L${xb},${1265 + Math.sin(i) * 6}`, o.d, 3, 0.35);
    }
  } else {
    for (let x = 430; x < 780; x += 24) post += line(`M${x},214 L${x + 2},268`, o.d, 2, 0.25);
    post += line('M520,320 C540,600 500,900 470,1270', '#ffffff', 22, 0.14) + line('M690,320 C700,600 730,900 760,1270', '#ffffff', 14, 0.1);
    post += line('M600,300 C610,700 600,1000 610,1280', '#000000', 14, 0.05);
  }
  return { pre: '', shapes: [body], post };
}

function dress(o) {
  let body, post = '', pre = '';
  if (o.shirtDress) {
    body = 'M440,225 C500,250 700,250 760,225 L900,285 C950,320 980,370 990,430 L890,470 L860,430 L850,700 C860,900 900,1100 930,1340 C740,1370 460,1370 270,1340 C300,1100 340,900 350,700 L340,430 L310,470 L210,430 C220,370 250,320 300,285 Z';
    if (o.view === 'front') {
      pre = `<path d="M450,220 C500,190 700,190 750,220 L700,300 L500,300 Z" fill="${mix(o.c, '#000000', 0.3)}"/>`;
      post += `<path d="M450,222 L600,300 L535,400 L420,300 Z" fill="${mix(o.c, '#000000', 0.1)}"/><path d="M750,222 L600,300 L665,400 L780,300 Z" fill="${mix(o.c, '#000000', 0.1)}"/>`;
      post += line('M600,300 L600,1360', o.d, 2, 0.35);
      for (let y = 360; y < 1300; y += 120) post += `<circle cx="600" cy="${y}" r="9" fill="${mix(o.c, '#ffffff', 0.5)}"/>`;
    }
    post += `<path d="M345,690 L855,690 L857,740 L343,740 Z" fill="${mix(o.c, '#000000', 0.12)}"/>`;
    post += `<path d="M640,740 C660,820 650,900 630,960 M670,740 C700,820 710,880 720,950" stroke="${mix(o.c, '#000000', 0.12)}" stroke-width="22" fill="none" stroke-linecap="round"/>`;
  } else {
    body = 'M500,180 L520,180 L545,360 C580,390 620,390 655,360 L680,180 L700,180 L770,430 C780,520 750,580 730,640 C800,860 870,1080 920,1330 C720,1370 480,1370 280,1330 C330,1080 400,860 470,640 C450,580 420,520 430,430 Z';
    post += line('M545,360 C580,420 620,420 655,360', o.d, 3, 0.4);
    post += line('M520,380 C560,470 640,470 680,380', o.d, 2, 0.25);
    post += line('M560,700 C540,900 480,1100 420,1340', '#ffffff', 22, 0.14) + line('M660,700 C680,950 720,1150 760,1345', '#ffffff', 14, 0.1);
    post += line('M610,660 C620,900 600,1100 610,1350', '#000000', 16, 0.06);
    post += line('M470,640 C560,665 640,665 730,640', o.d, 3, 0.3);
  }
  return { pre, shapes: [body], post };
}

function cap(o) {
  const crown = 'M330,820 C330,560 450,430 600,430 C750,430 870,560 870,820 Z';
  const brim = 'M318,800 C440,850 760,850 882,800 C905,860 870,960 760,1000 C660,1030 540,1030 440,1000 C330,960 295,860 318,800 Z';
  let post = '';
  post += line('M600,432 C520,520 470,650 455,820', o.d, 3, 0.4) + line('M600,432 C680,520 730,650 745,820', o.d, 3, 0.4) + line('M600,432 L600,820', o.d, 3, 0.4);
  post += `<circle cx="600" cy="432" r="16" fill="${mix(o.c, '#000000', 0.15)}"/>`;
  post += `<circle cx="470" cy="600" r="6" fill="${mix(o.c, '#000000', 0.3)}"/><circle cx="730" cy="600" r="6" fill="${mix(o.c, '#000000', 0.3)}"/>`;
  post += `<path d="M318,802 C440,852 760,852 882,802" fill="none" stroke="${mix(o.c, '#000000', 0.3)}" stroke-width="10"/>`;
  for (let i = 0; i < 4; i++) post += stitch(`M${345 + i * 22},${860 + i * 30} C${470},${905 + i * 28} ${730},${905 + i * 28} ${855 - i * 22},${860 + i * 30}`, o.d, 2);
  if (o.accent) post += palm(600, 600, 1.6, o.accent);
  return { pre: '', shapes: [crown, brim], post };
}

export const BUILDERS = { tshirt, top, sweatshirt, hoodie, shirt, jacket, jeans, trousers, joggers, skirt, dress, cap };

export function optionsFor(product, colourHex, view) {
  const n = product.name.toLowerCase();
  const light = luminance(colourHex) > 0.55;
  return {
    c: colourHex,
    d: light ? mix(colourHex, '#000000', 0.45) : mix(colourHex, '#ffffff', 0.45),
    view,
    accent: product.accent || (n.includes('palm') ? '#c9a45c' : null),
    emblemCentre: n.includes('palm') && !n.includes('cap'),
    wordmark: n.includes('logo'),
    zip: n.includes('zip') && !n.includes('half'),
    halfZip: n.includes('half-zip'),
    wide: n.includes('wide') || n.includes('relaxed'),
    shorts: n.includes('shorts'),
    pleat: n.includes('pleat'),
    cargo: n.includes('cargo'),
    pleated: n.includes('pleated'),
    cami: n.includes('camisole'),
    camp: n.includes('resort'),
    concealed: n.includes('silk'),
    check: n.includes('check') ? mix(colourHex, '#000000', 0.5) : null,
    blazer: n.includes('blazer'),
    bomber: n.includes('bomber'),
    puffer: n.includes('puffer'),
    trucker: n.includes('trucker') || (n.includes('denim') && n.includes('jacket')),
    shirtDress: n.includes('shirt dress'),
  };
}

// Full garment group: drop shadow, fill, fabric shading, texture, details.
export function garmentSvg(type, o, id) {
  const g = BUILDERS[type](o);
  const shapes = g.shapes.map((d) => `<path d="${d}"/>`).join('');
  const light = luminance(o.c) > 0.55;
  return `
  <defs>
    <clipPath id="clip-${id}">${shapes}</clipPath>
    <linearGradient id="shadeX-${id}" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity="${light ? 0.12 : 0.22}"/>
      <stop offset="0.35" stop-color="#fff" stop-opacity="${light ? 0.08 : 0.1}"/>
      <stop offset="0.6" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="${light ? 0.14 : 0.25}"/>
    </linearGradient>
    <linearGradient id="shadeY-${id}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="${light ? 0.12 : 0.14}"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="${light ? 0.1 : 0.2}"/>
    </linearGradient>
    <filter id="blur-${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
    <filter id="noise-${id}" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${g.denim ? '0.55 1.6' : '0.9'}" numOctaves="2" seed="7" result="n"/>
      <feColorMatrix type="matrix" values="0 0 0 0 ${light ? 0 : 1}  0 0 0 0 ${light ? 0 : 1}  0 0 0 0 ${light ? 0 : 1}  0 0 0 ${g.denim ? 0.55 : 0.32} 0"/>
    </filter>
  </defs>
  <g transform="translate(0 26)" opacity="0.32" filter="url(#blur-${id})">${g.shapes.map((d) => `<path d="${d}" fill="#2b241b"/>`).join('')}</g>
  ${g.pre}
  <g>${g.shapes.map((d) => `<path d="${d}" fill="${o.c}"/>`).join('')}</g>
  <g clip-path="url(#clip-${id})">
    ${g.pattern || ''}
    <rect x="0" y="0" width="1200" height="1500" filter="url(#noise-${id})" opacity="${g.denim ? 0.5 : 0.35}"/>
    ${g.post}
    <rect x="0" y="0" width="1200" height="1500" fill="url(#shadeX-${id})"/>
    <rect x="0" y="0" width="1200" height="1500" fill="url(#shadeY-${id})"/>
  </g>
  ${g.shapes.map((d) => `<path d="${d}" fill="none" stroke="${mix(o.c, '#000000', 0.3)}" stroke-width="2" opacity="0.5"/>`).join('')}`;
}
