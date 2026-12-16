{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FMT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = n => FMT.format(Math.round((n || 0) * 100) / 100);
const LOJA = { shopee: 'Shopee', ml: 'Mercado Livre', geral: 'Geral' };
const S = { pedidos: new Map(), docsPed: new Map(), custos: new Map(), despesas: new Map(), arquivos: [], pecas: null, resumoMes: new Map(), visao: 'pago', anoRes: null, ads: new Map(),
  mes: null, loja: 'todas', aba: 'pedidos', lim: 100, busca: '', db: null, lido: false, semDb: false, apagar: null };

const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return 'p' + h.toString(36) + s.length.toString(36); };
const mesDe = o => (o.data || '').slice(0, 7) || 'sem-data';
const nomeMes = m => { if (m === 'todos') return 'todos os meses'; if (m === 'sem-data') return 'pedidos sem data'; const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
const hojeMes = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const dataBR = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
const pct = (a, b) => b > 0 ? Math.max(0, Math.min(100, a / b * 100)) : 0;
const tabela = () => S.pecas || P.PECA;
const CAT = { ads: 'Anúncios', embalagem: 'Embalagem', frete: 'Frete e envio', contas: 'Contas e serviços', outros: 'Outros' };
const catDe = d => d.cat || (/an[uú]ncio|\bads\b|publicidade|impulsion|patrocin/i.test(d.descricao || '') ? 'ads' : 'outros');
const mesAnt = m => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const nomeMesCurto = m => { const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm - 1, 1).toLocaleDateString('pt-BR', { month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const int = n => Math.round(n || 0).toLocaleString('pt-BR');
const pctTxt = (a, b, dig = 1) => b > 0 ? (a / b * 100).toLocaleString('pt-BR', { minimumFractionDigits: dig, maximumFractionDigits: dig }) + '%' : '-';
function delta(atual, antes, dinheiro) {
  if (!antes) return '';
  const d = atual - antes, p = d / Math.abs(antes) * 100;
  const cls = d > 0 ? 'sobe' : d < 0 ? 'desce' : '';
  const seta = d > 0 ? '▲' : d < 0 ? '▼' : '';
  return `<span class="delta ${cls}">${seta} ${Math.abs(p).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%${dinheiro ? '' : ''}</span>`;
}

// ---------- custo ----------
function custoItem(loja, it) {
  const c = S.custos.get(hash(P.chave(loja, it)));
  if (c && typeof c.custo === 'number') return { v: c.custo, fonte: 'voce' };
  const s = P.sugerir(it, tabela());
  return s ? { v: s.custo, fonte: 'sugerido', texto: s.texto } : null;
}
function conta(o) {
  let custo = 0, falta = !o.itens || !o.itens.length;
  for (const it of o.itens || []) { const c = custoItem(o.loja, it); if (!c) { falta = true; continue; } custo += c.v * (it.qtd || (o.cancelado ? 0 : 1)); }
  const bruto = o.bruto || o.liquido || 0;
  return { bruto, liq: o.liquido || 0, taxas: bruto - (o.liquido || 0), custo, falta, lucro: (o.liquido || 0) - custo };
}
const noMes = m => S.mes === 'todos' || m === S.mes;
function pedidosVis(loja = S.loja, mes) { return [...S.pedidos.values()].filter(o => (loja === 'todas' || o.loja === loja) && (mes ? mesDe(o) === mes : noMes(mesDe(o)))); }
function despesasVis(loja = S.loja, mes) {
  return [...S.despesas.entries()].map(([id, d]) => ({ id, ...d }))
    .filter(d => (mes ? (d.data || '').slice(0, 7) === mes : noMes((d.data || '').slice(0, 7))) && (loja === 'todas' || d.loja === loja));
}
function resumo(loja = S.loja, mes) {
  const r = { n: 0, canc: 0, fat: 0, taxas: 0, liq: 0, custo: 0, ads: 0, desp: 0, lucro: 0, faltam: 0, estimados: 0 };
  for (const o of pedidosVis(loja, mes)) {
    if (o.cancelado) { r.canc++; continue; }
    const c = conta(o); r.n++; r.fat += c.bruto; r.taxas += c.taxas; r.liq += c.liq; r.custo += c.custo;
    if (c.falta) r.faltam++; if (!o.exato) r.estimados++;
  }
  for (const d of despesasVis(loja, mes)) if (d.conta) { if (catDe(d) === 'ads') r.ads += Number(d.valor) || 0; else r.desp += Number(d.valor) || 0; }
  if (loja === 'todas' || loja === 'shopee') {
    const am = adsPorMes(); let v = 0;
    for (const [m, x] of am) if (mes ? m === mes : noMes(m)) v += x;
    r.adsRel = Math.round(v * 100) / 100; r.ads += r.adsRel;
  }
  r.lucro = r.liq - r.custo - r.ads - r.desp;
  return r;
}

// ---------- topo ----------
function meses() {
  const set = new Set();
  for (const o of S.pedidos.values()) set.add(mesDe(o));
  for (const d of S.despesas.values()) if (d.data) set.add(d.data.slice(0, 7));
  for (const d of S.resumoMes.values()) if (d && d.mes) set.add(d.mes);
  for (const m of adsPorMes().keys()) set.add(m);
  return [...set].filter(m => m !== 'sem-data').sort().reverse().concat(set.has('sem-data') ? ['sem-data'] : []);
}
function renderMes() {
  const ms = meses();
  if (!S.mes || (S.mes !== 'todos' && !ms.includes(S.mes) && S.lido)) {
    const comPed = [...S.pedidos.values()].map(mesDe).filter(m => m !== 'sem-data').sort().reverse()[0];
    const comRes = [...S.resumoMes.values()].filter(d => d && d.mes && d.pago && d.pago.vendas).map(d => d.mes).sort().reverse()[0];
    S.mes = comPed || comRes || hojeMes();
  }
  const lista = ms.includes(S.mes) || S.mes === 'todos' ? ms : [S.mes, ...ms];
  $('#mes').innerHTML = lista.map(m => `<option value="${esc(m)}"${m === S.mes ? ' selected' : ''}>${esc(nomeMes(m))}</option>`).join('') +
    `<option value="todos"${S.mes === 'todos' ? ' selected' : ''}>Todos os meses</option>`;
}
// gasto de anúncios do relatório, dividido por dia entre os meses do período
function diasEntre(a, b) { return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5) + 1; }
function adsPorMes() {
  const m = new Map();
  for (const rel of S.ads.values()) {
    if (!rel || !rel.inicio || !rel.fim) continue;
    for (const c of rel.campanhas || []) {
      if (!c.despesas) continue;
      let ini = c.inicio && c.inicio > rel.inicio && c.inicio <= rel.fim ? c.inicio : rel.inicio;
      let fim = c.fim && c.fim < rel.fim && c.fim >= ini ? c.fim : rel.fim;
      const total = diasEntre(ini, fim); if (total <= 0) continue;
      let d = ini;
      while (d <= fim) {
        const mes = d.slice(0, 7), [y, mm] = mes.split('-').map(Number);
        const ultimo = new Date(y, mm, 0).getDate();
        const fimMes = mes + '-' + String(ultimo).padStart(2, '0');
        const ate = fimMes < fim ? fimMes : fim;
        m.set(mes, (m.get(mes) || 0) + c.despesas * diasEntre(d, ate) / total);
        const prox = new Date(y, mm, 1); d = prox.getFullYear() + '-' + String(prox.getMonth() + 1).padStart(2, '0') + '-01';
      }
    }
  }
  return m;
}
function periodoAds() { const r = [...S.ads.values()].filter(x => x && x.inicio); if (!r.length) return ''; const ini = r.map(x => x.inicio).sort()[0], fim = r.map(x => x.fim).sort().reverse()[0]; return dataBR(ini) + ' a ' + dataBR(fim); }
function resumoLoja(mes) { const d = S.resumoMes.get('shopee-' + mes); return d && (d.pago || d.feito) ? d : null; }
function renderHero() {
  const r = resumo();
  const onde = S.loja === 'todas' ? '' : ' na ' + LOJA[S.loja];
  $('#h-rot').textContent = `Lucro${onde} em ${nomeMes(S.mes)}`;
  const v = $('#h-val');
  const rs = S.mes !== 'todos' && S.loja !== 'ml' ? resumoLoja(S.mes) : null;
  if (!r.n && !r.desp && !r.ads) {
    v.textContent = brl(0); v.classList.remove('neg');
    if (!(S.lido || S.semDb)) $('#h-sub').textContent = 'Carregando os dados salvos…';
    else if (rs && rs.pago) $('#h-sub').textContent = `Sem o relatório de pedidos deste mês, então ainda não dá para calcular o lucro. Pelo resumo da Shopee, foram ${brl(rs.pago.vendas)} em ${int(rs.pago.pedidos)} pedidos pagos.`;
    else $('#h-sub').textContent = 'Nenhum pedido neste período ainda. Solte o relatório de pedidos da loja no quadro abaixo.';
  } else {
    v.textContent = brl(r.lucro); v.classList.toggle('neg', r.lucro < 0);
    const m = r.fat ? Math.round(r.lucro / r.fat * 100) : 0;
    if (!r.n) $('#h-sub').textContent = `Sem o relatório de pedidos deste mês, então aqui só aparecem os gastos (${[r.ads ? 'anúncios ' + brl(r.ads) : '', r.desp ? 'despesas ' + brl(r.desp) : ''].filter(Boolean).join(', ')}).` + (rs && rs.pago ? ` Pelo resumo da Shopee, foram ${brl(rs.pago.vendas)} em ${int(rs.pago.pedidos)} pedidos pagos.` : '');
    else $('#h-sub').textContent = `${r.n} ${r.n === 1 ? 'pedido' : 'pedidos'}, ${brl(r.fat)} faturados. Sobram ${m}% do faturamento.` + (r.estimados ? ` ${r.estimados} com valor recebido estimado pela Shopee.` : '');
  }
  // quadros do mês
  const k = [];
  if (S.mes !== 'todos' && S.mes !== 'sem-data') {
    const ant = mesAnt(S.mes), ra = resumo(S.loja, ant);
    if (r.n) {
      k.push(`<div class="kpi"><span>Faturado</span><b>${brl(r.fat)}</b>${ra.n ? delta(r.fat, ra.fat) + `<small>vs ${esc(nomeMesCurto(ant).toLowerCase())}</small>` : '<small>sem pedidos no mês anterior</small>'}</div>`);
      k.push(`<div class="kpi"><span>Ticket médio</span><b>${brl(r.fat / r.n)}</b>${ra.n ? delta(r.fat / r.n, ra.fat / ra.n) : ''}<small>por pedido</small></div>`);
      k.push(`<div class="kpi"><span>Cancelados</span><b>${pctTxt(r.canc, r.n + r.canc)}</b><small>${int(r.canc)} de ${int(r.n + r.canc)} pedidos</small></div>`);
    } else if (rs && rs.pago) {
      const ra2 = resumoLoja(ant);
      k.push(`<div class="kpi"><span>Vendas pagas na Shopee</span><b>${brl(rs.pago.vendas)}</b>${ra2 && ra2.pago ? delta(rs.pago.vendas, ra2.pago.vendas) + `<small>vs ${esc(nomeMesCurto(ant).toLowerCase())}</small>` : '<small>pelo resumo mensal</small>'}</div>`);
      k.push(`<div class="kpi"><span>Pedidos pagos</span><b>${int(rs.pago.pedidos)}</b><small>${rs.pago.pedidos ? brl(rs.pago.vendas / rs.pago.pedidos) + ' por pedido' : ''}</small></div>`);
      if (rs.feito) k.push(`<div class="kpi"><span>Cancelados</span><b>${pctTxt(rs.feito.cancelados, rs.feito.pedidos)}</b><small>${int(rs.feito.cancelados)} de ${int(rs.feito.pedidos)} pedidos</small></div>`);
    }
    k.push(r.ads
      ? `<div class="kpi"><span>Anúncios</span><b>${brl(r.ads)}</b><small>${(() => { const fs = r.adsRel && S.loja === 'todas' ? resumo('shopee').fat : r.fat; return fs ? pctTxt(r.ads, fs) + (r.adsRel && S.loja === 'todas' ? ' do faturado na Shopee' : ' do faturado') : (r.adsRel ? 'do relatório de anúncios' : 'lançados em Despesas'); })()}</small></div>`
      : `<div class="kpi vazio"><span>Anúncios</span><b>R$ 0</b><small><button class="link" data-ir="despesas">Lançar gasto</button></small></div>`);
  }
  $('#kpis').innerHTML = k.join('');
  const av = [];
  if (r.faltam) av.push(`<p class="aviso">${r.faltam} ${r.faltam === 1 ? 'pedido está' : 'pedidos estão'} sem custo de peça, então o lucro aparece maior do que é. <button data-ir="custos">Preencher custos</button></p>`);
  if (r.adsRel) av.push(`<p class="nota">Os anúncios da Shopee vêm do relatório de ${esc(periodoAds())}. Como ele traz o total do período, dividi o gasto de cada campanha por dia para chegar no valor de cada mês.</p>`);
  if (S.semDb) av.push('<p class="aviso">Não consegui abrir o armazenamento do painel. O que você soltar agora some quando fechar a página.</p>');
  $('#h-aviso').innerHTML = av.join('');
  const f = r.fat || 1, cinza = 'rgba(255,255,255,.35)';
  let acum = r.fat;
  const passos = [['Taxas, frete e devoluções', r.taxas], ['Custo das peças', r.custo], ['Anúncios', r.ads], ['Outras despesas', r.desp]];
  const linhas = [`<li><span class="t">Faturamento</span><span class="barra"><i style="left:0;width:${r.fat ? 100 : 0}%;background:var(--sky)"></i></span><span class="v">${brl(r.fat)}</span></li>`];
  for (const [t, val] of passos) {
    acum -= val;
    linhas.push(`<li><span class="t">${t}</span><span class="barra"><i style="left:${pct(acum, f)}%;width:${r.fat ? pct(val, f) : 0}%;background:${t === 'Anúncios' ? 'var(--ads)' : cinza}"></i></span><span class="v">${val ? '−' + brl(val) : brl(0)}</span></li>`);
  }
  linhas.push(`<li><span class="t"><b>Lucro</b></span><span class="barra"><i style="left:0;width:${r.fat ? pct(Math.max(0, r.lucro), f) : 0}%;background:var(--pink)"></i></span><span class="v${r.lucro < 0 ? ' neg' : ''}"><b>${brl(r.lucro)}</b></span></li>`);
  $('#cascata').innerHTML = linhas.join('');
  if (S.loja !== 'todas') { $('#lojas').innerHTML = ''; return; }
  $('#lojas').innerHTML = ['shopee', 'ml'].map(l => {
    const q = resumo(l); const tot = q.fat || 1;
    if (!q.n) return `<div class="loja"><h3><span class="dot d-${l}"></span>${LOJA[l]}</h3><p>Sem pedidos neste período.</p>${q.ads ? `<p>Anúncios no período: ${brl(q.ads)}</p>` : ''}<p class="fraco">Solte o ${l === 'ml' ? 'relatório de vendas do Mercado Livre' : 'relatório de pedidos da Shopee'} para ver o lucro desta loja.</p></div>`;
    const seg = [[q.taxas, 'rgba(255,255,255,.3)'], [q.custo, 'var(--sky)'], [q.ads, 'var(--ads)'], [q.desp, '#5a7fa6'], [Math.max(0, q.lucro), 'var(--pink)']];
    return `<div class="loja"><h3><span class="dot d-${l}"></span>${LOJA[l]}</h3>
      <div class="n${q.lucro < 0 ? ' neg' : ''}">${brl(q.lucro)}</div>
      <p>${q.n} ${q.n === 1 ? 'pedido' : 'pedidos'} · recebido ${brl(q.liq)}</p>
      <div class="pilha">${seg.filter(x => x[0] > 0).map(([v, c]) => `<i style="width:${pct(v, tot)}%;background:${c}"></i>`).join('')}</div>
      <div class="leg"><span style="--c:rgba(255,255,255,.3)">taxas</span><span style="--c:var(--sky)">peças</span><span style="--c:var(--ads)">anúncios</span><span style="--c:#5a7fa6">despesas</span><span style="--c:var(--pink)">lucro</span></div></div>`;
  }).join('');
}

// ---------- abas ----------
function itensTexto(o) {
  if (!o.itens || !o.itens.length) return '<span class="fraco">Sem produtos neste relatório</span>';
  return o.itens.map(it => `${esc((it.nome || it.sku || 'Produto').slice(0, 46))}${it.variacao ? ' <span class="fraco">' + esc(it.variacao) + '</span>' : ''} ×${esc(it.qtd)}`).join('<br>');
}
function abaPedidos() {
  let ps = pedidosVis().sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.id.localeCompare(a.id));
  const q = P.norm(S.busca);
  if (q) ps = ps.filter(o => P.norm(o.id + ' ' + (o.itens || []).map(i => i.nome + ' ' + i.variacao + ' ' + i.sku).join(' ')).includes(q));
  const linhas = ps.slice(0, S.lim).map(o => {
    const c = conta(o);
    if (o.cancelado) return `<tr class="canc"><td>${dataBR(o.data)}</td><td><span class="dot d-${o.loja}"></span>${esc(o.id)}</td><td>${itensTexto(o)}</td><td class="r">Cancelado</td><td class="r"></td><td class="r"></td><td class="r"></td></tr>`;
    return `<tr><td>${dataBR(o.data)}</td><td><span class="dot d-${o.loja}"></span>${esc(o.id)}${o.devolucao ? '<br><span class="falta">' + esc(o.devolucao) + '</span>' : ''}</td><td>${itensTexto(o)}</td>
      <td class="r">${brl(c.bruto)}</td><td class="r">${brl(c.liq)}${o.exato ? '' : '<br><span class="fraco">estimado</span>'}</td>
      <td class="r">${c.falta ? '<span class="falta">falta custo</span>' + (c.custo ? '<br>' + brl(c.custo) : '') : brl(c.custo)}</td>
      <td class="r${c.lucro < 0 ? ' neg' : ''}">${brl(c.lucro)}</td></tr>`;
  }).join('');
  const apagar = S.mes !== 'todos' ? ['shopee', 'ml'].filter(l => [...S.pedidos.values()].some(o => o.loja === l && mesDe(o) === S.mes) && (S.loja === 'todas' || S.loja === l)) : [];
  return `<div class="barra-acoes"><input type="search" id="busca" placeholder="Buscar pedido ou produto" value="${esc(S.busca)}" aria-label="Buscar pedido ou produto">
    <span class="fraco">${ps.length} ${ps.length === 1 ? 'pedido' : 'pedidos'}</span></div>
    ${ps.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Data</th><th>Pedido</th><th>Produtos</th><th class="r">Faturado</th><th class="r">Recebido</th><th class="r">Custo peças</th><th class="r">Lucro</th></tr></thead><tbody>${linhas}</tbody></table></div>` : `<p class="nota">Nenhum pedido ${S.mes === 'todos' ? 'ainda' : 'em ' + esc(nomeMes(S.mes))}. Solte o relatório de pedidos da Shopee (o arquivo começa com <b>Order</b>) ou o relatório de vendas do Mercado Livre no quadro acima. A aba Como baixar mostra onde achar cada um.</p>`}
    ${ps.length > S.lim ? '<button class="mais" id="mais">Mostrar mais</button>' : ''}
    ${apagar.map(l => S.apagar === l
      ? `<p class="aviso">Apagar todos os pedidos da ${LOJA[l]} de ${esc(nomeMes(S.mes))} deste painel? Os relatórios originais não são afetados. <button class="perigo" data-apagar-sim="${l}">Apagar</button><button data-apagar-nao>Cancelar</button></p>`
      : `<button class="perigo mais" data-apagar="${l}">Apagar pedidos da ${LOJA[l]} de ${esc(nomeMes(S.mes))}</button> `).join('')}`;
}
function abaCustos() {
  const T = tabela();
  const pecas = Object.entries(tabela()).flatMap(([m, t]) => Object.keys(t).map(L => `<label>${P.ROTULO[m]} ${L}<input type="number" step="0.01" min="0" data-peca="${m}:${L}" value="${(T[m] && T[m][L] != null ? T[m][L] : t[L])}"></label>`)).join('');
  let base = pedidosVis();
  if (!base.length) base = [...S.pedidos.values()];
  const prod = new Map();
  for (const o of base) for (const it of o.itens || []) {
    const k = P.chave(o.loja, it), h = hash(k);
    const p = prod.get(h) || { h, k, loja: o.loja, it, qtd: 0 };
    if (!o.cancelado) p.qtd += it.qtd || 0;
    prod.set(h, p);
  }
  const lista = [...prod.values()].sort((a, b) => b.qtd - a.qtd);
  const linhas = lista.map(p => {
    const c = custoItem(p.loja, p.it), s = P.sugerir(p.it, T), meu = S.custos.get(p.h);
    const val = meu && typeof meu.custo === 'number' ? meu.custo : (s ? s.custo : '');
    const origem = meu && typeof meu.custo === 'number' ? `Você definiu${s ? ' · <button data-limpar="' + p.h + '">Usar sugestão (' + brl(s.custo) + ')</button>' : ''}` : s ? 'Sugerido: ' + esc(s.texto) : '<span class="falta">Falta o custo</span>';
    return `<tr><td><span class="dot d-${p.loja}"></span>${esc((p.it.nome || p.it.sku || 'Produto').slice(0, 60))}${p.it.variacao ? '<br><span class="fraco">' + esc(p.it.variacao) + '</span>' : ''}</td>
      <td class="r">${p.qtd}</td><td><input type="number" step="0.01" min="0" data-custo="${p.h}" value="${esc(val)}" aria-label="Custo por unidade vendida"></td><td class="fraco">${origem}</td></tr>`;
  }).join('');
  return `<div class="nota">O custo de cada produto é sugerido a partir do custo por peça abaixo, que você define aqui. Mudar o custo por peça atualiza todas as sugestões; mudar um produto vale só para ele.</div>
    <h2>Custo por peça</h2><div class="pecas">${pecas}</div>
    <h2>Custo por produto vendido</h2>
    ${lista.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Produto</th><th class="r">Vendidos</th><th>Custo por unidade (R$)</th><th>De onde vem</th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<p class="fraco">Os produtos aparecem aqui depois que você soltar um relatório.</p>'}`;
}
function abaDespesas() {
  const ds = despesasVis().sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const temFiler = ds.some(d => d.origem === 'Expense filer');
  const linhas = ds.map(d => `<tr><td><input type="checkbox" data-conta="${esc(d.id)}"${d.conta ? ' checked' : ''} aria-label="Conta no lucro"></td><td>${dataBR(d.data)}</td><td>${esc(d.descricao)}${d.origem ? '<br><span class="fraco">' + esc(d.origem) + '</span>' : ''}</td><td>${esc(CAT[catDe(d)])}<br><span class="fraco">${esc(LOJA[d.loja] || 'Geral')}</span></td><td class="r">${brl(Number(d.valor) || 0)}</td><td><button data-del="${esc(d.id)}" aria-label="Remover despesa">Remover</button></td></tr>`).join('');
  const hoje = new Date(); const hojeStr = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0') + '-' + String(hoje.getDate()).padStart(2, '0');
  return `${temFiler ? '<div class="nota">As despesas marcadas "Expense filer" são os recibos de dezembro que achei no seu e-mail. Muitas parecem pessoais, então começam desmarcadas: marque só as que são da loja.</div>' : ''}
    <form class="form" id="f-desp">
      <input type="date" id="d-data" value="${hojeStr}" aria-label="Data" required>
      <input type="text" id="d-desc" placeholder="Descrição (ex.: embalagens, anúncios)" aria-label="Descrição" required>
      <input type="number" id="d-val" step="0.01" min="0" placeholder="Valor" aria-label="Valor" required>
      <select id="d-cat" aria-label="Tipo">${Object.entries(CAT).map(([k, t]) => `<option value="${k}"${k === 'outros' ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <select id="d-loja" aria-label="Loja"><option value="geral">Geral (as duas)</option><option value="shopee">Shopee</option><option value="ml">Mercado Livre</option></select>
      <button class="pri" type="submit">Adicionar</button>
    </form>
    <p class="fraco">Despesas do tipo Anúncios aparecem separadas no lucro. ${S.ads.size ? 'O gasto de anúncios da Shopee já vem do relatório que você soltou, então não lance o mesmo gasto aqui.' : 'Se soltar o relatório de anúncios da Shopee, o gasto entra sozinho e você não precisa lançar aqui.'}</p>
    ${S.loja !== 'todas' ? '<p class="fraco">Despesas gerais só entram na visão "Ambas".</p>' : ''}
    ${ds.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Conta</th><th>Data</th><th>Descrição</th><th>Tipo e loja</th><th class="r">Valor</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<p class="fraco">Nenhuma despesa neste período.</p>'}`;
}
// ---------- resumo mensal (estatísticas da loja Shopee) ----------
function grafico(lista, chave) {
  const W = 640, H = 200, pe = 34, pb = 26, pt = 18;
  const max = Math.max(1, ...lista.map(d => d[chave].vendas));
  const passo = (W - pe) / Math.max(lista.length, 1), bw = Math.min(36, passo * 0.6);
  const topo = Math.pow(10, Math.floor(Math.log10(max))); const tmax = Math.ceil(max / topo) * topo;
  const y = v => pt + (H - pt - pb) * (1 - v / tmax);
  const grade = [0, tmax / 2, tmax].map(v => `<line x1="${pe}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${pe - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v >= 1000 ? (v / 1000).toLocaleString('pt-BR') + ' mil' : v}</text>`).join('');
  const barras = lista.map((d, i) => {
    const v = d[chave].vendas, x = pe + passo * i + (passo - bw) / 2, h = Math.max(0, y(0) - y(v));
    const r = Math.min(4, h / 2);
    const path = h > 0 ? `M${x},${y(0)} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + bw - r} Q${x + bw},${y(v)} ${x + bw},${y(v) + r} V${y(0)} Z` : '';
    return `<g class="bar"><rect x="${pe + passo * i}" y="${pt}" width="${passo}" height="${H - pt - pb}" fill="transparent"/>${path ? `<path d="${path}"/>` : ''}
      <text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="ax">${esc(nomeMesCurto(d.mes).slice(0, 3))}</text>
      <title>${esc(nomeMesCurto(d.mes))}: ${brl(v)} em ${int(d[chave].pedidos)} pedidos</title></g>`;
  }).join('');
  return `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vendas por mês">${grade}${barras}</svg>`;
}
function abaResumo() {
  const todos = [...S.resumoMes.values()].filter(d => d && d.mes).sort((a, b) => a.mes.localeCompare(b.mes));
  if (!todos.length) return `<p class="nota">Aqui aparece o resumo de cada mês da Shopee: vendas, pedidos, visitantes, conversão, cancelados e devolvidos. Para ver, solte no quadro acima o arquivo de estatísticas da loja que a Shopee gera (o nome do arquivo tem <b>shop-stats</b>).</p>`;
  const anos = [...new Set(todos.map(d => d.mes.slice(0, 4)))].sort().reverse();
  if (!S.anoRes || !anos.includes(S.anoRes)) S.anoRes = anos[0];
  const V = S.visao;
  const lista = todos.filter(d => d.mes.startsWith(S.anoRes) && d[V]);
  const T = { vendas: 0, semDesc: 0, pedidos: 0, cliques: 0, visitantes: 0, cancelados: 0, vendasCanc: 0, devolvidos: 0, vendasDev: 0 };
  let antes = null;
  const linhas = lista.map(d => {
    const a = d[V]; for (const k in T) T[k] += a[k] || 0;
    const f = d.feito || a, pg = d.pago || a;
    const dl = antes ? delta(a.vendas, antes.vendas) : ''; antes = a;
    return `<tr><td><b>${esc(nomeMesCurto(d.mes))}</b></td>
      <td class="r">${brl(a.vendas)}${dl ? '<br>' + dl : ''}</td>
      <td class="r">${int(a.pedidos)}</td><td class="r">${a.pedidos ? brl(a.vendas / a.pedidos) : '-'}</td>
      <td class="r">${int(a.visitantes)}</td><td class="r">${pctTxt(a.pedidos, a.cliques, 2)}</td>
      <td class="r">${pctTxt(f.cancelados, f.pedidos)}<br><span class="fraco">${int(f.cancelados)} · ${brl(f.vendasCanc)}</span></td>
      <td class="r">${pctTxt(pg.devolvidos, pg.pedidos)}<br><span class="fraco">${int(pg.devolvidos)} · ${brl(pg.vendasDev)}</span></td></tr>`;
  }).join('');
  const TF = { c: 0, p: 0 }, TP = { d: 0, p: 0, vd: 0 }, TFv = { v: 0 };
  for (const d of lista) { const f = d.feito || d[V], pg = d.pago || d[V]; TF.c += f.cancelados; TF.p += f.pedidos; TFv.v += f.vendasCanc; TP.d += pg.devolvidos; TP.p += pg.pedidos; TP.vd += pg.vendasDev; }
  const total = `<tr class="total"><td><b>Total de ${esc(S.anoRes)}</b></td><td class="r"><b>${brl(T.vendas)}</b></td><td class="r"><b>${int(T.pedidos)}</b></td>
    <td class="r">${T.pedidos ? brl(T.vendas / T.pedidos) : '-'}</td><td class="r">${int(T.visitantes)}</td><td class="r">${pctTxt(T.pedidos, T.cliques, 2)}</td>
    <td class="r">${pctTxt(TF.c, TF.p)}<br><span class="fraco">${int(TF.c)} · ${brl(TFv.v)}</span></td>
    <td class="r">${pctTxt(TP.d, TP.p)}<br><span class="fraco">${int(TP.d)} · ${brl(TP.vd)}</span></td></tr>`;
  const comVenda = lista.filter(d => d[V].vendas > 0);
  const melhor = comVenda.slice().sort((a, b) => b[V].vendas - a[V].vendas)[0];
  const ult = comVenda[comVenda.length - 1], pen = comVenda[comVenda.length - 2];
  const kp = [
    `<div class="kpi"><span>Vendas no ano</span><b>${brl(T.vendas)}</b><small>${int(T.pedidos)} pedidos</small></div>`,
    melhor ? `<div class="kpi"><span>Melhor mês</span><b>${esc(nomeMesCurto(melhor.mes))}</b><small>${brl(melhor[V].vendas)}</small></div>` : '',
    comVenda.length ? `<div class="kpi"><span>Média por mês com venda</span><b>${brl(T.vendas / comVenda.length)}</b><small>${comVenda.length} meses</small></div>` : '',
    ult ? `<div class="kpi"><span>${esc(nomeMesCurto(ult.mes))}</span><b>${brl(ult[V].vendas)}</b>${pen ? delta(ult[V].vendas, pen[V].vendas) + `<small>vs ${esc(nomeMesCurto(pen.mes).toLowerCase())}</small>` : ''}</div>` : ''
  ].join('');
  const chip = (v, t) => `<button data-visao="${v}" aria-pressed="${V === v}">${t}</button>`;
  return `${S.loja === 'ml' ? '<p class="nota">Este resumo por enquanto é só da Shopee.</p>' : ''}
    <div class="barra-acoes"><div class="chips" role="group" aria-label="Quais pedidos">${chip('pago', 'Pagos')}${chip('feito', 'Feitos')}</div>
    ${anos.length > 1 ? `<label class="oculto" for="ano-res">Ano</label><select id="ano-res">${anos.map(a => `<option${a === S.anoRes ? ' selected' : ''}>${a}</option>`).join('')}</select>` : ''}
    <span class="fraco">${V === 'pago' ? 'Pedidos que o cliente pagou.' : 'Todos os pedidos feitos, pagos ou não.'}</span></div>
    <div class="kpis">${kp}</div>
    ${lista.length ? `<h3 class="sub3">Vendas por mês</h3>${grafico(lista, V)}
    <div class="scroll"><table class="stack resumo"><thead><tr><th>Mês</th><th class="r">Vendas</th><th class="r">Pedidos</th><th class="r">Por pedido</th><th class="r">Visitantes</th><th class="r">Conversão</th><th class="r">Cancelados</th><th class="r">Devolvidos</th></tr></thead><tbody>${linhas}${total}</tbody></table></div>` : '<p class="fraco">Sem dados deste ano.</p>'}
    <p class="fraco">São os números que a própria Shopee mostra, antes de taxas e frete, então ficam separados do lucro lá em cima. A seta compara com o mês anterior. Cancelados contam sobre todos os pedidos feitos, e devolvidos sobre os pagos. No total, os visitantes são a soma dos meses, e a Shopee conta uma vez só quem voltou em outro mês, por isso o número dela é menor.</p>`;
}
function abaAds() {
  const rels = [...S.ads.values()].filter(x => x && x.campanhas).sort((a, b) => (b.fim || '').localeCompare(a.fim || ''));
  if (!rels.length) return `<p class="nota">Aqui aparece quanto você gastou com anúncios, quanto eles venderam e quanto rende cada real investido. Solte no quadro acima o relatório de anúncios da Shopee (Dados Gerais de Anúncios, em CSV). O gasto entra no lucro automaticamente.</p>`;
  const am = adsPorMes();
  return rels.map(rel => {
    const cs = (rel.campanhas || []).slice().sort((a, b) => b.despesas - a.despesas);
    const T = cs.reduce((t, c) => { for (const k of ['impressoes', 'cliques', 'conversoes', 'itens', 'gmv', 'despesas']) t[k] += c[k] || 0; return t; }, { impressoes: 0, cliques: 0, conversoes: 0, itens: 0, gmv: 0, despesas: 0 });
    const roas = x => x.despesas ? (x.gmv / x.despesas).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '-';
    const meses = [...am.entries()].filter(([m]) => m >= rel.inicio.slice(0, 7) && m <= rel.fim.slice(0, 7)).sort();
    const maxD = Math.max(1, ...cs.map(c => c.despesas));
    return `<h3 class="sub3">Shopee · ${esc(dataBR(rel.inicio))} a ${esc(dataBR(rel.fim))}</h3>
    <div class="kpis">
      <div class="kpi"><span>Gasto</span><b>${brl(T.despesas)}</b><small>${int(T.cliques)} cliques · ${T.cliques ? brl(T.despesas / T.cliques) : '-'} por clique</small></div>
      <div class="kpi"><span>Vendas dos anúncios</span><b>${brl(T.gmv)}</b><small>${int(T.itens)} itens vendidos</small></div>
      <div class="kpi"><span>Retorno</span><b>${roas(T)}×</b><small>cada R$ 1 gasto trouxe ${T.despesas ? brl(T.gmv / T.despesas) : '-'} em vendas</small></div>
      <div class="kpi"><span>Custo sobre a venda</span><b>${pctTxt(T.despesas, T.gmv)}</b><small>do que os anúncios venderam</small></div>
    </div>
    <div class="scroll"><table class="stack"><thead><tr><th>Campanha</th><th class="r">Gasto</th><th class="r">Vendas</th><th class="r">Retorno</th><th class="r">Custo/venda</th><th class="r">Cliques</th><th class="r">Itens</th></tr></thead><tbody>
    ${cs.map(c => `<tr><td>${esc(c.nome.length > 70 ? c.nome.slice(0, 68) + '…' : c.nome)}<br><span class="fraco">${esc(c.status || '')}${c.inicio ? ' · desde ' + esc(dataBR(c.inicio)) : ''}</span></td>
      <td class="r"><span class="vbar ads" style="--w:${(c.despesas / maxD * 100).toFixed(1)}%"></span>${brl(c.despesas)}</td><td class="r">${brl(c.gmv)}</td><td class="r">${roas(c)}×</td><td class="r">${pctTxt(c.despesas, c.gmv)}</td><td class="r">${int(c.cliques)}</td><td class="r">${int(c.itens)}</td></tr>`).join('')}
    <tr class="total"><td><b>Total</b></td><td class="r"><b>${brl(T.despesas)}</b></td><td class="r"><b>${brl(T.gmv)}</b></td><td class="r">${roas(T)}×</td><td class="r">${pctTxt(T.despesas, T.gmv)}</td><td class="r">${int(T.cliques)}</td><td class="r">${int(T.itens)}</td></tr>
    </tbody></table></div>
    ${meses.length ? `<p class="fraco">Gasto que entra no lucro de cada mês (dividido por dia): ${meses.map(([m, v]) => `${esc(nomeMesCurto(m))} ${brl(v)}`).join(' · ')}.</p>` : ''}
    <p class="fraco">"Vendas" é o que a Shopee atribui aos anúncios, antes de taxas e do custo das peças. Se o custo sobre a venda passar da margem que sobra nos seus pedidos, a campanha está dando prejuízo.</p>`;
  }).join('');
}
function renderAba() {
  document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === S.aba));
  $('#guia').classList.toggle('oculto', S.aba !== 'guia');
  const el = $('#aba');
  if (S.aba === 'guia') { el.innerHTML = ''; return; }
  if (el.contains(document.activeElement) && document.activeElement.matches('input,select')) { S.pendente = true; return; }
  el.innerHTML = S.aba === 'pedidos' ? abaPedidos() : S.aba === 'resumo' ? abaResumo() : S.aba === 'ads' ? abaAds() : S.aba === 'custos' ? abaCustos() : abaDespesas();
}
function renderLog() {
  $('#log-salvo').innerHTML = S.arquivos.length ? S.arquivos.slice(0, 6).map(a => `<li><span class="dot d-${a.loja === 'ml' ? 'ml' : 'shopee'}"></span><b>${esc(a.tipo)}</b> · ${a.meses ? esc(a.meses) + ' meses' : a.campanhas ? esc(a.campanhas) + ' campanhas' : esc(a.pedidos) + ' pedidos'}<br>${esc(a.nome)} · ${esc(new Date(a.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}</li>`).join('') : '<li>Nenhum ainda.</li>';
}
function renderFontes() {
  const ped = l => [...S.pedidos.values()].filter(o => o.loja === l);
  const mesesDe = arr => { const ms = [...new Set(arr)].filter(m => m && m !== 'sem-data').sort(); return ms.length ? (ms.length === 1 ? nomeMes(ms[0]) : nomeMesCurto(ms[0]).toLowerCase() + ' a ' + nomeMes(ms[ms.length - 1])) : ''; };
  const sh = ped('shopee'), ml = ped('ml'), ex = sh.filter(o => o.exato).length, res = [...S.resumoMes.values()].filter(d => d && d.mes);
  const item = (ok, nome, txt) => `<li class="${ok ? 'tem' : ''}"><span class="mk" aria-hidden="true">${ok ? '✓' : '○'}</span><div><b>${nome}</b><br><span class="fraco">${txt}</span></div></li>`;
  $('#fontes').innerHTML = [
    item(sh.length, 'Pedidos da Shopee', sh.length ? `${int(sh.length)} pedidos, ${esc(mesesDe(sh.map(mesDe)))}` : 'Falta: dá o lucro por pedido e o custo das peças'),
    item(ex, 'Valor exato liberado da Shopee', ex ? `${int(ex)} pedidos com o valor real` : 'Opcional: Minha renda ou extrato, troca o valor estimado pelo real'),
    item(res.length, 'Estatísticas da loja Shopee', res.length ? `${res.length} meses, ${esc(mesesDe(res.map(d => d.mes)))}` : 'Falta: dá o resumo mensal, visitantes e conversão'),
    item(S.ads.size, 'Anúncios da Shopee', S.ads.size ? esc(periodoAds()) : 'Falta: dá o gasto, o retorno de cada campanha e desconta do lucro'),
    item(ml.length, 'Vendas do Mercado Livre', ml.length ? `${int(ml.length)} pedidos, ${esc(mesesDe(ml.map(mesDe)))}` : 'Falta: dá o lucro da loja do Mercado Livre')
  ].join('');
}
function render() { renderMes(); renderHero(); renderAba(); renderLog(); renderFontes(); }

// ---------- importar ----------
function mesclar(a, n) {
  if (!a) return n;
  const o = { ...a, itens: a.itens || [] };
  if (n.fonte === 'pedidos' || n.fonte === 'vendas') {
    Object.assign(o, { data: n.data || a.data, status: n.status, cancelado: n.cancelado, bruto: n.bruto, itens: n.itens, devolucao: n.devolucao || a.devolucao || '', fonte: n.fonte });
    if (!a.exato || n.exato) { o.liquido = n.liquido; o.exato = n.exato; }
  } else {
    o.liquido = n.liquido; o.exato = true;
    if (!o.bruto) o.bruto = n.bruto;
    if (!o.itens.length) o.itens = n.itens;
    if (!o.data) o.data = n.data;
  }
  return o;
}
async function salvarMes(loja, mes) {
  const lista = [...S.pedidos.values()].filter(o => o.loja === loja && mesDe(o) === mes).sort((a, b) => a.id.localeCompare(b.id));
  const partes = [];
  for (let i = 0; i < lista.length; i += 250) partes.push(lista.slice(i, i + 250));
  for (let k = 0; k < partes.length; k++) await S.db.doc(`pedidos/${loja}-${mes}-${k}`).set({ loja, mes, parte: k, lista: partes[k] });
  for (const [id, d] of S.docsPed) if (d.loja === loja && d.mes === mes && d.parte >= partes.length) await S.db.doc('pedidos/' + id).delete();
}
function logSessao(html, cls) { const li = document.createElement('li'); li.className = cls || ''; li.innerHTML = html; $('#log-sessao').prepend(li); }
async function importar(files) {
  if (!window.XLSX) { logSessao('O leitor de planilhas ainda está carregando. Tente de novo em alguns segundos.', 'erro'); return; }
  if (S.db && !S.lido) { logSessao('Ainda estou carregando os dados salvos. Tente de novo em alguns segundos.', 'erro'); return; }
  for (const f of files) {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true, raw: /\.(csv|txt)$/i.test(f.name) });
      const sheets = wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }));
      const res = P.ler(sheets);
      if (res.erro) { logSessao(`<b>${esc(f.name)}</b>: ${esc(res.erro)}`, 'erro'); continue; }
      if (res.ads) {
        const a = res.ads, id = `shopee-${a.inicio}-${a.fim}`;
        const sobre = [...S.ads.entries()].filter(([k, x]) => k !== id && x && x.inicio <= a.fim && x.fim >= a.inicio).map(([k]) => k);
        for (const k of sobre) { S.ads.delete(k); if (S.db) await S.db.doc('ads/' + k).delete(); }
        const d = { ...a, arquivo: f.name }; S.ads.set(id, d);
        if (S.db) {
          await S.db.doc('ads/' + id).set(d);
          await S.db.collection('arquivos').add({ nome: f.name, tipo: res.tipo, loja: 'shopee', pedidos: 0, campanhas: a.campanhas.length, quando: new Date().toISOString() });
        }
        S.aba = 'ads';
        const gasto = a.campanhas.reduce((t, c) => t + c.despesas, 0);
        logSessao(`<span class="ok">Lido</span> <b>${esc(f.name)}</b>: ${a.campanhas.length} campanhas, ${brl(gasto)} gastos de ${esc(dataBR(a.inicio))} a ${esc(dataBR(a.fim))}.${sobre.length ? ' Substituí o relatório de anúncios anterior que cobria as mesmas datas.' : ''} Veja na aba Anúncios.`, '');
        render(); const ab = $('.abas'); if (ab.scrollIntoView) ab.scrollIntoView({ behavior: 'smooth' });
        continue;
      }
      if (res.resumo) {
        for (const m of res.meses) {
          const id = res.loja + '-' + m, a = S.resumoMes.get(id) || {};
          const d = { loja: res.loja, mes: m, feito: res.resumo.feito[m] || a.feito || null, pago: res.resumo.pago[m] || a.pago || null, arquivo: f.name };
          S.resumoMes.set(id, d);
          if (S.db) await S.db.doc('resumo/' + id).set(d);
        }
        if (S.db) await S.db.collection('arquivos').add({ nome: f.name, tipo: res.tipo, loja: res.loja, pedidos: 0, meses: res.meses.length, quando: new Date().toISOString() });
        S.anoRes = res.meses[res.meses.length - 1].slice(0, 4); S.aba = 'resumo';
        logSessao(`<span class="ok">Lido</span> <b>${esc(f.name)}</b>: resumo de ${res.meses.length} meses da Shopee. Veja na aba Resumo mensal.`, '');
        render(); const ab = $('.abas'); if (ab.scrollIntoView) ab.scrollIntoView({ behavior: 'smooth' });
        continue;
      }
      const tocados = new Set(); let novos = 0;
      for (const p of res.pedidos) {
        const k = p.loja + ':' + p.id, a = S.pedidos.get(k);
        if (!a) novos++; else tocados.add(a.loja + '|' + mesDe(a));
        const m = mesclar(a, p); S.pedidos.set(k, m); tocados.add(m.loja + '|' + mesDe(m));
      }
      if (S.db) {
        for (const t of tocados) { const [l, m] = t.split('|'); await salvarMes(l, m); }
        await S.db.collection('arquivos').add({ nome: f.name, tipo: res.tipo, loja: res.loja, pedidos: res.pedidos.length, quando: new Date().toISOString() });
      }
      const ms = [...new Set(res.pedidos.map(mesDe))].filter(m => m !== 'sem-data').sort();
      if (ms.length) S.mes = ms[ms.length - 1];
      logSessao(`<span class="ok">Lido</span> <b>${esc(f.name)}</b>: ${esc(res.tipo)}, ${res.pedidos.length} pedidos (${novos} novos).`, '');
      render();
    } catch (e) {
      const msg = e && e.code === 'quota_exceeded' ? 'o espaço do painel acabou. Apague pedidos de meses antigos e tente de novo.' : 'não consegui ler ou salvar este arquivo.';
      logSessao(`<b>${esc(f.name)}</b>: ${msg}`, 'erro');
    }
  }
}

// ---------- eventos ----------
$('#mes').addEventListener('change', e => { S.mes = e.target.value; S.lim = 100; S.apagar = null; render(); });
document.querySelectorAll('[data-loja]').forEach(b => b.addEventListener('click', () => {
  S.loja = b.dataset.loja; document.querySelectorAll('[data-loja]').forEach(x => x.setAttribute('aria-pressed', x === b)); S.apagar = null; render();
}));
document.querySelectorAll('[role=tab]').forEach(b => b.addEventListener('click', () => { S.aba = b.dataset.aba; renderAba(); }));
$('#enviar').addEventListener('click', () => { $('#arq').click(); });
$('#ir-guia').addEventListener('click', e => { e.preventDefault(); S.aba = 'guia'; renderAba(); $('.abas').scrollIntoView({ behavior: 'smooth' }); });
const drop = $('#drop');
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#arq').click(); } });
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('on'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('on'); }));
drop.addEventListener('drop', e => importar([...e.dataTransfer.files]));
$('#arq').addEventListener('change', e => { importar([...e.target.files]); e.target.value = ''; });
$('#kpis').addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (b) { S.aba = b.dataset.ir; renderAba(); $('.abas').scrollIntoView({ behavior: 'smooth' }); } });
$('#h-aviso').addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (b) { S.aba = b.dataset.ir; renderAba(); $('.abas').scrollIntoView({ behavior: 'smooth' }); } });

const aba = $('#aba');
let tBusca;
aba.addEventListener('input', e => {
  if (e.target.id === 'busca') { clearTimeout(tBusca); tBusca = setTimeout(() => { S.busca = e.target.value; S.lim = 100; const pos = e.target.selectionStart; aba.innerHTML = abaPedidos(); const b = $('#busca'); b.focus(); b.setSelectionRange(pos, pos); }, 250); }
});
aba.addEventListener('focusout', () => setTimeout(() => { if (S.pendente && !aba.contains(document.activeElement)) { S.pendente = false; renderAba(); } }, 0));
aba.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'ano-res') { S.anoRes = t.value; renderAba(); return; }
  try {
    if (t.dataset.custo) {
      const h = t.dataset.custo, v = parseFloat(t.value);
      const p = [...S.pedidos.values()].flatMap(o => (o.itens || []).map(it => ({ o, it }))).find(x => hash(P.chave(x.o.loja, x.it)) === h);
      if (!p || !isFinite(v)) return;
      const doc = { chave: P.chave(p.o.loja, p.it), loja: p.o.loja, nome: p.it.nome || '', variacao: p.it.variacao || '', custo: Math.round(v * 100) / 100 };
      S.custos.set(h, doc); renderHero();
      if (S.db) await S.db.doc('custos/' + h).set(doc);
    } else if (t.dataset.peca) {
      const [m, L] = t.dataset.peca.split(':'), v = parseFloat(t.value);
      if (!isFinite(v)) return;
      const T = JSON.parse(JSON.stringify(tabela())); T[m] = T[m] || {}; T[m][L] = Math.round(v * 100) / 100;
      S.pecas = T; renderHero();
      if (S.db) await S.db.doc('config/pecas').set(T);
    } else if (t.dataset.conta) {
      const id = t.dataset.conta, d = S.despesas.get(id); if (!d) return;
      S.despesas.set(id, { ...d, conta: t.checked }); renderHero();
      if (S.db) await S.db.doc('despesas/' + id).update({ conta: t.checked });
    }
  } catch (err) { logSessao('Não consegui salvar essa mudança. Tente de novo.', 'erro'); }
});
aba.addEventListener('submit', async e => {
  if (e.target.id !== 'f-desp') return;
  e.preventDefault();
  const d = { data: $('#d-data').value, descricao: $('#d-desc').value.trim(), valor: Math.round(parseFloat($('#d-val').value) * 100) / 100, loja: $('#d-loja').value, cat: $('#d-cat').value, conta: true, origem: '' };
  if (!d.data || !d.descricao || !isFinite(d.valor)) return;
  try {
    if (S.db) { const ref = S.db.collection('despesas').doc(); S.despesas.set(ref.id, d); await ref.set(d); }
    else S.despesas.set('m' + Date.now(), d);
    S.mes = d.data.slice(0, 7); document.activeElement.blur(); render();
  } catch (err) { logSessao('Não consegui salvar a despesa. Tente de novo.', 'erro'); }
});
aba.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.id === 'mais') { S.lim += 100; renderAba(); }
    else if (b.dataset.visao) { S.visao = b.dataset.visao; renderAba(); }
    else if (b.dataset.limpar) { S.custos.delete(b.dataset.limpar); render(); if (S.db) await S.db.doc('custos/' + b.dataset.limpar).delete(); }
    else if (b.dataset.del) { S.despesas.delete(b.dataset.del); render(); if (S.db) await S.db.doc('despesas/' + b.dataset.del).delete(); }
    else if (b.dataset.apagar) { S.apagar = b.dataset.apagar; renderAba(); }
    else if (b.hasAttribute('data-apagar-nao')) { S.apagar = null; renderAba(); }
    else if (b.dataset.apagarSim) {
      const l = b.dataset.apagarSim, m = S.mes;
      for (const [k, o] of S.pedidos) if (o.loja === l && mesDe(o) === m) S.pedidos.delete(k);
      S.apagar = null; render();
      if (S.db) await salvarMes(l, m);
    }
  } catch (err) { logSessao('Não consegui salvar essa mudança. Tente de novo.', 'erro'); }
});

// ---------- dados salvos ----------
render();
const usar = window.claude && typeof window.claude.use === 'function' ? window.claude.use('db') : Promise.resolve(null);
usar.then(db => {
  if (!db) { S.semDb = true; render(); return; }
  S.db = db;
  const timer = setTimeout(() => { if (!S.lido) $('#h-sub').textContent = 'Ainda não consegui ler os dados salvos. Eles aparecem assim que a conexão responder.'; }, 10000);
  const falhou = () => { clearTimeout(timer); S.lido = true; render(); };
  db.collection('pedidos').onSnapshot(q => {
    S.pedidos = new Map(); S.docsPed = new Map();
    for (const d of q.docs) { const v = d.data() || {}; S.docsPed.set(d.id, { loja: v.loja, mes: v.mes, parte: v.parte || 0 }); for (const o of v.lista || []) S.pedidos.set(o.loja + ':' + o.id, o); }
    if (!q.metadata.fromCache) { clearTimeout(timer); S.lido = true; }
    render();
  }, falhou);
  db.collection('custos').onSnapshot(q => { S.custos = new Map(q.docs.map(d => [d.id, d.data()])); render(); }, () => {});
  db.collection('despesas').onSnapshot(q => { S.despesas = new Map(q.docs.map(d => [d.id, d.data()])); render(); }, () => {});
  db.collection('arquivos').orderBy('quando', 'desc').limit(10).onSnapshot(q => { S.arquivos = q.docs.map(d => d.data()); renderLog(); }, () => {});
  db.collection('ads').onSnapshot(q => { S.ads = new Map(q.docs.map(d => [d.id, d.data()])); render(); }, () => {});
  db.collection('resumo').onSnapshot(q => { S.resumoMes = new Map(q.docs.map(d => [d.id, d.data()])); renderAba(); }, () => {});
  db.doc('config/pecas').onSnapshot(s => { S.pecas = s.exists ? s.data() : null; render(); }, () => {});
}).catch(() => { S.semDb = true; render(); });
}
