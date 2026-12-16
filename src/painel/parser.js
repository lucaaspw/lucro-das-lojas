// Leitura dos relatórios da Shopee e do Mercado Livre.
// Entrada: [{name, rows}] (uma entrada por aba, rows = array de arrays).
// Saída: {loja, tipo, pedidos:[...]} ou {erro}
const P = (() => {
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim();
  const num = v => {
    if (v == null || v === '' || v === '-') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v).replace(/[R$\s]/g, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };
  const r2 = n => Math.round(n * 100) / 100;
  const MESES = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const pad = n => String(n).padStart(2, '0');
  const dia = v => {
    if (v == null || v === '') return '';
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { // série do Excel
      const d = new Date(Math.round((v - 25569) * 864e5));
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    const n = norm(s);
    m = n.match(/(\d{1,2}) de ([a-z]+) de (\d{4})/);
    if (m) { const i = MESES.indexOf(m[2]); if (i >= 0) return m[3] + '-' + pad(i + 1) + '-' + pad(m[1]); }
    return '';
  };
  // Acha a linha de cabeçalho que tem todas as colunas pedidas
  const header = (rows, need, max = 40) => {
    for (let i = 0; i < Math.min(rows.length, max); i++) {
      const h = (rows[i] || []).map(norm);
      if (need.every(t => h.some(c => c === t || c.startsWith(t)))) return { i, h };
    }
    return null;
  };
  const col = (h, ...tests) => {
    for (const t of tests) {
      const j = h.findIndex(c => typeof t === 'function' ? t(c) : (c === t));
      if (j >= 0) return j;
    }
    for (const t of tests) {
      if (typeof t !== 'string') continue;
      const j = h.findIndex(c => c.startsWith(t));
      if (j >= 0) return j;
    }
    return -1;
  };
  const get = (r, j) => j >= 0 ? r[j] : undefined;
  const txt = (r, j) => { const v = get(r, j); return v == null ? '' : String(v).trim(); };

  // ---------- Shopee: Meus Pedidos > Exportar (Order.all / Order.completed) ----------
  function shopeePedidos(rows) {
    const H = header(rows, ['id do pedido', 'nome da variacao', 'quantidade']);
    if (!H) return null;
    const h = H.h;
    const c = {
      id: col(h, 'id do pedido'), st: col(h, 'status do pedido'), dev: col(h, 'status da devolucao reembolso'),
      data: col(h, 'data de criacao do pedido'), nome: col(h, 'nome do produto'),
      sku: col(h, 'numero de referencia sku'), skuP: col(h, 'n de referencia do sku principal'),
      varr: col(h, 'nome da variacao'), qtd: col(h, 'quantidade'), dq: col(h, 'returned quantity'),
      sub: col(h, 'subtotal do produto'), ajuste: col(h, 'ajuste por participacao em acao comercial'),
      cupom: col(h, 'cupom do vendedor'), com: col(h, 'taxa de comissao liquida'), serv: col(h, 'taxa de servico liquida'),
      trans: col(h, 'taxa de transacao'), rev: col(h, 'taxa de envio reversa'),
    };
    const map = new Map();
    for (const r of rows.slice(H.i + 1)) {
      const id = txt(r, c.id);
      if (!id) continue;
      let o = map.get(id);
      const st = txt(r, c.st);
      if (!o) {
        o = { id, loja: 'shopee', data: dia(get(r, c.data)), status: st, cancelado: /cancel|nao pago/.test(norm(st)),
          bruto: 0, liquido: 0, itens: [], fonte: 'pedidos', exato: false,
          _desc: num(get(r, c.ajuste)) + num(get(r, c.cupom)) + num(get(r, c.com)) + num(get(r, c.serv)) + num(get(r, c.trans)) + num(get(r, c.rev)) };
        map.set(id, o);
      }
      const devolvido = num(get(r, c.dq));
      const qtd = Math.max(0, num(get(r, c.qtd)) - devolvido);
      o.bruto += num(get(r, c.sub));
      o.itens.push({ nome: txt(r, c.nome), variacao: txt(r, c.varr), sku: txt(r, c.sku) || txt(r, c.skuP), qtd });
      if (/devol|reembols/.test(norm(txt(r, c.dev))) && !o.devolucao) o.devolucao = txt(r, c.dev);
    }
    const pedidos = [...map.values()].map(o => {
      o.bruto = r2(o.bruto); o.liquido = r2(o.bruto - Math.abs(o._desc)); delete o._desc;
      if (o.cancelado) { o.bruto = 0; o.liquido = 0; }
      return o;
    });
    return { loja: 'shopee', tipo: 'Pedidos da Shopee', pedidos };
  }

  // ---------- Shopee: Minha Renda > Relatório de rendimento (Income) ----------
  function shopeeRenda(rows) {
    const H = header(rows, ['id do pedido', 'quantia total lancada']);
    if (!H) return null;
    const h = H.h;
    const c = { ver: col(h, 'ver'), id: col(h, 'id do pedido'), nome: col(h, 'nome do produto'), sku: col(h, 'sku'),
      data: col(h, 'data de criacao do pedido'), liq: col(h, 'quantia total lancada'), preco: col(h, 'preco do produto'),
      reemb: col(h, 'valor do reembolso') };
    const map = new Map();
    for (const r of rows.slice(H.i + 1)) {
      const id = txt(r, c.id); if (!id) continue;
      const ver = norm(txt(r, c.ver));
      if (!map.has(id)) map.set(id, { id, loja: 'shopee', data: dia(get(r, c.data)), status: 'Valor liberado', cancelado: false, bruto: 0, liquido: 0, itens: [], fonte: 'renda', exato: true, _o: false });
      const o = map.get(id);
      if (ver === 'order' || (ver !== 'sku' && !o._o)) {
        o._o = true; o.liquido = r2(num(get(r, c.liq))); o.bruto = r2(num(get(r, c.preco)));
      } else if (ver === 'sku') {
        o.itens.push({ nome: txt(r, c.nome), variacao: '', sku: txt(r, c.sku), qtd: 1, qtdIncerta: true });
      }
    }
    const pedidos = [...map.values()].map(o => { delete o._o; return o; });
    return { loja: 'shopee', tipo: 'Renda da Shopee', pedidos };
  }

  // ---------- Shopee: Minha Carteira > Extrato de transações ----------
  function shopeeExtrato(rows) {
    const H = header(rows, ['tipo de transacao', 'id do pedido', 'valor']);
    if (!H) return null;
    const h = H.h;
    const c = { data: col(h, 'data'), tipo: col(h, 'tipo de transacao'), id: col(h, 'id do pedido'), val: col(h, 'valor'), dir: col(h, 'direcao do dinheiro') };
    const map = new Map();
    for (const r of rows.slice(H.i + 1)) {
      const id = txt(r, c.id); if (!id) continue;
      if (!/renda do pedido|ajuste|reembolso/.test(norm(txt(r, c.tipo)))) continue;
      let v = num(get(r, c.val));
      if (/saida/.test(norm(txt(r, c.dir)))) v = -Math.abs(v);
      const o = map.get(id) || { id, loja: 'shopee', data: dia(get(r, c.data)), status: 'Valor liberado', cancelado: false, bruto: 0, liquido: 0, itens: [], fonte: 'extrato', exato: true };
      o.liquido = r2(o.liquido + v);
      map.set(id, o);
    }
    return { loja: 'shopee', tipo: 'Extrato da carteira Shopee', pedidos: [...map.values()] };
  }

  // ---------- Mercado Livre: Vendas > Baixar relatório (Vendas_BR) ----------
  function mlVendas(rows) {
    const isId = c => /^n\s*(o\s*)?de venda$/.test(c) || c === 'numero de venda' || c === 'n de venda';
    let H = null;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const h = (rows[i] || []).map(norm);
      if (h.some(isId) && h.some(x => x.startsWith('receita por produtos') || x.startsWith('total'))) { H = { i, h }; break; }
    }
    if (!H) return null;
    const h = H.h;
    const c = {
      id: h.findIndex(isId), data: col(h, 'data da venda'), st: col(h, 'estado'), desc: col(h, 'descricao do status'),
      un: col(h, 'unidades'), rec: col(h, 'receita por produtos'), acr: col(h, 'receita por acrescimo'),
      renv: col(h, 'receita por envio'), tot: col(h, x => x === 'total brl' || x === 'total'),
      tit: col(h, 'titulo do anuncio'), varr: col(h, 'variacao'), sku: col(h, 'sku'), anu: col(h, '# de anuncio', 'de anuncio'),
      preco: col(h, 'preco unitario de venda'),
    };
    const grupos = new Map();
    for (const r of rows.slice(H.i + 1)) {
      const id = txt(r, c.id); if (!id || !/\d/.test(id)) continue;
      if (!grupos.has(id)) grupos.set(id, []);
      grupos.get(id).push(r);
    }
    const money = r => [c.rec, c.acr, c.renv, c.tot].some(j => num(get(r, j)) !== 0);
    const pedidos = [];
    for (const [id, rs] of grupos) {
      const pais = rs.filter(r => !txt(r, c.tit));
      const filhos = rs.filter(r => txt(r, c.tit));
      const base = pais.length && filhos.some(money) && pais.some(money) ? pais : rs;
      const s = j => base.reduce((a, r) => a + num(get(r, j)), 0);
      const st = [txt(rs[0], c.st), txt(rs[0], c.desc)].filter(Boolean).join(' · ');
      const cancelado = /cancelad/.test(norm(st)) && s(c.tot) === 0;
      let bruto = s(c.rec) + s(c.acr);
      if (!bruto) bruto = filhos.reduce((a, r) => a + num(get(r, c.preco)) * (num(get(r, c.un)) || 1), 0);
      const o = { id, loja: 'ml', data: dia(get(rs[0], c.data)), status: st, cancelado,
        bruto: cancelado ? 0 : r2(bruto), liquido: cancelado ? 0 : r2(s(c.tot)), fonte: 'vendas', exato: true,
        itens: (filhos.length ? filhos : rs).map(r => ({ nome: txt(r, c.tit), variacao: txt(r, c.varr), sku: txt(r, c.sku) || txt(r, c.anu), qtd: num(get(r, c.un)) || 1 })) };
      if (/devol|reembols|mediac/.test(norm(st))) o.devolucao = st;
      pedidos.push(o);
    }
    return { loja: 'ml', tipo: 'Vendas do Mercado Livre', pedidos };
  }

  // ---------- Shopee: estatísticas da loja (resumo por mês, sem taxas) ----------
  // Abas "Pedido Feito" e "Produto Pago"; cada aba tem uma linha de total e uma linha por mês (ou por dia).
  function shopeeStats(sheets) {
    const out = { feito: {}, pago: {} }; let achou = 0; let periodo = '';
    sheets.forEach((sh, idx) => {
      const nn = norm(sh.name);
      const qual = /pago/.test(nn) ? 'pago' : /feito/.test(nn) ? 'feito' : (idx === 0 ? 'feito' : idx === 1 ? 'pago' : null);
      if (!qual) return;
      const rows = sh.rows;
      for (let i = 0; i < rows.length; i++) {
        const h = (rows[i] || []).map(norm);
        if (!(h[0] === 'data' && h.some(c => c.startsWith('visitantes')) && h.some(c => c.startsWith('vendas brl')))) continue;
        const c = {
          vendas: col(h, 'vendas brl'), semDesc: col(h, 'vendas sem os descontos'), pedidos: col(h, 'pedidos'),
          cliques: col(h, 'cliques'), visit: col(h, 'visitantes'),
          canc: col(h, 'pedidos cancelados'), vcanc: col(h, 'vendas canceladas'),
          dev: col(h, 'pedidos devolvidos'), vdev: col(h, 'vendas devolvidas')
        };
        for (let k = i + 1; k < rows.length; k++) {
          const r = rows[k] || [];
          const d0 = r[0];
          if (d0 === '' || d0 == null) break;
          if (norm(d0) === 'data') break;
          const txt = typeof d0 === 'string' ? d0.trim() : '';
          if (/\d{4}\s*-\s*\d/.test(txt) && /\/\d{4}\s*-/.test(txt)) { if (!periodo) periodo = txt; continue; } // linha do total
          const d = dia(d0); if (!d) continue;
          const m = d.slice(0, 7);
          const g = c2 => c2 >= 0 ? num(r[c2]) : 0;
          const a = out[qual][m] || (out[qual][m] = { vendas: 0, semDesc: 0, pedidos: 0, cliques: 0, visitantes: 0, cancelados: 0, vendasCanc: 0, devolvidos: 0, vendasDev: 0, linhas: 0 });
          a.vendas += g(c.vendas); a.semDesc += g(c.semDesc); a.pedidos += g(c.pedidos); a.cliques += g(c.cliques);
          a.visitantes += g(c.visit); a.cancelados += g(c.canc); a.vendasCanc += g(c.vcanc); a.devolvidos += g(c.dev); a.vendasDev += g(c.vdev);
          a.linhas++; achou++;
        }
      }
    });
    if (!achou) return null;
    for (const q of ['feito', 'pago']) for (const m in out[q]) { const a = out[q][m]; for (const k in a) a[k] = r2(a[k]); }
    const ms = [...new Set([...Object.keys(out.feito), ...Object.keys(out.pago)])].sort();
    return { loja: 'shopee', tipo: 'Resumo da loja Shopee', resumo: out, meses: ms, periodo, pedidos: [] };
  }

  // ---------- Shopee: relatório de anúncios (Dados Gerais de Anúncios, CSV) ----------
  function shopeeAds(sheets) {
    for (const sh of sheets) {
      const rows = sh.rows; let ini = '', fim = '';
      for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const r = rows[i] || [];
        if (norm(r[0]) === 'periodo') {
          const m = String(r[1] || '').match(/(\d{1,2}\/\d{1,2}\/\d{4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
          if (m) { ini = dia(m[1]); fim = dia(m[2]); }
        }
      }
      const H = header(rows, ['nome do anuncio', 'despesas', 'gmv'], 30);
      if (!H) continue;
      const h = H.h;
      const c = {
        nome: col(h, 'nome do anuncio'), status: col(h, 'status'), tipo: col(h, 'tipos de anuncios'), id: col(h, 'id do produto'),
        inicio: col(h, 'data de inicio'), fimC: col(h, 'data de encerramento'), imp: col(h, 'impressoes'), cliques: col(h, 'cliques'),
        conv: col(h, 'conversoes'), itens: col(h, 'itens vendidos'), gmv: col(h, 'gmv'), desp: col(h, 'despesas')
      };
      const campanhas = [];
      for (let k = H.i + 1; k < rows.length; k++) {
        const r = rows[k] || [];
        const nome = String(r[c.nome] ?? '').trim();
        if (!nome) continue;
        const g = j => j >= 0 ? num(r[j]) : 0;
        const t = j => j >= 0 ? String(r[j] ?? '').trim() : '';
        campanhas.push({ nome: nome.slice(0, 140), status: t(c.status), tipo: t(c.tipo).replace(/^-$/, ''), produto: t(c.id).replace(/^-$/, ''),
          inicio: dia(t(c.inicio)), fim: dia(t(c.fimC)), impressoes: g(c.imp), cliques: g(c.cliques), conversoes: g(c.conv),
          itens: g(c.itens), gmv: r2(g(c.gmv)), despesas: r2(g(c.desp)) });
      }
      if (!campanhas.length) continue;
      if (!ini || !fim) { const ds = campanhas.map(x => x.inicio).filter(Boolean).sort(); ini = ini || ds[0] || ''; }
      return { loja: 'shopee', tipo: 'Anúncios da Shopee', ads: { loja: 'shopee', inicio: ini, fim: fim, campanhas }, pedidos: [] };
    }
    return null;
  }

  function ler(sheets) {
    const st = shopeeStats(sheets);
    if (st) return st;
    const ad = shopeeAds(sheets);
    if (ad) return ad;
    for (const f of [shopeePedidos, shopeeRenda, mlVendas, shopeeExtrato]) {
      for (const sh of sheets) {
        const res = f(sh.rows);
        if (res && res.pedidos.length) return res;
      }
    }
    return { erro: 'Não reconheci este arquivo. Use o relatório de pedidos as estatísticas da loja ou o relatório de anúncios da Shopee, ou o relatório de vendas do Mercado Livre.' };
  }

  // ---------- Custo sugerido a partir do nome, variação e SKU ----------
  const PECA = {};
  const ROTULO = { banana: 'Banana', dourada: 'Dourada', ovalzinha: 'Ovalzinha' };
  function sugerir(it, tabela) {
    const TAB = tabela || PECA;
    const v = norm(it.variacao), s = norm(it.sku), n = norm(it.nome);
    const tudo = v + ' ' + s + ' ' + n;
    const modelo = /banana/.test(tudo) ? 'banana' : /dourad/.test(tudo) ? 'dourada' : /oval/.test(tudo) ? 'ovalzinha' : null;
    if (!modelo) return null;
    const larg = t => { const m = t.match(/(\d{2})\s*x\s*\d{2}/); return m ? +m[1] : null; };
    let L = larg(v) || (s.match(/\b(15|18|20|25)\b/) || [])[1] || larg(n);
    L = L ? +L : null;
    const tab = TAB[modelo] || {};
    if (!L || !tab[L]) return null;
    const semMedida = t => t.replace(/\d{2}\s*x\s*\d{2}/g, ' ');
    const pc = t => { const m = semMedida(t).match(/\b(6|10|20)\b/); return m ? +m[1] : null; };
    let pecas = pc(v) || (s.match(/\b(6|10|20)$/) || [])[1] || (n.match(/(?:kit\s*c?\s*|com\s*)(6|10|20)\b/) || [])[1];
    pecas = pecas ? +pecas : null;
    if (!pecas) return null;
    return { custo: r2(pecas * tab[L]), texto: `${ROTULO[modelo]} ${L} · ${pecas} peças × R$ ${tab[L].toFixed(2).replace('.', ',')}` };
  }
  const chave = (loja, it) => loja + '|' + norm(it.nome).slice(0, 80) + '|' + norm(it.variacao);

  return { ler, sugerir, chave, norm, num, dia, PECA, ROTULO, shopeeStats, shopeeAds };
})();
if (typeof module !== 'undefined') module.exports = P;
