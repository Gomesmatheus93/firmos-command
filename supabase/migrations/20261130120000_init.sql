-- =====================================================================
-- Firmus Comand — esquema inicial
-- Dinheiro sempre em centavos inteiros. Toda tabela tem establishment_id
-- (em establishments, o próprio id). Escritas sensíveis só por funções.
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;

-- MMC como agregado (usado na divisão exata da conta)
create aggregate private.lcm_agg(numeric) (sfunc = lcm, stype = numeric, initcond = '1');

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table public.establishments (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name            text not null check (length(btrim(name)) between 1 and 80),
  primary_color   text not null default '#c2410c' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path       text,
  timezone        text not null default 'America/Sao_Paulo',
  day_start_hour  int  not null default 6 check (day_start_hour between 0 and 23),
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table public.profiles (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  establishment_id uuid not null references public.establishments(id),
  name             text not null check (length(btrim(name)) between 1 and 80),
  email            text,
  role             text not null check (role in ('admin', 'staff')),
  can_manage_cash  boolean not null default false,
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);
create index on public.profiles (establishment_id);

create table public.products (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  name             text not null check (length(btrim(name)) between 1 and 80),
  category         text not null default 'Geral' check (length(btrim(category)) between 1 and 40),
  price_cents      int  not null check (price_cents between 0 and 10000000),
  available        boolean not null default true,
  archived         boolean not null default false,
  track_stock      boolean not null default false,
  stock_qty        int  not null default 0,
  stock_min        int  not null default 0 check (stock_min >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on public.products (establishment_id);

create table public.tabs (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  label            text not null check (length(btrim(label)) between 1 and 40),
  status           text not null default 'open' check (status in ('open', 'closed')),
  discount_cents   int  not null default 0 check (discount_cents >= 0),
  opened_by        uuid references auth.users(id),
  opened_at        timestamptz not null default now(),
  closed_by        uuid references auth.users(id),
  closed_at        timestamptz
);
create index on public.tabs (establishment_id, status);
-- Não deixa duas comandas abertas com o mesmo nome/mesa
create unique index tabs_open_label_uq on public.tabs (establishment_id, lower(btrim(label))) where status = 'open';

create table public.tab_people (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  tab_id           uuid not null references public.tabs(id),
  name             text not null check (length(btrim(name)) between 1 and 40),
  position         int  not null,
  removed          boolean not null default false,
  created_at       timestamptz not null default now()
);
create index on public.tab_people (tab_id);
create unique index tab_people_name_uq on public.tab_people (tab_id, lower(btrim(name))) where not removed;

create table public.order_items (
  id                uuid primary key default gen_random_uuid(),
  establishment_id  uuid not null references public.establishments(id),
  tab_id            uuid not null references public.tabs(id),
  product_id        uuid references public.products(id),
  product_name      text not null,
  unit_price_cents  int  not null check (unit_price_cents >= 0),
  quantity          int  not null check (quantity between 1 and 999),
  total_cents       int  not null check (total_cents >= 0),
  whole_table       boolean not null default false,
  status            text not null default 'active' check (status in ('active', 'canceled')),
  cancel_reason     text,
  canceled_by       uuid references auth.users(id),
  canceled_at       timestamptz,
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  client_request_id uuid,
  constraint order_items_total_ck check (total_cents = unit_price_cents * quantity),
  constraint order_items_cancel_ck check (status = 'active' or (cancel_reason is not null and canceled_at is not null))
);
create index on public.order_items (tab_id);
create index on public.order_items (establishment_id, created_at);
create unique index order_items_request_uq on public.order_items (establishment_id, client_request_id) where client_request_id is not null;

create table public.order_item_consumers (
  item_id          uuid not null references public.order_items(id),
  person_id        uuid not null references public.tab_people(id),
  establishment_id uuid not null references public.establishments(id),
  primary key (item_id, person_id)
);
create index on public.order_item_consumers (person_id);

create table public.cash_sessions (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  status           text not null default 'open' check (status in ('open', 'closed')),
  opening_cents    int  not null check (opening_cents >= 0),
  opened_by        uuid references auth.users(id),
  opened_at        timestamptz not null default now(),
  closed_by        uuid references auth.users(id),
  closed_at        timestamptz,
  expected_cents   int,
  counted_cents    int check (counted_cents >= 0),
  difference_cents int,
  note             text
);
create unique index cash_sessions_one_open_uq on public.cash_sessions (establishment_id) where status = 'open';

create table public.cash_movements (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  session_id       uuid not null references public.cash_sessions(id),
  kind             text not null check (kind in ('withdrawal', 'supply')),
  amount_cents     int  not null check (amount_cents > 0),
  reason           text,
  created_by       uuid references auth.users(id),
  created_at       timestamptz not null default now()
);
create index on public.cash_movements (session_id);

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  establishment_id  uuid not null references public.establishments(id),
  tab_id            uuid not null references public.tabs(id),
  person_id         uuid references public.tab_people(id),
  cash_session_id   uuid not null references public.cash_sessions(id),
  method            text not null check (method in ('pix', 'cash', 'card')),
  amount_cents      int  not null check (amount_cents > 0),
  received_cents    int,
  change_cents      int  not null default 0 check (change_cents >= 0),
  status            text not null default 'active' check (status in ('active', 'reversed')),
  reversed_by       uuid references auth.users(id),
  reversed_at       timestamptz,
  reverse_reason    text,
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  client_request_id uuid,
  constraint payments_cash_ck check (
    (method = 'cash' and received_cents is not null and received_cents = amount_cents + change_cents)
    or (method <> 'cash' and received_cents is null and change_cents = 0))
);
create index on public.payments (tab_id);
create index on public.payments (cash_session_id);
create index on public.payments (establishment_id, created_at);
create unique index payments_request_uq on public.payments (establishment_id, client_request_id) where client_request_id is not null;

create table public.stock_movements (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  product_id       uuid not null references public.products(id),
  delta            int  not null check (delta <> 0),
  kind             text not null check (kind in ('sale', 'cancel', 'in', 'out')),
  reason           text,
  order_item_id    uuid references public.order_items(id),
  created_by       uuid references auth.users(id),
  created_at       timestamptz not null default now()
);
create index on public.stock_movements (product_id, created_at);
create index on public.stock_movements (order_item_id);

-- ---------------------------------------------------------------------
-- Identidade e permissões
-- ---------------------------------------------------------------------

-- Estabelecimento do usuário logado (null se desativado ou sem perfil)
create function public.auth_establishment() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.establishment_id
    from public.profiles p
    join public.establishments e on e.id = p.establishment_id
   where p.user_id = auth.uid() and p.active and e.active
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role = 'admin'
      from public.profiles p
      join public.establishments e on e.id = p.establishment_id
     where p.user_id = auth.uid() and p.active and e.active), false)
$$;

create function public.can_cash() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role = 'admin' or p.can_manage_cash
      from public.profiles p
      join public.establishments e on e.id = p.establishment_id
     where p.user_id = auth.uid() and p.active and e.active), false)
$$;

-- Perfil do usuário logado; erro se não houver ou estiver desativado
create function private.me() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles;
begin
  select p.* into v
    from public.profiles p
    join public.establishments e on e.id = p.establishment_id
   where p.user_id = auth.uid() and p.active and e.active;
  if not found then
    raise exception 'Sessão inválida ou usuário desativado. Entre novamente.' using errcode = '42501';
  end if;
  return v;
end $$;

create function private.require_admin() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles := private.me();
begin
  if v.role <> 'admin' then
    raise exception 'Apenas o administrador pode fazer isso.' using errcode = '42501';
  end if;
  return v;
end $$;

create function private.require_cash() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles := private.me();
begin
  if v.role <> 'admin' and not v.can_manage_cash then
    raise exception 'Você não tem permissão para operar o caixa.' using errcode = '42501';
  end if;
  return v;
end $$;

-- Trava a comanda (linha) e garante que pertence ao estabelecimento
create function private.lock_tab(p_tab_id uuid, p_est uuid, p_must_be_open boolean default true)
returns public.tabs
language plpgsql security definer set search_path = '' as $$
declare t public.tabs;
begin
  select * into t from public.tabs where id = p_tab_id and establishment_id = p_est for update;
  if not found then
    raise exception 'Comanda não encontrada.' using errcode = 'P0002';
  end if;
  if p_must_be_open and t.status <> 'open' then
    raise exception 'Esta comanda já está fechada.';
  end if;
  return t;
end $$;

-- ---------------------------------------------------------------------
-- Leitura: saldos e divisão
-- ---------------------------------------------------------------------

-- Totais de uma comanda (desconto limitado ao bruto)
create function public.tab_totals(p_tab_id uuid)
returns table (gross_cents bigint, discount_cents bigint, net_cents bigint, paid_cents bigint, balance_cents bigint)
language sql stable security invoker set search_path = '' as $$
  with t as (select id, discount_cents from public.tabs where id = p_tab_id),
  g as (select coalesce(sum(total_cents), 0)::bigint v from public.order_items where tab_id = p_tab_id and status = 'active'),
  p as (select coalesce(sum(amount_cents), 0)::bigint v from public.payments where tab_id = p_tab_id and status = 'active'),
  d as (select least(t.discount_cents, g.v)::bigint v from t, g)
  select g.v, d.v, g.v - d.v, p.v, g.v - d.v - p.v from g, d, p
$$;

-- Divisão por pessoa. Exata: soma das partes = total, sem perder nem criar centavos.
-- Cada item é dividido igualmente entre quem consumiu (ou todas as pessoas atuais,
-- se "mesa toda"); as frações são somadas por pessoa com aritmética exata (MMC) e
-- os centavos restantes vão para os maiores restos (desempate pela ordem da pessoa).
-- O desconto é rateado proporcionalmente ao bruto, com o mesmo método.
-- Sem pessoas cadastradas, tudo fica num grupo único "Mesa" (person_id null).
-- Pagamentos sem pessoa não entram nas linhas; aparecem só em tab_totals.
create function public.tab_split(p_tab_id uuid)
returns table (person_id uuid, person_name text, person_position int,
               gross_cents bigint, discount_cents bigint, net_cents bigint,
               paid_cents bigint, balance_cents bigint)
language sql stable security invoker set search_path = '' as $$
  with
  t as (select id, discount_cents from public.tabs where id = p_tab_id),
  people as (
    select p.id, p.name, p.position from public.tab_people p
     where p.tab_id = p_tab_id and not p.removed),
  hp as (select exists (select 1 from people) as v),
  buckets as (
    select id, name, position from people
    union all
    select null::uuid, 'Mesa', 0 from t where not (select v from hp)),
  items as (
    select i.id, i.total_cents, i.whole_table from public.order_items i
     where i.tab_id = p_tab_id and i.status = 'active'),
  alloc as (
    select i.id as item_id, i.total_cents, b.id as bucket_id
      from items i join buckets b on (i.whole_table or not (select v from hp))
    union all
    select i.id, i.total_cents, c.person_id
      from items i join public.order_item_consumers c on c.item_id = i.id
     where not i.whole_table and (select v from hp)),
  counts as (select item_id, count(*)::numeric as n from alloc group by item_id),
  l as (select coalesce(private.lcm_agg(n), 1) as l from counts),
  num as (
    select a.bucket_id, sum(a.total_cents::numeric * (l.l / c.n)) as numer
      from alloc a join counts c using (item_id) cross join l
     group by a.bucket_id),
  gtotal as (select coalesce(sum(total_cents), 0)::numeric as v from items),
  g1 as (
    select b.id, b.name, b.position,
           floor(coalesce(n.numer, 0) / l.l) as fl,
           mod(coalesce(n.numer, 0), l.l)    as rem
      from buckets b cross join l
      left join num n on n.bucket_id is not distinct from b.id),
  g2 as (
    select g1.*, row_number() over (order by rem desc, position, id) as rn,
           (select v from gtotal) - sum(fl) over () as k
      from g1),
  gross as (select id, name, position, (fl + case when rn <= k then 1 else 0 end) as gross from g2),
  dtotal as (select least((select discount_cents from t), (select v from gtotal))::numeric as d),
  d1 as (
    select gross.*,
           case when (select v from gtotal) = 0 then 0
                else floor(gross.gross * dtotal.d / (select v from gtotal)) end as fl,
           case when (select v from gtotal) = 0 then 0
                else mod(gross.gross * dtotal.d, (select v from gtotal)) end as rem
      from gross cross join dtotal),
  d2 as (
    select d1.*, row_number() over (order by rem desc, position, id) as rn,
           (select d from dtotal) - sum(fl) over () as k
      from d1),
  disc as (select id, name, position, gross, (fl + case when rn <= k then 1 else 0 end) as disc from d2),
  paid as (
    select case when (select v from hp) then p.person_id else null end as bucket_id,
           sum(p.amount_cents) as v
      from public.payments p
     where p.tab_id = p_tab_id and p.status = 'active'
       and (p.person_id is not null or not (select v from hp))
     group by 1)
  select d.id, d.name, d.position,
         d.gross::bigint, d.disc::bigint, (d.gross - d.disc)::bigint,
         coalesce(pd.v, 0)::bigint,
         (d.gross - d.disc - coalesce(pd.v, 0))::bigint
    from disc d
    left join paid pd on pd.bucket_id is not distinct from d.id
   order by d.position
$$;

-- Saldo das comandas (para a lista)
create view public.tab_balances with (security_invoker = true) as
  select t.id as tab_id, t.establishment_id, t.label, t.status, t.opened_at, t.closed_at,
         coalesce(i.gross, 0)::bigint as gross_cents,
         least(t.discount_cents, coalesce(i.gross, 0))::bigint as discount_cents,
         coalesce(p.paid, 0)::bigint as paid_cents,
         (coalesce(i.gross, 0) - least(t.discount_cents, coalesce(i.gross, 0)) - coalesce(p.paid, 0))::bigint as balance_cents,
         coalesce(i.n_items, 0)::int as item_count,
         (select count(*) from public.tab_people tp where tp.tab_id = t.id and not tp.removed)::int as people_count
    from public.tabs t
    left join (select tab_id, sum(total_cents) gross, sum(quantity) n_items
                 from public.order_items where status = 'active' group by tab_id) i on i.tab_id = t.id
    left join (select tab_id, sum(amount_cents) paid
                 from public.payments where status = 'active' group by tab_id) p on p.tab_id = t.id;

-- Valor esperado em dinheiro de uma sessão de caixa
create function private.cash_expected(p_session_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select s.opening_cents
       + coalesce((select sum(amount_cents) from public.payments
                    where cash_session_id = s.id and method = 'cash' and status = 'active'), 0)
       + coalesce((select sum(case when kind = 'supply' then amount_cents else -amount_cents end)
                     from public.cash_movements where session_id = s.id), 0)
    from public.cash_sessions s where s.id = p_session_id
$$;

-- Resumo de uma sessão de caixa (para a tela do caixa)
create function public.cash_session_summary(p_session_id uuid)
returns table (expected_cents bigint, opening_cents bigint, cash_cents bigint, pix_cents bigint, card_cents bigint,
               supply_cents bigint, withdrawal_cents bigint, payments_count int)
language sql stable security invoker set search_path = '' as $$
  select
    s.opening_cents
      + coalesce(sum(p.amount_cents) filter (where p.method = 'cash'), 0)
      + coalesce((select sum(amount_cents) from public.cash_movements where session_id = s.id and kind = 'supply'), 0)
      - coalesce((select sum(amount_cents) from public.cash_movements where session_id = s.id and kind = 'withdrawal'), 0),
    s.opening_cents::bigint,
    coalesce(sum(p.amount_cents) filter (where p.method = 'cash'), 0)::bigint,
    coalesce(sum(p.amount_cents) filter (where p.method = 'pix'), 0)::bigint,
    coalesce(sum(p.amount_cents) filter (where p.method = 'card'), 0)::bigint,
    coalesce((select sum(amount_cents) from public.cash_movements where session_id = s.id and kind = 'supply'), 0)::bigint,
    coalesce((select sum(amount_cents) from public.cash_movements where session_id = s.id and kind = 'withdrawal'), 0)::bigint,
    count(p.id)::int
  from public.cash_sessions s
  left join public.payments p on p.cash_session_id = s.id and p.status = 'active'
  where s.id = p_session_id
  group by s.id, s.opening_cents
$$;

-- Marca pública para a tela de login (?loja=slug). Só nome, cor e logo.
create function public.public_brand(p_slug text)
returns table (name text, primary_color text, logo_path text)
language sql stable security definer set search_path = '' as $$
  select e.name, e.primary_color, e.logo_path from public.establishments e
   where e.slug = lower(btrim(p_slug)) and e.active
$$;

-- ---------------------------------------------------------------------
-- Comandas e pessoas
-- ---------------------------------------------------------------------

create function public.open_tab(p_label text, p_people text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_id uuid;
  v_name text;
  v_pos int := 0;
begin
  if p_label is null or length(btrim(p_label)) = 0 then
    raise exception 'Informe a mesa ou o nome da comanda.';
  end if;
  begin
    insert into public.tabs (establishment_id, label, opened_by)
    values (me.establishment_id, btrim(p_label), me.user_id) returning id into v_id;
  exception when unique_violation then
    raise exception 'Já existe uma comanda aberta com o nome "%".', btrim(p_label);
  end;
  foreach v_name in array coalesce(p_people, '{}') loop
    if length(btrim(v_name)) > 0 then
      v_pos := v_pos + 1;
      begin
        insert into public.tab_people (establishment_id, tab_id, name, position)
        values (me.establishment_id, v_id, btrim(v_name), v_pos);
      exception when unique_violation then
        raise exception 'Nome repetido na comanda: "%".', btrim(v_name);
      end;
    end if;
  end loop;
  return v_id;
end $$;

create function public.add_person(p_tab_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_id uuid;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Informe o nome da pessoa.';
  end if;
  begin
    insert into public.tab_people (establishment_id, tab_id, name, position)
    values (me.establishment_id, p_tab_id, btrim(p_name),
            coalesce((select max(position) from public.tab_people where tab_id = p_tab_id), 0) + 1)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Já existe "%" nesta comanda.', btrim(p_name);
  end;
  return v_id;
end $$;

create function public.remove_person(p_person_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_person public.tab_people;
begin
  select * into v_person from public.tab_people
   where id = p_person_id and establishment_id = me.establishment_id;
  if not found or v_person.removed then
    raise exception 'Pessoa não encontrada.';
  end if;
  perform private.lock_tab(v_person.tab_id, me.establishment_id);
  if exists (select 1 from public.order_item_consumers c
               join public.order_items i on i.id = c.item_id
              where c.person_id = p_person_id and i.status = 'active') then
    raise exception 'Esta pessoa tem itens. Mude quem consumiu ou cancele os itens antes de removê-la.';
  end if;
  if exists (select 1 from public.payments where person_id = p_person_id and status = 'active') then
    raise exception 'Esta pessoa já tem pagamento registrado e não pode ser removida.';
  end if;
  update public.tab_people set removed = true where id = p_person_id;
end $$;

create function public.close_tab(p_tab_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_balance bigint;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  select balance_cents into v_balance from public.tab_totals(p_tab_id);
  if v_balance <> 0 then
    raise exception 'A comanda ainda tem saldo de R$ %. Só é possível fechar com saldo zero.',
      to_char(v_balance / 100.0, 'FM999G999G990D00');
  end if;
  update public.tabs set status = 'closed', closed_by = me.user_id, closed_at = now() where id = p_tab_id;
end $$;

create function public.reopen_tab(p_tab_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  t public.tabs;
begin
  t := private.lock_tab(p_tab_id, me.establishment_id, false);
  if t.status = 'open' then
    raise exception 'A comanda já está aberta.';
  end if;
  begin
    update public.tabs set status = 'open', closed_by = null, closed_at = null where id = p_tab_id;
  exception when unique_violation then
    raise exception 'Já existe outra comanda aberta com o nome "%". Feche ou renomeie antes.', t.label;
  end;
end $$;

-- ---------------------------------------------------------------------
-- Itens
-- ---------------------------------------------------------------------

create function private.set_consumers(p_item_id uuid, p_tab_id uuid, p_est uuid, p_person_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_valid int;
begin
  select count(*) into v_valid from public.tab_people
   where id = any(p_person_ids) and tab_id = p_tab_id and not removed;
  if v_valid <> (select count(distinct x) from unnest(p_person_ids) x) then
    raise exception 'Pessoa inválida para esta comanda.';
  end if;
  delete from public.order_item_consumers where item_id = p_item_id;
  insert into public.order_item_consumers (item_id, person_id, establishment_id)
  select distinct p_item_id, x, p_est from unnest(p_person_ids) x;
end $$;

-- Lança um item. p_person_ids vazio/null = mesa toda.
-- p_request_id evita lançamento duplicado (toque duplo / reenvio).
create function public.add_item(p_tab_id uuid, p_product_id uuid, p_quantity int,
                                p_person_ids uuid[] default null, p_request_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_prod public.products;
  v_id uuid;
  v_whole boolean := coalesce(cardinality(p_person_ids), 0) = 0;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  if p_request_id is not null then
    select id into v_id from public.order_items
     where establishment_id = me.establishment_id and client_request_id = p_request_id;
    if found then return v_id; end if;
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Quantidade inválida.';
  end if;
  select * into v_prod from public.products
   where id = p_product_id and establishment_id = me.establishment_id for update;
  if not found or v_prod.archived then
    raise exception 'Produto não encontrado.';
  end if;
  if not v_prod.available then
    raise exception '"%" está indisponível no momento.', v_prod.name;
  end if;

  insert into public.order_items (establishment_id, tab_id, product_id, product_name, unit_price_cents,
                                  quantity, total_cents, whole_table, created_by, client_request_id)
  values (me.establishment_id, p_tab_id, v_prod.id, v_prod.name, v_prod.price_cents,
          p_quantity, v_prod.price_cents * p_quantity, v_whole, me.user_id, p_request_id)
  returning id into v_id;

  if not v_whole then
    perform private.set_consumers(v_id, p_tab_id, me.establishment_id, p_person_ids);
  end if;

  if v_prod.track_stock then
    update public.products set stock_qty = stock_qty - p_quantity, updated_at = now() where id = v_prod.id;
    insert into public.stock_movements (establishment_id, product_id, delta, kind, order_item_id, created_by)
    values (me.establishment_id, v_prod.id, -p_quantity, 'sale', v_id, me.user_id);
  end if;
  return v_id;
end $$;

-- Corrige quem consumiu. p_person_ids vazio/null = mesa toda.
create function public.set_item_consumers(p_item_id uuid, p_person_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_item public.order_items;
  v_whole boolean := coalesce(cardinality(p_person_ids), 0) = 0;
begin
  select * into v_item from public.order_items where id = p_item_id and establishment_id = me.establishment_id;
  if not found then raise exception 'Item não encontrado.'; end if;
  perform private.lock_tab(v_item.tab_id, me.establishment_id);
  select * into v_item from public.order_items where id = p_item_id;
  if v_item.status <> 'active' then raise exception 'Item cancelado não pode ser alterado.'; end if;
  update public.order_items set whole_table = v_whole where id = p_item_id;
  if v_whole then
    delete from public.order_item_consumers where item_id = p_item_id;
  else
    perform private.set_consumers(p_item_id, v_item.tab_id, me.establishment_id, p_person_ids);
  end if;
end $$;

-- Cancela item (nunca apaga). Motivo obrigatório. Devolve o estoque baixado.
create function public.cancel_item(p_item_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_item public.order_items;
  v_mv record;
  v_balance bigint;
begin
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Informe o motivo do cancelamento.';
  end if;
  select * into v_item from public.order_items where id = p_item_id and establishment_id = me.establishment_id;
  if not found then raise exception 'Item não encontrado.'; end if;
  perform private.lock_tab(v_item.tab_id, me.establishment_id);
  select * into v_item from public.order_items where id = p_item_id;
  if v_item.status <> 'active' then raise exception 'Este item já foi cancelado.'; end if;

  update public.order_items
     set status = 'canceled', cancel_reason = btrim(p_reason), canceled_by = me.user_id, canceled_at = now()
   where id = p_item_id;

  select balance_cents into v_balance from public.tab_totals(v_item.tab_id);
  if v_balance < 0 then
    raise exception 'Cancelar este item deixaria a comanda com pagamento a mais. Estorne um pagamento antes.';
  end if;

  for v_mv in select product_id, sum(delta) as d from public.stock_movements
               where order_item_id = p_item_id group by product_id loop
    if v_mv.d <> 0 then
      update public.products set stock_qty = stock_qty - v_mv.d, updated_at = now() where id = v_mv.product_id;
      insert into public.stock_movements (establishment_id, product_id, delta, kind, reason, order_item_id, created_by)
      values (me.establishment_id, v_mv.product_id, -v_mv.d, 'cancel', btrim(p_reason), p_item_id, me.user_id);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Desconto e pagamentos
-- ---------------------------------------------------------------------

create function public.set_discount(p_tab_id uuid, p_discount_cents int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_tot record;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  if p_discount_cents is null or p_discount_cents < 0 then raise exception 'Desconto inválido.'; end if;
  select * into v_tot from public.tab_totals(p_tab_id);
  if p_discount_cents > v_tot.gross_cents then
    raise exception 'O desconto não pode ser maior que o total da comanda.';
  end if;
  if v_tot.gross_cents - p_discount_cents - v_tot.paid_cents < 0 then
    raise exception 'Com esse desconto o valor já pago passaria do total. Estorne um pagamento antes.';
  end if;
  update public.tabs set discount_cents = p_discount_cents where id = p_tab_id;
end $$;

-- Registra pagamento (parcial ou total). Exige caixa aberto.
-- p_person_id null = pagamento geral (abate o total da comanda).
-- Em dinheiro, p_received_cents é o valor entregue; o troco é calculado.
create function public.add_payment(p_tab_id uuid, p_method text, p_amount_cents int,
                                   p_person_id uuid default null, p_received_cents int default null,
                                   p_request_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_session uuid;
  v_id uuid;
  v_tab_balance bigint;
  v_person_balance bigint;
  v_received int;
begin
  perform private.lock_tab(p_tab_id, me.establishment_id);
  if p_request_id is not null then
    select id into v_id from public.payments
     where establishment_id = me.establishment_id and client_request_id = p_request_id;
    if found then return v_id; end if;
  end if;

  select id into v_session from public.cash_sessions
   where establishment_id = me.establishment_id and status = 'open' for share;
  if not found then
    raise exception 'O caixa está fechado. Abra o caixa para receber pagamentos.';
  end if;

  if p_method not in ('pix', 'cash', 'card') then raise exception 'Forma de pagamento inválida.'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Valor inválido.'; end if;

  select balance_cents into v_tab_balance from public.tab_totals(p_tab_id);
  if p_amount_cents > v_tab_balance then
    raise exception 'Valor maior que o saldo da comanda (R$ %).', to_char(v_tab_balance / 100.0, 'FM999G999G990D00');
  end if;

  if p_person_id is not null then
    if not exists (select 1 from public.tab_people where id = p_person_id and tab_id = p_tab_id and not removed) then
      raise exception 'Pessoa inválida para esta comanda.';
    end if;
    select s.balance_cents into v_person_balance from public.tab_split(p_tab_id) s where s.person_id = p_person_id;
    if p_amount_cents > coalesce(v_person_balance, 0) then
      raise exception 'Valor maior que a parte desta pessoa (R$ %). Para pagar por outros, use "pagamento geral".',
        to_char(greatest(coalesce(v_person_balance, 0), 0) / 100.0, 'FM999G999G990D00');
    end if;
  end if;

  if p_method = 'cash' then
    v_received := coalesce(p_received_cents, p_amount_cents);
    if v_received < p_amount_cents then
      raise exception 'Valor recebido menor que o valor a pagar.';
    end if;
  else
    v_received := null;
  end if;

  insert into public.payments (establishment_id, tab_id, person_id, cash_session_id, method, amount_cents,
                               received_cents, change_cents, created_by, client_request_id)
  values (me.establishment_id, p_tab_id, p_person_id, v_session, p_method, p_amount_cents,
          v_received, case when p_method = 'cash' then v_received - p_amount_cents else 0 end,
          me.user_id, p_request_id)
  returning id into v_id;
  return v_id;
end $$;

-- Estorno (adm). Só com o caixa daquele pagamento ainda aberto, e comanda aberta.
create function public.reverse_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_pay public.payments;
begin
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Informe o motivo do estorno.';
  end if;
  select * into v_pay from public.payments where id = p_payment_id and establishment_id = me.establishment_id;
  if not found then raise exception 'Pagamento não encontrado.'; end if;
  perform private.lock_tab(v_pay.tab_id, me.establishment_id);
  perform 1 from public.cash_sessions where id = v_pay.cash_session_id and status = 'open' for update;
  if not found then
    raise exception 'O caixa deste pagamento já foi fechado. Não é possível estornar.';
  end if;
  update public.payments
     set status = 'reversed', reversed_by = me.user_id, reversed_at = now(), reverse_reason = btrim(p_reason)
   where id = p_payment_id and status = 'active';
  if not found then raise exception 'Este pagamento já foi estornado.'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Caixa
-- ---------------------------------------------------------------------

create function public.open_cash(p_opening_cents int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_cash();
  v_id uuid;
begin
  if p_opening_cents is null or p_opening_cents < 0 then raise exception 'Troco inicial inválido.'; end if;
  perform 1 from public.establishments where id = me.establishment_id for update;
  if exists (select 1 from public.cash_sessions where establishment_id = me.establishment_id and status = 'open') then
    raise exception 'Já existe um caixa aberto.';
  end if;
  insert into public.cash_sessions (establishment_id, opening_cents, opened_by)
  values (me.establishment_id, p_opening_cents, me.user_id) returning id into v_id;
  return v_id;
end $$;

-- Sangria (withdrawal) ou suprimento (supply)
create function public.cash_movement(p_kind text, p_amount_cents int, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_cash();
  v_session uuid;
  v_id uuid;
begin
  if p_kind not in ('withdrawal', 'supply') then raise exception 'Tipo de movimento inválido.'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Valor inválido.'; end if;
  select id into v_session from public.cash_sessions
   where establishment_id = me.establishment_id and status = 'open' for update;
  if not found then raise exception 'O caixa está fechado.'; end if;
  if p_kind = 'withdrawal' and p_amount_cents > private.cash_expected(v_session) then
    raise exception 'Sangria maior que o dinheiro esperado no caixa (R$ %).',
      to_char(private.cash_expected(v_session) / 100.0, 'FM999G999G990D00');
  end if;
  insert into public.cash_movements (establishment_id, session_id, kind, amount_cents, reason, created_by)
  values (me.establishment_id, v_session, p_kind, p_amount_cents, nullif(btrim(coalesce(p_reason, '')), ''), me.user_id)
  returning id into v_id;
  return v_id;
end $$;

create function public.close_cash(p_counted_cents int, p_note text default null)
returns public.cash_sessions language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_cash();
  v_session public.cash_sessions;
  v_expected bigint;
begin
  if p_counted_cents is null or p_counted_cents < 0 then raise exception 'Valor contado inválido.'; end if;
  select * into v_session from public.cash_sessions
   where establishment_id = me.establishment_id and status = 'open' for update;
  if not found then raise exception 'Não há caixa aberto.'; end if;
  v_expected := private.cash_expected(v_session.id);
  update public.cash_sessions
     set status = 'closed', closed_by = me.user_id, closed_at = now(),
         expected_cents = v_expected, counted_cents = p_counted_cents,
         difference_cents = p_counted_cents - v_expected,
         note = nullif(btrim(coalesce(p_note, '')), '')
   where id = v_session.id
  returning * into v_session;
  return v_session;
end $$;

-- ---------------------------------------------------------------------
-- Cardápio, estoque, marca, equipe (adm)
-- ---------------------------------------------------------------------

create function public.save_product(p_id uuid, p_name text, p_category text, p_price_cents int,
                                    p_available boolean, p_track_stock boolean, p_stock_min int default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_id uuid;
begin
  if p_name is null or length(btrim(p_name)) = 0 then raise exception 'Informe o nome do produto.'; end if;
  if p_price_cents is null or p_price_cents < 0 then raise exception 'Preço inválido.'; end if;
  if p_id is null then
    insert into public.products (establishment_id, name, category, price_cents, available, track_stock, stock_min)
    values (me.establishment_id, btrim(p_name), coalesce(nullif(btrim(p_category), ''), 'Geral'), p_price_cents,
            coalesce(p_available, true), coalesce(p_track_stock, false), greatest(coalesce(p_stock_min, 0), 0))
    returning id into v_id;
  else
    update public.products
       set name = btrim(p_name), category = coalesce(nullif(btrim(p_category), ''), 'Geral'),
           price_cents = p_price_cents, available = coalesce(p_available, true),
           track_stock = coalesce(p_track_stock, false), stock_min = greatest(coalesce(p_stock_min, 0), 0),
           updated_at = now()
     where id = p_id and establishment_id = me.establishment_id and not archived
    returning id into v_id;
    if v_id is null then raise exception 'Produto não encontrado.'; end if;
  end if;
  return v_id;
end $$;

create function public.archive_product(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  update public.products set archived = true, available = false, updated_at = now()
   where id = p_id and establishment_id = me.establishment_id;
  if not found then raise exception 'Produto não encontrado.'; end if;
end $$;

-- Entrada ('in') ou saída ('out') manual de estoque
create function public.stock_adjust(p_product_id uuid, p_kind text, p_quantity int, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_prod public.products;
  v_delta int;
begin
  if p_kind not in ('in', 'out') then raise exception 'Tipo de movimento inválido.'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantidade inválida.'; end if;
  if p_kind = 'out' and (p_reason is null or length(btrim(p_reason)) < 3) then
    raise exception 'Informe o motivo da saída.';
  end if;
  select * into v_prod from public.products
   where id = p_product_id and establishment_id = me.establishment_id for update;
  if not found then raise exception 'Produto não encontrado.'; end if;
  if not v_prod.track_stock then raise exception 'Este produto não controla estoque.'; end if;
  v_delta := case when p_kind = 'in' then p_quantity else -p_quantity end;
  update public.products set stock_qty = stock_qty + v_delta, updated_at = now() where id = p_product_id;
  insert into public.stock_movements (establishment_id, product_id, delta, kind, reason, created_by)
  values (me.establishment_id, p_product_id, v_delta, p_kind, nullif(btrim(coalesce(p_reason, '')), ''), me.user_id);
end $$;

create function public.update_brand(p_name text, p_primary_color text, p_logo_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  if p_name is null or length(btrim(p_name)) = 0 then raise exception 'Informe o nome do estabelecimento.'; end if;
  if p_primary_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Cor inválida.'; end if;
  if p_logo_path is not null and p_logo_path not like me.establishment_id::text || '/%' then
    raise exception 'Logo inválido.';
  end if;
  update public.establishments
     set name = btrim(p_name), primary_color = lower(p_primary_color), logo_path = p_logo_path
   where id = me.establishment_id;
end $$;

create function public.set_staff_cash_permission(p_user_id uuid, p_allowed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  update public.profiles set can_manage_cash = coalesce(p_allowed, false)
   where user_id = p_user_id and establishment_id = me.establishment_id and role = 'staff';
  if not found then raise exception 'Funcionário não encontrado.'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Resumo do dia (adm). O dia comercial vira às day_start_hour (6h).
-- ---------------------------------------------------------------------

create function public.business_day(p_ts timestamptz, p_est uuid) returns date
language sql stable security definer set search_path = '' as $$
  select ((p_ts at time zone e.timezone) - make_interval(hours => e.day_start_hour))::date
    from public.establishments e where e.id = p_est
$$;

create function public.day_summary(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  e public.establishments;
  v_day date;
  v_from timestamptz;
  v_to timestamptz;
  v jsonb;
begin
  select * into e from public.establishments where id = me.establishment_id;
  v_day := coalesce(p_day, public.business_day(now(), e.id));
  v_from := (v_day::timestamp + make_interval(hours => e.day_start_hour)) at time zone e.timezone;
  v_to := ((v_day + 1)::timestamp + make_interval(hours => e.day_start_hour)) at time zone e.timezone;

  select jsonb_build_object(
    'day', v_day, 'from', v_from, 'to', v_to,
    'received_cents', coalesce((select sum(amount_cents) from public.payments
        where establishment_id = e.id and status = 'active' and created_at >= v_from and created_at < v_to), 0),
    'by_method', coalesce((select jsonb_object_agg(method, total) from (
        select method, sum(amount_cents) total from public.payments
         where establishment_id = e.id and status = 'active' and created_at >= v_from and created_at < v_to
         group by method) m), '{}'::jsonb),
    'sold_cents', coalesce((select sum(total_cents) from public.order_items
        where establishment_id = e.id and status = 'active' and created_at >= v_from and created_at < v_to), 0),
    'discount_cents', coalesce((select sum(least(t.discount_cents, b.gross_cents)) from public.tabs t
        join public.tab_balances b on b.tab_id = t.id
        where t.establishment_id = e.id and t.status = 'closed' and t.closed_at >= v_from and t.closed_at < v_to), 0),
    'open_tabs', (select count(*) from public.tabs where establishment_id = e.id and status = 'open'),
    'open_tabs_balance_cents', coalesce((select sum(balance_cents) from public.tab_balances
        where establishment_id = e.id and status = 'open'), 0),
    'closed_tabs', (select count(*) from public.tabs
        where establishment_id = e.id and status = 'closed' and closed_at >= v_from and closed_at < v_to),
    'cancellations', coalesce((select jsonb_agg(jsonb_build_object(
          'product_name', i.product_name, 'quantity', i.quantity, 'total_cents', i.total_cents,
          'reason', i.cancel_reason, 'canceled_at', i.canceled_at, 'tab_label', t.label,
          'canceled_by', p.name) order by i.canceled_at)
        from public.order_items i
        join public.tabs t on t.id = i.tab_id
        left join public.profiles p on p.user_id = i.canceled_by
        where i.establishment_id = e.id and i.status = 'canceled'
          and i.canceled_at >= v_from and i.canceled_at < v_to), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(x order by (x->>'quantity')::int desc, x->>'product_name') from (
        select jsonb_build_object('product_name', product_name, 'quantity', sum(quantity),
                                  'total_cents', sum(total_cents)) x
          from public.order_items
         where establishment_id = e.id and status = 'active' and created_at >= v_from and created_at < v_to
         group by product_name
         order by sum(quantity) desc, product_name
         limit 5) top), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Criação de estabelecimento (somente pelo SQL Editor / service role)
-- O usuário admin deve existir antes em Authentication > Users.
-- ---------------------------------------------------------------------

create function private.create_establishment(p_slug text, p_name text, p_admin_email text,
                                             p_admin_name text, p_primary_color text default '#c2410c')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_est uuid;
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(btrim(p_admin_email));
  if not found then
    raise exception 'Usuário % não existe. Crie-o antes em Authentication > Users.', p_admin_email;
  end if;
  if exists (select 1 from public.profiles where user_id = v_user) then
    raise exception 'Este usuário já pertence a um estabelecimento.';
  end if;
  insert into public.establishments (slug, name, primary_color)
  values (lower(btrim(p_slug)), btrim(p_name), p_primary_color) returning id into v_est;
  insert into public.profiles (user_id, establishment_id, name, email, role, can_manage_cash)
  values (v_user, v_est, btrim(p_admin_name), lower(btrim(p_admin_email)), 'admin', true);
  return v_est;
end $$;

-- ---------------------------------------------------------------------
-- RLS: leitura restrita ao próprio estabelecimento. Sem políticas de
-- escrita: toda escrita passa pelas funções acima.
-- ---------------------------------------------------------------------

alter table public.establishments        enable row level security;
alter table public.profiles              enable row level security;
alter table public.products              enable row level security;
alter table public.tabs                  enable row level security;
alter table public.tab_people            enable row level security;
alter table public.order_items           enable row level security;
alter table public.order_item_consumers  enable row level security;
alter table public.cash_sessions         enable row level security;
alter table public.cash_movements        enable row level security;
alter table public.payments              enable row level security;
alter table public.stock_movements       enable row level security;

create policy establishments_read on public.establishments for select to authenticated
  using (id = public.auth_establishment());
create policy profiles_read on public.profiles for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy products_read on public.products for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy tabs_read on public.tabs for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy tab_people_read on public.tab_people for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy order_items_read on public.order_items for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy order_item_consumers_read on public.order_item_consumers for select to authenticated
  using (establishment_id = public.auth_establishment());
-- Caixa, estoque e movimentos: leitura para todos da loja (o funcionário precisa
-- ver se o caixa está aberto); as operações são restritas nas funções.
create policy cash_sessions_read on public.cash_sessions for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy cash_movements_read on public.cash_movements for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy payments_read on public.payments for select to authenticated
  using (establishment_id = public.auth_establishment());
create policy stock_movements_read on public.stock_movements for select to authenticated
  using (establishment_id = public.auth_establishment());

-- Privilégios: somente leitura nas tabelas; escrita só via funções
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
-- Edge Function staff-admin (servidor, chave secreta) lê/grava perfis.
-- Explícito para funcionar mesmo sem "Grant API access to new tables automatically".
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;

revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

grant execute on function
  public.auth_establishment(), public.is_admin(), public.can_cash(),
  public.tab_totals(uuid), public.tab_split(uuid), public.cash_session_summary(uuid),
  public.business_day(timestamptz, uuid),
  public.open_tab(text, text[]), public.add_person(uuid, text), public.remove_person(uuid),
  public.close_tab(uuid), public.reopen_tab(uuid),
  public.add_item(uuid, uuid, int, uuid[], uuid), public.set_item_consumers(uuid, uuid[]),
  public.cancel_item(uuid, text),
  public.set_discount(uuid, int),
  public.add_payment(uuid, text, int, uuid, int, uuid), public.reverse_payment(uuid, text),
  public.open_cash(int), public.cash_movement(text, int, text), public.close_cash(int, text),
  public.save_product(uuid, text, text, int, boolean, boolean, int), public.archive_product(uuid),
  public.stock_adjust(uuid, text, int, text),
  public.update_brand(text, text, text), public.set_staff_cash_permission(uuid, boolean),
  public.day_summary(date)
to authenticated;

grant execute on function public.public_brand(text) to anon, authenticated;

-- tab_split (security invoker) usa o agregado de MMC
grant usage on schema private to authenticated;
grant execute on function private.lcm_agg(numeric) to authenticated;
