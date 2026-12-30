-- ============================================================
-- Migration : module Aliment poule (suivi des stocks + commandes)
-- À exécuter dans le SQL editor Supabase du projet AgriClean.
-- ============================================================

-- ── Catalogue des aliments ───────────────────────────────────
create table if not exists feed_products (
  id              bigint generated always as identity primary key,
  name            text not null,
  supplier        text,
  type            text not null default 'ponte',    -- demarrage | croissance | ponte | finition | complement
  form            text not null default 'granule',  -- granule | miette | farine
  packaging       text not null default 'vrac',     -- vrac | sac_25 | big_bag
  reference       text,
  price_per_ton   numeric default 0,                -- prix HT à la tonne
  lead_time_days  integer default 3,                -- délai fournisseur en jours
  notes           text,
  created_at      timestamptz not null default now()
);

-- ── Points de stock (silos / bâtiments) ──────────────────────
create table if not exists feed_silos (
  id                bigint generated always as identity primary key,
  name              text not null,
  client_id         bigint references clients(id) on delete set null, -- null = stock interne
  site_label        text,
  product_id        bigint references feed_products(id) on delete set null,
  capacity_kg       numeric default 0,
  current_kg        numeric default 0,
  hens_count        integer default 0,
  ration_g_per_hen  numeric default 120,   -- ration journalière par poule (g)
  alert_days        integer default 7,     -- seuil d'alerte en jours d'autonomie
  last_reading_at   timestamptz,
  notes             text,
  created_at        timestamptz not null default now()
);

-- ── Commandes d'aliment ──────────────────────────────────────
create table if not exists feed_orders (
  id             bigint generated always as identity primary key,
  number         text,
  silo_id        bigint references feed_silos(id) on delete set null,
  product_id     bigint references feed_products(id) on delete set null,
  supplier       text,
  quantity_kg    numeric default 0,
  price_per_ton  numeric default 0,
  status         text not null default 'brouillon', -- brouillon | commandee | confirmee | livree | annulee
  order_date     timestamptz,
  expected_at    timestamptz,
  delivered_at   timestamptz,
  delivered_kg   numeric,
  notes          text,
  created_at     timestamptz not null default now()
);

create index if not exists feed_silos_client_idx  on feed_silos (client_id);
create index if not exists feed_orders_silo_idx   on feed_orders (silo_id);
create index if not exists feed_orders_status_idx on feed_orders (status);

-- ── RLS (même politique que le reste de l'app) ───────────────
alter table feed_products enable row level security;
alter table feed_silos    enable row level security;
alter table feed_orders   enable row level security;

drop policy if exists "anon_all" on feed_products;
drop policy if exists "anon_all" on feed_silos;
drop policy if exists "anon_all" on feed_orders;

create policy "anon_all" on feed_products for all to anon using (true) with check (true);
create policy "anon_all" on feed_silos    for all to anon using (true) with check (true);
create policy "anon_all" on feed_orders   for all to anon using (true) with check (true);

-- ── Realtime ─────────────────────────────────────────────────
alter publication supabase_realtime add table feed_products;
alter publication supabase_realtime add table feed_silos;
alter publication supabase_realtime add table feed_orders;
