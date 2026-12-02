# Firmus Comand

Sistema de **comanda, estoque e caixa** para bares, espetinhos e restaurantes, pensado para o celular em horário de pico. Um produto da **Firmus Tech**.

É white label: cada estabelecimento vê o próprio nome, cor e logo. "Firmus Comand" é a marca padrão.

- Abrir comanda por mesa ou nome, com pessoas (opcional)
- Lançar itens em 2 ou 3 toques, para uma pessoa, várias ou a mesa toda
- Dividir a conta sem perder nem criar centavos, com desconto rateado
- Receber em Pix, dinheiro (com troco) ou cartão, em parcelas ou de uma vez
- Estoque com baixa automática e alerta de mínimo
- Caixa com troco inicial, sangria, suprimento e fechamento conferido
- Resumo do dia, equipe e marca

**Stack:** React + TypeScript + Vite · Supabase (Postgres, Auth, Storage, Edge Functions) · Cloudflare Workers (site estático).

---

## Estrutura

```
supabase/
  migrations/
    20261130120000_init.sql      tabelas, RLS, funções (toda a regra de negócio)
    20261130120100_storage.sql   bucket "logos" e permissões
  functions/staff-admin/         Edge Function: criar/desativar/reativar funcionários
  seed.sql                       loja de exemplo para desenvolvimento
  config.toml
scripts/new-establishment.sql    criar um novo estabelecimento (cliente)
src/                             app React
tests/db/                        testes do banco (Postgres real em WASM)
wrangler.jsonc                   deploy no Cloudflare
```

## Perfis

| | Funcionário | Funcionário com caixa liberado | Administrador |
|---|---|---|---|
| Comandas, pedidos, cancelar item, receber, fechar comanda | ✔ | ✔ | ✔ |
| Cardápio (consulta) | ✔ | ✔ | ✔ |
| Abrir/fechar caixa, sangria, suprimento | | ✔ | ✔ |
| Desconto, estorno, reabrir comanda | | | ✔ |
| Editar cardápio, estoque, resumo, equipe, marca | | | ✔ |

O dono cria a própria conta e loja pela tela de login; os funcionários são criados por ele.

Todas as permissões são verificadas **no banco**, não só na interface.

---

## Instalação (desenvolvimento)

Pré-requisitos: Node 20 ou superior e pnpm.

```bash
pnpm install
cp .env.example .env.local   # preencha com a URL e a chave anon do Supabase
pnpm dev
```

Os testes não precisam de Supabase nem de Docker. O banco roda num Postgres real compilado para WebAssembly (PGlite), com as mesmas migrações:

```bash
pnpm test         # testes do banco (divisão, caixa, permissões) e utilitários
pnpm build        # checagem de tipos e build de produção
```

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **Aplique as migrações**, em ordem. Escolha um dos dois caminhos:
   - **SQL Editor:** cole e rode, nesta ordem, `20261130120000_init.sql`, `20261130120100_storage.sql` e `20261201120000_onboarding.sql` (todos em `supabase/migrations/`).
   - **CLI:**
     ```bash
     pnpm dlx supabase login
     pnpm dlx supabase link --project-ref SEU_REF
     pnpm dlx supabase db push
     ```
3. **Auth.**
   - Em *Authentication > Sign In / Providers*, deixe **Allow new users to sign up** ligado. É assim que donos de estabelecimento criam conta.
   - Em *Authentication > Sign In / Providers > Email*, **Confirm email** pode ficar ligado em produção: o dono recebe um link de confirmação. Para testar rápido, desligue.
   - Em *Authentication > URL Configuration*, ponha em **Site URL** o endereço do app (ex.: `http://localhost:5173` no desenvolvimento, o domínio em produção). O link de confirmação volta para lá.
4. **Edge Function de equipe:**
   ```bash
   pnpm dlx supabase functions deploy staff-admin
   ```
   A função usa `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`, que o Supabase já injeta. **Nunca** coloque a service role key no frontend nem no `.env.local`.
5. **Chaves para o frontend.** Copie a *Project URL* e a chave **anon/publishable** de *Project Settings > API* para o `.env.local`.

> **Exposed schemas.** Mantenha apenas `public` exposto na API (é o padrão). O esquema `private` guarda funções internas, como a criação de estabelecimentos.

## Criar um novo estabelecimento (novo cliente)

### Pelo próprio cliente (padrão)
1. O dono abre o app **sem** `?loja` e escolhe **Criar conta** (nome, e-mail e senha).
2. Ao entrar pela primeira vez, passa pelo **onboarding**:
   - **Seu negócio:** tipo de comércio (espetinho, churrascaria, bar, restaurante, lanchonete, pizzaria ou outro), nome e endereço da loja (`?loja=...`);
   - **Marca:** logo e cor, com prévia;
   - **Cardápio:** sugestão pronta para o tipo escolhido (preços editáveis) ou lista colada do Excel/Google Planilhas/texto, ou arquivo CSV;
   - **Pronto:** link de acesso da equipe e próximos passos (estoque, equipe, caixa).
3. Cada conta cria **uma** loja e vira administradora dela. A equipe é criada pelo adm em *Equipe* e entra pelo link `?loja=...`, que não mostra a opção de criar conta.

Formatos aceitos na importação do cardápio:
```
Nome<TAB>Categoria<TAB>Preço<TAB>Estoque     ← colado do Excel/Sheets (estoque opcional)
Nome;Categoria;Preço;Estoque                 ← CSV com ponto e vírgula
Picanha - 89,90                              ← texto livre; linha sem preço vira categoria
```

### Pelo SQL Editor (atendimento manual)
1. Em *Authentication > Users > Add user*, crie o usuário do dono com e-mail e senha e marque **Auto Confirm User**.
2. No *SQL Editor*, rode `scripts/new-establishment.sql` com os valores ajustados.
3. No primeiro acesso, o adm passa pelo onboarding a partir do passo **Marca**.

Sem `?loja`, a tela de login mostra a marca padrão Firmus Comand. Depois do login, o app sempre usa a marca do estabelecimento do usuário.

Para dados de exemplo em desenvolvimento, crie o usuário `admin@piloto.local` e rode `supabase/seed.sql`.

## Deploy no Cloudflare Workers

O app é um site estático, servido pelo Worker `firmus-comand` (veja `wrangler.jsonc`), com fallback de SPA.

1. Crie o arquivo `.env.production.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. As variáveis `VITE_*` entram no build e são públicas: use só a chave anon.
2. Faça o deploy:
   ```bash
   pnpm exec wrangler login
   pnpm run deploy       # build + wrangler deploy
   ```
3. Opcional: em *Workers & Pages > firmus-comand > Settings > Domains*, ligue um domínio próprio.

---

## Regras de negócio e como estão garantidas

### Dinheiro e divisão
- **Dinheiro em centavos inteiros**, em todas as colunas (`*_cents`) e na interface.
- **A divisão é exata.** Cada item é repartido entre quem consumiu. As frações de todos os itens são somadas por pessoa com aritmética exata, usando o MMC, e só então arredondadas pelo método do maior resto. Por isso a soma das partes é sempre igual ao total; por exemplo, 3 × R$ 1,00 / 3 dá R$ 1,00 para cada um.
- **"Mesa toda"** divide entre as pessoas que estão na comanda no momento. Quem entra depois passa a dividir também. Numa comanda sem pessoas, tudo fica no grupo "Mesa".
- **O desconto** (só adm) é rateado proporcionalmente ao consumo de cada pessoa, pelo mesmo método.
- **Pagamento por pessoa** abate a parte dela. O **pagamento geral** abate o total da comanda.

### Pagamento, cancelamento e estoque
- **Uma comanda só fecha com saldo zero.** Pagamento exige caixa aberto.
- **Estorno:** só o adm faz, e só enquanto o caixa daquele pagamento estiver aberto e a comanda aberta. Para comanda fechada, o adm pode reabri-la.
- **Cancelamento de item:** o motivo é obrigatório e ficam registrados o autor e o horário. O estoque é devolvido. **O item nunca é apagado.** Se o cancelamento deixar o valor pago acima do total, o banco exige estornar um pagamento antes.
- **Preço e nome** do produto são copiados para o item na hora da venda.
- **Estoque:** a venda dá baixa automática e não é bloqueada com estoque zerado, então o estoque pode ficar negativo. Há entrada e saída manual (saída com motivo) e alerta de mínimo.

### Caixa e resumo do dia
- **Caixa:** um aberto por estabelecimento, garantido por índice único. Dinheiro esperado = troco inicial + dinheiro recebido − estornos em dinheiro + suprimentos − sangrias. O fechamento registra o esperado, o contado e a diferença.
- **Dia comercial** vira às 6h no fuso do estabelecimento (`America/Sao_Paulo`). Uma venda às 3h conta no dia anterior.

### Segurança e uso simultâneo
- **Isolamento:** toda tabela tem `establishment_id` e RLS. Pela API, os usuários **só leem**. Toda escrita passa por funções do banco (`security definer`), que validam o perfil e fazem tudo numa transação.
- **Dois celulares ao mesmo tempo:** cada escrita trava a linha da comanda (`FOR UPDATE`), e o fechamento de caixa trava a sessão de caixa. Assim, operações simultâneas na mesma comanda acontecem uma de cada vez.
- **Toque duplo:**
  - o botão fica desativado enquanto a ação está em andamento;
  - item e pagamento levam um `client_request_id`, e um reenvio devolve o mesmo registro em vez de criar outro.
- **Usuário desativado:** a Edge Function bloqueia o login no Auth, e o banco ignora o perfil inativo.
- **Atualização entre aparelhos:** as telas recarregam a cada 8 segundos, ao voltar para o app e depois de cada ação.

## Testes

`pnpm test` roda:

- **Divisão** (`tests/db/split.test.ts`):
  - centavos (R$ 1,00 / 3);
  - itens individuais e compartilhados;
  - soma de frações;
  - desconto proporcional;
  - "mesa toda" com pessoa que entra depois;
  - comanda sem pessoas;
  - pagamento parcial e geral;
  - fechamento só com saldo zero;
  - cancelamento com devolução de estoque;
  - correção de quem consumiu;
  - toque duplo;
  - teste de propriedade com divisões aleatórias, que nunca perde centavo e mantém cada parte a menos de 1 centavo do valor exato.
- **Permissões** (`tests/db/permissions.test.ts`):
  - isolamento entre dois estabelecimentos em todas as tabelas;
  - escrita em dados de outra loja negada;
  - escrita direta em tabelas negada;
  - anônimo só acessa a marca pública;
  - funcionário barrado em todas as ações de adm;
  - caixa liberado e bloqueado pelo adm;
  - usuário desativado e usuário sem perfil.
- **Cadastro e onboarding** (`tests/db/onboarding.test.ts`):
  - conta nova cria a própria loja e vira adm;
  - uma loja por conta; endereço repetido ou inválido recusado;
  - funcionário e anônimo não criam loja;
  - importação do cardápio em lote, com estoque inicial, tudo ou nada e só para adm.
- **Leitura de cardápio colado** (`src/lib/menuImport.test.ts`): Excel/Sheets, CSV, texto livre com categorias, erros por linha.
- **Fluxo** (`tests/db/flow.test.ts`):
  - caixa obrigatório para receber;
  - um caixa aberto por vez;
  - estorno com caixa fechado negado;
  - limite da sangria;
  - virada do dia às 6h;
  - cenário completo: mesa com 3 pessoas, itens individuais e compartilhados, um cancelamento, Pix, dinheiro com troco e cartão em duas vezes, fechamento da comanda, sangria, suprimento e fechamento do caixa com diferença zero.
- **Utilitários de dinheiro** (`src/lib/money.test.ts`).

Os testes rodam num Postgres 17 real (PGlite), com um esquema `auth` mínimo que imita o do Supabase. **Não** cobrem:
- a Edge Function e o Storage (exigem Supabase);
- a disputa real entre conexões simultâneas, porque o PGlite tem uma conexão só. As travas `FOR UPDATE` estão no código, mas a corrida real só é exercida no Supabase.

## Fora do escopo (nesta fase)

Modo offline, nota fiscal, impressão, delivery, taxa de serviço e cobrança automática de mensalidade.

## Observações para quem for evoluir

- O Supabase concede `EXECUTE` a `anon` em funções novas do esquema `public`. Em novas migrações, revogue de `public, anon` e conceda só a `authenticated`, como no fim de `init.sql`.
- Toda nova escrita sensível deve virar uma função do banco que:
  1. chame `private.me()`, `private.require_admin()` ou `private.require_cash()`;
  2. trave a comanda com `private.lock_tab()`.
