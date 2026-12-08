/**
 * Serve app — automatic reminders.
 *
 * Runs once a day in Google Apps Script (free) from the church's Google account.
 * A few days before each Sunday it emails:
 *   - everyone on the worship setlist: the songs, keys, song orders and notes;
 *   - everyone serving anywhere else (greeters, production, kids, ...): their jobs that
 *     day, who they serve with, and their own link with "I'll be there" / "Can't make it".
 * Nobody who said "Can't make it" gets one, and nobody gets the same reminder twice.
 *
 * Updating from the Music Stand version: copy your five values from the old CONFIG,
 * paste this whole file over the old one, put your values back, Save, and run setup again.
 *
 * Setup (about 10 minutes): see "Automatic reminders" in the setup guide.
 *   1. Fill in the five values below.
 *   2. Choose the function "setup" at the top and click Run. Allow the permissions.
 *   3. Choose "sendTest" and click Run: it emails YOU the next upcoming reminder.
 */
const CONFIG = {
  apiKey:     'PASTE-API-KEY',            // from config.js: the apiKey value
  projectId:  'PASTE-PROJECT-ID',         // from config.js: the projectId value
  teamCode:   '0000',                     // the 4-digit team code
  appUrl:     'https://PASTE-PROJECT-ID.web.app',
  daysBefore: 3,                          // 3 = Thursday for a Sunday service
  sendHour:   9,                          // around 9 am in this script's time zone
  fromName:   'Worship Team',            // sender name on worship reminders
  serveFromName: 'Serve',                // sender name on serving reminders
};

/* ---------- run these from the editor ---------- */

function setup() {
  checkConfig_();
  PropertiesService.getScriptProperties().deleteProperty('refreshToken');
  idToken_();   // signs in and joins the team with the team code
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(CONFIG.sendHour).create();
  Logger.log('All set. Reminders go out every day around ' + CONFIG.sendHour + ':00 for setlists ' + CONFIG.daysBefore + ' days ahead.');
}

function sendTest() {
  checkConfig_();
  const data = loadData_();
  const today = iso_(new Date());
  const meEmail = Session.getEffectiveUser().getEmail();
  const next = data.setlists.filter(s => s.date && s.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next) {
    const m = buildMessage_(next, data, null);
    MailApp.sendEmail({ to: meEmail, subject: '[TEST] ' + m.subject, htmlBody: m.html, body: m.text, name: CONFIG.fromName });
    Logger.log('Sent a worship test for "' + next.name + '" (' + next.date + ') to ' + meEmail);
  } else Logger.log('No upcoming setlists to test with.');
  const sv = serveByPerson_(data, null).filter(x => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (sv) {
    const m = buildServeMessage_(sv, data);
    MailApp.sendEmail({ to: meEmail, subject: '[TEST] ' + m.subject, htmlBody: m.html, body: m.text, name: CONFIG.serveFromName });
    Logger.log('Sent a Serve test (what ' + sv.person.name + ' will get for ' + sv.date + ') to ' + meEmail);
  } else Logger.log('No one is scheduled on the Serve page yet, so no Serve test.');
}

/* ---------- the daily job ---------- */

function sendReminders() {
  const data = loadData_();
  const target = iso_(new Date(Date.now() + CONFIG.daysBefore * 86400000));
  const props = PropertiesService.getScriptProperties();
  let sent = 0;
  data.setlists.filter(s => s.date === target).forEach(sl => {
    const team = (sl.team || []).filter(a => a && a.memberId && a.status !== 'no');
    const ids = Array.from(new Set(team.map(a => a.memberId)));
    ids.forEach(mid => {
      const m = data.team[mid];
      if (!m || !validEmail_(m.email)) return;
      const key = 'sent_' + sl.id + '_' + sl.date + '_' + mid;
      if (props.getProperty(key)) return;
      const msg = buildMessage_(sl, data, mid);
      MailApp.sendEmail({ to: m.email.trim(), subject: msg.subject, htmlBody: msg.html, body: msg.text, name: CONFIG.fromName });
      props.setProperty(key, String(Date.now()));
      sent++;
    });
  });
  // everyone serving outside worship
  serveByPerson_(data, target).forEach(x => {
    if (!validEmail_(x.person.email)) return;
    const key = 'serve_' + x.date + '_' + x.person.id;
    if (props.getProperty(key)) return;
    const msg = buildServeMessage_(x, data);
    MailApp.sendEmail({ to: x.person.email.trim(), subject: msg.subject, htmlBody: msg.html, body: msg.text, name: CONFIG.serveFromName });
    props.setProperty(key, String(Date.now()));
    sent++;
  });
  Logger.log('Reminders sent: ' + sent);
  return sent;
}

/* ---------- Serve ---------- */

// @church-start  (setup/apply.mjs rewrites everything down to @church-end from church.config.json)
const CHURCH_ = {"short":"Your Church","appName":"Serve","accent":"#3a8fd6","dark":"#1c2a39"};
const SERVE_DEFAULT_ = { areas: [{"id":"welcome","name":"Front of house","positions":[{"id":"greeter","name":"Greeter"},{"id":"announcements","name":"Announcements"},{"id":"offering","name":"Offering"}]},{"id":"production","name":"Production","positions":[{"id":"audio","name":"Audio board"},{"id":"computer","name":"Slides computer"}]},{"id":"safety","name":"Safety","positions":[{"id":"security","name":"Security"}]},{"id":"kids","name":"Kids","kids":true,"positions":[{"id":"kids-teacher","name":"Teacher"}]},{"id":"cleaning","name":"Cleaning team","positions":[{"id":"cleaning","name":"Cleaning"}]}] };
// @church-end

function serveAreas_(data) {
  const c = data.serve.filter(d => d.id === 'config')[0];
  return c && Array.isArray(c.areas) && c.areas.length ? c.areas : SERVE_DEFAULT_.areas;
}
function kub_(t) { return String(t || ''); }
function posLabel_(areas, pid) {
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i], p = (a.positions || []).filter(x => x.id === pid)[0];
    if (p) return kub_(a.kids ? a.name + ' ' + String(p.name).toLowerCase() : p.name);
  }
  return '';
}
// one entry per person per Sunday: [{date, person, jobs:[{area, label, status}], withYou:[names]}]
function serveByPerson_(data, onlyDate) {
  const areas = serveAreas_(data); const out = {};
  data.serve.forEach(d => {
    if (d.id === 'config' || !d.date || (onlyDate && d.date !== onlyDate)) return;
    const area = areas.filter(a => a.id === d.area)[0]; if (!area) return;
    const slots = (d.slots || []).filter(s => s && s.memberId && s.pos && s.status !== 'no');
    slots.forEach(s => {
      const person = data.team[s.memberId]; if (!person) return;
      const label = posLabel_(areas, s.pos); if (!label) return;
      const k = d.date + '|' + s.memberId;
      const x = out[k] || (out[k] = { date: d.date, person: person, jobs: [], withYou: [] });
      x.jobs.push({ area: kub_(area.name), label: label, status: s.status || 'pending' });
      slots.forEach(o => { const t = data.team[o.memberId]; if (o.memberId !== s.memberId && t && t.name && x.withYou.indexOf(t.name) < 0) x.withYou.push(t.name); });
    });
  });
  const res = Object.keys(out).map(k => out[k]);
  res.forEach(x => {
    x.worship = [];
    data.setlists.forEach(sl => { if (sl.date === x.date) (sl.team || []).forEach(a => { if (a && a.memberId === x.person.id && a.status !== 'no') x.worship.push(a.role || 'Worship'); }); });
  });
  return res;
}
function personalLink_(id) {
  return CONFIG.appUrl.replace(/\/+$/, '') + '/#me=' + encodeURIComponent(id) + '&t=' + CONFIG.teamCode;
}
function buildServeMessage_(x, data) {
  const d = new Date(x.date + 'T12:00:00');
  const longDate = Utilities.formatDate(d, Session.getScriptTimeZone(), 'EEEE, MMMM d');
  const shortDate = Utilities.formatDate(d, Session.getScriptTimeZone(), 'MMM d');
  const first = String(x.person.name || '').split(' ')[0];
  const jobs = x.jobs.map(j => j.label);
  const confirmed = x.jobs.every(j => j.status === 'yes');
  const link = personalLink_(x.person.id);
  const subject = 'Serving ' + shortDate + ': ' + jobs.join(', ');
  const ask = confirmed ? 'Thanks for confirming. See you Sunday!' : 'Please let us know if you can make it:';
  const allJobs = jobs.concat(x.worship || []);
  const dbl = allJobs.length > 1 ? 'Heads up: you are scheduled for ' + allJobs.length + ' jobs that day (' + allJobs.join(', ') + '). If that won’t work, tap “Can’t make it” for one of them or tell your leader.' : '';
  const text = ['Hi ' + first + '! You are serving at ' + CHURCH_.short + ' on ' + longDate + ': ' + jobs.join(', ') + '.', '']
    .concat(dbl ? [dbl, ''] : [])
    .concat(x.withYou.length ? ['Serving with you: ' + x.withYou.join(', '), ''] : [])
    .concat([ask, link, '', "If something comes up, tap “Can't make it” on that page so we can find someone. Thank you for serving!"]).join('\n');
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#1c2a39">' +
    '<div style="background:#1c2a39;color:#fff;padding:16px 20px;border-bottom:4px solid #3a8fd6"><div style="font-size:20px;font-weight:bold">You\'re serving Sunday</div><div style="color:#3a8fd6;font-size:14px">' + esc(longDate) + '</div></div>' +
    '<div style="padding:16px 20px"><p style="margin:0 0 12px">Hi ' + esc(first) + '! Here\'s what you\'re doing:</p>' +
    '<table style="border-collapse:collapse;width:100%;font-size:15px">' + x.jobs.map(j =>
      '<tr><td style="padding:7px 0;border-bottom:1px solid #e6edf1"><b>' + esc(j.label) + '</b> <span style="color:#808080;font-size:13px">' + esc(j.area) + '</span></td><td style="padding:7px 0;border-bottom:1px solid #e6edf1;text-align:right;font-size:13px;color:' + (j.status === 'yes' ? '#1f7a4a">✓ Confirmed' : '#8a6212">Waiting for your answer') + '</td></tr>').join('') + '</table>' +
    (dbl ? '<p style="font-size:14px;background:#fff3d6;border:1px solid #f3e1b0;border-radius:8px;padding:8px 10px;margin:14px 0 0;color:#7a4f00">⚠ ' + esc(dbl) + '</p>' : '') +
    (x.withYou.length ? '<p style="font-size:14px;color:#555;margin:14px 0 0"><b>Serving with you:</b> ' + esc(x.withYou.join(', ')) + '</p>' : '') +
    '<p style="margin:18px 0 8px">' + esc(ask) + '</p>' +
    '<a href="' + esc(link) + '" style="display:inline-block;background:#3a8fd6;color:#1c2a39;font-weight:bold;text-decoration:none;padding:10px 18px;border-radius:8px">' + (confirmed ? 'See my schedule' : "I'll be there / Can't make it") + '</a>' +
    '<p style="font-size:12.5px;color:#808080;margin:16px 0 0">This link is just for you. It opens your schedule in the ' + esc(CHURCH_.appName) + ' app; no install needed.</p>' +
    '</div></div>';
  return { subject, text, html };
}

/* ---------- message ---------- */

function buildMessage_(sl, data, memberId) {
  const d = new Date(sl.date + 'T12:00:00');
  const longDate = Utilities.formatDate(d, Session.getScriptTimeZone(), 'EEEE, MMMM d');
  const shortDate = Utilities.formatDate(d, Session.getScriptTimeZone(), 'MMM d');
  const me = memberId ? data.team[memberId] : null;
  const myRoles = memberId ? (sl.team || []).filter(a => a.memberId === memberId).map(a => a.role).filter(Boolean) : [];
  const status = memberId ? ((sl.team || []).filter(a => a.memberId === memberId).some(a => a.status === 'yes') ? 'yes' : 'pending') : '';
  const lines = [];
  (sl.items || []).forEach((it, i) => {
    if (it.type === 'item') { lines.push({ n: i + 1, title: it.title || 'Service item', sub: it.minutes ? it.minutes + ' min' : '', note: it.note || '', svc: true }); return; }
    const s = data.songs[it.songId]; if (!s) return;
    let key = it.key || s.key || '';
    if (!it.key && it.part && Array.isArray(s.parts)) { const p = s.parts.find(x => x && x.name === it.part); if (p && p.key) key = p.key; }
    lines.push({ n: i + 1, title: s.title + (it.part ? ' (' + it.part + ')' : ''), sub: key ? 'Key of ' + key : '', note: it.note || '', order: Array.isArray(it.arrangement) && it.arrangement.length ? orderText_(it.arrangement) : '' });
  });
  const serving = (sl.team || []).filter(a => a && a.status !== 'no').map(a => { const t = data.team[a.memberId]; return t && t.name ? t.name + (a.role ? ' (' + a.role + ')' : '') : null; }).filter(Boolean);
  const subject = (sl.name || 'Worship') + ' · ' + shortDate + ': songs and keys';
  const hi = me && me.name ? 'Hi ' + me.name.split(' ')[0] + '!' : 'Hi team!';
  const youre = myRoles.length ? " You're on " + myRoles.join(' and ') + '.' : '';
  const ask = status === 'yes' ? "Thanks for confirming. See you there!" : "Please open the app and tap “I'll be there” or “Can't make it”.";

  const text = [hi + ' Here is the plan for ' + (sl.name || 'this service') + ' on ' + longDate + '.' + youre, '']
    .concat(lines.map(l => l.n + '. ' + l.title + (l.sub ? ' — ' + l.sub : '') + (l.order ? ' (' + l.order + ')' : '') + (l.note ? ' · ' + l.note : '')))
    .concat(serving.length ? ['', 'Serving: ' + serving.join(', ')] : [])
    .concat(sl.notes ? ['', sl.notes] : [])
    .concat(['', ask, CONFIG.appUrl]).join('\n');

  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#1c2a39">' +
    '<div style="background:#1c2a39;color:#fff;padding:16px 20px;border-bottom:4px solid #3a8fd6"><div style="font-size:20px;font-weight:bold">' + esc(sl.name || 'Worship') + '</div><div style="color:#3a8fd6;font-size:14px">' + esc(longDate) + '</div></div>' +
    '<div style="padding:16px 20px"><p style="margin:0 0 12px">' + esc(hi) + esc(youre) + '</p>' +
    '<table style="border-collapse:collapse;width:100%;font-size:15px">' + lines.map(l =>
      '<tr><td style="padding:7px 8px 7px 0;color:#808080;vertical-align:top;width:22px">' + l.n + '</td><td style="padding:7px 0;border-bottom:1px solid #e6edf1">' +
      (l.svc ? '<i>' + esc(l.title) + '</i>' : '<b>' + esc(l.title) + '</b>') +
      (l.sub ? ' <span style="color:#0b8fb8;font-weight:bold">' + esc(l.sub) + '</span>' : '') +
      (l.order ? '<div style="color:#808080;font-size:13px">Order: ' + esc(l.order) + '</div>' : '') +
      (l.note ? '<div style="color:#5b4410;font-size:13px">Note: ' + esc(l.note) + '</div>' : '') + '</td></tr>').join('') + '</table>' +
    (serving.length ? '<p style="font-size:14px;color:#555;margin:14px 0 0"><b>Serving:</b> ' + esc(serving.join(', ')) + '</p>' : '') +
    (sl.notes ? '<p style="font-size:14px;margin:10px 0 0">' + esc(sl.notes) + '</p>' : '') +
    '<p style="margin:18px 0 6px">' + esc(ask) + '</p>' +
    '<a href="' + esc(CONFIG.appUrl) + '" style="display:inline-block;background:' + CHURCH_.accent + ';color:' + CHURCH_.dark + ';font-weight:bold;text-decoration:none;padding:10px 18px;border-radius:8px">Open ' + esc(CHURCH_.appName) + '</a>' +
    '</div></div>';
  return { subject, text, html };
}

function orderText_(arr) {
  const ab = { verse: 'V', chorus: 'C', bridge: 'B', 'pre-chorus': 'PC', prechorus: 'PC', intro: 'In', outro: 'Out', tag: 'T', instrumental: 'Inst', interlude: 'Int', ending: 'End', into: 'Into' };
  return arr.map(k => { const m = String(k).split('#'); const base = m[0].toLowerCase(); const n = m[1] || ''; const a = ab[base] || (base.charAt(0).toUpperCase() + base.slice(1)); return a + (n && n !== '1' ? n : (base === 'verse' ? n : '')); }).join(' ');
}

/* ---------- reading the app's data (Firestore REST) ---------- */

function loadData_() {
  const setlists = list_('setlists', ['name', 'date', 'items', 'team', 'notes']);
  const songsArr = list_('songs', ['title', 'key', 'parts']);
  const teamArr = list_('team', ['name', 'email']);
  const serve = list_('serve', ['date', 'area', 'slots', 'areas']);
  const songs = {}; songsArr.forEach(s => songs[s.id] = s);
  const team = {}; teamArr.forEach(t => team[t.id] = t);
  return { setlists, songs, team, serve };
}

function list_(col, fields) {
  const out = []; let page = '';
  const base = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.projectId + '/databases/(default)/documents/' + col + '?pageSize=300' + fields.map(f => '&mask.fieldPaths=' + encodeURIComponent(f)).join('');
  for (let i = 0; i < 50; i++) {
    const r = UrlFetchApp.fetch(base + (page ? '&pageToken=' + encodeURIComponent(page) : ''), { headers: { Authorization: 'Bearer ' + idToken_() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Reading ' + col + ' failed (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 300));
    const j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(d => { const o = decodeFields_(d.fields || {}); o.id = d.name.split('/').pop(); out.push(o); });
    page = j.nextPageToken; if (!page) break;
  }
  return out;
}

function decodeFields_(f) { const o = {}; Object.keys(f).forEach(k => o[k] = decodeValue_(f[k])); return o; }
function decodeValue_(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return decodeFields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue_);
  return null;
}

/* ---------- signing in as the "Reminder helper" member ---------- */

function idToken_() {
  if (idToken_.cached) return idToken_.cached;
  const props = PropertiesService.getScriptProperties();
  let refresh = props.getProperty('refreshToken');
  if (!refresh) {
    const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + CONFIG.apiKey, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ returnSecureToken: true }), muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Sign-in failed. Is Anonymous sign-in turned on, and is apiKey right? ' + r.getContentText().slice(0, 300));
    const j = JSON.parse(r.getContentText());
    const body = { fields: { code: { stringValue: String(CONFIG.teamCode) }, role: { stringValue: 'member' }, name: { stringValue: 'Reminder helper' }, joined: { integerValue: String(Date.now()) } } };
    const w = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + CONFIG.projectId + '/databases/(default)/documents/members/' + j.localId, { method: 'patch', contentType: 'application/json', payload: JSON.stringify(body), headers: { Authorization: 'Bearer ' + j.idToken }, muteHttpExceptions: true });
    if (w.getResponseCode() !== 200) throw new Error('Joining the team failed. Check the teamCode and projectId. ' + w.getContentText().slice(0, 300));
    props.setProperty('refreshToken', j.refreshToken);
    idToken_.cached = j.idToken;
    return j.idToken;
  }
  const r = UrlFetchApp.fetch('https://securetoken.googleapis.com/v1/token?key=' + CONFIG.apiKey, { method: 'post', contentType: 'application/x-www-form-urlencoded', payload: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { props.deleteProperty('refreshToken'); throw new Error('Sign-in expired. Run setup again. ' + r.getContentText().slice(0, 200)); }
  idToken_.cached = JSON.parse(r.getContentText()).id_token;
  return idToken_.cached;
}

/* ---------- helpers ---------- */

function iso_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function validEmail_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim()); }
function checkConfig_() {
  if (/PASTE/.test(CONFIG.apiKey + CONFIG.projectId + CONFIG.appUrl) || !/^\d{4}$/.test(String(CONFIG.teamCode)) || CONFIG.teamCode === '0000')
    throw new Error('Fill in apiKey, projectId, teamCode and appUrl at the top of the script first.');
}
