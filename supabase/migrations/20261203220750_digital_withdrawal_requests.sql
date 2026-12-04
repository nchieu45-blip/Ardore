create table public.digital_withdrawal_requests (
  id uuid primary key,
  buyer_name text not null check (char_length(buyer_name) between 2 and 120),
  contact_email text not null check (char_length(contact_email) between 3 and 254),
  contract_reference text not null check (char_length(contract_reference) between 2 and 300),
  received_at timestamptz not null default now(),
  buyer_delivery_at timestamptz,
  support_delivery_at timestamptz,
  mail_after timestamptz not null default now(),
  automatic_confirmation boolean not null,
  handled_at timestamptz
);

alter table public.digital_withdrawal_requests enable row level security;
revoke all on public.digital_withdrawal_requests from public, anon, authenticated;
grant select, insert, update on public.digital_withdrawal_requests to service_role;

create index digital_withdrawal_confirmation_recipient
  on public.digital_withdrawal_requests (lower(contact_email), received_at)
  where automatic_confirmation;
create index digital_withdrawal_pending_mail
  on public.digital_withdrawal_requests (mail_after)
  where (automatic_confirmation and buyer_delivery_at is null) or support_delivery_at is null;

create function public.submit_digital_withdrawal(
  p_id uuid, p_buyer_name text, p_contact_email text, p_contract_reference text
) returns setof public.digital_withdrawal_requests
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stored public.digital_withdrawal_requests%rowtype;
  auto_confirm boolean;
begin
  -- Limit automatic email to an unverified address. Every declaration remains
  -- recorded and routed to support, including cases needing a manual receipt.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lower(p_contact_email), 7123));
  select count(*) < 4 into auto_confirm
  from public.digital_withdrawal_requests
  where lower(contact_email) = lower(p_contact_email)
    and automatic_confirmation and received_at > now() - interval '1 hour';

  insert into public.digital_withdrawal_requests (
    id, buyer_name, contact_email, contract_reference, automatic_confirmation
  ) values (p_id, p_buyer_name, p_contact_email, p_contract_reference, auto_confirm)
  on conflict (id) do nothing;

  select * into stored from public.digital_withdrawal_requests where id = p_id;
  if stored.buyer_name = p_buyer_name and stored.contact_email = p_contact_email
    and stored.contract_reference = p_contract_reference then
    return next stored;
  end if;
end;
$$;

revoke all on function public.submit_digital_withdrawal(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_digital_withdrawal(uuid, text, text, text) to service_role;

create function public.claim_digital_withdrawal_mail(p_id uuid)
returns setof public.digital_withdrawal_requests
language sql
security invoker
set search_path = ''
as $$
  update public.digital_withdrawal_requests
     set mail_after = now() + interval '5 minutes'
   where id = p_id and mail_after <= now()
     and received_at > now() - interval '20 hours'
     and ((automatic_confirmation and buyer_delivery_at is null) or support_delivery_at is null)
  returning *;
$$;

revoke all on function public.claim_digital_withdrawal_mail(uuid) from public, anon, authenticated;
grant execute on function public.claim_digital_withdrawal_mail(uuid) to service_role;
