-- Teste local das regras de segurança (simula o esquema auth do Supabase).
\set ON_ERROR_STOP 1
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
\i supabase/migrations/0001_inicial.sql
\i supabase/migrations/0001_inicial.sql
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');
select user_id, plano, status from public.assinaturas order by 1;
\unset ON_ERROR_STOP
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.documentos (colecao, id, dados) values ('despesas', 'a1', '{"valor": 10}');
insert into public.documentos (user_id, colecao, id, dados) values ('22222222-2222-2222-2222-222222222222', 'despesas', 'x', '{}'); -- deve falhar
update public.assinaturas set plano = 'pro'; -- deve falhar
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
select count(*) as user2_ve_do_user1 from public.documentos; -- 0
update public.documentos set dados = '{}' ; -- 0 linhas
delete from public.documentos; -- 0 linhas
insert into public.documentos (colecao, id, dados) values ('despesas', 'a1', '{"valor": 99}');
select colecao, id, dados from public.documentos;
select plano from public.assinaturas;
insert into public.documentos (colecao, id, dados) values ('pedidos', 'grande', jsonb_build_object('x', repeat(md5(random()::text), 120000))); -- deve falhar (tamanho)
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
select count(*) from public.documentos; -- deve falhar (sem permissão)
reset role;
select user_id, colecao, id, dados from public.documentos order by 1;
