-- =====================================================================
-- Ada Jalan Saudara TMS - Chat 1-ke-1 + Panggilan suara (WebRTC)
-- Permintaan Owner (tambahan di luar roadmap, dicatat di BACKLOG B-50).
-- Jalankan SEKALI di Supabase > SQL Editor, setelah 001-004. Aman diulang.
-- =====================================================================

-- ---------- 1. Kehadiran (online/offline) ----------
create table if not exists user_presence (
  user_id uuid primary key references profiles(id) on delete cascade,
  last_seen timestamptz not null default now()
);

-- ---------- 2. Pesan ----------
create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text','call')),
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists chat_pair_idx on chat_messages(least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index if not exists chat_unread_idx on chat_messages(recipient_id) where read_at is null;

-- ---------- 3. Sinyal panggilan (offer/answer/ice) - sementara ----------
create table if not exists call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null,
  from_id uuid not null references profiles(id) on delete cascade,
  to_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('offer','answer','ice','hangup','reject','busy')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index if not exists call_signals_to_idx on call_signals(to_id, id);

-- ---------- 4. RLS: hanya peserta percakapan yang boleh membaca; tulis lewat RPC ----------
alter table user_presence enable row level security;
alter table chat_messages enable row level security;
alter table call_signals enable row level security;

drop policy if exists "chat_select" on chat_messages;
create policy "chat_select" on chat_messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "signals_select" on call_signals;
create policy "signals_select" on call_signals for select to authenticated
  using (to_id = auth.uid());

-- presence tidak dibaca langsung; lewat chat_directory()

-- ---------- 5. RPC ----------
create or replace function public.chat_heartbeat() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into user_presence(user_id, last_seen) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen = now();
end $$;

-- Daftar kontak: semua pengguna lain, status online, pesan terakhir, jumlah belum dibaca
create or replace function public.chat_directory() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'online')::boolean desc, x->>'last_at' desc nulls last, x->>'name')
    from (
      select jsonb_build_object(
        'id', p.id,
        'name', coalesce(nullif(trim(p.full_name), ''), split_part(p.email, '@', 1), 'Pengguna'),
        'role', p.role,
        'online', coalesce(u.last_seen > now() - interval '75 seconds', false),
        'last_seen', u.last_seen,
        'unread', (select count(*) from chat_messages m where m.sender_id = p.id and m.recipient_id = me and m.read_at is null),
        'last_body', lm.body,
        'last_at', lm.created_at
      ) as x
      from profiles p
      left join user_presence u on u.user_id = p.id
      left join lateral (
        select body, created_at from chat_messages m
        where (m.sender_id = me and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = me)
        order by created_at desc limit 1
      ) lm on true
      where p.id <> me
    ) t
  ), '[]'::jsonb);
end $$;

create or replace function public.chat_send(p_to uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b text := trim(coalesce(p_body, '')); mid uuid;
begin
  if me is null then raise exception 'Belum login.'; end if;
  if p_to is null or p_to = me then raise exception 'Penerima tidak valid.'; end if;
  if not exists (select 1 from profiles where id = p_to) then raise exception 'Penerima tidak ditemukan.'; end if;
  if b = '' then raise exception 'Pesan kosong.'; end if;
  if length(b) > 2000 then raise exception 'Pesan terlalu panjang (maks 2000 karakter).'; end if;
  if (select count(*) from chat_messages where sender_id = me and created_at > now() - interval '10 seconds') >= 20 then
    raise exception 'Terlalu cepat. Tunggu sebentar.';
  end if;
  insert into chat_messages(sender_id, recipient_id, body) values (me, p_to, b) returning id into mid;
  return mid;
end $$;

create or replace function public.chat_mark_read(p_from uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return 0; end if;
  update chat_messages set read_at = now()
  where recipient_id = auth.uid() and sender_id = p_from and read_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Catatan panggilan di riwayat chat (status: answered | missed | rejected | busy | failed)
create or replace function public.chat_log_call(p_to uuid, p_status text, p_seconds int default 0) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); txt text;
begin
  if me is null or p_to is null or p_to = me then return; end if;
  if not exists (select 1 from profiles where id = p_to) then return; end if;
  txt := case p_status
    when 'answered' then 'Panggilan suara ' || (greatest(coalesce(p_seconds,0),0) / 60) || ' mnt ' || (greatest(coalesce(p_seconds,0),0) % 60) || ' dtk'
    when 'missed'   then 'Panggilan tidak terjawab'
    when 'rejected' then 'Panggilan ditolak'
    when 'busy'     then 'Panggilan sibuk'
    else 'Panggilan gagal tersambung' end;
  insert into chat_messages(sender_id, recipient_id, kind, body, read_at)
  values (me, p_to, 'call', txt, case when p_status = 'answered' then now() else null end);
end $$;

create or replace function public.call_signal_send(p_to uuid, p_call uuid, p_kind text, p_payload jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Belum login.'; end if;
  if p_to is null or p_to = me then raise exception 'Tujuan tidak valid.'; end if;
  if p_kind not in ('offer','answer','ice','hangup','reject','busy') then raise exception 'Jenis sinyal tidak valid.'; end if;
  if not exists (select 1 from profiles where id = p_to) then raise exception 'Tujuan tidak ditemukan.'; end if;
  if length(coalesce(p_payload, '{}'::jsonb)::text) > 20000 then raise exception 'Sinyal terlalu besar.'; end if;
  insert into call_signals(call_id, from_id, to_id, kind, payload) values (p_call, me, p_to, p_kind, coalesce(p_payload, '{}'::jsonb));
  delete from call_signals where created_at < now() - interval '1 hour';   -- bersih-bersih oportunistik
end $$;

-- ---------- 6. Hak eksekusi ----------
revoke all on function public.chat_heartbeat() from public;
revoke all on function public.chat_directory() from public;
revoke all on function public.chat_send(uuid, text) from public;
revoke all on function public.chat_mark_read(uuid) from public;
revoke all on function public.chat_log_call(uuid, text, int) from public;
revoke all on function public.call_signal_send(uuid, uuid, text, jsonb) from public;
grant execute on function public.chat_heartbeat() to authenticated;
grant execute on function public.chat_directory() to authenticated;
grant execute on function public.chat_send(uuid, text) to authenticated;
grant execute on function public.chat_mark_read(uuid) to authenticated;
grant execute on function public.chat_log_call(uuid, text, int) to authenticated;
grant execute on function public.call_signal_send(uuid, uuid, text, jsonb) to authenticated;

-- ---------- 7. Realtime ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table chat_messages; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table call_signals; exception when duplicate_object then null; end;
  end if;
end $$;