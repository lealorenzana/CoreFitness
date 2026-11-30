-- 0305: every policy reads the signed-in user once per query, not once per row (audit 2026-11-30).
--
-- 175 policies called auth.uid() (and a few auth.jwt() / auth.role()) bare. Postgres then calls it again for
-- every row it checks; wrapped as (select auth.uid()) it is computed once and reused (Supabase's advisor:
-- auth_rls_initplan). The value is the same, so what each policy allows does not change.
--
-- Each policy is changed in place with ALTER POLICY (never dropped and re-made, so no moment without it),
-- from its own text as Postgres prints it. Re-runnable: a policy already wrapped is left alone.
--
-- A policy with a subquery of its own (EXISTS / SELECT ... FROM) is left as it is: wrapping changes the order in
-- which Postgres evaluates its conditions, and on classes that made the subquery on bookings run first, whose own
-- policy reads classes again (infinite recursion, caught by tenancy-isolation). Only plain policies are changed.
--
-- And no policy on a table that another policy's subquery reads (classes, for one): Postgres checks a chain of
-- policies for recursion only where a policy has a subquery, and (select auth.uid()) is one, so wrapping a plain
-- classes policy made the existing classes -> bookings -> classes chain fail that check.

do $$
declare
  p record;
  wrap constant text := '(?<!SELECT )auth\.(uid|jwt|role)\(\)';
  new_qual text;
  new_check text;
  read_by_others text[];
begin
  select coalesce(array_agg(distinct lower(m[1])), '{}') into read_by_others
    from pg_policies, regexp_matches(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                                     '(?:FROM|JOIN)\s+(?:public\.|storage\.)?"?(\w+)', 'gi') m;
  for p in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname in ('public', 'storage')
       and coalesce(qual, '') || coalesce(with_check, '') ~ wrap
       and coalesce(qual, '') || coalesce(with_check, '') !~* '\mSELECT\M(?! auth\.(uid|jwt|role)\(\))'
       and tablename <> all (read_by_others)
  loop
    new_qual  := regexp_replace(p.qual,       wrap, '(SELECT auth.\1())', 'g');
    new_check := regexp_replace(p.with_check, wrap, '(SELECT auth.\1())', 'g');
    execute format('alter policy %I on %I.%I%s%s', p.policyname, p.schemaname, p.tablename,
      case when p.qual       is null then '' else ' using (' || new_qual || ')' end,
      case when p.with_check is null then '' else ' with check (' || new_check || ')' end);
  end loop;
end $$;
