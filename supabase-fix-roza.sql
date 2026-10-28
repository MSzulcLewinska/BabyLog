-- =============================================================
-- BabyLog — scalenie dwóch wpisów Magdy w profilu „Róża"
--
-- W profilu są dwa wiersze z e-mailem magda.test.medystacja@gmail.com
-- (ta sama osoba). Zostawiamy JEDEN — ten, z którego korzystasz
-- w aplikacji (najnowszy) — i nadajemy mu rolę rodzica.
--
-- Każde zdanie poniżej jest samodzielne (używa CTE), więc można
-- wkleić je jedno po drugim albo całość naraz. Nic się nie trzyma
-- w pamięci między krokami, więc kolejność nie ma znaczenia.
--
-- Profil jest rozpoznawany automatycznie: ten, w którym jest więcej
-- niż jeden wpis z Twoim e-mailem. Nie wpisujemy nazwy ręcznie.
-- =============================================================


-- ---------- 1. PRZENIESENIE ZDARZEŃ ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 2
),
keep_row as (
  select m.id
  from public.members m, profile p
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  order by m.created_at desc
  limit 1
),
drop_rows as (
  select m.id
  from public.members m, profile p, keep_row k
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
    and m.id <> k.id
)
update public.events e
   set member_id = (select id from keep_row)
 where e.member_id in (select id from drop_rows);


-- ---------- 2. PRZENIESIENIE POMIARÓW ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 2
),
keep_row as (
  select m.id
  from public.members m, profile p
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  order by m.created_at desc
  limit 1
),
drop_rows as (
  select m.id
  from public.members m, profile p, keep_row k
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
    and m.id <> k.id
)
update public.measurements x
   set member_id = (select id from keep_row)
 where x.member_id in (select id from drop_rows);


-- ---------- 3. USUNIĘCIE ZDUBLOWANYCH TOKENÓW POWIADOMIEŃ ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 2
),
keep_row as (
  select m.id
  from public.members m, profile p
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  order by m.created_at desc
  limit 1
),
drop_rows as (
  select m.id
  from public.members m, profile p, keep_row k
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
    and m.id <> k.id
)
delete from public.push_tokens t
 where t.member_id in (select id from drop_rows)
   and t.token in (select token from public.push_tokens where member_id = (select id from keep_row));


-- ---------- 4. PRZENIESIENIE POZOSTAŁYCH TOKENÓW ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 2
),
keep_row as (
  select m.id
  from public.members m, profile p
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  order by m.created_at desc
  limit 1
),
drop_rows as (
  select m.id
  from public.members m, profile p, keep_row k
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
    and m.id <> k.id
)
update public.push_tokens t
   set member_id = (select id from keep_row)
 where t.member_id in (select id from drop_rows);


-- ---------- 5. USUNIĘCIE ZDUBLOWANEGO WIERZZA CZŁONKA ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 2
),
keep_row as (
  select m.id
  from public.members m, profile p
  where m.child_id = p.id
    and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  order by m.created_at desc
  limit 1
)
delete from public.members m
 using profile p, keep_row k
 where m.child_id = p.id
   and m.id <> k.id
   and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com';


-- ---------- 6. MAGDA = RODZIC (owner) ----------

with profile as (
  select c.id
  from public.children c
  where (
    select count(*)
    from public.members m
    where m.child_id = c.id
      and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com'
  ) >= 1
)
update public.members m
   set role = 'owner'
 where m.child_id = (select id from profile)
   and lower(trim(coalesce(m.email, ''))) = 'magda.test.medystacja@gmail.com';


-- ---------- 7. POZOSTALI = OPIEKUN (member) ----------

update public.members m
   set role = 'member'
 where m.child_id in (select id from public.children)
   and m.role not in ('member', 'owner')
   and lower(trim(coalesce(m.email, ''))) <> 'magda.test.medystacja@gmail.com';


-- ---------- 8. WERYFIKACJA ----------

select
  c.name                                    as profil,
  m.name                                    as czlonk,
  coalesce(m.email, m.owner_email, 'brak') as konto,
  m.role                                    as rola,
  to_char(m.created_at, 'DD.MM HH24:MI')   as dolaczyl
from public.members m
join public.children c on c.id = m.child_id
where c.id in (
  select c2.id
  from public.children c2
  where exists (
    select 1 from public.members m2
    where m2.child_id = c2.id
      and lower(trim(coalesce(m2.email, ''))) = 'magda.test.medystacja@gmail.com'
  )
)
order by c.name, m.created_at;
