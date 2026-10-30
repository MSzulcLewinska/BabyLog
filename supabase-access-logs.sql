-- =============================================================
-- BabyLog — dziennik logowań (jedno wejście na osobę, okno 24 h)
--
-- Wcześniej każde wywołanie dodawało nowy wiersz, więc jedno wejście
-- potrafiło pojawić się kilka razy (start aplikacji + aktywacja konta
-- + powrót z tła). Teraz:
--   * log_member_access aktualizuje istniejący wpis z ostatniej doby,
--   * get_access_logs zwraca tylko ostatnie 24 h i po jednym wpisie
--     na osobę (najnowszy).
-- =============================================================

create table if not exists public.access_logs (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  member_id uuid,
  member_name text,
  role text,
  device_id text,
  created_at timestamptz not null default now()
);

create index if not exists access_logs_child_created_idx on public.access_logs(child_id, created_at desc);

alter table public.access_logs enable row level security;

-- Tylko właściciel może przeglądać logi
drop policy if exists "access_logs_select_owner" on public.access_logs;
create policy "access_logs_select_owner" on public.access_logs
  for select using (public.current_is_owner(child_id));

-- Zapis wyłącznie przez funkcję security definer
drop policy if exists "access_logs_insert_deny" on public.access_logs;
create policy "access_logs_insert_deny" on public.access_logs
  for insert with check (false);

-- Starsze wersje funkcji (różne typy parametrów) — usuwamy wszystkie.
drop function if exists public.log_member_access(uuid, uuid, text, text, text);
drop function if exists public.log_member_access(uuid, text, text, text, text);

/*
 * Jedno wejście na osobę w ciągu doby. Jeśli wpis już istnieje,
 * odświeżamy tylko jego datę i dane — zamiast dopisywać kolejny.
 * Blokada doradcza chroni przed wyścigiem dwóch równoległych żądań.
 */
create or replace function public.log_member_access(
  p_child uuid,
  p_member_id text,
  p_member_name text,
  p_role text,
  p_device_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_found boolean := false;
  v_member_uuid uuid;
  v_key text;
  v_existing uuid;
  v_name text;
  v_role text;
begin
  begin
    v_member_uuid := nullif(trim(p_member_id), '')::uuid;
  exception when others then
    v_member_uuid := null;
  end;

  v_member_uuid := coalesce(
    v_member_uuid,
    case
      when trim(coalesce(p_device_id, '')) ~* '^[0-9a-f-]{36}$'
        then trim(p_device_id)::uuid
      else null
    end
  );

  if v_member_uuid is not null then
    select * into v_member
    from public.members m
    where m.child_id = p_child
      and m.id = v_member_uuid
    limit 1;

    v_found := found;
  end if;

  v_name := coalesce(
    nullif(trim(p_member_name), ''),
    case when v_found then v_member.name end,
    'Nieznany'
  );

  v_role := coalesce(
    nullif(trim(p_role), ''),
    case when v_found then v_member.role end,
    'member'
  );

  v_key := coalesce(
    nullif(trim(p_device_id), ''),
    nullif(trim(p_member_id), ''),
    ''
  );

  -- Serializacja równoległych zapisów dla tej samej osoby.
  perform pg_advisory_xact_lock(
    hashtext(p_child::text || ':' || coalesce(v_key, v_member_uuid::text, v_name))
  );

  select l.id into v_existing
  from public.access_logs l
  where l.child_id = p_child
    and l.created_at > now() - interval '24 hours'
    and (
      (v_key <> '' and coalesce(l.device_id, '') = v_key)
      or (v_member_uuid is not null and l.member_id = v_member_uuid)
    )
  order by l.created_at desc
  limit 1;

  if v_existing is not null then
    update public.access_logs l
       set created_at = now(),
           member_name = v_name,
           role = v_role,
           member_id = coalesce(l.member_id, v_member_uuid),
           device_id = coalesce(nullif(l.device_id, ''), nullif(v_key, ''))
     where l.id = v_existing;
  else
    insert into public.access_logs(child_id, member_id, member_name, role, device_id)
    values (
      p_child,
      case when v_found then v_member.id else v_member_uuid end,
      v_name,
      v_role,
      nullif(v_key, '')
    );
  end if;
exception
  when others then
    -- Dziennik nie może nigdy blokować aplikacji.
    null;
end;
$$;

create or replace function public.get_access_logs(p_child uuid, p_limit integer default 200)
returns table(id uuid, child_id uuid, member_id uuid, member_name text, role text, device_id text, created_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select id, child_id, member_id, member_name, role, device_id, created_at
  from (
    select distinct on (
      coalesce(member_id::text, device_id, lower(coalesce(member_name, '')), id::text)
    )
      id, child_id, member_id, member_name, role, device_id, created_at
    from public.access_logs
    where child_id = p_child
      and public.current_is_owner(p_child)
      and created_at > now() - interval '24 hours'
    order by
      coalesce(member_id::text, device_id, lower(coalesce(member_name, '')), id::text),
      created_at desc
  ) as recent
  order by created_at desc
  limit coalesce(p_limit, 200);
$$;

grant execute on function public.log_member_access(uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.get_access_logs(uuid, integer) to anon, authenticated;
