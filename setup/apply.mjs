#!/usr/bin/env node
// Applies church.config.json to every app in this kit.
//
//   node setup/apply.mjs            apply the settings
//   node setup/apply.mjs --check    only check church.config.json for mistakes
//
// Safe to run again and again: each run starts from what the last run applied
// (remembered in setup/applied.json), so changing a color or a name later just works.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const read = f => fs.readFileSync(P(f), 'utf8');
const write = (f, s) => { fs.writeFileSync(P(f), s); changed.push(f); };
const changed = [];
const problems = [];
const warn = m => problems.push(m);

const cfg = JSON.parse(read('church.config.json'));
const church = cfg.church || {};
const app = cfg.app || {};
const kids = cfg.kids || { enabled: false, rooms: [] };
const areas = Array.isArray(cfg.areas) ? cfg.areas : [];

/* ---------------- check the settings ---------------- */
const idOk = s => typeof s === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(s);
const RESERVED = ['pastor', 'coordinator', 'kidsdesk', 'config'];
if (!church.name) warn('church.name is empty.');
if (!/^#[0-9a-f]{6}$/i.test((cfg.colors || {}).accent || '')) warn('colors.accent must look like #3a8fd6.');
if (!/^#[0-9a-f]{6}$/i.test((cfg.colors || {}).dark || '')) warn('colors.dark must look like #1c2a39.');
if (!areas.length) warn('areas is empty: add at least one team.');
const areaIds = new Set(), posIds = new Set();
for (const a of areas) {
  if (!idOk(a.id)) warn(`Team id "${a.id}" must be lowercase letters, numbers or dashes (like "front-desk").`);
  if (RESERVED.includes(a.id)) warn(`Team id "${a.id}" is reserved. Pick another id.`);
  if (areaIds.has(a.id)) warn(`Two teams use the id "${a.id}".`);
  areaIds.add(a.id);
  if (!Array.isArray(a.positions) || !a.positions.length) warn(`Team "${a.name}" has no positions.`);
  for (const p of a.positions || []) {
    if (!idOk(p.id)) warn(`Position id "${p.id}" in "${a.name}" must be lowercase letters, numbers or dashes.`);
    if (posIds.has(p.id)) warn(`Two positions use the id "${p.id}". Every position id must be different.`);
    posIds.add(p.id);
    if (p.time && !['before', 'brief', 'during', 'after'].includes(p.time)) warn(`Position "${p.name}": time must be before, brief, during or after.`);
  }
}
const rooms = kids.enabled ? (kids.rooms || []) : [];
if (kids.enabled) {
  if (!rooms.length) warn('kids.enabled is true but kids.rooms is empty.');
  for (const r of rooms) {
    const a = areas.find(x => x.id === r.id);
    if (!a) warn(`Kids room "${r.id}" needs a team in "areas" with the same id (its teachers are scheduled there, and that team's leader code runs the room).`);
    else if (!a.kids) warn(`Team "${a.id}" is a kids room, so give it  "kids": true  in areas.`);
  }
}
for (const a of areas) if (a.kids && !rooms.some(r => r.id === a.id) && kids.enabled) warn(`Team "${a.id}" has "kids": true but isn't in kids.rooms.`);

if (problems.length) {
  console.log('\nPlease fix these in church.config.json:\n');
  for (const p of problems) console.log('  - ' + p);
  console.log('');
  process.exit(1);
}
if (process.argv.includes('--check')) { console.log('church.config.json looks good.'); process.exit(0); }

/* ---------------- colors ---------------- */
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => rgb2hex(hex2rgb(a).map((v, i) => v + (hex2rgb(b)[i] - v) * t));
const lum = h => { const [r, g, b] = hex2rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// a darker accent that is readable on white (used for chord symbols and links)
function readableOnWhite(h) { let c = h; for (let t = 0; t < 1 && contrast(c, '#ffffff') < 4.6; t += 0.05) c = mix(h, '#000000', t); return c; }
function palette(accent, dark) {
  accent = accent.toLowerCase(); dark = dark.toLowerCase();
  const strong = readableOnWhite(accent);
  return {
    accent, dark,
    accentStrong: strong,                     // was #0878a0
    accentStrong2: mix(strong, '#000000', 0.05), // was #0a6d8f
    accentTint: mix(accent, '#ffffff', 0.88),  // was #e6f8fe
    accentTint2: mix(accent, '#ffffff', 0.9),  // was #e8f8fe
    accentTint3: mix(accent, '#ffffff', 0.86), // was #e3f6fd
    accentLine: mix(accent, '#ffffff', 0.65),  // was #b6e9fa
    accentOnDark: mix(accent, '#ffffff', 0.55),// was #9fdcf3
    dark2: mix(dark, '#ffffff', 0.08),         // was #173a50
    darkMuted: mix(dark, '#ffffff', 0.78)      // was #c6d6df
  };
}
const APPLIED = 'setup/applied.json';
const prev = fs.existsSync(P(APPLIED)) ? JSON.parse(read(APPLIED)) : null;
const next = palette(cfg.colors.accent, cfg.colors.dark);
if (!prev) { console.log('setup/applied.json is missing, so colors cannot be swapped. Restore it from the kit.'); process.exit(1); }
// Keys that are equal now would merge into one color on the next swap, so give each a tiny nudge.
const seen = new Set();
for (const k of Object.keys(next)) { let v = next[k]; while (seen.has(v)) v = mix(v, '#808080', 0.01); next[k] = v; seen.add(v); }

const COLOR_FILES = ['serve/public/index.html', 'serve/public/checkin.html', 'serve/public/fb.js', 'serve/public/checkin.js', 'serve/source/fb.js', 'serve/source/checkin.js', 'serve/Reminders.gs'];
function swapColors(s) {
  // two passes through placeholders so a new color can equal an old one of a different key
  const keys = Object.keys(next);
  keys.forEach((k, i) => { s = s.replace(new RegExp(prev.colors[k].replace('#', '#'), 'gi'), `@@C${i}@@`); });
  keys.forEach((k, i) => { s = s.split(`@@C${i}@@`).join(next[k]); });
  return s;
}

/* ---------------- serve: church.js ---------------- */
const CH = {
  name: church.name, short: church.short || church.name, website: church.website || '',
  appName: app.name || 'Serve', musicFolder: cfg.musicFolder || 'Worship Music',
  areas,
  kids: { enabled: !!kids.enabled, program: kids.program || 'Kids', rooms: rooms.map(r => ({ id: r.id, name: r.name, short: r.short || r.name })) }
};
write('serve/public/church.js', `// Made by setup/apply.mjs from church.config.json. Don't edit here: change church.config.json and run it again.\nwindow.CHURCH = ${JSON.stringify(CH, null, 2)};\n`);

/* ---------------- serve: config.js (Firebase) ---------------- */
const fb = cfg.firebase || {};
write('serve/public/config.js', `// Made by setup/apply.mjs from church.config.json (the "firebase" section).
window.KMS_CONFIG = {
  firebase: ${JSON.stringify({ apiKey: fb.apiKey || '', authDomain: fb.authDomain || '', projectId: fb.projectId || '', storageBucket: fb.storageBucket || '', messagingSenderId: fb.messagingSenderId || '', appId: fb.appId || '' }, null, 2).replace(/\n/g, '\n  ')},
  // Optional, for "Sync Google Drive": an OAuth client ID from Google Cloud (see CLAUDE.md, step 4).
  googleClientId: ${JSON.stringify(cfg.googleClientId || '')}
};
`);
if (fb.projectId) write('serve/.firebaserc', JSON.stringify({ projects: { default: fb.projectId } }, null, 2) + '\n');

/* ---------------- serve: html titles, colors, manifest ---------------- */
const appName = app.name || 'Serve';
const sq = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
for (const f of COLOR_FILES) {
  let s = swapColors(read(f));
  if (f === 'serve/public/index.html') {
    s = s.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(appName)}</title>`)
      .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*">/, `<meta name="apple-mobile-web-app-title" content="${escAttr(appName)}">`)
      .replace(/<div class="brand" title="[^"]*">/, `<div class="brand" title="${escAttr(appName)}">`)
      .replace(/<meta name="theme-color" content="[^"]*">/, `<meta name="theme-color" content="${next.dark}">`);
  }
  if (f === 'serve/public/checkin.html') {
    s = s.replace(/<title>[^<]*<\/title>/, `<title>${escAttr((kids.program || 'Kids') + ' Check-In')}</title>`)
      .replace(/<meta name="theme-color" content="[^"]*">/, `<meta name="theme-color" content="${next.dark}">`);
  }
  if (f === 'serve/Reminders.gs') {
    const block = `// @church-start  (setup/apply.mjs rewrites everything down to @church-end from church.config.json)
const CHURCH_ = ${JSON.stringify({ short: church.short || church.name, appName, accent: next.accent, dark: next.dark })};
const SERVE_DEFAULT_ = { areas: ${JSON.stringify(areas.map(a => ({ id: a.id, name: a.name, ...(a.kids ? { kids: true } : {}), positions: a.positions.map(p => ({ id: p.id, name: p.name })) })))} };
// @church-end`;
    s = s.replace(/\/\/ @church-start[\s\S]*?\/\/ @church-end/, () => block)
      .replace(/fromName:\s*'(?:[^'\\]|\\.)*',/, () => `fromName:   ${sq((cfg.reminders || {}).worshipFromName || 'Worship Team')},`)
      .replace(/serveFromName:\s*'(?:[^'\\]|\\.)*'/, () => `serveFromName: ${sq((cfg.reminders || {}).serveFromName || appName)}`);
  }
  write(f, s);
}
const man = JSON.parse(read('serve/public/manifest.webmanifest'));
Object.assign(man, { name: appName, short_name: appName.length > 12 ? (church.short || appName).slice(0, 12) : appName, background_color: next.dark, theme_color: next.dark, description: app.description || man.description });
write('serve/public/manifest.webmanifest', JSON.stringify(man, null, 1) + '\n');

/* ---------------- serve: offline cache version (so devices pick up the change) ---------------- */
write('serve/public/sw.js', read('serve/public/sw.js').replace(/const CACHE = 'kms-[^']*';/, `const CACHE = 'kms-kit-${Date.now().toString(36)}';`));

/* ---------------- serve: database rules (kids rooms) ---------------- */
const roomIds = rooms.length ? rooms.map(r => r.id) : ['kids'];
write('serve/firestore.rules', read('serve/firestore.rules').replace(/function kidsRooms\(\) \{ return \[[^\]]*\]; \}/, `function kidsRooms() { return ${JSON.stringify(roomIds).replace(/"/g, "'").replace(/,/g, ', ')}; }`));

/* ---------------- serve: label printer ---------------- */
const pr = kids.printer || {};
write('serve/print-agent/config.json', JSON.stringify({
  service_account: 'service-account.json',
  printer: pr.address || 'tcp://192.168.1.50',
  model: pr.model || 'QL-810W',
  label: pr.label || '62',
  title: kids.program || 'Kids',
  rooms: Object.fromEntries(rooms.map(r => [r.id, r.name]))
}, null, 2) + '\n');

/* ---------------- stage help, wiring map, receipts: names ---------------- */
const between = (s, tag, body) => s.replace(new RegExp(`(<!-- @${tag} -->)[\\s\\S]*?(<!-- /@${tag} -->)`, 'g'), (_, a, b) => a + body + b);
const htmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
for (const f of ['stage-help/index.html', 'stage-help/wiring.html']) {
  if (!fs.existsSync(P(f))) continue;
  write(f, between(read(f), 'church', htmlEsc(church.short || church.name)));
}
if (fs.existsSync(P('receipt-inbox/index.html'))) {
  const rc = cfg.receipts || {};
  let s = read('receipt-inbox/index.html');
  s = between(s, 'church', htmlEsc(church.name));
  s = between(s, 'accounting', htmlEsc(rc.accountingSoftware || 'your accounting software'));
  s = s.replace(/\/\* @church-start \*\/[\s\S]*?\/\* @church-end \*\//, () => `/* @church-start */ const CHURCH_NAME = ${JSON.stringify(church.name)}, ACCOUNTING = ${JSON.stringify(rc.accountingSoftware || 'your accounting software')}, START_FUNDS = ${JSON.stringify(rc.funds && rc.funds.length ? rc.funds : ['General Fund'])}; /* @church-end */`);
  write('receipt-inbox/index.html', s);
}

/* ---------------- logo -> app icons (optional) ---------------- */
async function icons() {
  if (!cfg.logo) return 'no logo set (using the plain cross icon)';
  const src = P(cfg.logo);
  if (!fs.existsSync(src)) return `logo file ${cfg.logo} not found, icons not changed`;
  let sharp;
  try { sharp = (await import('sharp')).default; } catch (e) { return 'to make icons from your logo, run  npm install  in the serve folder first, then run this again'; }
  const out = (n, size, pad, bg) => sharp(src).resize(Math.round(size * (1 - pad * 2)), Math.round(size * (1 - pad * 2)), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: Math.round(size * pad), bottom: Math.round(size * pad), left: Math.round(size * pad), right: Math.round(size * pad), background: bg || { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize(size, size).png().toFile(P('serve/public/assets', n));
  const [r, g, b] = hex2rgb(next.dark);
  await Promise.all([
    out('shield-32.png', 32, 0), out('shield-64.png', 64, 0), out('shield-180.png', 180, 0), out('shield-512.png', 512, 0),
    out('icon-192.png', 192, 0.08, { r, g, b, alpha: 1 }), out('icon-512.png', 512, 0.08, { r, g, b, alpha: 1 }),
    out('apple-touch-180.png', 180, 0.1, { r, g, b, alpha: 1 }), out('icon-maskable-512.png', 512, 0.2, { r, g, b, alpha: 1 })
  ]);
  changed.push('serve/public/assets/*.png');
  return 'icons made from ' + cfg.logo;
}
const iconNote = await icons();

write(APPLIED, JSON.stringify({ note: 'What setup/apply.mjs applied last. Leave this file alone.', colors: next }, null, 2) + '\n');

console.log(`\nApplied church.config.json for ${church.name}.`);
console.log('  ' + iconNote);
if (!fb.projectId) console.log('  Firebase isn\'t filled in yet (church.config.json "firebase"). The app won\'t connect until it is.');
console.log('\nNext: deploy with   cd serve   then   npx firebase-tools deploy\n');
