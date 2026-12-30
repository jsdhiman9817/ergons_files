-- The Ergons Files — Supabase PostgreSQL Schema
-- Run this once in your Supabase Dashboard -> SQL Editor -> New Query

-- 1. Global Event State ('not_started' | 'started' | 'closed')
CREATE TABLE IF NOT EXISTS public.event_config (
  id TEXT PRIMARY KEY,
  event_state TEXT NOT NULL DEFAULT 'not_started' CHECK (event_state IN ('not_started', 'started', 'closed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.event_config (id, event_state)
VALUES ('main', 'not_started')
ON CONFLICT (id) DO NOTHING;

-- 2. Registered Participants & Investigation IDs
CREATE TABLE IF NOT EXISTS public.participants (
  investigation_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mobile TEXT DEFAULT '—',
  email TEXT NOT NULL,
  college TEXT DEFAULT '—',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  name_updated_at TIMESTAMPTZ,
  unlocked_level INTEGER NOT NULL DEFAULT 1,
  completed_levels JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Demo participants (you can delete or add real ones via /admin or SQL)
INSERT INTO public.participants (investigation_id, name, mobile, email, college)
VALUES
  ('ERG-2026-001', 'Aarav Sharma', '+91 98765 43210', 'aarav.sharma@college.edu', 'Delhi Technological University'),
  ('ERG-2026-002', 'Riya Verma', '+91 91234 56789', 'riya.verma@college.edu', 'NSUT Delhi'),
  ('ERG-2026-003', 'Kabir Mehta', '+91 99887 76655', 'kabir.mehta@college.edu', 'IIIT Delhi')
ON CONFLICT (investigation_id) DO NOTHING;

-- 3. Live & Historical Visitor Records
CREATE TABLE IF NOT EXISTS public.visitors (
  vid TEXT PRIMARY KEY,
  name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  investigation_id TEXT DEFAULT '',
  ip TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_page TEXT DEFAULT 'index.html',
  visit_count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_visitors_last_seen ON public.visitors (last_seen_at DESC);

-- 4. Submitted Answers
CREATE TABLE IF NOT EXISTS public.submissions (
  id TEXT PRIMARY KEY,
  vid TEXT DEFAULT '',
  investigation_id TEXT DEFAULT '',
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  mobile TEXT DEFAULT '',
  college TEXT DEFAULT '',
  level TEXT NOT NULL,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submissions_time ON public.submissions (submitted_at DESC);

-- 5. Case Levels Data (Stories, Evidence, Questions, Inline Sources)
CREATE TABLE IF NOT EXISTS public.levels (
  level_number INTEGER PRIMARY KEY CHECK (level_number BETWEEN 1 AND 5),
  title TEXT NOT NULL,
  stamp TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Security Note:
-- Keep Row Level Security (RLS) ENABLED on all tables with zero anon/authenticated policies
-- and supply SUPABASE_SECRET_KEY (sb_secret_...) in server `.env`.
-- Never disable RLS or query private tables from client code.
ALTER TABLE public.event_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.levels ENABLE ROW LEVEL SECURITY;
