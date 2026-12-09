-- =====================================================================
-- Ada Jalan Saudara TMS - Fase 3 : Proforma -> Approve Customer -> Invoice Otomatis
-- Jalankan SEKALI di Supabase > SQL Editor, SETELAH 001, 002, 003.
-- Aman dijalankan ulang (idempotent).
-- =====================================================================

-- ---------- 0. Helper tanggal WIB ----------
create or replace function public.today_wib() returns date
language sql stable as $$ select (now() at time zone 'Asia/Jakarta')::date $$;

-- ---------- 1. Profil perusahaan (satu baris, tampil di proforma/invoice) ----------
create table if not exists company_profile (
  id int primary key default 1 check (id = 1),
  name text not null default 'PT Ada Jalan Saudara',
  address text,
  phone text,
  email text,
  npwp text,
  bank_name text,
  bank_account text,
  bank_holder text,
  signer_name text,
  signer_title text default 'Direktur',
  footer_note text
);
insert into company_profile (id) values (1) on conflict (id) do nothing;

-- ---------- 2. Penomoran dokumen tanpa lubang (per bulan) ----------
create table if not exists doc_counters (
  key text primary key,
  n int not null default 0
);
alter table doc_counters enable row level security;   -- tanpa policy: hanya fungsi di bawah yang boleh menyentuh

create or replace function public.next_doc_no(prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare k text := prefix || '-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMM'); v int;
begin
  insert into doc_counters(key, n) values (k, 1)
  on conflict (key) do update set n = doc_counters.n + 1
  returning n into v;
  return k || '-' || lpad(v::text, 4, '0');
end $$;
revoke all on function public.next_doc_no(text) from public;

-- ---------- 3. Proforma ----------
create table if not exists proformas (
  id uuid primary key default gen_random_uuid(),
  pf_no text not null unique,
  customer_id uuid not null references customers(id),
  status text not null default 'draft' check (status in ('draft','sent','approved','rejected','cancelled')),
  issue_date date not null default public.today_wib(),
  valid_until date not null,
  term_days int not null default 30,
  notes text,
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  customer_snap jsonb not null default '{}'::jsonb,
  subtotal numeric not null default 0,
  ppn_pct numeric not null default 0,
  ppn_amount numeric not null default 0,
  pph23_pct numeric not null default 0,
  pph23_amount numeric not null default 0,
  total numeric not null default 0,
  sent_at timestamptz,
  responded_at timestamptz,
  response_name text,
  response_note text,
  cancel_reason text,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists proformas_customer_idx on proformas(customer_id, created_at desc);

create table if not exists proforma_items (
  id uuid primary key default gen_random_uuid(),
  proforma_id uuid not null references proformas(id) on delete cascade,
  seq int not null default 1,
  trip_id uuid references trips(id),
  description text not null,
  qty numeric not null default 1 check (qty > 0),
  unit_price numeric not null default 0 check (unit_price >= 0),
  amount numeric generated always as (round(qty * unit_price)) stored,
  active boolean not null default true       -- false saat proforma ditolak/dibatalkan: trip bebas ditagih lagi
);
-- satu trip hanya boleh ada di satu proforma/invoice aktif: cegah tagihan ganda
create unique index if not exists proforma_items_trip_active on proforma_items(trip_id) where active and trip_id is not null;
create index if not exists proforma_items_pf_idx on proforma_items(proforma_id, seq);

-- ---------- 4. Invoice ----------
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  inv_no text not null unique,
  proforma_id uuid not null unique references proformas(id),
  customer_id uuid not null references customers(id),
  customer_snap jsonb not null default '{}'::jsonb,
  status text not null default 'issued' check (status in ('issued','partial','paid','void')),
  issue_date date not null default public.today_wib(),
  due_date date not null,
  subtotal numeric not null,
  ppn_pct numeric not null default 0,
  ppn_amount numeric not null default 0,
  pph23_pct numeric not null default 0,
  pph23_amount numeric not null default 0,
  total numeric not null,
  net_receivable numeric generated always as (total - pph23_amount) stored,   -- yang benar-benar diterima setelah PPh 23 dipotong
  paid_amount numeric not null default 0,
  paid_at timestamptz,
  notes text,
  void_reason text,
  created_at timestamptz not null default now()
);
create index if not exists invoices_customer_idx on invoices(customer_id, created_at desc);

create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  seq int not null default 1,
  trip_id uuid references trips(id),
  description text not null,
  qty numeric not null,
  unit_price numeric not null,
  amount numeric not null
);
create index if not exists invoice_items_inv_idx on invoice_items(invoice_id, seq);

create table if not exists invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id),
  amount numeric not null check (amount > 0),
  paid_date date not null default public.today_wib(),
  method text not null default 'transfer' check (method in ('transfer','cash','other')),
  ref text,
  note text,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------- 5. Row Level Security (baca saja; semua tulis lewat RPC) ----------
alter table company_profile enable row level security;
alter table proformas enable row level security;
alter table proforma_items enable row level security;
alter table invoices enable row level security;
alter table invoice_items enable row level security;
alter table invoice_payments enable row level security;

drop policy if exists "company_select" on company_profile;
drop policy if exists "company_update" on company_profile;
create policy "company_select" on company_profile for select to authenticated
  using (app_role() in ('owner','operational','marketing'));
create policy "company_update" on company_profile for update to authenticated
  using (app_role() = 'owner') with check (app_role() = 'owner');

drop policy if exists "proformas_select" on proformas;
create policy "proformas_select" on proformas for select to authenticated
  using (app_role() in ('owner','operational','marketing'));
drop policy if exists "proforma_items_select" on proforma_items;
create policy "proforma_items_select" on proforma_items for select to authenticated
  using (app_role() in ('owner','operational','marketing'));
drop policy if exists "invoices_select" on invoices;
create policy "invoices_select" on invoices for select to authenticated
  using (app_role() in ('owner','operational','marketing'));
drop policy if exists "invoice_items_select" on invoice_items;
create policy "invoice_items_select" on invoice_items for select to authenticated
  using (app_role() in ('owner','operational','marketing'));
drop policy if exists "invoice_payments_select" on invoice_payments;
create policy "invoice_payments_select" on invoice_payments for select to authenticated
  using (app_role() in ('owner','operational'));

-- ---------- 6. Hitung total proforma (server-side, sumber kebenaran) ----------
create or replace function public.proforma_recalc(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sub numeric; snap jsonb; ppn_p numeric := 0; pph_p numeric := 0; ppn_a numeric; pph_a numeric;
begin
  select customer_snap into snap from proformas where id = p_id;
  select coalesce(sum(amount), 0) into sub from proforma_items where proforma_id = p_id;
  if coalesce((snap->>'ppn')::boolean, false) then
    select coalesce((select value from settings where key = 'ppn_pct'), 0) into ppn_p;
  end if;
  if coalesce((snap->>'pph23')::boolean, false) then
    select coalesce((select value from settings where key = 'pph23_pct'), 0) into pph_p;
  end if;
  ppn_a := round(sub * ppn_p / 100);
  pph_a := round(sub * pph_p / 100);
  update proformas set subtotal = sub, ppn_pct = ppn_p, ppn_amount = ppn_a,
         pph23_pct = pph_p, pph23_amount = pph_a, total = sub + ppn_a
  where id = p_id;
end $$;
revoke all on function public.proforma_recalc(uuid) from public;

-- ---------- 7. RPC staf ----------
create or replace function public.proforma_create(p_customer uuid, p_trip_ids uuid[], p_valid_days int default 7, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare c customers; pid uuid; n int; t record; i int := 0;
begin
  if app_role() not in ('owner','operational','marketing') then raise exception 'Tidak punya akses.'; end if;
  select * into c from customers where id = p_customer;
  if c.id is null then raise exception 'Customer tidak ditemukan.'; end if;
  if p_trip_ids is null or coalesce(array_length(p_trip_ids, 1), 0) = 0 then raise exception 'Pilih minimal satu trip.'; end if;
  select count(*) into n from trips
   where id = any(p_trip_ids) and customer_id = p_customer and status in ('assigned','on_the_way','delivered');
  if n <> array_length(p_trip_ids, 1) then
    raise exception 'Ada trip yang bukan milik customer ini atau statusnya belum bisa ditagih.';
  end if;

  insert into proformas(pf_no, customer_id, valid_until, term_days, notes, customer_snap)
  values (next_doc_no('PF'), p_customer, public.today_wib() + greatest(coalesce(p_valid_days, 7), 1),
          coalesce(c.term_days, 30), nullif(trim(p_notes), ''),
          jsonb_build_object('name', c.name, 'pic', c.pic, 'phone', c.phone, 'email', c.email,
                             'address', c.address, 'npwp', c.npwp, 'ppn', c.ppn, 'pph23', c.pph23))
  returning id into pid;

  for t in
    select tr.id, tr.trip_no, tr.trip_date, tr.round_trip, tr.selling_price, r.name as rname, ft.name as fname
    from trips tr
    left join routes r on r.id = tr.route_id
    left join fleet_types ft on ft.id = tr.fleet_type_id
    where tr.id = any(p_trip_ids)
    order by tr.trip_date, tr.trip_no
  loop
    i := i + 1;
    insert into proforma_items(proforma_id, seq, trip_id, description, qty, unit_price)
    values (pid, i, t.id,
            'Jasa angkut ' || coalesce(t.rname, '-') || ' (' || coalesce(t.fname, '-') || ')'
              || case when t.round_trip then ' PP' else '' end
              || ' - ' || to_char(t.trip_date, 'DD/MM/YYYY') || ' - ' || t.trip_no,
            1, t.selling_price);
  end loop;

  perform proforma_recalc(pid);
  return pid;
exception when unique_violation then
  raise exception 'Salah satu trip sudah masuk proforma atau invoice aktif lain.';
end $$;

create or replace function public.proforma_save(p_id uuid, p_valid_until date, p_term_days int, p_notes text, p_items jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare p proformas; e jsonb; idx int := 0;
begin
  if app_role() not in ('owner','operational','marketing') then raise exception 'Tidak punya akses.'; end if;
  select * into p from proformas where id = p_id for update;
  if p.id is null then raise exception 'Proforma tidak ditemukan.'; end if;
  if p.status <> 'draft' then raise exception 'Proforma hanya bisa diubah saat masih Draft.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Proforma harus punya minimal satu item.';
  end if;
  if p_valid_until is null or p_valid_until < public.today_wib() then raise exception 'Tanggal berlaku sampai tidak boleh sebelum hari ini.'; end if;

  for e in select * from jsonb_array_elements(p_items) loop
    if coalesce(trim(e->>'description'), '') = '' then raise exception 'Deskripsi item wajib diisi.'; end if;
    if coalesce((e->>'qty')::numeric, 0) <= 0 then raise exception 'Qty item harus lebih dari 0.'; end if;
    if coalesce((e->>'unit_price')::numeric, -1) < 0 then raise exception 'Harga item tidak valid.'; end if;
    if nullif(e->>'trip_id', '') is not null and not exists (
      select 1 from trips t where t.id = (e->>'trip_id')::uuid and t.customer_id = p.customer_id
        and t.status in ('assigned','on_the_way','delivered')
    ) then raise exception 'Ada trip yang bukan milik customer ini.'; end if;
  end loop;

  delete from proforma_items where proforma_id = p_id;
  for e in select * from jsonb_array_elements(p_items) loop
    idx := idx + 1;
    insert into proforma_items(proforma_id, seq, trip_id, description, qty, unit_price)
    values (p_id, idx, nullif(e->>'trip_id', '')::uuid, trim(e->>'description'),
            (e->>'qty')::numeric, (e->>'unit_price')::numeric);
  end loop;

  update proformas set valid_until = p_valid_until, term_days = greatest(coalesce(p_term_days, 30), 0),
         notes = nullif(trim(p_notes), '')
  where id = p_id;
  perform proforma_recalc(p_id);
exception when unique_violation then
  raise exception 'Salah satu trip sudah masuk proforma atau invoice aktif lain.';
end $$;

create or replace function public.proforma_send(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p proformas;
begin
  if app_role() not in ('owner','operational','marketing') then raise exception 'Tidak punya akses.'; end if;
  select * into p from proformas where id = p_id for update;
  if p.id is null then raise exception 'Proforma tidak ditemukan.'; end if;
  if p.status <> 'draft' then raise exception 'Proforma sudah dikirim atau diproses.'; end if;
  if not exists (select 1 from proforma_items where proforma_id = p_id) or p.total <= 0 then
    raise exception 'Proforma kosong atau totalnya 0.';
  end if;
  if p.valid_until < public.today_wib() then raise exception 'Tanggal berlaku sudah lewat. Perbarui dulu.'; end if;
  update proformas set status = 'sent', sent_at = now() where id = p_id;
end $$;

create or replace function public.proforma_cancel(p_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p proformas;
begin
  if app_role() not in ('owner','operational','marketing') then raise exception 'Tidak punya akses.'; end if;
  select * into p from proformas where id = p_id for update;
  if p.id is null then raise exception 'Proforma tidak ditemukan.'; end if;
  if p.status not in ('draft','sent') then raise exception 'Proforma yang sudah disetujui atau ditolak tidak bisa dibatalkan di sini.'; end if;
  update proformas set status = 'cancelled', cancel_reason = nullif(trim(p_reason), '') where id = p_id;
  update proforma_items set active = false where proforma_id = p_id;
end $$;

create or replace function public.invoice_record_payment(
  p_id uuid, p_amount numeric, p_date date default null, p_method text default 'transfer', p_ref text default null, p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare i invoices; outstanding numeric; newpaid numeric;
begin
  if app_role() <> 'owner' then raise exception 'Hanya Owner yang dapat mencatat pembayaran.'; end if;
  select * into i from invoices where id = p_id for update;
  if i.id is null then raise exception 'Invoice tidak ditemukan.'; end if;
  if i.status not in ('issued','partial') then raise exception 'Invoice sudah lunas atau dibatalkan.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal harus lebih dari 0.'; end if;
  if p_method not in ('transfer','cash','other') then raise exception 'Metode tidak valid.'; end if;
  outstanding := i.net_receivable - i.paid_amount;
  if p_amount > outstanding then
    raise exception 'Nominal melebihi sisa tagihan (Rp %).', replace(to_char(outstanding, 'FM999,999,999,999'), ',', '.');
  end if;
  insert into invoice_payments(invoice_id, amount, paid_date, method, ref, note)
  values (p_id, p_amount, coalesce(p_date, public.today_wib()), p_method, nullif(trim(p_ref), ''), nullif(trim(p_note), ''));
  newpaid := i.paid_amount + p_amount;
  update invoices set paid_amount = newpaid,
         status = case when newpaid >= net_receivable then 'paid' else 'partial' end,
         paid_at = case when newpaid >= net_receivable then now() else paid_at end
  where id = p_id;
end $$;

create or replace function public.invoice_void(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  if app_role() <> 'owner' then raise exception 'Hanya Owner yang dapat membatalkan invoice.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Alasan pembatalan wajib diisi.'; end if;
  select * into i from invoices where id = p_id for update;
  if i.id is null then raise exception 'Invoice tidak ditemukan.'; end if;
  if i.status <> 'issued' or i.paid_amount > 0 then
    raise exception 'Invoice yang sudah ada pembayarannya tidak bisa dibatalkan.';
  end if;
  update invoices set status = 'void', void_reason = trim(p_reason) where id = p_id;
  update proforma_items set active = false where proforma_id = i.proforma_id;
  insert into trip_events(trip_id, type, message)
  select trip_id, 'invoice', 'Invoice ' || i.inv_no || ' dibatalkan: ' || trim(p_reason)
  from invoice_items where invoice_id = p_id and trip_id is not null;
end $$;

-- ---------- 8. RPC PUBLIK (customer tanpa login, hanya dengan token rahasia) ----------
create or replace function public.public_get_proforma(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p proformas; items jsonb; comp jsonb; st text; inv text;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into p from proformas where token = p_token and status in ('sent','approved','rejected');
  if p.id is null then return null; end if;
  st := p.status;
  if st = 'sent' and p.valid_until < public.today_wib() then st := 'expired'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('seq', seq, 'description', description, 'qty', qty,
                                               'unit_price', unit_price, 'amount', amount) order by seq), '[]'::jsonb)
    into items from proforma_items where proforma_id = p.id;
  select to_jsonb(c) - 'id' into comp from company_profile c where c.id = 1;
  select i.inv_no into inv from invoices i where i.proforma_id = p.id;
  return jsonb_build_object(
    'number', p.pf_no, 'status', st, 'issue_date', p.issue_date, 'valid_until', p.valid_until,
    'term_days', p.term_days, 'notes', p.notes, 'customer', p.customer_snap,
    'subtotal', p.subtotal, 'ppn_pct', p.ppn_pct, 'ppn_amount', p.ppn_amount,
    'pph23_pct', p.pph23_pct, 'pph23_amount', p.pph23_amount, 'total', p.total,
    'items', items, 'company', comp, 'responded_at', p.responded_at,
    'response_name', p.response_name, 'response_note', p.response_note, 'invoice_no', inv);
end $$;

create or replace function public.public_respond_proforma(p_token text, p_action text, p_name text, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare p proformas; inv_id uuid; inv_no text; nm text := trim(coalesce(p_name, ''));
begin
  if p_action not in ('approve','reject') then raise exception 'Aksi tidak valid.'; end if;
  if nm = '' then raise exception 'Nama Anda wajib diisi.'; end if;
  if p_action = 'reject' and coalesce(trim(p_note), '') = '' then raise exception 'Alasan penolakan wajib diisi.'; end if;
  if p_token is null or length(p_token) < 32 then raise exception 'Link tidak valid.'; end if;

  select * into p from proformas where token = p_token for update;
  if p.id is null or p.status not in ('sent','approved','rejected') then raise exception 'Link tidak valid.'; end if;
  if p.status <> 'sent' then
    raise exception 'Proforma ini sudah %.', case p.status when 'approved' then 'disetujui' else 'ditolak' end;
  end if;
  if p.valid_until < public.today_wib() then
    raise exception 'Proforma sudah kedaluwarsa. Hubungi PT Ada Jalan Saudara untuk proforma baru.';
  end if;

  if p_action = 'reject' then
    update proformas set status = 'rejected', responded_at = now(), response_name = nm, response_note = trim(p_note) where id = p.id;
    update proforma_items set active = false where proforma_id = p.id;
    return jsonb_build_object('status', 'rejected');
  end if;

  update proformas set status = 'approved', responded_at = now(), response_name = nm,
         response_note = nullif(trim(p_note), '') where id = p.id;

  inv_no := next_doc_no('INV');
  insert into invoices(inv_no, proforma_id, customer_id, customer_snap, issue_date, due_date,
                       subtotal, ppn_pct, ppn_amount, pph23_pct, pph23_amount, total, notes)
  values (inv_no, p.id, p.customer_id, p.customer_snap, public.today_wib(), public.today_wib() + p.term_days,
          p.subtotal, p.ppn_pct, p.ppn_amount, p.pph23_pct, p.pph23_amount, p.total, p.notes)
  returning id into inv_id;

  insert into invoice_items(invoice_id, seq, trip_id, description, qty, unit_price, amount)
  select inv_id, seq, trip_id, description, qty, unit_price, amount from proforma_items where proforma_id = p.id;

  insert into trip_events(trip_id, type, message)
  select trip_id, 'invoice', 'Invoice ' || inv_no || ' terbit (proforma disetujui ' || nm || ')'
  from proforma_items where proforma_id = p.id and trip_id is not null;

  return jsonb_build_object('status', 'approved', 'invoice_no', inv_no);
end $$;

-- ---------- 9. Hak eksekusi ----------
revoke all on function public.proforma_create(uuid, uuid[], int, text) from public;
revoke all on function public.proforma_save(uuid, date, int, text, jsonb) from public;
revoke all on function public.proforma_send(uuid) from public;
revoke all on function public.proforma_cancel(uuid, text) from public;
revoke all on function public.invoice_record_payment(uuid, numeric, date, text, text, text) from public;
revoke all on function public.invoice_void(uuid, text) from public;
revoke all on function public.public_get_proforma(text) from public;
revoke all on function public.public_respond_proforma(text, text, text, text) from public;
grant execute on function public.proforma_create(uuid, uuid[], int, text) to authenticated;
grant execute on function public.proforma_save(uuid, date, int, text, jsonb) to authenticated;
grant execute on function public.proforma_send(uuid) to authenticated;
grant execute on function public.proforma_cancel(uuid, text) to authenticated;
grant execute on function public.invoice_record_payment(uuid, numeric, date, text, text, text) to authenticated;
grant execute on function public.invoice_void(uuid, text) to authenticated;
grant execute on function public.public_get_proforma(text) to anon, authenticated;
grant execute on function public.public_respond_proforma(text, text, text, text) to anon, authenticated;