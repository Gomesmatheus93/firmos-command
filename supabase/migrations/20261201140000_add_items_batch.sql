-- Lançamento de vários itens de uma vez (carrinho), numa única transação:
-- ou entram todos, ou nenhum. Cada linha tem seu request_id (anti toque duplo/reenvio).
-- p_items: [{ "product_id": uuid, "quantity": int, "person_ids": [uuid] | null, "request_id": uuid }]
create function public.add_items(p_tab_id uuid, p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_item jsonb;
  v_n int := 0;
  v_people uuid[];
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
    perform public.add_item(p_tab_id,
                            (v_item->>'product_id')::uuid,
                            (v_item->>'quantity')::int,
                            v_people,
                            nullif(v_item->>'request_id', '')::uuid);
  end loop;
  return v_n;
end $$;

revoke all on function public.add_items(uuid, jsonb) from public, anon;
grant execute on function public.add_items(uuid, jsonb) to authenticated;
