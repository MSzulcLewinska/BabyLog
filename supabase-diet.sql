-- =============================================================
-- BabyLog — lista BLW w chmurze
--
-- Status produktów (dane / czeka) trzymany był wyłącznie w
-- AsyncStorage pod kluczem babylog_diet_<childId>. Skutki:
--   * odinstalowanie aplikacji kasowało statusy,
--   * drugi rodzic widział inną listę niż pierwszy.
--
-- Tabela diet_items wspólna dla wszystkich członków dziecka.
-- Obserwator czyta, właściciel i opiekun zmieniają.
-- =============================================================

create table if not exists public.diet_items (
  id text not null,
  child_id uuid not null references public.children (id) on delete cascade,
  category_id text not null,
  name text not null,
  icon text not null,
  custom boolean not null default false,
  status text,
  created_at timestamptz not null default now(),
  primary key (id, child_id),
  constraint diet_items_status_check check (status is null or status in ('given', 'wait'))
);

create index if not exists diet_items_child_idx on public.diet_items (child_id);

alter table public.diet_items enable row level security;

-- odczyt: wszyscy członkowie dziecka (także obserwator)
drop policy if exists "diet_items_select_member" on public.diet_items;
create policy "diet_items_select_member" on public.diet_items
  for select using (child_id = public.current_member_child ());

-- zapis: tylko właściciel i opiekun, obserwator nie może nic dodać
drop policy if exists "diet_items_member_write" on public.diet_items;
create policy "diet_items_member_write" on public.diet_items
  for all using (
    child_id = public.current_member_child ()
    and public.current_member_role () in ('owner', 'member')
  ) with check (
    child_id = public.current_member_child ()
    and public.current_member_role () in ('owner', 'member')
  );

-- Usuwanie produktu i zerowanie statusów idą przez funkcje poniżej,
-- żeby nie zostawiać osieroconych wierszy.
create or replace function public.set_diet_status (
  p_child uuid,
  p_id text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_member_child () is distinct from p_child then
    raise exception 'Brak dostępu do tego dziecka';
  end if;

  if public.current_member_role () not in ('owner', 'member') then
    raise exception 'Obserwator nie może zmieniać listy BLW';
  end if;

  if p_status is not null and p_status not in ('given', 'wait') then
    raise exception 'Nieznany status BLW';
  end if;

  insert into public.diet_items (id, child_id, category_id, name, icon, status)
  values (p_id, p_child, 'custom', p_id, '', p_status)
  on conflict (id, child_id) do update
    set status = excluded.status;
end;
$$;

create or replace function public.set_diet_status_bulk (
  p_child uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_member_child () is distinct from p_child then
    raise exception 'Brak dostępu do tego dziecka';
  end if;

  if public.current_member_role () not in ('owner', 'member') then
    raise exception 'Obserwator nie może zmieniać listy BLW';
  end if;

  update public.diet_items
     set status = null
   where child_id = p_child and status is not null;
end;
$$;

grant execute on function public.set_diet_status (uuid, text, text) to anon, authenticated;
grant execute on function public.set_diet_status_bulk (uuid, text) to anon, authenticated;