-- Esquema del Sistema de Votación Escolar · I.E. Jiménez Pimentel
-- Ejecutar en: Supabase → SQL Editor → New query → Run
-- La aplicación accede con la clave service_role (omite RLS); el público no tiene acceso directo.

create table if not exists public.settings (
  id integer primary key check (id = 1),
  institution_name text not null default 'I.E. Jiménez Pimentel',
  election_name text not null default 'Elecciones de Alcalde Escolar',
  logo text,
  admin_salt text not null,
  admin_hash text not null,
  status text not null default 'setup' check (status in ('setup', 'open', 'closed')),
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lists (
  id text primary key,
  name text not null,
  slogan text not null default '',
  color text not null default '#2f6fed',
  candidates jsonb not null default '[]'::jsonb,
  sort integer not null default 0
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  doc text not null,
  doc_key text not null unique,
  name text not null,
  grade text not null default '',
  section text not null default '',
  pin text not null default '',
  voted_at timestamptz,
  vote_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.students (id) on delete cascade,
  list_id text not null references public.lists (id) on delete restrict,
  at timestamptz not null default now(),
  receipt text not null unique
);

create index if not exists idx_students_grade_section on public.students (grade, section);
create index if not exists idx_students_voted_at on public.students (voted_at);
create index if not exists idx_votes_list_at on public.votes (list_id, at);
create index if not exists idx_votes_at on public.votes (at desc);

alter table public.settings enable row level security;
alter table public.lists enable row level security;
alter table public.students enable row level security;
alter table public.votes enable row level security;

-- Sin políticas públicas: solo la clave service_role (servidor) puede acceder.
-- (Si algún día quieres Realtime en el navegador, se agregan políticas de lectura aquí.)
