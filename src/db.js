// Armazenamento do painel no Supabase (Postgres).
// O painel (src/painel/app.js) foi escrito para um banco no estilo "coleção/documento".
// Este arquivo oferece essa mesma interface sobre uma tabela comum do Postgres:
//   documentos (user_id, colecao, id, dados jsonb)
// Cada linha pertence a um usuário, e a segurança por linha (RLS) garante que
// cada conta só lê e grava as próprias linhas.

const TABELA = 'documentos';
const PAGINA = 1000;

export function criarBanco(supabase, userId) {
  const cache = new Map();      // colecao -> Map(id -> dados)
  const carregado = new Map();  // colecao -> Promise
  const ouvintes = new Set();   // { colecao, id?, ordem?, limite?, cb }

  const novoId = () => {
    const a = new Uint8Array(15);
    crypto.getRandomValues(a);
    return Array.from(a, b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  };
  const separar = caminho => {
    const i = caminho.indexOf('/');
    if (i <= 0 || i === caminho.length - 1) throw new Error('Caminho inválido: ' + caminho);
    return [caminho.slice(0, i), caminho.slice(i + 1)];
  };
  const erroDoBanco = e => {
    const err = new Error(e && e.message ? e.message : 'Erro no banco');
    // 23514 = check_violation (documento grande demais); 53100 = disco cheio
    if (e && (e.code === '23514' || e.code === '53100' || /too large|grande/i.test(e.message || ''))) err.code = 'quota_exceeded';
    return err;
  };

  async function carregar(colecao) {
    if (!carregado.has(colecao)) {
      carregado.set(colecao, (async () => {
        const m = new Map();
        for (let de = 0; ; de += PAGINA) {
          const { data, error } = await supabase.from(TABELA).select('id,dados')
            .eq('colecao', colecao).order('id').range(de, de + PAGINA - 1);
          if (error) { carregado.delete(colecao); throw erroDoBanco(error); }
          for (const r of data) m.set(r.id, r.dados);
          if (data.length < PAGINA) break;
        }
        cache.set(colecao, m);
        return m;
      })());
    }
    return carregado.get(colecao);
  }

  const copia = v => (v == null ? v : JSON.parse(JSON.stringify(v)));

  function avisar(colecao) {
    for (const o of ouvintes) if (o.colecao === colecao && cache.has(colecao)) entregar(o);
  }
  function entregar(o) {
    const m = cache.get(o.colecao);
    if (o.id !== undefined) {
      const v = m.get(o.id);
      o.cb({ id: o.id, exists: v !== undefined, data: () => copia(v) });
      return;
    }
    let docs = [...m.entries()].map(([id, v]) => ({ id, data: () => copia(v), _v: v }));
    if (o.ordem) {
      const [campo, dir] = o.ordem;
      const s = dir === 'desc' ? -1 : 1;
      docs.sort((a, b) => {
        const x = a._v && a._v[campo], y = b._v && b._v[campo];
        return (x > y ? 1 : x < y ? -1 : 0) * s;
      });
    }
    if (o.limite) docs = docs.slice(0, o.limite);
    o.cb({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } });
  }

  function ouvir(o, aoErrar) {
    ouvintes.add(o);
    carregar(o.colecao).then(() => { if (ouvintes.has(o)) entregar(o); }, e => { if (aoErrar) aoErrar(e); });
    return () => ouvintes.delete(o);
  }

  async function gravar(colecao, id, dados) {
    const { error } = await supabase.from(TABELA)
      .upsert({ user_id: userId, colecao, id, dados, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id,colecao,id' });
    if (error) throw erroDoBanco(error);
    if (cache.has(colecao)) { cache.get(colecao).set(id, copia(dados)); avisar(colecao); }
  }
  async function apagar(colecao, id) {
    const { error } = await supabase.from(TABELA).delete().eq('colecao', colecao).eq('id', id);
    if (error) throw erroDoBanco(error);
    if (cache.has(colecao)) { cache.get(colecao).delete(id); avisar(colecao); }
  }
  async function ler(colecao, id) {
    if (cache.has(colecao)) return copia(cache.get(colecao).get(id));
    const { data, error } = await supabase.from(TABELA).select('dados').eq('colecao', colecao).eq('id', id).maybeSingle();
    if (error) throw erroDoBanco(error);
    return data ? data.dados : undefined;
  }

  function refDoc(colecao, id) {
    return {
      id,
      set: dados => gravar(colecao, id, copia(dados)),
      update: async parte => {
        const atual = await ler(colecao, id);
        if (atual === undefined) { const e = new Error('Documento não existe'); e.code = 'not-found'; throw e; }
        return gravar(colecao, id, { ...atual, ...copia(parte) });
      },
      delete: () => apagar(colecao, id),
      get: async () => { const v = await ler(colecao, id); return { id, exists: v !== undefined, data: () => copia(v) }; },
      onSnapshot: (cb, aoErrar) => ouvir({ colecao, id, cb }, aoErrar),
    };
  }
  function consulta(colecao, ordem, limite) {
    return {
      orderBy: (campo, dir = 'asc') => consulta(colecao, [campo, dir], limite),
      limit: n => consulta(colecao, ordem, n),
      onSnapshot: (cb, aoErrar) => ouvir({ colecao, ordem, limite, cb }, aoErrar),
    };
  }

  const banco = {
    doc: caminho => { const [c, id] = separar(caminho); return refDoc(c, id); },
    collection: colecao => ({
      ...consulta(colecao),
      doc: id => refDoc(colecao, id || novoId()),
      add: async dados => { const id = novoId(); await gravar(colecao, id, copia(dados)); return refDoc(colecao, id); },
    }),

    // Mudanças feitas em outra aba ou aparelho chegam por aqui.
    escutarOutrosAparelhos() {
      try {
        const canal = supabase.channel('documentos-' + userId)
          .on('postgres_changes', { event: '*', schema: 'public', table: TABELA, filter: 'user_id=eq.' + userId }, p => {
            const linha = p.eventType === 'DELETE' ? p.old : p.new;
            if (!linha || !linha.colecao || !cache.has(linha.colecao)) return;
            if (p.eventType === 'DELETE') cache.get(linha.colecao).delete(linha.id);
            else if (linha.dados !== undefined) cache.get(linha.colecao).set(linha.id, linha.dados);
            avisar(linha.colecao);
          })
          .subscribe();
        return () => supabase.removeChannel(canal);
      } catch (e) { return () => {}; }
    },

    // Cópia de todos os dados da conta, para guardar ou levar para outro lugar.
    async exportarTudo() {
      const linhas = [];
      for (let de = 0; ; de += PAGINA) {
        const { data, error } = await supabase.from(TABELA).select('colecao,id,dados').order('colecao').order('id').range(de, de + PAGINA - 1);
        if (error) throw erroDoBanco(error);
        linhas.push(...data);
        if (data.length < PAGINA) break;
      }
      return { formato: 'lucro-das-lojas', versao: 1, exportado_em: new Date().toISOString(), documentos: linhas };
    },
    async importarTudo(backup, aoAvancar) {
      const docs = backup && Array.isArray(backup.documentos) ? backup.documentos : null;
      if (!docs) throw new Error('Arquivo de backup não reconhecido');
      const validos = docs.filter(d => d && typeof d.colecao === 'string' && typeof d.id === 'string' && d.colecao && d.id && d.dados !== undefined);
      for (let i = 0; i < validos.length; i += 50) {
        const lote = validos.slice(i, i + 50).map(d => ({ user_id: userId, colecao: d.colecao, id: d.id, dados: d.dados, atualizado_em: new Date().toISOString() }));
        const { error } = await supabase.from(TABELA).upsert(lote, { onConflict: 'user_id,colecao,id' });
        if (error) throw erroDoBanco(error);
        if (aoAvancar) aoAvancar(Math.min(i + 50, validos.length), validos.length);
      }
      return validos.length;
    },
  };
  return banco;
}
