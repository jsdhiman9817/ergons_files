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
    this.mode = 'local_fallback'; // 'supabase' | 'local_fallback'
    this.statusMessage = 'Using local data/store.json';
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
        this.request('event_config?id=eq.main&select=*'),
        this.request('participants?select=*'),
        this.request('visitors?select=*'),
        this.request('submissions?select=*&order=submitted_at.desc'),
        this.request('levels?select=*&order=level_number.asc')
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
        await Promise.all(
          Object.values(store.participants).map((p) => this.upsertParticipantForced(p))
        );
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
      this.statusMessage = 'Connected to Supabase PostgreSQL';
      console.log('[DB] Connected to Supabase PostgreSQL');
      return this.getStatus();
    } catch (err) {
      this.mode = 'local_fallback';
      this.statusMessage = 'Supabase unreachable (' + err.message + ') — using local data/store.json';
      console.warn('[DB]', this.statusMessage);
      return this.getStatus();
    }
  }

  // Never send Supabase URL or keys to any client endpoint
  getStatus() {
    return {
      mode: this.mode,
      message: this.statusMessage,
      hasSecretKey: Boolean(this.secretKey)
    };
  }

  async saveEventState(eventState, updatedAt) {
    if (this.mode !== 'supabase') return;
    try {
      await this.request('event_config?on_conflict=id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates' }),
        body: JSON.stringify([{ id: 'main', event_state: eventState, updated_at: updatedAt }])
      });
    } catch (e) {}
  }

  async upsertParticipantForced(p) {
    if (!p) return;
    try {
      await this.request('participants?on_conflict=investigation_id', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates' }),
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
    } catch (e) {}
  }

  async upsertParticipant(p) {
    if (this.mode !== 'supabase') return;
    return this.upsertParticipantForced(p);
  }

  async upsertLevelForced(lvl) {
    if (!lvl) return;
    try {
      await this.request('levels?on_conflict=level_number', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates' }),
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
    } catch (e) {}
  }

  async upsertLevel(lvl) {
    if (this.mode !== 'supabase') return;
    return this.upsertLevelForced(lvl);
  }

  async upsertVisitor(v) {
    if (this.mode !== 'supabase' || !v) return;
    try {
      await this.request('visitors?on_conflict=vid', {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates' }),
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
    } catch (e) {}
  }

  async insertSubmission(s) {
    if (this.mode !== 'supabase' || !s) return;
    try {
      await this.request('submissions', {
        method: 'POST',
        headers: this.headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify([{
          id: s.id,
          vid: s.vid || '',
          investigation_id: s.investigationId || '',
          name: s.name,
          email: s.email,
          mobile: s.mobile || '',
          college: s.college || '',
          level: String(s.level),
          answers: s.answers || [],
          submitted_at: s.submittedAt
        }])
      });
    } catch (e) {}
  }

  async clearTable(table) {
    if (this.mode !== 'supabase') return;
    try {
      const col = table === 'visitors' ? 'vid' : 'id';
      await this.request(`${table}?${col}=not.is.null`, {
        method: 'DELETE',
        headers: this.headers({ Prefer: 'return=minimal' })
      });
    } catch (e) {}
  }
}

module.exports = ErgonsDB;
