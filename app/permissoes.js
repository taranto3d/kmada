// ============================================================
// Permissões de edição — PONTO CENTRAL (planos Demo / Básico / Premium e modo somente leitura).
//
// Toda ação que CRIA, EDITA ou EXCLUI dados do aluno (orçamentos, pedidos, recebimentos, despesas,
// clientes, modelos de mensagem, produtos, configurações...) passa por guardaEdicao() antes de mexer no estado:
//
//     if (!guardaEdicao()) return;                    // bloqueado: já mostrou o aviso ao usuário
//     if (!guardaEdicao('novo_produto')) return;      // ação que cria algo novo: também confere o limite do Demo
//
// Quem decide é planoAtual() (licenca.js, a partir do token assinado do servidor):
//   - plano vencido, cancelado/revogado ou Demo vencido  -> SOMENTE LEITURA: nada é criado, editado ou excluído;
//   - Demo ativo                                          -> edita à vontade, mas no máximo 1 orçamento e 5 produtos (ações 'novo_orcamento' / 'novo_produto');
//   - Básico / Premium em dia                             -> tudo liberado.
// Em somente leitura continuam liberados (não passam por aqui, porque não alteram os dados do aluno): ver e buscar/filtrar tudo,
// abrir/gerar PDFs de orçamentos e recibos que já existem, copiar mensagens, exportar CSV, exportar backup e "Fazer backup agora",
// abrir a pasta dos dados. Veja a tabela completa "ações × plano" em CHANGELOG-APP-V5.md.
//   - podeEditar(acao)         -> true/false: pode gravar dados agora?
//   - motivoBloqueioEdicao()   -> texto do aviso quando está bloqueado
//   - avisoBloqueioEdicao()    -> como o aviso aparece (notificação discreta com botão Renovar/Assinar, ou janela do limite do Demo)
// ============================================================

function leituraAtiva() {
  try { if (typeof planoAtual !== 'function') return false; const p = planoAtual(); return !!(p.somenteLeitura && p.motivo !== 'sem_licenca'); } catch (e) { return false; }
}

function podeEditar(acao) {
  if (typeof planoAtual !== 'function') return true;            // arquivo usado sem o módulo de licença (testes unitários)
  const p = planoAtual();
  if (p.somenteLeitura) return false;                           // inclui "ainda não ativado": nada é gravado sem licença
  if (acao === 'novo_produto') return !planoLimiteAtingido('produtos');
  if (acao === 'novo_orcamento') return !planoLimiteAtingido('orcamentos');
  return true;
}

function motivoBloqueioEdicao(acao) {
  const p = typeof planoAtual === 'function' ? planoAtual() : null;
  if (p && p.somenteLeitura) return p.motivo === 'sem_licenca' ? 'O programa ainda não está ativado.' : planoMensagemLeitura(p, true);
  if (acao === 'novo_produto') return planoMensagemLimite('produtos');
  if (acao === 'novo_orcamento') return planoMensagemLimite('orcamentos');
  return 'Esta versão está em modo somente leitura: não é possível criar, editar ou excluir dados.';
}

// Notificação discreta no canto da tela. Usa a classe .toast do app.css. `botao` = { texto, fn } opcional.
// Fica mais tempo quando tem botão e não some enquanto o mouse ou o foco estiver nela.
let _avisoTimer = null;
function avisoToast(texto, tipo, botao) {
  let el = document.getElementById('toast-aviso');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-aviso';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    const agenda = () => { clearTimeout(_avisoTimer); _avisoTimer = setTimeout(() => { el.hidden = true; }, 4000); };
    el.addEventListener('mouseenter', () => clearTimeout(_avisoTimer));
    el.addEventListener('mouseleave', agenda);
    el.addEventListener('focusin', () => clearTimeout(_avisoTimer));
    el.addEventListener('focusout', agenda);
  }
  el.className = 'toast toast-' + (tipo || 'aviso');
  el.textContent = '';
  const t = document.createElement('span'); t.className = 'toast-texto'; t.textContent = texto; el.appendChild(t);
  if (botao && botao.texto && typeof botao.fn === 'function') {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-btn'; b.textContent = botao.texto;
    b.addEventListener('click', () => { el.hidden = true; botao.fn(); });
    el.appendChild(b);
  }
  el.hidden = false;
  clearTimeout(_avisoTimer);
  _avisoTimer = setTimeout(() => { el.hidden = true; }, botao ? 9000 : 5000);
}

function avisoBloqueioEdicao(texto, acao) {
  const p = typeof planoAtual === 'function' ? planoAtual() : null;
  const limite = acao === 'novo_produto' ? 'produtos' : acao === 'novo_orcamento' ? 'orcamentos' : null;
  if (limite && p && !p.somenteLeitura && typeof planoLimiteAtingido === 'function' && planoLimiteAtingido(limite) && typeof planoAvisoLimite === 'function') { planoAvisoLimite(limite); return; }
  const botao = (p && typeof planoTemLink === 'function' && planoTemLink() && p.motivo !== 'sem_licenca')
    ? { texto: typeof planoRotuloAssinar === 'function' ? planoRotuloAssinar(p) : 'Renovar', fn: () => planoAssinar('aviso') } : null;
  avisoToast(texto, 'aviso', botao);
}

// Retorna true se pode seguir; se não pode, mostra o aviso e retorna false.
function guardaEdicao(acao) {
  if (podeEditar(acao)) return true;
  avisoBloqueioEdicao(motivoBloqueioEdicao(acao), acao);
  return false;
}

// ---------------------------------------------------------------- somente leitura: Configurações e janelas de edição
// Regra: em somente leitura, Configurações e as janelas de edição (produto, orçamento, cliente, pagamento…) abrem só para consulta:
// os campos ficam desativados e os botões que gravam avisam e não fazem nada. A lista abaixo é o que continua liberado.
const LEITURA_LIBERA_CONFIG = '.g-chip, .help-q, [data-help], #btn-export, #btn-backup-agora, #btn-abrir-pasta-dados, #btn-recarregar-dados, #cfg-sobre button, [data-leitura-ok]';
const LEITURA_LIBERA_PRODUTO = '#btn-fechar-modal, #btn-cancelar-objeto, .modal-tab-btn, .help-q, [data-leitura-ok]';
const LEITURA_LIBERA_ORC = '#btn-orc-fechar, #btn-orc-cancelar, #btn-orc-pdf, .help-q, [data-leitura-ok]';

// Desativa campos de edição quando o plano está em somente leitura e devolve ao normal quando volta a editar.
// Áreas Premium (data-recurso="id"): no Básico os campos de dentro ficam desativados (data-recurso-off); os dados já lançados continuam visíveis.
function leituraAplicar() {
  const ligado = leituraAtiva();
  document.body.classList.toggle('somente-leitura', ligado);
  const alvos = document.querySelectorAll('#view-config input, #view-config select, #view-config textarea, .modal-overlay input, .modal-overlay select, .modal-overlay textarea');
  alvos.forEach((el) => {
    if (ligado) {
      if (el.disabled || el.matches('[data-leitura-ok], [type=hidden]') || el.closest('#cfg-sobre, #onboarding')) return;
      el.disabled = true; el.setAttribute('data-leitura-off', '1');
    } else if (el.hasAttribute('data-leitura-off')) {
      el.disabled = false; el.removeAttribute('data-leitura-off');
    }
  });
  if (!ligado) document.querySelectorAll('[data-leitura-off]').forEach((el) => { el.disabled = false; el.removeAttribute('data-leitura-off'); });
  recursosAplicar();
}
function recursosAplicar() {
  document.querySelectorAll('[data-recurso]').forEach((box) => {
    const id = box.dataset.recurso;
    const livre = typeof recursoLiberado !== 'function' || recursoLiberado(id);
    box.classList.toggle('recurso-travado', !livre);
    box.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!livre) {
        if (el.disabled || el.matches('[data-recurso-ok], [type=hidden]')) return;
        el.disabled = true; el.setAttribute('data-recurso-off', '1');
      } else if (el.hasAttribute('data-recurso-off')) { el.disabled = false; el.removeAttribute('data-recurso-off'); }
    });
  });
  document.querySelectorAll('[data-recurso-off]').forEach((el) => {
    const box = el.closest('[data-recurso]');
    if (!box || (typeof recursoLiberado === 'function' && recursoLiberado(box.dataset.recurso))) { el.disabled = false; el.removeAttribute('data-recurso-off'); }
  });
}
let _leituraAgendada = false;
function leituraAgendar() {
  if (_leituraAgendada) return;
  _leituraAgendada = true;
  setTimeout(() => { _leituraAgendada = false; if (leituraAtiva() || document.querySelector('[data-leitura-off], [data-recurso]')) leituraAplicar(); }, 0);
}
if (typeof MutationObserver !== 'undefined') new MutationObserver(leituraAgendar).observe(document.body, { childList: true, subtree: true });

// Áreas Premium no Básico: o que está dentro de [data-recurso] só consulta. Botões que lançam algo avisam "Recurso do plano Premium" e não executam.
// Continuam liberados: [data-recurso-ok], ajuda, <summary>, botões do próprio aviso de plano, fechar/cancelar e filtros de consulta (.g-chip, [data-recurso-ok]).
const RECURSO_LIBERA = '[data-recurso-ok], .help-q, summary, [data-plano-acao], [data-faixa], .g-chip, .icon-btn, .modal-x';
const RECURSO_LIBERA_TEXTO = /^(fechar|cancelar|entendi|agora não|ok|voltar)$/i;
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest) return;
  const box = e.target.closest('[data-recurso]'); if (!box) return;
  const id = box.dataset.recurso;
  if (typeof recursoLiberado !== 'function' || recursoLiberado(id)) return;
  const b = e.target.closest('button, a[href], label.ghost-btn, [data-act], [data-bkp]');
  if (!b || !box.contains(b)) return;
  if (b.matches(RECURSO_LIBERA) || b.closest('.help-q') || RECURSO_LIBERA_TEXTO.test((b.textContent || '').trim())) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (typeof recursoAviso === 'function') recursoAviso(id);
}, true);

// Botões que gravam, dentro de Configurações e das janelas de produto/orçamento: avisam e não executam.
document.addEventListener('click', (e) => {
  if (!leituraAtiva() || !e.target || !e.target.closest) return;
  const b = e.target.closest('button, label.ghost-btn, [data-bkp]');
  if (!b) return;
  let livre = null;
  if (b.closest('#view-config')) livre = LEITURA_LIBERA_CONFIG;
  else if (b.closest('#modal-objeto')) livre = LEITURA_LIBERA_PRODUTO;
  else if (b.closest('#modal-orcamento')) livre = LEITURA_LIBERA_ORC;
  if (livre === null || b.matches(livre) || b.closest('.help-q')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  avisoBloqueioEdicao(motivoBloqueioEdicao());
}, true);
