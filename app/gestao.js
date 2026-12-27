// ============================================================
// Aba "Orçamentos e Pedidos": orçamentos com status, pedidos de produção,
// clientes, filamento necessário e painel de resultados.
//
// Tudo é guardado no estado único `state` (dados.json):
//   orcamentos[]   orçamentos (status, itens com custo/horas/filamento)
//   pedidos[]      pedidos de produção
//   clientes[]     cadastro de clientes
//   filamento      { disponivel: { materialId: gramas } }  (marcador simples)
//   orcamentoConfig  dados do negócio, Pix, produção
//
// Carregado ANTES do app.js: só declarações e ligações de botões; o estado
// (state, state...) só é usado quando o usuário interage.
// ============================================================

const $g = (id) => document.getElementById(id);
let gAba = 'orcamentos';
let gFiltro = 'todos';
let gBusca = '';
let gMes = ''; // 'AAAA-MM' do painel

const G_STATUS = {
  rascunho: { nome: 'Rascunho', cor: 'var(--st-rascunho)' },   // cores dos selos: tokens --st-* em app.css
  enviado: { nome: 'Enviado', cor: 'var(--st-enviado)' },
  aprovado: { nome: 'Aprovado', cor: 'var(--st-aprovado)' },
  recusado: { nome: 'Recusado', cor: 'var(--st-recusado)' },
};
const G_PED_STATUS = {
  fila: 'Na fila', imprimindo: 'Imprimindo', pronto: 'Pronto', entregue: 'Entregue',
};

// ---------------- utilidades ----------------
function gFmtG(n) { return Math.round(Number(n) || 0).toLocaleString('pt-BR') + ' g'; }
function gFmtH(h) {
  const t = Math.round((Number(h) || 0) * 60);
  const hh = Math.floor(t / 60), mm = t % 60;
  return hh ? (mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h`) : `${mm}min`;
}
function gHojeDate() { const d = new Date(); d.setHours(12, 0, 0, 0); return d; }
function gDiasAte(iso) {
  const d = orcParseISO(iso);
  if (!d) return null;
  return Math.round((d - gHojeDate()) / 86400000);
}
function gISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function gSomaDias(iso, dias) { const d = orcParseISO(iso) || gHojeDate(); d.setDate(d.getDate() + dias); return gISO(d); }
function gRid() { return Math.random().toString(36).slice(2, 8); }

function gMateriais() { return (state && state.settings && state.settings.materiais) || []; }
function gCorMaterial(id) { return corPontoHtml(gMateriais().find((x) => x.id === id)); }
function gNomeMaterial(id) { const m = gMateriais().find((x) => x.id === id); return m ? m.nome : '(material removido)'; }

function gOrcTotal(orc) { return orcCalcTotais(orc.itens || [], orc.desconto, orc.frete).total; }
function gOrcValidoAte(orc) { return orcValidoAte(orc.data, orc.validadeDias); }
// Está "vigente"? (enviado/rascunho ainda dentro da validade)
function gOrcVencido(orc) {
  if (orc.status === 'aprovado' || orc.status === 'recusado') return false;
  const d = gOrcValidoAte(orc);
  return !!d && d < new Date(new Date().setHours(0, 0, 0, 0));
}

// Item de orçamento/pedido -> custo, horas e consumo de 1 unidade (usa a
// "fotografia" salva; se faltar, tenta calcular a partir do objeto).
function gDadosDoItem(it) {
  if (it.consumo && Object.keys(it.consumo).length && it.horas != null) return { custo: it.custo || 0, horas: it.horas || 0, consumo: it.consumo };
  const obj = (state.objetos || []).find((o) => o.id === it.objId);
  if (obj) {
    try {
      const b = calcularCusto(obj, state.settings);
      return { custo: it.custo || b.subtotal, horas: it.horas || b.horasPorPeca, consumo: orcConsumoDoObjeto(obj) };
    } catch (e) { /* segue */ }
  }
  return { custo: it.custo || 0, horas: it.horas || 0, consumo: it.consumo || {} };
}

// Soma horas e filamento de uma lista de itens {qtd,...}
function gTotaisItens(itens) {
  const consumo = {}; let horas = 0;
  (itens || []).forEach((it) => {
    const d = gDadosDoItem(it); const q = Number(it.qtd) || 0;
    horas += d.horas * q;
    Object.entries(d.consumo).forEach(([m, g]) => { consumo[m] = (consumo[m] || 0) + g * q; });
  });
  return { horas, consumo };
}

// ---------------- janelinhas simples ----------------
// Acessíveis: role="dialog", Esc fecha, o foco entra na janela e volta para quem a abriu.
let _gModalId = 0;
function gModal(titulo, largura) {
  const ov = document.createElement('div');
  const idTit = 'gmodal-tit-' + (++_gModalId);
  const abriu = document.activeElement;
  ov.className = 'modal-overlay';
  ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="${idTit}" style="width:min(${largura || 520}px,94vw);height:auto;"><header class="modal-header"><h2 id="${idTit}"></h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></header><div class="modal-body"></div><footer class="modal-footer"></footer></div>`;
  ov.querySelector('h2').textContent = titulo;
  document.body.appendChild(ov);
  const onKey = (e) => { if (e.key === 'Escape' && ov.isConnected && ov === [...document.querySelectorAll('.modal-overlay')].pop()) { e.stopPropagation(); fechar(); } };
  const fechar = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); if (abriu && abriu.isConnected && abriu.focus) { try { abriu.focus(); } catch (e) { /* ignora */ } } };
  document.addEventListener('keydown', onKey, true);
  ov.querySelector('[data-x]').addEventListener('click', fechar);
  setTimeout(() => { const campo = ov.querySelector('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea'); if (campo && !ov.contains(document.activeElement)) campo.focus(); else if (!ov.contains(document.activeElement)) ov.querySelector('[data-x]').focus(); }, 0);
  return { ov, body: ov.querySelector('.modal-body'), footer: ov.querySelector('.modal-footer'), fechar };
}
function gBotao(footer, texto, cls, fn) {
  const b = document.createElement('button'); b.className = cls; b.textContent = texto; b.addEventListener('click', fn); footer.appendChild(b); return b;
}

// ============================================================
// Clientes
// ============================================================
let gCliTipo = '', gCliOrigem = '', gCliOrdem = 'nome';
const G_ORDENS_CLIENTE = { nome: 'Nome (A–Z)', ranking: 'Ranking de compras', recente: 'Compra mais recente', saldo: 'Maior saldo a receber' };
const gSecAberta = { reativar: false, cobrar: true };     // seções recolhíveis: lembra se estavam abertas

function gClienteUpsert(c, idSel) {
  if (!c || !c.nome) return '';
  const lista = state.clientes;
  let alvo = idSel ? lista.find((x) => x.id === idSel) : null;
  if (!alvo) {
    const nome = c.nome.trim().toLowerCase();
    alvo = lista.find((x) => (x.nome || '').trim().toLowerCase() === nome && (!c.telefone || !x.telefone || x.telefone === c.telefone));
  }
  if (!alvo) {
    alvo = { id: 'cli_' + Date.now() + gRid(), tipo: 'consumidor', origem: '', anotacoes: '', ultimaReativacao: '' };
    lista.push(alvo);
  }
  alvo.nome = c.nome; alvo.telefone = c.telefone || ''; alvo.email = c.email || '';
  alvo.doc = c.doc || ''; alvo.endereco = c.endereco || '';
  ['tipo', 'origem', 'anotacoes'].forEach((k) => { if (c[k] !== undefined) alvo[k] = c[k]; });   // campos novos: só mudam quando informados
  return alvo.id;
}

// Orçamentos do cliente (compatível com a versão anterior da tela).
function gClienteStats(cli) {
  const os = (state.orcamentos || []).filter((o) => o.clienteId === cli.id);
  const aprov = os.filter((o) => o.status === 'aprovado');
  return { n: os.length, aprovados: aprov.length, total: aprov.reduce((s, o) => s + gOrcTotal(o), 0) };
}

function gOpcoes(mapa, atual, vazio) {
  return (vazio !== undefined ? `<option value="">${escapeHtml(vazio)}</option>` : '') + Object.entries(mapa).map(([k, v]) => `<option value="${k}"${k === atual ? ' selected' : ''}>${escapeHtml(v)}</option>`).join('');
}

function gHistoricoCliente(c) {
  const linhas = [];
  (state.orcamentos || []).filter((o) => o.clienteId === c.id).forEach((o) => linhas.push({ data: o.data, txt: `Orçamento Nº ${orcPad(o.numero)} · ${(G_STATUS[o.status || 'rascunho'] || G_STATUS.rascunho).nome} · ${orcMoeda(gOrcTotal(o))}` }));
  finPedidosDoCliente(c).forEach((p) => { const r = finPedResumo(p); linhas.push({ data: p.data, txt: `Pedido Nº ${orcPad(p.numero)} · ${G_PED_STATUS[p.status] || p.status} · ${finMoedaC(r.totalC)} · pagamento: ${FIN_SITUACAO[r.situacao].toLowerCase()}` }); });
  linhas.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  return linhas;
}

function gEditarCliente(id) {
  if ((!id || !leituraAtiva()) && !guardaEdicao()) return;      // cliente novo: bloqueado. Cliente existente em somente leitura da assinatura: abre para consulta (campos desativados, sem salvar)
  const c = id ? state.clientes.find((x) => x.id === id) : { nome: '', telefone: '', email: '', doc: '', endereco: '', tipo: 'consumidor', origem: '', anotacoes: '' };
  if (!c) return;
  const gCliExtrasLiberado = recursoLiberado('clientes');
  const m = gModal(id ? (podeEditar() ? 'Editar cliente' : 'Cliente (somente leitura)') : 'Novo cliente', 560);
  const hist = id ? gHistoricoCliente(c) : [];
  m.body.innerHTML = `
    <div class="field-row"><label for="gc-nome">Nome *</label><input type="text" id="gc-nome" value="${escapeAttr(c.nome)}" /></div>
    <div class="field-grid">
      <div class="field-row"><label for="gc-tel">Telefone / WhatsApp</label><input type="text" id="gc-tel" value="${escapeAttr(c.telefone)}" /></div>
      <div class="field-row"><label for="gc-email">E-mail</label><input type="text" id="gc-email" value="${escapeAttr(c.email)}" /></div>
      <div class="field-row"><label for="gc-doc">CPF / CNPJ</label><input type="text" id="gc-doc" value="${escapeAttr(c.doc)}" /></div>
    </div>
    <div class="field-row"><label for="gc-end">Endereço / Cidade</label><input type="text" id="gc-end" value="${escapeAttr(c.endereco)}" /></div>
    ${gCliExtrasLiberado ? '' : recursoNotaHtml('clientes', 'Tipo de cliente e como chegou até você fazem parte dos clientes avançados.')}
    ${gCliExtrasLiberado || (c.origem || (c.tipo && c.tipo !== 'consumidor')) ? `<div class="field-grid"${gCliExtrasLiberado ? '' : ' data-recurso="clientes"'}>
      <div class="field-row"><label for="gc-tipo">Tipo de cliente</label><select id="gc-tipo">${gOpcoes(FIN_TIPOS, c.tipo || 'consumidor')}</select></div>
      <div class="field-row"><label for="gc-origem">Como chegou até você</label><select id="gc-origem">${gOpcoes(FIN_ORIGENS, c.origem || '', 'Não informado')}</select></div>
    </div>` : ''}
    <div class="field-row"><label for="gc-anot">Anotações (só você vê; não vão para o PDF nem para o CSV)</label><textarea id="gc-anot" rows="3">${escapeHtml(c.anotacoes || '')}</textarea></div>
    ${id ? `<details class="g-sec g-sec-modal"><summary>Histórico (${hist.length})</summary>${hist.length ? `<ul class="g-hist">${hist.slice(0, 30).map((h) => `<li><span>${escapeHtml(finFmtData(h.data))}</span> ${escapeHtml(h.txt)}</li>`).join('')}</ul>${hist.length > 30 ? '<p class="hint">Mostrando os 30 mais recentes.</p>' : ''}` : '<p class="hint">Nenhum orçamento ou pedido ainda.</p>'}</details>` : ''}`;
  gBotao(m.footer, podeEditar() ? 'Cancelar' : 'Fechar', 'ghost-btn', m.fechar);
  if (podeEditar()) gBotao(m.footer, 'Salvar', 'primary-btn', () => {
    if (!guardaEdicao()) return;
    const nome = m.body.querySelector('#gc-nome').value.trim();
    if (!nome) { alert('Informe o nome.'); return; }
    gClienteUpsert({ nome, telefone: m.body.querySelector('#gc-tel').value.trim(), email: m.body.querySelector('#gc-email').value.trim(), doc: m.body.querySelector('#gc-doc').value.trim(), endereco: m.body.querySelector('#gc-end').value.trim(),
      tipo: gCliExtrasLiberado ? m.body.querySelector('#gc-tipo').value : undefined, origem: gCliExtrasLiberado ? m.body.querySelector('#gc-origem').value : undefined, anotacoes: m.body.querySelector('#gc-anot').value.trim() }, id || null);
    scheduleSave(); m.fechar(); renderGestao();
  });
}

function gClientesComStats() {
  const hoje = finHoje();
  const q = gBusca.toLowerCase();
  let lista = (state.clientes || []).map((c) => ({ c, st: finClienteStats(c, hoje) }));
  const avancado = recursoLiberado('clientes');      // no Básico: sem filtro por tipo/origem nem ordens de ranking (só busca e ordem por nome)
  lista = lista.filter(({ c }) => (!q || [c.nome, c.telefone, c.email, c.doc].join(' ').toLowerCase().includes(q)) && (!avancado || ((!gCliTipo || c.tipo === gCliTipo) && (!gCliOrigem || c.origem === gCliOrigem))));
  const porNome = (a, b) => (a.c.nome || '').localeCompare(b.c.nome || '', 'pt-BR');
  const ordens = {
    nome: porNome,
    ranking: (a, b) => (b.st.totalC - a.st.totalC) || porNome(a, b),
    recente: (a, b) => (a.st.ultima < b.st.ultima ? 1 : a.st.ultima > b.st.ultima ? -1 : porNome(a, b)),
    saldo: (a, b) => (b.st.saldoC - a.st.saldoC) || porNome(a, b),
  };
  return lista.sort((avancado && ordens[gCliOrdem]) || ordens.nome);
}

function gClienteCardHtml({ c, st }, posicao) {
  const avancado = recursoLiberado('clientes');
  const nOrc = (state.orcamentos || []).filter((o) => o.clienteId === c.id).length;
  const contato = [c.telefone, c.email, c.doc].filter(Boolean).map(escapeHtml).join(' · ') || 'sem contato';
  const stat = (rot, val, cls) => `<div class="g-cli-stat${cls ? ' ' + cls : ''}"><dt>${rot}</dt><dd>${val}</dd></div>`;
  return `<article class="g-cli" data-cli="${escapeAttr(c.id)}" aria-label="Cliente ${escapeAttr(c.nome)}">
    <div class="g-cli-topo">
      <div class="g-row-main"><strong>${posicao ? `<span class="g-rank" title="Posição no ranking de quem mais comprou">${posicao}º</span> ` : ''}${escapeHtml(c.nome)}
        ${avancado || (c.tipo && c.tipo !== 'consumidor') ? `<span class="g-tag">${escapeHtml(FIN_TIPOS[c.tipo] || 'Consumidor')}</span>` : ''}${c.origem && (avancado || FIN_ORIGENS[c.origem]) ? `<span class="g-tag">${escapeHtml(FIN_ORIGENS[c.origem])}</span>` : ''}</strong>
        <small>${contato}</small><small>${nOrc} orçamento(s)</small></div>
      <div class="g-row-acts">
        <button type="button" class="ghost-btn small" data-act="cli-orc" data-id="${escapeAttr(c.id)}">Orçar</button>
        ${recursoLiberado('funil') ? `<button type="button" class="ghost-btn small" data-act="cli-msg" data-id="${escapeAttr(c.id)}">Mensagem</button>` : ''}
        <button type="button" class="ghost-btn small" data-act="cli-edit" data-id="${escapeAttr(c.id)}">Editar</button>
        <button type="button" class="ghost-btn small danger" data-act="cli-del" data-id="${escapeAttr(c.id)}">Excluir</button>
      </div>
    </div>
    <dl class="g-cli-stats">
      ${stat('Pedidos', st.n)}${stat('Total comprado', st.n ? finMoedaC(st.totalC) : '—')}${avancado ? stat('Ticket médio', st.n ? finMoedaC(st.ticketC) : '—') : ''}
      ${stat('Última compra', st.ultima ? finFmtData(st.ultima) : '—')}${avancado || st.saldoC > 0 && recursoTemDados('recebimentos') ? stat('Saldo a receber', st.saldoC > 0 ? finMoedaC(st.saldoC) : '—', st.saldoC > 0 ? 'devendo' : '') : ''}
    </dl>
    ${c.anotacoes ? `<p class="g-cli-nota">${escapeHtml(c.anotacoes)}</p>` : ''}
  </article>`;
}

function renderClientes(box) {
  const todos = (state.clientes || []);
  const vis = gClientesComStats();
  const avancado = recursoLiberado('clientes');
  const reativar = avancado ? finClientesParaReativar() : [];
  const nReat = state.gestao.diasReativar;
  box.innerHTML = `
    <div class="g-bar"><input type="search" id="g-busca" placeholder="Buscar cliente…" aria-label="Buscar cliente" value="${escapeAttr(gBusca)}" /><button class="ghost-btn" data-act="cli-novo">+ Novo cliente</button></div>
    ${avancado ? '' : recursoNotaHtml('clientes')}
    ${avancado ? `<div class="g-filtros">
      <label>Tipo <select data-chg="cli-filtro-tipo">${gOpcoes(FIN_TIPOS, gCliTipo, 'Todos')}</select></label>
      <label>Origem <select data-chg="cli-filtro-origem">${gOpcoes(FIN_ORIGENS, gCliOrigem, 'Todas')}</select></label>
      <label>Ordenar por <select data-chg="cli-ordem">${gOpcoes(G_ORDENS_CLIENTE, gCliOrdem)}</select></label>
    </div>` : ''}
    ${reativar.length ? `<details class="g-sec" data-sec="reativar"${gSecAberta.reativar ? ' open' : ''}>
      <summary>Para reativar (${reativar.length}) <span class="g-sec-sub">sem comprar há ${nReat} dias ou mais</span> ${Q('reativar')}</summary>
      ${reativar.map(({ c, st }) => `<div class="g-row g-row-simples"><div class="g-row-main"><strong>${escapeHtml(c.nome)}</strong><small>última compra em ${finFmtData(st.ultima)} (há ${st.diasSemComprar} dias) · ${st.n} pedido(s) · ${finMoedaC(st.totalC)}</small></div>
        <div class="g-row-acts"><button type="button" class="ghost-btn small" data-act="cli-msg" data-id="${escapeAttr(c.id)}" data-modelo="reativacao" aria-label="Mensagem de reativação para ${escapeAttr(c.nome)}">Mensagem de reativação</button></div></div>`).join('')}
    </details>` : ''}
    <p class="hint">Clientes são cadastrados sozinhos ao salvar um orçamento. Aqui você completa os dados e acompanha o que cada um comprou. Conta como compra o pedido criado.</p>
    <div id="g-lista"></div>`;
  const out = box.querySelector('#g-lista');
  if (!todos.length) { out.innerHTML = '<div class="empty-state"><p>Nenhum cliente ainda. Eles entram sozinhos quando você salva um orçamento, ou clique em “+ Novo cliente”.</p></div>'; return; }
  if (!vis.length) { out.innerHTML = '<div class="empty-state"><p>Nenhum cliente com esses filtros.</p></div>'; return; }
  out.innerHTML = vis.map((x, i) => gClienteCardHtml(x, avancado && gCliOrdem === 'ranking' && x.st.n ? i + 1 : 0)).join('');
}

// ============================================================
// Orçamentos (lista)
// ============================================================
function gStatusBadge(orc) {
  const st = G_STATUS[orc.status || 'rascunho'] || G_STATUS.rascunho;
  const venc = gOrcVencido(orc);
  return `<span class="g-badge" style="--c:${venc ? 'var(--st-vencido)' : st.cor}">${venc ? 'Vencido' : st.nome}</span>`;
}

function gOrcamentosFiltrados(ignorarStatus) {
  const q = gBusca.toLowerCase();
  return (state.orcamentos || []).slice().sort((a, b) => b.numero - a.numero).filter((o) => {
    const st = o.status || 'rascunho';
    if (!ignorarStatus) {
      if (gFiltro === 'vencidos') { if (!gOrcVencido(o)) return false; }
      else if (gFiltro !== 'todos' && st !== gFiltro) return false;
    }
    return !q || (o.cliente.nome || '').toLowerCase().includes(q) || String(o.numero).includes(q);
  });
}

// ---------------- visão em colunas (quadro) e funil ----------------
// Para cada situação: para onde o cartão pode ir com um clique (anterior, próxima e, no funil, "Recusar").
const G_FLUXO_ORC = {
  rascunho: { prox: 'enviado' },
  enviado: { prev: 'rascunho', prox: 'aprovado', alt: 'recusado' },
  aprovado: { prev: 'enviado' },
  recusado: { prev: 'enviado' },
};
const G_FLUXO_PED = {
  fila: { prox: 'imprimindo' },
  imprimindo: { prev: 'fila', prox: 'pronto' },
  pronto: { prev: 'imprimindo', prox: 'entregue' },
  entregue: { prev: 'pronto' },
};
function gVisao(tela) { if (!recursoLiberado('funil')) return 'lista'; return (state.gestao && state.gestao.visao && state.gestao.visao[tela]) || 'lista'; }   // o quadro é do Premium; a escolha salva é mantida
function gAlternadorVisao(tela) {
  const v = gVisao(tela);
  const b = (k, t) => `<button type="button" class="g-chip${v === k ? ' active' : ''}" data-act="visao" data-tela="${tela}" data-v="${k}" aria-pressed="${v === k}">${t}</button>`;
  return `<div class="g-chips g-visao" role="group" aria-label="Forma de exibir">${b('lista', 'Lista')}${b('quadro', recursoLiberado('funil') ? 'Quadro' : 'Quadro ' + recursoSeloHtml())} ${Q('quadro')}</div>`;
}
function gBotoesMover(tipo, fluxo, id, nomes) {
  const f = fluxo;
  const bt = (para, txt, cls) => `<button type="button" class="ghost-btn small${cls ? ' ' + cls : ''}" data-act="mover-${tipo}" data-id="${escapeAttr(id)}" data-para="${para}" aria-label="${escapeAttr(txt.replace(/[←→]/g, '').trim())}: mover para ${escapeAttr(nomes[para])}">${txt}</button>`;
  return (f.prev ? bt(f.prev, `← ${nomes[f.prev]}`) : '') + (f.prox ? bt(f.prox, `${nomes[f.prox]} →`) : '') + (f.alt ? bt(f.alt, `${nomes[f.alt]}`, 'danger') : '');
}
function gColunaHtml(chave, titulo, subt, cartoes, tipo) {
  return `<section class="g-col" data-col="${chave}" data-tipo="${tipo}" aria-label="${escapeAttr(titulo)}">
    <header class="g-col-topo"><h3>${escapeHtml(titulo)}</h3><small>${subt}</small></header>
    <div class="g-col-corpo">${cartoes || '<p class="g-col-vazio">Nenhum aqui.</p>'}</div></section>`;
}

function gQuadroOrcamentos() {
  const nomes = Object.fromEntries(Object.entries(G_STATUS).map(([k, v]) => [k, v.nome]));
  const todos = gOrcamentosFiltrados(true);
  return `<div class="g-quadro" role="group" aria-label="Funil de orçamentos">${Object.keys(G_STATUS).map((k) => {
    const col = todos.filter((o) => (o.status || 'rascunho') === k);
    const soma = col.reduce((s, o) => s + cent(gOrcTotal(o)), 0);
    const cartoes = col.map((o) => {
      const venc = gOrcVencido(o);
      return `<article class="g-qcard" draggable="true" data-tipo="orc" data-id="${escapeAttr(o.id)}">
        <strong>Nº ${orcPad(o.numero)} · ${escapeHtml(o.cliente.nome)}</strong>
        <small>${orcMoeda(gOrcTotal(o))} · ${(o.itens || []).length} item(ns)${venc ? ' · <span class="g-venc">vencido</span>' : ''}</small>
        <div class="g-qcard-acts">${gBotoesMover('orc', G_FLUXO_ORC[k], o.id, nomes)}<button type="button" class="ghost-btn small" data-act="orc-edit" data-id="${escapeAttr(o.id)}">Abrir</button></div></article>`;
    }).join('');
    return gColunaHtml(k, nomes[k], `${col.length} · ${finMoedaC(soma)}`, cartoes, 'orc');
  }).join('')}</div>`;
}

function gQuadroPedidos() {
  const hoje = finHoje();
  const q = gBusca.toLowerCase();
  const todos = (state.pedidos || []).filter((p) => !q || (p.cliente || '').toLowerCase().includes(q) || String(p.numero).includes(q))
    .sort((a, b) => String(a.entregaPrevista).localeCompare(String(b.entregaPrevista)));
  return `<div class="g-quadro" role="group" aria-label="Quadro de pedidos">${Object.keys(G_PED_STATUS).map((k) => {
    const col = todos.filter((p) => p.status === k);
    const soma = col.reduce((s, p) => s + finPedTotalC(p), 0);
    const cartoes = col.map((p) => {
      const r = finPedResumo(p, hoje);
      const atraso = (p.status === 'fila' || p.status === 'imprimindo') && p.entregaPrevista && gDiasAte(p.entregaPrevista) < 0;
      return `<article class="g-qcard" draggable="true" data-tipo="ped" data-id="${escapeAttr(p.id)}">
        <strong>Nº ${orcPad(p.numero)} · ${escapeHtml(p.cliente)}</strong>
        <small>Entrega ${finFmtData(p.entregaPrevista)}${atraso ? ' · <span class="g-venc">atrasado</span>' : ''}</small>
        <small>${gBadgePagamento(r)} ${r.saldoC > 0 ? 'saldo ' + finMoedaC(r.saldoC) : finMoedaC(r.totalC)}</small>
        <div class="g-qcard-acts">${gBotoesMover('ped', G_FLUXO_PED[k], p.id, G_PED_STATUS)}<button type="button" class="ghost-btn small" data-act="ped-receber" data-id="${escapeAttr(p.id)}">Recebimentos</button></div></article>`;
    }).join('');
    return gColunaHtml(k, G_PED_STATUS[k], `${col.length} · ${finMoedaC(soma)}`, cartoes, 'ped');
  }).join('')}</div>`;
}

const G_COR_PAGAMENTO = { pago: 'var(--st-aprovado)', pendente: 'var(--st-rascunho)', parcial: 'var(--st-enviado)', atrasado: 'var(--st-vencido)' };
function gBadgePagamento(r) { return `<span class="g-badge" style="--c:${G_COR_PAGAMENTO[r.situacao]}">${FIN_SITUACAO[r.situacao]}</span>`; }

// Troca a situação de um orçamento (lista, quadro e formulário usam a mesma regra).
function gMudarStatusOrc(o, novo) {
  if (!o || !guardaEdicao()) return false;
  const antes = o.status || 'rascunho';
  if (novo === antes) return true;
  o.status = novo;
  o.dataAprovacao = novo === 'aprovado' ? (o.dataAprovacao || orcHojeISO()) : null;
  if (novo === 'enviado') { o.enviadoEm = orcHojeISO(); o.ultimaCobranca = ''; }   // o relógio do "sem resposta" recomeça
  scheduleSave(); renderGestao();
  if (novo === 'aprovado' && antes !== 'aprovado') setTimeout(() => gOferecerPedido(o.id), 50);
  return true;
}

// Chamado por salvarOrcamento() (orcamento.js) antes de gravar: o formulário só conhece os campos dele; aqui os campos da
// gestão (cobranças) são preservados e a data de envio é marcada quando o orçamento vira "enviado".
function gAoSalvarOrcamento(novo, anterior) {
  if (anterior) {
    ['enviadoEm', 'ultimaCobranca'].forEach((k) => { if (novo[k] === undefined) novo[k] = anterior[k]; });
  }
  const antes = anterior ? (anterior.status || 'rascunho') : null;
  if (novo.status === 'enviado' && antes !== 'enviado') { novo.enviadoEm = orcHojeISO(); novo.ultimaCobranca = ''; }
  if (novo.enviadoEm === undefined) novo.enviadoEm = '';
  if (novo.ultimaCobranca === undefined) novo.ultimaCobranca = '';
}

function renderOrcLista() {
  const out = $g('g-lista'); if (!out) return;
  if (gVisao('orcamentos') === 'quadro') {
    const vazio = !(state.orcamentos || []).length;
    out.innerHTML = vazio ? '<div class="empty-state"><p>Nenhum orçamento ainda. Clique em “Novo Orçamento” para criar o primeiro.</p></div>' : gQuadroOrcamentos();
    return;
  }
  const lista = gOrcamentosFiltrados();
  if (!lista.length) { out.innerHTML = '<div class="empty-state"><p>Nenhum orçamento nesse filtro. Clique em “Novo Orçamento” para criar o primeiro.</p></div>'; return; }
  out.innerHTML = lista.map((o) => {
    const ate = gOrcValidoAte(o);
    const dias = gDiasAte(gISO(ate || gHojeDate()));
    const alerta = (o.status === 'enviado' && dias != null && dias >= 0 && dias <= 2) ? `<small style="color:var(--aviso-texto)">vence em ${dias === 0 ? 'hoje' : dias + ' dia(s)'}</small>` : '';
    const pedido = o.pedidoId ? (state.pedidos || []).find((p) => p.id === o.pedidoId) : null;
    return `<div class="g-row">
      <div class="g-row-main"><strong>Nº ${orcPad(o.numero)} · ${escapeHtml(o.cliente.nome)}</strong>
        <small>${(o.itens || []).length} item(ns) · ${orcFmtData(orcParseISO(o.data))} · válido até ${orcFmtData(ate)} ${alerta}</small></div>
      <div class="g-row-num"><small>Total</small><strong>${orcMoeda(gOrcTotal(o))}</strong></div>
      <div class="g-row-num">${gStatusBadge(o)}
        <select class="g-status-sel" data-chg="orc-status" data-id="${escapeAttr(o.id)}" aria-label="Situação do orçamento ${orcPad(o.numero)}">${Object.entries(G_STATUS).map(([k, v]) => `<option value="${k}"${(o.status || 'rascunho') === k ? ' selected' : ''}>${v.nome}</option>`).join('')}</select></div>
      <div class="g-row-acts">
        <button class="ghost-btn small" data-act="orc-pdf" data-id="${escapeAttr(o.id)}">PDF</button>
        <button class="ghost-btn small" data-act="orc-edit" data-id="${escapeAttr(o.id)}">Editar</button>
        <button class="ghost-btn small" data-act="orc-dup" data-id="${escapeAttr(o.id)}">Duplicar</button>
        ${o.status === 'enviado' && recursoLiberado('funil') ? `<button class="ghost-btn small" data-act="orc-msg" data-id="${escapeAttr(o.id)}">Mensagem</button>` : ''}
        ${o.status === 'aprovado' && !pedido ? `<button class="ghost-btn small" data-act="orc-pedido" data-id="${escapeAttr(o.id)}">Criar pedido</button>` : ''}
        ${pedido ? `<button class="ghost-btn small" data-act="ir-pedidos">Pedido Nº ${orcPad(pedido.numero)}</button>` : ''}
        <button class="ghost-btn small danger" data-act="orc-del" data-id="${escapeAttr(o.id)}">Excluir</button>
      </div></div>`;
  }).join('');
}

// Orçamentos enviados sem resposta: compacto, só aparece quando há algo para cobrar.
function gParaCobrarHtml() {
  if (!recursoLiberado('funil')) return '';
  const lista = finOrcParaCobrar();
  if (!lista.length) return '';
  const n = state.gestao.diasCobrar;
  return `<details class="g-sec" data-sec="cobrar"${gSecAberta.cobrar ? ' open' : ''}>
    <summary>Para cobrar (${lista.length}) <span class="g-sec-sub">enviados sem resposta há ${n} dia(s) ou mais</span> ${Q('cobrar')}</summary>
    ${lista.map(({ o, dias }) => `<div class="g-row g-row-simples"><div class="g-row-main"><strong>Nº ${orcPad(o.numero)} · ${escapeHtml(o.cliente.nome)}</strong>
      <small>${orcMoeda(gOrcTotal(o))} · enviado há ${dias} dia(s)${o.ultimaCobranca ? ` · última cobrança em ${finFmtData(o.ultimaCobranca)}` : ''}${gOrcVencido(o) ? ' · validade vencida' : ''}</small></div>
      <div class="g-row-acts"><button type="button" class="ghost-btn small" data-act="orc-msg" data-id="${escapeAttr(o.id)}" aria-label="Mensagem de cobrança para ${escapeAttr(o.cliente.nome)}">Mensagem de cobrança</button></div></div>`).join('')}
  </details>`;
}

function renderOrcamentos(box) {
  const os = state.orcamentos || [];
  const mes = gISO(gHojeDate()).slice(0, 7);
  const aberto = os.filter((o) => o.status === 'enviado' && !gOrcVencido(o));
  const aprovMes = os.filter((o) => o.status === 'aprovado' && (o.dataAprovacao || o.data || '').slice(0, 7) === mes);
  const venc = os.filter(gOrcVencido).length;
  const quadro = gVisao('orcamentos') === 'quadro';
  const chip = (k, t) => `<button class="g-chip${gFiltro === k ? ' active' : ''}" data-act="filtro" data-f="${k}">${t}</button>`;
  box.innerHTML = `
    <div class="g-cards">
      <div class="g-card"><small>Esperando resposta</small><strong>${orcMoeda(aberto.reduce((s, o) => s + gOrcTotal(o), 0))}</strong><span>${aberto.length} orçamento(s) enviado(s)</span></div>
      <div class="g-card"><small>Aprovados este mês</small><strong style="color:var(--ok-texto)">${orcMoeda(aprovMes.reduce((s, o) => s + gOrcTotal(o), 0))}</strong><span>${aprovMes.length} orçamento(s)</span></div>
      <div class="g-card"><small>Vencidos sem resposta</small><strong style="color:${venc ? 'var(--neg-texto)' : 'inherit'}">${venc}</strong><span>passaram da validade</span></div>
    </div>
    ${gParaCobrarHtml()}
    ${recursoLiberado('funil') ? '' : recursoNotaHtml('funil', 'Cobrança e funil: lista “Para cobrar”, mensagens prontas para o WhatsApp e quadro de orçamentos.')}
    <div class="g-bar"><div class="g-chips">${quadro ? '' : `${chip('todos', 'Todos')}${chip('rascunho', 'Rascunho')}${chip('enviado', 'Enviado')}${chip('aprovado', 'Aprovado')}${chip('recusado', 'Recusado')}${chip('vencidos', 'Vencidos')}`}</div>
      <div class="g-bar-dir">${gAlternadorVisao('orcamentos')}<input type="search" id="g-busca" placeholder="Buscar cliente ou nº…" aria-label="Buscar orçamento por cliente ou número" value="${escapeAttr(gBusca)}" /></div></div>
    <div id="g-lista"></div>`;
  renderOrcLista();
}

// ============================================================
// Pedidos de produção
// ============================================================
function gCapacidadeHorasDia() {
  const c = state.orcamentoConfig;
  return Math.max(1, (Number(c.impressorasAtivas) || 1) * (Number(c.horasPorDia) || HORAS_DIA_PADRAO));
}
// Prazo em DIAS CORRIDOS: horas de impressão ÷ (impressoras × horas por dia), arredondado para cima, + 1 dia de acabamento.
// Critério único do "Sugerir" do orçamento e da "Entrega prevista" do pedido.
function gDiasDePrazo(horas) {
  return Math.max(1, Math.ceil((Number(horas) || 0) / gCapacidadeHorasDia()) + 1);
}

function gCriarPedido(orc) {
  if (!guardaEdicao()) return null;
  const cfg = state.orcamentoConfig;
  const itens = (orc.itens || []).map((it) => {
    const d = gDadosDoItem(it);
    return { objId: it.objId, nome: it.nome, qtd: it.qtd, horas: d.horas, consumo: d.consumo };
  });
  const tot = gTotaisItens(itens);
  const dias = gDiasDePrazo(tot.horas);
  const cli = orc.clienteId ? (state.clientes || []).find((c) => c.id === orc.clienteId) : null;
  const ped = {
    id: 'ped_' + Date.now() + gRid(), numero: cfg.proximoPedido || 1, orcId: orc.id, orcNumero: orc.numero,
    cliente: orc.cliente.nome, itens, status: 'fila', entregaPrevista: gSomaDias(gISO(gHojeDate()), dias), obs: '',
    criadoEm: new Date().toISOString(), descontado: null,
    // recebimentos e gestão (financeiro.js)
    data: orcHojeISO(), clienteId: orc.clienteId || '', total: reaisDe(cent(gOrcTotal(orc))), pagamentos: [], vencimentoSaldo: '',
    canal: (cli && FIN_ORIGEM_CANAL[cli.origem]) || 'direto', entradaSugerida: finEntradaSugerida(orc), ultimaCobranca: '', legado: false,
  };
  cfg.proximoPedido = ped.numero + 1;
  state.pedidos.push(ped);
  orc.pedidoId = ped.id;
  scheduleSave();
  return ped;
}

async function gOferecerPedido(orcId) {
  const orc = state.orcamentos.find((o) => o.id === orcId);
  if (!orc || orc.pedidoId) return;
  if (!(await kmConfirm(`Orçamento Nº ${orcPad(orc.numero)} aprovado! Criar o pedido de produção agora?\n\n(Ele entra na fila e passa a contar no filamento necessário.)`))) return;
  const ped = gCriarPedido(orc);
  if (!ped) return;
  gAba = 'pedidos'; gestaoAtualizar();
  alert(`Pedido Nº ${orcPad(ped.numero)} criado na aba Pedidos.`);
}

function gPedidosAbertos() { return (state.pedidos || []).filter((p) => p.status === 'fila' || p.status === 'imprimindo'); }

async function gMudarStatusPedido(p, novo) {
  const antigo = p.status;
  if (novo === antigo) return;
  if (!guardaEdicao()) return;
  if (novo === 'pronto' && !p.descontado && antigo !== 'entregue') {
    const tot = gTotaisItens(p.itens).consumo;
    if (Object.keys(tot).length && (await kmConfirm('Descontar do filamento disponível o que este pedido gastou?\n\n' + Object.entries(tot).map(([m, g]) => `${gNomeMaterial(m)}: ${gFmtG(g)}`).join('\n')))) {
      const disp = state.filamento.disponivel;
      p.descontado = {};
      Object.entries(tot).forEach(([m, g]) => {
        if (disp[m] != null && disp[m] !== '') { disp[m] = Math.max(0, Number(disp[m]) - g); p.descontado[m] = g; }
      });
    }
  }
  if ((novo === 'fila' || novo === 'imprimindo') && p.descontado && Object.keys(p.descontado).length) {
    if ((await kmConfirm('Devolver ao filamento disponível o que tinha sido descontado deste pedido?'))) {
      const disp = state.filamento.disponivel;
      Object.entries(p.descontado).forEach(([m, g]) => { disp[m] = (Number(disp[m]) || 0) + g; });
      p.descontado = null;
    }
  }
  p.status = novo;
  scheduleSave();
}

function renderPedidos(box) {
  const cfg = state.orcamentoConfig;
  const abertos = gPedidosAbertos();
  const tot = gTotaisItens(abertos.flatMap((p) => p.itens));
  const dias = tot.horas / gCapacidadeHorasDia();
  const quadro = gVisao('pedidos') === 'quadro';
  const ordem = { imprimindo: 0, fila: 1, pronto: 2, entregue: 3 };
  const lista = (state.pedidos || []).slice().sort((a, b) => (ordem[a.status] - ordem[b.status]) || String(a.entregaPrevista).localeCompare(String(b.entregaPrevista)));
  box.innerHTML = `
    <div class="g-cards">
      <div class="g-card"><small>Em andamento</small><strong>${abertos.length} pedido(s)</strong><span>${gFmtH(tot.horas)} de impressão</span></div>
      <div class="g-card"><small>Fila zerada em ~ ${Q('capacidade')}</small><strong>${tot.horas ? Math.ceil(dias) + ' dia(s)' : '—'}</strong>
        <span>com <input type="text" inputmode="decimal" data-num min="1" class="g-mini" data-chg="cfg-impr" aria-label="Impressoras trabalhando" value="${nv(cfg.impressorasAtivas)}" /> impressora(s) × <input type="text" inputmode="decimal" data-num min="1" max="24" class="g-mini" data-chg="cfg-horas" aria-label="Horas de impressão por dia" value="${nv(cfg.horasPorDia)}" /> h/dia</span></div>
      <div class="g-card"><small>Filamento para a fila</small><strong>${gFmtG(Object.values(tot.consumo).reduce((s, g) => s + g, 0))}</strong><span><a href="#" data-act="ir-filamento">ver por material</a></span></div>
    </div>
    <div class="g-bar"><p class="hint g-bar-hint">Pedidos nascem de orçamentos aprovados (aba Orçamentos → mude o status para Aprovado).${recursoLiberado('recebimentos') ? ' O dinheiro de cada pedido você controla em “Recebimentos”.' : ''}</p>
      <div class="g-bar-dir">${gAlternadorVisao('pedidos')}</div></div>
    <div id="g-lista">${lista.length ? '' : '<div class="empty-state"><p>Nenhum pedido ainda. Quando um orçamento for aprovado, o programa oferece criar o pedido, e ele aparece aqui.</p></div>'}</div>`;
  const out = box.querySelector('#g-lista');
  if (quadro) { if (lista.length) out.innerHTML = gQuadroPedidos(); return; }
  const hoje = finHoje();
  lista.forEach((p) => {
    const t = gTotaisItens(p.itens);
    const atraso = (p.status === 'fila' || p.status === 'imprimindo') && p.entregaPrevista && gDiasAte(p.entregaPrevista) < 0;
    const r = finPedResumo(p, hoje);
    const sug = p.entradaSugerida && !p.pagamentos.length && r.saldoC > 0 ? p.entradaSugerida : null;
    const div = document.createElement('div');
    div.className = 'g-row g-pedido';
    div.dataset.id = p.id;
    div.innerHTML = `
      <div class="g-row-main"><strong>Pedido Nº ${orcPad(p.numero)} · ${escapeHtml(p.cliente)}</strong>
        <small>orçamento Nº ${orcPad(p.orcNumero)} · ${p.itens.map((it) => `${it.qtd}× ${escapeHtml(it.nome)}`).join(', ')}</small>
        <small>${gFmtH(t.horas)} de impressão · ${Object.entries(t.consumo).map(([m, g]) => `${gCorMaterial(m)}${escapeHtml(gNomeMaterial(m))} ${gFmtG(g)}`).join(' · ') || 'sem filamento informado'}</small></div>
      <div class="g-row-num"><small title="Calculada em dias corridos">Entrega prevista</small><input type="date" data-chg="ped-data" data-id="${escapeAttr(p.id)}" aria-label="Entrega prevista do pedido ${orcPad(p.numero)}" value="${escapeAttr(p.entregaPrevista || '')}" />${atraso ? '<small style="color:var(--neg-texto)">atrasado</small>' : ''}</div>
      <div class="g-row-num"><small>Situação</small><select class="g-status-sel" data-chg="ped-status" data-id="${escapeAttr(p.id)}" aria-label="Situação do pedido ${orcPad(p.numero)}">${Object.entries(G_PED_STATUS).map(([k, v]) => `<option value="${k}"${p.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="g-row-acts"><button class="ghost-btn small danger" data-act="ped-del" data-id="${escapeAttr(p.id)}">Excluir</button></div>
      ${gPedidoFinHtml(p, r, sug)}`;
    out.appendChild(div);
  });
}
function gPedidoFinHtmlCompleto(p, r, sug) {
  return `<div class="g-pedido-fin">
        <span class="g-pedido-pg">${gBadgePagamento(r)} <span>Recebido ${finMoedaC(r.recebidoC)} de ${finMoedaC(r.totalC)}${r.saldoC > 0 ? ` · saldo <strong class="${r.situacao === 'atrasado' ? 'g-neg' : ''}">${finMoedaC(r.saldoC)}</strong>${r.venc ? ` · vence ${finFmtData(r.venc)}` : ''}` : ''}</span></span>
        <label class="g-canal">Canal <select data-chg="ped-canal" data-id="${escapeAttr(p.id)}" aria-label="Canal de venda do pedido ${orcPad(p.numero)}">${gOpcoes(FIN_CANAIS, p.canal, 'Não informado')}</select></label>
        <span class="g-pedido-acts"><button type="button" class="ghost-btn small" data-act="ped-receber" data-id="${escapeAttr(p.id)}">Recebimentos</button>
          <button type="button" class="ghost-btn small" data-act="ped-msg" data-id="${escapeAttr(p.id)}">Mensagem</button></span>
        ${sug ? `<div class="g-sugestao" role="group" aria-label="Sugestão de entrada"><span>Entrada combinada no orçamento: <strong>${orcMoeda(sug.valor)}</strong> (${Math.round(sug.pct)}%). Já recebeu?</span>
          <button type="button" class="ghost-btn small" data-act="ped-entrada" data-id="${escapeAttr(p.id)}">Lançar entrada</button>
          <button type="button" class="link-btn" data-act="ped-entrada-nao" data-id="${escapeAttr(p.id)}">Dispensar</button></div>` : ''}
      </div>`;
}
// Pedido no Básico: sem recebimentos, canal e mensagens. Quem já tinha pagamentos lançados (era Premium) continua vendo o resumo, só para consulta.
function gPedidoFinHtml(p, r, sug) {
  if (recursoLiberado('recebimentos')) return gPedidoFinHtmlCompleto(p, r, sug);
  const tem = (p.pagamentos || []).length > 0;
  const canal = p.canal && p.canal !== 'direto' && FIN_CANAIS[p.canal] ? `<span class="g-tag">Canal: ${escapeHtml(FIN_CANAIS[p.canal])}</span>` : '';
  if (!tem && !canal) return '';
  return `<div class="g-pedido-fin g-pedido-fin-leitura">${tem ? `<span class="g-pedido-pg">${gBadgePagamento(r)} <span>Recebido ${finMoedaC(r.recebidoC)} de ${finMoedaC(r.totalC)}${r.saldoC > 0 ? ` · saldo ${finMoedaC(r.saldoC)}` : ''}</span></span>
      <span class="g-pedido-acts"><button type="button" class="ghost-btn small" data-act="ped-receber" data-id="${escapeAttr(p.id)}">Ver recebimentos</button></span>` : ''}${canal}</div>`;
}

// ============================================================
// Filamento necessário (marcador simples — sem controle de rolos)
// ============================================================
function gNecessidadeFilamento() {
  const pedidos = gTotaisItens(gPedidosAbertos().flatMap((p) => p.itens)).consumo;
  const enviados = (state.orcamentos || []).filter((o) => o.status === 'enviado' && !gOrcVencido(o));
  const potencial = gTotaisItens(enviados.flatMap((o) => o.itens)).consumo;
  return { pedidos, potencial, enviadosN: enviados.length };
}

function gFaltasFilamento() {
  const { pedidos } = gNecessidadeFilamento();
  const disp = state.filamento.disponivel;
  const faltas = [];
  Object.entries(pedidos).forEach(([m, g]) => {
    const d = disp[m];
    if (d != null && d !== '' && Number(d) < g) faltas.push({ m, falta: g - Number(d), precisa: g, tem: Number(d) });
  });
  return faltas;
}

function renderFilamento(box) {
  const nec = gNecessidadeFilamento();
  const disp = state.filamento.disponivel;
  const mats = gMateriais();
  const faltas = gFaltasFilamento();
  const semInfo = Object.keys(nec.pedidos).some((m) => disp[m] == null || disp[m] === '');
  const veredito = faltas.length
    ? `<div class="g-alert g-alert-red"><strong>Não dá para atender todos os pedidos em andamento:</strong> ${faltas.map((f) => `faltam ${gFmtG(f.falta)} de ${gCorMaterial(f.m)}${escapeHtml(gNomeMaterial(f.m))}`).join('; ')}.</div>`
    : (Object.keys(nec.pedidos).length
      ? `<div class="g-alert${semInfo ? '' : ' g-alert-ok'}">${semInfo ? 'Preencha o disponível dos materiais abaixo para eu avisar se vai faltar.' : 'Dá para atender todos os pedidos em andamento com o filamento informado.'}</div>`
      : '<div class="g-alert">Sem pedidos em andamento. Quando houver, o filamento necessário aparece aqui.</div>');
  box.innerHTML = `
    ${veredito}
    <p class="hint">${Q('filamento')} Informe quanto você tem hoje de cada material/cor (cada cor cadastrada em Configurações → Materiais tem a sua linha; some os rolos, o aproximado basta) e atualize de vez em quando. O programa soma o que os pedidos em andamento vão gastar e avisa se não der. A coluna "Se aprovar os enviados" mostra o que seria preciso caso todos os orçamentos enviados (${nec.enviadosN}) fossem aprovados.</p>
    <div class="g-fil-head"><span>Material</span><span>Tenho (g)</span><span>Pedidos em andamento</span><span>Saldo</span><span>Se aprovar os enviados</span><span>Saldo</span></div>
    <div id="g-lista"></div>`;
  const out = box.querySelector('#g-lista');
  // quem tem pedido (ou orçamento enviado) pedindo filamento aparece primeiro; o resto segue a ordem do cadastro
  const precisa = (m) => (nec.pedidos[m.id] || 0) + (nec.potencial[m.id] || 0) > 0 ? 0 : 1;
  [...mats].sort((a, b) => precisa(a) - precisa(b)).forEach((m) => {
    const tem = disp[m.id]; const temOk = tem != null && tem !== '';
    const p = nec.pedidos[m.id] || 0, pot = (nec.potencial[m.id] || 0) + p;
    const saldo = temOk ? Number(tem) - p : null, saldo2 = temOk ? Number(tem) - pot : null;
    const cor = (v) => v == null ? 'var(--texto-fraco)' : (v < 0 ? 'var(--neg-texto)' : 'var(--ok-texto)');
    const row = document.createElement('div');
    row.className = 'g-fil-row';
    row.innerHTML = `
      <span><strong>${corPontoHtml(m)}${escapeHtml(m.nome)}</strong><small>rolo de ${gFmtG(m.pesoRolo)}</small></span>
      <span class="g-fil-in"><input type="text" inputmode="decimal" data-num min="0" step="10" data-chg="fil-disp" data-id="${escapeAttr(m.id)}" value="${nv(temOk ? tem : '')}" placeholder="—" /><button class="ghost-btn small" data-act="fil-rolo" data-id="${escapeAttr(m.id)}" title="Somar 1 rolo (${m.pesoRolo} g)">+1 rolo</button></span>
      <span data-l="Pedidos em andamento">${p ? gFmtG(p) : '—'}</span>
      <span data-l="Saldo" style="color:${cor(saldo)}">${saldo == null ? 'informe' : (saldo < 0 ? 'faltam ' + gFmtG(-saldo) : 'sobram ' + gFmtG(saldo))}</span>
      <span data-l="Se aprovar os enviados">${pot ? gFmtG(pot) : '—'}</span>
      <span data-l="Saldo (se aprovar)" style="color:${cor(saldo2)}">${saldo2 == null ? '—' : (saldo2 < 0 ? 'faltam ' + gFmtG(-saldo2) : 'sobram ' + gFmtG(saldo2))}</span>`;
    out.appendChild(row);
  });
}

// ============================================================
// Painel de resultados
// ============================================================
function gReceitaCusto(orc) {
  const sub = (orc.itens || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.preco) || 0), 0);
  const receita = Math.max(0, sub - (Number(orc.desconto) || 0));
  // Impostos e taxas embutidos no preço (guardados por item ao salvar o orçamento), proporcionais ao desconto.
  const impBruto = (orc.itens || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.imposto) || 0), 0);
  const imposto = sub > 0 ? impBruto * (receita / sub) : 0;
  const custo = (orc.itens || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (gDadosDoItem(it).custo || 0), 0);
  return { receita, imposto, custo, frete: Number(orc.frete) || 0 };
}
function gMesDe(orc) { return (orc.dataAprovacao || orc.data || '').slice(0, 7); }
function gMesAnterior(ym, n) { const [a, m] = ym.split('-').map(Number); const d = new Date(a, m - 1 - n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
const G_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function renderPainel(box) {
  if (!gMes) gMes = gISO(gHojeDate()).slice(0, 7);
  const aprov = (state.orcamentos || []).filter((o) => o.status === 'aprovado');
  const doMes = aprov.filter((o) => gMesDe(o) === gMes);
  let receita = 0, custo = 0, frete = 0, imposto = 0;
  const prod = {};
  doMes.forEach((o) => {
    const r = gReceitaCusto(o); receita += r.receita; custo += r.custo; frete += r.frete; imposto += r.imposto;
    // O desconto do orçamento é rateado proporcionalmente entre os itens (receita e imposto de cada produto
    // ficam multiplicados por receita líquida ÷ subtotal), para o ranking fechar com os cards acima.
    const subO = (o.itens || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.preco) || 0), 0);
    const fator = subO > 0 ? r.receita / subO : 1;
    (o.itens || []).forEach((it) => {
      const q = Number(it.qtd) || 0, d = gDadosDoItem(it);
      const p = prod[it.nome] || (prod[it.nome] = { qtd: 0, receita: 0, custo: 0 });
      p.qtd += q; p.receita += q * (Number(it.preco) || 0) * fator; p.custo += q * (d.custo || 0) + q * (Number(it.imposto) || 0) * fator;
    });
  });
  const lucro = receita - imposto - custo;
  const envMes = (state.orcamentos || []).filter((o) => (o.data || '').slice(0, 7) === gMes && o.status !== 'rascunho');
  const conv = envMes.length ? Math.round(100 * envMes.filter((o) => o.status === 'aprovado').length / envMes.length) : null;
  // últimos 6 meses
  const serie = [];
  for (let i = 5; i >= 0; i--) {
    const ym = gMesAnterior(gMes, i);
    let r = 0, c = 0; aprov.filter((o) => gMesDe(o) === ym).forEach((o) => { const x = gReceitaCusto(o); r += x.receita; c += x.custo; });
    serie.push({ ym, r, c });
  }
  const max = Math.max(1, ...serie.map((s) => s.r));
  const top = Object.entries(prod).sort((a, b) => b[1].receita - a[1].receita).slice(0, 8);
  box.innerHTML = `
    <div class="g-bar"><label style="display:flex;gap:8px;align-items:center;">Mês <input type="month" id="g-mes" value="${gMes}" style="width:auto;" /></label></div>
    <div class="g-cards">
      <div class="g-card"><small>Faturamento (produtos)</small><strong>${orcMoeda(receita)}</strong><span>${doMes.length} orçamento(s) aprovado(s)${frete ? ' · frete ' + orcMoeda(frete) + ' à parte' : ''}</span></div>
      <div class="g-card"><small>Impostos e taxas (estimados)</small><strong>${orcMoeda(imposto)}</strong><span>embutidos nos preços</span></div>
      <div class="g-card"><small>Custo estimado</small><strong>${orcMoeda(custo)}</strong><span>material, energia, mão de obra etc.</span></div>
      <div class="g-card"><small>Lucro estimado</small><strong style="color:${lucro >= 0 ? 'var(--ok-texto)' : 'var(--neg-texto)'}">${orcMoeda(lucro)}</strong><span>${receita ? Math.round(100 * lucro / receita) + '% do faturamento' : '—'}</span></div>
      <div class="g-card"><small>Ticket médio</small><strong>${doMes.length ? orcMoeda(receita / doMes.length) : '—'}</strong><span>${conv == null ? 'sem orçamentos enviados no mês' : 'aprovação: ' + conv + '% dos ' + envMes.length + ' orçamentos emitidos no mês (pela data do orçamento)'}</span></div>
    </div>
    <div id="g-fin-extra"></div>
    <h3 class="orc-h">Últimos 6 meses</h3>
    <div class="g-bars">${serie.map((s) => `<div class="g-bar-col"><div class="g-bar-stack" title="${orcMoeda(s.r)} faturado, ${orcMoeda(s.c)} de custo"><div class="g-bar-rec" style="height:${Math.round(100 * s.r / max)}%"></div><div class="g-bar-cus" style="height:${Math.round(100 * s.c / max)}%"></div></div><small>${G_MESES[Number(s.ym.slice(5)) - 1]}</small><small>${orcMoeda(s.r)}</small></div>`).join('')}</div>
    <p class="hint"><span class="g-dot" style="background:var(--grafico-receita)"></span> faturamento &nbsp; <span class="g-dot" style="background:var(--grafico-custo)"></span> custo estimado. Conta orçamentos <strong>aprovados</strong>, no mês da aprovação. O custo vem do custo de produção de cada produto no momento do orçamento; o lucro desconta também os impostos e taxas.</p>
    <h3 class="orc-h">Produtos mais vendidos no mês ${Q('painel')}</h3>
    <p class="hint">Faturamento já com o desconto do orçamento rateado entre os itens; lucro = faturamento − impostos embutidos − custo.</p>
    ${top.length ? `<div class="g-fil-head" style="grid-template-columns:2fr 1fr 1fr 1fr"><span>Produto</span><span>Qtd</span><span>Faturamento</span><span>Lucro</span></div>` + top.map(([n, p]) => `<div class="g-fil-row" style="grid-template-columns:2fr 1fr 1fr 1fr"><span>${escapeHtml(n)}</span><span>${p.qtd}</span><span>${orcMoeda(p.receita)}</span><span style="color:${p.receita - p.custo >= 0 ? 'var(--ok-texto)' : 'var(--neg-texto)'}">${orcMoeda(p.receita - p.custo)}</span></div>`).join('') : '<div class="empty-state"><p>Nada aprovado neste mês.</p></div>'}
    <div id="g-fin-export"></div>`;
  if (typeof finPainelRender === 'function') finPainelRender(box);
}

// ============================================================
// Alertas
// ============================================================
function gAlertas() {
  const out = [];
  (state.orcamentos || []).forEach((o) => {
    if (o.status !== 'enviado') return;
    const d = gDiasAte(gISO(gOrcValidoAte(o) || gHojeDate()));
    if (d < 0) out.push({ tipo: 'red', aba: 'orcamentos', texto: `Orçamento Nº ${orcPad(o.numero)} (${o.cliente.nome}) venceu sem resposta.` });
    else if (d <= 2) out.push({ tipo: 'amber', aba: 'orcamentos', texto: `Orçamento Nº ${orcPad(o.numero)} (${o.cliente.nome}) vence ${d === 0 ? 'hoje' : 'em ' + d + ' dia(s)'}.` });
  });
  gFaltasFilamento().forEach((f) => out.push({ tipo: 'red', aba: 'filamento', texto: `Faltam ${gFmtG(f.falta)} de ${gNomeMaterial(f.m)} para os pedidos em andamento.` }));
  gPedidosAbertos().forEach((p) => {
    if (p.entregaPrevista && gDiasAte(p.entregaPrevista) < 0) out.push({ tipo: 'red', aba: 'pedidos', texto: `Pedido Nº ${orcPad(p.numero)} (${p.cliente}) está atrasado.` });
  });
  // gestão: um aviso só para cada assunto (compacto)
  const fin = finResumoGeral();
  if (recursoLiberado('recebimentos') && fin.nAtrasados) out.push({ tipo: 'red', aba: 'areceber', texto: `${fin.nAtrasados} pagamento(s) atrasado(s): ${finMoedaC(fin.atrasadoC)}.` });
  // (quem já tem aviso próprio por estar vencido ou vencendo não é contado de novo; a lista completa fica em Orçamentos → Para cobrar)
  const cobrar = !recursoLiberado('funil') ? [] : finOrcParaCobrar().filter(({ o }) => gDiasAte(gISO(gOrcValidoAte(o) || gHojeDate())) > 2);
  if (cobrar.length) out.push({ tipo: 'amber', aba: 'orcamentos', texto: `${cobrar.length} orçamento(s) para cobrar.` });
  return out;
}

function gAtualizarBadge() {
  const b = $g('nav-gestao-badge'); if (!b) return;
  const nRe = state ? contarReajustes() : 0;
  const n = (state ? gAlertas().length : 0) + nRe;
  b.hidden = !n; b.textContent = n;
  b.title = n ? `${n} aviso(s)${nRe ? ` — ${nRe} preço(s) para reajustar` : ''}` : '';
  b.setAttribute('aria-label', n ? `${n} avisos` : '');
}

// Painel "Preços para reajustar": produtos cujo preço calculado já não bate com o publicado na loja/anúncio.
const G_REAJ_VISIVEIS = 3;
let gReajTodos = false;
function renderReajustes() {
  const lista = listaReajustes();
  if (!lista.length) return '';
  const vis = gReajTodos ? lista : lista.slice(0, G_REAJ_VISIVEIS);
  const linhas = vis.map((r) => `
    <div class="g-reaj-row" role="group" aria-label="${escapeAttr(r.nome)}" title="${escapeAttr(r.causas.map((c) => c.texto).join('\n'))}">
      <div class="g-reaj-main"><strong>${escapeHtml(r.nome)}</strong><small>${escapeHtml(r.causas[0].texto)}${r.causas.length > 1 ? ` · e mais ${r.causas.length - 1} motivo(s)` : ''}</small></div>
      <div class="g-reaj-num"><small>Publicado</small><span>${fmtR$(r.publicado)}</span></div>
      <div class="g-reaj-num"><small>Novo cálculo</small><strong>${fmtR$(r.novo)}</strong></div>
      <div class="g-reaj-num g-reaj-var"><strong>${r.pct == null ? '' : fmtVariacao(r.pct)}</strong><small>${fmtDeltaPeca(r.delta)}</small></div>
      <div class="g-reaj-acts">
        <button type="button" class="ghost-btn small" data-act="reaj-abrir" data-id="${escapeAttr(r.id)}" aria-label="Abrir produto ${escapeAttr(r.nome)}">Abrir produto</button>
        <button type="button" class="ghost-btn small" data-act="reaj-ok" data-id="${escapeAttr(r.id)}" aria-label="Já atualizei ${escapeAttr(r.nome)} na loja">Já atualizei</button>
      </div>
    </div>`).join('');
  return `<section class="g-reaj" aria-labelledby="g-reaj-tit">
    <div class="g-reaj-topo"><h3 id="g-reaj-tit">Preços para reajustar (${lista.length}) ${Q('reajuste')}</h3>
      <button type="button" class="ghost-btn small" data-act="reaj-todos">Marcar todos como atualizados</button></div>
    ${linhas}
    ${lista.length > G_REAJ_VISIVEIS ? `<button type="button" class="link-btn g-reaj-mais" data-act="reaj-mais" aria-expanded="${gReajTodos}">${gReajTodos ? `Mostrar só os ${G_REAJ_VISIVEIS} primeiros` : `Ver todos (${lista.length})`}</button>` : ''}
  </section>`;
}

function renderAlertas() {
  const box = $g('g-alertas'); if (!box) return;
  const al = gAlertas();
  box.innerHTML = renderReajustes() + al.map((a) => `<div class="g-alert g-alert-${a.tipo}" data-act="ir-aba" data-aba="${a.aba}" style="cursor:pointer">${marcaIcone('aviso')}${escapeHtml(a.texto)}</div>`).join('');
}

// ============================================================
// Render geral
// ============================================================
// abas que são do Premium (no Básico ganham o selo e mostram um painel curto; o que já foi lançado continua visível, só para consulta)
const G_TAB_RECURSO = { areceber: 'recebimentos', despesas: 'financeiro' };
function renderGestao() {
  if (!state) return;
  garantirOrcamentoState(state);
  if (!state.gestao) garantirGestaoState(state);
  document.querySelectorAll('.g-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.gtab === gAba);
    const id = G_TAB_RECURSO[b.dataset.gtab]; let selo = b.querySelector('.selo-premium');
    if (id && !recursoLiberado(id)) { if (!selo) b.insertAdjacentHTML('beforeend', recursoSeloHtml()); } else if (selo) selo.remove();
  });
  renderAlertas(); gAtualizarBadge();
  const box = $g('g-panel');
  ({ orcamentos: renderOrcamentos, pedidos: renderPedidos, areceber: renderAReceber, clientes: renderClientes, despesas: renderDespesas, filamento: renderFilamento, painel: renderPainel }[gAba] || renderOrcamentos)(box);
}

// Chamado depois de qualquer mudança (salvar orçamento, recarregar dados...).
function gestaoAtualizar() {
  if (!state) return;
  const ativa = $g('view-gestao') && $g('view-gestao').classList.contains('active');
  if (ativa) renderGestao(); else { gAtualizarBadge(); }
}

// ============================================================
// Eventos (delegação)
// ============================================================
$g('g-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.g-tab'); if (!b) return;
  gAba = b.dataset.gtab; gBusca = ''; renderGestao();
});

// Ações (cliques em [data-act]) e mudanças (campos [data-chg]) que CRIAM, EDITAM ou EXCLUEM dados passam por guardaEdicao()
// (permissoes.js). Outros arquivos (gestao-fin.js) registram as suas aqui.
const G_EDITAM = new Set(['cli-novo', 'cli-del', 'orc-del', 'orc-pedido', 'ped-del', 'fil-rolo', 'mover-orc', 'mover-ped']);   // 'cli-edit' abre em modo consulta quando é somente leitura (veja gEditarCliente)
const G_MUDANCAS_EDITAM = new Set(['orc-status', 'ped-status', 'ped-data', 'cfg-impr', 'cfg-horas', 'fil-disp', 'ped-canal']);

const G_ACOES = {
  'filtro': (d) => { gFiltro = d.f; renderGestao(); },
  'visao': (d) => {
    if (d.v === 'quadro' && !guardaRecurso('funil')) return;
    state.gestao.visao[d.tela] = d.v === 'quadro' ? 'quadro' : 'lista';
    scheduleSave(); renderGestao();
    const el = document.querySelector(`#g-panel [data-act="visao"][data-tela="${d.tela}"][data-v="${state.gestao.visao[d.tela]}"]`); if (el) el.focus();
  },
  'cli-novo': () => gEditarCliente(null),
  'cli-edit': (d) => gEditarCliente(d.id),
  'cli-orc': (d) => abrirOrcamento({ clienteId: d.id }),
  'cli-msg': (d) => abrirMensagem({ cliId: d.id }, d.modelo),
  'cli-del': async (d) => {
    const c = state.clientes.find((x) => x.id === d.id);
    if (c && (await kmConfirm(`Excluir o cliente "${c.nome}"? Os orçamentos antigos continuam com os dados dele.`))) {
      state.clientes = state.clientes.filter((x) => x.id !== d.id); scheduleSave(); renderGestao();
    }
  },
  'orc-edit': (d) => abrirOrcamento({ id: d.id }),
  'orc-dup': (d) => abrirOrcamento({ copiarDe: d.id }),
  'orc-msg': (d) => abrirMensagem({ orcId: d.id }, 'cobrancaOrcamento'),
  'orc-pdf': async (d) => {
    const o = state.orcamentos.find((x) => x.id === d.id);
    try { await orcGerarEAbrirPdf(o); } catch (e) { console.error(e); alert('Não foi possível gerar o PDF: ' + (e && e.message ? e.message : e)); }
  },
  'orc-del': async (d) => {
    const o = state.orcamentos.find((x) => x.id === d.id);
    if (!o || !(await kmConfirm(`Excluir o orçamento Nº ${orcPad(o.numero)} de ${o.cliente.nome}?`))) return;
    // o pedido ligado a ele continua existindo: guarda o valor antes de o orçamento sumir
    (state.pedidos || []).filter((p) => p.orcId === o.id).forEach((p) => { p.total = reaisDe(cent(gOrcTotal(o))); });
    state.orcamentos = state.orcamentos.filter((x) => x.id !== d.id); scheduleSave(); renderGestao();
  },
  'orc-pedido': (d) => { gOferecerPedido(d.id); },
  'ir-pedidos': () => { gAba = 'pedidos'; renderGestao(); },
  'ir-filamento': () => { gAba = 'filamento'; renderGestao(); },
  'ir-aba': (d) => { gAba = d.aba; renderGestao(); },
  'ped-del': async (d) => {
    const p = state.pedidos.find((x) => x.id === d.id);
    const temPg = p && (p.pagamentos || []).length;
    if (!p || !(await kmConfirm(`Excluir o pedido Nº ${orcPad(p.numero)} de ${p.cliente}?` + (temPg ? `\n\nAtenção: ele tem ${p.pagamentos.length} recebimento(s) registrado(s) (${finMoedaC(finPedResumo(p).recebidoC)}), que também serão excluídos.` : '')))) return;
    state.pedidos = state.pedidos.filter((x) => x.id !== d.id);
    const o = state.orcamentos.find((x) => x.pedidoId === d.id); if (o) o.pedidoId = null;
    scheduleSave(); renderGestao();
  },
  'mover-orc': (d) => {
    const o = state.orcamentos.find((x) => x.id === d.id);
    if (o && gMudarStatusOrc(o, d.para)) gFocarCartao(d.id);
  },
  'mover-ped': async (d) => {
    const p = state.pedidos.find((x) => x.id === d.id);
    if (p) { await gMudarStatusPedido(p, d.para); renderGestao(); gFocarCartao(d.id); }
  },
  'fil-rolo': (d) => {
    const m = gMateriais().find((x) => x.id === d.id); if (!m) return;
    const disp = state.filamento.disponivel; disp[d.id] = (Number(disp[d.id]) || 0) + (Number(m.pesoRolo) || 1000);
    scheduleSave(); renderGestao();
  },
};

// Depois de mover um cartão no quadro, devolve o foco do teclado para ele (na nova coluna).
function gFocarCartao(id) {
  const el = document.querySelector(`#g-panel .g-qcard[data-id="${id}"] button`);
  if (el) el.focus();
}

const G_MUDANCAS = {
  'orc-status': (el) => { const o = state.orcamentos.find((x) => x.id === el.dataset.id); if (o) gMudarStatusOrc(o, el.value); },
  'ped-status': async (el) => { const p = state.pedidos.find((x) => x.id === el.dataset.id); if (p) { await gMudarStatusPedido(p, el.value); renderGestao(); } },
  'ped-data': (el) => { const p = state.pedidos.find((x) => x.id === el.dataset.id); if (p) { p.entregaPrevista = el.value; scheduleSave(); renderGestao(); } },
  'ped-canal': (el) => { const p = state.pedidos.find((x) => x.id === el.dataset.id); if (p) { p.canal = FIN_CANAIS[el.value] ? el.value : ''; scheduleSave(); renderGestao(); } },
  'cfg-impr': (el) => { state.orcamentoConfig.impressorasAtivas = Math.max(1, Math.round(pnum(el.value)) || 1); scheduleSave(); renderGestao(); },
  'cfg-horas': (el) => { state.orcamentoConfig.horasPorDia = Math.min(24, Math.max(1, Math.round(pnum(el.value)) || HORAS_DIA_PADRAO)); scheduleSave(); renderGestao(); },
  'fil-disp': (el) => {
    state.filamento.disponivel[el.dataset.id] = el.value === '' ? '' : Math.max(0, pnum(el.value) || 0);
    scheduleSave(); renderGestao();
  },
  'cli-filtro-tipo': (el) => { gCliTipo = el.value; renderGestao(); },
  'cli-filtro-origem': (el) => { gCliOrigem = el.value; renderGestao(); },
  'cli-ordem': (el) => { gCliOrdem = el.value; renderGestao(); },
};

$g('g-panel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  e.preventDefault();
  const f = G_ACOES[b.dataset.act]; if (!f) return;
  if (G_EDITAM.has(b.dataset.act) && !guardaEdicao()) return;
  f(b.dataset, b);
});
$g('g-panel').addEventListener('change', (e) => {
  const el = e.target.closest('[data-chg]');
  if (el) {
    const f = G_MUDANCAS[el.dataset.chg]; if (!f) return;
    if (G_MUDANCAS_EDITAM.has(el.dataset.chg) && !guardaEdicao()) { renderGestao(); return; }   // bloqueado: volta o campo ao valor salvo
    f(el); return;
  }
  if (e.target.id === 'g-mes') { gMes = e.target.value || gMes; renderGestao(); }
});
$g('g-panel').addEventListener('input', (e) => {
  if (e.target.id !== 'g-busca') return;
  gBusca = e.target.value;
  if (gAba === 'orcamentos') renderOrcLista(); else renderGestao();
  if (gAba !== 'orcamentos') { const i = $g('g-busca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
});
// seções recolhíveis (<details data-sec>): lembram se ficaram abertas depois de redesenhar a tela
$g('g-panel').addEventListener('toggle', (e) => {
  const d = e.target; if (d && d.dataset && d.dataset.sec) gSecAberta[d.dataset.sec] = d.open;
}, true);

// ---- arrastar e soltar no quadro (opcional: os botões "←/→" fazem o mesmo, pelo teclado também) ----
let gArrastando = null;
$g('g-panel').addEventListener('dragstart', (e) => {
  const c = e.target.closest && e.target.closest('.g-qcard'); if (!c) return;
  gArrastando = { tipo: c.dataset.tipo, id: c.dataset.id };
  e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.dataset.tipo + ':' + c.dataset.id); } catch (err) { /* ignora */ }
});
$g('g-panel').addEventListener('dragover', (e) => {
  const col = e.target.closest && e.target.closest('.g-col'); if (!col || !gArrastando || col.dataset.tipo !== gArrastando.tipo) return;
  e.preventDefault(); col.classList.add('g-col-alvo');
});
$g('g-panel').addEventListener('dragleave', (e) => { const col = e.target.closest && e.target.closest('.g-col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('g-col-alvo'); });
$g('g-panel').addEventListener('dragend', () => { gArrastando = null; document.querySelectorAll('.g-col-alvo').forEach((c) => c.classList.remove('g-col-alvo')); });
$g('g-panel').addEventListener('drop', async (e) => {
  const col = e.target.closest && e.target.closest('.g-col'); if (!col || !gArrastando || col.dataset.tipo !== gArrastando.tipo) return;
  e.preventDefault();
  const { tipo, id } = gArrastando; gArrastando = null;
  document.querySelectorAll('.g-col-alvo').forEach((c) => c.classList.remove('g-col-alvo'));
  if (tipo === 'orc') { const o = state.orcamentos.find((x) => x.id === id); if (o && (o.status || 'rascunho') !== col.dataset.col) { if (gMudarStatusOrc(o, col.dataset.col)) gFocarCartao(id); } }
  else { const p = state.pedidos.find((x) => x.id === id); if (p && p.status !== col.dataset.col && guardaEdicao()) { await gMudarStatusPedido(p, col.dataset.col); renderGestao(); gFocarCartao(id); } }
});
$g('g-alertas').addEventListener('click', (e) => {
  const r = e.target.closest('[data-act^="reaj-"]');
  if (r) { gAcaoReajuste(r.dataset.act, r.dataset.id); return; }
  const b = e.target.closest('[data-act="ir-aba"]'); if (b) { gAba = b.dataset.aba; renderGestao(); }
});
async function gAcaoReajuste(act, id) {
  // Depois de redesenhar a lista, devolve o foco do teclado para um botão que ainda existe.
  const foco = (sel) => { const el = document.querySelector('#g-alertas ' + sel) || document.querySelector('#g-tabs .g-tab.active'); if (el) el.focus(); };
  if (act === 'reaj-mais') { gReajTodos = !gReajTodos; renderGestao(); foco('[data-act="reaj-mais"]'); return; }
  if (act === 'reaj-abrir') { irParaView('objetos'); openModal(id); return; }
  if ((act === 'reaj-ok' || act === 'reaj-todos') && !guardaEdicao()) return;     // "já atualizei" muda o preço publicado do produto
  if (act === 'reaj-ok') {
    const o = (state.objetos || []).find((x) => x.id === id); if (!o) return;
    marcarPrecoPublicado(o); scheduleSave(); renderAllObjetosGrids(); foco('[data-act="reaj-ok"]'); return;
  }
  if (act === 'reaj-todos') {
    const lista = listaReajustes();
    if (!lista.length) return;
    if (!(await kmConfirm(`Marcar ${lista.length} produto(s) como atualizados na sua loja/anúncio?\n\nFaça isso só depois de ajustar os preços lá. O preço calculado de hoje passa a ser o preço publicado de cada um.`))) return;
    lista.forEach((r) => { const o = state.objetos.find((x) => x.id === r.id); if (o) marcarPrecoPublicado(o); });
    scheduleSave(); renderAllObjetosGrids(); foco('[data-act="reaj-ok"]');
  }
}
