-- Lucro das lojas: banco de dados inicial.
-- Rode este arquivo uma vez no Supabase (SQL Editor > New query > colar > Run).
-- É Postgres comum: funciona em qualquer outro Postgres que tenha um esquema "auth"
-- com auth.uid() e auth.users (como o do Supabase).

-- 1) Dados do painel: um documento JSON por linha, sempre de um único usuário.
create table if not exists public.documentos (
  user_id       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  colecao       text        not null check (char_length(colecao) between 1 and 40),
  id            text        not null check (char_length(id) between 1 and 200),
  dados         jsonb       not null,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, colecao, id),
  -- Limite por documento (cerca de 2 MB) para ninguém encher o banco de uma vez.
  constraint documento_tamanho check (pg_column_size(dados) < 2000000)
);

alter table public.documentos enable row level security;

-- Cada conta vê e muda só as próprias linhas.
drop policy if exists "ler os proprios documentos" on public.documentos;
create policy "ler os proprios documentos" on public.documentos
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "criar os proprios documentos" on public.documentos;
create policy "criar os proprios documentos" on public.documentos
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "mudar os proprios documentos" on public.documentos;
create policy "mudar os proprios documentos" on public.documentos
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "apagar os proprios documentos" on public.documentos;
create policy "apagar os proprios documentos" on public.documentos
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.documentos from anon;
grant select, insert, update, delete on public.documentos to authenticated;

-- 2) Assinatura de cada conta. Por enquanto só guarda o plano; a cobrança entra depois.
--    Só o servidor (chave secreta, ex.: o webhook do meio de pagamento) muda esta tabela.
create table if not exists public.assinaturas (
  user_id     uuid        primary key references auth.users (id) on delete cascade,
  plano       text        not null default 'gratis',
  status      text        not null default 'ativa' check (status in ('ativa', 'teste', 'atrasada', 'cancelada')),
  valido_ate  timestamptz,
  criado_em   timestamptz not null default now()
);

alter table public.assinaturas enable row level security;

drop policy if exists "ver a propria assinatura" on public.assinaturas;
create policy "ver a propria assinatura" on public.assinaturas
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.assinaturas from anon, authenticated;
grant select on public.assinaturas to authenticated;

-- Toda conta nova ganha uma linha de assinatura.
create or replace function public.criar_assinatura()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.assinaturas (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.criar_assinatura() from public, anon, authenticated;

drop trigger if exists ao_criar_conta on auth.users;
create trigger ao_criar_conta after insert on auth.users
  for each row execute function public.criar_assinatura();

-- 3) Avisar outras abas e aparelhos quando algo muda (opcional, mas deixa o painel ao vivo).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'documentos') then
    alter publication supabase_realtime add table public.documentos;
  end if;
end $$;
