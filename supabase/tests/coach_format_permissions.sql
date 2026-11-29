-- Run after the coach format migrations. Checks effective privileges without changing data.
do $$
begin
  if not has_column_privilege('authenticated', 'public.creator_profiles', 'format', 'UPDATE')
    or has_column_privilege('anon', 'public.creator_profiles', 'format', 'UPDATE')
    or has_table_privilege('authenticated', 'public.creator_profiles', 'UPDATE')
  then
    raise exception 'Expected a column-specific authenticated update grant for coach format';
  end if;

  if not (select relrowsecurity from pg_class where oid = 'public.creator_profiles'::regclass) then
    raise exception 'Coach profile edits require row-level security';
  end if;
end;
$$;
