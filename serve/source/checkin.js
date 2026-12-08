// Kids Check-In — part of the Serve app.
// Two screens in one page:
//   parents   (checkin.html)            sign in with their email, check their kids in, see the pickup code
//   volunteer (checkin.html#volunteer)  room list, check-out with the pickup code, families, approvals, settings
// Parents use their own Firebase sign-in (a separate app instance named "parents"), so a parent who also
// serves never loses the the Serve app team sign-in on that device. The volunteer screen shares the
// the Serve app sign-in and needs the kids room leader or Pastor code.
import { initializeApp } from 'firebase/app';
import {
  getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged, signInAnonymously,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut
} from 'firebase/auth';
import {
  initializeFirestore, memoryLocalCache, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection,
  query, where, serverTimestamp, writeBatch
} from 'firebase/firestore';

const CFG = (window.KMS_CONFIG || {}).firebase || {};
const $ = s => document.querySelector(s);
const root = () => $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const prettyDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); };
const timeOf = t => { try { const d = t && t.toDate ? t.toDate() : (t ? new Date(t) : null); return d && !isNaN(d) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; } catch (e) { return ''; } };
const CODE_CHARS = 'ACDEFHJKMNPRTUVWXY34679';
const genCode = () => { const a = new Uint32Array(4); crypto.getRandomValues(a); return [...a].map(n => CODE_CHARS[n % CODE_CHARS.length]).join(''); };
// Rooms, names and the kids program come from church.js (made by setup/apply.mjs from church.config.json).
const CH = window.CHURCH || {};
const KIDS = (CH.kids && CH.kids.program) || 'Kids';            // e.g. "Grace Kids"
const CHURCH_SHORT = CH.short || CH.name || 'our church';
const APP = CH.appName || 'Serve';
const ROOM_LIST = (CH.kids && Array.isArray(CH.kids.rooms) && CH.kids.rooms.length) ? CH.kids.rooms : [{ id: 'kids', name: 'Kids', short: 'Kids' }];
const ROOMS = Object.fromEntries(ROOM_LIST.map(r => [r.id, r.name]));
const ROOM_IDS = ROOM_LIST.map(r => r.id);
const firstRoom = () => ROOM_IDS[0];
const roomOr = r => ROOM_IDS.includes(r) ? r : firstRoom();
const roomName = r => ROOMS[r] || r || 'Room?';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULT_SETTINGS = { days: [0], opens: '09:00', closes: '12:30' };
const toMin = hm => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const fmtHM = hm => { const [h, m] = String(hm).split(':').map(Number); const d = new Date(); d.setHours(h, m || 0, 0, 0); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
function windowState(st) {
  const s = { ...DEFAULT_SETTINGS, ...(st || {}) }; const now = new Date(); const mins = now.getHours() * 60 + now.getMinutes();
  if ((s.days || []).includes(now.getDay()) && mins >= toMin(s.opens) && mins < toMin(s.closes)) return { open: true, text: `Check-in is open until ${fmtHM(s.closes)}.` };
  const dayNames = (s.days || []).slice().sort().map(d => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]);
  return { open: false, text: `Check-in opens ${dayNames.join(' and ') || '(no days set)'} at ${fmtHM(s.opens)} and closes at ${fmtHM(s.closes)}.` };
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200); }
const errText = e => {
  const c = e && e.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'That email and password don\'t match. Check them, or use "Forgot password".';
  if (c.includes('email-already-in-use')) return 'That email already has an account. Choose "Sign in" instead.';
  if (c.includes('weak-password')) return 'Choose a password with at least 6 characters.';
  if (c.includes('invalid-email')) return 'That doesn\'t look like an email address.';
  if (c.includes('too-many-requests')) return 'Too many tries. Wait a few minutes and try again.';
  if (c.includes('permission-denied')) return 'That wasn\'t allowed. Refresh the page and try again.';
  if (c.includes('unavailable') || c.includes('network')) return 'No connection. Check Wi-Fi or data and try again.';
  return (e && e.message) || 'Something went wrong.';
};

// ---------- Firebase ----------
const vApp = initializeApp(CFG);                      // shared with the Serve app (team sign-in)
const pApp = initializeApp(CFG, 'parents');           // parents' own sign-in
const vAuth = getAuth(vApp);
const pAuth = initializeAuth(pApp, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const vfs = initializeFirestore(vApp, { localCache: memoryLocalCache() });
const pfs = initializeFirestore(pApp, { localCache: memoryLocalCache() });

const MODE = /volunteer/.test(location.hash) ? 'volunteer' : 'parent';
document.body.dataset.mode = MODE;

/* =====================================================================
   PARENTS
   ===================================================================== */
// #new (the QR code on the welcome sign): a family new to the church. Remembered so the page after the confirmation email still greets them as new.
const NEW_FAMILY = (() => { try { if (/new/.test(location.hash)) localStorage.setItem('kc-new', '1'); return localStorage.getItem('kc-new') === '1'; } catch (e) { return /new/.test(location.hash); } })();
const P = { user: null, family: null, fams: {}, missing: false, request: null, settings: null, checkins: {}, unsubs: [], tab: /new/.test(location.hash) ? 'create' : 'signin', busy: false, sel: null };
const stopP = () => { P.unsubs.forEach(u => { try { u(); } catch (e) {} }); P.unsubs = []; };

function startParents() {
  onAuthStateChanged(pAuth, async u => {
    stopP(); P.user = u; P.family = null; P.fams = {}; P.known = null; P.missing = false; P.request = null; P.checkins = {}; P.sel = null;
    if (!u) return renderParent();
    if (!u.emailVerified) return renderParent();
    try { await u.getIdToken(true); } catch (e) {}
    await loadFamily();
  });
}
// Listens live: when a leader connects this email (or adds a family), the phone updates without a refresh.
let famSubs = [];
async function loadFamily() {
  const email = (P.user.email || '').toLowerCase();
  renderParent('Loading your family…');
  P.unsubs.push(onSnapshot(doc(pfs, 'kidsSettings', 'main'), s => { P.settings = s.exists() ? s.data() : null; renderParent(); }, () => {}));
  P.unsubs.push(() => { famSubs.forEach(u => u()); famSubs = []; });
  P.unsubs.push(onSnapshot(doc(pfs, 'kidsEmails', email), async link => {
    famSubs.forEach(u => u()); famSubs = []; P.fams = {};
    const fids = link.exists() ? (link.data().fids || []) : [];
    if (!fids.length) {
      P.family = null; P.missing = true;
      const r = await getDoc(doc(pfs, 'kidsRequests', P.user.uid)).catch(() => null);
      P.request = r && r.exists() ? r.data() : null;
      subscribeKids(); return renderParent();
    }
    const seen = new Set();
    for (const fid of fids) famSubs.push(onSnapshot(doc(pfs, 'kidsFamilies', fid), s => {
      seen.add(fid); if (s.exists()) P.fams[fid] = { id: s.id, ...s.data() }; else delete P.fams[fid];
      const all = Object.values(P.fams);
      P.family = all.length ? { name: all.map(f => f.name).join(' & '), kids: all.flatMap(f => (f.kids || []).map(k => ({ ...k, fid: f.id }))) } : null;
      P.missing = !P.family && seen.size === fids.length;
      subscribeKids(); renderParent();
    }, () => { seen.add(fid); P.missing = !Object.keys(P.fams).length && seen.size === fids.length; renderParent(); }));
  }, e => { renderParent(); toast(errText(e)); }));
}
let kidSubs = [];
function subscribeKids() {
  kidSubs.forEach(u => u()); kidSubs = [];
  if (!P.family) return;
  const d = today();
  for (const k of P.family.kids || []) {
    kidSubs.push(onSnapshot(doc(pfs, 'kidsCheckins', `${d}_${k.id}`), s => { P.checkins[k.id] = s.exists() ? s.data() : null; renderParent(); }, () => {}));
  }
  P.unsubs.push(() => { kidSubs.forEach(u => u()); kidSubs = []; });
}

function header(sub) {
  return `<header class="top"><img src="assets/shield-64.png" alt="" width="40" height="40"><div><h1>${esc(KIDS)} Check-In</h1>${sub ? `<p>${sub}</p>` : ''}</div></header>`;
}
function renderParent(loading) {
  if (MODE !== 'parent') return;
  // don't wipe the family form while a parent is typing it
  if (!loading && P.missing && !P.request && P.user && P.user.emailVerified && document.getElementById('rform')) return;
  const u = P.user;
  let body = '';
  if (loading) body = `<div class="card center"><p class="muted">${esc(loading)}</p></div>`;
  else if (!u) body = signInCard();
  else if (!u.emailVerified) body = `<div class="card"><h2>Check your email</h2>
      <p>We sent a link to <b>${esc(u.email)}</b>. Tap it to confirm this is your email, then come back here.</p>
      <div class="row"><button class="btn primary" data-p="verified">I've confirmed it</button><button class="btn ghost" data-p="resend">Send the link again</button></div>
      <p class="hint">Can't find it? Look in your spam or promotions folder. The email comes from ${esc(CH.name || 'the church')}.</p>
      <button class="link" data-p="signout">Use a different email</button></div>`;
  else if (P.missing) body = requestCard();
  else if (!P.family) body = `<div class="card center"><p class="muted">Loading your family…</p></div>`;
  else body = familyCard();
  root().innerHTML = header(u && u.emailVerified ? esc(u.email) : 'Check your kids in from your phone') + body +
    `<footer class="foot">${u ? '<button class="link" data-p="signout">Sign out</button> · ' : ''}<a href="#volunteer" class="link">Volunteer screen</a></footer>`;
}
function signInCard() {
  const t = P.tab;
  return `<div class="card">
    <div class="seg"><button class="${t === 'signin' ? 'on' : ''}" data-p="tab" data-t="signin">Sign in</button><button class="${t === 'create' ? 'on' : ''}" data-p="tab" data-t="create">First time here</button></div>
    ${t === 'create' && NEW_FAMILY ? '<h2>Welcome to ' + esc(KIDS) + '!</h2><p>Make an account with your email. We\'ll send one email to confirm it, then ask a few things about your kids. Next time, you can check them in right from this phone.</p>' : t === 'create' ? '<p>Use the email address the church has for your family. We\'ll send you one email to confirm it, and after that this phone stays signed in.</p>' : '<p>Sign in once on this phone and it stays signed in for next Sunday.</p>'}
    <form id="pform" autocomplete="on">
      <label>Email<input type="email" name="email" autocomplete="email" required inputmode="email"></label>
      <label>${t === 'create' ? 'Choose a password' : 'Password'}<input type="password" name="pw" autocomplete="${t === 'create' ? 'new-password' : 'current-password'}" minlength="6" required></label>
      <label class="chk"><input type="checkbox" id="showpw"> Show password</label>
      <button class="btn primary wide" type="submit">${t === 'create' ? 'Create my sign-in' : 'Sign in'}</button>
    </form>
    ${t === 'signin' ? '<button class="link" data-p="forgot">Forgot password?</button>' : ''}</div>`;
}
function requestCard() {
  if (P.request) return `<div class="card"><h2>Request sent</h2><p>Thanks${P.request.name ? ', ' + esc(P.request.name.split(' ')[0]) : ''}! A ${esc(KIDS)} leader will connect <b>${esc(P.user.email)}</b> to your family. This usually happens before next Sunday.</p><p class="hint">Here today? A volunteer at the kids check-in desk can check your kids in for you.</p><button class="btn ghost" data-p="recheck">Check again</button></div>`;
  return `<div class="card">${NEW_FAMILY ? `<h2>Tell us about your family</h2>
    <p>We're glad you're here! A ${esc(KIDS)} leader will set up your family with <b>${esc(P.user.email)}</b>. You only do this once.</p>` : `<h2>We don't have this email yet</h2>
    <p><b>${esc(P.user.email)}</b> isn't connected to a family. Tell us who you are and a ${esc(KIDS)} leader will connect it. You only do this once.</p>`}
    <form id="rform"><label>Your name<input name="name" required autocomplete="name"></label>
    <label>Phone<input name="phone" type="tel" autocomplete="tel"></label>
    <h3>Your kids</h3><div id="rkids">${reqKidRow()}</div>
    <button type="button" class="btn ghost sm" data-p="addkid">+ Add another child</button>
    <button class="btn primary wide" type="submit">Send to the Kids team</button></form>
    <p class="hint">Here today? A volunteer at the kids check-in desk can check your kids in for you.</p></div>`;
}
function reqKidRow() {
  return `<fieldset class="kidrow rkid"><div class="grid">
    <label>First name<input name="kfirst" required maxlength="40" autocomplete="off"></label>
    <label>Last name<input name="klast" maxlength="40" autocomplete="off"></label>
    <label>Birthdate<input name="kbirth" type="date"></label></div>
    <label>Allergies or diet <small>(prints on their name label)</small><input name="klabel" maxlength="40" placeholder="e.g. Peanut allergy"></label>
    <label>Anything else we should know? <small>(optional, only leaders see it)</small><input name="kcare" maxlength="200"></label></fieldset>`;
}
function familyCard() {
  try { localStorage.removeItem('kc-new'); } catch (e) {}
  const f = P.family; const kids = f.kids || []; const ws = windowState(P.settings);
  const done = kids.filter(k => P.checkins[k.id]);
  const code = done.map(k => P.checkins[k.id].code).find(Boolean);
  if (!P.sel) { P.sel = new Set(); P.known = new Set(); }
  for (const k of kids) if (!P.known.has(k.id)) { P.known.add(k.id); if (!P.checkins[k.id]) P.sel.add(k.id); }
  const status = c => !c ? '' : c.out ? `<span class="chip ok">Picked up ${esc(timeOf(c.out.at))}</span>` : c.printed ? '<span class="chip ok">Checked in · label ready</span>' : '<span class="chip wait">Checked in · label printing</span>';
  const anyLeft = kids.some(k => !P.checkins[k.id]);
  return `${code ? `<div class="card codecard"><p>Your pickup code for today</p><div class="bigcode">${esc(code)}</div><p class="hint">Show this code when you pick up. Only someone with this code can take your kids home.</p></div>` : ''}
    <div class="card"><h2>${esc(f.name || 'Your family')}</h2><p class="muted">${esc(prettyDate(today()))}</p>
    <ul class="kids">${kids.map(k => { const c = P.checkins[k.id]; return `<li class="${c ? 'done' : ''}"><label>
        ${c ? '<span class="tick">✓</span>' : `<input type="checkbox" data-kid="${esc(k.id)}" ${P.sel.has(k.id) ? 'checked' : ''} ${ws.open ? '' : 'disabled'}>`}
        <span class="kname"><b>${esc(k.first)} ${esc(k.last)}</b><small>${esc(roomName(k.room))}${k.label ? ' · ' + esc(k.label) : ''}</small>${status(c)}</span></label></li>`; }).join('') || '<li class="muted">No kids on file yet. Ask a ' + esc(KIDS) + ' leader.</li>'}</ul>
    ${anyLeft ? (ws.open ? `<button class="btn primary wide" data-p="checkin" ${P.busy ? 'disabled' : ''}>${P.busy ? 'Checking in…' : 'Check in'}</button><p class="hint">Name labels print downstairs right away. They'll be waiting at the kids check-in desk when you drop off.</p>` : `<p class="closed">${esc(ws.text)}</p>`) : ''}
    </div><p class="hint center">Something wrong, like a missing child or a new allergy? Tell a ${esc(KIDS)} leader.</p>`;
}
async function parentCheckIn() {
  const f = P.family; const ids = [...(P.sel || [])].filter(id => !P.checkins[id]);
  if (!ids.length) return toast('Pick at least one child.');
  if (!windowState(P.settings).open) return renderParent();
  P.busy = true; renderParent();
  const d = today();
  const code = Object.values(P.checkins).filter(Boolean).map(c => c.code).find(Boolean) || genCode();
  try {
    const b = writeBatch(pfs);
    for (const id of ids) {
      const k = (f.kids || []).find(x => x.id === id); if (!k) continue; const fam = P.fams[k.fid];
      b.set(doc(pfs, 'kidsCheckins', `${d}_${id}`), { date: d, fid: fam.id, kidId: id, first: k.first || '', last: k.last || '', room: k.room || firstRoom(), label: k.label || '', code, emails: fam.emails, by: 'parent', printed: false, out: null, at: serverTimestamp() });
    }
    await b.commit(); P.sel = new Set(); toast('Checked in!');
  } catch (e) { toast(errText(e)); }
  P.busy = false; renderParent();
}

document.addEventListener('submit', async e => {
  if (MODE !== 'parent') return;
  const f = e.target; if (!['pform', 'rform'].includes(f.id)) return; e.preventDefault();
  const fd = Object.fromEntries(new FormData(f)); const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    if (f.id === 'pform') {
      const email = fd.email.trim().toLowerCase();
      if (P.tab === 'create') {
        const cred = await createUserWithEmailAndPassword(pAuth, email, fd.pw);
        await sendEmailVerification(cred.user, { url: location.origin + location.pathname });
        renderParent();
      } else await signInWithEmailAndPassword(pAuth, email, fd.pw);
    } else {
      const fam = fd.name.trim().split(/\s+/).slice(-1)[0] || '';
      const kidsList = [...f.querySelectorAll('.rkid')].map(r => { const g = n => (r.querySelector(`[name=${n}]`).value || '').trim(); return { first: g('kfirst'), last: g('klast') || fam, birthdate: g('kbirth'), label: g('klabel'), care: g('kcare') }; }).filter(k => k.first).slice(0, 10);
      if (!kidsList.length) { btn.disabled = false; return toast('Add at least one child.'); }
      const kids = kidsList.map(k => `${k.first} ${k.last}${k.birthdate ? ' (born ' + k.birthdate + ')' : ''}${k.label ? ', ' + k.label : ''}`).join('; ').slice(0, 490);
      await setDoc(doc(pfs, 'kidsRequests', P.user.uid), { email: (P.user.email || '').toLowerCase(), name: fd.name.trim(), phone: (fd.phone || '').trim(), kids, kidsList, at: serverTimestamp() });
      P.request = { name: fd.name }; renderParent();
    }
  } catch (err) { toast(errText(err)); btn.disabled = false; }
});
document.addEventListener('change', e => {
  if (MODE !== 'parent' || e.target.id !== 'showpw') return;
  const pw = document.querySelector('#pform [name=pw]'); if (pw) pw.type = e.target.checked ? 'text' : 'password';
});
document.addEventListener('change', e => {
  if (MODE !== 'parent') return; const c = e.target.closest('[data-kid]'); if (!c) return;
  c.checked ? P.sel.add(c.dataset.kid) : P.sel.delete(c.dataset.kid);
});
document.addEventListener('click', async e => {
  if (MODE !== 'parent') return;
  const b = e.target.closest('[data-p]'); if (!b) return;
  const a = b.dataset.p;
  if (a === 'tab') { P.tab = b.dataset.t; renderParent(); }
  else if (a === 'signout') { await signOut(pAuth); }
  else if (a === 'checkin') parentCheckIn();
  else if (a === 'addkid') { const box = document.getElementById('rkids'); if (box && box.children.length < 10) box.insertAdjacentHTML('beforeend', reqKidRow()); }
  else if (a === 'recheck') { stopP(); loadFamily(); }
  else if (a === 'resend') { try { await sendEmailVerification(P.user, { url: location.origin + location.pathname }); toast('Sent. Check your email.'); } catch (err) { toast(errText(err)); } }
  else if (a === 'verified') { try { await P.user.reload(); P.user = pAuth.currentUser; if (P.user.emailVerified) { await P.user.getIdToken(true); loadFamily(); } else toast('Not confirmed yet. Tap the link in the email first.'); } catch (err) { toast(errText(err)); } }
  else if (a === 'forgot') {
    const email = (($('#pform input[name=email]') || {}).value || '').trim();
    if (!email) return toast('Type your email first, then tap "Forgot password?".');
    try { await sendPasswordResetEmail(pAuth, email, { url: location.origin + location.pathname }); toast('We sent a reset link to ' + email); } catch (err) { toast(errText(err)); }
  }
});

/* =====================================================================
   VOLUNTEERS
   ===================================================================== */
const V = { uid: null, me: null, fams: new Map(), alerts: new Map(), checkins: new Map(), reqs: new Map(), settings: null, printer: null, tab: 'room', room: 'all', q: '', unsubs: [], date: today() };
const isKidsLeader = m => !!m && ((m.srole === 'coord' && m.sarea === 'pastor') || (m.srole === 'lead' && ROOM_IDS.includes(m.sarea)));
// the check-in station (teacher's computer): check in, check out, reprint, add visitors. No editing families, requests or hours.
const isStation = m => !!m && m.srole === 'lead' && m.sarea === 'kidsdesk';
const isStaff = m => isKidsLeader(m) || isStation(m);
const roleLabel = m => m.sarea === 'pastor' ? 'Pastor' : m.sarea === 'kidsdesk' ? 'Check-in station' : ROOMS[m.sarea] ? ROOMS[m.sarea] + ' leader' : KIDS + ' leader';

function startVolunteer() {
  onAuthStateChanged(vAuth, async u => {
    V.unsubs.forEach(x => x()); V.unsubs = [];
    if (!u) { try { await signInAnonymously(vAuth); } catch (e) { root().innerHTML = header('Volunteer screen') + `<div class="card"><p>${esc(errText(e))}</p></div>`; } return; }
    V.uid = u.uid;
    try { const s = await getDoc(doc(vfs, 'members', u.uid)); V.me = s.exists() ? s.data() : null; } catch (e) { V.me = null; }
    if (!isStaff(V.me)) return renderUnlock();
    listen();
  });
}
function renderUnlock(msg) {
  const m = V.me;
  root().innerHTML = header('Volunteer screen') + `<div class="card"><h2>Unlock this device</h2>
    <p>The volunteer screen shows kids' care notes and pickup codes, so it needs a code. Do this once per computer, tablet or phone.</p>
    ${m && m.srole && !isStaff(m) ? `<p class="warn">This device is set up as ${m.srole === 'coord' ? 'the coordinator' : 'the ' + esc(m.sarea) + ' leader'} in ${esc(APP)}. Unlocking Kids Check-In replaces that here.</p>` : ''}
    <form id="uform">${m ? '' : '<label>Team code<input name="team" inputmode="numeric" maxlength="4" required></label>'}
    <label>Who's unlocking<select name="role"><option value="kidsdesk">Check-in station (teacher)</option>${ROOM_LIST.map(r => `<option value="${esc(r.id)}">${esc(r.name)} leader</option>`).join('')}<option value="pastor">Pastor</option></select></label>
    <label>Code<input name="code" type="password" required autocomplete="off"></label>
    ${m ? '' : '<label>Your name<input name="name" required></label>'}
    ${msg ? `<p class="warn">${esc(msg)}</p>` : ''}
    <button class="btn primary wide" type="submit">Unlock</button></form></div>
    <footer class="foot"><a href="./checkin.html" class="link">Parent screen</a> · <a href="./" class="link">${esc(APP)}</a></footer>`;
}
document.addEventListener('submit', async e => {
  if (MODE !== 'volunteer' || e.target.id !== 'uform') return; e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target)); const cur = V.me || {};
  const d = { code: cur.code || (fd.team || '').trim(), role: cur.role || 'member', name: cur.name || (fd.name || '').trim(), joined: cur.joined || Date.now() };
  if (d.role === 'leader' && cur.lcode) d.lcode = cur.lcode;
  if (fd.role === 'pastor') Object.assign(d, { srole: 'coord', sarea: 'pastor', scode: fd.code.trim() });
  else Object.assign(d, { srole: 'lead', sarea: fd.role, scode: fd.code.trim() });
  try { await setDoc(doc(vfs, 'members', V.uid), d); V.me = d; listen(); }
  catch (err) { renderUnlock(cur.code || fd.team ? 'That code didn\'t work. Check the team code and the leader code.' : errText(err)); }
});

function listen() {
  V.date = today();
  const on = (ref, fn) => V.unsubs.push(onSnapshot(ref, fn, err => toast(errText(err))));
  const intoMap = (map, s) => { map.clear(); s.docs.forEach(d => map.set(d.id, { id: d.id, ...d.data() })); renderV(); };
  on(collection(vfs, 'kidsFamilies'), s => intoMap(V.fams, s));
  on(collection(vfs, 'kidsAlerts'), s => intoMap(V.alerts, s));
  on(collection(vfs, 'kidsRequests'), s => intoMap(V.reqs, s));
  on(query(collection(vfs, 'kidsCheckins'), where('date', '==', V.date)), s => intoMap(V.checkins, s));
  on(doc(vfs, 'kidsSettings', 'main'), s => { V.settings = s.exists() ? s.data() : null; renderV(); });
  on(doc(vfs, 'kidsSettings', 'printer'), s => { V.printer = s.exists() ? s.data() : null; renderV(); });
  renderV();
}
setInterval(() => { if (MODE === 'volunteer' && V.me && isStaff(V.me) && today() !== V.date) { V.unsubs.forEach(x => x()); V.unsubs = []; listen(); } }, 60000);

const alertFor = (fid, kidId) => ((V.alerts.get(fid) || {}).alerts || {})[kidId] || '';
const kidOf = c => { const f = V.fams.get(c.fid); return f && (f.kids || []).find(k => k.id === c.kidId) || {}; };
function printerPill() {
  const p = V.printer; const seen = p && p.seen && p.seen.toDate ? p.seen.toDate() : null;
  const fresh = seen && Date.now() - seen.getTime() < 3 * 60 * 1000;
  return `<span class="pill ${fresh ? (p.status === 'error' ? 'bad' : 'good') : 'bad'}" title="${esc(p && p.message || '')}">${fresh ? (p.status === 'error' ? 'Printer problem' : 'Printer ready') : 'Printer offline'}</span>`;
}
function renderV() {
  if (MODE !== 'volunteer' || !isStaff(V.me)) return;
  const reqN = V.reqs.size;
  const tabs = isKidsLeader(V.me) ? [['room', 'Room'], ['checkin', 'Check in'], ['families', 'Families'], ['requests', `Requests${reqN ? ` <b class="badge">${reqN}</b>` : ''}`], ['settings', 'Settings']]
    : [['room', 'Room'], ['checkin', 'Check in'], ['requests', `New families${reqN ? ` <b class="badge">${reqN}</b>` : ''}`], ['settings', 'Printer']];
  if (!tabs.some(([t]) => t === V.tab)) V.tab = 'room';
  let body = '';
  if (V.tab === 'room') body = roomView();
  else if (V.tab === 'checkin') body = deskView();
  else if (V.tab === 'families') body = familiesView();
  else if (V.tab === 'requests') body = requestsView();
  else body = settingsView();
  const keepFocus = document.activeElement && document.activeElement.id;
  root().innerHTML = header(`${esc(prettyDate(V.date))} · ${esc(roleLabel(V.me))} ${printerPill()}`) +
    `<nav class="tabs">${tabs.map(([t, l]) => `<button class="${V.tab === t ? 'on' : ''}" data-v="tab" data-t="${t}">${l}</button>`).join('')}</nav>` + body;
  if (keepFocus) { const el = document.getElementById(keepFocus); if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); } }
}
function roomView() {
  const all = [...V.checkins.values()].sort((a, b) => (a.room || '').localeCompare(b.room || '') || (a.first || '').localeCompare(b.first || ''));
  const list = all.filter(c => V.room === 'all' || c.room === V.room);
  const inRoom = r => all.filter(c => (r === 'all' || c.room === r) && !c.out).length;
  return `<div class="bar"><div class="seg">${[['all', 'All'], ...ROOM_LIST.map(r => [r.id, r.short || r.name])].map(([r, l]) => `<button class="${V.room === r ? 'on' : ''}" data-v="room" data-r="${r}">${l} <small>${inRoom(r)}</small></button>`).join('')}</div>
    <form id="codeform" class="codeentry"><input id="codein" name="code" value="${esc(V.code || '')}" placeholder="Code" maxlength="4" aria-label="Pickup code" autocomplete="off" autocapitalize="characters"><button class="btn primary">Check out</button></form></div>
    ${list.length ? `<ul class="vlist">${list.map(c => {
      const k = kidOf(c); const al = alertFor(c.fid, c.kidId);
      return `<li class="${c.out ? 'gone' : ''}">
        ${al ? `<div class="alert">PICKUP ALERT: ${esc(al)}</div>` : ''}
        <div class="vrow"><div><b class="vname">${esc(c.first)} ${esc(c.last)}</b> <span class="rm r${ROOM_IDS.indexOf(c.room)}">${esc(roomName(c.room))}</span>
          ${c.label ? `<div class="lab">${esc(c.label)}</div>` : ''}${k.care ? `<div class="care">${esc(k.care)}</div>` : ''}
          <div class="meta">${timeOf(c.at) ? 'In ' + esc(timeOf(c.at)) : 'Just checked in'}${c.by === 'volunteer' ? ' at the desk' : ' by phone'} · ${c.printed ? 'label printed' : '<b class="amber">label not printed yet</b>'}${c.out ? ` · <b>picked up ${esc(timeOf(c.out.at))}</b>${c.out.how === 'override' ? ' (no code, leader released)' : ''}` : ''}</div></div>
          <div class="vact">${c.out ? '' : `<button class="btn primary sm" data-v="out" data-id="${esc(c.id)}">Check out</button>`}<button class="btn ghost sm" data-v="reprint" data-id="${esc(c.id)}">Reprint</button>${c.out ? '' : `<button class="btn ghost sm" data-v="undo" data-id="${esc(c.id)}">Undo</button>`}</div></div></li>`; }).join('')}</ul>`
      : `<div class="card center"><p class="muted">No one checked in ${V.room === 'all' ? '' : 'to ' + esc(roomName(V.room)) + ' '}yet today.</p></div>`}`;
}
function deskView() {
  const q = V.q.trim().toLowerCase();
  const fams = [...V.fams.values()].filter(f => !q || [f.name, ...(f.parents || []), ...(f.kids || []).map(k => k.first + ' ' + k.last)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return `<div class="bar"><input id="deskq" class="search" placeholder="Search a child, parent or family" value="${esc(V.q)}"><button class="btn ghost" data-v="newfam">${isKidsLeader(V.me) ? '+ New family' : '+ Visitor family'}</button></div>
    <ul class="flist">${fams.map(f => { const n = (f.kids || []).filter(k => V.checkins.has(`${V.date}_${k.id}`)).length;
      return `<li><button data-v="deskfam" data-id="${esc(f.id)}"><b>${esc(f.name)}</b><span>${(f.kids || []).map(k => esc(k.first)).join(', ') || 'No kids yet'}</span>${n ? `<em>${n} in</em>` : ''}</button></li>`; }).join('') || '<li class="muted">No family matches.</li>'}</ul>`;
}
function familiesView() {
  const fams = [...V.fams.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const noEmail = fams.filter(f => !(f.emails || []).length).length;
  return `<div class="bar"><span class="muted">${fams.length} families · ${fams.reduce((n, f) => n + (f.kids || []).length, 0)} kids${noEmail ? ` · ${noEmail} without an email` : ''}</span>
    <span><label class="btn ghost">Import roster CSV<input type="file" id="importfile" accept=".csv,text/csv" hidden></label> <button class="btn ghost" data-v="newfam">+ New family</button></span></div>
    <ul class="flist">${fams.map(f => `<li><button data-v="editfam" data-id="${esc(f.id)}"><b>${esc(f.name)}</b><span>${(f.kids || []).map(k => esc(k.first)).join(', ')}</span>${(f.emails || []).length ? '' : '<em class="amber">no email</em>'}${Object.keys((V.alerts.get(f.id) || {}).alerts || {}).length ? '<em class="red">pickup alert</em>' : ''}</button></li>`).join('') || '<li class="muted">No families yet. Import the roster CSV to start.</li>'}</ul>`;
}
function requestsView() {
  const reqs = [...V.reqs.values()].sort((a, b) => ((a.at && a.at.seconds) || 0) - ((b.at && b.at.seconds) || 0));
  const opts = [...V.fams.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))).map(f => `<option value="${esc(f.id)}">${esc(f.name)} (${(f.kids || []).map(k => esc(k.first)).join(', ')})</option>`).join('');
  return reqs.length ? `<ul class="vlist">${reqs.map(r => `<li><div class="vrow"><div><b>${esc(r.name)}</b> <span class="muted">${esc(r.email)}${r.phone ? ' · ' + esc(r.phone) : ''}</span><div class="care">Kids: ${esc(r.kids)}</div></div></div>
      <div class="row">${isKidsLeader(V.me) ? `<select data-req="${esc(r.id)}"><option value="">Connect to which family?</option>${opts}</select>
      <button class="btn primary sm" data-v="approve" data-id="${esc(r.id)}">Connect</button>` : ''}<button class="btn ${isKidsLeader(V.me) ? 'ghost' : 'primary'} sm" data-v="newfromreq" data-id="${esc(r.id)}">${isKidsLeader(V.me) ? 'New family' : 'Review &amp; approve'}</button><button class="btn ghost sm" data-v="dismiss" data-id="${esc(r.id)}">Dismiss</button></div>
      <p class="hint">${isKidsLeader(V.me) ? 'Only connect an email when you\'re sure it\'s that family\'s parent. It lets them check in and see their kids\' pickup code.' : 'For a family new to ' + esc(CHURCH_SHORT) + '. If they already have kids here under another email, leave it for a Kids leader to connect.'}</p></li>`).join('')}</ul>`
    : '<div class="card center"><p class="muted">No requests waiting.</p></div>';
}
function settingsView() {
  const s = { ...DEFAULT_SETTINGS, ...(V.settings || {}) }; const p = V.printer;
  const days = s.days.map(i => DAYS[i]).join(', ') || 'no days';
  return (isKidsLeader(V.me) ? `<div class="card"><h2>When parents can check in</h2><form id="setform">
    <div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="d${i}" ${s.days.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div>
    <div class="row"><label>Opens<input type="time" name="opens" value="${esc(s.opens)}"></label><label>Closes<input type="time" name="closes" value="${esc(s.closes)}"></label></div>
    <button class="btn primary">Save</button></form><p class="hint">The volunteer desk can check kids in any time. These hours only limit parents' phones.</p></div>`
    : `<div class="card"><h2>When parents can check in</h2><p>${esc(days)}, ${esc(s.opens)} to ${esc(s.closes)}.</p><p class="hint">You can check kids in at this desk any time. A Kids leader or the pastor can change these hours.</p></div>`) +
    `<div class="card"><h2>Label printer</h2><p>${printerPill()} ${p && p.seen && p.seen.toDate ? 'Last heard from ' + esc(p.seen.toDate().toLocaleString()) : 'The print program on the downstairs computer hasn\'t connected yet.'}</p>
    ${p && p.message ? `<p class="hint">${esc(p.message)}</p>` : ''}<button class="btn ghost" data-v="testprint">Print a test label</button></div>
    <div class="card"><h2>This device</h2><p>Unlocked as <b>${esc(roleLabel(V.me))}</b>${V.me.name ? ' (' + esc(V.me.name) + ')' : ''}.</p><button class="btn ghost" data-v="lock">Lock this device</button> <a class="btn ghost" href="./">Open the Serve app</a></div>`;
}

// ---------- modals ----------
function modal(html) { closeModal(); const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal'; m.innerHTML = `<div class="mbox">${html}</div>`; document.body.appendChild(m); return m; }
function closeModal() { const m = $('#modal'); if (m) m.remove(); }
function checkoutModal(ids, typed) {
  const cs = ids.map(id => V.checkins.get(id)).filter(c => c && !c.out); if (!cs.length) return;
  const code = cs[0].code; const alerts = cs.map(c => alertFor(c.fid, c.kidId)).filter(Boolean);
  const m = modal(`<h2>Check out ${cs.map(c => esc(c.first)).join(' & ')}</h2>
    ${alerts.map(a => `<div class="alert">PICKUP ALERT: ${esc(a)}</div>`).join('')}
    ${typed ? `<p class="ok">Code <b>${esc(typed)}</b> matches.</p>` : `<label>Pickup code from the parent's phone or tag<input id="cocode" maxlength="4" autocomplete="off" autocapitalize="characters" class="codebox"></label>`}
    ${alerts.length ? '<label class="chk"><input type="checkbox" id="coalert"> I checked the pickup alert with the adult in front of me</label>' : ''}
    <div class="row"><button class="btn primary" id="codo">Check out</button><button class="btn ghost" id="cocancel">Cancel</button></div>
    <details><summary>No code?</summary><p class="hint">First ask the parent to open their check-in page or find their tag. Only release a child without the code when you know this adult is the parent. It's noted on the record.</p><button class="btn danger sm" id="cooverride">Release without code</button></details>`);
  const finish = async how => {
    if (alerts.length && !$('#coalert').checked) return toast('Check the pickup alert first.');
    try { const b = writeBatch(vfs); cs.forEach(c => b.update(doc(vfs, 'kidsCheckins', c.id), { out: { at: serverTimestamp(), by: V.me.name || roleLabel(V.me), how } })); await b.commit(); closeModal(); toast(`${cs.map(c => c.first).join(' & ')} checked out`); }
    catch (e) { toast(errText(e)); }
  };
  m.querySelector('#cocancel').onclick = closeModal;
  m.querySelector('#codo').onclick = () => { if (!typed) { const v = ($('#cocode').value || '').trim().toUpperCase(); if (v !== code) return toast('That code doesn\'t match. Ask to see the code again.'); } finish('code'); };
  const ov = m.querySelector('#cooverride'); if (ov) ov.onclick = () => { if (confirm('Release without the pickup code?')) finish('override'); };
  const ci = m.querySelector('#cocode'); if (ci) ci.focus();
}
function deskModal(fid) {
  const f = V.fams.get(fid); if (!f) return; const d = V.date;
  const kids = f.kids || [];
  const existing = kids.map(k => V.checkins.get(`${d}_${k.id}`)).filter(Boolean);
  const m = modal(`<h2>${esc(f.name)}</h2><p class="muted">${esc((f.parents || []).join(', '))}</p>
    <ul class="kids">${kids.map(k => { const c = V.checkins.get(`${d}_${k.id}`); const al = alertFor(f.id, k.id);
      return `<li class="${c ? 'done' : ''}"><label>${c ? '<span class="tick">✓</span>' : `<input type="checkbox" data-dk="${esc(k.id)}" checked>`}<span class="kname"><b>${esc(k.first)} ${esc(k.last)}</b><small>${esc(roomName(k.room))}${k.label ? ' · ' + esc(k.label) : ''}</small>${al ? `<span class="chip bad">Pickup alert</span>` : ''}${c ? `<span class="chip ok">In · code ${esc(c.code)}</span>` : ''}</span></label></li>`; }).join('')}</ul>
    ${existing.length === kids.length && kids.length ? '<p class="ok">Everyone in this family is already checked in.</p>' : ''}
    <label class="chk"><input type="checkbox" id="dktag" ${existing.length === kids.length && kids.length ? '' : 'checked'}> Print a pickup tag for the parent${existing.length ? ' (same code as earlier today)' : ''}</label>
    <div class="row"><button class="btn primary" id="dkgo">${existing.length === kids.length && kids.length ? 'Print pickup tag' : 'Check in'}</button>${isKidsLeader(V.me) ? '<button class="btn ghost" id="dkedit">Edit family</button>' : ''}<button class="btn ghost" id="dkx">Close</button></div>`);
  m.querySelector('#dkx').onclick = closeModal;
  const ed = m.querySelector('#dkedit'); if (ed) ed.onclick = () => famModal(fid);
  m.querySelector('#dkgo').onclick = async () => {
    const ids = [...m.querySelectorAll('[data-dk]')].filter(x => x.checked).map(x => x.dataset.dk);
    if (!ids.length && !(existing.length && $('#dktag').checked)) return toast(existing.length ? 'Already checked in. Check "Print a pickup tag" to print another tag.' : 'Pick at least one child.');
    const code = (existing[0] && existing[0].code) || genCode();
    try {
      const b = writeBatch(vfs);
      for (const id of ids) { const k = kids.find(x => x.id === id); b.set(doc(vfs, 'kidsCheckins', `${d}_${id}`), { date: d, fid: f.id, kidId: id, first: k.first || '', last: k.last || '', room: k.room || firstRoom(), label: k.label || '', code, emails: f.emails || [], by: 'volunteer', printed: false, out: null, at: serverTimestamp() }); }
      if ($('#dktag').checked) b.set(doc(collection(vfs, 'kidsPrint')), { type: 'parent', date: d, code, family: f.name || '', names: kids.filter(k => ids.includes(k.id) || V.checkins.has(`${d}_${k.id}`)).map(k => k.first), done: false, at: serverTimestamp() });
      await b.commit(); closeModal(); toast(ids.length ? `Checked in · code ${code}` : `Printing pickup tag · code ${code}`);
    } catch (e) { toast(errText(e)); }
  };
}
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// "Ava (6), Liam (3, peanut allergy)" -> kid rows to check over (names and notes only; the leader fixes the rest)
function kidsFromText(text, last) {
  const parts = []; let depth = 0, cur = '';
  for (const ch of String(text || '')) { if (ch === '(') depth++; if (ch === ')') depth = Math.max(0, depth - 1); if (depth === 0 && /[,;\n&]/.test(ch)) { parts.push(cur); cur = ''; } else { cur += ch; if (depth === 0 && / and $/i.test(cur)) { parts.push(cur.slice(0, -5)); cur = ''; } } }
  parts.push(cur);
  const age = /^\d+\s*(yrs?|years?|y\/?o|months?|mos?)?\.?\s*(old)?$/i;
  return parts.map(x => x.replace(/^\s*and\s+/i, '').trim()).filter(Boolean).slice(0, 10).map(x => {
    const m = x.match(/^([^(]*?)\s*(?:\(([^)]*)\))?\s*$/) || [];
    const words = (m[1] || x).replace(/[-–:,]?\s*(age[ds]?\s*)?\d+\s*(yrs?|years?|y\/?o|months?|mos?)?\.?\s*(old)?\s*$/i, '').trim().split(/\s+/).filter(Boolean);
    const note = (m[2] || '').split(',').map(t => t.trim()).filter(t => t && !age.test(t)).join(', ');
    return { id: newId('k'), first: words[0] || '', last: words.length > 1 ? words.slice(1).join(' ') : last, room: firstRoom(), label: note.slice(0, 40) };
  }).filter(k => k.first);
}
function famModal(fid, preset) {
  const f = fid ? V.fams.get(fid) : { id: newId('f'), name: '', parents: [], emails: [], kids: [], ...(preset || {}) };
  const al = fid ? ((V.alerts.get(fid) || {}).alerts || {}) : {};
  const kidRow = k => `<fieldset class="kidrow" data-id="${esc(k.id)}"><div class="grid">
      <label>First<input name="first" value="${esc(k.first)}"></label><label>Last<input name="last" value="${esc(k.last)}"></label>
      <label>Birthdate<input type="date" name="birthdate" value="${esc(k.birthdate || '')}"></label>
      <label>Room<select name="room">${Object.entries(ROOMS).map(([v, l]) => `<option value="${v}" ${k.room === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label>Label note <small>(prints on the sticker: allergies, diet)</small><input name="label" maxlength="40" value="${esc(k.label || '')}"></label>
      <label>Care note <small>(volunteer screen only)</small><input name="care" value="${esc(k.care || '')}"></label>
      ${isKidsLeader(V.me) ? `<label>Pickup alert <small>(custody or who may not pick up; never printed)</small><input name="alert" value="${esc(al[k.id] || '')}"></label>` : ''}
      <button type="button" class="link red" data-rmkid>Remove ${esc(k.first || 'child')}</button></fieldset>`;
  const m = modal(`<h2>${fid ? 'Edit family' : 'New family'}</h2><form id="famform">
    <label>Family name<input name="name" required value="${esc(f.name)}" placeholder="Smith Household"></label>
    <label>Parents / guardians<input name="parents" value="${esc((f.parents || []).join(', '))}" placeholder="Jane Smith, John Smith"></label>
    <label>Parent emails <small>(separate with commas; these can sign in and check in)</small><input name="emails" value="${esc((f.emails || []).join(', '))}"></label>
    ${preset && preset._reqText ? `<p class="hint"><b>From their request:</b> ${esc(preset._reqText)}<br>Check each child's name, room and allergy note below.</p>` : preset && preset._req ? '<p class="hint">The parent filled these in. Set each child\'s <b>room</b>, check the rest, then tap Save.</p>' : ''}
    <h3>Kids</h3><div id="kidrows">${(f.kids || []).map(kidRow).join('')}</div>
    <button type="button" class="btn ghost sm" id="addkid">+ Add a child</button>
    <div class="row"><button class="btn primary" type="submit">Save</button><button class="btn ghost" type="button" id="fx">Cancel</button>${fid ? '<button class="btn danger sm" type="button" id="fdel">Delete family</button>' : ''}</div></form>`);
  m.querySelector('#fx').onclick = closeModal;
  m.querySelector('#addkid').onclick = () => { m.querySelector('#kidrows').insertAdjacentHTML('beforeend', kidRow({ id: newId('k'), first: '', last: (f.name || '').replace(/ Household$/, ''), room: 'kids' })); };
  m.addEventListener('click', e => { const r = e.target.closest('[data-rmkid]'); if (r && confirm('Remove this child from the family?')) r.closest('.kidrow').remove(); });
  const del = m.querySelector('#fdel');
  if (del) del.onclick = async () => { if (!confirm(`Delete ${f.name}? Their past check-ins stay in the records.`)) return; try { await saveFamilies([{ fid: f.id, fam: null }]); closeModal(); toast('Family deleted'); } catch (e) { toast(errText(e)); } };
  m.querySelector('#famform').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    const kids = [...m.querySelectorAll('.kidrow')].map(r => { const g = n => ((r.querySelector(`[name=${n}]`) || {}).value || '').trim(); return { id: r.dataset.id, first: g('first'), last: g('last'), birthdate: g('birthdate'), room: g('room'), label: g('label'), care: g('care'), _alert: g('alert') }; }).filter(k => k.first);
    const fam = { name: String(fd.get('name')).trim(), parents: splitList(fd.get('parents')), emails: splitList(fd.get('emails')).map(x => x.toLowerCase()), kids: kids.map(({ _alert, ...k }) => k) };
    const alerts = Object.fromEntries(kids.filter(k => k._alert).map(k => [k.id, k._alert]));
    if (!isKidsLeader(V.me)) { if (!fam.kids.length) return toast('Add at least one child.'); try { await stationNewFamily(f.id, fam, preset && preset._req); closeModal(); toast('Family set up. They can check in from their phone now.'); } catch (err) { toast(errText(err)); } return; }
    try { await saveFamilies([{ fid: f.id, fam, alerts }]); closeModal(); toast('Saved'); if (preset && preset._req) await deleteDoc(doc(vfs, 'kidsRequests', preset._req)); }
    catch (err) { toast(errText(err)); }
  };
}
// Check-in station: add a visitor family (new families only, no emails or pickup alerts; a leader finishes it later)
function visitorModal() {
  const kidRow = () => `<fieldset class="kidrow"><div class="grid">
      <label>First<input name="first"></label><label>Last<input name="last"></label>
      <label>Birthdate<input type="date" name="birthdate"></label>
      <label>Room<select name="room">${Object.entries(ROOMS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label></div>
      <label>Label note <small>(prints on the sticker: allergies, diet)</small><input name="label" maxlength="40"></label>
      <label>Care note <small>(volunteer screen only)</small><input name="care" maxlength="300"></label></fieldset>`;
  const m = modal(`<h2>Visitor family</h2><form id="visform">
    <label>Family name<input name="name" required placeholder="Smith Household"></label>
    <label>Parents / guardians<input name="parents" placeholder="Jane Smith, John Smith"></label>
    <h3>Kids</h3><div id="kidrows">${kidRow()}</div>
    <button type="button" class="btn ghost sm" id="addkid">+ Add a child</button>
    <p class="hint">A Kids leader can add their email later so they can check in from their phone next time.</p>
    <div class="row"><button class="btn primary" type="submit">Save and check in</button><button class="btn ghost" type="button" id="fx">Cancel</button></div></form>`);
  m.querySelector('#fx').onclick = closeModal;
  m.querySelector('#addkid').onclick = () => m.querySelector('#kidrows').insertAdjacentHTML('beforeend', kidRow());
  m.querySelector('#visform').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    const kids = [...m.querySelectorAll('.kidrow')].map(r => { const g = n => (r.querySelector(`[name=${n}]`).value || '').trim(); return { id: newId('k'), first: g('first'), last: g('last'), birthdate: g('birthdate'), room: roomOr(g('room')), label: g('label'), care: g('care') }; }).filter(k => k.first);
    if (!kids.length) return toast('Add at least one child.');
    const fid = newId('f');
    try {
      await setDoc(doc(vfs, 'kidsFamilies', fid), { name: String(fd.get('name')).trim(), parents: splitList(fd.get('parents')), emails: [], kids, kidIds: kids.map(k => k.id), visitor: true, updatedAt: Date.now() });
      V.fams.set(fid, { id: fid, name: String(fd.get('name')).trim(), parents: splitList(fd.get('parents')), emails: [], kids });
      closeModal(); deskModal(fid);
    } catch (err) { toast(errText(err)); }
  };
}
// Check-in station: a new family from a parent's request (new family only; pickup alerts stay with leaders)
async function stationNewFamily(fid, fam, reqId) {
  const b = writeBatch(vfs);
  b.set(doc(vfs, 'kidsFamilies', fid), { name: fam.name, parents: fam.parents, emails: fam.emails.slice(0, 3), kids: fam.kids, kidIds: fam.kids.map(k => k.id), visitor: true, updatedAt: Date.now() });
  for (const em of fam.emails.slice(0, 3)) {
    const cur = await getDoc(doc(vfs, 'kidsEmails', em));
    const fids = cur.exists() ? (cur.data().fids || []) : [];
    b.set(doc(vfs, 'kidsEmails', em), { fids: [...fids, fid] });
  }
  if (reqId) b.delete(doc(vfs, 'kidsRequests', reqId));
  await b.commit();
}
const splitList = s => String(s || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
// Save one or more families. kidsEmails/<email> lists every family that email belongs to
// (a parent, grandparent or guardian can be on more than one family).
async function saveFamilies(list, batch) {   // list: [{ fid, fam, alerts }]   fam: null deletes the family
  const b = batch || writeBatch(vfs);
  const final = new Map([...V.fams].map(([id, f]) => [id, f.emails || []]));
  const touched = new Set();
  for (const { fid, fam, alerts } of list) {
    (final.get(fid) || []).forEach(em => touched.add(em));
    if (!fam) { final.delete(fid); b.delete(doc(vfs, 'kidsFamilies', fid)); b.delete(doc(vfs, 'kidsAlerts', fid)); continue; }
    fam.emails.forEach(em => touched.add(em)); final.set(fid, fam.emails);
    b.set(doc(vfs, 'kidsFamilies', fid), { ...fam, kidIds: fam.kids.map(k => k.id), updatedAt: Date.now() });
    if (Object.keys(alerts || {}).length) b.set(doc(vfs, 'kidsAlerts', fid), { alerts }); else b.delete(doc(vfs, 'kidsAlerts', fid));
  }
  for (const em of touched) {
    const fids = [...final].filter(([, ems]) => ems.includes(em)).map(([id]) => id);
    if (fids.length) b.set(doc(vfs, 'kidsEmails', em), { fids }); else b.delete(doc(vfs, 'kidsEmails', em));
  }
  if (!batch) await b.commit();
}

// CSV (the roster file): family_id,family_name,parents,emails,child_id,first,last,birthdate,grade,room,label_note,care_note,pickup_alert
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.replace(/^﻿/, '').trim());
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
async function importCSV(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length || !('family_id' in rows[0]) || !('first' in rows[0])) return toast('That isn\'t the kids roster file (it needs family_id and first columns).');
  const fams = new Map();
  for (const r of rows) {
    const f = fams.get(r.family_id) || { name: r.family_name, parents: [], emails: [], kids: [], alerts: {} };
    f.parents = [...new Set([...f.parents, ...splitList(r.parents)])];
    f.emails = [...new Set([...f.emails, ...splitList(r.emails).map(x => x.toLowerCase())])];
    const id = r.child_id || newId('k');
    f.kids.push({ id, first: r.first, last: r.last, birthdate: r.birthdate || '', room: roomOr(r.room), label: r.label_note || '', care: r.care_note || '' });
    if (r.pickup_alert) f.alerts[id] = r.pickup_alert;
    fams.set(r.family_id, f);
  }
  const replacing = [...fams.keys()].filter(id => V.fams.has(id)).length;
  if (!confirm(`Import ${fams.size} families and ${rows.length} kids?${replacing ? `\n\n${replacing} of these families are already here and will be replaced by the file's version.` : ''}`)) return;
  try {
    const list = [...fams].map(([fid, { alerts, ...fam }]) => ({ fid, fam, alerts }));
    await saveFamilies(list);   // one batch (fine up to ~150 families)
    toast(`Imported ${fams.size} families`);
  } catch (e) { toast(errText(e)); }
}

document.addEventListener('click', async e => {
  if (MODE !== 'volunteer') return;
  const b = e.target.closest('[data-v]'); if (!b) return;
  const a = b.dataset.v, id = b.dataset.id;
  if (a === 'tab') { V.tab = b.dataset.t; renderV(); }
  else if (a === 'room') { V.room = b.dataset.r; renderV(); }
  else if (a === 'out') checkoutModal([id]);
  else if (a === 'undo') { const c = V.checkins.get(id); if (c && confirm(`Undo ${c.first}'s check-in? Use this if they were checked in by mistake.`)) { try { await deleteDoc(doc(vfs, 'kidsCheckins', id)); } catch (err) { toast(errText(err)); } } }
  else if (a === 'reprint') { const c = V.checkins.get(id); try { await setDoc(doc(collection(vfs, 'kidsPrint')), { type: 'child', ref: id, date: V.date, done: false, at: serverTimestamp() }); toast(`Reprinting ${c ? c.first + "'s" : 'the'} label`); } catch (err) { toast(errText(err)); } }
  else if (a === 'deskfam') deskModal(id);
  else if (a === 'newfam') isKidsLeader(V.me) ? famModal(null) : visitorModal();
  else if (!isKidsLeader(V.me) && ['editfam', 'approve'].includes(a)) return;
  else if (a === 'editfam') famModal(id);
  else if (a === 'approve') {
    const r = V.reqs.get(id); const fid = (document.querySelector(`select[data-req="${CSS.escape(id)}"]`) || {}).value;
    if (!fid) return toast('Pick the family first.');
    const f = V.fams.get(fid); if (!confirm(`Connect ${r.email} to ${f.name}?`)) return;
    try { const bt = writeBatch(vfs); await saveFamilies([{ fid, fam: { name: f.name, parents: [...new Set([...(f.parents || []), r.name].filter(Boolean))], emails: [...new Set([...(f.emails || []), r.email])], kids: f.kids || [] }, alerts: (V.alerts.get(fid) || {}).alerts || {} }], bt); bt.delete(doc(vfs, 'kidsRequests', id)); await bt.commit(); toast('Connected. They can check in now.'); }
    catch (err) { toast(errText(err)); }
  }
  else if (a === 'newfromreq') { const r = V.reqs.get(id); const last = r.name.trim().split(/\s+/).slice(-1)[0] || ''; famModal(null, { name: last + ' Household', parents: [r.name], emails: [r.email], kids: Array.isArray(r.kidsList) && r.kidsList.length ? r.kidsList.slice(0, 10).map(k => ({ id: newId('k'), first: String(k.first || '').slice(0, 40), last: String(k.last || last).slice(0, 40), birthdate: String(k.birthdate || '').slice(0, 10), room: firstRoom(), label: String(k.label || '').slice(0, 40), care: String(k.care || '').slice(0, 200) })) : kidsFromText(r.kids, last), _req: id, _reqText: Array.isArray(r.kidsList) && r.kidsList.length ? '' : r.kids }); }
  else if (a === 'dismiss') { if (confirm('Dismiss this request? They can send another.')) { try { await deleteDoc(doc(vfs, 'kidsRequests', id)); } catch (err) { toast(errText(err)); } } }
  else if (a === 'testprint') { try { await setDoc(doc(collection(vfs, 'kidsPrint')), { type: 'test', date: V.date, done: false, at: serverTimestamp() }); toast('Test label sent'); } catch (err) { toast(errText(err)); } }
  else if (a === 'lock') { if (!confirm('Lock this device? Someone will need the leader code to open the volunteer screen again.')) return; const { srole, sarea, scode, ...rest } = V.me; try { await setDoc(doc(vfs, 'members', V.uid), rest); V.me = rest; V.unsubs.forEach(x => x()); V.unsubs = []; renderUnlock(); } catch (err) { toast(errText(err)); } }
});
document.addEventListener('input', e => {
  if (MODE !== 'volunteer') return;
  if (e.target.id === 'deskq') { V.q = e.target.value; renderV(); }
  if (e.target.id === 'codein') V.code = e.target.value;
});
document.addEventListener('change', e => {
  if (MODE !== 'volunteer') return;
  if (e.target.id === 'importfile' && e.target.files[0]) importCSV(e.target.files[0]);
});
document.addEventListener('submit', async e => {
  if (MODE !== 'volunteer') return;
  if (e.target.id === 'codeform') {
    e.preventDefault(); const code = ($('#codein').value || '').trim().toUpperCase(); if (!code) return;
    const ids = [...V.checkins.values()].filter(c => !c.out && c.code === code).map(c => c.id);
    if (!ids.length) return toast(`No one checked in with code ${code}.`);
    V.code = ''; checkoutModal(ids, code);
  } else if (e.target.id === 'setform') {
    e.preventDefault(); const fd = new FormData(e.target);
    const st = { days: DAYS.map((_, i) => i).filter(i => fd.get('d' + i)), opens: fd.get('opens') || '09:00', closes: fd.get('closes') || '12:30' };
    if (toMin(st.closes) <= toMin(st.opens)) return toast('Closing time must be after opening time.');
    try { await setDoc(doc(vfs, 'kidsSettings', 'main'), st); toast('Saved'); } catch (err) { toast(errText(err)); }
  }
});
window.addEventListener('hashchange', () => location.reload());

if (MODE === 'volunteer') startVolunteer(); else startParents();
