// Um Supabase de mentira, em memória, só para os testes locais.
// Imita a parte do cliente que o app usa e aplica a regra "cada conta vê só o que é seu".
export function criarSupabaseFalso() {
  const linhas = [];            // documentos {user_id, colecao, id, dados}
  const assinaturas = new Map();
  const contas = new Map();     // email -> {id, senha}
  let sessao = null;
  const ouvintesAuth = new Set();
  const avisarAuth = ev => { for (const f of ouvintesAuth) f(ev, sessao); };
  const uid = () => (sessao ? sessao.user.id : null);
  const copia = v => JSON.parse(JSON.stringify(v));

  function consulta(tabela) {
    const filtros = []; let ordem = []; let faixa = null; let acao = 'select'; let corpo = null; let campos = '*';
    const linhasDaTabela = () => tabela === 'documentos'
      ? linhas.filter(l => l.user_id === uid())
      : [...assinaturas.values()].filter(a => a.user_id === uid());
    const filtrar = arr => arr.filter(l => filtros.every(([c, v]) => String(l[c]) === String(v)));
    const projetar = l => { if (campos === '*') return copia(l); const o = {}; for (const c of campos.split(',')) o[c] = copia(l[c]); return o; };
    const executar = () => {
      if (!uid()) return { data: null, error: { message: 'permission denied', code: '42501' } };
      if (acao === 'upsert') {
        if (tabela !== 'documentos') return { data: null, error: { message: 'permission denied' } };
        for (const r of [].concat(corpo)) {
          if (r.user_id !== uid()) return { data: null, error: { message: 'new row violates row-level security policy' } };
          if (JSON.stringify(r.dados).length > 2000000) return { data: null, error: { code: '23514', message: 'violates check constraint "documento_tamanho"' } };
          const i = linhas.findIndex(l => l.user_id === r.user_id && l.colecao === r.colecao && l.id === r.id);
          if (i >= 0) linhas[i] = copia(r); else linhas.push(copia(r));
        }
        return { data: null, error: null };
      }
      if (acao === 'delete') {
        const alvo = filtrar(linhasDaTabela());
        for (const l of alvo) linhas.splice(linhas.indexOf(l), 1);
        return { data: null, error: null };
      }
      let arr = filtrar(linhasDaTabela());
      for (const [c] of ordem.slice().reverse()) arr.sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0));
      if (faixa) arr = arr.slice(faixa[0], faixa[1] + 1);
      return { data: arr.map(projetar), error: null };
    };
    const q = {
      select: c => { campos = (c || '*').replace(/\s/g, ''); return q; },
      eq: (c, v) => { filtros.push([c, v]); return q; },
      order: c => { ordem.push([c]); return q; },
      range: (a, b) => { faixa = [a, b]; return q; },
      upsert: r => { acao = 'upsert'; corpo = r; return q; },
      delete: () => { acao = 'delete'; return q; },
      maybeSingle: async () => { const r = executar(); return { data: r.data ? r.data[0] || null : null, error: r.error }; },
      then: (ok, falha) => Promise.resolve(executar()).then(ok, falha),
    };
    return q;
  }

  const supabase = {
    _linhas: linhas,
    from: consulta,
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel: () => {},
    auth: {
      onAuthStateChange(f) { ouvintesAuth.add(f); setTimeout(() => f('INITIAL_SESSION', sessao), 0); return { data: { subscription: { unsubscribe: () => ouvintesAuth.delete(f) } } }; },
      async signUp({ email, password }) {
        if (contas.has(email)) return { data: {}, error: { message: 'User already registered' } };
        const id = 'u-' + (contas.size + 1);
        contas.set(email, { id, senha: password });
        assinaturas.set(id, { user_id: id, plano: 'gratis', status: 'ativa', valido_ate: null });
        return { data: { user: { id, email }, session: null }, error: null };
      },
      async signInWithPassword({ email, password }) {
        const c = contas.get(email);
        if (!c || c.senha !== password) return { data: {}, error: { message: 'Invalid login credentials' } };
        sessao = { user: { id: c.id, email } };
        avisarAuth('SIGNED_IN');
        return { data: { session: sessao }, error: null };
      },
      async signOut() { sessao = null; avisarAuth('SIGNED_OUT'); return { error: null }; },
      async resetPasswordForEmail() { return { data: {}, error: null }; },
      async updateUser() { return { data: {}, error: null }; },
    },
  };
  return supabase;
}
