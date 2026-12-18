-- Mboolo — schéma distant (Supabase / PostgreSQL)
-- Miroir du modèle local (IndexedDB). Identifiants UUID générés côté client : les envois
-- répétés sont idempotents (upsert sur id), ce qui protège contre les doublons.
-- Montants : bigint en francs CFA (XOF n'a pas de subdivision utilisée).
-- STATUT : schéma préparé et relu, non encore branché à l'application (voir README).

create extension if not exists pgcrypto;

-- Profils (un par compte authentifié)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  created_at timestamptz not null default now()
);

create type public.tontine_type as enum ('rotating', 'savings', 'custom');
create type public.tontine_status as enum ('active', 'paused', 'closed');
create type public.access_role as enum ('organizer', 'treasurer', 'member', 'viewer');
create type public.op_type as enum ('contribution', 'payout', 'withdrawal', 'adjustment');
create type public.op_status as enum ('confirmed', 'to_verify', 'voided');
create type public.pay_method as enum ('cash', 'wave', 'orange_money', 'bank_transfer', 'other');

create table public.tontines (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 500),
  type public.tontine_type not null,
  status public.tontine_status not null default 'active',
  currency char(3) not null default 'XOF',
  rules jsonb not null,            -- version courante des règles
  rule_history jsonb not null,     -- toutes les versions (jamais réécrites)
  created_at timestamptz not null,
  paused_at timestamptz,
  closed_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Qui peut accéder à quelle tontine, avec quel rôle.
create table public.tontine_access (
  tontine_id uuid not null references public.tontines (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.access_role not null,
  primary key (tontine_id, user_id)
);

-- Personnes : un membre n'a pas besoin de compte.
create table public.people (
  id uuid primary key,
  owner_tontine_id uuid not null references public.tontines (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 80),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 120),
  notes text check (char_length(notes) <= 1000),
  user_id uuid references auth.users (id),  -- lien facultatif si la personne a un compte
  created_at timestamptz not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key,
  tontine_id uuid not null references public.tontines (id) on delete cascade,
  person_id uuid not null references public.people (id),
  status text not null check (status in ('active', 'suspended', 'inactive')),
  role public.access_role not null default 'member',
  joined_at timestamptz not null,
  left_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (tontine_id, person_id)
);

-- Une période garde l'instantané des règles applicables (montant, membres éligibles).
create table public.periods (
  id uuid primary key,
  tontine_id uuid not null references public.tontines (id) on delete cascade,
  index integer not null check (index >= 0),
  due_date date not null,
  expected_per_member bigint not null check (expected_per_member >= 0),
  eligible uuid[] not null,
  exempted jsonb not null default '[]'::jsonb,
  beneficiary_id uuid references public.memberships (id),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (tontine_id, index)
);

-- Journal financier en ajout seul : jamais supprimé, seulement annulé ou rectifié.
create table public.operations (
  id uuid primary key,
  tontine_id uuid not null references public.tontines (id) on delete restrict,
  period_id uuid references public.periods (id),
  membership_id uuid references public.memberships (id),
  type public.op_type not null,
  amount bigint not null check (amount <> 0 and (type = 'adjustment' or amount > 0)),
  planned_amount bigint,
  date date not null,
  method public.pay_method,
  reference text check (char_length(reference) <= 80),
  note text check (char_length(note) <= 300),
  status public.op_status not null,
  created_at timestamptz not null,
  created_by text not null,
  created_by_user uuid references auth.users (id) default auth.uid(),
  voided_at timestamptz,
  void_reason text,
  replaces_id uuid references public.operations (id),
  replaced_by_id uuid references public.operations (id),
  client_request_id text not null unique,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  check (status <> 'voided' or (voided_at is not null and void_reason is not null))
);

create table public.activity_logs (
  id uuid primary key,
  at timestamptz not null,
  actor text not null,
  actor_user uuid references auth.users (id) default auth.uid(),
  tontine_id uuid references public.tontines (id) on delete cascade,
  kind text not null,
  params jsonb not null default '{}'::jsonb,
  before jsonb,
  after jsonb
);

create index on public.memberships (tontine_id);
create index on public.periods (tontine_id);
create index on public.operations (tontine_id, date);
create index on public.activity_logs (tontine_id, at desc);

-- ---------------------------------------------------------------------------
-- Intégrité : une opération confirmée ne peut changer que vers « annulée »,
-- et seuls les champs d'annulation peuvent être modifiés.
-- ---------------------------------------------------------------------------
create or replace function public.guard_operation_update() returns trigger
language plpgsql as $$
begin
  if (new.tontine_id, new.period_id, new.membership_id, new.type, new.amount, new.date, new.created_at, new.client_request_id)
     is distinct from
     (old.tontine_id, old.period_id, old.membership_id, old.type, old.amount, old.date, old.created_at, old.client_request_id) then
    raise exception 'Une opération enregistrée ne peut pas être modifiée : annulez-la ou rectifiez-la.';
  end if;
  if old.status = 'voided' and new.status <> 'voided' then
    raise exception 'Une opération annulée ne peut pas être rétablie.';
  end if;
  if old.status = 'confirmed' and new.status = 'to_verify' then
    raise exception 'Transition de statut interdite.';
  end if;
  return new;
end $$;

create trigger operations_guard before update on public.operations
for each row execute function public.guard_operation_update();

-- ---------------------------------------------------------------------------
-- Sécurité au niveau des lignes (RLS)
-- ---------------------------------------------------------------------------
create or replace function public.tontine_role(t uuid) returns public.access_role
language sql stable security definer set search_path = public as $$
  select role from public.tontine_access where tontine_id = t and user_id = auth.uid()
$$;

create or replace function public.can_read(t uuid) returns boolean
language sql stable as $$ select public.tontine_role(t) is not null $$;

create or replace function public.can_write(t uuid) returns boolean
language sql stable as $$ select public.tontine_role(t) in ('organizer', 'treasurer') $$;

create or replace function public.is_organizer(t uuid) returns boolean
language sql stable as $$ select public.tontine_role(t) = 'organizer' $$;

alter table public.profiles enable row level security;
alter table public.tontines enable row level security;
alter table public.tontine_access enable row level security;
alter table public.people enable row level security;
alter table public.memberships enable row level security;
alter table public.periods enable row level security;
alter table public.operations enable row level security;
alter table public.activity_logs enable row level security;

create policy "profil personnel" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

create policy "lecture tontine" on public.tontines for select using (public.can_read(id));
create policy "création tontine" on public.tontines for insert with check (auth.uid() is not null);
create policy "modification tontine" on public.tontines for update using (public.is_organizer(id));

create policy "voir les accès" on public.tontine_access for select using (public.can_read(tontine_id));
-- Le créateur s'attribue le rôle d'organisateur sur une tontine sans accès existant.
create policy "premier organisateur" on public.tontine_access for insert with check (
  user_id = auth.uid() and role = 'organizer'
  and not exists (select 1 from public.tontine_access a where a.tontine_id = tontine_access.tontine_id)
);
create policy "gestion des accès" on public.tontine_access for all using (public.is_organizer(tontine_id)) with check (public.is_organizer(tontine_id));

create policy "lecture personnes" on public.people for select using (public.can_read(owner_tontine_id));
create policy "écriture personnes" on public.people for insert with check (public.can_write(owner_tontine_id));
create policy "maj personnes" on public.people for update using (public.can_write(owner_tontine_id));

create policy "lecture membres" on public.memberships for select using (public.can_read(tontine_id));
create policy "écriture membres" on public.memberships for insert with check (public.can_write(tontine_id));
create policy "maj membres" on public.memberships for update using (public.can_write(tontine_id));

create policy "lecture périodes" on public.periods for select using (public.can_read(tontine_id));
create policy "écriture périodes" on public.periods for insert with check (public.can_write(tontine_id));
create policy "maj périodes" on public.periods for update using (public.can_write(tontine_id));

create policy "lecture opérations" on public.operations for select using (public.can_read(tontine_id));
create policy "saisie opérations" on public.operations for insert with check (
  public.can_write(tontine_id)
  and exists (select 1 from public.tontines t where t.id = tontine_id and t.status <> 'closed')
);
create policy "annulation opérations" on public.operations for update using (public.can_write(tontine_id));
-- Aucune politique DELETE : la suppression d'une opération est impossible.

create policy "lecture journal" on public.activity_logs for select using (tontine_id is null or public.can_read(tontine_id));
create policy "écriture journal" on public.activity_logs for insert with check (tontine_id is null or public.can_write(tontine_id));
-- Aucune politique UPDATE/DELETE sur le journal.
