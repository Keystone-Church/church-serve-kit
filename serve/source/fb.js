// Serve app — installable app host.
// Gives the app the same small API it uses on claude.ai (window.claude.use(name)),
// backed by Firebase: Firestore (shared data, offline cache), anonymous sign-in
// gated by a 4-digit team code, files stored in Firestore chunks, and Google Drive
// through Google sign-in.
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signOut, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, writeBatch, Bytes, serverTimestamp, connectFirestoreEmulator
} from 'firebase/firestore';

const CFG = window.KMS_CONFIG || {};
const CH = window.CHURCH || {};
const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MEMBER_KEY = 'kms-member-v1';
// A personal link looks like  .../#me=<personId>&t=<teamCode>  : it opens that person's schedule
// and, on a new device, enters the team code for them. Read it now, before the app tidies the address.
const LINK = (() => { const h = location.hash || ''; const me = /(?:#|&)me=([^&]+)/.exec(h), t = /(?:#|&)t=(\d{4})(?:&|$)/.exec(h); return { me: me ? decodeURIComponent(me[1]) : '', code: t ? t[1] : '' }; })();
const SERVE_KEYS = ['srole', 'sarea', 'scode'];
const memberBase = cur => { const o = { code: cur.code || '', role: cur.role || 'member', name: cur.name || '', joined: cur.joined || Date.now() }; if (o.role === 'leader' && cur.lcode) o.lcode = cur.lcode; for (const k of SERVE_KEYS) if (cur[k]) o[k] = cur[k]; return o; };
const $ = s => document.querySelector(s);

let app, auth, fs, uid = null, me = null;
const KMS = window.KMS = { ready: null, mode: 'firebase', build: typeof KMS_BUILD_ID !== 'undefined' ? KMS_BUILD_ID : '' };

function errCode(e){
  const c = e && e.code ? String(e.code).replace(/^firestore\//, '') : '';
  if (c === 'permission-denied' || c === 'unauthenticated') return 'invalid_argument';
  if (c === 'resource-exhausted') return 'quota_exceeded';
  if (c === 'unavailable' || c === 'deadline-exceeded') return 'unavailable';
  return c || 'unknown';
}
const wrapErr = e => { const x = new Error(e && e.message || String(e)); x.code = errCode(e); return x; };
const cleanData = d => JSON.parse(JSON.stringify(d));   // drop undefined, functions; plain JSON only

/* ---------------- db (same shape the app uses on claude.ai) ---------------- */
function snapDoc(s){ return { id: s.id, exists: s.exists(), data: () => s.data() }; }
const db = {
  collection(col){
    return {
      onSnapshot(cb, onErr){
        return onSnapshot(collection(fs, col), { includeMetadataChanges: true },
          s => cb({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: { fromCache: s.metadata.fromCache } }),
          e => onErr && onErr(wrapErr(e)));
      }
    };
  },
  doc(path){
    const ref = doc(fs, path);
    return {
      async get(){ try { return snapDoc(await getDoc(ref)); } catch(e){ throw wrapErr(e); } },
      async set(d){ try { await setDoc(ref, cleanData(d)); } catch(e){ throw wrapErr(e); } },
      async delete(){ try { await deleteDoc(ref); } catch(e){ throw wrapErr(e); } },
      onSnapshot(cb, onErr){ return onSnapshot(ref, s => cb(snapDoc(s)), e => onErr && onErr(wrapErr(e))); }
    };
  }
};

/* ---------------- user ---------------- */
const nameCache = {};
const user = {
  async id(){ return uid; },
  async can(){ return !!(me && (me.role === 'leader' || (me.srole === 'coord' && me.sarea === 'pastor'))); },
  async profiles(ids){
    const out = {};
    for (const id of ids){
      if (nameCache[id] === undefined){ try { const s = await getDoc(doc(fs, 'members', id)); nameCache[id] = s.exists() ? (s.data().name || '') : ''; } catch(e){ nameCache[id] = ''; } }
      if (nameCache[id]) out[id] = { name: nameCache[id] };
    }
    return out;
  }
};

/* ---------------- files: stored in Firestore in ~700 KB pieces ---------------- */
const CHUNK = 700 * 1024;
const assets = {
  async upload(file){
    if (file.size > 20 * 1024 * 1024) throw new Error('That file is over 20 MB.');
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const buf = new Uint8Array(await file.arrayBuffer());
    const n = Math.max(1, Math.ceil(buf.length / CHUNK));
    try {
      for (let i = 0; i < n; i++){
        await setDoc(doc(fs, 'files', id, 'chunks', String(i)), { d: Bytes.fromUint8Array(buf.subarray(i * CHUNK, (i + 1) * CHUNK)) });
      }
      await setDoc(doc(fs, 'files', id), { name: file.name || '', type: file.type || '', size: buf.length, chunks: n, by: uid, at: Date.now() });
    } catch(e){ throw wrapErr(e); }
    return { id };
  },
  async get(id){
    const meta = await getDoc(doc(fs, 'files', id));
    if (!meta.exists()) return null;
    const m = meta.data(); const parts = [];
    for (let i = 0; i < m.chunks; i++){
      const c = await getDoc(doc(fs, 'files', id, 'chunks', String(i)));
      if (!c.exists()) return null;
      parts.push(c.data().d.toUint8Array());
    }
    return new Blob(parts, { type: m.type || '' });
  },
  async delete(id){
    try {
      const meta = await getDoc(doc(fs, 'files', id)); const n = meta.exists() ? meta.data().chunks : 0;
      const b = writeBatch(fs); for (let i = 0; i < n; i++) b.delete(doc(fs, 'files', id, 'chunks', String(i))); b.delete(doc(fs, 'files', id)); await b.commit();
    } catch(e){}
  }
};

/* ---------------- room: live page turns through one small doc per topic ---------------- */
const room = {
  emit(topic, data){ setDoc(doc(fs, 'rooms', topic), { d: cleanData(data), by: uid, t: Date.now() }).catch(() => {}); },
  on(topic, cb){
    let first = true;
    return onSnapshot(doc(fs, 'rooms', topic), s => {
      if (first){ first = false; return; }            // ignore the old value on load
      if (!s.exists() || s.metadata.hasPendingWrites) return;
      const v = s.data(); if (v && v.by !== uid) cb(v.d);
    }, () => {});
  }
};

/* ---------------- downloads ---------------- */
const downloads = {
  async save({ filename, data }){
    const blob = data instanceof Blob ? data : new Blob([data]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return true;
  }
};

/* ---------------- Google Drive (only if a Google client ID is set in config.js) ---------------- */
const G = { token: null, exp: 0, gisP: null };
function driveError(code, msg){ const e = new Error(msg); e.code = code; e.kmsMessage = msg; return e; }
function loadGis(){
  return G.gisP || (G.gisP = new Promise((res, rej) => {
    if (window.google && google.accounts && google.accounts.oauth2) return res();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { G.gisP = null; rej(driveError('server_unavailable', "Google sign-in couldn't load. Check the connection.")); };
    document.head.appendChild(s);
  }));
}
if (CFG.googleClientId) loadGis().catch(() => {});   // preload so the sign-in popup opens right on the tap
const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
async function gfetch(url){
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + G.token } });
  if (r.status === 401){ G.token = null; throw driveError('needs_reauth', 'Your Google sign-in expired. Tap Sync Google Drive again.'); }
  if (r.status === 403 || r.status === 404) throw driveError('tool_error', "That Google account can't open the " + (CH.musicFolder || 'worship music') + " folder. Sign in with an account that has access.");
  if (!r.ok) throw driveError('server_unavailable', 'Google Drive didn’t answer just now (' + r.status + '). Try again in a minute.');
  return r;
}
const mcp = {
  kmsNeedsAuth(){ return !G.token || Date.now() > G.exp - 60000; },
  async kmsAuthorize(opts){
    if (!CFG.googleClientId) throw driveError('server_not_connected', 'Drive sync isn’t set up yet. Add a Google client ID to config.js (see the setup guide).');
    await loadGis();
    return new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId, scope: 'https://www.googleapis.com/auth/drive.readonly',
        callback: r => { if (r && r.access_token){ G.token = r.access_token; G.exp = Date.now() + (+r.expires_in || 3600) * 1000; res(); } else rej(driveError('approval_required', 'Google sign-in was cancelled.')); },
        error_callback: e => rej(driveError('approval_required', e && e.type === 'popup_closed' ? 'Google sign-in was closed before it finished.' : 'Google sign-in didn’t finish. Allow pop-ups for this site and try again.'))
      });
      tc.requestAccessToken(opts && opts.switchAccount ? { prompt: 'select_account' } : {});
    });
  },
  async callTool(server, tool, input){
    if (server !== 'Google Drive') throw driveError('not_in_manifest', 'Not available.');
    if (mcp.kmsNeedsAuth()) throw driveError('needs_reauth', 'Sign in to Google Drive first.');
    if (tool === 'search_files'){
      const m = /parentId = '([^']+)'/.exec(input.query || ''); if (!m) throw driveError('bad_request', 'bad query');
      const q = `'${m[1]}' in parents and trashed = false`;
      const u = new URL('https://www.googleapis.com/drive/v3/files');
      u.searchParams.set('q', q); u.searchParams.set('pageSize', '200'); u.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,modifiedTime)');
      u.searchParams.set('supportsAllDrives', 'true'); u.searchParams.set('includeItemsFromAllDrives', 'true'); u.searchParams.set('corpora', 'allDrives');
      if (input.pageToken) u.searchParams.set('pageToken', input.pageToken);
      const j = await (await gfetch(u)).json();
      return { content: [], payload: { files: (j.files || []).map(f => ({ id: f.id, title: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime })), nextPageToken: j.nextPageToken || '' } };
    }
    if (tool === 'download_file_content'){
      // Google Docs are exported; uploaded files (Word, PDF, text) are downloaded as they are
      const u = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}` + (input.exportMimeType ? '/export' : ''));
      if (input.exportMimeType) u.searchParams.set('mimeType', input.exportMimeType); else { u.searchParams.set('alt', 'media'); u.searchParams.set('supportsAllDrives', 'true'); }
      const buf = await (await gfetch(u)).arrayBuffer();
      return { content: [{ type: 'resource', resource: { uri: 'drive:' + input.fileId, mimeType: input.exportMimeType, blob: b64(buf) } }] };
    }
    throw driveError('not_in_manifest', 'Not available.');
  }
};

/* ---------------- team-code gate ---------------- */
function gateHtml(){
  return `<div id="gate" role="dialog" aria-label="Enter team code">
    <div class="gbox">
      <img src="assets/shield-180.png" alt="" class="gshield">
      <h1>${escH(CH.appName || 'Serve')}</h1>
      <p class="gsub" id="g-sub">Enter the 4-digit team code</p>
      <div class="gdots" id="g-dots"><i></i><i></i><i></i><i></i></div>
      <div class="gerr" id="g-err" role="alert"></div>
      <div class="gpad" id="g-pad">${[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
      <form id="g-name" hidden><label>Your name (so the team knows who's leading)<input id="g-nm" autocomplete="name" maxlength="40" placeholder="First and last name"></label><button class="gbtn" type="submit">Continue</button></form>
    </div></div>`;
}
const GATE_CSS = `#gate{position:fixed;inset:0;z-index:9999;overflow-y:auto;background:#1c2a39;display:grid;place-items:center;color:#fff;font-family:Inter,system-ui,sans-serif;padding:env(safe-area-inset-top) 16px env(safe-area-inset-bottom)}
#gate .gbox{width:min(360px,100%);text-align:center}
#gate .gshield{width:84px;height:84px}
#gate h1{font-family:"Archivo Black",Inter,sans-serif;font-weight:400;font-size:26px;margin:10px 0 4px;letter-spacing:.01em}
#gate .gsub{color:#a6cded;margin:0 0 18px;font-size:16px}
#gate .gdots{display:flex;gap:16px;justify-content:center;margin-bottom:10px}
#gate .gdots i{width:16px;height:16px;border-radius:50%;border:2px solid #3a8fd6}
#gate .gdots i.on{background:#3a8fd6}
#gate .gdots.shake{animation:gshake .35s}
@keyframes gshake{25%{transform:translateX(-10px)}75%{transform:translateX(10px)}}
#gate .gerr{min-height:22px;color:#ffb4a8;font-size:14px;margin-bottom:8px}
#gate .gpad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
#gate .gpad button{height:68px;border-radius:18px;border:0;background:rgba(255,255,255,.08);color:#fff;font-size:26px;font-weight:600;font-family:inherit;touch-action:manipulation}
#gate .gpad button:active{background:#3a8fd6;color:#1c2a39}
#gate form label{display:block;text-align:left;font-size:14px;color:#a6cded}
#gate form input{display:block;width:100%;margin-top:6px;font-size:18px;padding:13px 14px;border-radius:12px;border:0;font-family:inherit;box-sizing:border-box}
#gate .gbtn{margin-top:14px;width:100%;height:52px;border-radius:12px;border:0;background:#3a8fd6;color:#1c2a39;font-weight:800;font-size:17px;font-family:inherit}
#gate.busy .gpad{opacity:.4;pointer-events:none}`;

async function isMember(){
  try { const s = await getDoc(doc(fs, 'members', uid)); return s.exists() ? s.data() : null; }
  catch(e){
    if (errCode(e) === 'invalid_argument'){ localStorage.removeItem(MEMBER_KEY); return null; }
    // offline: trust this device if it joined before
    const c = localStorage.getItem(MEMBER_KEY); return c === uid ? { name: localStorage.getItem('kms-member-name') || '' } : null;
  }
}
function runGate(){
  return new Promise(resolve => {
    const st = document.createElement('style'); st.textContent = GATE_CSS; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', gateHtml());
    const g = $('#gate'); let code = '';
    const dots = () => $('#g-dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < code.length));
    const prefill = async () => { if (!LINK.me) return; try { const t = await getDoc(doc(fs, 'team', LINK.me)); if (t.exists() && t.data().name && !$('#g-nm').value) $('#g-nm').value = t.data().name; } catch(_){} };
    const tryCode = async () => {
      g.classList.add('busy'); $('#g-err').textContent = '';
      try {
        await setDoc(doc(fs, 'members', uid), { code, role: 'member', name: '', joined: Date.now() });
        localStorage.setItem(MEMBER_KEY, uid);
        $('#g-pad').hidden = true; $('#g-dots').hidden = true; $('#g-sub').textContent = 'You’re in! One more thing:'; $('#g-name').hidden = false; $('#g-nm').focus(); prefill();
      } catch(e){
        const c = errCode(e);
        $('#g-err').textContent = c === 'invalid_argument' ? 'That code isn’t right. Try again.' : c === 'unavailable' ? 'No connection. Connect to Wi-Fi to join the first time.' : 'Something went wrong: ' + (e.message || c);
        $('#g-dots').classList.remove('shake'); void $('#g-dots').offsetWidth; $('#g-dots').classList.add('shake');
        code = ''; dots();
      }
      g.classList.remove('busy');
    };
    $('#g-pad').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k;
      if (k === '⌫') code = code.slice(0, -1); else if (code.length < 4) code += k;
      dots(); if (code.length === 4) tryCode();
    });
    document.addEventListener('keydown', function kd(e){
      if (!document.body.contains(g) || !$('#g-name').hidden) return;
      if (/^\d$/.test(e.key) && code.length < 4){ code += e.key; dots(); if (code.length === 4) tryCode(); }
      else if (e.key === 'Backspace'){ code = code.slice(0, -1); dots(); }
    });
    if (LINK.code){ code = LINK.code; dots(); setTimeout(tryCode, 50); }
    $('#g-name').addEventListener('submit', async e => {
      e.preventDefault(); const nm = $('#g-nm').value.trim().slice(0, 40);
      try { await setDoc(doc(fs, 'members', uid), { code, role: 'member', name: nm, joined: Date.now() }); } catch(_){}
      me = { code, role: 'member', name: nm };
      localStorage.setItem('kms-member-name', nm); nameCache[uid] = nm;
      g.remove(); resolve();
    });
  });
}

function configMissing(){
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;z-index:9999;background:#1c2a39;color:#fff;display:grid;place-items:center;font:16px Inter,system-ui,sans-serif;padding:24px;text-align:center"><div><h2>Almost there</h2><p>This copy of the app doesn't have its Firebase settings yet.<br>Paste them into <b>config.js</b> (see the setup guide), then deploy again.</p></div></div>`);
}

async function boot(){
  if (!CFG.firebase || !CFG.firebase.projectId || /PASTE/.test(CFG.firebase.apiKey || '')){ configMissing(); return new Promise(() => {}); }
  app = initializeApp(CFG.firebase);
  try { auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }); } catch(e){ auth = getAuth(app); }
  let cache;
  try { cache = persistentLocalCache({ tabManager: persistentMultipleTabManager() }); } catch(e){ cache = memoryLocalCache(); }
  fs = initializeFirestore(app, { localCache: cache, ignoreUndefinedProperties: true });
  if (CFG.emulator){
    connectAuthEmulator(auth, CFG.emulator.auth, { disableWarnings: true });
    connectFirestoreEmulator(fs, CFG.emulator.host, CFG.emulator.port);
  }
  uid = await new Promise(res => { const un = onAuthStateChanged(auth, u => { un(); res(u ? u.uid : null); }); });
  if (!uid){
    try { uid = (await signInAnonymously(auth)).user.uid; }
    catch(e){ document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;z-index:9999;background:#1c2a39;color:#fff;display:grid;place-items:center;font:16px Inter,sans-serif;text-align:center;padding:24px">Connect to the internet to set up this device the first time.<br><br><button onclick="location.reload()" style="padding:12px 20px;border-radius:10px;border:0;background:#3a8fd6;font-weight:700">Try again</button></div>`); return new Promise(() => {}); }
  }
  const m = await isMember();
  if (!m) await runGate(); else { me = m; localStorage.setItem(MEMBER_KEY, uid); localStorage.setItem('kms-role', m.role || 'member'); if (m.srole !== undefined || m.code) localStorage.setItem('kms-serve-role', JSON.stringify({ srole: m.srole || '', sarea: m.sarea || '' })); if (m.name) nameCache[uid] = m.name; }
  if (me && me.role === undefined) me.role = localStorage.getItem('kms-role') || 'member';
  if (me && me.srole === undefined){ try { const r = JSON.parse(localStorage.getItem('kms-serve-role') || '{}'); me.srole = r.srole || ''; me.sarea = r.sarea || ''; } catch(_){} }
  if (me && me.code) localStorage.setItem('kms-team-code', me.code);
  /* Serve: coordinator (every area) or team leader (one area), each unlocked with its own code */
  KMS.serveRole = () => ({ coord: !!(me && me.srole === 'coord'), pastor: !!(me && me.srole === 'coord' && me.sarea === 'pastor'), areas: me && me.srole === 'lead' && me.sarea ? [me.sarea] : [] });
  KMS.becomeServeLeader = async ({ role, area, code: scode }) => {
    const s = await getDoc(doc(fs, 'members', uid)); const cur = s.exists() ? s.data() : {};
    // the pastor has full access (coordinator + worship leader) with its own code (marked by sarea 'pastor')
    const nx = { ...memberBase(cur), srole: role === 'coord' || role === 'pastor' ? 'coord' : 'lead', scode: String(scode) };
    if (role === 'coord') delete nx.sarea; else nx.sarea = role === 'pastor' ? 'pastor' : String(area);
    try { await setDoc(doc(fs, 'members', uid), nx); }
    catch(e){ const c = errCode(e); throw new Error(c === 'invalid_argument' ? 'That code isn’t right for ' + (role === 'coord' ? 'the coordinator.' : role === 'pastor' ? 'the pastor.' : 'that team.') : c === 'unavailable' ? 'No connection. Try again on Wi-Fi.' : (e.message || c)); }
    me = { ...(me || {}), ...nx }; localStorage.setItem('kms-serve-role', JSON.stringify({ srole: nx.srole, sarea: nx.sarea || '' }));
  };
  KMS.serveStepDown = async () => {
    const s = await getDoc(doc(fs, 'members', uid)); const cur = s.exists() ? s.data() : {};
    const nx = memberBase(cur); for (const k of SERVE_KEYS) delete nx[k];
    await setDoc(doc(fs, 'members', uid), nx);
    me = { ...(me || {}), srole: '', sarea: '' }; delete me.scode; localStorage.setItem('kms-serve-role', '{"srole":"","sarea":""}');
  };
  KMS.personalLink = id => { const c = (me && me.code) || localStorage.getItem('kms-team-code') || ''; return location.origin + location.pathname.replace(/index\.html$/, '') + '#me=' + encodeURIComponent(id) + (c ? '&t=' + c : ''); };
  KMS.isLeader = () => !!(me && (me.role === 'leader' || (me.srole === 'coord' && me.sarea === 'pastor')));
  KMS.becomeLeader = async lcode => {
    const s = await getDoc(doc(fs, 'members', uid)); const cur = s.exists() ? s.data() : {};
    try { await setDoc(doc(fs, 'members', uid), { ...memberBase(cur), role: 'leader', lcode: String(lcode), name: cur.name || KMS.myName() }); }
    catch(e){ const c = errCode(e); throw new Error(c === 'invalid_argument' ? 'That leader code isn’t right.' : c === 'unavailable' ? 'No connection. Try again on Wi-Fi.' : (e.message || c)); }
    localStorage.setItem('kms-role', 'leader');
  };
  KMS.stepDown = async () => {
    const s = await getDoc(doc(fs, 'members', uid)); const cur = s.exists() ? s.data() : {};
    const nx = { ...memberBase(cur), role: 'member' }; delete nx.lcode;
    await setDoc(doc(fs, 'members', uid), nx);
    localStorage.setItem('kms-role', 'member');
  };
  KMS.signOut = async () => { localStorage.removeItem(MEMBER_KEY); try { await signOut(auth); } catch(e){} location.reload(); };
  KMS.myName = () => nameCache[uid] || localStorage.getItem('kms-member-name') || '';
  KMS.setMyName = async nm => { nameCache[uid] = nm; localStorage.setItem('kms-member-name', nm); const s = await getDoc(doc(fs, 'members', uid)); if (s.exists()) await setDoc(doc(fs, 'members', uid), { ...memberBase(s.data()), name: nm }); };
  KMS.memberRoleChanged = () => {};
}

const SERVICES = { db, user, assets, room, downloads, mcp };
KMS.ready = boot();
window.claude = { use: async name => { await KMS.ready; return SERVICES[name] || null; } };
