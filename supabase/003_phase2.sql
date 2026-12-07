-- =====================================================================
-- Ada Jalan Saudara TMS - Fase 2 : Multidrop, Dispatch, Driver App, POD, Uang Jalan
-- Jalankan SEKALI di Supabase > SQL Editor, SETELAH 001_schema.sql dan 002_seed.sql.
-- Aman dijalankan ulang (idempotent).
-- =====================================================================

-- ---------- 0. Perbaikan keamanan dari Fase 1 ----------
-- Driver sebelumnya bisa membaca baris trips penuh (termasuk harga jual & margin) lewat API.
-- Mulai Fase 2 driver hanya membaca data trip lewat fungsi driver_my_trips() di bawah.
drop policy if exists "trips_select_driver" on trips;

-- ---------- 1. Kolom tambahan trips ----------
alter table trips add column if not exists calc_input jsonb;          -- input mentah kalkulator (untuk hitung ulang nanti)
alter table trips add column if not exists dispatched_at timestamptz;
alter table trips add column if not exists started_at timestamptz;
alter table trips add column if not exists completed_at timestamptz;

-- ---------- 2. Helper ----------
create or replace function public.my_driver_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from drivers where user_id = auth.uid() limit 1
$$;

create or replace function public.driver_owns_trip(t uuid, active_only boolean default false) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from trips
    where id = t
      and driver_id is not null
      and driver_id = (select id from drivers where user_id = auth.uid() limit 1)
      and (not active_only or status in ('assigned','on_the_way'))
  )
$$;

create or replace function public.driver_owns_trip_path(p text, active_only boolean default false) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return public.driver_owns_trip(split_part(p, '/', 1)::uuid, active_only);
exception when others then
  return false;
end $$;

create or replace function public.status_label(s text) returns text
language sql immutable as $$
  select case s
    when 'draft' then 'Draft'
    when 'assigned' then 'Siap Jalan'
    when 'on_the_way' then 'Dalam Perjalanan'
    when 'delivered' then 'Terkirim'
    when 'cancelled' then 'Dibatalkan'
    else s end
$$;

-- ---------- 3. Titik drop (multidrop) ----------
create table if not exists trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  seq int not null default 1,
  name text not null,
  address text,
  contact_name text,
  contact_phone text,
  cargo text,
  weight_kg numeric,
  status text not null default 'pending' check (status in ('pending','arrived','delivered','failed')),
  arrived_at timestamptz,
  delivered_at timestamptz,
  received_by text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists trip_stops_trip_idx on trip_stops(trip_id, seq);

-- ---------- 4. Timeline / jejak aktivitas trip ----------
create table if not exists trip_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  type text not null default 'status',
  message text not null,
  lat numeric,
  lng numeric,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists trip_events_trip_idx on trip_events(trip_id, created_at desc);

-- ---------- 5. Foto (POD, muatan) ----------
create table if not exists trip_photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  stop_id uuid references trip_stops(id) on delete set null,
  kind text not null default 'pod' check (kind in ('pod','load','damage','other')),
  path text not null,
  note text,
  lat numeric,
  lng numeric,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists trip_photos_trip_idx on trip_photos(trip_id, created_at);

-- ---------- 6. Uang jalan (pencairan) ----------
create table if not exists allowances (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete restrict,   -- trip yang punya uang jalan tidak bisa dihapus
  driver_id uuid not null references drivers(id),
  amount numeric not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','transfer')),
  status text not null default 'requested' check (status in ('requested','approved','paid','settled','rejected')),
  notes text,
  requested_by uuid references profiles(id),
  requested_at timestamptz not null default now(),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  reject_reason text,
  paid_by uuid references profiles(id),
  paid_at timestamptz,
  payment_ref text,
  received_at timestamptz,                 -- konfirmasi driver sudah menerima
  actual_fuel numeric,
  actual_toll numeric,
  actual_other numeric,
  settle_notes text,
  settled_by uuid references profiles(id),
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
-- satu trip hanya boleh punya satu uang jalan aktif (yang ditolak boleh diajukan ulang)
create unique index if not exists allowances_one_active on allowances(trip_id) where status <> 'rejected';

-- ---------- 7. Parameter baru ----------
insert into settings (key, label, grp, value, unit, sort) values
  ('require_pod_photo', 'Wajib foto POD saat titik selesai dikirim (1 = ya, 0 = tidak)', 'Operasional', 1, '1/0', 24)
on conflict (key) do nothing;

-- ---------- 8. Trigger: cap waktu & timeline otomatis ----------
create or replace function public.trips_stamp() returns trigger
language plpgsql as $$
begin
  if new.status = 'assigned' and new.dispatched_at is null then new.dispatched_at := now(); end if;
  if new.status = 'on_the_way' and new.started_at is null then new.started_at := now(); end if;
  if new.status = 'delivered' and new.completed_at is null then new.completed_at := now(); end if;
  return new;
end $$;

drop trigger if exists trips_stamp_trg on trips;
create trigger trips_stamp_trg before insert or update on trips
for each row execute function public.trips_stamp();

create or replace function public.trips_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into trip_events(trip_id, type, message)
    values (new.id, 'status', 'Trip dibuat (' || status_label(new.status) || ')');
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into trip_events(trip_id, type, message)
      values (new.id, 'status', 'Status: ' || status_label(old.status) || ' → ' || status_label(new.status));
    end if;
    if new.driver_id is distinct from old.driver_id or new.vehicle_id is distinct from old.vehicle_id then
      insert into trip_events(trip_id, type, message)
      values (new.id, 'dispatch', 'Penugasan unit/driver diperbarui');
    end if;
  end if;
  return null;
end $$;

drop trigger if exists trips_log_trg on trips;
create trigger trips_log_trg after insert or update on trips
for each row execute function public.trips_log();

-- perubahan titik oleh staf (bukan driver) dicatat; perubahan driver dicatat oleh RPC (ada koordinat)
create or replace function public.stops_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and public.app_role() in ('owner','operational','marketing') then
    insert into trip_events(trip_id, type, message)
    values (new.trip_id, 'stop', 'Titik "' || new.name || '" diubah staf: ' || old.status || ' → ' || new.status);
  end if;
  return null;
end $$;

drop trigger if exists stops_log_trg on trip_stops;
create trigger stops_log_trg after update on trip_stops
for each row execute function public.stops_log();

-- ---------- 9. Row Level Security ----------
alter table trip_stops enable row level security;
alter table trip_events enable row level security;
alter table trip_photos enable row level security;
alter table allowances enable row level security;

-- trip_stops
drop policy if exists "stops_select" on trip_stops;
drop policy if exists "stops_insert" on trip_stops;
drop policy if exists "stops_update" on trip_stops;
drop policy if exists "stops_delete" on trip_stops;
create policy "stops_select" on trip_stops for select to authenticated
  using (app_role() in ('owner','operational','marketing') or driver_owns_trip(trip_id));
create policy "stops_insert" on trip_stops for insert to authenticated
  with check (app_role() in ('owner','operational','marketing'));
create policy "stops_update" on trip_stops for update to authenticated
  using (app_role() in ('owner','operational','marketing')) with check (app_role() in ('owner','operational','marketing'));
create policy "stops_delete" on trip_stops for delete to authenticated
  using (app_role() in ('owner','operational','marketing'));

-- trip_events (hanya baca; penulisan lewat trigger / RPC)
drop policy if exists "events_select" on trip_events;
create policy "events_select" on trip_events for select to authenticated
  using (app_role() in ('owner','operational','marketing'));

-- trip_photos
drop policy if exists "photos_select" on trip_photos;
drop policy if exists "photos_insert" on trip_photos;
drop policy if exists "photos_delete" on trip_photos;
create policy "photos_select" on trip_photos for select to authenticated
  using (app_role() in ('owner','operational','marketing') or driver_owns_trip(trip_id));
create policy "photos_insert" on trip_photos for insert to authenticated
  with check (
    app_role() in ('owner','operational')
    or (driver_owns_trip(trip_id, true) and created_by = auth.uid())
  );
create policy "photos_delete" on trip_photos for delete to authenticated
  using (
    app_role() in ('owner','operational')
    or (driver_owns_trip(trip_id, true) and created_by = auth.uid())
  );

-- allowances: baca hanya Owner & Operational; SEMUA perubahan lewat fungsi RPC di bawah
drop policy if exists "allowances_select" on allowances;
create policy "allowances_select" on allowances for select to authenticated
  using (app_role() in ('owner','operational'));

-- ---------- 10. Storage bucket foto POD (private) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pod', 'pod', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "pod_select" on storage.objects;
drop policy if exists "pod_insert" on storage.objects;
drop policy if exists "pod_delete" on storage.objects;
create policy "pod_select" on storage.objects for select to authenticated
  using (bucket_id = 'pod' and (app_role() in ('owner','operational','marketing') or driver_owns_trip_path(name)));
create policy "pod_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'pod' and (app_role() in ('owner','operational') or driver_owns_trip_path(name, true)));
create policy "pod_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'pod' and (app_role() in ('owner','operational') or driver_owns_trip_path(name, true)));

-- ---------- 11. RPC DRIVER ----------
-- Data tugas driver (tanpa biaya/margin). Mengembalikan NULL jika akun belum ditautkan ke data Driver.
create or replace function public.driver_my_trips() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare did uuid; res jsonb; req boolean;
begin
  select id into did from drivers where user_id = auth.uid() limit 1;
  if did is null then return null; end if;
  select coalesce((select value from settings where key = 'require_pod_photo'), 1) >= 1 into req;

  select coalesce(jsonb_agg(x order by x->>'trip_date', x->>'trip_no'), '[]'::jsonb) into res from (
    select jsonb_build_object(
      'id', t.id, 'trip_no', t.trip_no, 'trip_date', t.trip_date, 'status', t.status,
      'customer', c.name, 'route_name', r.name, 'origin', r.origin, 'destination', r.destination,
      'plate', v.plate, 'fleet', f.name, 'round_trip', t.round_trip, 'notes', t.notes,
      'stops', coalesce((
        select jsonb_agg(to_jsonb(s) - 'created_at' order by s.seq, s.created_at)
        from trip_stops s where s.trip_id = t.id
      ), '[]'::jsonb),
      'allowance', (
        select jsonb_build_object('id', a.id, 'amount', a.amount, 'method', a.method, 'status', a.status,
                                  'paid_at', a.paid_at, 'received_at', a.received_at)
        from allowances a where a.trip_id = t.id and a.status <> 'rejected' limit 1
      )
    ) as x
    from trips t
    left join customers c on c.id = t.customer_id
    left join routes r on r.id = t.route_id
    left join vehicles v on v.id = t.vehicle_id
    left join fleet_types f on f.id = t.fleet_type_id
    where t.driver_id = did
      and (t.status in ('assigned','on_the_way')
           or (t.status = 'delivered' and t.completed_at > now() - interval '7 days'))
  ) q;

  return jsonb_build_object('require_pod', req, 'trips', res);
end $$;

create or replace function public.driver_start_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not driver_owns_trip(p_trip) then raise exception 'Trip ini bukan tugas Anda.'; end if;
  update trips set status = 'on_the_way' where id = p_trip and status = 'assigned';
  if not found then raise exception 'Trip tidak bisa dimulai (status bukan Siap Jalan).'; end if;
end $$;

create or replace function public.driver_update_stop(
  p_stop uuid, p_status text, p_received_by text default null, p_notes text default null,
  p_lat numeric default null, p_lng numeric default null
) returns void
language plpgsql security definer set search_path = public as $$
declare s trip_stops; tstatus text; req boolean; label text;
begin
  select * into s from trip_stops where id = p_stop;
  if s.id is null then raise exception 'Titik tidak ditemukan.'; end if;
  if not driver_owns_trip(s.trip_id) then raise exception 'Titik ini bukan tugas Anda.'; end if;
  select status into tstatus from trips where id = s.trip_id;
  if tstatus <> 'on_the_way' then raise exception 'Mulai perjalanan dulu sebelum memperbarui titik.'; end if;
  if p_status not in ('arrived','delivered','failed') then raise exception 'Status tidak valid.'; end if;
  if s.status in ('delivered','failed') then raise exception 'Titik ini sudah selesai.'; end if;
  if p_status = 'arrived' and s.status <> 'pending' then raise exception 'Titik sudah ditandai tiba.'; end if;

  if p_status = 'delivered' then
    select coalesce((select value from settings where key = 'require_pod_photo'), 1) >= 1 into req;
    if req and not exists (select 1 from trip_photos where stop_id = p_stop and kind = 'pod') then
      raise exception 'Foto POD wajib diambil sebelum menandai terkirim.';
    end if;
    if coalesce(trim(p_received_by), '') = '' then raise exception 'Nama penerima wajib diisi.'; end if;
  end if;
  if p_status = 'failed' and coalesce(trim(p_notes), '') = '' then
    raise exception 'Alasan gagal kirim wajib diisi.';
  end if;

  update trip_stops set
    status = p_status,
    arrived_at = case when p_status = 'arrived' then now() else coalesce(arrived_at, case when p_status in ('delivered','failed') then now() end) end,
    delivered_at = case when p_status in ('delivered','failed') then now() else delivered_at end,
    received_by = case when p_status = 'delivered' then trim(p_received_by) else received_by end,
    notes = coalesce(nullif(trim(p_notes), ''), notes)
  where id = p_stop;

  label := case p_status when 'arrived' then 'tiba di' when 'delivered' then 'selesai kirim di' else 'GAGAL kirim di' end;
  insert into trip_events(trip_id, type, message, lat, lng)
  values (s.trip_id, 'stop', 'Driver ' || label || ' "' || s.name || '"'
          || case when p_status = 'delivered' then ' (penerima: ' || trim(p_received_by) || ')'
                  when p_status = 'failed' then ' (' || trim(p_notes) || ')' else '' end,
          p_lat, p_lng);
end $$;

create or replace function public.driver_finish_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n_open int; n_stops int; req boolean;
begin
  if not driver_owns_trip(p_trip) then raise exception 'Trip ini bukan tugas Anda.'; end if;
  if not exists (select 1 from trips where id = p_trip and status = 'on_the_way') then
    raise exception 'Trip tidak sedang berjalan.';
  end if;
  select count(*), count(*) filter (where status in ('pending','arrived')) into n_stops, n_open
  from trip_stops where trip_id = p_trip;
  if n_open > 0 then raise exception 'Masih ada % titik yang belum selesai.', n_open; end if;
  if n_stops = 0 then
    select coalesce((select value from settings where key = 'require_pod_photo'), 1) >= 1 into req;
    if req and not exists (select 1 from trip_photos where trip_id = p_trip and kind = 'pod') then
      raise exception 'Foto POD wajib diambil sebelum menyelesaikan trip.';
    end if;
  end if;
  update trips set status = 'delivered' where id = p_trip;
end $$;

create or replace function public.driver_confirm_allowance(p_allowance uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a allowances;
begin
  select * into a from allowances where id = p_allowance;
  if a.id is null or not driver_owns_trip(a.trip_id) then raise exception 'Uang jalan tidak ditemukan.'; end if;
  if a.status <> 'paid' then raise exception 'Uang jalan belum dicairkan.'; end if;
  if a.received_at is not null then return; end if;
  update allowances set received_at = now() where id = p_allowance;
  insert into trip_events(trip_id, type, message) values (a.trip_id, 'allowance', 'Driver konfirmasi menerima uang jalan');
end $$;

-- ---------- 12. RPC UANG JALAN (staf) ----------
create or replace function public.allowance_request(p_trip uuid, p_amount numeric, p_method text default 'cash', p_notes text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare t trips; new_id uuid;
begin
  if app_role() not in ('owner','operational') then raise exception 'Tidak punya akses.'; end if;
  select * into t from trips where id = p_trip;
  if t.id is null then raise exception 'Trip tidak ditemukan.'; end if;
  if t.status = 'cancelled' then raise exception 'Trip sudah dibatalkan.'; end if;
  if t.driver_id is null then raise exception 'Tentukan driver dulu sebelum mengajukan uang jalan.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal harus lebih dari 0.'; end if;
  if p_method not in ('cash','transfer') then raise exception 'Metode tidak valid.'; end if;
  insert into allowances(trip_id, driver_id, amount, method, notes, requested_by)
  values (p_trip, t.driver_id, p_amount, p_method, nullif(trim(p_notes), ''), auth.uid())
  returning id into new_id;
  insert into trip_events(trip_id, type, message)
  values (p_trip, 'allowance', 'Uang jalan diajukan: Rp ' || to_char(p_amount, 'FM999G999G999G999'));
  return new_id;
exception when unique_violation then
  raise exception 'Trip ini sudah punya pengajuan uang jalan aktif.';
end $$;

create or replace function public.allowance_approve(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a allowances;
begin
  if app_role() <> 'owner' then raise exception 'Hanya Owner yang dapat menyetujui.'; end if;
  select * into a from allowances where id = p_id;
  if a.id is null then raise exception 'Data tidak ditemukan.'; end if;
  if a.status <> 'requested' then raise exception 'Status bukan Menunggu Persetujuan.'; end if;
  update allowances set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
  insert into trip_events(trip_id, type, message) values (a.trip_id, 'allowance', 'Uang jalan disetujui Owner');
end $$;

create or replace function public.allowance_reject(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a allowances;
begin
  if app_role() <> 'owner' then raise exception 'Hanya Owner yang dapat menolak.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Alasan penolakan wajib diisi.'; end if;
  select * into a from allowances where id = p_id;
  if a.id is null then raise exception 'Data tidak ditemukan.'; end if;
  if a.status <> 'requested' then raise exception 'Status bukan Menunggu Persetujuan.'; end if;
  update allowances set status = 'rejected', approved_by = auth.uid(), approved_at = now(), reject_reason = trim(p_reason) where id = p_id;
  insert into trip_events(trip_id, type, message) values (a.trip_id, 'allowance', 'Uang jalan ditolak: ' || trim(p_reason));
end $$;

create or replace function public.allowance_pay(p_id uuid, p_ref text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a allowances;
begin
  if app_role() not in ('owner','operational') then raise exception 'Tidak punya akses.'; end if;
  select * into a from allowances where id = p_id;
  if a.id is null then raise exception 'Data tidak ditemukan.'; end if;
  if a.status <> 'approved' then raise exception 'Uang jalan belum disetujui.'; end if;
  update allowances set status = 'paid', paid_by = auth.uid(), paid_at = now(), payment_ref = nullif(trim(p_ref), '') where id = p_id;
  insert into trip_events(trip_id, type, message)
  values (a.trip_id, 'allowance', 'Uang jalan dicairkan (' || case a.method when 'cash' then 'tunai' else 'transfer' end || ')');
end $$;

create or replace function public.allowance_settle(p_id uuid, p_fuel numeric, p_toll numeric, p_other numeric, p_notes text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a allowances;
begin
  if app_role() not in ('owner','operational') then raise exception 'Tidak punya akses.'; end if;
  if coalesce(p_fuel,0) < 0 or coalesce(p_toll,0) < 0 or coalesce(p_other,0) < 0 then raise exception 'Nominal tidak boleh negatif.'; end if;
  select * into a from allowances where id = p_id;
  if a.id is null then raise exception 'Data tidak ditemukan.'; end if;
  if a.status <> 'paid' then raise exception 'Uang jalan belum dicairkan.'; end if;
  update allowances set status = 'settled', actual_fuel = coalesce(p_fuel,0), actual_toll = coalesce(p_toll,0),
         actual_other = coalesce(p_other,0), settle_notes = nullif(trim(p_notes), ''),
         settled_by = auth.uid(), settled_at = now()
  where id = p_id;
  insert into trip_events(trip_id, type, message) values (a.trip_id, 'allowance', 'Settlement uang jalan selesai');
end $$;

-- Hak eksekusi fungsi: hanya user login
revoke all on function public.driver_my_trips() from public;
revoke all on function public.driver_start_trip(uuid) from public;
revoke all on function public.driver_update_stop(uuid, text, text, text, numeric, numeric) from public;
revoke all on function public.driver_finish_trip(uuid) from public;
revoke all on function public.driver_confirm_allowance(uuid) from public;
revoke all on function public.allowance_request(uuid, numeric, text, text) from public;
revoke all on function public.allowance_approve(uuid) from public;
revoke all on function public.allowance_reject(uuid, text) from public;
revoke all on function public.allowance_pay(uuid, text) from public;
revoke all on function public.allowance_settle(uuid, numeric, numeric, numeric, text) from public;
grant execute on function public.driver_my_trips() to authenticated;
grant execute on function public.driver_start_trip(uuid) to authenticated;
grant execute on function public.driver_update_stop(uuid, text, text, text, numeric, numeric) to authenticated;
grant execute on function public.driver_finish_trip(uuid) to authenticated;
grant execute on function public.driver_confirm_allowance(uuid) to authenticated;
grant execute on function public.allowance_request(uuid, numeric, text, text) to authenticated;
grant execute on function public.allowance_approve(uuid) to authenticated;
grant execute on function public.allowance_reject(uuid, text) to authenticated;
grant execute on function public.allowance_pay(uuid, text) to authenticated;
grant execute on function public.allowance_settle(uuid, numeric, numeric, numeric, text) to authenticated;
