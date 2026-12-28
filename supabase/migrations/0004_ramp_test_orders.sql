-- =====================================================================
-- Mongli.mou · 0004_ramp_test_orders.sql
-- Guarda las órdenes de la rampa de PRUEBA (POST /api/v1/ramp/orders) y
-- su Idempotency-Key.
--
-- Las llaves sk_test_ de hoy no tienen estado: no hay una app ni un
-- cliente por cada quien. Todas las órdenes de prueba cuelgan de una sola
-- app fija, y client_app guarda quién la pidió.
-- =====================================================================

insert into apps (id, slug, name) values
  ('00000000-0000-4000-8000-000000000001', 'rampa-testnet', 'Rampa de prueba (testnet)');

-- ---------------------------------------------------------------------
-- 1. Órdenes sin cliente, solo en modo test
-- ---------------------------------------------------------------------
-- Una orden de prueba no mueve dinero y nadie se identificó: inventarle un
-- cliente con nivel KYC sería guardar un dato falso. En live el cliente
-- sigue siendo obligatorio.

alter table ramp_orders alter column customer_id drop not null;
alter table ramp_orders add constraint ramp_orders_live_needs_customer
  check (customer_id is not null or mode = 'test');

create or replace function public.mongli_ramp_orders_check_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Sin cliente no hay topes por cliente (ramp_orders_live_needs_customer: solo en test).
  if new.customer_id is not null then
    perform public.mongli_ramp_assert_limits(new.customer_id, new.app_id, new.mode, new.fiat_amount_minor, new.id);
  end if;
  return new;
end
$$;

create or replace function public.mongli_ramp_orders_check_late_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.customer_id is not null
     and (now() > new.quote_expires_at
          or exists (select 1 from public.ramp_order_events where ramp_order_id = new.id and to_status = 'expired')) then
    perform public.mongli_ramp_assert_limits(new.customer_id, new.app_id, new.mode, new.fiat_amount_minor, new.id);
  end if;
  return new;
end
$$;

-- El sandbox de Etherfuse tiene su propio nombre y, como «sandbox» (nuestra cuenta de testnet), solo existe en test.
-- «etherfuse» queda para una rampa real.
alter table ramp_orders drop constraint ramp_orders_provider_check;
alter table ramp_orders add constraint ramp_orders_provider_check
  check (provider in ('etherfuse', 'etherfuse_sandbox', 'pey', 'sandbox', 'manual'));
alter table ramp_orders drop constraint ramp_orders_sandbox_only_test;
alter table ramp_orders add constraint ramp_orders_sandbox_only_test
  check (mode = 'test' or provider not in ('sandbox', 'etherfuse_sandbox'));

-- ---------------------------------------------------------------------
-- 2. Lo que hace falta para volver a armar la respuesta de una orden
-- ---------------------------------------------------------------------
-- El token ord_… no se guarda: es la credencial de la orden y se vuelve a
-- firmar a partir de estos datos.

alter table ramp_orders
  add column public_id   text
    constraint ramp_orders_public_id_key unique
    constraint ramp_orders_public_id_format check (public_id ~ '^onr_test_[a-z2-9]{12}$'),
  add column client_app  text
    constraint ramp_orders_client_app_format check (client_app ~ '^app_[A-Za-z0-9]{6,40}$'),
  add column webhook_url text
    constraint ramp_orders_webhook_url_format check (webhook_url ~ '^https?://' and length(webhook_url) <= 320),
  add column quote       jsonb
    constraint ramp_orders_quote_object check (jsonb_typeof(quote) = 'object' and pg_column_size(quote) <= 4096);

comment on column ramp_orders.public_id is 'Id que ve el cliente (onr_test_…). También va en el memo: mongli:<public_id>.';
comment on column ramp_orders.client_app is
  'Quién pidió la orden: la app de su sk_test_, o app_web… si salió de nuestra página (un código de la conexión hecho con un secreto; la IP no se guarda). null: orden de nuestra cuenta de testnet pedida sin llave.';
comment on column ramp_orders.quote is 'Cotización que vio el cliente: fx, dex, fees, amountOut.';

create index ramp_orders_client_app_idx on ramp_orders (client_app, created_at desc) where client_app is not null;
-- Al crear una orden se cuentan las que esperan su depósito.
create index ramp_orders_pending_idx on ramp_orders (quote_expires_at) where status in ('quote_created', 'awaiting_deposit');

create trigger trg_ramp_orders_25_public_fields before update on ramp_orders
  for each row
  when ((new.public_id, new.client_app, new.webhook_url, new.quote)
        is distinct from (old.public_id, old.client_app, old.webhook_url, old.quote))
  execute function public.mongli_forbid_mutation('ramp_order_immutable');

-- ---------------------------------------------------------------------
-- 3. Qué orden creó cada Idempotency-Key
-- ---------------------------------------------------------------------

alter table idempotency_keys
  add column ramp_order_id uuid,
  add constraint idempotency_keys_ramp_order_fk
    foreign key (ramp_order_id, app_id, mode) references ramp_orders (id, app_id, mode);

comment on column idempotency_keys.ramp_order_id is
  'Orden que creó esta llave. Se puede cambiar mientras no haya respuesta (si la orden no llegó a existir); después queda fija.';

create trigger trg_idempotency_keys_20_order_frozen before update on idempotency_keys
  for each row
  when (old.response_code is not null and new.ramp_order_id is distinct from old.ramp_order_id)
  execute function public.mongli_forbid_mutation('idempotency_response_frozen');

-- Una llave que todavía no creó nada (recovery_point 'started', sin orden ni respuesta) acepta otro cuerpo: si la primera
-- petición se rechazó por el monto, se puede corregir con la misma llave. Lo demás de la regla de 0001 queda igual.
create or replace function public.mongli_idempotency_keys_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.app_id, new.mode, new.api_key_id, new.key, new.request_method, new.request_path, new.created_at)
     is distinct from
     (old.app_id, old.mode, old.api_key_id, old.key, old.request_method, old.request_path, old.created_at)
     or (new.request_hash is distinct from old.request_hash
         and (old.response_code is not null or old.ramp_order_id is not null or old.recovery_point <> 'started')) then
    raise exception 'idempotency_key_immutable: la llave, la ruta y el hash del cuerpo no se pueden cambiar.'
      using errcode = 'P0001';
  end if;
  if old.response_code is not null
     and (new.response_code, new.response_body) is distinct from (old.response_code, old.response_body) then
    raise exception 'idempotency_response_frozen: la respuesta guardada de una llave de idempotencia no se puede cambiar.'
      using errcode = 'P0001';
  end if;
  return new;
end
$$;
