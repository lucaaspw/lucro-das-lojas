import * as XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';
import { criarBanco } from './db.js';
import { telaEntrar } from './entrar.js';
import { menuConta } from './conta.js';
import { lerAssinatura, podeUsar, telaSemAcesso } from './acesso.js';
import parserJs from './painel/parser.js?raw';
import appJs from './painel/app.js?raw';

window.XLSX = XLSX;

const url = import.meta.env.VITE_SUPABASE_URL;
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const $ = s => document.querySelector(s);
const mostrar = qual => {
  $('#carregando').hidden = qual !== 'carregando';
  $('#entrar').hidden = qual !== 'entrar';
  $('#painel').hidden = qual !== 'painel';
};

if (!url || !chave) {
  $('#carregando').textContent = 'Falta configurar o endereço e a chave do Supabase (veja o README).';
} else {
  iniciar();
}

function iniciar() {
  const supabase = createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  let usuarioAtual = null;
  let recuperando = false;

  supabase.auth.onAuthStateChange((evento, sessao) => {
    if (evento === 'PASSWORD_RECOVERY') {
      recuperando = true;
      mostrar('entrar');
      telaEntrar(supabase, $('#entrar'), 'nova-senha', () => { recuperando = false; location.replace(location.pathname); });
      return;
    }
    if (recuperando) return;
    const usuario = sessao ? sessao.user : null;
    if (evento === 'SIGNED_OUT' || (usuarioAtual && (!usuario || usuario.id !== usuarioAtual.id))) { location.replace(location.pathname); return; }
    if (usuario && !usuarioAtual) {
      usuarioAtual = usuario;
      // Fora do callback, como pede o Supabase, para não travar a sessão.
      setTimeout(() => abrirPainel(supabase, usuario), 0);
    } else if (!usuario && !usuarioAtual) {
      mostrar('entrar');
      telaEntrar(supabase, $('#entrar'), 'entrar');
    }
  });
}

async function abrirPainel(supabase, usuario) {
  const assinatura = await lerAssinatura(supabase, usuario.id);
  if (!podeUsar(assinatura)) {
    mostrar('entrar');
    telaSemAcesso($('#entrar'), supabase, usuario);
    return;
  }
  const banco = criarBanco(supabase, usuario.id);
  banco.escutarOutrosAparelhos();
  // O painel pede o banco por window.claude.use('db'); aqui ele recebe o banco desta conta.
  window.claude = { use: nome => Promise.resolve(nome === 'db' ? banco : null) };
  menuConta({ supabase, usuario, banco, assinatura, botao: $('#conta-btn'), caixa: $('#conta-menu') });
  mostrar('painel');
  for (const codigo of [parserJs, appJs]) {
    const s = document.createElement('script');
    s.textContent = codigo;
    document.body.appendChild(s);
  }
}
