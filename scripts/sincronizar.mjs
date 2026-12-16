// Traz para o app a versão mais nova do painel (parser.js, app.js e template.html)
// e monta o index.html com a tela de login.
// Uso: node scripts/sincronizar.mjs [pasta-do-painel]
// Sem pasta, usa os arquivos que já estão em src/painel/.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'src', 'painel');
const origem = process.argv[2];
if (origem) {
  for (const f of ['parser.js', 'app.js', 'template.html']) {
    if (!existsSync(join(origem, f))) throw new Error('Não achei ' + f + ' em ' + origem);
    copyFileSync(join(origem, f), join(destino, f));
  }
  console.log('Painel copiado de', origem);
}

// O custo por peça é dado de cada loja, não do código: ele vive no banco de cada conta (config/pecas).
// Aqui o painel passa a começar com a tabela vazia e a mostrar a tabela da própria conta.
function ajustar(arquivo, trocas) {
  let s = readFileSync(join(destino, arquivo), 'utf8');
  for (const [de, para, nome] of trocas) {
    if (typeof de === 'string' ? s.includes(para) && !s.includes(de) : !de.test(s) && s.includes(para)) continue; // já ajustado
    if (typeof de === 'string' ? !s.includes(de) : !de.test(s)) throw new Error(arquivo + ' mudou: não achei ' + nome + '. Ajuste scripts/sincronizar.mjs.');
    s = s.replace(de, para);
  }
  writeFileSync(join(destino, arquivo), s);
}
ajustar('parser.js', [[/const PECA = \{[^;]*\};/, 'const PECA = {};', 'a tabela PECA']]);
ajustar('app.js', [
  ['Object.entries(P.PECA).flatMap', 'Object.entries(tabela()).flatMap', 'a lista de custo por peça'],
  [/que veio da sua planilha [^.]*\. Ela está desatualizada, então confira os valores\./, 'que você define aqui.', 'o texto do custo por peça'],
]);

let t = readFileSync(join(destino, 'template.html'), 'utf8');
const trocar = (de, para, nome) => {
  if (!t.includes(de)) throw new Error('O template mudou: não achei ' + nome + '. Ajuste scripts/sincronizar.mjs.');
  t = t.replace(de, para);
};

// Tira os scripts embutidos (o app carrega parser, painel e leitor de planilhas por src/main.js).
t = t.replace(/<script[^>]*xlsx[^>]*><\/script>\s*/i, '');
t = t.replace(/<script>\s*\/\*PARSER\*\/\s*<\/script>\s*/, '');
t = t.replace(/<script>\s*\/\*APP\*\/\s*<\/script>\s*/, '');
if (/\/\*(PARSER|APP)\*\//.test(t)) throw new Error('O template mudou: sobrou um marcador /*PARSER*/ ou /*APP*/.');
t = t.replace(/<meta name="claude:[^>]*>\s*/g, '');

trocar('</head>', '<link rel="stylesheet" href="/src/conta.css">\n</head>', '</head>');
trocar('<body>', `<body>
<div id="carregando" class="carregando" aria-live="polite">Carregando…</div>
<div id="entrar" class="entrar" hidden></div>
<div id="painel" hidden>`, '<body>');
trocar('</body>', `</div>
<div id="conta-menu" class="conta-menu" hidden></div>
<script type="module" src="/src/main.js"></script>
</body>`, '</body>');
trocar('<button id="enviar" class="pri">Enviar relatório</button>',
  '<button id="enviar" class="pri">Enviar relatório</button>\n      <button id="conta-btn" aria-haspopup="dialog" aria-label="Minha conta">Minha conta</button>',
  'o botão Enviar relatório');

writeFileSync(join(raiz, 'index.html'), t);
console.log('index.html montado (' + t.length + ' caracteres)');
