// Ponto único que decide se a conta pode usar o painel.
// Hoje toda conta pode. Quando a cobrança entrar, é aqui que se olha o status
// da assinatura (tabela public.assinaturas, que só o servidor muda).

export async function lerAssinatura(supabase, userId) {
  try {
    const { data } = await supabase.from('assinaturas').select('plano,status,valido_ate').eq('user_id', userId).maybeSingle();
    return data || null;
  } catch (e) {
    return null;
  }
}

export function podeUsar(assinatura) {
  // Cobrança ainda não ligada: libera todo mundo, inclusive quem não tem linha de assinatura.
  return true;
}

export function telaSemAcesso(caixa, supabase, usuario) {
  caixa.innerHTML = `<div class="cartao"><h1>Sua assinatura não está ativa</h1>
    <p>Entre em contato para reativar o acesso da conta ${escapar(usuario.email || '')}.</p>
    <button id="sair-sem-acesso">Sair</button></div>`;
  caixa.querySelector('#sair-sem-acesso').addEventListener('click', () => supabase.auth.signOut());
}

const escapar = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
