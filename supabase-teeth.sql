-- =============================================================
-- BabyLog — ząbkowanie w chmurze
--
-- Data wyjścia każdego zęba mlecznego (FDI) trzymana jest w tabeli
-- teeth, wspólnej dla wszystkich członków dziecka. Dzięki temu oboje
-- rodziców widzi te same daty, a dane przeżywają zmianę telefonu.
-- Obserwator czyta, właściciel i opiekun zmieniają.
-- =============================================================

create table if not exists public.teeth (
  child_id uuid not null references public.children (id) on delete cascade,
  tooth_id text not null,
  erupted_at date not null,
  updated_at timestamptz not null default now(),
  primary key (child_id, tooth_id),
  constraint teeth_tooth_id_check check (
    tooth_id in (
      '51', '52', '53', '54', '55',
      '61', '62', '63', '64', '65',
      '71', '72', '73', '74', '75',
      '81', '82', '83', '84', '85'
    )
  )
);

create index if not exists teeth_child_idx on public.teeth (child_id);

alter table public.teeth enable row level security;

-- odczyt: wszyscy członkowie dziecka (także obserwator)
drop policy if exists "teeth_select_member" on public.teeth;
create policy "teeth_select_member" on public.teeth
  for select using (child_id = public.current_member_child ());

-- zapis: tylko właściciel i opiekun, obserwator nie może nic zmienić
drop policy if exists "teeth_member_write" on public.teeth;
create policy "teeth_member_write" on public.teeth
  for all using (
    child_id = public.current_member_child ()
    and public.current_member_role () in ('owner', 'member')
  ) with check (
    child_id = public.current_member_child ()
    and public.current_member_role () in ('owner', 'member')
  );
