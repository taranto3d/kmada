// ============================================================
// Planos (Demo / Básico / Premium): constantes, textos, links de assinatura, faixa do topo, escolha de plano e limites do Demo.
//
//  - NÃO há preço escrito aqui: preços e links vêm de planos-config.js (editável pelo dono; vazio = oculto).
//  - Quem decide o plano é o TOKEN assinado do servidor de licenças (licenca.js → planoAtual()). Este arquivo só mostra e aplica regras.
//  - Quem decide se pode editar é permissoes.js (podeEditar), que usa planoAtual() e as constantes daqui.
// ============================================================

// Demo = tudo do Premium, sem limite de produtos ou orçamentos (decisão do dono). DIAS é só informativo: o fim real do teste vem do token do servidor.
// Quando o teste acaba, o programa TRAVA (tela de fim do teste: assinar, usar outra chave ou exportar os dados). Ver planoDemoTravado().
const PLANOS_LIMITES_DEMO = { DIAS: 7 };
const PLANOS_AVISO_DIAS = 7;            // faixa "faltam N dias" a partir de quantos dias restantes
const PLANOS_NOMES = { demo: 'Demo', basico: 'Básico', premium: 'Premium' };

function planosEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function planosProduto() { return (typeof PRODUTO !== 'undefined' && PRODUTO.nome) ? PRODUTO.nome : 'Kmada'; }
function planoNomeNivel(n) { return PLANOS_NOMES[n] || PLANOS_NOMES.premium; }
function planosPlural(n, um, varios) { return n === 1 ? um : varios; }

// PDF do orçamento: Demo e Básico SEMPRE levam "Feito com <produto>" + logo K pequeno. Premium: ligado por padrão, pode desligar.
// Plano vencido/cancelado, qualquer nível: a marca é obrigatória (quem não está pagando não usa o benefício do Premium).
function planoMarcaPdfObrigatoria(p) {
  p = p || (typeof planoAtual === 'function' ? planoAtual() : null);
  if (!p) return true;
  return p.nivel !== 'premium' || !!p.vencido || p.motivo === 'sem_licenca';
}

// ---------------------------------------------------------------- textos dos planos (sem preço)
function planosCatalogo() {
  return [
    { nivel: 'demo', nome: 'Demo', linhas: [`Teste grátis por ${PLANOS_LIMITES_DEMO.DIAS} dias`, 'Tudo do Premium, sem limites, para você conhecer', 'Ao fim do teste, o programa pausa até você assinar (seus dados ficam guardados)'] },
    { nivel: 'basico', nome: 'Básico', linhas: ['Calcular e orçar: produtos e custos sem limite', 'Orçamentos em PDF', 'Clientes, pedidos, filamento e painel básico'] },
    { nivel: 'premium', nome: 'Premium', linhas: ['Tudo do Básico', 'Gestão de vendas: recebimentos, despesas, lucro real, metas, cobrança e clientes avançados', 'Importar do fatiador (.gcode / .3mf): preenche tempo, gramas e material sozinho', 'Acesso pelo celular, MacBook e navegador, com sincronização na nuvem'] },
  ];
}

// ---------------------------------------------------------------- recursos por plano (FONTE ÚNICA)
// Premium e Demo liberam tudo (inclusive a nuvem e o acesso pelo navegador). O Básico não libera a "gestão de vendas" nem a importação do fatiador: estes 6 grupos. O resto (produtos, custos, aviso de reajuste, orçamentos + PDF,
// pedidos com situação simples, cadastro de clientes com histórico e anotações, filamento, painel básico, backup) é de todos os planos.
const PLANOS_RECURSOS = {
  recebimentos: { nome: 'Recebimentos e contas a receber', desc: 'Registre entradas e pagamentos de cada pedido, veja quem ainda deve, o que está atrasado e gere recibo em PDF.',
    inclui: ['aba “A receber”', 'registrar pagamentos', 'recibo em PDF', 'situação de pagamento e vencimento nos pedidos', 'entrada sugerida'] },
  financeiro: { nome: 'Despesas, lucro real e metas', desc: 'Lance suas despesas e veja o lucro real do mês, a meta mensal, o limite do MEI, as vendas por canal e as planilhas (CSV) para o contador.',
    inclui: ['aba “Despesas”', 'lucro real', 'meta mensal', 'limite do MEI', 'vendas por canal', 'exportação CSV'] },
  funil: { nome: 'Cobrança e funil de vendas', desc: 'Veja quem você precisa cobrar, copie mensagens prontas ou abra o WhatsApp com o texto pronto, e acompanhe orçamentos e pedidos em quadro.',
    inclui: ['“Para cobrar”', 'modelos de mensagem e WhatsApp', 'quadro de pedidos e de orçamentos'] },
  clientes: { nome: 'Clientes avançados', desc: 'Classifique clientes por tipo e origem, filtre, veja o ranking de compras, o ticket médio e quem está sem comprar para reativar.',
    inclui: ['tipo e origem', 'filtros e ordens', 'ranking de compras', '“Para reativar”'] },
  fatiador: { nome: 'Importar do fatiador', desc: 'Escolha o arquivo do fatiador (.gcode ou .3mf fatiado, de Bambu Studio, Orca, PrusaSlicer ou Cura) e o programa preenche sozinho o tempo de impressão, as gramas, o material, as peças da placa e a miniatura.',
    inclui: ['botão “Importar do fatiador” no produto', '.gcode e .3mf fatiado', 'tempo, gramas, material e miniatura'] },
  nuvem: { nome: 'Sincronização na nuvem e celular', desc: 'Use o Kmada no celular, no MacBook, no navegador de qualquer aparelho e em mais de um computador com os mesmos dados, sincronizados sozinhos. A cópia na nuvem é criptografada com uma senha que só você conhece, e você pode desligar e apagá-la quando quiser.',
    inclui: ['sincronização automática entre aparelhos', 'acesso pelo celular, MacBook e navegador', 'pergunta qual versão manter se o mesmo item for alterado nos dois lados'] },
  gestao: { nome: 'Configurações de gestão', desc: 'Metas, limite do MEI, prazos de cobrança e reativação e modelos de mensagem. Fazem parte da gestão de vendas.', inclui: ['Configurações → Gestão e metas'] },
};
// Quais recursos cada nível libera. Nível desconhecido já vira 'basico' em planoAtual(); sem licença (nivel nulo) não restringe (o app nem abre).
const PLANOS_MATRIZ = {
  demo: { recebimentos: true, financeiro: true, funil: true, clientes: true, gestao: true, fatiador: true, nuvem: true },
  basico: { recebimentos: false, financeiro: false, funil: false, clientes: false, gestao: false, fatiador: false, nuvem: false },
  premium: { recebimentos: true, financeiro: true, funil: true, clientes: true, gestao: true, fatiador: true, nuvem: true },
};
function recursoLiberado(id) {
  if (!PLANOS_RECURSOS[id]) return true;
  let p = null; try { p = typeof planoAtual === 'function' ? planoAtual() : null; } catch (e) { p = null; }
  if (!p || !p.nivel || !PLANOS_MATRIZ[p.nivel]) return true;
  return PLANOS_MATRIZ[p.nivel][id] !== false;
}
// Dados de gestão que já existem (por exemplo, de quando o aluno era Premium): continuam visíveis, só para consulta, no Básico.
function recursoTemDados(id) {
  const s = (typeof state !== 'undefined' && state) ? state : {};
  const pagamentos = (s.pedidos || []).some((p) => (p.pagamentos || []).length > 0);
  if (id === 'recebimentos') return pagamentos;
  if (id === 'financeiro') return (s.despesas || []).length > 0 || pagamentos;
  return false;
}
function recursoPlanoNome() { const p = planoAtual(); return p && p.nivel ? planoNomeNivel(p.nivel) : ''; }

function planosOpcoesPara(origem) {
  const todas = planosLinksDisponiveis();
  if (origem === 'premium') { const so = todas.filter((o) => o.nivel === 'premium'); if (so.length) return so; }
  return todas;
}
// Rótulo do botão nas áreas Premium (some se o dono não configurou link).
function recursoRotuloBotao() { const p = planoAtual(); return p && p.nivel === 'basico' && !p.somenteLeitura ? 'Conhecer o Premium' : 'Mudar de plano'; }

// Aviso curto (toast) ao tentar usar um recurso do Premium. Sem janela, sem insistir.
function recursoAviso(id) {
  const r = PLANOS_RECURSOS[id]; if (!r) return;
  if (typeof leituraAtiva === 'function' && leituraAtiva()) { avisoBloqueioEdicao(motivoBloqueioEdicao()); return; }   // plano vencido/cancelado: vale o aviso de somente leitura
  const botao = planoTemLink() ? { texto: recursoRotuloBotao(), fn: () => planoAssinar('premium') } : null;
  if (typeof avisoToast === 'function') avisoToast(`Recurso do plano Premium: ${r.nome}.`, 'aviso', botao);
}
// Devolve true se pode usar; senão mostra o aviso e devolve false.
function guardaRecurso(id) { if (recursoLiberado(id)) return true; recursoAviso(id); return false; }

// Selo discreto e painel curto das áreas Premium vistas no Básico.
function recursoSeloHtml() { return '<span class="selo-premium">Premium</span>'; }
function recursoPainelHtml(id, opcoes) {
  const r = PLANOS_RECURSOS[id]; if (!r) return '';
  opcoes = opcoes || {};
  const botao = planoTemLink() ? `<button type="button" class="ghost-btn small" data-plano-acao="premium">${planosEsc(recursoRotuloBotao())}</button>` : '';
  const dados = opcoes.comDados ? '<p class="hint">Os lançamentos que você já fez continuam aqui para consulta. Para fazer novos, use o plano Premium.</p>' : '';
  return `<div class="recurso-painel" role="note"><div class="recurso-painel-txt"><strong>${recursoSeloHtml()} ${planosEsc(opcoes.titulo || r.nome)}</strong><p>${planosEsc(opcoes.desc || r.desc)}</p>${dados}</div>${botao ? `<div class="recurso-painel-acao">${botao}</div>` : ''}</div>`;
}
// Linha única (nota) para colocar no alto de uma aba que mistura recursos básicos e Premium.
function recursoNotaHtml(id, texto) {
  const r = PLANOS_RECURSOS[id]; if (!r) return '';
  const botao = planoTemLink() ? `<button type="button" class="link-btn" data-plano-acao="premium">${planosEsc(recursoRotuloBotao())}</button>` : '';
  return `<p class="recurso-nota" role="note">${recursoSeloHtml()} <span>${planosEsc(texto || (r.nome + ': ' + r.inclui.join(', ') + '.'))}</span> ${botao}</p>`;
}

const PLANOS_TEXTO_LEITURA = 'Se o plano vencer ou for cancelado, o programa fica em modo somente leitura: você continua vendo tudo, exportando backup e abrindo PDFs, mas não cria nem edita nada. Seus dados nunca são apagados. Ao passar do Premium para o Básico, a gestão de vendas que você já lançou continua visível, só para consulta.';

// ---------------------------------------------------------------- links de assinatura (planos-config.js)
function planosCfg() { return (typeof PLANOS_CONFIG !== 'undefined' && PLANOS_CONFIG) ? PLANOS_CONFIG : { links: {}, precos: {}, suporteEmail: '' }; }
function planoUrlOk(u) { return typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u.trim()); }
const PLANOS_OPCOES = [
  { chave: 'basico', titulo: 'Básico mensal', nivel: 'basico', desc: 'Calcular e orçar, clientes e pedidos' },
  { chave: 'premium', titulo: 'Premium mensal', nivel: 'premium', desc: 'Gestão de vendas; nuvem, celular e navegador' },
  { chave: 'basicoAnual', titulo: 'Básico anual', nivel: 'basico', desc: 'Calcular e orçar, clientes e pedidos' },
  { chave: 'premiumAnual', titulo: 'Premium anual', nivel: 'premium', desc: 'Gestão de vendas; nuvem, celular e navegador' },
  { chave: 'vitalicio', titulo: 'Premium vitalício', nivel: 'premium', desc: 'Pagamento único; gestão de vendas; nuvem, celular e navegador' },
];
// Opções que o dono configurou (link https válido). Vazio = nenhuma → nenhum botão "Assinar" aparece.
function planosLinksDisponiveis() {
  const c = planosCfg(); const links = c.links || {}; const precos = c.precos || {};
  return PLANOS_OPCOES.filter((o) => planoUrlOk(links[o.chave])).map((o) => Object.assign({ url: String(links[o.chave]).trim(), preco: String(precos[o.chave] || '').trim() }, o));
}
function planosLinkGeral() { const u = (planosCfg().links || {}).planos; return planoUrlOk(u) ? String(u).trim() : ''; }
function planoTemLink() { return planosLinksDisponiveis().length > 0 || !!planosLinkGeral(); }

// Abre no navegador do computador, SÓ por clique do usuário (ninguém chama isto sozinho). Só https://.
async function planoAbrirUrl(url) {
  if (!planoUrlOk(url)) return false;
  if (typeof licencaMarcarCliqueAssinar === 'function') licencaMarcarCliqueAssinar();
  try { await Neutralino.os.open(url.trim()); return true; }
  catch (e) { console.error('Falha ao abrir o link', e); alert('Não consegui abrir o navegador. Copie este endereço e cole no navegador:\n\n' + url.trim()); return false; }
}

// "Assinar / Renovar / Mudar de plano": com um só link abre direto; com vários, mostra a escolha.
function planoAssinar(origem) {
  const ops = planosOpcoesPara(origem);
  if (!ops.length) { const g = planosLinkGeral(); if (g) planoAbrirUrl(g); return; }
  if (ops.length === 1 && !planosLinkGeral()) { planoAbrirUrl(ops[0].url); return; }
  planoAbrirEscolha(origem);
}

function planoAbrirEscolha(origem) {
  if (typeof gModal !== 'function') { const ops = planosLinksDisponiveis(); if (ops[0]) planoAbrirUrl(ops[0].url); return; }
  const p = planoAtual();
  const ops = planosOpcoesPara(origem); const geral = planosLinkGeral();
  const m = gModal(p.nivel && !p.vencido && p.nivel !== 'demo' ? 'Mudar de plano' : 'Escolha o seu plano', 560);
  m.body.innerHTML = `<p class="hint">Você será levado ao site de pagamento, no seu navegador. Depois de assinar, volte aqui e clique em <strong>Já assinei</strong> para o programa liberar o plano (sua chave continua a mesma).</p>
    <div class="plano-opcoes">${ops.map((o, i) => `<div class="plano-opcao"><div class="plano-opcao-info"><strong>${planosEsc(o.titulo)}</strong><small>${planosEsc(o.desc)}${o.preco ? ' · ' + planosEsc(o.preco) : ''}</small></div><button type="button" class="ghost-btn small" data-plano-i="${i}">Assinar</button></div>`).join('')}
    ${geral ? `<div class="plano-opcao"><div class="plano-opcao-info"><strong>Ver todos os planos</strong><small>Abre a página de planos</small></div><button type="button" class="ghost-btn small" data-plano-geral="1">Abrir</button></div>` : ''}</div>`;
  m.body.querySelectorAll('[data-plano-i]').forEach((b) => b.addEventListener('click', () => planoAbrirUrl(ops[Number(b.dataset.planoI)].url)));
  const bg = m.body.querySelector('[data-plano-geral]'); if (bg) bg.addEventListener('click', () => planoAbrirUrl(geral));
  gBotao(m.footer, 'Já assinei', 'ghost-btn', async () => { m.fechar(); await planoJaAssinei(); });
  gBotao(m.footer, 'Fechar', 'ghost-btn', m.fechar);
}

// "Já assinei / Já renovei": pergunta ao servidor (renovar) e atualiza a tela com o resultado.
async function planoJaAssinei() {
  if (typeof licencaAtualizarPlano !== 'function') return;
  const r = await licencaAtualizarPlano();
  const p = planoAtual();
  if (r && r.ok && !p.somenteLeitura) avisoToast(`Plano atualizado: ${p.plano || planoNomeNivel(p.nivel)}.`, 'ok');
  else if (r && r.codigo === 'sem_conexao') avisoToast(r.mensagem || 'Sem conexão com o servidor de licenças. Tente de novo.', 'aviso');
  else if (r && r.codigo === 'relogio') avisoToast(r.mensagem, 'aviso');
  else if (p.somenteLeitura) avisoToast('Ainda não encontramos um plano ativo para a sua chave. A liberação pode levar alguns minutos depois do pagamento; tente de novo em instantes. Se recebeu uma chave nova, digite-a em Configurações → Sobre.', 'aviso');
  else avisoToast('Seu plano continua o mesmo.', 'ok');
}

// Rótulo do botão principal da faixa/Sobre conforme a situação.
// ---------------------------------------------------------------- fim do Demo: trava total
// Demo vencido (o servidor/token disse que acabou) = programa travado por uma tela cheia. Só sobram: assinar, "já assinei", usar outra chave e exportar os dados (backup).
function planoDemoTravado(p) { p = p || planoAtual(); return p.nivel === 'demo' && p.somenteLeitura && p.motivo !== 'sem_licenca'; }
function planoTravaRender() {
  let el = document.getElementById('demo-fim');
  const travar = planoDemoTravado();
  document.body.classList.toggle('demo-travado', travar);
  if (!travar) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'demo-fim'; el.className = 'demo-fim'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'demo-fim-t');
    document.body.appendChild(el);
  }
  const p = planoAtual(); const link = planoTemLink(); const fim = p.fim ? ` em ${planosFim(p)}` : '';
  el.innerHTML = `<div class="demo-fim-caixa">
    <h2 id="demo-fim-t">Seu teste grátis terminou${planosEsc(fim)}</h2>
    <p>Gostou? Assine um plano para continuar usando o ${planosEsc(planosProduto())} com tudo o que você já criou. Nada foi apagado: seus produtos, orçamentos e clientes continuam guardados e voltam assim que você assinar.</p>
    <div class="demo-fim-acoes">
      ${link ? '<button type="button" class="primary-btn" data-demofim="assinar">Assinar</button>' : ''}
      <button type="button" class="ghost-btn" data-demofim="renovei">Já assinei, atualizar</button>
      <button type="button" class="ghost-btn" data-demofim="chave">Usar outra chave</button>
    </div>
    <p class="hint">Quer levar os seus dados com você? Eles são seus.</p>
    <div class="demo-fim-acoes"><button type="button" class="ghost-btn" data-demofim="exportar">Exportar meus dados (backup)</button></div>
  </div>`;
  el.hidden = false;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('[data-demofim]'); if (!b) return;
  const a = b.dataset.demofim;
  if (a === 'assinar') planoAssinar('demofim');
  else if (a === 'renovei') { b.disabled = true; try { await planoJaAssinei(); } finally { b.disabled = false; } }
  else if (a === 'chave') { if (typeof licencaAbrirTela === 'function') licencaAbrirTela({ modo: 'trocar', onOk: () => planoAtualizarUI() }); }
  else if (a === 'exportar') {
    b.disabled = true;
    try { const bk = await montarBackupCompleto(); baixarJson(bk, `backup_${nomePastaLocal().toLowerCase()}_${bkpHoje()}.json`); avisoToast('Backup exportado para a sua pasta de Downloads, com as fotos incluídas.', 'ok'); }
    catch (err) { console.error('Exportação falhou', err); avisoToast('Não foi possível exportar o backup.', 'aviso'); }
    finally { b.disabled = false; }
  }
});

function planoRotuloAssinar(p) {
  if (p.somenteLeitura && p.motivo !== 'sem_licenca') return p.nivel === 'demo' ? 'Assinar' : 'Renovar';
  if (p.nivel === 'demo') return 'Assinar';
  if (p.fim && p.diasRestantes != null && p.diasRestantes <= PLANOS_AVISO_DIAS) return 'Renovar';
  return 'Mudar de plano';
}

// ---------------------------------------------------------------- textos de situação
function planosFim(p) { return p.fim ? LicencaCore.dataBRBrasilia(p.fim) : ''; }
function planosQuando(p) {
  if (p.diasRestantes === 0) return 'termina hoje';
  return `${planosPlural(p.diasRestantes, 'resta', 'restam')} ${p.diasRestantes} ${planosPlural(p.diasRestantes, 'dia', 'dias')}`;
}
// Texto da faixa do topo (ou null = sem faixa).
function planoTextoFaixa(p) {
  if (p.motivo === 'sem_licenca') return null;
  if (p.somenteLeitura) {
    const nome = p.nivel === 'demo' ? 'Teste grátis encerrado' : (p.motivo === 'revogada' ? 'Assinatura cancelada' : 'Assinatura vencida');
    return p.nivel === 'demo' ? { tom: 'vencida', forte: `${nome}.`, resto: 'Assine para continuar; seus dados estão guardados.' } : { tom: 'vencida', forte: `${nome} — modo somente leitura.`, resto: 'Você pode ver e exportar tudo, mas não criar nem editar.' };
  }
  if (p.fim && p.diasRestantes != null && p.diasRestantes <= PLANOS_AVISO_DIAS) {
    if (p.nivel === 'demo') return { tom: 'aviso', forte: `Teste grátis: ${planosQuando(p)}`, resto: `(até ${planosFim(p)}). Seus dados ficam guardados.` };
    return { tom: 'aviso', forte: `Plano ${planoNomeNivel(p.nivel)}: ${p.diasRestantes === 0 ? 'vence hoje' : 'vence em ' + p.diasRestantes + ' ' + planosPlural(p.diasRestantes, 'dia', 'dias')}`, resto: `(${planosFim(p)}).` };
  }
  return null;
}
// Mensagem completa (aviso ao tentar editar / Sobre).
function planoMensagemLeitura(p, curta) {
  const fim = p.fim ? ` em ${planosFim(p)}` : '';
  if (p.nivel === 'demo') return curta ? 'O teste grátis terminou. Assine um plano para continuar; seus dados estão guardados.' : `Seu teste grátis terminou${fim}. O programa fica pausado até você assinar um plano; você ainda pode exportar seus dados. Nada do que você criou é apagado.`;
  if (p.motivo === 'revogada') return curta ? 'Licença cancelada: o programa está em modo somente leitura.' : 'Esta licença foi cancelada. O programa está em modo somente leitura: você pode ver tudo e exportar seus dados, mas não criar nem editar. Para regularizar, renove ou fale com o suporte.';
  return curta ? 'Assinatura vencida: o programa está em modo somente leitura. Renove para criar e editar.' : `Sua assinatura venceu${fim}. O programa está em modo somente leitura: você pode ver tudo e exportar seus dados, mas não criar nem editar. Renove para continuar — nada do que você criou é apagado.`;
}

// ---------------------------------------------------------------- limites do Demo
// O Demo NÃO tem mais limite de produtos ou orçamentos. As funções ficam só porque permissoes.js e guia.js ainda perguntam; sempre "não atingiu".
function planoLimiteAtingido() { return false; }

// ---------------------------------------------------------------- faixa do topo
function atualizarFaixaPlano() {
  const el = document.getElementById('faixa-plano');
  if (!el) return;
  const p = planoAtual();
  document.body.classList.toggle('somente-leitura', !!(p.somenteLeitura && p.motivo !== 'sem_licenca'));
  const f = planoTextoFaixa(p);
  if (!f) { el.hidden = true; el.textContent = ''; return; }
  const link = planoTemLink();
  const botoes = [];
  if (link) botoes.push(`<button type="button" class="ghost-btn small" data-faixa="assinar">${planosEsc(planoRotuloAssinar(p))}</button>`);
  if (f.tom === 'vencida') {
    botoes.push('<button type="button" class="ghost-btn small" data-faixa="renovei">Já renovei</button>');
    botoes.push('<button type="button" class="link-btn" data-faixa="chave">Usar outra chave</button>');
  }
  el.className = 'faixa-plano faixa-plano-' + f.tom;
  el.innerHTML = `<span class="faixa-plano-txt"><strong>${planosEsc(f.forte)}</strong> ${planosEsc(f.resto)}</span><span class="faixa-plano-acoes">${botoes.join('')}</span>`;
  el.hidden = false;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-faixa], [data-plano-acao]'); if (!b) return;
  const a = b.dataset.faixa || b.dataset.planoAcao;
  if (a === 'assinar') planoAssinar('faixa');
  else if (a === 'premium') planoAssinar('premium');
  else if (a === 'renovei') planoJaAssinei();
  else if (a === 'chave') { if (typeof licencaAbrirTela === 'function') licencaAbrirTela({ modo: 'trocar', onOk: () => planoAtualizarUI() }); }
});

// Redesenha tudo que depende do plano (faixa, avisos, Sobre, campos travados). Chamado quando o plano muda.
let _planoUltimaAssinatura = '';
function planoAssinaturaEstado() { const p = planoAtual(); return [p.nivel, p.somenteLeitura, p.motivo, p.fim, p.diasRestantes].join('|'); }
function planoAtualizarUI() {
  _planoUltimaAssinatura = planoAssinaturaEstado();
  atualizarFaixaPlano();
  if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca();
  if (typeof renderSobre === 'function') { const box = document.getElementById('sobre-box'); if (box && box.offsetParent) renderSobre(true); }
  if (typeof atualizarControleMarcaPdf === 'function') atualizarControleMarcaPdf();
  if (typeof gestaoAtualizar === 'function') gestaoAtualizar();
  if (typeof renderConfigGestao === 'function') renderConfigGestao();
  if (typeof leituraAplicar === 'function') leituraAplicar();
  planoTravaRender();
}
// Chamado por quem reavalia o token (licencaReverificar): só redesenha se algo mudou (virou vencido, mudou o nível, mudou o dia).
function planoVerificarMudanca() { if (planoAssinaturaEstado() !== _planoUltimaAssinatura) planoAtualizarUI(); }

// ---------------------------------------------------------------- Configurações → Sobre: plano, validade e o que cada plano inclui
function planoSobreHtml() {
  const p = planoAtual();
  const link = planoTemLink();
  const sit = p.motivo === 'sem_licenca' ? 'Programa ainda não ativado.'
    : p.somenteLeitura ? (p.nivel === 'demo' ? 'Teste grátis encerrado' : (p.motivo === 'revogada' ? 'Cancelada (somente leitura)' : 'Vencida (somente leitura)'))
      : 'Ativo';
  let validade = 'sem data de validade';
  if (p.fim) validade = `${planosFim(p)}${p.somenteLeitura ? '' : (p.diasRestantes === 0 ? ' (termina hoje)' : ` (${p.diasRestantes} ${planosPlural(p.diasRestantes, 'dia restante', 'dias restantes')})`)}`;
  const cat = planosCatalogo();
  const precos = planosCfg().precos || {};
  const precoNivel = (n) => { const ks = n === 'basico' ? ['basico', 'basicoAnual'] : n === 'premium' ? ['premium', 'premiumAnual', 'vitalicio'] : []; return ks.map((k) => (planosLinksDisponiveis().some((o) => o.chave === k) ? String(precos[k] || '').trim() : '')).filter(Boolean); };
  const botoes = [];
  if (link && p.motivo !== 'sem_licenca') botoes.push(`<button type="button" class="ghost-btn small" data-plano-acao="assinar">${planosEsc(planoRotuloAssinar(p))}</button>`);
  if (p.motivo !== 'sem_licenca') botoes.push('<button type="button" class="ghost-btn small" id="btn-plano-atualizar">Já assinei, atualizar meu plano</button>');
  if (p.somenteLeitura && p.motivo !== 'sem_licenca') botoes.push('<button type="button" class="ghost-btn small" data-plano-acao="chave">Usar outra chave</button>');
  return `<div class="plano-bloco">
    <div class="sobre-grid">
      <div><small>Plano</small><strong>${planosEsc(p.plano || (p.nivel ? planoNomeNivel(p.nivel) : '—'))}</strong></div>
      <div><small>Situação</small><strong>${planosEsc(sit)}</strong></div>
      <div><small>Validade</small><strong>${planosEsc(validade)}</strong></div>
    </div>
    ${p.somenteLeitura && p.motivo !== 'sem_licenca' ? `<div class="g-alert g-alert-red">${planosEsc(planoMensagemLeitura(p))}</div>` : ''}
    ${botoes.length ? `<div class="storage-actions plano-botoes">${botoes.join('')}</div>` : ''}
    <h3>O que cada plano inclui</h3>
    <div class="plano-cards">${cat.map((c) => {
    const pr = precoNivel(c.nivel);
    return `<div class="plano-card${c.nivel === p.nivel && !p.somenteLeitura ? ' atual' : ''}"><h4>${planosEsc(c.nome)}${c.nivel === p.nivel && !p.somenteLeitura ? ' <span class="lic-tag">seu plano</span>' : ''}</h4>${pr.length ? `<p class="plano-preco">${pr.map(planosEsc).join(' · ')}</p>` : ''}<ul>${c.linhas.map((l) => `<li>${planosEsc(l)}</li>`).join('')}</ul></div>`;
  }).join('')}</div>
    <p class="hint">${planosEsc(PLANOS_TEXTO_LEITURA)}</p>
  </div>`;
}
function planoSobreLigar() {
  const b = document.getElementById('btn-plano-atualizar');
  if (b) b.addEventListener('click', async () => { b.disabled = true; try { await planoJaAssinei(); } finally { b.disabled = false; } });
}
