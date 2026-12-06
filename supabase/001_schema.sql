-- =====================================================================
-- Ada Jalan Saudara TMS - Fase 1 : Skema database
-- Jalankan di Supabase Dashboard > SQL Editor (sekali saja), lalu 002_seed.sql
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- PROFILES (role pengguna) ----------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'driver' check (role in ('owner','operational','marketing','driver')),
  created_at timestamptz not null default now()
);

-- User pertama yang dibuat otomatis jadi OWNER. User berikutnya default 'driver',
-- Owner mengubah role-nya di menu Pengguna & Role.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  select case when exists (select 1 from profiles) then 'driver' else 'owner' end into r;
  insert into profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), r);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

-- ---------- MASTER DATA ----------
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pic text,
  phone text,
  email text,
  address text,
  npwp text,
  ppn boolean not null default true,
  pph23 boolean not null default true,
  term_days int not null default 30,
  created_at timestamptz not null default now()
);

create table if not exists vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pic text,
  phone text,
  address text,
  bank_name text,
  bank_account text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists fleet_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  fuel_type text not null default 'solar' check (fuel_type in ('pertalite','pertamax','solar','dexlite')),
  km_per_liter numeric not null check (km_per_liter > 0),
  toll_class int not null default 2 check (toll_class between 1 and 5),
  cap_kg numeric,
  cap_cbm numeric,
  maintenance_per_km numeric not null default 0,
  default_rental_daily numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,
  fleet_type_id uuid not null references fleet_types(id),
  vendor_id uuid references vendors(id),
  rental_daily numeric,
  rental_monthly numeric,
  status text not null default 'available' check (status in ('available','on_trip','maintenance','returned')),
  stnk_expiry date,
  kir_expiry date,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  license_no text,
  license_expiry date,
  monthly_salary numeric not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists toll_rates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  gol1 numeric not null default 0,
  gol2 numeric not null default 0,
  gol3 numeric not null default 0,
  gol4 numeric not null default 0,
  gol5 numeric not null default 0,
  is_verified boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  region text not null default 'jabodetabek' check (region in ('jabodetabek','jawa')),
  distance_km numeric not null check (distance_km >= 0),
  duration_hours numeric,
  toll_ids uuid[] not null default '{}',
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  grp text not null default 'Umum',
  value numeric not null default 0,
  unit text,
  sort int not null default 0
);

-- ---------- TRIPS ----------
create sequence if not exists trip_seq;

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  trip_no text not null unique default ('AJS-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('trip_seq')::text, 4, '0')),
  trip_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','assigned','on_the_way','delivered','cancelled')),
  customer_id uuid references customers(id),
  route_id uuid references routes(id),
  fleet_type_id uuid references fleet_types(id),
  vehicle_id uuid references vehicles(id),
  driver_id uuid references drivers(id),
  round_trip boolean not null default true,
  drops int not null default 1,
  extra_km numeric not null default 0,
  days int not null default 1,
  fuel_cost numeric not null default 0,
  toll_cost numeric not null default 0,
  uang_jalan numeric not null default 0,
  rental_cost numeric not null default 0,
  driver_cost numeric not null default 0,
  maintenance_cost numeric not null default 0,
  overhead_cost numeric not null default 0,
  other_cost numeric not null default 0,
  total_cost numeric not null default 0,
  selling_price numeric not null default 0,
  margin numeric not null default 0,
  margin_pct numeric not null default 0,
  ppn_amount numeric not null default 0,
  pph23_amount numeric not null default 0,
  calc jsonb,
  notes text,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists trips_date_idx on trips(trip_date desc);

-- ---------- ROW LEVEL SECURITY ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('customers',   array['owner','operational','marketing'], array['owner','operational','marketing'], array['owner']),
    ('vendors',     array['owner','operational','marketing'], array['owner','operational'],             array['owner']),
    ('fleet_types', array['owner','operational','marketing'], array['owner','operational'],             array['owner']),
    ('vehicles',    array['owner','operational','marketing'], array['owner','operational'],             array['owner']),
    ('drivers',     array['owner','operational'],             array['owner','operational'],             array['owner']),
    ('toll_rates',  array['owner','operational','marketing'], array['owner','operational'],             array['owner']),
    ('routes',      array['owner','operational','marketing'], array['owner','operational'],             array['owner']),
    ('settings',    array['owner','operational','marketing'], array['owner'],                           array['owner']),
    ('trips',       array['owner','operational','marketing'], array['owner','operational','marketing'], array['owner'])
  ) as v(tbl, rd, wr, del) loop
    execute format('alter table %I enable row level security', r.tbl);
    execute format('drop policy if exists "%1$s_select" on %1$I', r.tbl);
    execute format('drop policy if exists "%1$s_insert" on %1$I', r.tbl);
    execute format('drop policy if exists "%1$s_update" on %1$I', r.tbl);
    execute format('drop policy if exists "%1$s_delete" on %1$I', r.tbl);
    execute format('create policy "%1$s_select" on %1$I for select to authenticated using (app_role() = any(%2$L::text[]))', r.tbl, r.rd);
    execute format('create policy "%1$s_insert" on %1$I for insert to authenticated with check (app_role() = any(%2$L::text[]))', r.tbl, r.wr);
    execute format('create policy "%1$s_update" on %1$I for update to authenticated using (app_role() = any(%2$L::text[])) with check (app_role() = any(%2$L::text[]))', r.tbl, r.wr);
    execute format('create policy "%1$s_delete" on %1$I for delete to authenticated using (app_role() = any(%2$L::text[]))', r.tbl, r.del);
  end loop;
end $$;

-- Driver hanya boleh melihat data dirinya sendiri
drop policy if exists "drivers_select_self" on drivers;
create policy "drivers_select_self" on drivers for select to authenticated using (user_id = auth.uid());

drop policy if exists "trips_select_driver" on trips;
create policy "trips_select_driver" on trips for select to authenticated
  using (driver_id in (select id from drivers where user_id = auth.uid()));

-- Profiles
alter table profiles enable row level security;
drop policy if exists "profiles_select" on profiles;
drop policy if exists "profiles_update" on profiles;
create policy "profiles_select" on profiles for select to authenticated
  using (id = auth.uid() or app_role() in ('owner','operational'));
create policy "profiles_update" on profiles for update to authenticated
  using (app_role() = 'owner') with check (app_role() = 'owner');
