begin;

do $$
begin
  assert not has_table_privilege('anon', 'public.digital_withdrawal_requests', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.digital_withdrawal_requests', 'INSERT');
  assert not has_function_privilege('anon', 'public.submit_digital_withdrawal(uuid,text,text,text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.submit_digital_withdrawal(uuid,text,text,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.claim_digital_withdrawal_mail(uuid)', 'EXECUTE');
end;
$$;

set local role service_role;

do $$
declare
  test_id uuid := gen_random_uuid();
  contact text := gen_random_uuid()::text || '@example.test';
  stored public.digital_withdrawal_requests;
  repeated public.digital_withdrawal_requests;
  extra public.digital_withdrawal_requests;
begin
  select * into stored from public.submit_digital_withdrawal(test_id, 'Test Person', contact, 'Einmalkauf');
  assert stored.id = test_id and stored.automatic_confirmation;
  select * into repeated from public.submit_digital_withdrawal(test_id, 'Test Person', contact, 'Einmalkauf');
  assert repeated.received_at = stored.received_at;
  assert (select count(*) from public.claim_digital_withdrawal_mail(test_id)) = 1;
  assert (select count(*) from public.claim_digital_withdrawal_mail(test_id)) = 0;
  assert not exists (
    select from public.submit_digital_withdrawal(test_id, 'Test Person', contact, 'Anderer Vertrag')
  );
  for i in 1..3 loop
    perform public.submit_digital_withdrawal(gen_random_uuid(), 'Test Person', contact, 'Weiterer Einmalkauf');
  end loop;
  select * into extra from public.submit_digital_withdrawal(gen_random_uuid(), 'Test Person', upper(contact), 'Einmalkauf');
  assert extra.id is not null and not extra.automatic_confirmation;
  assert extra.buyer_delivery_at is null and extra.support_delivery_at is null;
  assert (select count(*) from public.digital_withdrawal_requests where lower(contact_email) = contact) = 5;
end;
$$;

rollback;
