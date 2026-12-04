create table public.digital_purchase_receipts (
  order_id uuid not null references public.payment_orders(id) on delete cascade,
  product_id uuid not null,
  buyer_id uuid not null,
  product_title text not null,
  coach_name text not null,
  amount_cents integer not null check (amount_cents >= 0),
  withdrawal_consent_at timestamptz,
  created_at timestamptz not null default now(),
  mail_after timestamptz not null default now(),
  recipient_email text,
  recipient_name text,
  sent_at timestamptz,
  handled_at timestamptz,
  check ((recipient_email is null) = (recipient_name is null)),
  primary key (order_id, product_id)
);

alter table public.digital_purchase_receipts enable row level security;
revoke all on public.digital_purchase_receipts from public, anon, authenticated;
grant select, insert, update on public.digital_purchase_receipts to service_role;

create index digital_purchase_receipts_pending on public.digital_purchase_receipts (mail_after)
  where sent_at is null and handled_at is null;

create function private.queue_digital_purchase_receipts()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  -- The paid entitlement and the queued receipt commit together. A required
  -- refund or an order for an already-owned free product has no matching row.
  insert into public.digital_purchase_receipts (
    order_id, product_id, buyer_id, product_title, coach_name, amount_cents, withdrawal_consent_at
  )
  select new.id, p.id, new.buyer_id, p.title, c.display_name,
    (item->>'amountCents')::integer, purchase.withdrawal_consent_at
  from pg_catalog.jsonb_array_elements(new.reference->'items') item
  join public.products p on p.id = (item->>'productId')::uuid and p.creator_id = new.creator_id
  join public.creator_profiles c on c.id = p.creator_id
  join public.purchases purchase on purchase.buyer_id = new.buyer_id and purchase.product_id = p.id
    and purchase.stripe_livemode = new.stripe_livemode
    and purchase.stripe_checkout_session_id = new.stripe_checkout_session_id
    and purchase.payment_status = 'paid'
  on conflict (order_id, product_id) do nothing;
  return new;
end;
$$;

revoke all on function private.queue_digital_purchase_receipts() from public, anon, authenticated;
grant execute on function private.queue_digital_purchase_receipts() to service_role;

create trigger queue_digital_purchase_receipts
after update of state on public.payment_orders
for each row
when (
  new.kind = 'products' and new.stripe_livemode and new.state = 'fulfilled'
  and old.state is distinct from new.state and new.stripe_checkout_session_id is not null
)
execute function private.queue_digital_purchase_receipts();

create function private.purchase_receipt_dispatch_ready() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select not notification_dispatch_paused
    from private.account_deletion_release where singleton), false);
$$;

revoke all on function private.purchase_receipt_dispatch_ready() from public, anon, authenticated;
grant execute on function private.purchase_receipt_dispatch_ready() to service_role;

create function public.claim_digital_purchase_receipt(p_order_id uuid, p_product_id uuid)
returns setof public.digital_purchase_receipts
language sql security invoker set search_path = ''
as $$
  update public.digital_purchase_receipts
     set mail_after = now() + interval '5 minutes'
   where order_id = p_order_id and product_id = p_product_id
     and sent_at is null and handled_at is null and mail_after <= now()
     and created_at > now() - interval '20 hours'
     and private.purchase_receipt_dispatch_ready()
  returning *;
$$;

revoke all on function public.claim_digital_purchase_receipt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_digital_purchase_receipt(uuid, uuid) to service_role;
