-- =====================================================================
-- Pedidos (cozinha): cada lançamento do carrinho vira um pedido numerado
-- no dia comercial, com status esperando -> preparando -> pronto -> entregue.
-- =====================================================================

create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  establishment_id  uuid not null references public.establishments(id),
  tab_id            uuid not null references public.tabs(id),
  business_day      date not null,
  number            int  not null,
  status            text not null default 'waiting' check (status in ('waiting', 'preparing', 'ready', 'delivered')),
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  status_changed_by uuid references auth.users(id),
  status_changed_at timestamptz,
  unique (establishment_id, business_day, number)
);
create index on public.orders (establishment_id, status);
create index on public.orders (tab_id);

alter table public.order_items add column order_id uuid references public.orders(id);
create index on public.order_items (order_id);

alter table public.orders enable row level security;
create policy orders_read on public.orders for select to authenticated
  using (establishment_id = public.auth_establishment());
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
grant all on public.orders to service_role;

-- Lançamento em lote agora cria o pedido (só se entrou algum item novo:
-- reenvio do mesmo lote não cria pedido duplicado).
create or replace function public.add_items(p_tab_id uuid, p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_item jsonb;
  v_n int := 0;
  v_people uuid[];
  v_item_id uuid;
  v_order uuid;
  v_day date;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Nenhum item para lançar.';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Lance no máximo 100 itens por vez.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_n := v_n + 1;
    v_people := case when jsonb_typeof(v_item->'person_ids') = 'array'
                     then array(select jsonb_array_elements_text(v_item->'person_ids')::uuid)
                     else null end;
    v_item_id := public.add_item(p_tab_id,
                                 (v_item->>'product_id')::uuid,
                                 (v_item->>'quantity')::int,
                                 v_people,
                                 nullif(v_item->>'request_id', '')::uuid);

    if (select order_id from public.order_items where id = v_item_id) is null then
      if v_order is null then
        -- Trava a loja para numerar sem repetir entre aparelhos
        perform 1 from public.establishments where id = me.establishment_id for update;
        v_day := public.business_day(now(), me.establishment_id);
        insert into public.orders (establishment_id, tab_id, business_day, number, created_by)
        values (me.establishment_id, p_tab_id, v_day,
                coalesce((select max(number) from public.orders
                           where establishment_id = me.establishment_id and business_day = v_day), 0) + 1,
                me.user_id)
        returning id into v_order;
      end if;
      update public.order_items set order_id = v_order where id = v_item_id;
    end if;
  end loop;
  return v_n;
end $$;

create function public.set_order_status(p_order_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.me();
begin
  if p_status not in ('waiting', 'preparing', 'ready', 'delivered') then
    raise exception 'Status inválido.';
  end if;
  update public.orders
     set status = p_status, status_changed_by = me.user_id, status_changed_at = now()
   where id = p_order_id and establishment_id = me.establishment_id;
  if not found then raise exception 'Pedido não encontrado.'; end if;
end $$;

revoke all on function public.add_items(uuid, jsonb), public.set_order_status(uuid, text) from public, anon;
grant execute on function public.add_items(uuid, jsonb), public.set_order_status(uuid, text) to authenticated;
