/**
 * The Ergons Files — Supabase REST Persistence Adapter with Local JSON Fallback
 * Zero-dependency client using Node.js built-in fetch().
 * Keeps SUPABASE_URL, keys, and passwords strictly on the server.
 */
'use strict';

const fs = require('fs');
const path = require('path');

function loadDotEnv(rootDir) {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch (e) {}
}

class ErgonsDB {
  constructor(rootDir) {
    loadDotEnv(rootDir);
    this.url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    this.secretKey = process.env.SUPABASE_SECRET_KEY || '';
    this.publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || '';
    this.apiKey = this.secretKey || this.publishableKey;
    this.mode = this.hasConfig() ? 'supabase' : 'local_fallback'; // 'supabase' | 'local_fallback'
    this.rlsBlocked = false;
    this.statusMessage = this.hasConfig()
      ? 'Connected to Supabase PostgreSQL'
      : 'Using local data/store.json';
    this._warmedAt = 0;
  }

  hasConfig() {
    return Boolean(this.url && this.apiKey);
  }

  headers(extra) {
    return Object.assign(
      {
        apikey: this.apiKey,
        Authorization: 'Bearer ' + this.apiKey,
        'Content-Type': 'application/json'
      },
      extra || {}
    );
  }

  async request(restPath, options) {
    const res = await fetch(
      this.url + '/rest/v1/' + restPath,
      Object.assign(
        {
          signal: AbortSignal.timeout(5000),
          headers: this.headers(options && options.headers)
        },
        options || {}
      )
    );
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (e) {}
    return { ok: res.ok, status: res.status, data: json, raw: text };
  }

  async init(store, defaultLevels) {
    if (!this.hasConfig()) {
      this.mode = 'local_fallback';
      this.statusMessage = 'No Supabase URL/key configured — using local data/store.json';
      return this.getStatus();
    }

    try {
      const [cfgRes, partRes, visRes, subRes, lvlRes] = await Promise.all([
        this.request('event_config?id=eq.main&select=id,event_state,updated_at'),
        this.request('participants?select=investigation_id,name,mobile,email,college,verified,name_updated_at,unlocked_level,completed_levels'),
        this.request('visitors?select=vid,name,email,investigation_id,ip,user_agent,first_seen_at,last_seen_at,current_page,visit_count&order=last_seen_at.desc&limit=150'),
        this.request('submissions?select=id,vid,investigation_id,name,email,mobile,college,level,answers,submitted_at&order=submitted_at.desc&limit=150'),
        this.request('levels?select=level_number,title,stamp,subtitle,notes,pages&order=level_number.asc')
      ]);

      const firstErr = [cfgRes, partRes, visRes, subRes, lvlRes].find((r) => !r.ok);
      if (firstErr) {
        this.mode = 'local_fallback';
        const msg = (firstErr.data && firstErr.data.message) || firstErr.raw || ('HTTP ' + firstErr.status);
        this.statusMessage = `Supabase fallback (${msg})`;
        console.warn('[DB] Supabase not ready:', msg);
        return this.getStatus();
      }

      if (Array.isArray(cfgRes.data) && cfgRes.data.length > 0) {
        store.eventState = cfgRes.data[0].event_state || 'not_started';
        store.updatedAt = cfgRes.data[0].updated_at || store.updatedAt;
      }

      if (Array.isArray(partRes.data) && partRes.data.length > 0) {
        const mapped = {};
        for (const row of partRes.data) {
          mapped[row.investigation_id] = {
            investigationId: row.investigation_id,
            name: row.name,
            mobile: row.mobile || '—',
            email: row.email,
            college: row.college || '—',
            verified: Boolean(row.verified),
            nameUpdatedAt: row.name_updated_at || null,
            unlockedLevel: row.unlocked_level || 1,
            completedLevels: Array.isArray(row.completed_levels) ? row.completed_levels : []
          };
        }
        store.participants = mapped;
      } else if (store.participants && Object.keys(store.participants).length > 0) {
        // Push local participants to empty Supabase table in parallel
        const seedRes = await Promise.all(
          Object.values(store.participants).map((p) => this.upsertParticipantForced(p))
        );
        const failed = seedRes.find((r) => r && !r.ok);
        if (failed && String(failed.error || '').includes('row-level security')) {
          this.rlsBlocked = true;
        }
      }

      if (Array.isArray(visRes.data)) {
        const visMap = {};
        for (const row of visRes.data) {
          visMap[row.vid] = {
            vid: row.vid,
            name: row.name || '',
            email: row.email || '',
            investigationId: row.investigation_id || '',
            ip: row.ip || '',
            userAgent: row.user_agent || '',
            firstSeenAt: row.first_seen_at,
            lastSeenAt: row.last_seen_at,
            currentPage: row.current_page || 'index.html',
            visitCount: row.visit_count || 1
          };
        }
        store.visitors = visMap;
      }

      if (Array.isArray(subRes.data)) {
        store.submissions = subRes.data.map((row) => ({
          id: row.id,
          vid: row.vid || '',
          investigationId: row.investigation_id || '',
          name: row.name,
          email: row.email,
          mobile: row.mobile || '',
          college: row.college || '',
          level: row.level,
          answers: Array.isArray(row.answers) ? row.answers : [],
          submittedAt: row.submitted_at
        }));
      }

      if (Array.isArray(lvlRes.data) && lvlRes.data.length > 0) {
        const lvlMap = {};
        for (const row of lvlRes.data) {
          lvlMap[row.level_number] = {
            level_number: row.level_number,
            title: row.title,
            stamp: row.stamp,
            subtitle: row.subtitle || '',
            notes: Array.isArray(row.notes) ? row.notes : [],
            pages: Array.isArray(row.pages) ? row.pages : []
          };
        }
        store.levels = lvlMap;
      } else if (Array.isArray(defaultLevels) && defaultLevels.length > 0) {
        // Auto-seed all 5 levels into Supabase public.levels in parallel on first connection
        const lvlMap = {};
        for (const lvl of defaultLevels) {
          lvlMap[lvl.level_number] = lvl;
        }
        store.levels = lvlMap;
        await Promise.all(defaultLevels.map((lvl) => this.upsertLevelForced(lvl)));
      }

      this.mode = 'supabase';
      this.statusMessage = this.rlsBlocked
        ? 'Supabase RLS blocking writes — add SUPABASE_SECRET_KEY (sb_secret_...) to .env / Vercel Env Vars'
        : 'Connected to Supabase PostgreSQL';
      console.log('[DB]', this.statusMessage);
      return this.getStatus();
    } catch (err) {
      this.mode = 'local_fallback';
      this.statusMessage = 'Supabase unreachable (' + err.message + ') — using local data/store.json';
      console.warn('[DB]', this.statusMessage);
      return this.getStatus();
    }
  }

  // Ultra-fast participant-path cold bootstrap (skips loading visitors/submissions tables)
  async initFast(store, defaultLevels) {
    if (!this.hasConfig()) {
      this.mode = 'local_fallback';
      this.statusMessage = 'No Supabase URL/key configured — using local data/store.json';
      return this.getStatus();
    }
    try {
      const [cfgRes, lvlRes, partCheckRes] = await Promise.all([
        this.request('event_config?id=eq.main&select=id,event_state,updated_at'),
        this.request('levels?select=level_number,title,stamp,subtitle,notes,pages&order=level_number.asc'),
        this.request('participants?select=investigation_id&limit=1')
      ]);
      const firstErr = [cfgRes, lvlRes, partCheckRes].find((r) => !r.ok);
      if (firstErr) {
        this.mode = 'local_fallback';
        const msg = (firstErr.data && firstErr.data.message) || firstErr.raw || ('HTTP ' + firstErr.status);
        this.statusMessage = `Supabase fallback (${msg})`;
        return this.getStatus();
      }
      if (Array.isArray(cfgRes.data) && cfgRes.data.length > 0) {
        store.eventState = cfgRes.data[0].event_state || 'not_started';
        store.updatedAt = cfgRes.data[0].updated_at || store.updatedAt;
      }
      if (Array.isArray(lvlRes.data) && lvlRes.data.length > 0) {
        const lvlMap = {};
        for (const row of lvlRes.data) {
          lvlMap[row.level_number] = {
            level_number: row.level_number,
            title: row.title,
            stamp: row.stamp,
            subtitle: row.subtitle || '',
            notes: Array.isArray(row.notes) ? row.notes : [],
            pages: Array.isArray(row.pages) ? row.pages : []
          };
        }
        store.levels = lvlMap;
      } else if (Array.isArray(defaultLevels) && defaultLevels.length > 0) {
        const lvlMap = {};
        for (const lvl of defaultLevels) lvlMap[lvl.level_number] = lvl;
        store.levels = lvlMap;
        await Promise.all(defaultLevels.map((lvl) => this.upsertLevelForced(lvl)));
      }
      if (Array.isArray(partCheckRes.data) && partCheckRes.data.length === 0 && store.participants) {
        const seedRes = await Promise.all(
          Object.values(store.participants).map((p) => this.upsertParticipantForced(p))
        );
        const failed = seedRes.find((r) => r && !r.ok);
        if (failed && String(failed.error || '').includes('row-level security')) {
          this.rlsBlocked = true;
        }
      }
      this.mode = 'supabase';
      this.statusMessage = this.rlsBlocked
        ? 'Supabase RLS blocking writes — add SUPABASE_SECRET_KEY (sb_secret_...) to .env / Vercel Env Vars'
        : 'Connected to Supabase PostgreSQL';
      return this.getStatus();
    } catch (err) {
      this.mode = 'local_fallback';
      this.statusMessage = 'Supabase unreachable (' + err.message + ') — using local data/store.json';
      return this.getStatus();
    }
  }

  // Never send Supabase URL or keys to any client endpoint
  getStatus() {
    return {
      mode: this.mode,
      message: this.statusMessage,
      hasSecretKey: Boolean(this.secretKey),
      rlsBlocked: Boolean(this.rlsBlocked)
    };
  }

  async fetchEventConfig() {
    if (this.mode !== 'supabase') return null;
    try {
      const res = await this.request('event_config?id=eq.main&select=event_state,updated_at');
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        return {
          eventState: res.data[0].event_state || 'not_started',
          updatedAt: res.data[0].updated_at || null
        };
      }
    } catch (e) {}
    return null;
  }

  async fetchParticipantById(invId) {
    if (this.mode !== 'supabase' || !invId) return null;
    try {
      const res = await this.request(
        `participants?investigation_id=eq.${encodeURIComponent(invId)}&select=investigation_id,name,mobile,email,college,verified,name_updated_at,unlocked_level,completed_levels&limit=1`
      );
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        const row = res.data[0];
        return {
          investigationId: row.investigation_id,
          name: row.name,
          mobile: row.mobile || '—',
          email: row.email,
          college: row.college || '—',
          verified: Boolean(row.verified),
          nameUpdatedAt: row.name_updated_at || null,
          unlockedLevel: row.unlocked_level || 1,
          completedLevels: Array.isArray(row.completed_levels) ? row.completed_levels : []
        };
      }
    } catch (e) {}
    return null;
  }

  warmUp() {
    if (this.mode !== 'supabase') return;
    if (Date.now() - this._warmedAt < 30000) return;
    this._warmedAt = Date.now();
    this.request('event_config?id=eq.main&select=id').catch(() => {});
  }

  async refreshAdminData(store) {
    if (this.mode !== 'supabase') return false;
    try {
      const [cfgRes, partRes, visRes, subRes] = await Promise.all([
        this.request('event_config?id=eq.main&select=event_state,updated_at'),
        this.request('participants?select=investigation_id,name,mobile,email,college,verified,name_updated_at,unlocked_level,completed_levels'),
        this.request('visitors?select=vid,name,email,investigation_id,ip,user_agent,first_seen_at,last_seen_at,current_page,visit_count&order=last_seen_at.desc&limit=60'),
        this.request('submissions?select=id,vid,investigation_id,name,email,mobile,college,level,submitted_at&order=submitted_at.desc&limit=60')
      ]);

      const errRes = [cfgRes, partRes, visRes, subRes].find((r) => !r.ok);
      if (errRes) {
        this.statusMessage = `Supabase read warning (${this.errMsg(errRes, 'HTTP ' + errRes.status)})`;
        return false;
      }

      if (Array.isArray(cfgRes.data) && cfgRes.data.length > 0) {
        store.eventState = cfgRes.data[0].event_state || 'not_started';
        store.updatedAt = cfgRes.data[0].updated_at || store.updatedAt;
      }
      if (Array.isArray(partRes.data)) {
        const mapped = {};
        for (const row of partRes.data) {
          mapped[row.investigation_id] = {
            investigationId: row.investigation_id,
            name: row.name,
            mobile: row.mobile || '—',
            email: row.email,
            college: row.college || '—',
            verified: Boolean(row.verified),
            nameUpdatedAt: row.name_updated_at || null,
            unlockedLevel: row.unlocked_level || 1,
            completedLevels: Array.isArray(row.completed_levels) ? row.completed_levels : []
          };
        }
        store.participants = mapped;
      }
      if (visRes.data && Array.isArray(visRes.data)) {
        const visMap = {};
        for (const row of visRes.data) {
          visMap[row.vid] = {
            vid: row.vid,
            name: row.name || '',
            email: row.email || '',
            investigationId: row.investigation_id || '',
            ip: row.ip || '',
            userAgent: row.user_agent || '',
            firstSeenAt: row.first_seen_at,
            lastSeenAt: row.last_seen_at,
            currentPage: row.current_page || 'index.html',
            visitCount: row.visit_count || 1
          };
        }
        store.visitors = visMap;
      }
      if (Array.isArray(subRes.data)) {
        const cachedAnswersById = new Map();
        (store.submissions || []).forEach((old) => {
          if (old && old.id && Array.isArray(old.answers)) cachedAnswersById.set(old.id, old.answers);
        });
        store.submissions = subRes.data.map((row) => ({
          id: row.id,
          vid: row.vid || '',
          investigationId: row.investigation_id || '',
          name: row.name,
          email: row.email,
          mobile: row.mobile || '',
          college: row.college || '',
          level: row.level,
          answers: cachedAnswersById.has(row.id) ? cachedAnswersById.get(row.id) : null,
          submittedAt: row.submitted_at
        }));
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  async fetchSubmissionById(subId) {
    if (this.mode !== 'supabase' || !subId) return null;
    try {
      const res = await this.request(
        `submissions?id=eq.${encodeURIComponent(subId)}&select=id,vid,investigation_id,name,email,mobile,college,level,answers,submitted_at&limit=1`
      );
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        const row = res.data[0];
        return {
          id: row.id,
          vid: row.vid || '',
          investigationId: row.investigation_id || '',
          name: row.name,
          email: row.email,
          mobile: row.mobile || '',
          college: row.college || '',
          level: row.level,
          answers: Array.isArray(row.answers) ? row.answers : [],
          submittedAt: row.submitted_at
        };
      }
    } catch (e) {}
    return null;
  }

  async fetchAllSubmissionsForExport() {
    if (this.mode !== 'supabase') return null;
    try {
      const res = await this.request(
        'submissions?select=id,vid,investigation_id,name,email,mobile,college,level,answers,submitted_at&order=submitted_at.desc&limit=500'
      );
      if (res.ok && Array.isArray(res.data)) {
        return res.data.map((row) => ({
          id: row.id,
          vid: row.vid || '',
          investigationId: row.investigation_id || '',
          name: row.name,
          email: row.email,
          mobile: row.mobile || '',
          college: row.college || '',
          level: row.level,
          answers: Array.isArray(row.answers) ? row.answers : [],
          submittedAt: row.submitted_at
        }));
      }
    } catch (e) {}
    return null;
  }

  errMsg(res, fallback) {
    return (res && res.data && res.data.message) || (res && res.raw) || fallback || 'Supabase request failed';
  }

  async saveEventState(eventState, updatedAt) {
    if (this.mode !== 'supabase') return { ok: true, local: true };
    try {
      const res = await this.request('event_config?on_conflict=id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{ id: 'main', event_state: eventState, updated_at: updatedAt }])
      });
      if (!res.ok) {
        const error = this.errMsg(res, 'HTTP ' + res.status);
        console.error('[DB] saveEventState failed:', error);
        return { ok: false, error };
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] saveEventState error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  async upsertParticipantForced(p) {
    if (!p) return { ok: false, error: 'Missing participant' };
    try {
      const res = await this.request('participants?on_conflict=investigation_id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{
          investigation_id: p.investigationId,
          name: p.name,
          mobile: p.mobile || '—',
          email: p.email,
          college: p.college || '—',
          verified: Boolean(p.verified),
          name_updated_at: p.nameUpdatedAt || null,
          unlocked_level: p.unlockedLevel || 1,
          completed_levels: Array.isArray(p.completedLevels) ? p.completedLevels : []
        }])
      });
      if (!res.ok) {
        const error = this.errMsg(res, 'HTTP ' + res.status);
        console.error('[DB] upsertParticipant failed:', error);
        return { ok: false, error };
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] upsertParticipant error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  async upsertParticipant(p) {
    if (this.mode !== 'supabase') return { ok: true, local: true };
    return this.upsertParticipantForced(p);
  }

  async upsertParticipantsBatch(list) {
    if (this.mode !== 'supabase' || !Array.isArray(list) || !list.length) {
      return { ok: true, local: true };
    }
    try {
      const payload = list.map((p) => ({
        investigation_id: p.investigationId,
        name: p.name,
        mobile: p.mobile || '—',
        email: p.email,
        college: p.college || '—',
        verified: Boolean(p.verified),
        name_updated_at: p.nameUpdatedAt || null,
        unlocked_level: p.unlockedLevel || 1,
        completed_levels: Array.isArray(p.completedLevels) ? p.completedLevels : []
      }));
      for (let i = 0; i < payload.length; i += 250) {
        const slice = payload.slice(i, i + 250);
        const res = await this.request('participants?on_conflict=investigation_id', {
          method: 'POST',
          headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify(slice)
        });
        if (!res.ok) {
          const error = this.errMsg(res, 'HTTP ' + res.status);
          console.error('[DB] upsertParticipantsBatch failed:', error);
          return { ok: false, error };
        }
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] upsertParticipantsBatch error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  async upsertLevelForced(lvl) {
    if (!lvl) return { ok: false, error: 'Missing level' };
    try {
      const res = await this.request('levels?on_conflict=level_number', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{
          level_number: lvl.level_number,
          title: lvl.title,
          stamp: lvl.stamp,
          subtitle: lvl.subtitle || '',
          notes: Array.isArray(lvl.notes) ? lvl.notes : [],
          pages: Array.isArray(lvl.pages) ? lvl.pages : [],
          updated_at: new Date().toISOString()
        }])
      });
      if (!res.ok) return { ok: false, error: this.errMsg(res, 'HTTP ' + res.status) };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async upsertLevel(lvl) {
    if (this.mode !== 'supabase') return { ok: true, local: true };
    return this.upsertLevelForced(lvl);
  }

  async upsertVisitor(v) {
    if (this.mode !== 'supabase' || !v) return { ok: true, local: true };
    try {
      const res = await this.request('visitors?on_conflict=vid', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{
          vid: v.vid,
          name: v.name || '',
          email: v.email || '',
          investigation_id: v.investigationId || '',
          ip: v.ip || '',
          user_agent: v.userAgent || '',
          first_seen_at: v.firstSeenAt,
          last_seen_at: v.lastSeenAt,
          current_page: v.currentPage || 'index.html',
          visit_count: v.visitCount || 1
        }])
      });
      if (!res.ok) return { ok: false, error: this.errMsg(res, 'HTTP ' + res.status) };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async insertSubmission(s) {
    if (this.mode !== 'supabase' || !s) return { ok: true, local: true };
    try {
      const invId = String(s.investigationId || '').trim().toUpperCase();
      const lvlStr = String(s.level || '').trim();
      const row = [{
        id: s.id,
        vid: s.vid || '',
        investigation_id: invId,
        name: s.name,
        email: s.email,
        mobile: s.mobile || '',
        college: s.college || '',
        level: lvlStr,
        answers: s.answers || [],
        submitted_at: s.submittedAt
      }];

      let res = await this.request('submissions?on_conflict=id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(row)
      });

      // Fallback only if a legacy random-ID row for same (investigation_id, level) triggers 409 unique conflict
      if (!res.ok && res.status === 409 && invId && lvlStr) {
        await this.request(
          `submissions?investigation_id=eq.${encodeURIComponent(invId)}&level=eq.${encodeURIComponent(lvlStr)}`,
          { method: 'DELETE', headers: this.headers({ Prefer: 'return=minimal' }) }
        );
        res = await this.request('submissions?on_conflict=id', {
          method: 'POST',
          headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify(row)
        });
      }

      if (!res.ok) {
        const error = this.errMsg(res, 'HTTP ' + res.status);
        console.error('[DB] insertSubmission failed:', error);
        return { ok: false, error };
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] insertSubmission error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  async clearTable(table) {
    if (this.mode !== 'supabase') return { ok: true, local: true };
    try {
      const col = table === 'visitors' ? 'vid' : 'id';
      const res = await this.request(`${table}?${col}=not.is.null`, {
        method: 'DELETE',
        headers: this.headers({ Prefer: 'return=minimal' })
      });
      if (!res.ok) {
        const error = this.errMsg(res, 'HTTP ' + res.status);
        console.error('[DB] clearTable failed:', error);
        return { ok: false, error };
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] clearTable error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  async deleteSubmissionsForParticipant(invId) {
    if (this.mode !== 'supabase' || !invId) return { ok: true, local: true };
    try {
      const res = await this.request(`submissions?investigation_id=eq.${encodeURIComponent(invId)}`, {
        method: 'DELETE',
        headers: this.headers({ Prefer: 'return=minimal' })
      });
      if (!res.ok) {
        const error = this.errMsg(res, 'HTTP ' + res.status);
        console.error('[DB] deleteSubmissionsForParticipant failed:', error);
        return { ok: false, error };
      }
      return { ok: true };
    } catch (e) {
      console.error('[DB] deleteSubmissionsForParticipant error:', e.message);
      return { ok: false, error: e.message };
    }
  }

  isMissingTableErr(res) {
    const msg = this.errMsg(res, '');
    return res && (res.status === 404 || msg.includes('PGRST205') || msg.includes('Could not find the table'));
  }

  async fetchFinalExperienceState(participantId, eventId) {
    if (this.mode !== 'supabase' || !participantId) return null;
    try {
      const pid = encodeURIComponent(participantId);
      const eid = encodeURIComponent(eventId);
      const [sRes, fRes, cRes] = await Promise.all([
        this.request(`surprises?participant_id=eq.${pid}&event_id=eq.${eid}&select=*&limit=1`),
        this.request(`feedback?participant_id=eq.${pid}&event_id=eq.${eid}&select=*&limit=1`),
        this.request(`certificates?participant_id=eq.${pid}&event_id=eq.${eid}&select=*&limit=1`)
      ]);
      const missingTable = [sRes, fRes, cRes].some((r) => !r.ok && this.isMissingTableErr(r));
      if (missingTable) return null;
      return {
        surprise: (sRes.ok && Array.isArray(sRes.data) && sRes.data[0]) ? {
          participantId: sRes.data[0].participant_id,
          eventId: sRes.data[0].event_id,
          openedAt: sRes.data[0].opened_at,
          completedAt: sRes.data[0].completed_at || null
        } : null,
        feedback: (fRes.ok && Array.isArray(fRes.data) && fRes.data[0]) ? {
          id: fRes.data[0].id,
          participantId: fRes.data[0].participant_id,
          eventId: fRes.data[0].event_id,
          rating: fRes.data[0].rating,
          difficulty: fRes.data[0].difficulty,
          enjoyed: fRes.data[0].enjoyed,
          improvement: fRes.data[0].improvement || '',
          comments: fRes.data[0].comments || '',
          submittedAt: fRes.data[0].submitted_at
        } : null,
        certificate: (cRes.ok && Array.isArray(cRes.data) && cRes.data[0]) ? {
          certificateId: cRes.data[0].certificate_id,
          participantId: cRes.data[0].participant_id,
          eventId: cRes.data[0].event_id,
          participantName: cRes.data[0].participant_name,
          issueDate: cRes.data[0].issue_date,
          verificationStatus: cRes.data[0].verification_status || 'VALID'
        } : null
      };
    } catch (e) {
      return null;
    }
  }

  async upsertSurprise(rec) {
    if (this.mode !== 'supabase' || !rec) return { ok: true, local: true };
    try {
      const res = await this.request('surprises?on_conflict=participant_id,event_id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{
          participant_id: rec.participantId,
          event_id: rec.eventId,
          opened_at: rec.openedAt,
          completed_at: rec.completedAt || null
        }])
      });
      if (!res.ok) {
        if (this.isMissingTableErr(res)) return { ok: true, localFallback: true };
        return { ok: false, error: this.errMsg(res, 'HTTP ' + res.status) };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async insertFeedback(rec) {
    if (this.mode !== 'supabase' || !rec) return { ok: true, local: true };
    try {
      const res = await this.request('feedback', {
        method: 'POST',
        headers: this.headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify([{
          id: rec.id,
          participant_id: rec.participantId,
          event_id: rec.eventId,
          rating: rec.rating,
          difficulty: rec.difficulty,
          enjoyed: rec.enjoyed,
          improvement: rec.improvement || '',
          comments: rec.comments || '',
          submitted_at: rec.submittedAt
        }])
      });
      if (!res.ok) {
        if (this.isMissingTableErr(res)) return { ok: true, localFallback: true };
        const msg = this.errMsg(res, 'HTTP ' + res.status);
        if (res.status === 409 || msg.includes('duplicate key')) {
          return { ok: false, duplicate: true, error: 'Feedback already submitted.' };
        }
        return { ok: false, error: msg };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async insertCertificate(rec) {
    if (this.mode !== 'supabase' || !rec) return { ok: true, local: true };
    try {
      const res = await this.request('certificates', {
        method: 'POST',
        headers: this.headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify([{
          certificate_id: rec.certificateId,
          participant_id: rec.participantId,
          event_id: rec.eventId,
          participant_name: rec.participantName,
          issue_date: rec.issueDate,
          verification_status: rec.verificationStatus || 'VALID'
        }])
      });
      if (!res.ok) {
        if (this.isMissingTableErr(res)) return { ok: true, localFallback: true };
        const msg = this.errMsg(res, 'HTTP ' + res.status);
        if (res.status === 409 || msg.includes('duplicate key')) {
          return { ok: false, duplicate: true, error: 'Certificate already issued.' };
        }
        return { ok: false, error: msg };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async fetchCertificateById(certId) {
    if (this.mode !== 'supabase' || !certId) return null;
    try {
      const res = await this.request(
        `certificates?certificate_id=eq.${encodeURIComponent(certId)}&select=certificate_id,participant_id,event_id,participant_name,issue_date,verification_status&limit=1`
      );
      if (res.ok && Array.isArray(res.data) && res.data[0]) {
        const row = res.data[0];
        return {
          certificateId: row.certificate_id,
          participantId: row.participant_id,
          eventId: row.event_id,
          participantName: row.participant_name,
          issueDate: row.issue_date,
          verificationStatus: row.verification_status || 'VALID'
        };
      }
    } catch (e) {}
    return null;
  }

  async deleteFinalExperienceForParticipant(participantId, eventId) {
    if (this.mode !== 'supabase' || !participantId) return { ok: true, local: true };
    const pid = encodeURIComponent(participantId);
    const eid = encodeURIComponent(eventId);
    try {
      await Promise.all([
        this.request(`surprises?participant_id=eq.${pid}&event_id=eq.${eid}`, { method: 'DELETE', headers: this.headers({ Prefer: 'return=minimal' }) }),
        this.request(`feedback?participant_id=eq.${pid}&event_id=eq.${eid}`, { method: 'DELETE', headers: this.headers({ Prefer: 'return=minimal' }) }),
        this.request(`certificates?participant_id=eq.${pid}&event_id=eq.${eid}`, { method: 'DELETE', headers: this.headers({ Prefer: 'return=minimal' }) })
      ]);
      return { ok: true };
    } catch (e) {
      return { ok: true };
    }
  }
}

module.exports = ErgonsDB;
