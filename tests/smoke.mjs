// Teste de ponta a ponta, sem internet: abre o app num navegador simulado (jsdom),
// cria conta, entra, solta relatórios e confere o que foi salvo.
// Uso: npm test   (opcional: ANUNCIOS_CSV=/caminho/relatorio.csv npm test)
import { JSDOM, VirtualConsole } from 'jsdom';
import { createServer } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as XLSX from 'xlsx';
import { criarSupabaseFalso } from './supabase-falso.js';
import { criarBanco } from '../src/db.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
let falhas = 0;
const ok = (cond, txt) => { console.log((cond ? 'ok   ' : 'FALHA') + ' ' + txt); if (!cond) falhas++; };
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(cond, ms = 4000) { const fim = Date.now() + ms; while (Date.now() < fim) { if (cond()) return true; await espera(25); } return cond(); }

const erros = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { if (!/navigation|Not implemented/i.test(e.message)) erros.push(e.message); });
const dom = new JSDOM(readFileSync(join(raiz, 'index.html'), 'utf8'), { url: 'https://lucro.exemplo/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window;
for (const k of ['window', 'document', 'location', 'navigator', 'HTMLElement', 'Event', 'File', 'Blob', 'FileReader', 'MutationObserver', 'getComputedStyle']) {
  try { Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true }); } catch (e) {}
}
for (const U of [w.URL, globalThis.URL]) { U.createObjectURL = () => 'blob:teste'; U.revokeObjectURL = () => {}; }
w.HTMLAnchorElement.prototype.click = function () { w.__baixado = this.download; };

const supabase = criarSupabaseFalso();
globalThis.__supabaseFalso = supabase;
process.env.VITE_SUPABASE_URL = 'https://teste.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'chave-publica-teste';

const vite = await createServer({
  root: raiz, logLevel: 'error', server: { middlewareMode: true, hmr: false },
  resolve: { alias: { '@supabase/supabase-js': join(raiz, 'tests', 'supabase-js-falso.js') } },
});
try {
  await vite.ssrLoadModule('/src/main.js');
  const $ = s => w.document.querySelector(s);
  const enviar = form => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));

  // 1) Sem sessão: tela de entrar
  await ate(() => !$('#entrar').hidden);
  ok(!$('#entrar').hidden && $('#painel').hidden, 'sem login mostra a tela de entrar e esconde o painel');

  // 2) Criar conta
  $('[data-modo=criar]').click();
  $('#e-email').value = 'loja@exemplo.com'; $('#e-senha').value = 'senha-forte-1';
  enviar($('#f-entrar'));
  await ate(() => /Conta criada/.test($('#e-msg').textContent));
  ok(/Conta criada/.test($('#e-msg').textContent), 'criar conta pede para confirmar o e-mail');

  // 3) Senha errada
  $('[data-modo=entrar]').click();
  $('#e-email').value = 'loja@exemplo.com'; $('#e-senha').value = 'errada-123';
  enviar($('#f-entrar'));
  await ate(() => /incorretos/.test($('#e-msg').textContent));
  ok(/incorretos/.test($('#e-msg').textContent), 'senha errada mostra aviso em português');

  // 4) Entrar
  $('#e-senha').value = 'senha-forte-1';
  enviar($('#f-entrar'));
  await ate(() => !$('#painel').hidden && !/Carregando/.test($('#h-sub').textContent));
  ok(!$('#painel').hidden && $('#entrar').hidden, 'depois de entrar o painel aparece');
  ok(!/Carregando/.test($('#h-sub').textContent), 'painel leu os dados salvos: ' + $('#h-sub').textContent.slice(0, 80));
  ok(!!$('#conta-btn'), 'botão Minha conta no topo');

  // 5) Soltar relatório de pedidos da Shopee (arquivo de exemplo feito aqui)
  const cab = ['ID do pedido', 'Status do pedido', 'Status da Devolução / Reembolso', 'Data de criação do pedido', 'Nome do Produto', 'Número de referência SKU', 'Nome da variação', 'Quantidade', 'Returned quantity', 'Subtotal do produto', 'Cupom do vendedor', 'Taxa de comissão líquida', 'Taxa de serviço líquida', 'Taxa de transação'];
  const linhas = [cab,
    ['2611AAA', 'Concluído', '', '2026-11-05 10:00', 'Kit Banana 20x20', 'BAN20-10', 'Banana 20x20,10 peças', 1, 0, 120, 0, 14.4, 7.2, 2.4],
    ['2611BBB', 'Concluído', '', '2026-11-07 15:30', 'Kit Ovalzinha', 'OVA18-6', 'Ovalzinha 18x25,6 peças', 2, 0, 160, 5, 19.2, 9.6, 3.2],
    ['2611CCC', 'Cancelado', '', '2026-11-08 09:00', 'Kit Dourada', 'DOU25-6', 'Dourada 25x25,6 peças', 1, 0, 90, 0, 0, 0, 0]];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'orders');
  const soltar = async (buf, nome) => {
    const f = new w.File([buf], nome);
    f.arrayBuffer = async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    const ev = new w.Event('drop', { bubbles: true }); ev.dataTransfer = { files: [f] };
    $('#drop').dispatchEvent(ev);
  };
  await soltar(Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })), 'Order.all.20261101_20261130.xlsx');
  await ate(() => /Lido/.test($('#log-sessao').textContent));
  ok(/3 pedidos/.test($('#log-sessao').textContent), 'relatório de pedidos lido: ' + $('#log-sessao').textContent.slice(0, 90));
  const ped = supabase._linhas.filter(l => l.colecao === 'pedidos');
  ok(ped.length === 1 && ped[0].id === 'shopee-2026-11-0' && ped[0].dados.lista.length === 3, 'pedidos salvos no banco da conta (' + ped.map(p => p.id).join(',') + ')');
  ok(supabase._linhas.some(l => l.colecao === 'arquivos'), 'registro do arquivo salvo');
  ok(/R\$/.test($('#h-val').textContent), 'lucro no topo: ' + $('#h-val').textContent);

  // 6) Relatório de anúncios real da Shopee, se houver
  const csv = process.env.ANUNCIOS_CSV;
  if (csv && existsSync(csv)) {
    await soltar(readFileSync(csv), 'Dados+Gerais+de+Anuncios+Shopee-16_09_2026-16_12_2026.csv');
    await ate(() => supabase._linhas.some(l => l.colecao === 'ads'));
    const ads = supabase._linhas.filter(l => l.colecao === 'ads');
    ok(ads.length === 1 && ads[0].dados.campanhas.length > 0, `anúncios salvos: ${ads.length ? ads[0].dados.campanhas.length : 0} campanhas`);
  }

  // 7) Despesa
  w.document.querySelector('[data-aba=despesas]').click();
  await espera(30);
  $('#d-desc').value = 'Caixas'; $('#d-val').value = '20'; $('#d-data').value = '2026-11-10'; $('#d-cat').value = 'embalagem';
  enviar($('#f-desp'));
  await ate(() => supabase._linhas.some(l => l.colecao === 'despesas' && l.dados.descricao === 'Caixas'));
  ok(supabase._linhas.some(l => l.colecao === 'despesas' && l.dados.descricao === 'Caixas' && l.dados.valor === 20), 'despesa salva');
  const desp = supabase._linhas.find(l => l.colecao === 'despesas');
  // marcar/desmarcar "conta" usa update()
  const cx = w.document.querySelector(`[data-conta="${desp.id}"]`);
  if (cx) { cx.checked = false; cx.dispatchEvent(new w.Event('change', { bubbles: true })); await ate(() => desp && supabase._linhas.find(l => l.id === desp.id).dados.conta === false); }
  ok(supabase._linhas.find(l => l.id === desp.id).dados.conta === false && supabase._linhas.find(l => l.id === desp.id).dados.descricao === 'Caixas', 'desmarcar despesa atualiza só o campo "conta"');

  // 8) Custo de um produto
  w.document.querySelector('[data-aba=custos]').click(); await espera(30);
  const inp = w.document.querySelector('[data-custo]');
  inp.value = '33.5'; inp.dispatchEvent(new w.Event('change', { bubbles: true }));
  await ate(() => supabase._linhas.some(l => l.colecao === 'custos'));
  ok(supabase._linhas.some(l => l.colecao === 'custos' && l.dados.custo === 33.5), 'custo do produto salvo');

  // 9) Menu da conta e cópia dos dados
  $('#conta-btn').click();
  ok(!$('#conta-menu').hidden && /loja@exemplo.com/.test($('#conta-menu').textContent), 'menu da conta mostra o e-mail');
  $('#c-baixar').click();
  await ate(() => /Cópia baixada/.test($('#c-msg').textContent));
  ok(/Cópia baixada com \d+ registros/.test($('#c-msg').textContent) && /^lucro-das-lojas-/.test(w.__baixado || ''), 'baixar meus dados: ' + $('#c-msg').textContent);

  // 9b) Trazer uma cópia (ex.: a cópia da página antiga), se houver
  const copiaArq = process.env.COPIA;
  if (copiaArq && existsSync(copiaArq)) {
    const txt = readFileSync(copiaArq, 'utf8');
    const esperado = JSON.parse(txt).documentos.length;
    const antes = supabase._linhas.length;
    const f = new w.File([txt], 'copia.json'); f.text = async () => txt;
    const inp = $('#c-trazer'); Object.defineProperty(inp, 'files', { value: [f], configurable: true });
    inp.dispatchEvent(new w.Event('change', { bubbles: true }));
    await ate(() => /registros trazidos/.test($('#c-msg').textContent));
    ok(/registros trazidos/.test($('#c-msg').textContent) && supabase._linhas.length >= antes + esperado - 1, `cópia da página antiga trazida: ${$('#c-msg').textContent}`);
  }

  // 10) Adaptador: copiar, apagar e trazer de volta; outra conta não grava aqui
  const uid = supabase._linhas[0].user_id;
  const banco = criarBanco(supabase, uid);
  const copiaDados = await banco.exportarTudo();
  const total = copiaDados.documentos.length;
  supabase._linhas.splice(0);
  const n = await banco.importarTudo(JSON.parse(JSON.stringify(copiaDados)));
  ok(n === total && supabase._linhas.length === total, `cópia trazida de volta (${n} de ${total})`);
  let barrado = false;
  try { await criarBanco(supabase, 'outra-conta').doc('despesas/x').set({ a: 1 }); } catch (e) { barrado = true; }
  ok(barrado, 'gravar em nome de outra conta é recusado');
  let cheio = '';
  try { await banco.doc('pedidos/grande').set({ x: 'y'.repeat(2100000) }); } catch (e) { cheio = e.code; }
  ok(cheio === 'quota_exceeded', 'documento grande demais vira aviso de espaço');

  ok(!erros.length, 'sem erros de script na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} finally {
  await vite.close();
}
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
