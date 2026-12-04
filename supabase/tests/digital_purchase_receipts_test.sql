-- Run only against the isolated Ardore test database with its synthetic
-- Testdownload fixture and purchase created through test-only Auth users.
begin;

do $$
begin
  assert not has_table_privilege('anon', 'public.digital_purchase_receipts', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.digital_purchase_receipts', 'UPDATE');
  assert not has_function_privilege('authenticated', 'public.claim_digital_purchase_receipt(uuid,uuid)', 'EXECUTE');
end;
$$;

set local role service_role;

do $$
declare
  owner_id uuid;
  customer_id uuid;
  digit_id uuid := gen_random_uuid();
  free_id uuid := gen_random_uuid();
  v_order_id uuid := gen_random_uuid();
  free_order_id uuid := gen_random_uuid();
  unmatched_order_id uuid := gen_random_uuid();
  checkout text := 'cs_test_receipt_' || v_order_id::text;
  consent timestamptz := '2026-12-03T19:00:00Z';
  receipt public.digital_purchase_receipts;
begin
  select product.creator_id, purchase.buyer_id into owner_id, customer_id
  from public.products product
  join public.purchases purchase on purchase.product_id = product.id
  join public.profiles buyer on buyer.id = purchase.buyer_id
  where product.title like 'Testdownload %' and buyer.email like 'buyer-%@example.com'
  limit 1;
  assert owner_id is not null and customer_id is not null, 'Synthetic local fixture required';

  insert into public.products(id, creator_id, title, type, price) values
    (digit_id, owner_id, 'Preis nach Rabatt', 'pdf', 99),
    (free_id, owner_id, 'Kostenloser Download', 'pdf', 0);

  insert into public.payment_orders (
    id, kind, buyer_id, creator_id, account_id, gross_cents, platform_fee_cents, coach_net_cents,
    stripe_livemode, reference, stripe_checkout_session_id, state
  ) values
    (v_order_id, 'products', customer_id, owner_id, 'acct_synthetic123', 1190, 119, 1071, true,
      jsonb_build_object('items', jsonb_build_array(jsonb_build_object('productId', digit_id, 'amountCents', 1190))),
      checkout, 'checkout_created'),
    (free_order_id, 'products', customer_id, owner_id, null, 0, 0, 0, true,
      jsonb_build_object('items', jsonb_build_array(jsonb_build_object('productId', free_id, 'amountCents', 0))),
      'cs_test_receipt_' || free_order_id::text, 'checkout_created'),
    (unmatched_order_id, 'products', customer_id, owner_id, null, 0, 0, 0, true,
      jsonb_build_object('items', jsonb_build_array(jsonb_build_object('productId', digit_id, 'amountCents', 0))),
      'cs_test_receipt_' || unmatched_order_id::text, 'checkout_created');

  insert into public.purchases (
    buyer_id, product_id, amount_paid, stripe_livemode, stripe_checkout_session_id, stripe_payment_intent_id,
    withdrawal_consent_at, payment_status
  ) values (customer_id, digit_id, 11.90, true, checkout, 'pi_synthetic_receipt', consent, 'paid');
  update public.payment_orders o set state = 'fulfilled' where o.id = v_order_id;
  update public.payment_orders o set state = 'fulfilled' where o.id = v_order_id;

  select * into receipt from public.digital_purchase_receipts r where r.order_id = v_order_id;
  assert receipt.amount_cents = 1190 and receipt.product_title = 'Preis nach Rabatt';
  assert receipt.withdrawal_consent_at = consent and receipt.buyer_id = customer_id;
  assert (select count(*) from public.digital_purchase_receipts r where r.order_id = v_order_id) = 1;
  assert (select count(*) from public.claim_digital_purchase_receipt(v_order_id, digit_id)) = 1;
  assert (select count(*) from public.claim_digital_purchase_receipt(v_order_id, digit_id)) = 0;

  perform public.fulfill_payment_order(free_order_id);
  assert exists (select from public.digital_purchase_receipts r where r.order_id = free_order_id and r.amount_cents = 0);

  perform public.fulfill_payment_order(unmatched_order_id);
  assert not exists (select from public.digital_purchase_receipts r where r.order_id = unmatched_order_id),
    'No duplicate receipt for an already-owned product';
end;
$$;

rollback;
