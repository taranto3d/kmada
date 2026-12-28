// ============================================================
// Aceite dos Termos de Uso e da Política de Privacidade (1º uso e a cada versão nova).
//  - Os textos completos vêm embutidos (termos-texto.js, gerado por tools/gerar-termos.js): leitura sem internet.
//  - O aceite fica em localCfg.aceite e, quando há licença + internet, é enviado a POST /v1/aceite (prova independente do aparelho).
//  - "Não aceito" na 1ª vez: fecha o programa (nada foi enviado). Em versão nova (ou para quem já usava): "Agora não" abre em SOMENTE LEITURA
//    (vê e exporta os dados, não edita) até aceitar em Configurações > Sobre.
// ============================================================
let _aceiteLeitura = false;
let _aceiteEnviando = false;

function aceiteValido() {
  const a = localCfg && localCfg.aceite;
  return !!(a && typeof TERMOS_VERSAO !== 'undefined' && a.termosVersao === TERMOS_VERSAO && a.privacidadeVersao === PRIVACIDADE_VERSAO);
}
function aceiteEsc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
async function aceiteSha256(txt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

const ACEITE_PONTOS = [
  ['Licença pessoal.', 'Você recebe uma licença para usar o programa, não o programa em si. A chave é só sua e vale para até 2 aparelhos. Não compartilhe nem revenda.'],
  ['Seus dados ficam com você.', 'Produtos, clientes, orçamentos, preços e fotos ficam no seu aparelho. Nós não vemos nada disso.'],
  ['O que vai para o nosso servidor.', 'Seu nome e e-mail, a chave, o plano, o nome do aparelho e um código do aparelho (que não revela seus dados), só para ativar e conferir a licença.'],
  ['Nuvem do Premium (opcional).', 'A cópia é criptografada no seu aparelho com uma senha que só você sabe. Se esquecer a senha, ninguém consegue recuperar essa cópia.'],
  ['Os cálculos são estimativas.', 'O programa ajuda a calcular preços, mas não é contador nem consultor fiscal ou financeiro. Você decide seus preços e cuida dos seus impostos.'],
  ['Assinatura mensal.', 'Renova sozinha até você cancelar. Você pode cancelar quando quiser e tem 7 dias para desistir da compra, com reembolso.'],
  ['Regras e consequências.', 'Não copie, não burle a licença e não passe a chave adiante. Em fraude, compartilhamento ou falta de pagamento, a chave pode ser suspensa, com aviso antes (em fraude clara, ao mesmo tempo). Seus dados continuam seus e dá para exportá-los.'],
];

function aceiteAbrirTexto(qual) {
  const termos = qual === 'termos';
  const titulo = termos ? 'Termos de Uso e Licença' : 'Política de Privacidade';
  const ver = termos ? `${TERMOS_VERSAO} (${TERMOS_DATA_PT})` : `${PRIVACIDADE_VERSAO} (${PRIVACIDADE_DATA_PT})`;
  const ov = document.createElement('div'); ov.className = 'aceite-texto-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', titulo);
  ov.innerHTML = `<div class="aceite-texto"><div class="aceite-texto-topo"><div><strong>${titulo}</strong><div class="hint">Versão ${aceiteEsc(ver)}</div></div><button type="button" class="primary-btn" data-fechar>Fechar</button></div><div class="aceite-texto-corpo">${termos ? TERMOS_HTML : PRIVACIDADE_HTML}</div></div>`;
  const fechar = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
  document.addEventListener('keydown', onKey, true);
  ov.querySelector('[data-fechar]').addEventListener('click', fechar);
  document.body.appendChild(ov);
  ov.querySelector('[data-fechar]').focus();
}

// Mostra a tela e devolve 'aceito' | 'agora_nao' | 'recusado'.
function aceiteMostrar(opc) {
  return new Promise((resolve) => {
    const nova = !!opc.nova;
    const ov = document.createElement('div'); ov.className = 'aceite-tela'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'aceite-titulo');
    const mud = (typeof TERMOS_MUDANCAS !== 'undefined' && TERMOS_MUDANCAS.length) ? `<div class="g-alert g-alert-amber"><strong>O que mudou:</strong><ul>${TERMOS_MUDANCAS.map((m) => `<li>${aceiteEsc(m)}</li>`).join('')}</ul></div>` : '';
    ov.innerHTML = `<div class="aceite-card">
      <h1 id="aceite-titulo">${nova ? 'Atualizamos os nossos termos' : 'Antes de começar'}</h1>
      <p class="aceite-sub">${nova ? 'Para continuar editando seus dados, leia o resumo e aceite os Termos de Uso e a Política de Privacidade.' : 'Para usar o Kmada, leia o resumo e aceite os Termos de Uso e a Política de Privacidade.'}</p>
      ${typeof LEGAL_PENDENTE !== 'undefined' && LEGAL_PENDENTE ? '<div class="g-alert g-alert-red"><strong>Versão de revisão.</strong> Estes textos ainda são uma minuta (não publicada) e têm campos a preencher.</div>' : ''}
      ${mud}
      <ol class="aceite-pontos">${ACEITE_PONTOS.map((p) => `<li><strong>${p[0]}</strong> ${p[1]}</li>`).join('')}</ol>
      <div class="aceite-links"><button type="button" class="ghost-btn" data-ler="termos">Ler os Termos de Uso e Licença completos</button><button type="button" class="ghost-btn" data-ler="privacidade">Ler a Política de Privacidade completa</button></div>
      <label class="aceite-ck"><input type="checkbox" id="aceite-ck1" /> <span>Li e concordo com os <strong>Termos de Uso e Licença</strong> do Kmada (versão ${aceiteEsc(TERMOS_VERSAO)}).</span></label>
      <label class="aceite-ck"><input type="checkbox" id="aceite-ck2" /> <span>Li e estou ciente da <strong>Política de Privacidade</strong> do Kmada (versão ${aceiteEsc(PRIVACIDADE_VERSAO)}).</span></label>
      <div id="aceite-erro" class="obj-erro" hidden role="alert">Marque as duas caixas para continuar.</div>
      <div class="aceite-botoes"><button type="button" class="ghost-btn" id="aceite-nao">${nova ? 'Agora não (só leitura)' : 'Não aceito'}</button><button type="button" class="primary-btn" id="aceite-sim" disabled>Aceitar e continuar</button></div>
      <p class="hint">Você pode reler estes textos quando quiser em Configurações &gt; Sobre. ${LEGAL_CONTATO ? `Dúvidas: ${aceiteEsc(LEGAL_CONTATO)}.` : ''}</p>
    </div>`;
    document.body.appendChild(ov);
    const q = (s) => ov.querySelector(s);
    const ck1 = q('#aceite-ck1'), ck2 = q('#aceite-ck2'), sim = q('#aceite-sim');
    const atualiza = () => { sim.disabled = !(ck1.checked && ck2.checked); if (!sim.disabled) q('#aceite-erro').hidden = true; };
    ck1.addEventListener('change', atualiza); ck2.addEventListener('change', atualiza);
    ov.querySelectorAll('[data-ler]').forEach((b) => b.addEventListener('click', () => aceiteAbrirTexto(b.dataset.ler)));
    sim.addEventListener('click', () => { if (sim.disabled) { q('#aceite-erro').hidden = false; return; } ov.remove(); resolve('aceito'); });
    q('#aceite-nao').addEventListener('click', async () => {
      if (nova) { ov.remove(); resolve('agora_nao'); return; }
      const ok = await aceiteConfirmarRecusa();
      if (ok) { ov.remove(); resolve('recusado'); }
    });
    ck1.focus({ preventScroll: true });
  });
}
function aceiteConfirmarRecusa() {
  return new Promise((resolve) => {
    const c = document.createElement('div'); c.className = 'aceite-texto-ov'; c.setAttribute('role', 'alertdialog'); c.setAttribute('aria-modal', 'true');
    c.innerHTML = `<div class="aceite-card aceite-recusa"><h2>Sem o aceite não dá para usar o Kmada</h2>
      <p>Se você não concorda com os Termos ou com a Política, não podemos liberar o uso do programa. <strong>Nada foi enviado para o nosso servidor.</strong></p>
      <p>Se você já comprou e não quer continuar, tem <strong>7 dias para pedir reembolso</strong> pela Hotmart${LEGAL_CONTATO ? ` ou escrevendo para ${aceiteEsc(LEGAL_CONTATO)}` : ''}.</p>
      <div class="aceite-botoes"><button type="button" class="primary-btn" data-voltar>Voltar e ler de novo</button><button type="button" class="ghost-btn" data-fechar>Fechar o Kmada</button></div></div>`;
    document.body.appendChild(c);
    c.querySelector('[data-voltar]').addEventListener('click', () => { c.remove(); resolve(false); });
    c.querySelector('[data-fechar]').addEventListener('click', () => { c.remove(); resolve(true); });
  });
}
function aceiteEncerrar() {
  try { if (window.NL_WEB) throw new Error('web'); Neutralino.app.exit(); return; } catch (e) { /* celular/navegador: não dá para fechar a aba */ }
  document.body.innerHTML = '<div class="aceite-tela"><div class="aceite-card"><h1>Você escolheu não aceitar</h1><p>Pode fechar esta página. Nada foi enviado.</p><div class="aceite-botoes"><button type="button" class="primary-btn" onclick="location.reload()">Ler de novo</button></div></div></div>';
}

async function aceiteRegistrar(origem) {
  const hash = await aceiteSha256(TERMOS_HASH + ':' + PRIVACIDADE_HASH);
  localCfg.aceite = { termosVersao: TERMOS_VERSAO, privacidadeVersao: PRIVACIDADE_VERSAO, hashTexto: hash, aceitoEm: new Date().toISOString(), origem, canal: window.NL_CELULAR ? 'celular' : 'windows', enviadoAoServidor: false };
  await salvarLocalCfg();
}

// Chamado em init(), depois de carregarLocalCfg e antes da licença.
async function aceiteGarantir() {
  if (typeof TERMOS_VERSAO === 'undefined' || typeof TERMOS_HTML === 'undefined') return;     // pacote sem os textos: não trava
  // "somente leitura até aceitar": reaproveita o bloqueio que o programa já tem
  if (typeof planoAtual === 'function' && !planoAtual._aceite) {
    const orig = planoAtual;
    planoAtual = function () { const p = orig(); return _aceiteLeitura && !p.somenteLeitura ? Object.assign({}, p, { somenteLeitura: true, motivo: 'aceite' }) : p; };
    planoAtual._aceite = true;
    if (typeof planoMensagemLeitura === 'function') {
      const origMsg = planoMensagemLeitura;
      planoMensagemLeitura = function (p, curta) { return p && p.motivo === 'aceite' ? 'Para criar e editar, aceite os Termos de Uso e a Política de Privacidade atualizados (Configurações > Sobre). Você continua vendo e exportando tudo.' : origMsg(p, curta); };
    }
  }
  if (aceiteValido()) return;
  const jaUsava = !!(localCfg.aceite || (localCfg.licenca && localCfg.licenca.chave));
  const r = await aceiteMostrar({ nova: jaUsava });
  if (r === 'aceito') { await aceiteRegistrar(window.NL_CELULAR ? 'celular' : (jaUsava ? 'nova_versao' : 'primeiro_uso')); _aceiteLeitura = false; }
  else if (r === 'agora_nao') { _aceiteLeitura = true; }
  else { aceiteEncerrar(); await new Promise(() => {}); }   // recusou: não segue
}

// Envia a prova do aceite ao servidor (quando houver licença + internet). Idempotente no servidor.
async function aceiteEnviar() {
  const a = localCfg && localCfg.aceite;
  if (!a || a.enviadoAoServidor || _aceiteEnviando) return;
  const chave = localCfg.licenca && localCfg.licenca.chave; if (!chave || typeof licencaApi !== 'function') return;
  _aceiteEnviando = true;
  try {
    const id = await licencaIdMaquina();
    const r = await licencaApi('/v1/aceite', licencaCorpo(chave, id, { versaoTermos: a.termosVersao, versaoPrivacidade: a.privacidadeVersao, hashTexto: a.hashTexto, origem: a.origem === 'celular' ? 'celular' : (a.origem || 'outro'), aceitoEm: a.aceitoEm }));
    if (r && r.j && r.j.ok) { a.enviadoAoServidor = true; await salvarLocalCfg(); }
  } catch (e) { /* tenta de novo mais tarde */ } finally { _aceiteEnviando = false; }
}

// Configurações > Sobre: botões para reler os textos (e aceitar, se estiver pendente)
function aceiteIniciar() {
  const sec = document.getElementById('cfg-sobre');
  if (sec && !document.getElementById('aceite-sobre')) {
    const d = document.createElement('div'); d.id = 'aceite-sobre'; d.className = 'aceite-sobre';
    d.innerHTML = '<h3>Termos e privacidade</h3><div class="aceite-links"><button type="button" class="ghost-btn small" data-ler="termos">Termos de Uso e Licença</button><button type="button" class="ghost-btn small" data-ler="privacidade">Política de Privacidade</button><button type="button" class="primary-btn small" id="aceite-pendente" hidden>Aceitar os termos atualizados</button></div>';
    sec.appendChild(d);
    d.querySelectorAll('[data-ler]').forEach((b) => b.addEventListener('click', () => aceiteAbrirTexto(b.dataset.ler)));
    d.querySelector('#aceite-pendente').addEventListener('click', async () => {
      const r = await aceiteMostrar({ nova: true });
      if (r === 'aceito') { await aceiteRegistrar('nova_versao'); _aceiteLeitura = false; if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); aceiteEnviar(); aceiteAtualizarUI(); }
    });
  }
  aceiteAtualizarUI();
  setInterval(() => { aceiteEnviar(); aceiteAtualizarUI(); }, 20000);
  aceiteEnviar();
}
function aceiteAtualizarUI() {
  const b = document.getElementById('aceite-pendente'); if (b) b.hidden = !_aceiteLeitura;
  let f = document.getElementById('aceite-faixa');
  if (_aceiteLeitura && !f) {
    f = document.createElement('div'); f.id = 'aceite-faixa'; f.className = 'aceite-faixa';
    f.innerHTML = 'Somente leitura: aceite os Termos atualizados para voltar a editar. <button type="button" class="ghost-btn small">Ver e aceitar</button>';
    f.querySelector('button').addEventListener('click', () => { document.getElementById('aceite-pendente')?.click(); });
    const c = document.querySelector('.content'); if (c) c.prepend(f);
  } else if (!_aceiteLeitura && f) f.remove();
  if (typeof leituraAplicar === 'function') leituraAplicar();
}
