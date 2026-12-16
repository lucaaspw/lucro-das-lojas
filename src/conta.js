// Menu "Minha conta": e-mail, plano, cópia dos dados e sair.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PLANO = { gratis: 'Gratuito', teste: 'Teste' };

export function menuConta({ supabase, usuario, banco, assinatura, botao, caixa }) {
  if (!botao || !caixa) return;
  const fechar = () => { caixa.hidden = true; botao.setAttribute('aria-expanded', 'false'); };
  const abrir = () => {
    caixa.innerHTML = `<div class="cartao" role="dialog" aria-label="Minha conta">
      <p class="fraco">Conectado como</p>
      <p><b>${esc(usuario.email)}</b></p>
      ${assinatura ? `<p class="fraco">Plano: ${esc(PLANO[assinatura.plano] || assinatura.plano)}</p>` : ''}
      <h2>Seus dados</h2>
      <p class="fraco">Baixe uma cópia de tudo o que está no painel. Com ela você leva os dados para outra conta ou outro sistema.</p>
      <button id="c-baixar">Baixar meus dados</button>
      <label class="botao-arquivo">Trazer dados de uma cópia<input type="file" id="c-trazer" accept=".json,application/json" class="oculto"></label>
      <p class="msg" id="c-msg" role="status"></p>
      <div class="linha"><button id="c-sair" class="perigo">Sair</button><button id="c-fechar">Fechar</button></div>
    </div>`;
    caixa.hidden = false; botao.setAttribute('aria-expanded', 'true');
    const msg = (t, ok) => { const p = caixa.querySelector('#c-msg'); p.textContent = t; p.className = 'msg' + (ok ? ' ok' : t ? ' erro' : ''); };
    caixa.querySelector('#c-fechar').addEventListener('click', fechar);
    caixa.querySelector('#c-sair').addEventListener('click', () => supabase.auth.signOut());
    caixa.querySelector('#c-baixar').addEventListener('click', async () => {
      try {
        msg('Preparando a cópia…', true);
        const tudo = await banco.exportarTudo();
        const blob = new Blob([JSON.stringify(tudo)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'lucro-das-lojas-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        msg(`Cópia baixada com ${tudo.documentos.length} registros.`, true);
      } catch (e) { msg('Não consegui baixar a cópia. Tente de novo.'); }
    });
    caixa.querySelector('#c-trazer').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        const backup = JSON.parse(await f.text());
        const n = await banco.importarTudo(backup, (feito, total) => msg(`Trazendo ${feito} de ${total}…`, true));
        msg(`${n} registros trazidos. Atualizando o painel…`, true);
        setTimeout(() => location.reload(), 900);
      } catch (err) { msg('Não reconheci esse arquivo. Use a cópia baixada em "Baixar meus dados".'); }
    });
    caixa.querySelector('#c-baixar').focus();
  };
  botao.setAttribute('aria-expanded', 'false');
  botao.addEventListener('click', () => (caixa.hidden ? abrir() : fechar()));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !caixa.hidden) { fechar(); botao.focus(); } });
  caixa.addEventListener('click', e => { if (e.target === caixa) fechar(); });
}
