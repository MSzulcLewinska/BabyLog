-- =============================================================
-- BabyLog — ostatni kawałek: definicje funkcji pomocniczych RLS
-- oraz komplet polityk na members (z czytelnymi warunkami).
-- Jeden blok, jedna komórka. Nic nie zmienia.
-- =============================================================

select
  'POLITYKI_MEMBERS' as sekcja,
  string_agg(
    pol.polname || ' [cmd=' || case pol.polcmd
      when 'r' then 'select' when 'a' then 'insert'
      when 'w' then 'update' when 'd' then 'delete' else '?' end || ']'
    || ' permissive=' || pol.polpermissive,
    chr(10) || '  '
  ) as szczegoly
from pg_policy pol
join pg_class rel on rel.oid = pol.polrelid
where rel.relname = 'members'
union all
select
  'FUNKCJE_RLS',
  string_agg(
    '--- ' || p.proname || chr(10) || pg_get_functiondef(p.oid),
    chr(10)
  )
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('current_is_owner', 'current_member_role', 'current_member_id')
  and p.prorettype = 'boolean'::regtype
   or (n.nspname = 'public' and p.proname in ('current_member_role'));
