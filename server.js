/**
 * The Ergons Files — Event Server & /admin Backend
 * Zero-dependency Node.js HTTP server providing:
 *   - Server-side gating of level-1.html .. level-5.html (no level HTML/proofs served before start + ID verify)
 *   - Participant ID registry, verification (/api/verify-id), and certificate name update (/api/participant/save-name)
 *   - Real-time SSE live visitor counter & visitor history (data/store.json)
 *   - Event state gating: 'not_started' | 'started' | 'closed'
 *   - Persistent participant answer submissions
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const ErgonsDB = require('./db');
const DEFAULT_LEVELS = require('./levels-seed');

const ROOT_DIR = __dirname;
const db = new ErgonsDB(ROOT_DIR);

const PORT = parseInt(process.env.PORT || '4173', 10);
const HOST = process.env.HOST || '127.0.0.1';
const IS_VERCEL = Boolean(process.env.VERCEL);
const ADMIN_KEY = process.env.ADMIN_KEY || '';
if (!ADMIN_KEY || ADMIN_KEY.length < 8) {
  console.warn('[SECURITY] Warning: ADMIN_KEY is not set in environment variables (min 8 chars required).');
}
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || IS_VERCEL;
const DATA_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'ergons-data') : path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const CASE_DEADLINE = '2027-01-10T23:59:00+05:30';
const CASE_DEADLINE_MS = new Date(CASE_DEADLINE).getTime();
const EVENT_ID = 'ERGONS-FILES-2026';

const PUBLIC_ASSETS = new Map([
  ['/index.html', { rel: 'index.html', mime: 'text/html; charset=utf-8', isHtml: true }],
  ['/final-chapter.html', { rel: 'final-chapter.html', mime: 'text/html; charset=utf-8', isHtml: true }],
  ['/verify.html', { rel: 'verify.html', mime: 'text/html; charset=utf-8', isHtml: true }],
  ['/styles.css', { rel: 'styles.css', mime: 'text/css; charset=utf-8', isHtml: false }],
  ['/final-chapter.css', { rel: 'final-chapter.css', mime: 'text/css; charset=utf-8', isHtml: false }],
  ['/admin.html', { rel: 'admin.html', mime: 'text/html; charset=utf-8', isHtml: true }],
  ['/admin.css', { rel: 'admin.css', mime: 'text/css; charset=utf-8', isHtml: false }],
  ['/admin.js', { rel: 'admin.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/app.js', { rel: 'app.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/final-chapter.js', { rel: 'final-chapter.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/surprise.js', { rel: 'surprise.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/qr.js', { rel: 'qr.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/cert-pdf.js', { rel: 'cert-pdf.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/verify.js', { rel: 'verify.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/audio.js', { rel: 'audio.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/guard.js', { rel: 'guard.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/textures.js', { rel: 'textures.js', mime: 'application/javascript; charset=utf-8', isHtml: false }],
  ['/assets/ergons-logo.png', { rel: path.join('assets', 'ergons-logo.png'), mime: 'image/png', isHtml: false }]
]);
const GATED_LEVEL_SHELL = { rel: 'level.html', mime: 'text/html; charset=utf-8', isHtml: true };
const assetCache = new Map();

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};

const revokedAdminJtis = new Set();
const rateBuckets = new Map();

const SEED_PARTICIPANTS = {
  'ERG-2026-001': {
    investigationId: 'ERG-2026-001',
    name: 'Aarav Sharma',
    mobile: '+91 98765 43210',
    email: 'aarav.sharma@college.edu',
    college: 'Delhi Technological University',
    verified: false,
    nameUpdatedAt: null,
    unlockedLevel: 1,
    completedLevels: []
  },
  'ERG-2026-002': {
    investigationId: 'ERG-2026-002',
    name: 'Riya Verma',
    mobile: '+91 91234 56789',
    email: 'riya.verma@college.edu',
    college: 'NSUT Delhi',
    verified: false,
    nameUpdatedAt: null,
    unlockedLevel: 1,
    completedLevels: []
  },
  'ERG-2026-003': {
    investigationId: 'ERG-2026-003',
    name: 'Kabir Mehta',
    mobile: '+91 99887 76655',
    email: 'kabir.mehta@college.edu',
    college: 'IIIT Delhi',
    verified: false,
    nameUpdatedAt: null,
    unlockedLevel: 1,
    completedLevels: []
  }
};

let store = {
  eventState: 'not_started', // 'not_started' | 'started' | 'closed'
  updatedAt: new Date().toISOString(),
  participants: {}, // UPPERCASE_ID -> { investigationId, name, mobile, email, college, verified, nameUpdatedAt }
  levels: {}, // 1..5 -> { level_number, title, stamp, subtitle, notes, pages }
  visitors: {},
  submissions: [],
  surprises: {}, // UPPERCASE_ID -> { participantId, eventId, openedAt, completedAt }
  feedbacks: {}, // UPPERCASE_ID -> { id, participantId, eventId, rating, difficulty, enjoyed, improvement, comments, submittedAt }
  certificates: {} // UPPERCASE_ID -> { certificateId, participantId, eventId, participantName, issueDate, verificationStatus }
};

function isParticipantCompleted(p) {
  if (!p || !Array.isArray(p.completedLevels)) return false;
  const done = new Set(p.completedLevels.map((n) => Number(n)));
  return [1, 2, 3, 4, 5].every((lvl) => done.has(lvl));
}

async function getFinalState(invId) {
  const id = String(invId || '').trim().toUpperCase();
  if (!id) return { surprise: null, feedback: null, certificate: null };
  let surprise = Object.hasOwn(store.surprises, id) ? store.surprises[id] : null;
  let feedback = Object.hasOwn(store.feedbacks, id) ? store.feedbacks[id] : null;
  let certificate = Object.hasOwn(store.certificates, id) ? store.certificates[id] : null;

  if (db.mode === 'supabase') {
    const remote = await db.fetchFinalExperienceState(id, EVENT_ID);
    if (remote) {
      if (remote.surprise) {
        store.surprises[id] = remote.surprise;
        surprise = remote.surprise;
      }
      if (remote.feedback) {
        store.feedbacks[id] = remote.feedback;
        feedback = remote.feedback;
      }
      if (remote.certificate) {
        store.certificates[id] = remote.certificate;
        certificate = remote.certificate;
      }
    }
  }
  return { surprise, feedback, certificate };
}

function buildSurpriseStatusPayload(state) {
  const s = state || {};
  return {
    openedAt: s.surprise ? s.surprise.openedAt : null,
    completedAt: s.surprise ? s.surprise.completedAt : null,
    feedbackSubmitted: Boolean(s.feedback),
    feedback: s.feedback || null,
    certificate: s.certificate || null
  };
}

function defaultLevelsMap() {
  const map = {};
  DEFAULT_LEVELS.forEach((lvl) => {
    map[lvl.level_number] = JSON.parse(JSON.stringify(lvl));
  });
  return map;
}

function extractLevelQuestions(lvlObj) {
  const list = [];
  if (!lvlObj || !Array.isArray(lvlObj.pages)) return list;
  lvlObj.pages.forEach((pg) => {
    (pg.blocks || []).forEach((blk) => {
      if (blk && blk.type === 'question' && blk.id) {
        list.push([blk.id, blk.label || blk.id]);
      }
    });
  });
  return list;
}

const participantStreams = new Map();
const adminStreams = new Set();
const liveConnectionsByVid = new Map();
let saveTimer = null;
let writeInFlight = false;
let writePending = false;
let adminBroadcastTimer = null;

function isEventActive() {
  return store.eventState === 'started' && Date.now() < CASE_DEADLINE_MS;
}

function sha256Buf(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest();
}

function isRequestHttps(req) {
  if (req && req.socket && req.socket.encrypted) return true;
  if (TRUST_PROXY && req && req.headers['x-forwarded-proto'] === 'https') return true;
  return false;
}

function buildCookieHeader(name, value, req, opts) {
  const sameSite = (opts && opts.sameSite) || 'Lax';
  const maxAge = opts && typeof opts.maxAge === 'number' ? opts.maxAge : 86400;
  let str = `${name}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=${maxAge}`;
  if (isRequestHttps(req)) str += '; Secure';
  return str;
}

function checkRateLimit(bucket, ip, limit, windowMs) {
  const key = bucket + ':' + ip;
  const now = Date.now();
  let list = rateBuckets.get(key) || [];
  list = list.filter((ts) => now - ts < windowMs);
  if (list.length >= limit) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function buildAssetEntry(key, meta) {
  const fullPath = path.join(ROOT_DIR, meta.rel);
  const raw = fs.readFileSync(fullPath);
  const compressible = !meta.mime.startsWith('image/');
  const gzip = compressible ? zlib.gzipSync(raw, { level: 6 }) : null;
  const br = compressible ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }) : null;
  const etag = '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"';
  assetCache.set(key, { raw, gzip, br, etag, mime: meta.mime, isHtml: meta.isHtml });
}

function loadStaticAssetsIntoCache() {
  assetCache.clear();
  for (const [key, meta] of PUBLIC_ASSETS.entries()) {
    try { buildAssetEntry(key, meta); } catch (err) { console.error('Asset preload failed:', key, err.message); }
  }
  try { buildAssetEntry('/level.html', GATED_LEVEL_SHELL); } catch (err) { console.error('Asset preload failed: level.html', err.message); }
}

function ensureDataStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        store.eventState = ['not_started', 'started', 'closed'].includes(parsed.eventState)
          ? parsed.eventState
          : 'not_started';
        store.updatedAt = parsed.updatedAt || new Date().toISOString();
        store.participants = parsed.participants && typeof parsed.participants === 'object'
          ? parsed.participants
          : Object.assign({}, SEED_PARTICIPANTS);
        store.levels = parsed.levels && typeof parsed.levels === 'object' && Object.keys(parsed.levels).length
          ? parsed.levels
          : defaultLevelsMap();
        store.visitors = parsed.visitors && typeof parsed.visitors === 'object' ? parsed.visitors : {};
        store.submissions = Array.isArray(parsed.submissions) ? parsed.submissions : [];
        store.surprises = parsed.surprises && typeof parsed.surprises === 'object' ? parsed.surprises : {};
        store.feedbacks = parsed.feedbacks && typeof parsed.feedbacks === 'object' ? parsed.feedbacks : {};
        store.certificates = parsed.certificates && typeof parsed.certificates === 'object' ? parsed.certificates : {};
      }
    } catch (err) {
      console.error('Could not parse existing store.json, starting fresh:', err.message);
      store.participants = Object.assign({}, SEED_PARTICIPANTS);
      store.levels = defaultLevelsMap();
    }
  } else {
    store.participants = Object.assign({}, SEED_PARTICIPANTS);
    store.levels = defaultLevelsMap();
    persistStoreSync();
  }
}

function persistStoreSync() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = STORE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err.message);
  }
}

function flushStoreAsync() {
  if (IS_VERCEL && db.mode === 'supabase') return Promise.resolve();
  if (writeInFlight) {
    writePending = true;
    return Promise.resolve();
  }
  writeInFlight = true;
  return (async () => {
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const tmp = STORE_PATH + '.tmp';
      await fs.promises.writeFile(tmp, JSON.stringify(store), 'utf8');
      await fs.promises.rename(tmp, STORE_PATH);
    } catch (err) {
      console.error('Async persist failed:', err.message);
    } finally {
      writeInFlight = false;
      if (writePending) {
        writePending = false;
        flushStoreAsync();
      }
    }
  })();
}

function scheduleSave() {
  if (IS_VERCEL && db.mode === 'supabase') return;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushStoreAsync();
  }, 350);
}

function sendCompressed(res, status, bodyBuf, headers) {
  const req = res._req;
  const outHeaders = Object.assign({}, SECURITY_HEADERS, headers || {});
  const ae = req && req.headers ? String(req.headers['accept-encoding'] || '') : '';
  let payload = bodyBuf;
  if (payload.length > 768) {
    if (ae.includes('br')) {
      payload = zlib.brotliCompressSync(payload, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
      outHeaders['Content-Encoding'] = 'br';
    } else if (ae.includes('gzip')) {
      payload = zlib.gzipSync(payload, { level: 5 });
      outHeaders['Content-Encoding'] = 'gzip';
    }
  }
  outHeaders['Content-Length'] = payload.length;
  res.writeHead(status, outHeaders);
  res.end(payload);
}

function sendJson(res, status, data, extraHeaders) {
  const buf = Buffer.from(JSON.stringify(data), 'utf8');
  sendCompressed(
    res,
    status,
    buf,
    Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders || {})
  );
}

function sendHtml(res, status, html, extraHeaders) {
  const buf = Buffer.from(html, 'utf8');
  sendCompressed(
    res,
    status,
    buf,
    Object.assign({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders || {})
  );
}

function readJsonBody(req, maxBytes = 512 * 1024) {
  if (req.body !== undefined) {
    if (typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    try {
      const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
      return Promise.resolve(str ? JSON.parse(str) : {});
    } catch (e) {
      return Promise.reject(new Error('Invalid JSON'));
    }
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  });
  return out;
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    if (parsed.jti && revokedAdminJtis.has(parsed.jti)) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function getAdminTokenPayload(req) {
  const cookies = parseCookies(req);
  const tok = verifyToken(cookies.ergons_admin);
  return tok && tok.role === 'admin' ? tok : null;
}

function isAdminAuthenticated(req) {
  return Boolean(getAdminTokenPayload(req));
}

function getParticipantSession(req) {
  const cookies = parseCookies(req);
  const tok = verifyToken(cookies.ergons_inv);
  if (!tok || !tok.invId || !Object.hasOwn(store.participants, tok.invId)) return null;
  const profile = store.participants[tok.invId];
  if (!profile || !profile.verified) return null;
  if (tok.nameReady && !profile.nameUpdatedAt) return null;
  return { invId: tok.invId, nameReady: Boolean(tok.nameReady && profile.nameUpdatedAt), profile };
}

function getClientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers['x-forwarded-for'];
    if (xff) return String(xff).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function generateRandomInvestigationId(existingMap) {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  for (let attempt = 0; attempt < 60; attempt++) {
    const chars = [
      letters[crypto.randomInt(letters.length)],
      digits[crypto.randomInt(digits.length)],
      letters[crypto.randomInt(letters.length)],
      digits[crypto.randomInt(digits.length)],
      all[crypto.randomInt(all.length)]
    ];
    for (let i = chars.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    const candidate = 'ERG-' + chars.join('');
    if (!existingMap || !Object.hasOwn(existingMap, candidate)) {
      return candidate;
    }
  }
  return 'ERG-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

function isValidVid(vid) {
  return typeof vid === 'string' && /^inv_[a-z0-9_]{6,48}$/i.test(vid);
}

function recordVisitor(vid, req, page, name, email, investigationId, isNewVisit, skipDbPush) {
  if (!isValidVid(vid)) return null;
  const cleanVid = vid;
  const now = new Date().toISOString();
  const existing = Object.hasOwn(store.visitors, cleanVid) ? store.visitors[cleanVid] : null;
  const ua = String(req.headers['user-agent'] || 'Unknown').slice(0, 180);
  const ip = getClientIp(req);

  if (!existing) {
    if (Object.keys(store.visitors).length >= 5000) return null;
    store.visitors[cleanVid] = {
      vid: cleanVid,
      name: name ? String(name).slice(0, 80) : '',
      email: email ? String(email).slice(0, 120) : '',
      investigationId: investigationId ? String(investigationId).slice(0, 64) : '',
      ip,
      userAgent: ua,
      firstSeenAt: now,
      lastSeenAt: now,
      currentPage: page || 'index.html',
      visitCount: 1
    };
  } else {
    existing.lastSeenAt = now;
    if (page) existing.currentPage = String(page).slice(0, 40);
    if (name) existing.name = String(name).slice(0, 80);
    if (email) existing.email = String(email).slice(0, 120);
    if (investigationId) existing.investigationId = String(investigationId).slice(0, 64);
    existing.ip = ip;
    existing.userAgent = ua;
    if (isNewVisit) existing.visitCount = (existing.visitCount || 1) + 1;
  }

  scheduleSave();
  if (!skipDbPush) db.upsertVisitor(store.visitors[cleanVid]);
  return store.visitors[cleanVid];
}

function getLiveVisitorSet() {
  const active = new Set();
  for (const [vid, conns] of liveConnectionsByVid.entries()) {
    if (conns.size > 0) active.add(vid);
  }
  return active;
}

function buildAdminSnapshot() {
  const liveSet = getLiveVisitorSet();
  const nowMs = Date.now();
  const visitorsList = Object.values(store.visitors)
    .map((v) => {
      const recentHb = v.lastSeenAt ? (nowMs - new Date(v.lastSeenAt).getTime() < 45000) : false;
      const isLive = liveSet.has(v.vid) || (IS_VERCEL && recentHb);
      return Object.assign({}, v, { isLive });
    })
    .sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
    });

  const liveCount = visitorsList.reduce((acc, v) => acc + (v.isLive ? 1 : 0), 0);
  const totalHits = visitorsList.reduce((acc, v) => acc + (v.visitCount || 1), 0);
  const participantsList = Object.values(store.participants).sort((a, b) =>
    String(a.investigationId).localeCompare(String(b.investigationId))
  );
  const levelsSummary = Object.values(store.levels || {})
    .sort((a, b) => Number(a.level_number) - Number(b.level_number))
    .map((lvl) => ({
      level_number: lvl.level_number,
      title: lvl.title,
      stamp: lvl.stamp,
      pageCount: Array.isArray(lvl.pages) ? lvl.pages.length : 0,
      questionCount: extractLevelQuestions(lvl).length
    }));

  return {
    eventState: store.eventState,
    updatedAt: store.updatedAt,
    deadline: CASE_DEADLINE,
    serverless: IS_VERCEL,
    dbStatus: db.getStatus(),
    stats: {
      liveNow: Math.max(liveSet.size, liveCount),
      liveTabs: IS_VERCEL ? liveCount : participantStreams.size,
      totalVisitors: visitorsList.length,
      totalHits,
      totalSubmissions: store.submissions.length,
      totalParticipants: participantsList.length,
      totalLevels: levelsSummary.length,
      totalFeedback: Object.keys(store.feedbacks || {}).length,
      totalCertificates: Object.keys(store.certificates || {}).length
    },
    levels: levelsSummary,
    participants: participantsList,
    visitors: visitorsList,
    submissions: store.submissions.slice().sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    )
  };
}

function writeSse(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (e) {}
}

function broadcastEventState() {
  const payload = {
    eventState: store.eventState,
    updatedAt: store.updatedAt,
    deadline: CASE_DEADLINE
  };
  for (const res of participantStreams.keys()) {
    writeSse(res, 'state', payload);
  }
  broadcastAdminSnapshot();
}

function broadcastParticipantChanged(invId) {
  if (!invId || participantStreams.size === 0) return;
  const payload = { investigationId: invId };
  for (const res of participantStreams.keys()) {
    writeSse(res, 'participant', payload);
  }
}

function broadcastAdminSnapshot() {
  if (adminStreams.size === 0 || adminBroadcastTimer) return;
  adminBroadcastTimer = setTimeout(() => {
    adminBroadcastTimer = null;
    if (adminStreams.size === 0) return;
    const snap = buildAdminSnapshot();
    for (const res of adminStreams) {
      writeSse(res, 'snapshot', snap);
    }
  }, 180);
}

// Sealed HTML shell returned by server if someone accesses level-X.html before event starts / without verification / when closed
function renderSealedPage(mode) {
  const isClosed = mode === 'closed';
  const isFinalLocked = mode === 'final_locked';
  const title = isClosed
    ? 'Event is Closed'
    : (isFinalLocked ? 'Final Chapter Sealed' : 'Case File Classified');
  const stamp = isClosed ? 'EVENT CLOSED' : (isFinalLocked ? 'INCOMPLETE' : 'LOCKED');
  const desc = isClosed
    ? 'The Ergons Files event has been closed by the organizers.'
    : (isFinalLocked
        ? 'The Final Chapter and Certificate unlock only after all 5 levels are completed and verified by the server.'
        : 'Case files and level details are kept sealed on the server until the event starts and your Investigation ID is verified on the Case Brief.');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} — The Ergons Files</title>
  <link rel="icon" type="image/png" href="assets/ergons-logo.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zilla+Slab:wght@400;600;700&family=Special+Elite&display=swap">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div id="lock-overlay" role="dialog" aria-modal="true">
    <div class="jacket">
      <div class="logo-seal"><img src="assets/ergons-logo.png" width="54" height="54" decoding="async" alt="Ergons Community emblem"></div>
      <div class="label">Ergons Community · Server Security</div>
      <h2>${title}</h2>
      <div class="stamp">${stamp}</div>
      <p>${desc}</p>
      <a class="btn" href="index.html">Go to Case Brief</a>
    </div>
  </div>
  <script defer src="guard.js"></script>
</body>
</html>`;
}

function isLevelFilePath(cleanPath) {
  const m = cleanPath.match(/^\/level-([1-5])\.html$/i);
  return m ? parseInt(m[1], 10) : 0;
}

function serveStatic(req, res, rawPathname) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(rawPathname);
  } catch (e) {
    res.writeHead(400, SECURITY_HEADERS);
    res.end('Bad request');
    return;
  }

  // Reject path traversal, Windows backslash/ADS/trailing dot tricks, null bytes, dotfiles
  if (
    cleanPath.includes('..') ||
    cleanPath.includes('\\') ||
    cleanPath.includes('\0') ||
    cleanPath.includes(':') ||
    /[\s.]$/.test(cleanPath) && cleanPath !== '/' ||
    cleanPath.split('/').some((seg) => seg.startsWith('.'))
  ) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  const lower = cleanPath.toLowerCase();
  if (lower === '/') cleanPath = '/index.html';
  else if (lower === '/admin' || lower === '/admin/') cleanPath = '/admin.html';
  else if (lower === '/verify' || lower === '/verify/') cleanPath = '/verify.html';
  else if (lower === '/final-chapter' || lower === '/final-chapter/') cleanPath = '/final-chapter.html';

  let cacheKey = cleanPath.toLowerCase();

  if (cacheKey === '/final-chapter.html') {
    const sess = getParticipantSession(req);
    if (!sess) {
      res.writeHead(302, Object.assign({}, SECURITY_HEADERS, { Location: '/index.html', 'Cache-Control': 'no-store' }));
      res.end();
      return;
    }
    if (!isParticipantCompleted(sess.profile)) {
      sendHtml(res, 403, renderSealedPage('final_locked'));
      return;
    }
  }

  // Server-side protection: do NOT send level HTML or proofs until event is active, participant verified, AND previous levels submitted
  const requestedLevel = isLevelFilePath(cleanPath);
  if (requestedLevel > 0) {
    if (store.eventState === 'closed' || (store.eventState === 'started' && Date.now() >= CASE_DEADLINE_MS)) {
      sendHtml(res, 200, renderSealedPage('closed'));
      return;
    }
    if (!isEventActive()) {
      sendHtml(res, 403, renderSealedPage('locked'));
      return;
    }
    const sess = getParticipantSession(req);
    if (!sess || !sess.nameReady) {
      res.writeHead(302, Object.assign({}, SECURITY_HEADERS, { Location: '/index.html', 'Cache-Control': 'no-store' }));
      res.end();
      return;
    }
    const unlocked = sess.profile.unlockedLevel || 1;
    if (requestedLevel > unlocked) {
      sendHtml(res, 403, renderSealedPage('locked'));
      return;
    }
    cacheKey = '/level.html';
  } else if (cacheKey === '/level.html') {
    res.writeHead(302, Object.assign({}, SECURITY_HEADERS, { Location: '/index.html', 'Cache-Control': 'no-store' }));
    res.end();
    return;
  } else if (!PUBLIC_ASSETS.has(cacheKey)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  const entry = assetCache.get(cacheKey);
  if (!entry) {
    res.writeHead(404, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Not found');
    return;
  }

  if (!entry.isHtml && req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, Object.assign({}, SECURITY_HEADERS, {
      'ETag': entry.etag,
      'Cache-Control': 'public, max-age=3600'
    }));
    res.end();
    return;
  }

  const headers = Object.assign({}, SECURITY_HEADERS, {
    'Content-Type': entry.mime,
    'Cache-Control': entry.isHtml ? 'no-store' : 'public, max-age=3600'
  });
  if (!entry.isHtml) headers['ETag'] = entry.etag;

  const ae = String(req.headers['accept-encoding'] || '');
  let body = entry.raw;
  if (entry.br && ae.includes('br')) {
    body = entry.br;
    headers['Content-Encoding'] = 'br';
  } else if (entry.gzip && ae.includes('gzip')) {
    body = entry.gzip;
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;

  res.writeHead(200, headers);
  res.end(body);
}

function isSameOriginRequest(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch (e) {
      return false;
    }
  }
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch (e) {
      return false;
    }
  }
  return true;
}

// Split local RAM asset readiness (0ms, zero DB wait) from lazy targeted DB readiness
let localReady = false;
let dbInitPromise = null;
let eventConfigSyncedAt = 0;
let adminRefreshedAt = 0;
const participantSyncedAt = new Map();

function ensureLocalReady() {
  if (localReady) return;
  localReady = true;
  ensureDataStore();
  loadStaticAssetsIntoCache();
}

function ensureDbConnected() {
  ensureLocalReady();
  if (IS_VERCEL) {
    // On Vercel Serverless: zero blocking cold-start roundtrip (db.mode initialized in 0ms; levels pre-loaded from bundle)
    return Promise.resolve();
  }
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      await db.init(store, DEFAULT_LEVELS);
      const now = Date.now();
      eventConfigSyncedAt = now;
      adminRefreshedAt = now;
      Object.keys(store.participants || {}).forEach((id) => participantSyncedAt.set(id, now));
    })();
  }
  return dbInitPromise;
}

async function syncEventStateFast(force) {
  await ensureDbConnected();
  if (!IS_VERCEL || db.mode !== 'supabase') return;
  if (!force && Date.now() - eventConfigSyncedAt < 2000) return;
  const cfg = await db.fetchEventConfig();
  if (cfg) {
    store.eventState = cfg.eventState;
    if (cfg.updatedAt) store.updatedAt = cfg.updatedAt;
  }
  eventConfigSyncedAt = Date.now();
}

async function ensureFreshParticipant(invId, force) {
  await ensureDbConnected();
  if (!IS_VERCEL || db.mode !== 'supabase' || !invId) {
    return Object.hasOwn(store.participants, invId) ? store.participants[invId] : null;
  }
  const lastAt = participantSyncedAt.get(invId) || 0;
  if (!force && Object.hasOwn(store.participants, invId) && Date.now() - lastAt < 25000) {
    return store.participants[invId];
  }
  const fresh = await db.fetchParticipantById(invId);
  if (fresh) {
    store.participants[invId] = fresh;
    participantSyncedAt.set(invId, Date.now());
    return fresh;
  }
  return Object.hasOwn(store.participants, invId) ? store.participants[invId] : null;
}

async function ensureAdminSnapshotFresh(force) {
  await ensureDbConnected();
  if (!IS_VERCEL || db.mode !== 'supabase') return;
  if (!force && Date.now() - adminRefreshedAt < 2000) return;
  await db.refreshAdminData(store);
  adminRefreshedAt = Date.now();
  eventConfigSyncedAt = adminRefreshedAt;
}

async function handleRequest(req, res) {
  res._req = req;
  ensureLocalReady();
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', 'http://localhost');
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'Malformed URL.' });
  }
  const pathname = parsedUrl.pathname;

  // Serve non-gated static files and HTML shells immediately from RAM with zero DB wait
  const reqLevelNum = isLevelFilePath(pathname);
  const isFinalRoute = /^\/final-chapter(\.html|\/)?$/i.test(pathname);
  if (req.method === 'GET' && !pathname.startsWith('/api/') && reqLevelNum === 0 && !isFinalRoute) {
    return serveStatic(req, res, pathname);
  }

  if (reqLevelNum > 0 || isFinalRoute) {
    const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
    await Promise.all([
      syncEventStateFast(false),
      tok && tok.invId ? ensureFreshParticipant(tok.invId, false) : Promise.resolve(null)
    ]);
    return serveStatic(req, res, pathname);
  }

  if (req.method === 'POST') {
    if (!isSameOriginRequest(req)) {
      return sendJson(res, 403, { ok: false, error: 'Cross-origin request rejected.' });
    }
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('application/json')) {
      return sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
    }
  }

  try {
    // Public: Current event state + participant verification state (+ unlocked DB question metadata only when verified & live)
    if (req.method === 'GET' && pathname === '/api/state') {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      await Promise.all([
        syncEventStateFast(false),
        tok && tok.invId ? ensureFreshParticipant(tok.invId, false) : Promise.resolve(null)
      ]);
      const sess = getParticipantSession(req);
      const canRevealMeta = isEventActive() && sess && sess.nameReady;
      const unlocked = canRevealMeta ? (sess.profile.unlockedLevel || 1) : 0;
      const levelsMeta = canRevealMeta
        ? Object.values(store.levels || {})
            .filter((lvl) => Number(lvl.level_number) <= unlocked)
            .sort((a, b) => Number(a.level_number) - Number(b.level_number))
            .map((lvl) => ({
              level: Number(lvl.level_number),
              questions: extractLevelQuestions(lvl)
            }))
        : [];
      const completed = Boolean(sess && isParticipantCompleted(sess.profile));
      const finalState = completed ? await getFinalState(sess.profile.investigationId) : null;
      const surpriseStatus = finalState ? buildSurpriseStatusPayload(finalState) : null;

      return sendJson(res, 200, {
        eventId: EVENT_ID,
        eventState: store.eventState,
        updatedAt: store.updatedAt,
        deadline: CASE_DEADLINE,
        serverless: IS_VERCEL,
        serverTime: new Date().toISOString(),
        levelsMeta,
        participant: sess && (store.eventState !== 'closed' || completed)
          ? {
              investigationId: sess.profile.investigationId,
              name: sess.profile.name,
              mobile: sess.profile.mobile,
              email: sess.profile.email,
              college: sess.profile.college,
              nameReady: sess.nameReady,
              unlockedLevel: sess.profile.unlockedLevel || 1,
              completedLevels: Array.isArray(sess.profile.completedLevels) ? sess.profile.completedLevels : [],
              completed,
              surpriseStatus
            }
          : null
      });
    }

    // Gated: Fetch a single level's full DB data strictly when event is active, ID verified, and level unlocked
    const levelMatch = req.method === 'GET' && pathname.match(/^\/api\/level\/([1-5])$/);
    if (levelMatch) {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      await Promise.all([
        syncEventStateFast(false),
        tok && tok.invId ? ensureFreshParticipant(tok.invId, false) : Promise.resolve(null)
      ]);
      const lvlNum = parseInt(levelMatch[1], 10);
      if (store.eventState === 'closed' || (store.eventState === 'started' && Date.now() >= CASE_DEADLINE_MS)) {
        return sendJson(res, 403, { ok: false, error: 'Event is closed.' });
      }
      if (!isEventActive()) {
        return sendJson(res, 403, { ok: false, error: 'Event has not started yet.' });
      }
      let sess = getParticipantSession(req);
      if (sess && sess.nameReady && lvlNum > (sess.profile.unlockedLevel || 1) && IS_VERCEL && db.mode === 'supabase') {
        await ensureFreshParticipant(sess.profile.investigationId, true);
        sess = getParticipantSession(req);
      }
      if (!sess || !sess.nameReady) {
        return sendJson(res, 401, { ok: false, error: 'Please verify your Investigation ID and save your name first.' });
      }
      const unlocked = sess.profile.unlockedLevel || 1;
      if (lvlNum > unlocked) {
        return sendJson(res, 403, { ok: false, error: `Complete and submit Level ${lvlNum - 1} to unlock Level ${lvlNum}.` });
      }
      const lvlData = store.levels[lvlNum] || store.levels[String(lvlNum)];
      if (!lvlData) {
        return sendJson(res, 404, { ok: false, error: 'Level data not found in database.' });
      }
      return sendJson(res, 200, { ok: true, level: lvlData });
    }

    // Public: Verify Investigation ID from server registry
    if (req.method === 'POST' && pathname === '/api/verify-id') {
      const ip = getClientIp(req);
      if (!checkRateLimit('verify-id', ip, 15, 5 * 60 * 1000)) {
        return sendJson(res, 429, { ok: false, error: 'Too many ID verification attempts. Please wait a few minutes.' });
      }
      const body = await readJsonBody(req);
      const rawId = String(body.investigationId || '').trim().toUpperCase();
      if (!rawId) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your Investigation ID.' });
      }
      const [, participant] = await Promise.all([
        syncEventStateFast(false),
        ensureFreshParticipant(rawId, true)
      ]);
      if (store.eventState === 'closed' || (store.eventState === 'started' && Date.now() >= CASE_DEADLINE_MS)) {
        return sendJson(res, 403, { ok: false, error: 'Event is closed.' });
      }
      if (!isEventActive()) {
        return sendJson(res, 403, { ok: false, error: 'Event has not started yet.' });
      }
      if (!participant) {
        return sendJson(res, 404, {
          ok: false,
          error: 'Investigation ID not found on server. Check your ID or contact organizers.'
        });
      }

      const wasVerified = Boolean(participant.verified);
      participant.verified = true;
      participantSyncedAt.set(participant.investigationId, Date.now());
      if (body.vid) {
        recordVisitor(body.vid, req, 'index.html', participant.name, participant.email, participant.investigationId, false, true);
      }
      scheduleSave();
      if (!wasVerified) {
        if (IS_VERCEL) await db.upsertParticipant(participant);
        else db.upsertParticipant(participant);
      }
      broadcastAdminSnapshot();

      const alreadyNamed = Boolean(participant.nameUpdatedAt);
      const token = signToken({
        invId: participant.investigationId,
        nameReady: alreadyNamed,
        exp: Date.now() + 24 * 60 * 60 * 1000
      });

      return sendJson(
        res,
        200,
        {
          ok: true,
          participant: {
            investigationId: participant.investigationId,
            name: participant.name,
            mobile: participant.mobile,
            email: participant.email,
            college: participant.college,
            nameReady: alreadyNamed,
            unlockedLevel: participant.unlockedLevel || 1,
            completedLevels: Array.isArray(participant.completedLevels) ? participant.completedLevels : []
          }
        },
        { 'Set-Cookie': buildCookieHeader('ergons_inv', token, req, { sameSite: 'Lax', maxAge: 86400 }) }
      );
    }

    // Authenticated Participant: Save certificate name & unlock levels (requires signed session cookie)
    if (req.method === 'POST' && pathname === '/api/participant/save-name') {
      const tokCheck = verifyToken(parseCookies(req).ergons_inv);
      if (!tokCheck || !tokCheck.invId) {
        return sendJson(res, 401, { ok: false, error: 'Please verify your Investigation ID first.' });
      }
      const [, participant] = await Promise.all([
        syncEventStateFast(false),
        ensureFreshParticipant(tokCheck.invId, false)
      ]);
      if (!isEventActive()) {
        return sendJson(res, 403, { ok: false, error: 'Event is not active.' });
      }
      if (!participant || !participant.verified) {
        return sendJson(res, 401, { ok: false, error: 'Please verify your Investigation ID first.' });
      }
      const body = await readJsonBody(req);

      const certName = String(body.name || '').trim().slice(0, 80);
      if (certName.length < 2) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your full name (as on certificate).' });
      }

      participant.name = certName;
      participant.verified = true;
      participant.nameUpdatedAt = new Date().toISOString();
      if (!participant.unlockedLevel) participant.unlockedLevel = 1;
      if (!Array.isArray(participant.completedLevels)) participant.completedLevels = [];
      participantSyncedAt.set(participant.investigationId, Date.now());
      if (body.vid) {
        recordVisitor(body.vid, req, 'index.html', participant.name, participant.email, participant.investigationId, false, true);
      }
      scheduleSave();
      if (IS_VERCEL) await db.upsertParticipant(participant);
      else db.upsertParticipant(participant);
      broadcastAdminSnapshot();

      const token = signToken({
        invId: participant.investigationId,
        nameReady: true,
        exp: Date.now() + 24 * 60 * 60 * 1000
      });

      return sendJson(
        res,
        200,
        {
          ok: true,
          participant: {
            investigationId: participant.investigationId,
            name: participant.name,
            mobile: participant.mobile,
            email: participant.email,
            college: participant.college,
            nameReady: true,
            unlockedLevel: participant.unlockedLevel,
            completedLevels: participant.completedLevels
          }
        },
        { 'Set-Cookie': buildCookieHeader('ergons_inv', token, req, { sameSite: 'Lax', maxAge: 86400 }) }
      );
    }

    // Public: SSE live connection (do not trust spoofed PII query params without session)
    if (req.method === 'GET' && pathname === '/api/stream') {
      await syncEventStateFast(false);
      const vid = parsedUrl.searchParams.get('vid') || '';
      const page = parsedUrl.searchParams.get('page') || 'index.html';
      const sess = getParticipantSession(req);
      const name = sess ? sess.profile.name : '';
      const email = sess ? sess.profile.email : '';
      const invId = sess ? sess.profile.investigationId : '';
      const isNew = parsedUrl.searchParams.get('new') === '1';

      if (isValidVid(vid)) {
        recordVisitor(vid, req, page, name, email, invId, isNew);
        if (!liveConnectionsByVid.has(vid)) {
          liveConnectionsByVid.set(vid, new Set());
        }
        liveConnectionsByVid.get(vid).add(res);
      }

      res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }));

      if (IS_VERCEL) {
        writeSse(res, 'state', {
          eventState: store.eventState,
          updatedAt: store.updatedAt,
          deadline: CASE_DEADLINE
        });
        writeSse(res, 'serverless', { ok: true });
        res.end();
        return;
      }

      participantStreams.set(res, { vid, page });
      writeSse(res, 'state', {
        eventState: store.eventState,
        updatedAt: store.updatedAt,
        deadline: CASE_DEADLINE
      });
      broadcastAdminSnapshot();

      const keepAlive = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (e) {}
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        participantStreams.delete(res);
        if (isValidVid(vid) && liveConnectionsByVid.has(vid)) {
          const set = liveConnectionsByVid.get(vid);
          set.delete(res);
          if (set.size === 0) liveConnectionsByVid.delete(vid);
          recordVisitor(vid, req, page, '', '', '', false);
        }
        broadcastAdminSnapshot();
      });
      return;
    }

    // Public: Heartbeat
    if (req.method === 'POST' && pathname === '/api/heartbeat') {
      await syncEventStateFast(false);
      const body = await readJsonBody(req);
      const sess = getParticipantSession(req);
      if (isValidVid(body.vid)) {
        const vRec = recordVisitor(
          body.vid,
          req,
          body.page,
          sess ? sess.profile.name : '',
          sess ? sess.profile.email : '',
          sess ? sess.profile.investigationId : '',
          Boolean(body.isNew),
          true
        );
        if (vRec) {
          if (IS_VERCEL) await db.upsertVisitor(vRec);
          else db.upsertVisitor(vRec);
        }
        broadcastAdminSnapshot();
      }
      return sendJson(res, 200, { ok: true, eventState: store.eventState });
    }

    // Public: Submit answers (enforces active event/deadline, verified session, and sequential unlock order)
    if (req.method === 'POST' && pathname === '/api/submit') {
      const tokCheck = verifyToken(parseCookies(req).ergons_inv);
      if (!tokCheck || !tokCheck.invId || !tokCheck.nameReady) {
        return sendJson(res, 401, { ok: false, error: 'Please verify your Investigation ID and save your name on the Case Brief first.' });
      }
      const [, p] = await Promise.all([
        syncEventStateFast(false),
        ensureFreshParticipant(tokCheck.invId, false)
      ]);
      if (!isEventActive()) {
        return sendJson(res, 403, {
          ok: false,
          error: (store.eventState === 'closed' || Date.now() >= CASE_DEADLINE_MS)
            ? 'Event is closed. Submissions are no longer accepted.'
            : 'Event has not started yet.'
        });
      }
      if (!p || !p.verified || !p.nameUpdatedAt) {
        return sendJson(res, 401, { ok: false, error: 'Please verify your Investigation ID and save your name on the Case Brief first.' });
      }

      const body = await readJsonBody(req);
      const vid = isValidVid(body.vid) ? body.vid : '';
      const rawLevel = String(body.level || '').trim();
      if (!/^[1-5]$/.test(rawLevel)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid level specified.' });
      }
      const lvlNum = parseInt(rawLevel, 10);
      const unlocked = p.unlockedLevel || 1;
      if (lvlNum > unlocked) {
        return sendJson(res, 403, { ok: false, error: `Complete and submit Level ${lvlNum - 1} before submitting Level ${lvlNum}.` });
      }

      const answers = Array.isArray(body.answers) ? body.answers.slice(0, 40) : [];
      if (!answers.length) {
        return sendJson(res, 400, { ok: false, error: 'No answers found to submit.' });
      }

      const dbLvl = store.levels[lvlNum] || store.levels[String(lvlNum)];
      const qLabelMap = {};
      extractLevelQuestions(dbLvl).forEach(([qId, qLabel]) => {
        qLabelMap[qId] = qLabel;
      });

      const requiredIds = Object.keys(qLabelMap);
      const answerById = new Map();
      let overLimitId = null;
      answers.forEach((item) => {
        if (!item) return;
        const qid = String(item.id || '').slice(0, 24);
        if (!Object.hasOwn(qLabelMap, qid)) return;
        const ansText = String(item.answer || '').trim().slice(0, 4000);
        if (ansText.length > 0) {
          if (ansText.length > 200 && !overLimitId) overLimitId = qid;
          answerById.set(qid, {
            id: qid,
            question: String(qLabelMap[qid]).slice(0, 300),
            answer: ansText
          });
        }
      });

      if (overLimitId) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Each answer must be at most 200 characters.'
        });
      }

      const missingIds = requiredIds.filter((qid) => !answerById.has(qid));
      if (requiredIds.length === 0 || missingIds.length > 0) {
        return sendJson(res, 400, {
          ok: false,
          error: `Please enter all ${requiredIds.length} answers before submitting (${missingIds.length} remaining).`
        });
      }

      const cleanAnswers = requiredIds.map((qid) => answerById.get(qid));

      const safeInvSlug = String(p.investigationId || '').replace(/[^A-Z0-9_-]/gi, '').slice(0, 48);
      const entry = {
        id: 'sub_' + safeInvSlug + '_L' + lvlNum,
        vid,
        name: p.name,
        email: p.email,
        mobile: p.mobile,
        college: p.college,
        investigationId: p.investigationId,
        level: String(lvlNum),
        answers: cleanAnswers,
        submittedAt: new Date().toISOString()
      };

      const lvlStr = String(lvlNum);
      const beforeSubs = store.submissions.length;
      store.submissions = store.submissions.filter(
        (s) => !(String(s.investigationId || '').toUpperCase() === p.investigationId && String(s.level) === lvlStr)
      );
      const replacedExisting = store.submissions.length < beforeSubs;
      store.submissions.push(entry);

      if (!Array.isArray(p.completedLevels)) p.completedLevels = [];
      if (!p.completedLevels.includes(lvlNum)) p.completedLevels.push(lvlNum);
      p.unlockedLevel = Math.max(unlocked, Math.min(5, lvlNum + 1));
      participantSyncedAt.set(p.investigationId, Date.now());

      if (vid) {
        recordVisitor(vid, req, `level-${lvlNum}.html`, p.name, p.email, p.investigationId, false, true);
      }
      flushStoreAsync();
      if (IS_VERCEL) {
        await Promise.all([
          db.insertSubmission(entry),
          db.upsertParticipant(p)
        ]);
      } else {
        db.insertSubmission(entry);
        db.upsertParticipant(p);
      }
      broadcastAdminSnapshot();

      const nextLevelData = lvlNum < 5 ? (store.levels[lvlNum + 1] || store.levels[String(lvlNum + 1)] || null) : null;
      const completedAll = isParticipantCompleted(p);

      return sendJson(res, 200, {
        ok: true,
        id: entry.id,
        submittedAt: entry.submittedAt,
        replacedExisting,
        unlockedLevel: p.unlockedLevel,
        completedLevels: p.completedLevels,
        eventCompleted: completedAll,
        participantId: p.investigationId,
        participantName: p.name,
        nextLevel: nextLevelData
      });
    }

    // Final Chapter: Record surprise modal opened
    if (req.method === 'POST' && pathname === '/api/surprise/open') {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      if (tok && tok.invId) await ensureFreshParticipant(tok.invId, false);
      const sess = getParticipantSession(req);
      if (!sess) {
        return sendJson(res, 401, { ok: false, error: 'Investigation session not verified.' });
      }
      if (!isParticipantCompleted(sess.profile)) {
        return sendJson(res, 403, { ok: false, error: 'Complete all 5 levels before unlocking the Final Chapter.' });
      }
      const invId = sess.profile.investigationId;
      const cachedSurprise = Object.hasOwn(store.surprises, invId) ? store.surprises[invId] : null;
      const now = new Date().toISOString();
      let record = cachedSurprise || {
        participantId: invId,
        eventId: EVENT_ID,
        openedAt: now,
        completedAt: null
      };

      const [existingState, upsertRes] = await Promise.all([
        getFinalState(invId),
        cachedSurprise ? Promise.resolve({ ok: true }) : db.upsertSurprise(record)
      ]);
      if (upsertRes && !upsertRes.ok) {
        return sendJson(res, 502, { ok: false, error: 'Could not save surprise state: ' + upsertRes.error });
      }
      if (existingState && existingState.surprise) {
        record = existingState.surprise;
      }
      store.surprises[invId] = record;
      flushStoreAsync();
      return sendJson(res, 200, {
        ok: true,
        participantId: invId,
        participantName: sess.profile.name,
        surprise: record,
        feedback: existingState ? existingState.feedback : null,
        certificate: existingState ? existingState.certificate : null
      });
    }

    // Final Chapter: Record final screen / appreciation journey completed
    if (req.method === 'POST' && pathname === '/api/surprise/complete') {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      if (tok && tok.invId) await ensureFreshParticipant(tok.invId, false);
      const sess = getParticipantSession(req);
      if (!sess) {
        return sendJson(res, 401, { ok: false, error: 'Investigation session not verified.' });
      }
      if (!isParticipantCompleted(sess.profile)) {
        return sendJson(res, 403, { ok: false, error: 'Complete all 5 levels first.' });
      }
      const invId = sess.profile.investigationId;
      const existingState = await getFinalState(invId);
      const now = new Date().toISOString();
      const record = {
        participantId: invId,
        eventId: EVENT_ID,
        openedAt: (existingState.surprise && existingState.surprise.openedAt) || now,
        completedAt: (existingState.surprise && existingState.surprise.completedAt) || now
      };
      const dbRes = await db.upsertSurprise(record);
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, { ok: false, error: 'Could not save final completion state: ' + dbRes.error });
      }
      store.surprises[invId] = record;
      flushStoreAsync();
      return sendJson(res, 200, {
        ok: true,
        participantId: invId,
        participantName: sess.profile.name,
        surprise: record,
        feedback: existingState.feedback || null,
        certificate: existingState.certificate || null
      });
    }

    // Final Chapter: Submit Feedback (1 submission per participant per event)
    if (req.method === 'POST' && pathname === '/api/feedback') {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      if (tok && tok.invId) await ensureFreshParticipant(tok.invId, false);
      const sess = getParticipantSession(req);
      if (!sess) {
        return sendJson(res, 401, { ok: false, error: 'Investigation session not verified.' });
      }
      if (!isParticipantCompleted(sess.profile)) {
        return sendJson(res, 403, { ok: false, error: 'Complete all 5 levels before submitting event feedback.' });
      }
      const invId = sess.profile.investigationId;
      const existingState = await getFinalState(invId);
      if (existingState.feedback) {
        return sendJson(res, 409, { ok: false, error: 'Your feedback has already been recorded for this event.' });
      }

      const body = await readJsonBody(req);
      const rating = Number(body.rating);
      const difficulty = String(body.difficulty || '').trim();
      const enjoyed = String(body.enjoyed || '').trim();
      const improvement = String(body.improvement || '').trim().slice(0, 2000);
      const comments = String(body.comments || '').trim().slice(0, 2000);

      const allowedDifficulty = ['Too Easy', 'Just Right', 'Challenging', 'Too Difficult'];
      const allowedEnjoyed = [
        'Mystery and investigation concept',
        'Finding clues',
        'Research and problem-solving',
        'Multiple levels',
        'Overall experience'
      ];

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return sendJson(res, 400, { ok: false, error: 'Please choose an overall experience rating from 1 to 5 stars.' });
      }
      if (!allowedDifficulty.includes(difficulty)) {
        return sendJson(res, 400, { ok: false, error: 'Please select how you would rate the difficulty.' });
      }
      if (!allowedEnjoyed.includes(enjoyed)) {
        return sendJson(res, 400, { ok: false, error: 'Please select what you enjoyed most.' });
      }

      const record = {
        id: 'fb_' + crypto.randomBytes(6).toString('hex'),
        participantId: invId,
        eventId: EVENT_ID,
        rating,
        difficulty,
        enjoyed,
        improvement,
        comments,
        submittedAt: new Date().toISOString()
      };

      const dbRes = await db.insertFeedback(record);
      if (dbRes && dbRes.duplicate) {
        return sendJson(res, 409, { ok: false, error: 'Your feedback has already been recorded for this event.' });
      }
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, { ok: false, error: 'Could not save feedback: ' + dbRes.error });
      }

      store.feedbacks[invId] = record;
      flushStoreAsync();
      broadcastAdminSnapshot();
      return sendJson(res, 200, { ok: true, feedback: record });
    }

    // Final Chapter: Unlock or Retrieve Unique Certificate of Participation
    if (req.method === 'POST' && pathname === '/api/certificate/unlock') {
      const tok = (IS_VERCEL && db.mode === 'supabase') ? verifyToken(parseCookies(req).ergons_inv) : null;
      if (tok && tok.invId) await ensureFreshParticipant(tok.invId, false);
      const sess = getParticipantSession(req);
      if (!sess) {
        return sendJson(res, 401, { ok: false, error: 'Investigation session not verified.' });
      }
      if (!isParticipantCompleted(sess.profile)) {
        return sendJson(res, 403, { ok: false, error: 'Cannot generate certificate: all 5 levels must be completed and verified first.' });
      }

      const invId = sess.profile.investigationId;
      const existingState = await getFinalState(invId);
      if (existingState.certificate) {
        return sendJson(res, 200, { ok: true, certificate: existingState.certificate, existing: true });
      }

      const certRecord = {
        certificateId: 'ERG-CERT-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
        participantId: invId,
        eventId: EVENT_ID,
        participantName: sess.profile.name,
        issueDate: new Date().toISOString(),
        verificationStatus: 'VERIFIED'
      };

      const dbRes = await db.insertCertificate(certRecord);
      if (dbRes && dbRes.duplicate) {
        const refetched = await getFinalState(invId);
        if (refetched.certificate) {
          return sendJson(res, 200, { ok: true, certificate: refetched.certificate, existing: true });
        }
        return sendJson(res, 409, { ok: false, error: 'Certificate already issued for this Investigation ID.' });
      }
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, { ok: false, error: 'Could not issue certificate: ' + dbRes.error });
      }

      store.certificates[invId] = certRecord;
      flushStoreAsync();
      broadcastAdminSnapshot();
      return sendJson(res, 200, { ok: true, certificate: certRecord, existing: false });
    }

    // Public: Verify Certificate Authenticity by Certificate ID (no private PII exposed)
    if (req.method === 'GET' && pathname === '/api/verify-certificate') {
      await ensureDbConnected();
      const rawId = String(parsedUrl.searchParams.get('id') || '').trim().toUpperCase().slice(0, 48);
      if (!rawId) {
        return sendJson(res, 400, { ok: false, valid: false, error: 'Certificate ID is required.' });
      }

      let found = Object.values(store.certificates || {}).find(
        (c) => String(c.certificateId || '').toUpperCase() === rawId
      ) || null;
      if (!found && db.mode === 'supabase') {
        found = await db.fetchCertificateById(rawId);
        if (found && found.participantId) {
          store.certificates[found.participantId] = found;
        }
      }
      if (!found) {
        return sendJson(res, 404, { ok: false, valid: false, error: 'No verified certificate matches ID ' + rawId + '.' });
      }
      return sendJson(res, 200, {
        ok: true,
        valid: String(found.verificationStatus || 'VERIFIED').toUpperCase() === 'VERIFIED',
        certificate: {
          certificateId: found.certificateId,
          participantName: found.participantName,
          eventId: found.eventId,
          eventName: 'The Ergons Files — An Online Mystery & Investigation Challenge',
          organizer: 'Ergons Community',
          issueDate: found.issueDate,
          verificationStatus: found.verificationStatus || 'VERIFIED'
        }
      });
    }

    // Admin: Login (rate-limited + SHA-256 timingSafeEqual)
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      if (!ADMIN_KEY || ADMIN_KEY.length < 8) {
        return sendJson(res, 503, { ok: false, error: 'ADMIN_KEY environment variable is not configured on the server.' });
      }
      const ip = getClientIp(req);
      if (!checkRateLimit('admin-login', ip, 8, 5 * 60 * 1000)) {
        return sendJson(res, 429, { ok: false, error: 'Too many login attempts. Please wait 5 minutes.' });
      }
      const body = await readJsonBody(req);
      const key = String(body.passcode || '');
      if (!crypto.timingSafeEqual(sha256Buf(key), sha256Buf(ADMIN_KEY))) {
        return sendJson(res, 401, { ok: false, error: 'Invalid admin passcode.' });
      }
      db.warmUp();
      const token = signToken({
        role: 'admin',
        jti: crypto.randomBytes(12).toString('hex'),
        exp: Date.now() + 12 * 60 * 60 * 1000
      });
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildCookieHeader('ergons_admin', token, req, { sameSite: 'Strict', maxAge: 43200 }) }
      );
    }

    // Admin: Logout (revokes server token JTI)
    if (req.method === 'POST' && pathname === '/api/admin/logout') {
      const tok = getAdminTokenPayload(req);
      if (tok && tok.jti) revokedAdminJtis.add(tok.jti);
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildCookieHeader('ergons_admin', '', req, { sameSite: 'Strict', maxAge: 0 }) }
      );
    }

    // Admin: Dashboard snapshot
    if (req.method === 'GET' && pathname === '/api/admin/dashboard') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureAdminSnapshotFresh(parsedUrl.searchParams.get('fresh') === '1');
      return sendJson(res, 200, Object.assign({ ok: true }, buildAdminSnapshot()));
    }

    // Admin: Lazy-load full answers for one submission (for Eye icon modal)
    const subDetailMatch = req.method === 'GET' && pathname.match(/^\/api\/admin\/submissions\/([^/]+)$/);
    if (subDetailMatch) {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      const subId = decodeURIComponent(subDetailMatch[1]);
      if (subId === 'export') {
        const exported = await db.fetchAllSubmissionsForExport();
        const rows = exported || store.submissions;
        if (exported) store.submissions = exported;
        return sendJson(res, 200, { ok: true, submissions: rows });
      }
      let found = (store.submissions || []).find((s) => s.id === subId);
      if (!found || !Array.isArray(found.answers)) {
        const remote = await db.fetchSubmissionById(subId);
        if (remote) {
          found = remote;
          const idx = (store.submissions || []).findIndex((s) => s.id === subId);
          if (idx >= 0) store.submissions[idx] = remote;
        }
      }
      if (!found) {
        return sendJson(res, 404, { ok: false, error: 'Submission not found.' });
      }
      return sendJson(res, 200, { ok: true, submission: found });
    }

    // Admin: SSE live stream
    if (req.method === 'GET' && pathname === '/api/admin/stream') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureAdminSnapshotFresh(false);
      res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }));
      if (IS_VERCEL) {
        writeSse(res, 'snapshot', buildAdminSnapshot());
        writeSse(res, 'serverless', { ok: true });
        res.end();
        return;
      }
      adminStreams.add(res);
      writeSse(res, 'snapshot', buildAdminSnapshot());

      const keepAlive = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (e) {}
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        adminStreams.delete(res);
      });
      return;
    }

    // Admin: Add / Update Registered Participant ID (blank ID auto-generates random alphanumeric ID)
    if (req.method === 'POST' && pathname === '/api/admin/participants') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureDbConnected();
      const body = await readJsonBody(req);
      let id = String(body.investigationId || '').trim().toUpperCase().slice(0, 64);
      const name = String(body.name || '').trim().slice(0, 80);
      const mobile = String(body.mobile || '').trim().slice(0, 32);
      const email = String(body.email || '').trim().slice(0, 120);
      const college = String(body.college || '').trim().slice(0, 140);

      if (!name || !email) {
        return sendJson(res, 400, { ok: false, error: 'Name and Email are required.' });
      }
      if (!id) {
        id = generateRandomInvestigationId(store.participants);
      }

      const existing = Object.hasOwn(store.participants, id)
        ? store.participants[id]
        : await ensureFreshParticipant(id, false);
      const prevParticipant = existing ? Object.assign({}, existing) : null;
      const nextParticipant = {
        investigationId: id,
        name,
        mobile: mobile || '—',
        email,
        college: college || '—',
        verified: existing ? Boolean(existing.verified) : false,
        nameUpdatedAt: existing ? existing.nameUpdatedAt : null,
        unlockedLevel: existing ? (existing.unlockedLevel || 1) : 1,
        completedLevels: existing && Array.isArray(existing.completedLevels) ? existing.completedLevels : []
      };
      const dbRes = await db.upsertParticipant(nextParticipant);
      if (dbRes && !dbRes.ok) {
        if (prevParticipant) store.participants[id] = prevParticipant;
        return sendJson(res, 502, {
          ok: false,
          error: 'Could not save participant to Supabase: ' + dbRes.error
        });
      }
      store.participants[id] = nextParticipant;
      participantSyncedAt.set(id, Date.now());
      adminRefreshedAt = 0;
      flushStoreAsync();
      broadcastParticipantChanged(id);
      broadcastAdminSnapshot();
      return sendJson(res, 200, { ok: true, participant: store.participants[id] });
    }

    // Admin: Bulk CSV Import with automatic random alphanumeric ID generation (e.g. ERG-H3J7K)
    if (req.method === 'POST' && pathname === '/api/admin/participants/bulk') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureDbConnected();
      if (IS_VERCEL && db.mode === 'supabase') {
        await ensureAdminSnapshotFresh(false);
      }
      const body = await readJsonBody(req, 1024 * 1024);
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
      if (!rows.length) {
        return sendJson(res, 400, { ok: false, error: 'No valid CSV participant rows provided.' });
      }

      const emailToId = new Map();
      Object.values(store.participants || {}).forEach((p) => {
        if (p && p.email) emailToId.set(String(p.email).trim().toLowerCase(), p.investigationId);
      });

      const stagedMap = Object.assign({}, store.participants);
      const upserts = [];
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const raw of rows) {
        if (!raw || typeof raw !== 'object') {
          skipped++;
          continue;
        }
        const name = String(raw.name || '').trim().slice(0, 80);
        const email = String(raw.email || '').trim().slice(0, 120);
        const mobile = String(raw.mobile || '').trim().slice(0, 32);
        const college = String(raw.college || '').trim().slice(0, 140);
        let id = String(raw.investigationId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 64);

        if (!name || !email) {
          skipped++;
          continue;
        }

        const emailKey = email.toLowerCase();
        if (!id && emailToId.has(emailKey)) {
          id = emailToId.get(emailKey);
        }
        if (!id) {
          id = generateRandomInvestigationId(stagedMap);
        }

        const existing = Object.hasOwn(stagedMap, id) ? stagedMap[id] : null;
        if (existing) updated++;
        else created++;

        const rec = {
          investigationId: id,
          name,
          mobile: mobile || (existing ? existing.mobile : '—') || '—',
          email,
          college: college || (existing ? existing.college : '—') || '—',
          verified: existing ? Boolean(existing.verified) : false,
          nameUpdatedAt: existing ? existing.nameUpdatedAt : null,
          unlockedLevel: existing ? (existing.unlockedLevel || 1) : 1,
          completedLevels: existing && Array.isArray(existing.completedLevels) ? existing.completedLevels : []
        };
        stagedMap[id] = rec;
        emailToId.set(emailKey, id);
        upserts.push(rec);
      }

      if (!upserts.length) {
        return sendJson(res, 400, { ok: false, error: 'No rows had both Name and Email columns.' });
      }

      const dbRes = await db.upsertParticipantsBatch(upserts);
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, {
          ok: false,
          error: 'Could not import CSV participants to Supabase: ' + dbRes.error
        });
      }

      const now = Date.now();
      upserts.forEach((p) => {
        store.participants[p.investigationId] = p;
        participantSyncedAt.set(p.investigationId, now);
      });
      adminRefreshedAt = 0;
      flushStoreAsync();
      broadcastAdminSnapshot();
      return sendJson(res, 200, {
        ok: true,
        created,
        updated,
        skipped,
        participants: upserts
      });
    }

    // Admin: Delete Participant Session & Reset All Progress for an Investigation ID
    if (req.method === 'POST' && pathname === '/api/admin/participants/reset-session') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureDbConnected();
      const body = await readJsonBody(req);
      const id = String(body.investigationId || '').trim().toUpperCase().slice(0, 64);
      if (!id) {
        return sendJson(res, 400, { ok: false, error: 'Investigation ID is required.' });
      }
      const existing = await ensureFreshParticipant(id, false);
      if (!existing) {
        return sendJson(res, 404, { ok: false, error: 'Participant ID not found.' });
      }
      const resetProfile = Object.assign({}, existing, {
        verified: false,
        nameUpdatedAt: null,
        unlockedLevel: 1,
        completedLevels: []
      });

      const [pRes, sRes, fRes] = await Promise.all([
        db.upsertParticipant(resetProfile),
        db.deleteSubmissionsForParticipant(id),
        db.deleteFinalExperienceForParticipant(id, EVENT_ID)
      ]);
      if ((pRes && !pRes.ok) || (sRes && !sRes.ok) || (fRes && !fRes.ok)) {
        const err = (pRes && pRes.error) || (sRes && sRes.error) || (fRes && fRes.error) || 'Database error';
        return sendJson(res, 502, { ok: false, error: 'Could not reset session in Supabase: ' + err });
      }

      store.participants[id] = resetProfile;
      delete store.surprises[id];
      delete store.feedbacks[id];
      delete store.certificates[id];
      const beforeSubs = store.submissions.length;
      store.submissions = store.submissions.filter(
        (s) => String(s.investigationId || '').toUpperCase() !== id
      );
      const removedSubmissions = beforeSubs - store.submissions.length;

      Object.values(store.visitors || {}).forEach((v) => {
        if (String(v.investigationId || '').toUpperCase() === id) {
          v.investigationId = '';
          v.name = '';
          v.email = '';
        }
      });

      participantSyncedAt.set(id, Date.now());
      adminRefreshedAt = 0;
      flushStoreAsync();
      broadcastParticipantChanged(id);
      broadcastAdminSnapshot();
      return sendJson(res, 200, {
        ok: true,
        participant: resetProfile,
        removedSubmissions
      });
    }

    // Admin: Change Event State
    if (req.method === 'POST' && pathname === '/api/admin/event') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureDbConnected();
      const body = await readJsonBody(req);
      const nextState = body.eventState;
      if (!['not_started', 'started', 'closed'].includes(nextState)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid event state' });
      }
      const nextUpdatedAt = new Date().toISOString();
      const dbRes = await db.saveEventState(nextState, nextUpdatedAt);
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, {
          ok: false,
          error: 'Could not save event state to Supabase: ' + dbRes.error
        });
      }
      store.eventState = nextState;
      store.updatedAt = nextUpdatedAt;
      eventConfigSyncedAt = Date.now();
      adminRefreshedAt = 0;
      flushStoreAsync();
      broadcastEventState();
      return sendJson(res, 200, { ok: true, eventState: store.eventState, updatedAt: store.updatedAt });
    }

    // Admin: Reconnect / re-check Supabase tables
    if (req.method === 'POST' && pathname === '/api/admin/reconnect-db') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      const status = await db.init(store, DEFAULT_LEVELS);
      const now = Date.now();
      eventConfigSyncedAt = now;
      adminRefreshedAt = now;
      flushStoreAsync();
      broadcastAdminSnapshot();
      return sendJson(res, 200, { ok: true, dbStatus: status });
    }

    // Admin: Clear records
    if (req.method === 'POST' && pathname === '/api/admin/clear') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      }
      await ensureDbConnected();
      const body = await readJsonBody(req);
      let dbRes = { ok: true };
      if (body.target === 'visitors') {
        store.visitors = {};
        dbRes = await db.clearTable('visitors');
      } else if (body.target === 'submissions') {
        store.submissions = [];
        dbRes = await db.clearTable('submissions');
      }
      if (dbRes && !dbRes.ok) {
        return sendJson(res, 502, { ok: false, error: 'Database clear failed: ' + dbRes.error });
      }
      adminRefreshedAt = 0;
      flushStoreAsync();
      broadcastAdminSnapshot();
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET') {
      return serveStatic(req, res, pathname);
    }

    res.writeHead(405, SECURITY_HEADERS);
    res.end('Method not allowed');
  } catch (err) {
    console.error('Request error:', err);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  }
}

module.exports = handleRequest;

if (require.main === module) {
  (async function startServer() {
    await ensureDbConnected();
    const server = http.createServer(handleRequest);
    server.listen(PORT, HOST, () => {
      console.log(`The Ergons Files server running at http://${HOST}:${PORT}`);
      console.log(`Admin dashboard at http://${HOST}:${PORT}/admin`);
      console.log(`Database mode: ${db.getStatus().mode} (${db.getStatus().message})`);
    });
  })();
}
