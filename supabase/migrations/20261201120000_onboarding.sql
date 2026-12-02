-- =====================================================================
-- Firmus Comand — cadastro próprio e onboarding
-- Quem cria conta pela tela de login cria o próprio estabelecimento e
-- vira administrador dele. Funcionários continuam sendo criados pelo adm.
-- =====================================================================

-- Lojas existentes já estão configuradas (default true); novas começam em false.
alter table public.establishments
  add column business_type text,
  add column onboarding_done boolean not null default true;
alter table public.establishments alter column onboarding_done set default false;

-- Endereço (slug) livre? Slugs já são públicos via public_brand.
create function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select lower(btrim(p_slug)) ~ '^[a-z0-9][a-z0-9-]{2,39}$'
     and not exists (select 1 from public.establishments where slug = lower(btrim(p_slug)))
$$;

-- Cria o estabelecimento do usuário logado (que ainda não tem perfil).
create function public.create_my_establishment(p_name text, p_slug text, p_business_type text,
                                               p_admin_name text, p_primary_color text default '#c2410c')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_slug  text := lower(btrim(coalesce(p_slug, '')));
  v_est   uuid;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Entre novamente.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    raise exception 'Sua conta já está vinculada a um estabelecimento.';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Informe o nome do estabelecimento.';
  end if;
  if p_admin_name is null or length(btrim(p_admin_name)) = 0 then
    raise exception 'Informe o seu nome.';
  end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,39}$' then
    raise exception 'Endereço inválido: use de 3 a 40 letras minúsculas, números ou hífen.';
  end if;
  if coalesce(p_primary_color, '') !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Cor inválida.';
  end if;

  select email into v_email from auth.users where id = v_uid;

  begin
    insert into public.establishments (slug, name, primary_color, business_type, onboarding_done)
    values (v_slug, btrim(p_name), lower(p_primary_color), nullif(btrim(coalesce(p_business_type, '')), ''), false)
    returning id into v_est;
  exception when unique_violation then
    raise exception 'O endereço "%" já está em uso. Escolha outro.', v_slug;
  end;

  insert into public.profiles (user_id, establishment_id, name, email, role, can_manage_cash)
  values (v_uid, v_est, btrim(p_admin_name), lower(v_email), 'admin', true);
  return v_est;
end $$;

-- Cadastro do cardápio em lote (onboarding / importação de planilha).
-- p_items: [{ "name", "category", "price_cents", "track_stock", "stock_qty" }]
create function public.import_products(p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_item jsonb;
  v_n int := 0;
  v_id uuid;
  v_name text;
  v_price int;
  v_track boolean;
  v_qty int;
begin
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Lista de produtos inválida.'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Nenhum produto para importar.'; end if;
  if jsonb_array_length(p_items) > 500 then raise exception 'Importe no máximo 500 produtos por vez.'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_n := v_n + 1;
    v_name := btrim(coalesce(v_item->>'name', ''));
    if length(v_name) = 0 or length(v_name) > 80 then
      raise exception 'Produto %: nome inválido.', v_n;
    end if;
    begin
      v_price := (v_item->>'price_cents')::int;
      v_qty := coalesce((v_item->>'stock_qty')::int, 0);
      v_track := coalesce((v_item->>'track_stock')::boolean, false);
    exception when others then
      raise exception 'Produto % ("%"): valores inválidos.', v_n, v_name;
    end;
    if v_price is null or v_price < 0 or v_price > 10000000 then
      raise exception 'Produto % ("%"): preço inválido.', v_n, v_name;
    end if;
    if v_qty < 0 then
      raise exception 'Produto % ("%"): estoque inválido.', v_n, v_name;
    end if;

    insert into public.products (establishment_id, name, category, price_cents, track_stock, stock_qty, stock_min)
    values (me.establishment_id, v_name,
            coalesce(nullif(left(btrim(coalesce(v_item->>'category', '')), 40), ''), 'Geral'),
            v_price, v_track, 0, 0)
    returning id into v_id;

    if v_track and v_qty > 0 then
      update public.products set stock_qty = v_qty where id = v_id;
      insert into public.stock_movements (establishment_id, product_id, delta, kind, reason, created_by)
      values (me.establishment_id, v_id, v_qty, 'in', 'Estoque inicial', me.user_id);
    end if;
  end loop;
  return v_n;
end $$;

create function public.finish_onboarding()
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  update public.establishments set onboarding_done = true where id = me.establishment_id;
end $$;

revoke all on function public.slug_available(text), public.create_my_establishment(text, text, text, text, text),
  public.import_products(jsonb), public.finish_onboarding() from public, anon;
grant execute on function public.slug_available(text), public.create_my_establishment(text, text, text, text, text),
  public.import_products(jsonb), public.finish_onboarding() to authenticated;
