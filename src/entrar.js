// Tela de entrar, criar conta e trocar a senha.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXTOS = {
  entrar: { titulo: 'Entrar', botao: 'Entrar', senha: true, email: true },
  criar: { titulo: 'Criar conta', botao: 'Criar conta', senha: true, email: true },
  esqueci: { titulo: 'Recuperar a senha', botao: 'Enviar link', senha: false, email: true },
  'nova-senha': { titulo: 'Escolha uma nova senha', botao: 'Salvar senha', senha: true, email: false },
};

const traduzir = e => {
  const m = (e && e.message) || '';
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar. O link está na sua caixa de entrada.';
  if (/already registered|already exists/i.test(m)) return 'Já existe uma conta com este e-mail. Tente entrar.';
  if (/password should be at least|weak password|password is too/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/same password|different from the old/i.test(m)) return 'A nova senha precisa ser diferente da anterior.';
  if (/failed to fetch|network/i.test(m)) return 'Sem conexão com o servidor. Confira sua internet.';
  return 'Não deu certo: ' + m;
};

export function telaEntrar(supabase, caixa, modo, aoTerminar) {
  const T = TEXTOS[modo];
  caixa.innerHTML = `<div class="cartao">
    <p class="marca">Lucro das lojas</p>
    <h1>${T.titulo}</h1>
    ${modo === 'esqueci' ? '<p class="fraco">Mandamos um link para você criar uma senha nova.</p>' : ''}
    <form id="f-entrar" novalidate>
      ${T.email ? '<label>E-mail<input type="email" id="e-email" autocomplete="email" required></label>' : ''}
      ${T.senha ? `<label>${modo === 'nova-senha' ? 'Nova senha' : 'Senha'}<input type="password" id="e-senha" autocomplete="${modo === 'entrar' ? 'current-password' : 'new-password'}" minlength="8" required></label>` : ''}
      <p class="msg" id="e-msg" role="status"></p>
      <button class="pri" type="submit">${T.botao}</button>
    </form>
    <div class="trocar">
      ${modo === 'entrar' ? '<button class="link" data-modo="criar">Criar conta</button><button class="link" data-modo="esqueci">Esqueci a senha</button>' : ''}
      ${modo === 'criar' || modo === 'esqueci' ? '<button class="link" data-modo="entrar">Já tenho conta</button>' : ''}
    </div>
  </div>`;
  const msg = (t, ok) => { const p = caixa.querySelector('#e-msg'); p.textContent = t; p.className = 'msg' + (ok ? ' ok' : t ? ' erro' : ''); };
  caixa.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => telaEntrar(supabase, caixa, b.dataset.modo, aoTerminar)));
  const foco = caixa.querySelector('input');
  if (foco) foco.focus();

  caixa.querySelector('#f-entrar').addEventListener('submit', async e => {
    e.preventDefault();
    const email = T.email ? caixa.querySelector('#e-email').value.trim() : '';
    const senha = T.senha ? caixa.querySelector('#e-senha').value : '';
    if (T.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return msg('Digite um e-mail válido.');
    if (T.senha && senha.length < 8) return msg('A senha precisa ter pelo menos 8 caracteres.');
    const botao = caixa.querySelector('button[type=submit]');
    botao.disabled = true; msg('');
    try {
      const volta = location.origin + location.pathname;
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      } else if (modo === 'criar') {
        const { data, error } = await supabase.auth.signUp({ email, password: senha, options: { emailRedirectTo: volta } });
        if (error) throw error;
        if (!data.session) msg(`Conta criada. Enviamos um link para ${email}: abra o e-mail e confirme para entrar.`, true);
      } else if (modo === 'esqueci') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: volta });
        if (error) throw error;
        msg('Se existir uma conta com este e-mail, o link para trocar a senha chega em alguns minutos.', true);
      } else if (modo === 'nova-senha') {
        const { error } = await supabase.auth.updateUser({ password: senha });
        if (error) throw error;
        msg('Senha trocada. Abrindo o painel…', true);
        setTimeout(() => aoTerminar && aoTerminar(), 800);
      }
    } catch (err) {
      msg(traduzir(err));
    } finally {
      botao.disabled = false;
    }
  });
}
