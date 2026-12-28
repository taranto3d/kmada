// ============================================================
// Tela da gestão financeira: recebimentos por pedido, "A receber", despesas, painel (dinheiro do mês, meta,
// limite do MEI, vendas por canal), exportação CSV para o contador e configurações da gestão.
// Os cálculos ficam em financeiro.js; aqui só há telas e ligações. Carregado depois do gestao.js e do mensagens.js.
// ============================================================

// ---------------- salvar arquivo (mesmo mecanismo do backup: baixa para a pasta Downloads) ----------------
function baixarTexto(texto, nomeArquivo, tipo) {
  const blob = new Blob([texto], { type: tipo || 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ============================================================
// Recebimentos de um pedido
// ============================================================
// Regras (sem tela): devolve { ok, erro, pagamento }. O valor maior que o saldo é permitido (o aviso é da tela).
function finRegistrarPagamento(p, dados, idEdicao) {
  if (!guardaEdicao()) return { ok: false, erro: '', bloqueado: true };
  const valorC = cent(dados.valor);
  if (!(valorC > 0)) return { ok: false, erro: 'Informe um valor maior que zero.', campo: 'valor' };
  if (!finDataValida(dados.data)) return { ok: false, erro: 'Informe a data do recebimento.', campo: 'data' };
  const forma = FIN_FORMAS[dados.forma] ? dados.forma : 'outro';
  if (!p.pagamentos) p.pagamentos = [];
  let pg = idEdicao ? p.pagamentos.find((x) => x.id === idEdicao) : null;
  if (idEdicao && !pg) return { ok: false, erro: 'Recebimento não encontrado.' };
  if (!pg) {
    pg = { id: 'pg_' + Date.now() + gRid(), numero: p.pagamentos.reduce((m, x) => Math.max(m, x.numero || 0), 0) + 1 };
    p.pagamentos.push(pg);
  }
  pg.data = dados.data; pg.valor = reaisDe(valorC); pg.forma = forma; pg.obs = String(dados.obs || '').trim();
  p.legado = false;
  scheduleSave();
  gestaoAtualizar();
  return { ok: true, pagamento: pg };
}

function finExcluirPagamento(p, idPg) {
  if (!guardaEdicao()) return false;
  const antes = (p.pagamentos || []).length;
  p.pagamentos = (p.pagamentos || []).filter((x) => x.id !== idPg);
  if (p.pagamentos.length === antes) return false;
  scheduleSave(); gestaoAtualizar();
  return true;
}

function abrirRecebimentos(pedId, opcoes) {
  const p0 = (state.pedidos || []).find((x) => x.id === pedId);
  if (!p0) return null;
  opcoes = opcoes || {};
  const consulta = !recursoLiberado('recebimentos');      // Básico: só consulta o que já foi lançado (sem registrar, editar, excluir nem recibo)
  if (consulta && !(p0.pagamentos || []).length) { recursoAviso('recebimentos'); return null; }
  const m = gModal(`Recebimentos · Pedido Nº ${orcPad(p0.numero)}`, 640);
  let editando = null;       // id do recebimento em edição
  let preencher = opcoes.preencher || null;
  const pintar = (foco) => {
    const p = state.pedidos.find((x) => x.id === pedId);
    if (!p) { m.fechar(); return; }
    const r = finPedResumo(p);
    const lista = finPagamentosOrdenados(p);
    const ed = editando ? p.pagamentos.find((x) => x.id === editando) : null;
    const f = ed || preencher || {};
    const venc = finVencimento(p);
    m.body.innerHTML = `
      <div class="g-rec-resumo">
        <div><small>Cliente</small><strong>${escapeHtml(p.cliente)}</strong></div>
        <div><small>Valor do pedido</small><strong>${finMoedaC(r.totalC)}</strong></div>
        <div><small>Recebido</small><strong>${finMoedaC(r.recebidoC)}</strong></div>
        <div><small>${r.saldoC < 0 ? 'Recebido a mais' : 'Saldo a receber'}</small><strong class="${r.situacao === 'atrasado' ? 'g-neg' : ''}">${finMoedaC(Math.abs(r.saldoC))}</strong></div>
        <div><small>Situação</small>${gBadgePagamento(r)}</div>
      </div>
      <h3 class="orc-h">Recebimentos registrados (${lista.length})</h3>
      ${lista.length ? `<div class="g-pg-lista">${lista.map((q) => `<div class="g-pg" data-pg="${escapeAttr(q.id)}">
          <span class="g-pg-data">${finFmtData(q.data)}</span><span class="g-pg-forma">${escapeHtml(FIN_FORMAS[q.forma])}</span><strong class="g-pg-valor">${orcMoeda(q.valor)}</strong>
          <span class="g-pg-obs">${escapeHtml(q.obs)}</span>
          <span class="g-pg-acts">${consulta ? '' : `<button type="button" class="ghost-btn small" data-pgact="recibo" data-id="${escapeAttr(q.id)}" aria-label="Gerar recibo de ${orcMoeda(q.valor)} de ${finFmtData(q.data)}">Recibo</button>
            <button type="button" class="ghost-btn small" data-pgact="editar" data-id="${escapeAttr(q.id)}" aria-label="Editar recebimento de ${finFmtData(q.data)}">Editar</button>
            <button type="button" class="ghost-btn small danger" data-pgact="excluir" data-id="${escapeAttr(q.id)}" aria-label="Excluir recebimento de ${finFmtData(q.data)}">Excluir</button>`}</span></div>`).join('')}</div>`
        : '<p class="hint">Nenhum recebimento ainda. Registre abaixo a entrada ou qualquer pagamento que o cliente fizer.</p>'}
      ${consulta ? `${recursoNotaHtml('recebimentos', 'Recurso do plano Premium. Os recebimentos já lançados ficam aqui só para consulta; para registrar novos, use o Premium.')}` : `<h3 class="orc-h">${ed ? 'Editar recebimento' : 'Registrar recebimento'} ${Q('recebimentos')}</h3>
      <div class="field-grid">
        <div class="field-row"><label for="pg-data">Data do recebimento</label><input type="date" id="pg-data" value="${escapeAttr(f.data || finHoje())}" /></div>
        <div class="field-row"><label for="pg-valor">Valor (R$)</label><input type="text" inputmode="decimal" data-num min="0" step="0.01" id="pg-valor" value="${f.valor != null ? nv(f.valor, 2) : (r.saldoC > 0 ? nv(reaisDe(r.saldoC), 2) : '')}" /></div>
        <div class="field-row"><label for="pg-forma">Forma</label><select id="pg-forma">${gOpcoes(FIN_FORMAS, f.forma || 'pix')}</select></div>
      </div>
      <div class="field-row"><label for="pg-obs">Observação (opcional)</label><input type="text" id="pg-obs" value="${escapeAttr(f.obs || '')}" placeholder="Ex.: entrada de 40%, comprovante no WhatsApp" /></div>
      <p class="campo-aviso" id="pg-erro" role="alert" hidden></p>
      <div class="storage-actions"><button type="button" class="primary-btn" id="pg-salvar">${ed ? 'Salvar alteração' : 'Registrar recebimento'}</button>${ed ? '<button type="button" class="ghost-btn" id="pg-cancelar">Cancelar edição</button>' : ''}</div>
      <h3 class="orc-h">Vencimento do saldo ${Q('vencimento')}</h3>
      <div class="field-grid">
        <div class="field-row"><label for="pg-venc">Data para receber o que falta</label><input type="date" id="pg-venc" value="${escapeAttr(venc)}" /></div>
      </div>
      <p class="hint">Sem alterar, vale a entrega prevista (${finFmtData(p.entregaPrevista)}). ${p.vencimentoSaldo ? '<button type="button" class="link-btn" id="pg-venc-padrao">Voltar a usar a entrega prevista</button>' : ''}</p>`}`;
    preencher = null;
    if (consulta) return;
    const erro = m.body.querySelector('#pg-erro');
    const salvar = async () => {
      const dados = { data: m.body.querySelector('#pg-data').value, valor: pnum(m.body.querySelector('#pg-valor').value), forma: m.body.querySelector('#pg-forma').value, obs: m.body.querySelector('#pg-obs').value };
      if (!guardaEdicao()) return;
      const pAtual = state.pedidos.find((x) => x.id === pedId); const rr = finPedResumo(pAtual);
      const ant = editando ? cent(pAtual.pagamentos.find((x) => x.id === editando).valor) : 0;
      if (cent(dados.valor) > 0 && rr.saldoC + ant > 0 && cent(dados.valor) > rr.saldoC + ant
        && !(await kmConfirm(`O valor (${orcMoeda(dados.valor)}) é maior que o saldo do pedido (${finMoedaC(rr.saldoC + ant)}).\n\nRegistrar mesmo assim?`))) return;
      const res = finRegistrarPagamento(pAtual, dados, editando);
      if (!res.ok) { if (res.erro) { erro.textContent = res.erro; erro.hidden = false; const c = m.body.querySelector('#pg-' + (res.campo || 'valor')); if (c) c.focus(); } return; }
      editando = null;
      pintar('#pg-valor');
    };
    m.body.querySelector('#pg-salvar').addEventListener('click', salvar);
    m.body.querySelectorAll('#pg-data, #pg-valor, #pg-obs').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } }));
    const canc = m.body.querySelector('#pg-cancelar'); if (canc) canc.addEventListener('click', () => { editando = null; pintar('#pg-valor'); });
    m.body.querySelector('#pg-venc').addEventListener('change', (e) => {
      if (!guardaEdicao()) { pintar(); return; }
      p.vencimentoSaldo = finDataValida(e.target.value) ? e.target.value : ''; scheduleSave(); gestaoAtualizar(); pintar('#pg-venc');
    });
    const vp = m.body.querySelector('#pg-venc-padrao'); if (vp) vp.addEventListener('click', () => { if (!guardaEdicao()) return; p.vencimentoSaldo = ''; scheduleSave(); gestaoAtualizar(); pintar('#pg-venc'); });
    m.body.querySelectorAll('[data-pgact]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.id;
      if (b.dataset.pgact === 'editar') { if (!guardaEdicao()) return; editando = id; pintar('#pg-valor'); }
      else if (b.dataset.pgact === 'excluir') {
        const q = p.pagamentos.find((x) => x.id === id);
        if (q && !guardaEdicao()) return;      // antes de perguntar: se está bloqueado, nem pergunta
        if (q && (await kmConfirm(`Excluir o recebimento de ${orcMoeda(q.valor)} (${finFmtData(q.data)})?`))) { finExcluirPagamento(p, id); if (editando === id) editando = null; pintar(); }
      } else if (b.dataset.pgact === 'recibo') {
        b.disabled = true;
        try { await reciboGerarEAbrir(pedId, id); } catch (e) { console.error(e); alert('Não foi possível gerar o recibo: ' + (e && e.message ? e.message : e)); }
        b.disabled = false;
      }
    }));
    if (foco) { const c = m.body.querySelector(foco); if (c) c.focus(); }
  };
  pintar();
  gBotao(m.footer, 'Fechar', 'ghost-btn', () => { m.fechar(); });
  return m;
}

// ============================================================
// Aba "A receber"
// ============================================================
let gFiltroRec = 'abertos';
const G_FILTROS_REC = { abertos: 'Em aberto', atrasados: 'Atrasados', parciais: 'Parciais', pendentes: 'Pendentes', pagos: 'Quitados' };

function gPedidosParaReceber() {
  const hoje = finHoje();
  return (state.pedidos || []).map((p) => ({ p, r: finPedResumo(p, hoje) })).filter(({ r }) => {
    if (gFiltroRec === 'pagos') return r.situacao === 'pago';
    if (r.saldoC <= 0) return false;
    if (gFiltroRec === 'atrasados') return r.situacao === 'atrasado';
    if (gFiltroRec === 'parciais') return r.situacao === 'parcial';
    if (gFiltroRec === 'pendentes') return r.situacao === 'pendente';
    return true;
  }).sort((a, b) => {
    if (gFiltroRec === 'pagos') return a.p.numero - b.p.numero;
    const at = (x) => (x.r.situacao === 'atrasado' ? 0 : 1);
    return (at(a) - at(b)) || String(a.r.venc || '9999').localeCompare(String(b.r.venc || '9999')) || (a.p.numero - b.p.numero);
  });
}

function renderAReceber(box) {
  if (!recursoLiberado('recebimentos')) { gAbaPremium(box, 'recebimentos', recursoTemDados('recebimentos'), renderAReceberCorpo); return; }
  renderAReceberCorpo(box);
}
// Aba do Premium vista no Básico: painel curto; se já havia lançamentos (plano rebaixado), eles aparecem abaixo, só para consulta.
function gAbaPremium(box, id, temDados, corpo) {
  box.innerHTML = recursoPainelHtml(id, { comDados: temDados }) + (temDados ? `<div class="recurso-corpo" data-recurso="${id}"></div>` : '');
  if (temDados) corpo(box.querySelector('.recurso-corpo'));
}
function renderAReceberCorpo(box) {
  const hoje = finHoje();
  const fin = finResumoGeral(hoje);
  const mes = hoje.slice(0, 7);
  const lista = gPedidosParaReceber();
  const chip = (k) => `<button type="button" class="g-chip${gFiltroRec === k ? ' active' : ''}" data-act="rec-filtro" data-f="${k}" aria-pressed="${gFiltroRec === k}">${G_FILTROS_REC[k]}</button>`;
  box.innerHTML = `
    <div class="g-cards">
      <div class="g-card"><small>Total a receber ${Q('areceber')}</small><strong>${finMoedaC(fin.aReceberC)}</strong><span>${fin.nAbertos} pedido(s) com saldo</span></div>
      <div class="g-card"><small>Atrasado</small><strong style="color:${fin.nAtrasados ? 'var(--neg-texto)' : 'inherit'}">${finMoedaC(fin.atrasadoC)}</strong><span>${fin.nAtrasados} pedido(s) passaram do vencimento</span></div>
      <div class="g-card"><small>Recebido neste mês</small><strong style="color:var(--ok-texto)">${finMoedaC(finRecebidoC(mes))}</strong><span>${finNumRecebimentos(mes)} recebimento(s)</span></div>
    </div>
    ${fin.nLegado ? `<div class="g-nota" role="note">${fin.nLegado} pedido(s) criado(s) antes do controle de recebimentos estão sem pagamento registrado e aparecem como a receber. Se já foram pagos: <button type="button" class="link-btn" data-act="rec-legado">marcar todos como já recebidos</button>.</div>` : ''}
    <div class="g-bar"><div class="g-chips" role="group" aria-label="Filtrar por situação do pagamento">${Object.keys(G_FILTROS_REC).map(chip).join('')}</div></div>
    <div id="g-lista"></div>`;
  const out = box.querySelector('#g-lista');
  if (!lista.length) {
    out.innerHTML = `<div class="empty-state"><p>${gFiltroRec === 'pagos' ? 'Nenhum pedido quitado ainda.' : (fin.nAbertos ? 'Nenhum pedido nesse filtro.' : 'Nada a receber no momento. Quando um pedido tiver saldo em aberto (total menos o que já foi recebido), ele aparece aqui, com o vencimento e o botão para cobrar.')}</p></div>`;
    return;
  }
  out.innerHTML = lista.map(({ p, r }) => `<div class="g-row g-rec${r.situacao === 'atrasado' ? ' g-rec-atrasado' : ''}" data-id="${escapeAttr(p.id)}">
      <div class="g-row-main"><strong>Pedido Nº ${orcPad(p.numero)} · ${escapeHtml(p.cliente)}</strong>
        <small>${gBadgePagamento(r)} ${r.situacao === 'atrasado' ? `venceu em ${finFmtData(r.venc)} (${r.diasAtraso} dia(s) de atraso)` : (r.saldoC > 0 ? (r.venc ? 'vence em ' + finFmtData(r.venc) : 'sem vencimento definido') : 'quitado')}</small></div>
      <div class="g-row-num"><small>${r.saldoC > 0 ? 'Saldo' : 'Recebido'}</small><strong class="${r.situacao === 'atrasado' ? 'g-neg' : ''}">${finMoedaC(r.saldoC > 0 ? r.saldoC : r.recebidoC)}</strong><small>${finMoedaC(r.recebidoC)} de ${finMoedaC(r.totalC)}</small></div>
      <div class="g-row-num"><small>Vencimento do saldo</small><input type="date" data-chg="ped-venc" data-id="${escapeAttr(p.id)}" aria-label="Vencimento do saldo do pedido ${orcPad(p.numero)}" value="${escapeAttr(r.venc)}" /></div>
      <div class="g-row-acts">
        <button type="button" class="ghost-btn small" data-act="ped-receber" data-id="${escapeAttr(p.id)}"${recursoLiberado('recebimentos') ? '' : ' data-recurso-ok'}>${!recursoLiberado('recebimentos') ? 'Ver recebimentos' : (r.saldoC > 0 ? 'Receber' : 'Recebimentos')}</button>
        ${r.saldoC > 0 && recursoLiberado('funil') ? `<button type="button" class="ghost-btn small" data-act="ped-cobrar" data-id="${escapeAttr(p.id)}" aria-label="Mensagem de cobrança do pedido ${orcPad(p.numero)}">Cobrar</button>` : ''}
      </div></div>`).join('');
}

// ============================================================
// Aba "Despesas"
// ============================================================
function finSalvarDespesa(dados, id) {
  if (!recursoLiberado('financeiro') || !guardaEdicao()) return { ok: false, erro: '', bloqueado: true };
  const valorC = cent(dados.valor);
  if (!(valorC > 0)) return { ok: false, erro: 'Informe um valor maior que zero.', campo: 'valor' };
  if (!finDataValida(dados.data)) return { ok: false, erro: 'Informe a data da despesa.', campo: 'data' };
  const categoria = FIN_CATEGORIAS[dados.categoria] ? dados.categoria : 'outras';
  const recorrente = !!dados.recorrente;
  const ate = recorrente && /^\d{4}-(0[1-9]|1[0-2])$/.test(dados.ate || '') ? dados.ate : '';
  if (ate && ate < finMesDe(dados.data)) return { ok: false, erro: 'O mês final da repetição não pode ser anterior à data da despesa.', campo: 'ate' };
  let d = id ? state.despesas.find((x) => x.id === id) : null;
  if (id && !d) return { ok: false, erro: 'Despesa não encontrada.' };
  if (!d) { d = { id: 'dsp_' + Date.now() + gRid() }; state.despesas.push(d); }
  Object.assign(d, { data: dados.data, categoria, valor: reaisDe(valorC), descricao: String(dados.descricao || '').trim(), recorrente, ate });
  scheduleSave(); gestaoAtualizar();
  return { ok: true, despesa: d };
}

function abrirDespesa(id) {
  if (!guardaRecurso('financeiro') || !guardaEdicao()) return;
  const d = id ? state.despesas.find((x) => x.id === id) : null;
  if (id && !d) return;
  const f = d || { data: finHoje(), categoria: 'filamento', valor: '', descricao: '', recorrente: false, ate: '' };
  const m = gModal(d ? 'Editar despesa' : 'Nova despesa', 520);
  m.body.innerHTML = `
    <div class="field-grid">
      <div class="field-row"><label for="dp-data">Data</label><input type="date" id="dp-data" value="${escapeAttr(f.data)}" /></div>
      <div class="field-row"><label for="dp-valor">Valor (R$)</label><input type="text" inputmode="decimal" data-num min="0" step="0.01" id="dp-valor" value="${f.valor === '' ? '' : nv(f.valor, 2)}" /></div>
      <div class="field-row"><label for="dp-cat">Categoria</label><select id="dp-cat">${gOpcoes(FIN_CATEGORIAS, f.categoria)}</select></div>
    </div>
    <div class="field-row"><label for="dp-desc">Descrição (opcional)</label><input type="text" id="dp-desc" value="${escapeAttr(f.descricao)}" placeholder="Ex.: 2 rolos de PLA preto" /></div>
    <div class="field-row checkbox-row"><label><input type="checkbox" id="dp-rec"${f.recorrente ? ' checked' : ''} /> Repete todo mês (ex.: DAS do MEI, aluguel, internet)</label></div>
    <div class="field-row" id="dp-ate-box"${f.recorrente ? '' : ' hidden'}><label for="dp-ate">Repetir até (mês; deixe vazio para continuar)</label><input type="month" id="dp-ate" value="${escapeAttr(f.ate || '')}" /></div>
    <p class="campo-aviso" id="dp-erro" role="alert" hidden></p>`;
  const rec = m.body.querySelector('#dp-rec'), box = m.body.querySelector('#dp-ate-box'), erro = m.body.querySelector('#dp-erro');
  rec.addEventListener('change', () => { box.hidden = !rec.checked; });
  gBotao(m.footer, 'Cancelar', 'ghost-btn', m.fechar);
  gBotao(m.footer, 'Salvar', 'primary-btn', () => {
    const res = finSalvarDespesa({ data: m.body.querySelector('#dp-data').value, valor: pnum(m.body.querySelector('#dp-valor').value), categoria: m.body.querySelector('#dp-cat').value,
      descricao: m.body.querySelector('#dp-desc').value, recorrente: rec.checked, ate: m.body.querySelector('#dp-ate').value }, id);
    if (!res.ok) { if (res.erro) { erro.textContent = res.erro; erro.hidden = false; const c = m.body.querySelector('#dp-' + ({ valor: 'valor', data: 'data', ate: 'ate' }[res.campo] || 'valor')); if (c) c.focus(); } return; }
    m.fechar();
  });
}

function renderDespesas(box) {
  if (!recursoLiberado('financeiro')) { gAbaPremium(box, 'financeiro', recursoTemDados('financeiro') && (state.despesas || []).length > 0, renderDespesasCorpo); return; }
  renderDespesasCorpo(box);
}
function renderDespesasCorpo(box) {
  if (!gMes) gMes = finHoje().slice(0, 7);
  const ocs = finDespesasDoMes(gMes);
  const totalC = ocs.reduce((s, x) => s + x.valorC, 0);
  const porCat = finDespesasPorCategoriaC(gMes);
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1])[0];
  box.innerHTML = `
    <div class="g-bar"><label style="display:flex;gap:8px;align-items:center;">Mês <input type="month" id="g-mes" value="${gMes}" style="width:auto;" data-recurso-ok /></label>
      <button type="button" class="ghost-btn" data-act="dsp-nova">+ Nova despesa</button></div>
    <div class="g-cards">
      <div class="g-card"><small>Despesas do mês ${Q('despesas')}</small><strong>${finMoedaC(totalC)}</strong><span>${ocs.length} lançamento(s)</span></div>
      <div class="g-card"><small>Maior categoria</small><strong>${top ? escapeHtml(FIN_CATEGORIAS[top[0]]) : '—'}</strong><span>${top ? finMoedaC(top[1]) : 'sem despesas no mês'}</span></div>
      <div class="g-card"><small>Repetem todo mês</small><strong>${finMoedaC(ocs.filter((x) => x.repete).reduce((s, x) => s + x.valorC, 0))}</strong><span>${ocs.filter((x) => x.repete).length} despesa(s) fixa(s)</span></div>
    </div>
    ${Object.keys(porCat).length ? `<p class="g-cats">${Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="g-tag">${escapeHtml(FIN_CATEGORIAS[k])} ${finMoedaC(v)}</span>`).join(' ')}</p>` : ''}
    <div id="g-lista">${ocs.length ? ocs.map((x) => `<div class="g-row g-dsp" data-id="${escapeAttr(x.d.id)}">
      <div class="g-row-main"><strong>${escapeHtml(x.d.descricao || FIN_CATEGORIAS[x.d.categoria])}</strong><small>${finFmtData(x.data)} · ${escapeHtml(FIN_CATEGORIAS[x.d.categoria])}${x.repete ? ` · <span class="g-tag">todo mês${x.d.ate ? ' até ' + finNomeMes(x.d.ate) : ''}</span>` : ''}</small></div>
      <div class="g-row-num"><small>Valor</small><strong>${finMoedaC(x.valorC)}</strong></div>
      <div class="g-row-acts"><button type="button" class="ghost-btn small" data-act="dsp-edit" data-id="${escapeAttr(x.d.id)}">Editar</button>
        <button type="button" class="ghost-btn small danger" data-act="dsp-del" data-id="${escapeAttr(x.d.id)}">Excluir</button></div></div>`).join('')
      : '<div class="empty-state"><p>Nenhuma despesa neste mês. Registre filamento, embalagem, energia, DAS e o que mais sair do seu bolso: o Painel usa isso para mostrar o seu lucro real.</p></div>'}</div>`;
}

// ============================================================
// Painel: dinheiro do mês, meta, limite do MEI, canais, exportação
// ============================================================
// Lucro estimado dos orçamentos aprovados no mês (mesma conta dos cards do Painel): receita − impostos embutidos − custo.
function gLucroEstimadoC(ym) {
  let r = 0, i = 0, c = 0;
  (state.orcamentos || []).filter((o) => o.status === 'aprovado' && gMesDe(o) === ym).forEach((o) => {
    const x = gReceitaCusto(o); r += x.receita; i += x.imposto; c += x.custo;
  });
  return cent(r - i - c);
}

function gProgresso(pct, rotulo, cor) {
  const v = Math.max(0, Math.min(100, pct));
  return `<div class="g-prog" role="progressbar" aria-label="${escapeAttr(rotulo)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v)}"><span style="width:${v}%;${cor ? `background:${cor}` : ''}"></span></div>`;
}
const gCorMoeda = (c) => (c >= 0 ? 'var(--ok-texto)' : 'var(--neg-texto)');

function finMeiSituacao(acumC, limite) {
  const pct = limite > 0 ? (acumC / 100) / limite * 100 : 0;
  const alerta = state.gestao.meiAlertaPct;
  if (pct > 120) return { nivel: 'acima', pct, texto: 'Acima de 20% do limite: o desenquadramento do MEI tende a valer desde 1º de janeiro. Procure o contador agora.' };
  if (pct > 100) return { nivel: 'tolerancia', pct, texto: 'Passou do limite, mas está na faixa de tolerância de 20%: em regra há DAS complementar sobre o excedente e a passagem para ME no ano seguinte. Fale com o contador.' };
  if (pct >= alerta) return { nivel: 'atencao', pct, texto: `Você já usou ${Math.round(pct)}% do limite (alerta em ${alerta}%). Comece a planejar com o contador.` };
  return { nivel: 'ok', pct, texto: 'Dentro do limite.' };
}

function finPainelRender(box) {
  const extra = box.querySelector('#g-fin-extra'); if (!extra) return;
  const liberado = recursoLiberado('financeiro');
  const temDados = !liberado && recursoTemDados('financeiro');
  if (!liberado && !temDados) { extra.innerHTML = recursoPainelHtml('financeiro'); return; }       // Básico sem lançamentos de gestão: só o painel curto
  const hoje = finHoje(), ym = gMes, ano = Number(ym.slice(0, 4));
  const g = state.gestao;
  const recebC = finRecebidoC(ym), despC = finDespesasTotalC(ym), lucroRealC = recebC - despC;
  const estC = gLucroEstimadoC(ym), difC = lucroRealC - estC, vendidoC = finVendidoC(ym);
  const fin = finResumoGeral(hoje);

  // meta do mês
  const baseNome = g.baseMeta === 'caixa' ? 'recebido' : 'vendido (aprovado)';
  const fatMesC = finFaturamentoMesC(ym);
  const metaC = cent(g.metaMensal);
  const metaHtml = metaC > 0 ? (() => {
    const pct = fatMesC / metaC * 100;
    return `<div class="g-meta-num"><strong>${finMoedaC(fatMesC)}</strong> de ${finMoedaC(metaC)} <span class="g-fraco">(${Math.round(pct)}%)</span></div>
      ${gProgresso(pct, 'Progresso da meta mensal', pct >= 100 ? 'var(--k-verde)' : '')}
      <small>${pct >= 100 ? 'Meta batida neste mês.' : `Faltam ${finMoedaC(metaC - fatMesC)} para a meta.`} Base: ${baseNome}.</small>`;
  })() : `<small>Você ainda não definiu uma meta. <button type="button" class="link-btn" data-act="ir-config-gestao"${liberado ? '' : ' data-recurso-ok'}>Definir em Configurações</button></small>`;

  // limite do MEI
  const limite = finMeiLimite(ano), acumC = finFaturamentoAnoC(ano), mei = finMeiSituacao(acumC, limite);
  const mesesPassados = ano === Number(hoje.slice(0, 4)) ? Number(hoje.slice(5, 7)) : (ano < Number(hoje.slice(0, 4)) ? 12 : 0);
  const projC = mesesPassados > 0 && ano >= Number(hoje.slice(0, 4)) ? Math.round(acumC / mesesPassados * 12) : null;
  const corMei = mei.nivel === 'ok' ? '' : (mei.nivel === 'atencao' ? 'var(--destaque)' : 'var(--primaria)');
  const meiHtml = `<div class="g-meta-num"><strong>${finMoedaC(acumC)}</strong> de ${orcMoeda(limite)} <span class="g-fraco">(${Math.round(mei.pct)}%)</span></div>
    ${gProgresso(mei.pct, `Faturamento de ${ano} em relação ao limite do MEI`, corMei)}
    <small class="${mei.nivel === 'ok' ? '' : 'g-aviso-mei'}">${escapeHtml(mei.texto)}</small>
    ${projC != null && mei.nivel === 'ok' && projC / 100 > limite ? `<small>No ritmo atual (média de ${finMoedaC(Math.round(acumC / mesesPassados))} por mês), o ano fecha em ${finMoedaC(projC)}, acima do limite.</small>` : ''}
    <small class="g-fraco">Base: ${baseNome}, no ano de ${ano}. ${g.meiLimite > 0 ? 'Limite digitado por você em Configurações.' : `Limite sugerido para ${ano}.`} Confira o valor vigente no Portal do Empreendedor ou com o contador.</small>`;

  // canais
  const canais = finVendasPorCanal(ym);
  const totCanalC = Object.values(canais).reduce((s, x) => s + x.totalC, 0);
  const canalHtml = Object.keys(canais).length ? `<table class="g-tab-canal"><thead><tr><th scope="col">Canal</th><th scope="col">Pedidos</th><th scope="col">Valor</th><th scope="col">%</th></tr></thead><tbody>${
    Object.entries(canais).sort((a, b) => b[1].totalC - a[1].totalC).map(([k, x]) => `<tr><th scope="row">${escapeHtml(FIN_CANAIS[k] || 'Não informado')}</th><td>${x.n}</td><td>${finMoedaC(x.totalC)}</td><td>${totCanalC ? Math.round(100 * x.totalC / totCanalC) : 0}%</td></tr>`).join('')
  }</tbody></table>` : '<p class="hint">Nenhum pedido criado neste mês. O canal de venda é escolhido em cada pedido.</p>';

  const linha = (rot, val, cls, sub) => `<div class="g-demo-l${cls ? ' ' + cls : ''}"><span>${rot}${sub ? `<small>${sub}</small>` : ''}</span><strong>${val}</strong></div>`;
  extra.innerHTML = (liberado ? '' : recursoPainelHtml('financeiro', { comDados: true }) + '<div data-recurso="financeiro">') + `
    <details class="g-sec" data-sec="din" ${gSecAberta.din === false ? '' : 'open'}>
      <summary>Dinheiro do mês: o que entrou, o que saiu e o lucro real ${Q('lucroReal')}</summary>
      <div class="g-fin-grid">
        <div class="g-demo" role="table" aria-label="Demonstrativo do mês">
          ${linha('Recebido no mês (caixa)', finMoedaC(recebC), '', `${finNumRecebimentos(ym)} recebimento(s) registrado(s)`)}
          ${linha('Despesas do mês', '− ' + finMoedaC(despC), '', `${finDespesasDoMes(ym).length} lançamento(s)`)}
          ${linha('Lucro real do mês', `<span style="color:${gCorMoeda(lucroRealC)}">${finMoedaC(lucroRealC)}</span>`, 'g-demo-total')}
          ${linha('Lucro calculado nos orçamentos', finMoedaC(estC), 'g-demo-sep', 'estimativa: faturamento − impostos − custo dos aprovados no mês')}
          ${linha('Diferença (real − calculado)', `<span style="color:${gCorMoeda(difC)}">${difC > 0 ? '+' : ''}${finMoedaC(difC)}</span>`, '', 'vem de datas de recebimento, descontos e despesas que o orçamento não prevê')}
          ${linha('Vendido no mês (competência)', finMoedaC(vendidoC), 'g-demo-sep', 'orçamentos aprovados no mês, com frete')}
          ${linha('A receber hoje', finMoedaC(fin.aReceberC), '', fin.nAtrasados ? `${finMoedaC(fin.atrasadoC)} em atraso` : 'nenhum atraso')}
        </div>
        <div class="g-metas">
          <div class="g-meta"><h4>Meta do mês ${Q('metaMensal')}</h4>${metaHtml}</div>
          <div class="g-meta"><h4>Limite anual do MEI em ${ano} ${Q('mei')}</h4>${meiHtml}</div>
        </div>
      </div>
    </details>
    <details class="g-sec" data-sec="canal" ${gSecAberta.canal === false ? '' : 'open'}>
      <summary>Vendas por canal no mês ${Q('canais')}</summary>${canalHtml}</details>` + (liberado ? '' : '</div>');

  const ex = box.querySelector('#g-fin-export');
  if (ex && liberado) {
    const periodo = gCsvPeriodo;
    ex.innerHTML = `<details class="g-sec" data-sec="csv"${gSecAberta.csv ? ' open' : ''}>
      <summary>Exportar para o contador (CSV) ${Q('csv')}</summary>
      <p class="hint">Gera planilhas para abrir no Excel: texto em UTF-8, separador ponto e vírgula e valores como 1234,56. Os arquivos vão para a sua pasta de Downloads. Os dados não saem do computador por conta própria.</p>
      <div class="g-bar"><label style="display:flex;gap:8px;align-items:center;">Período
        <select id="g-csv-periodo" style="width:auto;"><option value="mes"${periodo === 'mes' ? ' selected' : ''}>Mês selecionado (${finNomeMes(ym)})</option><option value="ano"${periodo === 'ano' ? ' selected' : ''}>Ano de ${ano}</option><option value="tudo"${periodo === 'tudo' ? ' selected' : ''}>Tudo</option></select></label></div>
      <div class="storage-actions">
        <button type="button" class="ghost-btn small" data-act="csv" data-que="pedidos">Pedidos</button>
        <button type="button" class="ghost-btn small" data-act="csv" data-que="recebimentos">Recebimentos</button>
        <button type="button" class="ghost-btn small" data-act="csv" data-que="despesas">Despesas</button>
        <button type="button" class="ghost-btn small" data-act="csv" data-que="clientes">Clientes</button>
        <button type="button" class="ghost-btn small" data-act="csv" data-que="todos">Baixar os 4 arquivos</button>
      </div>
      <p class="hint">Clientes não depende do período. As anotações dos clientes não entram no arquivo.</p></details>`;
  }
}

let gCsvPeriodo = 'mes';
// 'AAAA-MM' | 'AAAA' | '' conforme o seletor do painel
function gCsvPrefixo() { return gCsvPeriodo === 'mes' ? gMes : (gCsvPeriodo === 'ano' ? gMes.slice(0, 4) : ''); }
function gCsvSufixo() { return gCsvPeriodo === 'tudo' ? 'tudo' : gCsvPrefixo(); }
function csvGerar(que) {
  const px = gCsvPrefixo(), hoje = finHoje();
  return { pedidos: () => csvPedidos(px, hoje), recebimentos: () => csvRecebimentos(px), despesas: () => csvDespesas(px), clientes: () => csvClientes(hoje) }[que]();
}
function csvExportar(que) {
  if (!guardaRecurso('financeiro')) return;      // CSV de gestão é do Premium (o backup completo continua liberado em todos os planos)
  const lista = que === 'todos' ? ['pedidos', 'recebimentos', 'despesas', 'clientes'] : [que];
  lista.forEach((q, i) => setTimeout(() => baixarTexto(csvGerar(q), q === 'clientes' ? 'clientes.csv' : `${q}_${gCsvSufixo()}.csv`), i * 350));
}

// ============================================================
// Ações e mudanças da gestão (somam-se às de gestao.js)
// ============================================================
['ped-entrada', 'ped-entrada-nao', 'rec-legado', 'dsp-nova', 'dsp-edit', 'dsp-del'].forEach((k) => G_EDITAM.add(k));
['ped-venc'].forEach((k) => G_MUDANCAS_EDITAM.add(k));

Object.assign(G_ACOES, {
  'ped-receber': (d) => abrirRecebimentos(d.id),      // no Básico abre só para consulta (ou avisa, se não há nada lançado)
  'ped-msg': (d) => {
    const p = state.pedidos.find((x) => x.id === d.id); if (!p) return;
    const aberto = finPedResumo(p).saldoC > 0;
    abrirMensagem({ pedId: d.id }, p.status === 'pronto' ? 'pedidoPronto' : (p.status === 'entregue' ? (aberto ? 'cobrancaSaldo' : 'posVenda') : (aberto ? 'cobrancaSaldo' : 'pedidoPronto')));
  },
  'ped-cobrar': (d) => abrirMensagem({ pedId: d.id }, 'cobrancaSaldo'),
  'ped-entrada': (d) => {
    if (!guardaRecurso('recebimentos')) return;
    const p = state.pedidos.find((x) => x.id === d.id); if (!p || !p.entradaSugerida) return;
    abrirRecebimentos(d.id, { preencher: { valor: p.entradaSugerida.valor, forma: 'pix', data: finHoje(), obs: `Entrada (${Math.round(p.entradaSugerida.pct)}%)` } });
  },
  'ped-entrada-nao': (d) => { const p = state.pedidos.find((x) => x.id === d.id); if (p) { p.entradaSugerida = null; scheduleSave(); renderGestao(); } },
  'rec-filtro': (d) => { gFiltroRec = d.f; renderGestao(); const el = document.querySelector(`#g-panel [data-act="rec-filtro"][data-f="${d.f}"]`); if (el) el.focus(); },
  'rec-legado': async () => {
    if (!guardaRecurso('recebimentos') || !guardaEdicao()) return;
    const alvo = (state.pedidos || []).filter((p) => p.legado && !(p.pagamentos || []).length);
    const total = alvo.reduce((s, p) => s + finPedTotalC(p), 0);
    if (!alvo.length || !(await kmConfirm(`Marcar ${alvo.length} pedido(s) antigo(s) como já recebidos (${finMoedaC(total)} no total)?\n\nCada um ganha um recebimento do valor total, na data do pedido, com a observação “Registrado ao ativar o controle de recebimentos”. Você pode editar ou excluir depois.`))) return;
    alvo.forEach((p) => { const t = finPedTotalC(p); if (t > 0) p.pagamentos.push({ id: 'pg_' + Date.now() + gRid(), numero: 1, data: p.data || finHoje(), valor: reaisDe(t), forma: 'outro', obs: 'Registrado ao ativar o controle de recebimentos' }); p.legado = false; });
    scheduleSave(); renderGestao();
  },
  'dsp-nova': () => abrirDespesa(null),
  'dsp-edit': (d) => abrirDespesa(d.id),
  'dsp-del': async (d) => {
    const x = state.despesas.find((e) => e.id === d.id); if (!x) return;
    if (!guardaRecurso('financeiro') || !guardaEdicao()) return;
    if (!(await kmConfirm(x.recorrente ? `Excluir a despesa fixa “${x.descricao || FIN_CATEGORIAS[x.categoria]}”?\n\nEla some de TODOS os meses. Para só encerrar a repetição, use Editar e preencha “Repetir até”.` : `Excluir a despesa de ${orcMoeda(x.valor)} (${finFmtData(x.data)})?`))) return;
    state.despesas = state.despesas.filter((e) => e.id !== d.id); scheduleSave(); renderGestao();
  },
  'csv': (d) => csvExportar(d.que),
  'ir-config-gestao': () => { irParaView('config'); const alvo = document.getElementById('cfg-gestao'); if (alvo) alvo.scrollIntoView({ block: 'start' }); },
});

Object.assign(G_MUDANCAS, {
  'ped-venc': (el) => { const p = state.pedidos.find((x) => x.id === el.dataset.id); if (p) { p.vencimentoSaldo = finDataValida(el.value) ? el.value : ''; scheduleSave(); renderGestao(); } },
});
$g('g-panel').addEventListener('change', (e) => {
  if (e.target.id === 'g-csv-periodo') { gCsvPeriodo = e.target.value; }
});

// ============================================================
// Configurações → Gestão (cobranças, metas, MEI e modelos de mensagem)
// ============================================================
const GCFG_CAMPOS = [
  // [id, chave em state.gestao, tipo]
  ['gcfg-diasCobrar', 'diasCobrar', 'int'], ['gcfg-diasReativar', 'diasReativar', 'int'], ['gcfg-metaMensal', 'metaMensal', 'num'],
  ['gcfg-baseMeta', 'baseMeta', 'sel'], ['gcfg-meiLimite', 'meiLimite', 'numOuVazio'], ['gcfg-meiAlerta', 'meiAlertaPct', 'int'],
];

function renderConfigGestao() {
  if (!state || !state.gestao) return;
  const g = state.gestao;
  GCFG_CAMPOS.forEach(([id, k]) => {
    const el = document.getElementById(id); if (!el) return;
    if (document.activeElement === el) return;          // não atrapalha quem está digitando
    el.value = g[k] == null ? '' : (typeof g[k] === 'number' && (k === 'metaMensal' || k === 'meiLimite') ? nv(g[k], 2) : g[k]);
  });
  renderConfigGestaoTextoMei();
  const chip = document.querySelector('[data-goto="cfg-gestao"]');       // atalho "Gestão e metas" no alto de Configurações
  if (chip) { const sl = chip.querySelector('.selo-premium'); if (!recursoLiberado('gestao')) { if (!sl) chip.insertAdjacentHTML('beforeend', recursoSeloHtml()); } else if (sl) sl.remove(); }
  const pn = document.getElementById('gcfg-premium');
  if (pn) pn.innerHTML = recursoLiberado('gestao') ? '' : recursoPainelHtml('gestao', { comDados: recursoTemDados('financeiro') || !!(state.gestao.metaMensal > 0 || state.gestao.meiLimite > 0) });
  const caixa = document.getElementById('gcfg-modelos'); if (!caixa) return;
  const abertos = caixa.querySelector('details') ? caixa.querySelector('details').open : false;
  const foco = document.activeElement && document.activeElement.id && caixa.contains(document.activeElement) ? document.activeElement.id : null;
  caixa.innerHTML = `<details${abertos ? ' open' : ''}><summary>Modelos de mensagem (${Object.keys(MSG_MODELOS).length}) ${Q('mensagens')}</summary>
    <p class="hint">Edite o texto como quiser. As palavras entre chaves são trocadas pelos dados do cliente na hora de copiar ou abrir o WhatsApp: ${MSG_VARIAVEIS.map(([v, t]) => `<code title="${escapeAttr(t)}">${v}</code>`).join(' ')}.</p>
    ${Object.entries(MSG_MODELOS).map(([k, mo]) => `<div class="field-row"><label for="gcfg-msg-${k}">${escapeHtml(mo.titulo)} <button type="button" class="link-btn" data-msg-padrao="${k}">Restaurar o texto padrão</button></label>
      <textarea id="gcfg-msg-${k}" data-msg="${k}" rows="4">${escapeHtml(msgModeloTexto(k))}</textarea></div>`).join('')}</details>`;
  if (foco) { const e = document.getElementById(foco); if (e) e.focus(); }
}

function bindConfigGestao() {
  GCFG_CAMPOS.forEach(([id, k, tipo]) => {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener(tipo === 'sel' ? 'change' : 'input', () => {
      if (!guardaRecurso('gestao') || !guardaEdicao()) { renderConfigGestao(); return; }
      const g = state.gestao;
      if (tipo === 'sel') g[k] = el.value === 'caixa' ? 'caixa' : 'competencia';
      else if (tipo === 'int') { const n = Math.round(pnum(el.value)); if (!isFinite(n)) return; g[k] = k === 'meiAlertaPct' ? Math.min(100, Math.max(1, n)) : (k === 'diasReativar' ? Math.min(3650, Math.max(7, n)) : Math.min(365, Math.max(1, n))); }
      else if (tipo === 'numOuVazio') { const n = pnum(el.value); g[k] = el.value.trim() === '' ? null : (isFinite(n) && n > 0 ? reaisDe(cent(n)) : g[k]); }
      else { const n = pnum(el.value); g[k] = isFinite(n) && n >= 0 ? reaisDe(cent(n)) : 0; }
      scheduleSave(); gestaoAtualizar();
      renderConfigGestaoTextoMei();
    });
    el.addEventListener('blur', () => renderConfigGestao());
  });
  const cx = document.getElementById('gcfg-modelos');
  if (cx) {
    cx.addEventListener('input', (e) => {
      const t = e.target.closest('textarea[data-msg]'); if (!t) return;
      if (!guardaRecurso('gestao') || !guardaEdicao()) { renderConfigGestao(); return; }
      const padrao = MSG_MODELOS[t.dataset.msg].texto;
      if (t.value.trim() && t.value !== padrao) state.gestao.mensagens[t.dataset.msg] = t.value; else delete state.gestao.mensagens[t.dataset.msg];
      scheduleSave();
    });
    cx.addEventListener('click', (e) => {
      const b = e.target.closest('[data-msg-padrao]'); if (!b) return;
      if (!guardaEdicao()) return;
      delete state.gestao.mensagens[b.dataset.msgPadrao]; scheduleSave(); renderConfigGestao();
      const t = document.getElementById('gcfg-msg-' + b.dataset.msgPadrao); if (t) t.focus();
    });
  }
}
function renderConfigGestaoTextoMei() {
  const sug = document.getElementById('gcfg-mei-sugestao'); if (!sug || !state.gestao) return;
  const ano = Number(finHoje().slice(0, 4));
  sug.textContent = `Sugestão para ${ano}: ${orcMoeda(finMeiLimiteSugerido(ano))}. Valores usados no curso: R$ 81.000 até 2026; R$ 110.000 em 2027 e R$ 140.000 a partir de 2028. É só uma estimativa: confira o limite vigente com o seu contador ou no Portal do Empreendedor. ${state.gestao.meiLimite > 0 ? 'Você digitou um valor próprio: ele vale para todos os anos.' : 'Deixando vazio, o painel usa a sugestão de cada ano.'} Confira o valor vigente no Portal do Empreendedor ou com o seu contador.`;
}
bindConfigGestao();
