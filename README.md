# Lucro das lojas

Painel de lucro para lojas na Shopee e no Mercado Livre, com login.
Cada conta solta os relatórios da própria loja e vê só os próprios dados.

## Como é feito

- **Site:** HTML e JavaScript comuns, montados com [Vite](https://vite.dev). Publica em qualquer
  hospedagem de sites estáticos (Vercel, Netlify, Cloudflare Pages ou um servidor seu).
- **Login e banco:** [Supabase](https://supabase.com) (Postgres comum). Todos os dados ficam na tabela
  `documentos`, uma linha por registro, e a segurança por linha (RLS) garante que cada conta só lê e
  grava as próprias linhas. O arquivo `supabase/migrations/0001_inicial.sql` cria tudo.
- **Leitura dos relatórios:** acontece no navegador de quem usa, com [SheetJS](https://sheetjs.com).
  Os arquivos baixados da Shopee e do Mercado Livre não vão para servidor nenhum; só o resultado
  (pedidos, valores, custos) é salvo no banco.
- **Sem prisão:** o código é seu, o banco é Postgres padrão, e o menu **Minha conta > Baixar meus dados**
  gera uma cópia de tudo em JSON, que pode ser trazida de volta em outra conta ou outro sistema.

```
index.html               página (gerada por scripts/sincronizar.mjs)
src/main.js              liga login, banco e painel
src/entrar.js            telas de entrar, criar conta e trocar senha
src/conta.js             menu Minha conta (cópia dos dados, sair)
src/acesso.js            ponto único que decide quem pode usar (para a cobrança, depois)
src/db.js                guarda os dados do painel no Supabase
src/painel/              o painel em si: parser.js (leitores), app.js (telas), template.html
supabase/migrations/     banco de dados
tests/                   testes locais (sem internet)
```

## Leitores de relatórios

| Loja | Relatório |
|---|---|
| Shopee | Pedidos (Meus Pedidos > Exportar), Renda, Extrato da carteira |
| Shopee | Estatísticas da loja (arquivo `shop-stats`, resumo mensal) |
| Shopee | Anúncios (Dados Gerais de Anúncios, CSV) |
| Mercado Livre | Vendas (Vendas > Baixar relatório) |

## Colocar no ar

1. **Supabase:** crie um projeto (região São Paulo, `sa-east-1`). Em **SQL Editor**, cole o conteúdo de
   `supabase/migrations/0001_inicial.sql` e clique em **Run**.
2. Em **Authentication > URL Configuration**, coloque o endereço do site em **Site URL** e também em
   **Redirect URLs** (os links de confirmação e de troca de senha voltam para lá).
3. Pegue em **Project Settings > API** a URL do projeto e a chave pública (publishable/anon).
4. **Vercel:** importe este repositório, cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`
   em **Environment Variables** e publique. O Vercel reconhece o Vite sozinho (build `npm run build`,
   saída `dist`).

## No seu computador

```
npm install
cp .env.example .env.local   # e preencha os dois valores
npm run dev
```

## Atualizar o painel

O painel (`src/painel/`) é o mesmo da página antiga. Para trazer uma versão nova dele:

```
node scripts/sincronizar.mjs /pasta/com/parser.js-app.js-e-template.html
npm test
```

## Testes

`npm test` abre o app num navegador simulado, com um Supabase de mentira em memória, e confere login,
leitura de relatórios, gravação de pedidos, despesas e custos, a cópia dos dados e a separação entre contas.
`tests/rls.sql` testa as regras de segurança num Postgres local.

## Cobrança (depois)

A tabela `assinaturas` já existe (toda conta nova ganha uma linha com plano `gratis`) e só o servidor
pode mudá-la. Para cobrar: um webhook do meio de pagamento (ex.: uma função em `api/` no Vercel com a
chave secreta do Supabase) atualiza `assinaturas`, e `src/acesso.js > podeUsar()` passa a olhar o status.
