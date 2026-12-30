// ============================================================
// Orçamentos — monta um orçamento com 1 ou mais produtos e gera um PDF (com
// logo, foto, valor, prazo, dados do cliente, data e validade) para o cliente.
//
// Carregado ANTES do app.js: aqui só há declarações de função e ligações de
// botões; tudo que usa o estado (state, calcularCusto, readImageAsDataUrl...)
// só é acessado quando o usuário clica em algo.
//
// Onde fica salvo (tudo no estado único `state`, em dados.json):
//   state.orcamentoConfig  -> dados do negócio e padrões (editados em Configurações)
//   state.orcamentos       -> histórico de orçamentos
//   <pasta dos dados>/orcamentos/ -> os PDFs gerados
// ============================================================

function defaultOrcamentoConfig() {
  return {
    empresa: '',
    logo: '',
    telefone: '',
    email: '',
    instagram: '',
    cidade: '',
    validadeDias: 7,
    pagamentoPadrao: '',
    obsPadrao: '',
    proximoNumero: 1,
    proximoPedido: 1,
    // Pix e contato no PDF
    pixChave: '', pixNome: '', pixCidade: '', pixValor: 'entrada', entradaPadrao: 50, whatsapp: '', termos: '',
    // Produção (estimativa de prazos)
    impressorasAtivas: 1, horasPorDia: HORAS_DIA_PADRAO,
    // Linha discreta "Feito com <produto>" (+ logo K) no rodapé do PDF. Demo e Básico: SEMPRE (obrigatório, não depende deste campo).
    // Premium: o aluno pode desligar com marcaPdfPremium (padrão: LIGADO). `rodapeMarca` é o campo antigo (versões até a v4), mantido só por compatibilidade com backups.
    // marcaPdfV = versão da regra: 2 = padrão ligado (quem veio da regra antiga, padrão desligado, é religado uma única vez em orcamentoGarantirEstrutura).
    rodapeMarca: true,
    marcaPdfPremium: true,
    marcaPdfV: 2,
  };
}

function garantirOrcamentoState(ts) {
  if (!ts) return;
  if (!Array.isArray(ts.orcamentos)) ts.orcamentos = [];
  if (!Array.isArray(ts.clientes)) ts.clientes = [];
  if (!Array.isArray(ts.pedidos)) ts.pedidos = [];
  if (!ts.filamento || typeof ts.filamento !== 'object') ts.filamento = {};
  if (!ts.filamento.disponivel || typeof ts.filamento.disponivel !== 'object') ts.filamento.disponivel = {};
  const antigo = ts.orcamentoConfig || {};
  ts.orcamentoConfig = Object.assign(defaultOrcamentoConfig(), antigo);
  if (antigo.marcaPdfV !== 2) { ts.orcamentoConfig.marcaPdfPremium = true; ts.orcamentoConfig.marcaPdfV = 2; }   // regra antiga (padrão desligado): liga uma vez; depois a escolha do Premium vale
}

let orcEditandoId = null;   // null = orçamento novo
let orcStatusAnterior = null; // status que o orçamento tinha ao abrir (para detectar "virou aprovado")
let orcNumeroAtual = 0;
let orcItens = [];          // [{objId, nome, descricao, qtd, preco}]
const orcFotoCache = {};    // objId -> dataURL (só para mostrar no formulário)

const $orc = (id) => document.getElementById(id);

function orcNum(v) {
  const n = pnum(v);
  return isNaN(n) ? 0 : n;
}
function orcRound2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function orcPad(n) { return String(n).padStart(4, '0'); }

function orcHojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function orcParseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}
function orcFmtData(d) {
  if (!d) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}
function orcValidoAte(iso, dias) {
  const d = orcParseISO(iso);
  if (!d) return null;
  d.setDate(d.getDate() + Math.max(0, Math.round(Number(dias) || 0)));
  return d;
}
function orcMoeda(v) {
  return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function orcCalcTotais(itens, desconto, frete) {
  const subtotal = orcRound2(itens.reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.preco) || 0), 0));
  const descontoAplicado = Math.min(subtotal, Math.max(0, Number(desconto) || 0));   // desconto nunca passa do subtotal
  const total = orcRound2(Math.max(0, subtotal - descontoAplicado + (Number(frete) || 0)));
  return { subtotal, total, descontoAplicado };
}

// Gramas de cada material que UMA unidade do produto usa (material principal +
// extras), já com a perda de material e dividido pelas peças do lote:
// { materialId: gramas }.
function orcConsumoDoObjeto(obj) {
  const m = {};
  const mats = (state.settings && state.settings.materiais) || [];
  const lote = Math.max(1, Math.floor(Number(obj.pecasPorLote) || 1));
  const add = (id, g) => {
    if (!id || !(g > 0)) return;
    const mat = mats.find((x) => x.id === id) || mats[0] || {};
    m[id] = (m[id] || 0) + (Number(g) * (1 + (Number(mat.perdaPct) || 0) / 100)) / lote;
  };
  add(obj.materialId, obj.gramas);
  (obj.materiaisExtras || []).forEach((ex) => add(ex.materialId, ex.gramas));
  return m;
}

// ---------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------
// Valor unitário sugerido no orçamento: o que o cliente paga pelo produto (preço + impostos e taxas).
function orcPrecoDoObjeto(obj) {
  try { return orcRound2(calcularCusto(obj, state.settings).precoComImposto); } catch (e) { return 0; }
}

// Parte do valor unitário que corresponde a impostos e taxas (para o painel descontar do lucro).
function orcImpostoDoPreco(preco) {
  const t = (Number(state.settings.impostoVendas) || 0) / 100;
  if (!(t > 0)) return 0;
  const porDentro = !!state.settings.impostoPorDentro && t < 1;
  return orcRound2(porDentro ? preco * t : preco * t / (1 + t));
}

function orcPreencherSelect() {
  const sel = $orc('orc-add-select');
  const objs = state.objetos || [];
  sel.innerHTML = objs.length
    ? objs.map((o) => `<option value="${escapeAttr(o.id)}">${escapeHtml(o.nome || 'Sem nome')}</option>`).join('')
    : '<option value="">(nenhum produto cadastrado)</option>';
}

function orcAdicionarItem(objId) {
  const obj = (state.objetos || []).find((o) => o.id === objId);
  if (!obj) return;
  orcItens.push({ objId: obj.id, nome: obj.nome || 'Sem nome', descricao: '', qtd: 1, preco: orcPrecoDoObjeto(obj) });
  renderOrcItens();
}

async function orcCarregarThumb(objId, imgEl) {
  const obj = (state.objetos || []).find((o) => o.id === objId);
  if (!obj || !obj.foto) return;
  if (!orcFotoCache[objId]) orcFotoCache[objId] = await readImageAsDataUrl(obj.foto, imagesDir);
  if (orcFotoCache[objId]) imgEl.innerHTML = `<img src="${orcFotoCache[objId]}" />`;
}

function renderOrcItens() {
  const box = $orc('orc-itens-list');
  box.innerHTML = '';
  $orc('orc-itens-vazio').hidden = orcItens.length > 0;
  orcItens.forEach((it, idx) => {
    const row = document.createElement('div');
    row.className = 'orc-item';
    row.innerHTML = `
      <div class="orc-thumb"><span>Sem foto</span></div>
      <div class="orc-item-textos">
        <input type="text" class="orc-it-nome" data-pdf value="${escapeAttr(it.nome)}" />
        <input type="text" class="orc-it-desc" data-pdf placeholder="Descrição (opcional) — ex: cor, material, medidas" value="${escapeAttr(it.descricao)}" />
      </div>
      <div><label>Qtd</label><input type="text" inputmode="decimal" data-num min="1" step="1" class="orc-it-qtd" value="${nv(it.qtd)}" /></div>
      <div><label>Valor unit. (R$)</label><input type="text" inputmode="decimal" data-num min="0" step="0.01" class="orc-it-preco" value="${nv(it.preco)}" /></div>
      <div class="orc-sub">${orcMoeda((Number(it.qtd) || 0) * (Number(it.preco) || 0))}</div>
      <button type="button" class="ghost-btn small danger orc-it-del" title="Remover">✕</button>
      <div class="orc-purga-aviso" hidden></div>
    `;
    row.querySelector('.orc-it-nome').addEventListener('input', (e) => { it.nome = e.target.value; });
    row.querySelector('.orc-it-desc').addEventListener('input', (e) => { it.descricao = e.target.value; });
    const qtd = row.querySelector('.orc-it-qtd');
    const preco = row.querySelector('.orc-it-preco');
    const sub = row.querySelector('.orc-sub');
    const upd = () => {
      it.qtd = Math.max(1, Math.round(orcNum(qtd.value)) || 1);
      it.preco = orcRound2(orcNum(preco.value));
      sub.textContent = orcMoeda(it.qtd * it.preco);
      avisoPurga();
      atualizarOrcTotais();
    };
    const avisoPurga = () => {      // peça colorida (várias cores na mesma bandeja) pedida em mais de 1 unidade: lembra da purga
      const o = (state.objetos || []).find((x) => x.id === it.objId);
      const av = row.querySelector('.orc-purga-aviso');
      const mostrar = !!o && (o.materiaisExtras || []).length > 0 && (Number(it.qtd) || 0) > 1;
      av.hidden = !mostrar; if (mostrar) av.textContent = PURGA_AVISO_ORCAMENTO;
    };
    avisoPurga();
    qtd.addEventListener('input', upd);
    preco.addEventListener('input', upd);
    row.querySelector('.orc-it-del').addEventListener('click', () => { orcItens.splice(idx, 1); renderOrcItens(); });
    box.appendChild(row);
    orcCarregarThumb(it.objId, row.querySelector('.orc-thumb'));
  });
  atualizarOrcTotais();
}

// Entrada (na aprovação) e restante (na entrega) a partir do total e do %.
function orcEntrada(total, pct) {
  const p = Math.min(100, Math.max(0, Number(pct)));
  const entrada = orcRound2(total * (isNaN(p) ? 100 : p) / 100);
  return { pct: isNaN(p) ? 100 : p, entrada, restante: orcRound2(total - entrada) };
}
function orcTextoPagamento(pct) {
  pct = Math.round(pct);
  if (pct >= 100) return '100% na aprovação (à vista)';
  if (pct <= 0) return '100% na entrega';
  return `${pct}% na aprovação e ${100 - pct}% na entrega`;
}
// O texto de pagamento só é reescrito sozinho se estiver vazio ou for um dos
// textos automáticos acima — um texto digitado à mão nunca é apagado.
function orcTextoEhAutomatico(t) {
  t = (t || '').trim();
  return !t || /^\d+% na aprovação( e \d+% na entrega)?$/.test(t) || t === '100% na entrega' || t === '100% na aprovação (à vista)';
}

function atualizarOrcTotais() {
  const { total, subtotal, descontoAplicado } = orcCalcTotais(orcItens, orcNum($orc('orc-desconto').value), orcNum($orc('orc-frete').value));
  $orc('orc-total').textContent = orcMoeda(total);
  const avDesc = $orc('orc-aviso-desc');
  if (avDesc) {
    const pedido = orcNum($orc('orc-desconto').value);
    avDesc.hidden = !(pedido > subtotal + 0.005);
    avDesc.textContent = pedido > subtotal + 0.005 ? `⚠ O desconto (${orcMoeda(pedido)}) é maior que o subtotal (${orcMoeda(subtotal)}); será limitado a ${orcMoeda(descontoAplicado)}.` : '';
  }
  const e = orcEntrada(total, $orc('orc-entrada-pct').value);
  $orc('orc-entrada-info').textContent = e.pct >= 100 ? `Pago na aprovação: ${orcMoeda(e.entrada)}`
    : `Entrada ${orcMoeda(e.entrada)} (${e.pct}%) · restante ${orcMoeda(e.restante)} na entrega`;
}

function atualizarOrcValidade() {
  const d = orcValidoAte($orc('orc-data').value, $orc('orc-validade-dias').value);
  $orc('orc-valido-ate').value = d ? orcFmtData(d) : '—';
}

// Estimativa simples de prazo: tempo total de impressão (todas as unidades)
// nas impressoras/horas por dia definidas em "Produção", mais 1 dia para acabamento e
// embalagem. É só uma sugestão — o texto fica livre para editar.
function orcSugerirPrazo() {
  let horas = 0;
  orcItens.forEach((it) => {
    const obj = (state.objetos || []).find((o) => o.id === it.objId);
    if (!obj) return;
    try { horas += calcularCusto(obj, state.settings).horasPorPeca * (Number(it.qtd) || 0); } catch (e) { /* ignora */ }
  });
  if (!horas) return '';
  return `${gDiasDePrazo(horas)} dias corridos após a aprovação`;
}

// Aviso (no formulário) quando faltam dados que melhoram o PDF.
function orcAtualizarAvisoPix() {
  const c = state.orcamentoConfig;
  const falta = [];
  const pk = pixClassificaChave(c.pixChave);
  if (pk.vazio) falta.push('a chave Pix (sem ela o PDF sai sem QR Code)');
  else if (!pk.ok) falta.push('uma chave Pix válida (a atual não passou na conferência: o PDF sai sem QR Code)');
  if (!c.empresa) falta.push('o nome do negócio');
  $orc('orc-aviso-pix').textContent = falta.length ? `Dica: preencha em Configurações → Meu negócio ${falta.join(' e ')}.` : '';
}

// opts: { id } edita um orçamento salvo; { copiarDe } duplica; { objId } já
// começa com aquele objeto; sem nada = orçamento em branco.
function abrirOrcamento(opts) {
  opts = opts || {};
  if (!opts.id && !guardaEdicao('novo_orcamento')) return;   // novo (ou cópia): bloqueado em somente leitura e no limite do Demo; abrir um existente só consulta
  garantirOrcamentoState(state);
  const cfg = state.orcamentoConfig;
  orcPreencherSelect();
  orcAtualizarAvisoPix();

  let base = null;
  if (opts.id) base = state.orcamentos.find((o) => o.id === opts.id) || null;
  else if (opts.copiarDe) base = state.orcamentos.find((o) => o.id === opts.copiarDe) || null;

  orcEditandoId = opts.id && base ? base.id : null;

  if (base && orcEditandoId) {
    orcNumeroAtual = base.numero;
    $orc('orc-titulo').textContent = `Orçamento Nº ${orcPad(base.numero)}`;
  } else {
    orcNumeroAtual = cfg.proximoNumero || 1;
    $orc('orc-titulo').textContent = 'Novo Orçamento';
  }
  $orc('orc-numero').value = orcPad(orcNumeroAtual);

  let cli = (base && base.cliente) || {};
  let cliId = (base && base.clienteId) || '';
  if (!base && opts.clienteId) {
    const c = (state.clientes || []).find((x) => x.id === opts.clienteId);
    if (c) { cli = c; cliId = c.id; }
  }
  orcPreencherClientes(cliId);
  $orc('orc-status').value = (base && orcEditandoId) ? (base.status || 'rascunho') : 'rascunho';
  orcStatusAnterior = (base && orcEditandoId) ? (base.status || 'rascunho') : null;
  $orc('orc-data').value = (base && orcEditandoId) ? base.data : orcHojeISO();
  $orc('orc-validade-dias').value = base ? base.validadeDias : cfg.validadeDias;
  $orc('orc-cli-nome').value = cli.nome || '';
  $orc('orc-cli-tel').value = cli.telefone || '';
  $orc('orc-cli-email').value = cli.email || '';
  $orc('orc-cli-doc').value = cli.doc || '';
  $orc('orc-cli-end').value = cli.endereco || '';
  $orc('orc-desconto').value = base ? (base.desconto || 0) : 0;
  $orc('orc-frete').value = base ? (base.frete || 0) : 0;
  $orc('orc-prazo').value = base ? (base.prazo || '') : '';
  const entradaPct = base ? (base.entradaPct == null ? 100 : base.entradaPct) : (cfg.entradaPadrao == null ? 50 : cfg.entradaPadrao);
  $orc('orc-entrada-pct').value = entradaPct;
  $orc('orc-pagamento').value = base ? (base.pagamento || '') : (cfg.pagamentoPadrao && !orcTextoEhAutomatico(cfg.pagamentoPadrao) ? cfg.pagamentoPadrao : orcTextoPagamento(entradaPct));
  atualizarOrcTotais();
  $orc('orc-obs').value = base ? (base.obs || '') : (cfg.obsPadrao || '');

  orcItens = base ? JSON.parse(JSON.stringify(base.itens || [])) : [];
  if (!base && opts.objId) orcAdicionarItem(opts.objId);
  renderOrcItens();
  atualizarOrcValidade();

  $orc('btn-orc-pdf').textContent = leituraAtiva() ? 'Gerar PDF' : 'Salvar e gerar PDF';
  $orc('btn-orc-cancelar').textContent = leituraAtiva() ? 'Fechar' : 'Cancelar';
  $orc('modal-orcamento').hidden = false;
  if (typeof leituraAplicar === 'function') leituraAplicar();
}

function orcPreencherClientes(selecionado) {
  const sel = $orc('orc-cli-sel');
  const lista = (state.clientes || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  sel.innerHTML = '<option value="">— digitar um novo cliente abaixo —</option>' +
    lista.map((c) => `<option value="${escapeAttr(c.id)}">${escapeHtml(c.nome)}${c.telefone ? ' · ' + escapeHtml(c.telefone) : ''}</option>`).join('');
  sel.value = lista.some((c) => c.id === selecionado) ? selecionado : '';
}

function fecharOrcamento() {
  $orc('modal-orcamento').hidden = true;
}

function orcLerDoForm() {
  const anterior = orcEditandoId ? (state.orcamentos || []).find((o) => o.id === orcEditandoId) : null;
  const status = $orc('orc-status').value || 'rascunho';
  return {
    id: orcEditandoId || ('orc_' + Date.now()),
    status,
    clienteId: $orc('orc-cli-sel').value || '',
    dataAprovacao: status === 'aprovado' ? ((anterior && anterior.status === 'aprovado' && anterior.dataAprovacao) || orcHojeISO()) : null,
    pedidoId: (anterior && anterior.pedidoId) || null,
    numero: orcNumeroAtual,
    data: $orc('orc-data').value || orcHojeISO(),
    validadeDias: Math.max(1, Math.round(orcNum($orc('orc-validade-dias').value)) || 1),
    cliente: {
      nome: $orc('orc-cli-nome').value.trim(),
      telefone: $orc('orc-cli-tel').value.trim(),
      email: $orc('orc-cli-email').value.trim(),
      doc: $orc('orc-cli-doc').value.trim(),
      endereco: $orc('orc-cli-end').value.trim(),
    },
    itens: orcItens.map((it) => {
      // "Fotografia" do custo, horas e filamento de 1 unidade no momento em que o
      // orçamento é salvo — usada nos pedidos, no filamento necessário e no painel.
      const obj = (state.objetos || []).find((o) => o.id === it.objId);
      let custo = it.custo, horas = it.horas, consumo = it.consumo;
      if (obj) {
        try {
          const b = calcularCusto(obj, state.settings);
          custo = orcRound2(b.subtotal); horas = Math.round(b.horasPorPeca * 100) / 100; consumo = orcConsumoDoObjeto(obj);
        } catch (e) { /* mantém o que já havia */ }
      }
      return {
        objId: it.objId, nome: (it.nome || '').trim() || 'Item', descricao: (it.descricao || '').trim(),
        qtd: Math.max(1, Math.round(Number(it.qtd)) || 1), preco: orcRound2(it.preco),
        imposto: orcImpostoDoPreco(orcRound2(it.preco)),
        custo: custo || 0, horas: horas || 0, consumo: consumo || {},
      };
    }),
    desconto: orcRound2(Math.min(orcNum($orc('orc-desconto').value), orcCalcTotais(orcItens.map((it) => ({ qtd: Math.max(1, Math.round(Number(it.qtd)) || 1), preco: it.preco })), 0, 0).subtotal)),
    frete: orcRound2(orcNum($orc('orc-frete').value)),
    prazo: $orc('orc-prazo').value.trim(),
    pagamento: $orc('orc-pagamento').value.trim(),
    entradaPct: Math.min(100, Math.max(0, orcNum($orc('orc-entrada-pct').value))),
    obs: $orc('orc-obs').value.trim(),
    criadoEm: new Date().toISOString(),
  };
}

// Valida e grava no histórico. Retorna o orçamento salvo ou null.
function salvarOrcamento() {
  // permissoes.js: orçamento novo também confere o limite do Demo (1 salvo); editar um que já existe nunca é barrado pelo limite
  if (!guardaEdicao(orcEditandoId && (state.orcamentos || []).some((o) => o.id === orcEditandoId) ? undefined : 'novo_orcamento')) return null;
  const orc = orcLerDoForm();
  if (!orc.cliente.nome) { alert('Informe o nome do cliente.'); $orc('orc-cli-nome').focus(); return null; }
  if (!orc.itens.length) { alert('Adicione ao menos um item ao orçamento.'); return null; }

  orc.clienteId = gClienteUpsert(orc.cliente, orc.clienteId);
  const lista = state.orcamentos;
  const idx = lista.findIndex((o) => o.id === orc.id);
  gAoSalvarOrcamento(orc, idx >= 0 ? lista[idx] : null);   // gestao.js: mantém os campos de acompanhamento (cobranças) e marca a data de envio
  if (idx >= 0) {
    orc.criadoEm = lista[idx].criadoEm || orc.criadoEm;
    lista[idx] = orc;
  } else {
    lista.push(orc);
    state.orcamentoConfig.proximoNumero = Math.max(state.orcamentoConfig.proximoNumero || 1, orc.numero + 1);
  }
  orcEditandoId = orc.id;
  scheduleSave();
  gestaoAtualizar();
  if (orc.status === 'aprovado' && orcStatusAnterior !== 'aprovado') setTimeout(() => gOferecerPedido(orc.id), 50);
  orcStatusAnterior = orc.status;
  return orc;
}

// ---------------------------------------------------------------
// Pix (BR Code estático) — payload "copia e cola" + QR
// ---------------------------------------------------------------
function pixCrc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function pixField(id, val) { return id + String(val.length).padStart(2, '0') + val; }
function pixLimpar(t, max) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .\-]/g, '').trim().toUpperCase().slice(0, max);
}
// ---- Chave Pix: reconhece o tipo, valida e padroniza ----------------------------------
function pixCpfValido(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  for (let t = 9; t < 11; t++) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(d[t])) return false;
  }
  return true;
}
function pixCnpjValido(d) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  for (let t = 12; t < 14; t++) {
    const pesos = t === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(d[i]) * pesos[i];
    const r = soma % 11;
    if ((r < 2 ? 0 : 11 - r) !== Number(d[t])) return false;
  }
  return true;
}
// Devolve { vazio, ok, tipo, chave (padronizada), aviso (texto para o aluno) }.
function pixClassificaChave(bruto) {
  const c = String(bruto || '').trim();
  if (!c) return { vazio: true, ok: true, tipo: '', chave: '', aviso: '' };
  const falha = (aviso) => ({ ok: false, tipo: '', chave: c, aviso });
  if (c.length > 77) return falha(`A chave Pix tem ${c.length} caracteres; o máximo é 77. Confira se copiou a chave certa.`);
  if (c.includes('@')) {
    const e = c.replace(/\s+/g, '');
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? { ok: true, tipo: 'e-mail', chave: e, aviso: 'Reconhecida como e-mail.' } : falha('E-mail da chave Pix parece inválido. Confira se digitou igual ao cadastrado no banco.');
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return { ok: true, tipo: 'chave aleatória', chave: c.toLowerCase(), aviso: 'Reconhecida como chave aleatória.' };
  if (/^\+?[\d\s().\-\/]+$/.test(c)) {
    const d = c.replace(/\D/g, '');
    const temMais = c.startsWith('+');
    const fone = (dd) => ({ ok: true, tipo: 'telefone', chave: '+55' + dd, aviso: `Reconhecida como telefone: será usada como +55${dd}.` });
    if (temMais) {
      if (/^55\d{10,11}$/.test(d)) return { ok: true, tipo: 'telefone', chave: '+' + d, aviso: 'Reconhecida como telefone.' };
      return falha('Telefone com “+” precisa começar com +55 (Brasil) e ter DDD + número. Ex.: +5511988887777.');
    }
    const formatadoComoFone = /[()]/.test(c);                       // "(11) 98888-7777"
    const formatadoComoCpf = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(c);
    const formatadoComoCnpj = /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(c);
    if (d.length === 14) return pixCnpjValido(d) ? { ok: true, tipo: 'CNPJ', chave: d, aviso: 'Reconhecida como CNPJ.' } : falha('CNPJ inválido (dígito verificador não confere). Confira os números.');
    if (d.length === 11) {
      if (!formatadoComoFone && (formatadoComoCpf || pixCpfValido(d))) return pixCpfValido(d) ? { ok: true, tipo: 'CPF', chave: d, aviso: 'Reconhecida como CPF.' } : falha('CPF inválido (dígito verificador não confere). Confira os números.');
      if (d[2] === '9') return fone(d);                                // celular com DDD
      return falha('CPF inválido (o dígito verificador não confere) e também não parece um celular. Confira os números; se for telefone, digite com +55 e DDD. Ex.: +5511988887777.');
    }
    if (d.length === 10) return formatadoComoCpf || formatadoComoCnpj ? falha('Número de dígitos incompatível com CPF/CNPJ.') : fone(d);   // telefone fixo com DDD
    if (/^55\d{10,11}$/.test(d)) return { ok: true, tipo: 'telefone', chave: '+' + d, aviso: `Reconhecida como telefone: será usada como +${d}.` };
    return falha('Chave Pix não reconhecida: CPF tem 11 números, CNPJ 14, telefone precisa de DDD (e vai como +55…).');
  }
  return falha('Chave Pix não reconhecida. Use CPF, CNPJ, e-mail, telefone (+55…) ou a chave aleatória (formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).');
}
// Chave que vai dentro do QR: a padronizada quando reconhecida; senão, só sem espaços.
function pixNormalizaChave(c) {
  const r = pixClassificaChave(c);
  return r.ok && !r.vazio ? r.chave : String(c || '').trim().replace(/\s+/g, '');
}
function pixPayload(o) {
  const chave = pixNormalizaChave(o.chave);
  const nome = pixLimpar(o.nome, 25) || 'RECEBEDOR';
  const cidade = pixLimpar(o.cidade, 15) || 'BRASIL';
  let p = pixField('00', '01') + pixField('01', '11') +
    pixField('26', pixField('00', 'br.gov.bcb.pix') + pixField('01', chave)) +
    pixField('52', '0000') + pixField('53', '986');
  if (o.valor && o.valor > 0) p += pixField('54', (Math.round(o.valor * 100) / 100).toFixed(2));
  p += pixField('58', 'BR') + pixField('59', nome) + pixField('60', cidade) + pixField('62', pixField('05', (o.txid || '***').slice(0, 25)));
  p += '6304';
  return p + pixCrc16(p);
}

// ---------------------------------------------------------------
// Texto seguro para o PDF: a fonte padrão do PDF só tem Latin-1 (acentos do português OK).
// Emoji e símbolos fora disso virariam lixo; aqui são removidos/trocados.
// ---------------------------------------------------------------
const PDF_TROCAS = { '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'", '‚': "'", '–': '-', '—': '-', '−': '-', '…': '...', '•': '-', '€': 'EUR', '™': '(TM)', '\u00a0': ' ' };
function pdfTexto(valor) {
  const s = String(valor == null ? '' : valor).normalize('NFC');
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c === 9 || c === 10 || c === 13 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa1 && c <= 0xff)) { out += ch; continue; }
    if (PDF_TROCAS[ch] !== undefined) { out += PDF_TROCAS[ch]; continue; }
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (base !== ch && /^[\x20-\x7e]+$/.test(base)) { out += base; continue; }        // ő -> o, ł -> (cai abaixo)
    if ((c >= 0x2000 && c <= 0x2bff) || c >= 0x1f000 || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0x200b && c <= 0x200f) || c === 0xfeff) continue;   // emoji, símbolos, invisíveis
    out += '?';
  }
  return out;
}
function pdfTemCaractereInvalido(valor) {
  const s = String(valor || '');
  return pdfTexto(s) !== s.replace(/\u00a0/g, ' ').replace(/[“”„‘’‚–—−…•€™]/g, (m) => PDF_TROCAS[m]) ? true : false;
}

// ---------------------------------------------------------------
// Geração do PDF
// ---------------------------------------------------------------
function orcCarregarImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Reduz a foto para no máx. ~700 px e converte para JPEG (fundo branco) —
// mantém o PDF leve mesmo com fotos grandes de celular.
async function orcFotoParaPdf(filename) {
  const url = await readImageAsDataUrl(filename, imagesDir);
  if (!url) return null;
  const img = await orcCarregarImg(url);
  if (!img) return null;
  const max = 700;
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { data: cv.toDataURL('image/jpeg', 0.85), w, h };
}

// Logo do aluno (arquivo em imagens/); null se não houver.
async function orcLogoParaPdf() {
  const f = state.orcamentoConfig.logo;
  if (!f) return null;
  const url = await readImageAsDataUrl(f, imagesDir);
  if (!url) return null;
  const img = await orcCarregarImg(url);
  if (!img || !img.naturalWidth) return null;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  cv.getContext('2d').drawImage(img, 0, 0);
  const png = /\.png$/i.test(f);
  return { data: cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92), tipo: png ? 'PNG' : 'JPEG', w: cv.width, h: cv.height };
}

// Marca "Feito com <produto>" no rodapé do PDF: Demo, Básico e plano vencido SEMPRE; Premium: ligada por padrão, só sai se o aluno desligar (marcaPdfPremium).
function orcMostrarMarcaKmada() {
  const obrigatoria = typeof planoMarcaPdfObrigatoria === 'function' ? planoMarcaPdfObrigatoria() : true;
  return obrigatoria || (state.orcamentoConfig || {}).marcaPdfPremium !== false;
}
// Logo K pequeno (images/marca-k.png) reduzido para 96 px: o PDF continua leve (~4 KB a mais). null se a imagem não carregar (a linha de texto sai assim mesmo).
let _orcMarcaKCache;
async function orcMarcaKParaPdf() {
  if (_orcMarcaKCache !== undefined) return _orcMarcaKCache;
  _orcMarcaKCache = null;
  try {
    const img = await orcCarregarImg((typeof MARCA !== 'undefined' && MARCA.kCauda) || 'images/marca-k.png');
    if (img && img.naturalWidth) {
      const lado = 96; const cv = document.createElement('canvas'); cv.width = lado; cv.height = lado;
      cv.getContext('2d').drawImage(img, 0, 0, lado, lado);
      _orcMarcaKCache = { data: cv.toDataURL('image/png') };
    }
  } catch (e) { _orcMarcaKCache = null; }
  return _orcMarcaKCache;
}

async function gerarPdfOrcamento(orc) {
  const jsPDF = window.jspdf && window.jspdf.jsPDF;
  if (!jsPDF) throw new Error('Biblioteca de PDF não carregou.');
  const cfg = state.orcamentoConfig;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  {   // todo texto passa pelo filtro de caracteres do PDF
    const t0 = doc.text.bind(doc), sp0 = doc.splitTextToSize.bind(doc), w0 = doc.getTextWidth.bind(doc);
    const limpa = (t) => (Array.isArray(t) ? t.map(pdfTexto) : pdfTexto(t));
    doc.text = (t, ...r) => t0(limpa(t), ...r);
    doc.splitTextToSize = (t, ...r) => sp0(limpa(t), ...r);
    doc.getTextWidth = (t) => w0(limpa(t));
  }
  const W = 210, H = 297, M = 15;
  const RED = [96, 52, 160], DARK = [34, 34, 42], GREY = [105, 105, 115], LIGHT = [245, 242, 250], LINE = [218, 212, 230]; // RED = cor de destaque (roxo)
  const nomeNegocio = cfg.empresa || 'Meu negócio';
  const rodapeY = H - 20;

  const logo = await orcLogoParaPdf();
  const marcaKmada = orcMostrarMarcaKmada();
  const marcaK = marcaKmada ? await orcMarcaKParaPdf() : null;
  const fotos = [];
  for (const it of orc.itens) {
    const obj = (state.objetos || []).find((o) => o.id === it.objId);
    fotos.push(obj && obj.foto ? await orcFotoParaPdf(obj.foto) : null);
  }

  const dataOrc = orcParseISO(orc.data);
  const validoAte = orcValidoAte(orc.data, orc.validadeDias);
  const { subtotal, total } = orcCalcTotais(orc.itens, orc.desconto, orc.frete);

  const setC = (c) => doc.setTextColor(c[0], c[1], c[2]);

  // ---- cabeçalho (página 1) ----
  let y = M;
  const logoH = 30;
  let textX = M;
  if (logo) {
    const maxW = 60;
    let lh = logoH, lw = lh * (logo.w / logo.h);
    if (lw > maxW) { lw = maxW; lh = lw * (logo.h / logo.w); }
    doc.addImage(logo.data, logo.tipo, M, y + (logoH - lh) / 2, lw, lh);
    textX = M + lw + 6;
  }
  const bxLimite = W - M - 62 - 4;
  doc.setFont('helvetica', 'bold'); setC(RED);
  // encolhe a fonte até o nome caber numa linha (não invade o bloco do número do orçamento)
  let fsNome = 22; doc.setFontSize(fsNome);
  while (fsNome > 11 && doc.getTextWidth(nomeNegocio) > bxLimite - textX) { fsNome -= 1; doc.setFontSize(fsNome); }
  doc.text(nomeNegocio, textX, y + 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); setC(GREY);
  const contatos = [cfg.telefone, cfg.email, cfg.instagram, cfg.cidade].filter(Boolean);
  let cy = y + 16;
  contatos.forEach((c) => { doc.text(String(c), textX, cy); cy += 4.5; });

  // bloco do número/data à direita
  const bx = W - M - 62;
  doc.setFillColor(LIGHT[0], LIGHT[1], LIGHT[2]);
  doc.roundedRect(bx, y, 62, 30, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); setC(DARK);
  doc.text('ORÇAMENTO', bx + 4, y + 8);
  doc.setFontSize(13); setC(RED);
  doc.text(`Nº ${orcPad(orc.numero)}`, bx + 58, y + 8, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); setC(GREY);
  doc.text('Data:', bx + 4, y + 16); doc.text(orcFmtData(dataOrc), bx + 58, y + 16, { align: 'right' });
  doc.text('Válido até:', bx + 4, y + 22); doc.text(orcFmtData(validoAte), bx + 58, y + 22, { align: 'right' });
  doc.text('Validade:', bx + 4, y + 27.5); doc.text(`${orc.validadeDias} dia${orc.validadeDias === 1 ? '' : 's'}`, bx + 58, y + 27.5, { align: 'right' });

  y += logoH + 5;
  doc.setDrawColor(RED[0], RED[1], RED[2]); doc.setLineWidth(0.8);
  doc.line(M, y, W - M, y);
  y += 7;

  // ---- cliente ----
  const cli = orc.cliente || {};
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); setC(RED);
  doc.text('CLIENTE', M, y);
  y += 5;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); setC(DARK);
  doc.text(cli.nome || '', M, y);
  y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); setC(GREY);
  [cli.doc && `CPF/CNPJ: ${cli.doc}`, cli.telefone && `Telefone: ${cli.telefone}`, cli.email && `E-mail: ${cli.email}`, cli.endereco && `Endereço: ${cli.endereco}`]
    .filter(Boolean).forEach((l) => { doc.text(l, M, y); y += 4.6; });
  y += 4;

  // ---- tabela de itens ----
  const cDesc = M + 31, cDescW = 66;
  const cQtd = 146, cUnit = 172, cSub = W - M - 2;
  const tabelaHeader = () => {
    doc.setFillColor(DARK[0], DARK[1], DARK[2]);
    doc.rect(M, y, W - 2 * M, 8, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    doc.text('ITEM', M + 3, y + 5.4);
    doc.text('QTD', cQtd, y + 5.4, { align: 'center' });
    doc.text('VALOR UNIT.', cUnit, y + 5.4, { align: 'right' });
    doc.text('SUBTOTAL', cSub, y + 5.4, { align: 'right' });
    y += 8;
  };
  const novaPagina = () => {
    doc.addPage();
    y = M;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); setC(RED);
    doc.text(`${nomeNegocio} — Orçamento Nº ${orcPad(orc.numero)}`, M, y + 3);
    y += 9;
  };

  tabelaHeader();
  const imgBox = 26;
  for (let i = 0; i < orc.itens.length; i++) {
    const it = orc.itens[i];
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
    const nomeLinhas = doc.splitTextToSize(it.nome, cDescW);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    const descLinhas = it.descricao ? doc.splitTextToSize(it.descricao, cDescW) : [];
    const textoH = nomeLinhas.length * 4.8 + descLinhas.length * 4.2 + 2;
    const rowH = fotos[i] ? Math.max(imgBox + 6, textoH + 6) : Math.max(textoH + 8, 16);

    if (y + rowH > rodapeY - 4) { novaPagina(); tabelaHeader(); }

    if (i % 2 === 1) { doc.setFillColor(LIGHT[0], LIGHT[1], LIGHT[2]); doc.rect(M, y, W - 2 * M, rowH, 'F'); }

    // foto (ajustada à caixa, mantendo proporção)
    const f = fotos[i];
    if (f) {
      const k = Math.min(imgBox / f.w, imgBox / f.h);
      const iw = f.w * k, ih = f.h * k;
      doc.addImage(f.data, 'JPEG', M + 2 + (imgBox - iw) / 2, y + 3 + (imgBox - ih) / 2, iw, ih);
    }

    let ty = y + 8;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); setC(DARK);
    nomeLinhas.forEach((l) => { doc.text(l, cDesc, ty); ty += 4.8; });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); setC(GREY);
    descLinhas.forEach((l) => { doc.text(l, cDesc, ty); ty += 4.2; });

    const ymid = y + 8;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setC(DARK);
    doc.text(String(it.qtd), cQtd, ymid, { align: 'center' });
    doc.text(orcMoeda(it.preco), cUnit, ymid, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(orcMoeda(it.qtd * it.preco), cSub, ymid, { align: 'right' });

    y += rowH;
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.2);
    doc.line(M, y, W - M, y);
  }

  // ---- totais ----
  const linhasTot = [['Subtotal', orcMoeda(subtotal)]];
  if (orc.desconto > 0) linhasTot.push(['Desconto', '- ' + orcMoeda(orc.desconto)]);
  if (orc.frete > 0) linhasTot.push(['Frete', orcMoeda(orc.frete)]);
  const totH = linhasTot.length * 6 + 14;
  if (y + totH + 8 > rodapeY - 4) novaPagina();
  y += 6;
  const tx = W - M - 70;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setC(GREY);
  linhasTot.forEach(([l, v]) => {
    doc.text(l, tx, y); doc.text(v, W - M - 2, y, { align: 'right' }); y += 6;
  });
  doc.setFillColor(RED[0], RED[1], RED[2]);
  doc.roundedRect(tx - 3, y - 1, 73, 10, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(255, 255, 255);
  doc.text('TOTAL', tx, y + 6);
  doc.text(orcMoeda(total), W - M - 2, y + 6, { align: 'right' });
  y += 17;

  // ---- condições ----
  const cond = [];
  if (orc.prazo) cond.push(['Prazo de entrega', orc.prazo]);
  if (orc.pagamento) cond.push(['Forma de pagamento', orc.pagamento]);
  cond.push(['Validade da proposta', `${orcFmtData(validoAte)} (${orc.validadeDias} dia${orc.validadeDias === 1 ? '' : 's'} a partir de ${orcFmtData(dataOrc)})`]);
  if (orc.obs) cond.push(['Observações', orc.obs]);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); setC(RED);
  if (y + 14 > rodapeY - 4) novaPagina();
  doc.text('CONDIÇÕES', M, y);
  y += 5;
  for (const [rot, val] of cond) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    const ls = doc.splitTextToSize(String(val), W - 2 * M - 42);
    const h = Math.max(1, ls.length) * 4.6 + 1.5;
    if (y + h > rodapeY - 4) novaPagina();
    doc.setFont('helvetica', 'bold'); setC(DARK);
    doc.text(rot + ':', M, y);
    doc.setFont('helvetica', 'normal'); setC(GREY);
    ls.forEach((l, k) => doc.text(l, M + 42, y + k * 4.6));
    y += h;
  }

  // ---- Pix + WhatsApp ----
  const pixOk = !!(cfg.pixChave && window.qrcode && pixClassificaChave(cfg.pixChave).ok);
  const zap = (() => { const d = String(cfg.whatsapp || '').replace(/\D/g, ''); return d ? (d.length <= 11 ? '55' + d : d) : ''; })();
  if (pixOk) {
    const ent = orcEntrada(total, orc.entradaPct == null ? 100 : orc.entradaPct);
    const parcial = cfg.pixValor !== 'total' && ent.pct < 100;   // QR cobra só a entrada
    const valorPix = cfg.pixValor === 'sem' ? 0 : (parcial ? ent.entrada : total);
    const payload = pixPayload({ chave: cfg.pixChave, nome: cfg.pixNome || nomeNegocio, cidade: cfg.pixCidade || cfg.cidade, valor: valorPix, txid: 'ORC' + orcPad(orc.numero) });
    const qr = window.qrcode(0, 'M'); qr.addData(payload); qr.make();
    const n = qr.getModuleCount(), tam = 40, mod = tam / n;
    if (y + tam + 16 > rodapeY - 4) novaPagina();
    y += 2;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); setC(RED);
    doc.text(parcial ? `PAGAMENTO VIA PIX — ENTRADA (${ent.pct}%)` : 'PAGAMENTO VIA PIX', M, y);
    y += 3;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.2);
    doc.rect(M, y, tam + 4, tam + 4, 'FD');
    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) doc.rect(M + 2 + c * mod, y + 2 + r * mod, mod + 0.02, mod + 0.02, 'F');
    const tx = M + tam + 10;
    let ty = y + 5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); setC(DARK);
    doc.text('Aponte a câmera do app do seu banco para pagar', tx, ty); ty += 5.5;
    doc.setFont('helvetica', 'normal'); setC(GREY);
    doc.text(`Chave Pix: ${pixClassificaChave(cfg.pixChave).chave}`, tx, ty); ty += 4.6;
    if (cfg.pixValor !== 'sem') {
      doc.text(parcial ? `Valor da entrada: ${orcMoeda(ent.entrada)}` : `Valor: ${orcMoeda(total)}`, tx, ty); ty += 4.6;
      if (parcial) { doc.text(`Restante: ${orcMoeda(ent.restante)} na entrega (pode pagar pela mesma chave Pix)`, tx, ty); ty += 4.6; }
    }
    doc.text('Pix copia e cola:', tx, ty); ty += 4;
    doc.setFontSize(6.5);
    // O código não tem espaços: quebra por largura, caractere a caractere.
    const larg = W - M - tx - 2; let lin = '';
    const linhas = [];
    for (const ch of payload) {
      if (doc.getTextWidth(lin + ch) > larg) { linhas.push(lin); lin = ''; }
      lin += ch;
    }
    if (lin) linhas.push(lin);
    linhas.forEach((l) => { doc.text(l, tx, ty); ty += 2.9; });
    y += tam + 8;
  }
  if (zap) {
    if (y + 8 > rodapeY - 4) novaPagina();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); setC(DARK);
    doc.text('Aprovação e dúvidas:', M, y + 3);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(20, 110, 60);
    const label = 'WhatsApp ' + (cfg.whatsapp || '') + '  (clique para chamar)';
    doc.textWithLink(label, M + 38, y + 3, { url: `https://wa.me/${zap}?text=${encodeURIComponent('Olá! Sobre o orçamento Nº ' + orcPad(orc.numero))}` });
    y += 9;
  }
  if (cfg.termos) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const ls = doc.splitTextToSize(String(cfg.termos), W - 2 * M);
    if (y + 8 + ls.length * 3.9 > rodapeY - 4) novaPagina();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); setC(RED);
    doc.text('TERMOS E GARANTIA', M, y + 2); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); setC(GREY);
    ls.forEach((l) => { doc.text(l, M, y); y += 3.9; });
  }

  // ---- rodapé em todas as páginas ----
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setDrawColor(RED[0], RED[1], RED[2]); doc.setLineWidth(0.5);
    doc.line(M, rodapeY, W - M, rodapeY);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); setC(GREY);
    const rod = [nomeNegocio].concat(contatos).join('   |   ');
    doc.text(rod, W / 2, rodapeY + 5, { align: 'center', maxWidth: W - 2 * M });
    doc.text('Obrigado pela preferência! Após a data de validade, os valores podem ser reajustados.', W / 2, rodapeY + 10, { align: 'center' });
    if (n > 1) doc.text(`Página ${p} de ${n}`, W - M, rodapeY + 15, { align: 'right' });
    if (marcaKmada && typeof PRODUTO !== 'undefined') {
      const lado = 4.4, yTxt = rodapeY + 15; let xTxt = M;
      if (marcaK) { doc.addImage(marcaK.data, 'PNG', M, yTxt - 3.3, lado, lado); xTxt = M + lado + 1.4; }
      doc.setFontSize(8); doc.setTextColor(120, 120, 130);
      doc.text(PRODUTO.rodapeMarca || ('Feito com ' + PRODUTO.nome), xTxt, yTxt);
    }
  }

  return doc.output('arraybuffer');
}

function orcNomeArquivo(orc) {
  const nome = (orc.cliente.nome || 'cliente')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'cliente';
  return `Orcamento_${orcPad(orc.numero)}_${nome}.pdf`;
}

// Abre um arquivo (ou pasta) com o programa padrão do sistema. No Windows,
// tenta primeiro o "start" do próprio sistema (o mais confiável para
// caminhos com espaço, como "My Drive"), depois o os.open do Neutralino.
async function orcAbrirArquivo(path) {
  const isWin = String(window.NL_OS || '').toLowerCase().startsWith('win');
  const p = isWin ? path.replace(/\//g, '\\') : path;
  const tentativas = [];
  if (isWin) tentativas.push(() => Neutralino.os.execCommand(`cmd /c start "" "${p}"`, { background: true }));
  tentativas.push(() => Neutralino.os.open(p));
  if (!isWin) tentativas.push(() => Neutralino.os.execCommand(`xdg-open "${p}"`, { background: true }));
  for (const t of tentativas) {
    try { await t(); return true; } catch (e) { console.error('Falha ao abrir arquivo', e); }
  }
  return false;
}

async function orcPastaPdfs() {
  const dir = dataFolderPath + '/orcamentos';
  try { await Neutralino.filesystem.createDirectory(dir); } catch (e) { /* já existe */ }
  return dir;
}

async function orcGerarEAbrirPdf(orc) {
  const bytes = await gerarPdfOrcamento(orc);
  const dir = await orcPastaPdfs();
  const nome = orcNomeArquivo(orc);
  const caminho = dir + '/' + nome;
  await Neutralino.filesystem.writeBinaryFile(caminho, bytes);
  // confirma que o arquivo realmente existe antes de dizer que salvou
  await Neutralino.filesystem.getStats(caminho);
  const abriu = await orcAbrirArquivo(caminho);
  const winPath = caminho.replace(/\//g, '\\');
  alert((abriu ? 'PDF gerado e aberto.\n\n' : 'PDF gerado, mas não consegui abri-lo automaticamente.\n\n') + 'Arquivo salvo em:\n' + winPath);
  return caminho;
}

// ---------------------------------------------------------------
// Ligações dos botões
// ---------------------------------------------------------------
$orc('btn-novo-orcamento').addEventListener('click', () => abrirOrcamento());
$orc('btn-orc-abrir-pasta').addEventListener('click', async () => {
  const dir = await orcPastaPdfs();
  if (!(await orcAbrirArquivo(dir))) alert('Pasta dos PDFs:\n' + dir.replace(/\//g, '\\'));
});
$orc('orc-cli-sel').addEventListener('change', () => {
  const c = (state.clientes || []).find((x) => x.id === $orc('orc-cli-sel').value);
  if (!c) return;
  $orc('orc-cli-nome').value = c.nome || ''; $orc('orc-cli-tel').value = c.telefone || '';
  $orc('orc-cli-email').value = c.email || ''; $orc('orc-cli-doc').value = c.doc || ''; $orc('orc-cli-end').value = c.endereco || '';
});
$orc('btn-orc-fechar').addEventListener('click', fecharOrcamento);
$orc('btn-orc-cancelar').addEventListener('click', fecharOrcamento);
$orc('btn-orc-add-item').addEventListener('click', () => {
  const id = $orc('orc-add-select').value;
  if (id) orcAdicionarItem(id);
});
$orc('btn-orc-sugerir-prazo').addEventListener('click', () => {
  const s = orcSugerirPrazo();
  if (!s) { alert('Adicione itens com tempo de impressão para eu estimar o prazo.'); return; }
  $orc('orc-prazo').value = s;
});
['orc-desconto', 'orc-frete'].forEach((id) => $orc(id).addEventListener('input', atualizarOrcTotais));
$orc('orc-entrada-pct').addEventListener('input', () => {
  const pct = Math.min(100, Math.max(0, orcNum($orc('orc-entrada-pct').value)));
  if (orcTextoEhAutomatico($orc('orc-pagamento').value)) $orc('orc-pagamento').value = orcTextoPagamento(pct);
  atualizarOrcTotais();
});
['orc-data', 'orc-validade-dias'].forEach((id) => $orc(id).addEventListener('input', atualizarOrcValidade));
$orc('btn-orc-salvar').addEventListener('click', () => {
  const orc = salvarOrcamento();
  if (orc) { fecharOrcamento(); alert(`Orçamento Nº ${orcPad(orc.numero)} salvo.`); }
});
$orc('btn-orc-pdf').addEventListener('click', async () => {
  let orc;
  if (!podeEditar() && orcEditandoId && (state.orcamentos || []).some((o) => o.id === orcEditandoId)) {
    orc = state.orcamentos.find((o) => o.id === orcEditandoId);     // somente leitura: gera o PDF do orçamento como está salvo, sem gravar nada
  } else {
    if ($orc('orc-status').value === 'rascunho') $orc('orc-status').value = 'enviado';
    orc = salvarOrcamento();
  }
  if (!orc) return;
  const btn = $orc('btn-orc-pdf');
  btn.disabled = true;
  try {
    await orcGerarEAbrirPdf(orc);
    fecharOrcamento();
  } catch (e) {
    console.error('Falha ao gerar PDF', e);
    alert('O orçamento foi salvo, mas não foi possível gerar o PDF: ' + (e && e.message ? e.message : e));
  } finally {
    btn.disabled = false;
  }
});


// Aviso sob o campo quando o texto tem caracteres que não saem no PDF (emoji etc.).
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.hasAttribute || !el.hasAttribute('data-pdf')) return;
  let av = el.parentNode.querySelector('.campo-aviso-pdf');
  const ruim = pdfTemCaractereInvalido(el.value);
  if (ruim && !av) { av = document.createElement('div'); av.className = 'campo-aviso campo-aviso-pdf'; el.insertAdjacentElement('afterend', av); }
  if (av) { av.hidden = !ruim; av.textContent = ruim ? '⚠ Emoji e símbolos especiais não aparecem no PDF — serão removidos de lá (acentos do português funcionam normalmente).' : ''; }
});
