-- =============================================================
-- BabyLog — naprawa constraintu roli w tabeli members
--
-- Błąd przy zmianie roli:
--   "new row for relation members violates check constraint
--    members_role_check"
--
-- Znaczy: wartość, którą wysyła aplikacja, nie jest dopuszczona przez
-- constraint zapisany w bazie. W kodzie (supabase-schema.sql) jest:
--     check (role in ('owner', 'member', 'observer'))
-- ale w live bazie约束 jest prawdopodobnie starsze i nie przepuszcza
-- 'observer' (albo ma inny zestaw wartości).
--
-- ETAP 1 pokazuje, co faktycznie jest w bazie.
-- ETAP 2 poprawia constraint tak, żeby przepuszczał trzy role:
-- owner, member, observer — zgodnie z kodem aplikacji.
--
-- Uruchom w Supabase → SQL Editor. Można wkleić całość naraz.
-- =============================================================


-- ---------- ETAP 1: co jest w bazie teraz ----------

select
  con.conname                                   as constraint,
  pg_get_constraintdef(con.oid)                as definicja
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
where rel.relname = 'members'
  and con.contype = 'c'
order by con.conname;

-- wartości, które są dziś w użyciu (nie ruszamy ich)
select role, count(*) as ile from public.members group by role order by role;


-- ---------- ETAP 2: poprawka constraintu ----------

begin;

-- Najpierw zdejmujemy stare ograniczenie. Nazwa w komunikacie błędu to
-- domyślna generowana przez Postgres, ale warianty znamy z ETAPU 1 —
-- usuwamy wszystkie checki dotyczące roli, żeby nie zgadywać nazwy.
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    where rel.relname = 'members'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%role%'
  loop
    raise notice 'Usuwam constraint: %', r.conname;
    execute format(
      'alter table public.members drop constraint %I',
      r.conname
    );
  end loop;

  if not found then
    raise notice 'Nie znalazlem constraintu roli — dodaje nowy.';
  end if;
end;
$$;

-- Dodajemy poprawny constraint: dozwolone role zgodne z aplikacją.
alter table public.members
  add constraint members_role_check
  check (role in ('owner', 'member', 'observer'));

commit;


-- ---------- ETAP 3: weryfikacja ----------

select
  con.conname            as constraint,
  pg_get_constraintdef(con.oid) as definicja
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
where rel.relname = 'members'
  and con.contype = 'c'
  and pg_get_constraintdef(con.oid) ilike '%role%';

select role, count(*) as ile
from public.members
group by role
order by role;
