// ============================================================
// Kmada — núcleo: estado único do aluno, cálculo de custo, persistência,
// pasta de dados, configurações, produtos e inicialização.
// (Orçamentos: orcamento.js · Pedidos/painel: gestao.js · Backup: backup.js ·
//  Ajuda: ajuda.js + ajuda-curso.js · Onboarding/exemplos: onboarding.js ·
//  Licença: licenca.js)
// ============================================================

let localDir = null;        // pasta local do programa (config + pasta de dados padrão)
let dataFolderPath = null;  // pasta de dados em uso (padrão ou escolhida pelo aluno)
let dadosFilePath = null;
let imagesDir = null;

// Configuração LOCAL deste computador (não vai para a pasta de dados): ponteiro
// da pasta escolhida, licença ativada e último uso. Fica em <dados do app>/<Produto>/config-local.json
// (e uma cópia em Neutralino.storage, como reserva).
let localCfg = {};

// ============================================================
// Padrões (valores iniciais genéricos de exemplo)
// ============================================================
const IMPOSTO_MAX = 95;       // impostos e taxas sobre a venda: 0–95 %
const HORAS_DIA_PADRAO = 10;  // horas de impressão por dia, por impressora (padrão único)
const PADROES = {
  tarifaEnergia: 0.9,
  valorHora: 20,
  margem: 80,
  impostoVendas: 6,
  taxaFalha: 5,
  impostoPorDentro: false, // true = imposto "por dentro" (preço ÷ (1 − %)); false = somado ao preço (padrão original)
};

function defaultState() {
  return {
    schema: 2,
    settings: {
      materiais: [
        { id: 'mat_pla', nome: 'PLA', custoRolo: 110.0, pesoRolo: 1000, perdaPct: 0 },
        { id: 'mat_petg', nome: 'PETG', custoRolo: 120.0, pesoRolo: 1000, perdaPct: 0 },
      ],
      valorHora: PADROES.valorHora,
      tarifaEnergia: PADROES.tarifaEnergia,
      aluguelMensal: 0,
      pecasPorMes: 100,
      taxaFalha: PADROES.taxaFalha,
      incluirDevolucoes: false,
      taxaDevolucao: 3,
      margem: PADROES.margem,
      impostoVendas: PADROES.impostoVendas,
      impostoPorDentro: PADROES.impostoPorDentro,
      impostoRenda: 0,
      impressoras: [
        { id: 'imp_1', nome: 'Minha impressora', custo: 2500, vidaUtilHoras: 5000, potenciaW: 250, manutencaoHora: 0 },
      ],
      caixas: [
        { nome: 'Pequena', custo: 2.5 },
        { nome: 'Média', custo: 4.0 },
        { nome: 'Grande', custo: 6.5 },
      ],
      ferragens: [],
    },
    objetos: [],
    orcamentos: [],
    clientes: [],
    pedidos: [],
    despesas: [],
    gestao: gestaoPadrao(),           // financeiro.js: cobranças, metas, MEI, modelos de mensagem
    versaoDados: VERSAO_DADOS,
    filamento: { disponivel: {} },
    orcamentoConfig: defaultOrcamentoConfig(),
    onboarding: { concluido: false, concluidoEm: null, exemplos: false },
    criadoEm: new Date().toISOString(),
  };
}

// Versão do formato dos dados que veio no ÚLTIMO estado normalizado (0 = anterior ao controle financeiro): backup.js usa para avisar.
let versaoDadosOrigem = VERSAO_DADOS;

// Completa/normaliza um estado carregado (de disco, backup ou importação).
function garantirEstado(st) {
  const d = defaultState();
  if (!st || typeof st !== 'object') return d;
  st.schema = 2;
  st.settings = Object.assign({}, d.settings, st.settings || {});
  const s = st.settings;
  if (!Array.isArray(s.materiais) || !s.materiais.length) s.materiais = d.settings.materiais;
  if (!Array.isArray(s.impressoras) || !s.impressoras.length) s.impressoras = d.settings.impressoras;
  if (!Array.isArray(s.caixas) || !s.caixas.length) s.caixas = d.settings.caixas;
  if (!Array.isArray(s.ferragens)) s.ferragens = [];
  s.materiais.forEach((m, i) => { if (!m.id) m.id = 'mat_' + Date.now() + '_' + i; if (m.perdaPct == null) m.perdaPct = 0; });
  s.impressoras.forEach((p, i) => { if (!p.id) p.id = 'imp_' + Date.now() + '_' + i; if (p.manutencaoHora == null) p.manutencaoHora = 0; });
  s.ferragens.forEach((f, i) => { if (!f.id) f.id = 'ferr_' + Date.now() + '_' + i; });
  if (!Array.isArray(st.objetos)) st.objetos = [];
  const primeiroMat = s.materiais[0].id;
  st.objetos.forEach((o) => {
    if (!o.id) o.id = 'obj_' + Date.now() + gRid();
    if (!o.materialId || !s.materiais.some((m) => m.id === o.materialId)) o.materialId = primeiroMat;
  });
  garantirOrcamentoState(st);
  sanearNumeros(st);
  versaoDadosOrigem = garantirGestaoState(st);   // recebimentos, despesas, funil e clientes completos (nunca apaga nada)
  if (garantirReferenciasDePreco(st)) reajusteMigrou = true; // preço publicado de referência (produtos antigos recebem o preço atual como ponto de partida)
  if (!st.onboarding || typeof st.onboarding !== 'object') st.onboarding = { concluido: true, concluidoEm: null, exemplos: false };
  if (!st.criadoEm) st.criadoEm = new Date().toISOString();
  return st;
}

// Converte texto/NaN/negativos que cheguem de um arquivo importado ou editado à mão em números válidos.
function numSeguro(v, padrao, min, max) {
  let n = (typeof v === 'number') ? v : pnum(v);
  if (!isFinite(n)) n = padrao;
  if (min != null && n < min) n = min;
  if (max != null && n > max) n = max;
  return n;
}
function sanearNumeros(st) {
  const s = st.settings;
  ['valorHora', 'tarifaEnergia', 'aluguelMensal', 'pecasPorMes'].forEach((k) => { s[k] = numSeguro(s[k], PADROES[k] != null ? PADROES[k] : 0, 0); });
  ['taxaFalha', 'taxaDevolucao', 'impostoRenda'].forEach((k) => { s[k] = numSeguro(s[k], k === 'taxaFalha' ? PADROES.taxaFalha : 0, 0, 100); });
  s.margem = numSeguro(s.margem, PADROES.margem, 0);
  s.impostoVendas = numSeguro(s.impostoVendas, PADROES.impostoVendas, 0, IMPOSTO_MAX);
  s.materiais.forEach((m) => { m.custoRolo = numSeguro(m.custoRolo, 0, 0); m.pesoRolo = numSeguro(m.pesoRolo, 0, 0); m.perdaPct = numSeguro(m.perdaPct, 0, 0, 100); });
  s.impressoras.forEach((p) => { p.custo = numSeguro(p.custo, 0, 0); p.vidaUtilHoras = numSeguro(p.vidaUtilHoras, 0, 0); p.potenciaW = numSeguro(p.potenciaW, 0, 0); p.manutencaoHora = numSeguro(p.manutencaoHora, 0, 0); });
  s.caixas.forEach((c) => { c.custo = numSeguro(c.custo, 0, 0); });
  s.ferragens.forEach((f) => { f.custo = numSeguro(f.custo, 0, 0); });
  st.objetos.forEach((o) => {
    ['gramas', 'horasImpressao', 'posProcessamento', 'embalagemMin', 'atendimentoMin', 'caixaCustom', 'custoFrete', 'devMin', 'devValorHora'].forEach((k) => { if (o[k] !== undefined) o[k] = numSeguro(o[k], 0, 0); });
    if (o.pecasPorLote !== undefined) o.pecasPorLote = Math.max(1, Math.floor(numSeguro(o.pecasPorLote, 1, 1)));
    if (o.margemManual !== null && o.margemManual !== undefined) { const n = pnum(o.margemManual); o.margemManual = isFinite(n) ? n : null; }
    if (o.precoConfirmado !== null && o.precoConfirmado !== undefined) { const n = pnum(o.precoConfirmado); o.precoConfirmado = isFinite(n) && n >= 0 ? n : null; }
    (o.materiaisExtras || []).forEach((x) => { x.gramas = numSeguro(x.gramas, 0, 0); x.horasImpressao = numSeguro(x.horasImpressao, 0, 0); });
    (o.ferragens || []).forEach((x) => { x.quantidade = numSeguro(x.quantidade, 0, 0); });
    (o.outros || []).forEach((x) => { x.valor = numSeguro(x.valor, 0, 0); });
  });
  (st.orcamentos || []).forEach((o) => {
    o.desconto = numSeguro(o.desconto, 0, 0); o.frete = numSeguro(o.frete, 0, 0);
    (o.itens || []).forEach((it) => { it.qtd = Math.max(1, Math.round(numSeguro(it.qtd, 1, 1))); it.preco = numSeguro(it.preco, 0, 0); if (it.imposto !== undefined) it.imposto = numSeguro(it.imposto, 0, 0); if (it.custo !== undefined) it.custo = numSeguro(it.custo, 0, 0); if (it.horas !== undefined) it.horas = numSeguro(it.horas, 0, 0); });
  });
}

let state = null;
let editingId = null; // null = criando novo
let currentFotoFilename = null;
let outrosCustosTemp = [];
let materiaisExtrasTemp = []; // materiais adicionais {materialId, gramas, horasImpressao} do produto em edição
let ferragensObjTemp = []; // itens {ferragemId, quantidade} do produto em edição
let currentMargemManual = null; // null = usar margem automática das Configurações
let currentPrecoConfirmado = null; // último preço que o aluno confirmou já estar na loja/anúncio
let currentExemplo = false;
let currentCustosRef = null;      // instantâneo dos custos no momento em que o preço foi publicado/confirmado (explica o aviso de reajuste)
let currentAcompanhar = true;     // "Acompanhar reajuste" deste produto
let reajusteMigrou = false;       // garantirEstado criou referências de preço: grava na próxima renderTudo()
let filtroReajuste = false;       // aba Produtos: só os que precisam de reajuste

// ============================================================
// Cálculo de custo
// ============================================================
function calcularCusto(obj, settings) {
  const materiais = settings.materiais || [];
  const avisos = [];   // problemas que deixam o preço incompleto (divisor zerado etc.)
  const matPadrao = { nome: '—', custoRolo: 0, pesoRolo: 0, perdaPct: 0 };
  const matDe = (id) => materiais.find((m) => m.id === id) || materiais[0] || matPadrao;
  // custo por grama já com a perda de material (purga, suportes, troca de cor)
  // Peso do rolo zerado NÃO vira 1 g em silêncio: o material custa 0 e o aviso aparece em vermelho.
  const custoGrama = (m) => {
    if (!(Number(m.pesoRolo) > 0)) {
      const t = `Preencha o peso do rolo de “${m.nome || 'material'}” (Configurações → 1. Materiais).`;
      if (!avisos.includes(t)) avisos.push(t);
      return 0;
    }
    return (m.custoRolo / m.pesoRolo) * (1 + (Number(m.perdaPct) || 0) / 100);
  };

  // Peças por impressão (lote): gramas e tempo informados são da MESA inteira;
  // material, energia, desgaste e manutenção são divididos pelas peças.
  const lote = Math.max(1, Math.floor(Number(obj.pecasPorLote) || 1));

  const material = matDe(obj.materialId);
  let materialTotal = (obj.gramas || 0) * custoGrama(material);

  // Materiais adicionais (peça com mais de um filamento): cada um com material, gramas e tempo.
  const extras = Array.isArray(obj.materiaisExtras) ? obj.materiaisExtras : [];
  let gramasTotais = obj.gramas || 0;
  let horasTotais = obj.horasImpressao || 0;
  const nomesMateriais = [material.nome || '—'];
  extras.forEach((ex) => {
    const m = matDe(ex.materialId);
    materialTotal += (Number(ex.gramas) || 0) * custoGrama(m);
    gramasTotais += Number(ex.gramas) || 0;
    horasTotais += Number(ex.horasImpressao) || 0;
    if (!nomesMateriais.includes(m.nome || '—')) nomesMateriais.push(m.nome || '—');
  });
  const materialCost = materialTotal / lote;

  const laborMin = (obj.posProcessamento || 0) + (obj.embalagemMin || 0) + (obj.atendimentoMin || 0);
  const laborCost = (laborMin / 60) * settings.valorHora;

  const impressora = (settings.impressoras || []).find((p) => p.id === obj.impressoraId) || (settings.impressoras || [])[0] || { nome: '—', potenciaW: 0, custo: 0, vidaUtilHoras: 0 };
  const energyKwh = ((impressora.potenciaW || 0) / 1000) * horasTotais / lote;
  const electricityCost = energyKwh * settings.tarifaEnergia;

  let depRate = 0;
  if (Number(impressora.vidaUtilHoras) > 0) depRate = (impressora.custo || 0) / impressora.vidaUtilHoras;
  else if ((impressora.custo || 0) > 0 || horasTotais > 0) avisos.push(`Preencha a vida útil (em horas) da impressora “${impressora.nome || '—'}” (Configurações → 4. Impressoras).`);
  const depreciationCost = (depRate * horasTotais) / lote;
  const maintenanceCost = ((Number(impressora.manutencaoHora) || 0) * horasTotais) / lote;

  const coreProduction = materialCost + laborCost + electricityCost + depreciationCost + maintenanceCost;
  const failureCost = coreProduction * (settings.taxaFalha / 100);

  const rentPerPart = settings.pecasPorMes > 0 ? settings.aluguelMensal / settings.pecasPorMes : 0;

  let packagingCost = 0;
  if (obj.caixaCustom && obj.caixaCustom > 0) {
    packagingCost = obj.caixaCustom;
  } else {
    const caixa = (settings.caixas || []).find((c) => c.nome === obj.caixaNome);
    packagingCost = caixa ? caixa.custo : 0;
  }

  const ferragensCatalogo = settings.ferragens || [];
  const ferragensTotal = (obj.ferragens || []).reduce((sum, item) => {
    const f = ferragensCatalogo.find((x) => x.id === item.ferragemId);
    return sum + (f ? f.custo * (Number(item.quantidade) || 0) : 0);
  }, 0);

  const outrosTotal = (obj.outros || []).reduce((sum, o) => sum + (Number(o.valor) || 0), 0);

  const shippingInPrice = obj.incluirFrete ? (obj.custoFrete || 0) : 0;

  const costBase = materialCost + laborCost + electricityCost + depreciationCost + maintenanceCost +
    rentPerPart + failureCost + packagingCost + ferragensTotal + outrosTotal + shippingInPrice;

  const returnsCost = settings.incluirDevolucoes ? costBase * (settings.taxaDevolucao / 100) : 0;

  const subtotal = costBase + returnsCost;

  // Preço de venda: margem automática das Configurações, ou o markup guardado
  // quando o aluno digitou um preço próprio (assim o preço acompanha o custo).
  const temMargemManual = obj.margemManual !== null && obj.margemManual !== undefined && !isNaN(obj.margemManual);
  const margemEfetiva = temMargemManual ? obj.margemManual : settings.margem;
  const marginAmount = subtotal * (margemEfetiva / 100);
  const retailPrice = subtotal + marginAmount;

  // Impostos e taxas: "por fora" (retailPrice × %) ou "por dentro" (retailPrice × % ÷ (1 − %)).
  const tx = (settings.impostoVendas || 0) / 100;
  const porDentro = !!settings.impostoPorDentro && tx < 1;
  const salesTaxAmount = porDentro ? retailPrice * tx / (1 - tx) : retailPrice * tx;
  const precoComImposto = retailPrice + salesTaxAmount; // o que o cliente paga pelo produto (sem frete à parte)
  const shippingSeparate = obj.incluirFrete ? 0 : (obj.custoFrete || 0);
  const total = precoComImposto + shippingSeparate;

  const profitBeforeTax = marginAmount;
  const incomeTaxAmount = profitBeforeTax * (settings.impostoRenda / 100);
  const netProfit = profitBeforeTax - incomeTaxAmount;

  // Custo de desenvolvimento: só informativo, não entra em nenhum total.
  const devCost = ((obj.devMin || 0) / 60) * (obj.devValorHora || 0);

  return {
    materialCost, laborCost, electricityCost, depreciationCost, maintenanceCost,
    rentPerPart, failureCost, packagingCost, ferragensTotal, outrosTotal, returnsCost,
    costBase, subtotal, marginAmount, retailPrice, salesTaxAmount, precoComImposto,
    shippingSeparate, total, profitBeforeTax, incomeTaxAmount, netProfit,
    devCost, margemEfetiva, temMargemManual, avisos,
    margemSobrePreco: retailPrice > 0 ? (marginAmount / retailPrice) * 100 : 0,
    impressoraNome: impressora.nome || '—',
    materialNome: nomesMateriais.join(' + '),
    lote,
    gramasTotais, horasTotais, // da mesa inteira
    gramasPorPeca: gramasTotais / lote, horasPorPeca: horasTotais / lote,
  };
}

function fmtR$(v) {
  const n = Number(v) || 0;
  return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtPct(v) { return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }

// ============================================================
// Aviso de reajuste de preço
//   obj.precoConfirmado  = "preço publicado": o último preço de venda (sem impostos) que o aluno
//                          confirmou estar na loja/anúncio. Vale para TODOS os produtos, com preço
//                          automático ou digitado. Produtos de exemplo não têm.
//   obj.custosRef        = instantâneo dos custos que formam o preço, tirado junto com o preço publicado
//                          (serve só para explicar a causa do aviso; pode faltar em dados antigos).
//   obj.acompanharPreco  = false desliga o aviso deste produto (padrão: ligado).
// O aviso aparece quando calcularCusto(...).retailPrice difere do publicado por mais de REAJUSTE_TOLERANCIA.
// ============================================================
const REAJUSTE_TOLERANCIA = 0.005;
const REAJUSTE_MAX_CAUSAS = 3;
const REAJUSTE_SEM_CAUSA = 'Configurações alteradas';

function precoPublicadoValido(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }

// Campos do próprio produto que mudam o preço (os custos vindos das Configurações ficam à parte).
const CAMPOS_PRECO_PRODUTO = ['gramas', 'materialId', 'horasImpressao', 'pecasPorLote', 'impressoraId', 'posProcessamento', 'embalagemMin', 'atendimentoMin', 'caixaNome', 'caixaCustom', 'incluirFrete', 'custoFrete', 'margemManual'];
function produtoRefDe(obj) {
  const p = {};
  CAMPOS_PRECO_PRODUTO.forEach((k) => { p[k] = obj[k] === undefined ? null : obj[k]; });
  p.materiaisExtras = (obj.materiaisExtras || []).map((x) => ({ materialId: x.materialId, gramas: Number(x.gramas) || 0, horasImpressao: Number(x.horasImpressao) || 0 }));
  p.ferragens = (obj.ferragens || []).map((x) => ({ ferragemId: x.ferragemId, quantidade: Number(x.quantidade) || 0 }));
  p.outros = (obj.outros || []).map((x) => ({ valor: Number(x.valor) || 0 }));
  return p;
}

// Instantâneo dos custos unitários que entram no preço deste produto (só o que ele usa).
function custosRefDe(obj, settings) {
  const mats = settings.materiais || [];
  const ref = { v: 1, mat: {}, ferr: {}, g: {}, p: produtoRefDe(obj) };
  [obj.materialId].concat((obj.materiaisExtras || []).map((x) => x.materialId)).forEach((id) => {
    const m = mats.find((x) => x.id === id) || mats[0];
    if (m && !ref.mat[m.id]) ref.mat[m.id] = { custoRolo: Number(m.custoRolo) || 0, pesoRolo: Number(m.pesoRolo) || 0, perdaPct: Number(m.perdaPct) || 0 };
  });
  const imps = settings.impressoras || [];
  const imp = imps.find((p) => p.id === obj.impressoraId) || imps[0];
  if (imp) ref.imp = { id: imp.id, potenciaW: Number(imp.potenciaW) || 0, custo: Number(imp.custo) || 0, vidaUtilHoras: Number(imp.vidaUtilHoras) || 0, manutencaoHora: Number(imp.manutencaoHora) || 0 };
  (obj.ferragens || []).forEach((it) => {
    const f = (settings.ferragens || []).find((x) => x.id === it.ferragemId);
    if (f && !ref.ferr[f.id]) ref.ferr[f.id] = { custo: Number(f.custo) || 0 };
  });
  if (!(obj.caixaCustom > 0)) {
    const c = (settings.caixas || []).find((x) => x.nome === obj.caixaNome);
    if (c) ref.cx = { nome: c.nome, custo: Number(c.custo) || 0 };
  }
  ['valorHora', 'tarifaEnergia', 'aluguelMensal', 'pecasPorMes', 'taxaFalha', 'taxaDevolucao', 'margem'].forEach((k) => { ref.g[k] = Number(settings[k]) || 0; });
  ref.g.incluirDevolucoes = !!settings.incluirDevolucoes;
  return ref;
}

// "Já atualizei": o preço calculado agora passa a ser o publicado.
function marcarPrecoPublicado(obj, settings) {
  const st = settings || state.settings;
  obj.precoConfirmado = calcularCusto(obj, st).retailPrice;
  obj.custosRef = custosRefDe(obj, st);
}

// Completa a referência de um produto (migração e produtos novos). Retorna true se alterou algo.
function garantirReferenciaDePreco(o, settings) {
  if (!o || o.exemplo) return false;
  let mudou = false;
  if (o.acompanharPreco !== true && o.acompanharPreco !== false) { o.acompanharPreco = true; mudou = true; }
  const preco = calcularCusto(o, settings).retailPrice;
  if (!precoPublicadoValido(o.precoConfirmado)) { marcarPrecoPublicado(o, settings); return true; }
  // Já tem preço publicado e ele bate com o cálculo, mas falta o instantâneo: tira agora.
  if (!o.custosRef && Math.abs(preco - o.precoConfirmado) <= REAJUSTE_TOLERANCIA) { o.custosRef = custosRefDe(o, settings); mudou = true; }
  return mudou;
}
function garantirReferenciasDePreco(st) {
  let mudou = false;
  (st.objetos || []).forEach((o) => { if (garantirReferenciaDePreco(o, st.settings)) mudou = true; });
  return mudou;
}

// Está desatualizado? { publicado, novo } ou null.
function precoDesatualizado(obj, settings) {
  if (!obj || obj.exemplo || obj.acompanharPreco === false || !precoPublicadoValido(obj.precoConfirmado)) return null;
  const novo = calcularCusto(obj, settings).retailPrice;
  const publicado = Number(obj.precoConfirmado);
  return Math.abs(novo - publicado) > REAJUSTE_TOLERANCIA ? { publicado, novo } : null;
}

function fmtRs(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }
function fmtNumBR(v) { return (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
function fmtVariacao(v) { return (v > 0 ? '+' : '') + fmtPct(v); }
function fmtDeltaPeca(d) { return (d > 0 ? '+' : d < 0 ? '-' : '') + fmtR$(Math.abs(d)) + ' por peça'; }

// As maiores causas da mudança do preço (até REAJUSTE_MAX_CAUSAS): para cada custo que mudou desde o
// instantâneo, mede quanto do preço atual vem só dele (volta aquele custo ao valor antigo e recalcula).
function causasReajuste(obj, settings, precoNovo) {
  const ref = obj.custosRef;
  if (!ref || typeof ref !== 'object') return [{ texto: REAJUSTE_SEM_CAUSA, impacto: 0 }];
  const fat = [];
  const add = (texto, rev) => fat.push({ texto, rev });
  const pctTxt = (a, b) => (a > 0 ? ` (${fmtVariacao(((b - a) / a) * 100)})` : '');
  const dif = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 1e-9;
  const g = ref.g || {};
  const trocar = (lista, quando, novo) => (lista || []).map((x) => (quando(x) ? Object.assign({}, x, novo) : x));

  const kg = (m) => (Number(m.pesoRolo) > 0 ? ((Number(m.custoRolo) || 0) / m.pesoRolo) * 1000 : 0);
  Object.keys(ref.mat || {}).forEach((id) => {
    const r = ref.mat[id]; const m = (settings.materiais || []).find((x) => x.id === id);
    if (!m) return;
    const nome = m.nome || 'Material';
    if (dif(kg(r), kg(m))) add(`${nome}: ${fmtRs(kg(r))} → ${fmtRs(kg(m))}/kg${pctTxt(kg(r), kg(m))}`, (o, s) => { s.materiais = trocar(s.materiais, (x) => x.id === id, { custoRolo: r.custoRolo, pesoRolo: r.pesoRolo }); });
    if (dif(r.perdaPct, m.perdaPct)) add(`${nome} (perda de material): ${fmtNumBR(r.perdaPct)}% → ${fmtNumBR(m.perdaPct)}%`, (o, s) => { s.materiais = trocar(s.materiais, (x) => x.id === id, { perdaPct: r.perdaPct }); });
  });

  const imp = ref.imp && (settings.impressoras || []).find((p) => p.id === ref.imp.id);
  if (imp) {
    const r = ref.imp; const nome = imp.nome || 'Impressora';
    const dep = (p) => (Number(p.vidaUtilHoras) > 0 ? (Number(p.custo) || 0) / p.vidaUtilHoras : 0);
    if (dif(r.potenciaW, imp.potenciaW)) add(`${nome} (consumo): ${fmtNumBR(r.potenciaW)} W → ${fmtNumBR(imp.potenciaW)} W${pctTxt(r.potenciaW, imp.potenciaW)}`, (o, s) => { s.impressoras = trocar(s.impressoras, (x) => x.id === imp.id, { potenciaW: r.potenciaW }); });
    if (dif(dep(r), dep(imp))) add(`${nome} (desgaste por hora): ${fmtRs(dep(r))} → ${fmtRs(dep(imp))}/h${pctTxt(dep(r), dep(imp))}`, (o, s) => { s.impressoras = trocar(s.impressoras, (x) => x.id === imp.id, { custo: r.custo, vidaUtilHoras: r.vidaUtilHoras }); });
    if (dif(r.manutencaoHora, imp.manutencaoHora)) add(`${nome} (manutenção): ${fmtRs(r.manutencaoHora)} → ${fmtRs(imp.manutencaoHora)}/h${pctTxt(r.manutencaoHora, imp.manutencaoHora)}`, (o, s) => { s.impressoras = trocar(s.impressoras, (x) => x.id === imp.id, { manutencaoHora: r.manutencaoHora }); });
  }

  Object.keys(ref.ferr || {}).forEach((id) => {
    const r = ref.ferr[id]; const f = (settings.ferragens || []).find((x) => x.id === id);
    if (f && dif(r.custo, f.custo)) add(`${f.nome || 'Item'}: ${fmtRs(r.custo)} → ${fmtRs(f.custo)}/un${pctTxt(r.custo, f.custo)}`, (o, s) => { s.ferragens = trocar(s.ferragens, (x) => x.id === id, { custo: r.custo }); });
  });

  if (ref.cx) {
    const c = (settings.caixas || []).find((x) => x.nome === ref.cx.nome);
    if (c && dif(ref.cx.custo, c.custo)) add(`Embalagem ${c.nome}: ${fmtRs(ref.cx.custo)} → ${fmtRs(c.custo)}${pctTxt(ref.cx.custo, c.custo)}`, (o, s) => { s.caixas = trocar(s.caixas, (x) => x.nome === c.nome, { custo: ref.cx.custo }); });
  }

  const sv = (k) => Number(settings[k]) || 0;
  if (dif(g.valorHora, sv('valorHora'))) add(`Valor da sua hora: ${fmtRs(g.valorHora)} → ${fmtRs(sv('valorHora'))}/h${pctTxt(g.valorHora, sv('valorHora'))}`, (o, s) => { s.valorHora = g.valorHora; });
  if (dif(g.tarifaEnergia, sv('tarifaEnergia'))) add(`Tarifa de energia: ${fmtRs(g.tarifaEnergia)} → ${fmtRs(sv('tarifaEnergia'))}/kWh${pctTxt(g.tarifaEnergia, sv('tarifaEnergia'))}`, (o, s) => { s.tarifaEnergia = g.tarifaEnergia; });
  const fixo = (al, pm) => (pm > 0 ? al / pm : 0);
  if (dif(fixo(g.aluguelMensal, g.pecasPorMes), fixo(sv('aluguelMensal'), sv('pecasPorMes')))) add(`Custos fixos por peça: ${fmtRs(fixo(g.aluguelMensal, g.pecasPorMes))} → ${fmtRs(fixo(sv('aluguelMensal'), sv('pecasPorMes')))}`, (o, s) => { s.aluguelMensal = g.aluguelMensal; s.pecasPorMes = g.pecasPorMes; });
  if (dif(g.taxaFalha, sv('taxaFalha'))) add(`Taxa de falha: ${fmtNumBR(g.taxaFalha)}% → ${fmtNumBR(sv('taxaFalha'))}%`, (o, s) => { s.taxaFalha = g.taxaFalha; });
  const dev = (inc, tx) => (inc ? Number(tx) || 0 : 0);
  if (dif(dev(g.incluirDevolucoes, g.taxaDevolucao), dev(settings.incluirDevolucoes, settings.taxaDevolucao))) add(`Devoluções: ${fmtNumBR(dev(g.incluirDevolucoes, g.taxaDevolucao))}% → ${fmtNumBR(dev(settings.incluirDevolucoes, settings.taxaDevolucao))}%`, (o, s) => { s.incluirDevolucoes = !!g.incluirDevolucoes; s.taxaDevolucao = g.taxaDevolucao; });
  if (!calcularCusto(obj, settings).temMargemManual && dif(g.margem, sv('margem'))) add(`Margem de lucro: ${fmtNumBR(g.margem)}% → ${fmtNumBR(sv('margem'))}%`, (o, s) => { s.margem = g.margem; });

  if (ref.p && JSON.stringify(produtoRefDe(obj)) !== JSON.stringify(ref.p)) add('Dados do produto alterados', (o) => { Object.assign(o, JSON.parse(JSON.stringify(ref.p))); });

  const out = [];
  fat.forEach((f) => {
    const o = Object.assign({}, obj); const s = Object.assign({}, settings);
    f.rev(o, s);
    const impacto = precoNovo - calcularCusto(o, s).retailPrice;
    if (Math.abs(impacto) >= REAJUSTE_TOLERANCIA) out.push({ texto: f.texto, impacto });
  });
  out.sort((a, b) => Math.abs(b.impacto) - Math.abs(a.impacto));
  return out.length ? out.slice(0, REAJUSTE_MAX_CAUSAS) : [{ texto: REAJUSTE_SEM_CAUSA, impacto: 0 }];
}

// Tudo o que as telas precisam saber de um produto desatualizado (ou null).
function reajusteDe(obj, settings) {
  const d = precoDesatualizado(obj, settings);
  if (!d) return null;
  const delta = d.novo - d.publicado;
  return {
    id: obj.id, nome: obj.nome || 'Sem nome', publicado: d.publicado, novo: d.novo, delta,
    pct: d.publicado > 0 ? (delta / d.publicado) * 100 : null,
    causas: causasReajuste(obj, settings, d.novo),
  };
}
// Produtos que precisam de reajuste, do que mais variou para o que menos variou.
function listaReajustes() {
  if (!state || !state.settings) return [];
  const chave = (r) => (r.pct == null ? Infinity : Math.abs(r.pct));
  return (state.objetos || []).map((o) => reajusteDe(o, state.settings)).filter(Boolean)
    .sort((a, b) => (chave(b) - chave(a)) || (Math.abs(b.delta) - Math.abs(a.delta)) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
function contarReajustes() {
  if (!state || !state.settings) return 0;
  return (state.objetos || []).filter((o) => precoDesatualizado(o, state.settings)).length;
}

// Tempo de impressão é editado como horas + minutos (igual ao fatiador), mas
// guardado como horas decimais.
function decimalHorasToHM(dec) {
  const totalMin = Math.round((Number(dec) || 0) * 60);
  return { h: Math.floor(totalMin / 60), m: totalMin % 60 };
}
function hmToDecimalHoras(h, m) {
  return (pnum(h) || 0) + (pnum(m) || 0) / 60;
}
function fmtHorasMin(dec) {
  const { h, m } = decimalHorasToHM(dec);
  if (h === 0 && m === 0) return '0h';
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}min`;
  return `${h}h${m}min`;
}

function escapeAttr(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ============================================================
// Configuração local (ponteiro da pasta, licença)
// ============================================================
function nomePastaLocal() {
  // Identificador ESTÁVEL (PRODUTO.idDados), independente do nome exibido; acentos normalizados.
  // (O texto 'Kmada' abaixo NÃO é nome exibido: é o id de dados de quem já usa o programa; só vale se produto.js não tiver idDados.)
  const base = String(PRODUTO.idDados || 'Kmada').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return base.replace(/[^A-Za-z0-9_-]+/g, '') || 'Kmada';
}

async function carregarLocalCfg() {
  let base = null;
  try { base = await Neutralino.os.getPath('data'); } catch (e) { base = null; }
  localDir = (base || '.') + '/' + nomePastaLocal();
  try { await Neutralino.filesystem.createDirectory(localDir); } catch (e) { /* já existe */ }
  localCfg = {};
  try {
    localCfg = JSON.parse(String(await Neutralino.filesystem.readFile(localDir + '/config-local.json')).replace(/^\uFEFF/, '')) || {};
  } catch (e) {
    try { localCfg = JSON.parse(await Neutralino.storage.getData('kmada_cfg')) || {}; } catch (e2) { localCfg = {}; }
  }
}

async function salvarLocalCfg() {
  const txt = JSON.stringify(localCfg);
  try { await Neutralino.filesystem.writeFile(localDir + '/config-local.json', txt); } catch (e) { console.error('Falha ao gravar config local', e); }
  try { await Neutralino.storage.setData('kmada_cfg', txt); } catch (e) { /* reserva opcional */ }
}

// ============================================================
// Persistência (dados.json na pasta de dados)
// ============================================================
let saveTimer = null;
let dadosVieramDoDisco = false; // false = não achou dados.json (primeira vez ou pasta nova)
let bloquearSalvar = false;     // pasta personalizada sem dados / arquivo danificado: não grava nada
let salvando = Promise.resolve();

let falhaSalvar = false;       // última gravação falhou

function atualizarIndicador(texto, aviso) {
  const ind = document.getElementById('save-indicator');
  if (ind) {
    ind.textContent = texto;
    ind.classList.toggle('saving', !!aviso);
  }
  atualizarFaixaAviso();
}

// Problemas de configuração que deixam o preço errado (divisores zerados etc.).
function problemasConfig(settings) {
  const p = [];
  (settings.materiais || []).forEach((m) => { if (!(Number(m.pesoRolo) > 0)) p.push(`Preencha o peso do rolo de “${m.nome || 'material'}” (Configurações → 1. Materiais).`); });
  (settings.impressoras || []).forEach((i) => { if (!(Number(i.vidaUtilHoras) > 0)) p.push(`Preencha a vida útil (em horas) da impressora “${i.nome || 'impressora'}” (Configurações → 4. Impressoras).`); });
  if (Number(settings.aluguelMensal) > 0 && !(Number(settings.pecasPorMes) > 0)) p.push('Você informou custos fixos mensais, mas não “Peças produzidas por mês”: os custos fixos não estão entrando nos preços.');
  return p;
}

// Faixa vermelha no topo: só aparece quando algo importante precisa de atenção.
function atualizarFaixaAviso() {
  const el = document.getElementById('faixa-aviso');
  if (!el) return;
  const msgs = [];
  if (bloquearSalvar) msgs.push('<strong>' + marcaIcone('aviso') + 'Seus dados NÃO estão sendo salvos.</strong> A pasta de dados não foi encontrada ou o arquivo estava danificado. Vá em Configurações → Pasta dos dados e escolha a pasta certa (ou restaure um backup).');
  else if (falhaSalvar) msgs.push('<strong>' + marcaIcone('aviso') + 'Não foi possível salvar.</strong> O programa vai tentar de novo; se persistir, confira se a pasta de dados está acessível e faça um backup (Configurações → Backups).');
  if (state && state.settings) problemasConfig(state.settings).forEach((t) => msgs.push(marcaIcone('aviso') + escapeHtml(t)));
  el.hidden = !msgs.length;
  el.innerHTML = msgs.map((m) => `<div>${m}</div>`).join('');
}

// Marca em vermelho os campos obrigatórios (divisores) que estão zerados ou vazios.
function marcarObrigatorios(root) {
  (root || document).querySelectorAll('input[data-f="pesoRolo"], input[data-f="vidaUtilHoras"]').forEach((i) => {
    const ruim = !(pnum(i.value) > 0);
    i.classList.toggle('campo-invalido', ruim);
    if (ruim) i.title = 'Obrigatório: informe um valor maior que zero.'; else i.removeAttribute('title');
  });
}

function scheduleSave() {
  // Somente leitura (assinatura vencida/cancelada/Demo encerrado): nada é gravado em dados.json — nem preferências de tela (lista/quadro). Backup e exportação gravam por conta própria.
  if (typeof leituraAtiva === 'function' && leituraAtiva()) return;
  if (bloquearSalvar) { atualizarIndicador('Pasta de dados não encontrada — não está salvando', true); return; }
  atualizarIndicador('Salvando…', true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { salvarAgora(); }, 400);
}

// Grava já (usado também antes de fechar, exportar e fazer backup).
function salvarAgora() {
  clearTimeout(saveTimer);
  if (typeof leituraAtiva === 'function' && leituraAtiva()) return salvando;      // somente leitura: nada para gravar (backup e exportação continuam funcionando)
  salvando = salvando.then(async () => {
    if (!state || bloquearSalvar || !dadosFilePath) return false;
    let ok = true;
    try {
      state.salvoEm = new Date().toISOString();
      await Neutralino.filesystem.writeFile(dadosFilePath, JSON.stringify(state));
    } catch (e) {
      ok = false;
      console.error('Erro ao salvar dados', e);
      setTimeout(scheduleSave, 5000);
    }
    falhaSalvar = !ok;
    atualizarIndicador(ok ? 'Tudo salvo' : 'Não salvou — tentando de novo…', !ok);
    if (ok && typeof backupDiarioSeNecessario === 'function') backupDiarioSeNecessario();
    if (ok && typeof nuvemAgendar === 'function') nuvemAgendar();     // sincronização na nuvem (Premium): junta as gravações e sincroniza em seguida
    return ok;
  });
  return salvando;
}

async function getCustomFolder() {
  const v = localCfg.pastaDados;
  return v && String(v).trim() ? String(v).trim() : null;
}

async function setCustomFolder(path) {
  if (path) localCfg.pastaDados = path; else delete localCfg.pastaDados;
  await salvarLocalCfg();
}

async function resolveDataFolder() {
  backupDiaFeito = null;   // pasta nova: o backup diário volta a ser conferido nela
  const custom = await getCustomFolder();
  dataFolderPath = (custom || (localDir + '/dados')).replace(/[\\/]+$/, '');
  dadosFilePath = dataFolderPath + '/dados.json';
  imagesDir = dataFolderPath + '/imagens';
  for (const d of [dataFolderPath, imagesDir]) {
    try { await Neutralino.filesystem.createDirectory(d); } catch (e) { /* pasta já existe — ok */ }
  }
  try { if (typeof licencaMarcasPastaDados === 'function') await licencaMarcasPastaDados(); } catch (e) { /* marca extra de uso (licença), opcional */ }
}

// ---- Avisos de pasta errada ------------------------------------------------
async function pastaTemArquivo(pasta, nome) {
  try { await Neutralino.filesystem.readFile(pasta.replace(/[\\/]+$/, '') + '/' + nome); return true; } catch (e) { return false; }
}
async function listarPasta(pasta) {
  try {
    const r = await Neutralino.filesystem.readDirectory(pasta);
    const arr = Array.isArray(r) ? r : ((r && r.entries) || []);
    return arr.filter((x) => x.entry !== '.' && x.entry !== '..');
  } catch (e) { return null; }
}

// Lê dados.json. Retorna { estado: 'ok'|'ausente'|'danificado', dados }
async function lerArquivoDados(caminho) {
  let raw;
  try { raw = await Neutralino.filesystem.readFile(caminho); } catch (e) { return { estado: 'ausente' }; }
  try {
    const dados = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
    if (dados && typeof dados === 'object' && dados.settings) return { estado: 'ok', dados };
    return { estado: 'danificado' };
  } catch (e) { return { estado: 'danificado' }; }
}

async function carregarDadosDoDisco() {
  const r = await lerArquivoDados(dadosFilePath);
  dadosVieramDoDisco = r.estado === 'ok';
  if (r.estado === 'danificado') {
    // Nunca sobrescreve um arquivo que existe mas não foi lido: tenta o backup mais recente.
    bloquearSalvar = true;
    state = garantirEstado(defaultState());
    state.onboarding.concluido = true; // não mostra onboarding por cima do aviso
    return 'danificado';
  }
  state = garantirEstado(r.estado === 'ok' ? r.dados : defaultState());
  return r.estado;
}

async function tratarArquivoDanificado() {
  let lista = [];
  try { lista = (await listarBackups()).filter((b) => b.tipo === 'auto' || b.tipo === 'manual'); } catch (e) { lista = []; }
  const ultimo = lista[0];
  if (ultimo && (await kmConfirm(`O arquivo de dados está danificado e não pôde ser lido.\n\nRestaurar o backup mais recente (${ultimo.rotulo})?\n\nOK = restaurar esse backup.\nCancelar = não gravar nada por enquanto (o arquivo atual fica intacto).`))) {
    const r = await lerArquivoDados(ultimo.caminho);
    if (r.estado === 'ok') {
      state = garantirEstado(r.dados);
      bloquearSalvar = false;
      scheduleSave();
      return true;
    }
    alert('Este backup também não pôde ser lido.');
  }
  atualizarIndicador('Arquivo de dados danificado — não está salvando', true);
  return false;
}

// ---- Pasta de dados: UI ----
async function updateStoragePathUI() {
  const disp = document.getElementById('storage-path-display');
  const btnPadrao = document.getElementById('btn-pasta-padrao');
  if (disp) disp.textContent = (dataFolderPath || '—').replace(/\//g, '\\');
  if (btnPadrao) btnPadrao.hidden = !(await getCustomFolder());
}

async function copiarImagens(origem, destino) {
  const lista = await listarPasta(origem);
  if (!lista) return 0;
  let n = 0;
  for (const e of lista) {
    if (e.type && e.type !== 'FILE') continue;
    try {
      const buf = await Neutralino.filesystem.readBinaryFile(origem + '/' + e.entry);
      await Neutralino.filesystem.writeBinaryFile(destino + '/' + e.entry, buf);
      n++;
    } catch (err) { console.error('Falha ao copiar imagem', e.entry, err); }
  }
  return n;
}

function renderTudo() {
  if (reajusteMigrou) { reajusteMigrou = false; scheduleSave(); } // produtos antigos ganharam o preço publicado de referência
  atualizarFaixaAviso();
  renderConfigForm();
  renderObjetosGrid();
  if (typeof gestaoAtualizar === 'function') gestaoAtualizar();
  atualizarMarca();
}

document.getElementById('btn-escolher-pasta').addEventListener('click', async () => {
  if (!guardaEdicao()) return;        // trocar a pasta dos dados mexe nos dados: bloqueado em somente leitura
  try {
    try { await Neutralino.window.focus(); } catch (e) { /* ignora */ }
    const folder = await Neutralino.os.showFolderDialog('Escolher a pasta dos dados');
    if (!folder) return;
    const pasta = folder.replace(/[\\/]+$/, '');
    if (normPasta(pasta) === normPasta(dataFolderPath)) { alert('Esta já é a pasta em uso.'); return; }

    const ex = await lerArquivoDados(pasta + '/dados.json');
    if (ex.estado === 'danificado') {
      alert('Esta pasta tem um arquivo dados.json que não pôde ser lido. Escolha outra pasta ou restaure um backup.');
      return;
    }
    if (ex.estado === 'ausente') {
      const itens = await listarPasta(pasta);
      if (itens && itens.length > 0 && !(await kmConfirm('Esta pasta já tem outros arquivos e não tem dados do programa.\n\nRecomendamos uma pasta só para o programa (ex.: Documentos\\' + nomePastaLocal() + ').\n\nUsar esta pasta mesmo assim?'))) return;
    }

    if (ex.estado === 'ok') {
      if (!(await kmConfirm('Encontramos dados do programa nesta pasta. Carregar esses dados agora? (os dados que estão na tela serão substituídos pelos da pasta)'))) return;
    } else if (!(await kmConfirm('Esta pasta ainda não tem dados salvos. Vamos copiar os dados atuais (e as fotos) para lá. Continuar?'))) return;

    await salvarAgora();
    const antigaImagens = imagesDir;
    await setCustomFolder(pasta);
    await resolveDataFolder();
    bloquearSalvar = false;
    if (ex.estado === 'ok') {
      state = garantirEstado(ex.dados);
    } else {
      await copiarImagens(antigaImagens, imagesDir);
      await Neutralino.filesystem.writeFile(dadosFilePath, JSON.stringify(state));
    }
    await updateStoragePathUI();
    renderTudo();
    renderBackupLista();
    alert('Pasta dos dados atualizada.');
  } catch (e) {
    console.error('Falha ao escolher pasta', e);
    alert('Não foi possível abrir o seletor de pasta. Se uma janela de seleção apareceu escondida atrás do programa, tente alternar de janela (Alt+Tab) para encontrá-la.');
  }
});

function normPasta(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }

document.getElementById('btn-pasta-padrao').addEventListener('click', async () => {
  if (!guardaEdicao()) return;
  if (!(await kmConfirm('Voltar a salvar os dados na pasta padrão deste computador?'))) return;
  await salvarAgora();
  await setCustomFolder(null);
  await resolveDataFolder();
  bloquearSalvar = false;
  const r = await carregarDadosDoDisco();
  if (r === 'danificado') await tratarArquivoDanificado();
  await updateStoragePathUI();
  renderTudo();
  renderBackupLista();
});

document.getElementById('btn-recarregar-dados').addEventListener('click', async () => {
  const r = await carregarDadosDoDisco();
  if (r === 'danificado') await tratarArquivoDanificado();
  else bloquearSalvar = false;
  renderTudo();
  renderBackupLista();
  alert('Dados recarregados da pasta atual.');
});

document.getElementById('btn-abrir-pasta-dados').addEventListener('click', async () => {
  if (!(await orcAbrirArquivo(dataFolderPath))) alert('Pasta dos dados:\n' + dataFolderPath.replace(/\//g, '\\'));
});

// ============================================================
// Fotos e logo
// ============================================================
// Reduz uma imagem para no máx. `max` px. Retorna ArrayBuffer ou null.
async function reduzirImagem(file, max, tipo, qualidade) {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    URL.revokeObjectURL(url);
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = cv.getContext('2d');
    if (tipo === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((res) => cv.toBlob(res, tipo, qualidade));
    return blob ? await blob.arrayBuffer() : null;
  } catch (e) {
    console.error('Falha ao reduzir imagem', e);
    return null;
  }
}

function mimeFromExt(ext) {
  const map = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };
  return map[(ext || '').toLowerCase()] || 'image/png';
}

function bufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(binary);
}

async function readImageAsDataUrl(filename, baseDir) {
  const dir = baseDir || imagesDir;
  if (!filename || !dir) return null;
  try {
    const buf = await Neutralino.filesystem.readBinaryFile(dir + '/' + filename);
    return `data:${mimeFromExt(filename.split('.').pop())};base64,${bufferToBase64(buf)}`;
  } catch (e) {
    console.error('Falha ao ler imagem', e);
    return null;
  }
}

// ============================================================
// Navegação
// ============================================================
function irParaView(view) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  const c = document.querySelector('.content'); if (c) c.scrollTop = 0;
  if (view === 'gestao' && typeof renderGestao === 'function') renderGestao();
  if (view === 'ajuda') renderAjuda();
  if (view === 'config') { renderSobre(); renderBackupLista(); }
}

function setupNav() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => irParaView(btn.dataset.view));
  });
  document.getElementById('config-index').addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto]'); if (!b) return;
    const el = document.getElementById(b.dataset.goto);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ============================================================
// Configurações — render & wiring
// ============================================================
function renderAllObjetosGrids() {
  renderObjetosGrid();
  if (typeof gestaoAtualizar === 'function') gestaoAtualizar();
  if (typeof renderAjudaExemplo === 'function' && document.getElementById('view-ajuda').classList.contains('active')) renderAjudaExemplo();
}

// Campos simples de state.settings ligados uma única vez; renderConfigForm só preenche valores.
const CONFIG_CAMPOS = [
  ['cfg-valorHora', 'valorHora', 'num'], ['cfg-tarifaEnergia', 'tarifaEnergia', 'num'],
  ['cfg-aluguelMensal', 'aluguelMensal', 'num'], ['cfg-pecasPorMes', 'pecasPorMes', 'int'],
  ['cfg-taxaFalha', 'taxaFalha', 'num'], ['cfg-incluirDevolucoes', 'incluirDevolucoes', 'chk'],
  ['cfg-taxaDevolucao', 'taxaDevolucao', 'num'], ['cfg-margem', 'margem', 'num'],
  ['cfg-impostoVendas', 'impostoVendas', 'num'], ['cfg-impostoPorDentro', 'impostoPorDentro', 'chk'],
  ['cfg-impostoRenda', 'impostoRenda', 'num'],
];

// Dados do negócio (state.orcamentoConfig)
const NEGOCIO_CAMPOS = [
  ['neg-nome', 'empresa', 'txt'], ['neg-tel', 'telefone', 'txt'], ['neg-email', 'email', 'txt'],
  ['neg-insta', 'instagram', 'txt'], ['neg-cidade', 'cidade', 'txt'],
  ['neg-pixchave', 'pixChave', 'txt'], ['neg-pixnome', 'pixNome', 'txt'], ['neg-pixcidade', 'pixCidade', 'txt'],
  ['neg-pixvalor', 'pixValor', 'sel'], ['neg-whats', 'whatsapp', 'tel'], ['neg-termos', 'termos', 'txt'],
  ['neg-validade', 'validadeDias', 'int1'], ['neg-entrada', 'entradaPadrao', 'pct'], ['neg-pagamento', 'pagamentoPadrao', 'txt'],
  ['neg-obs', 'obsPadrao', 'txt'], ['neg-impr', 'impressorasAtivas', 'int1'], ['neg-horasdia', 'horasPorDia', 'h24'],
  ['neg-rodape-marca', 'marcaPdfPremium', 'chk'],
];

function lerCampo(el, tipo, atual) {
  if (tipo === 'chk') return el.checked;
  const v = el.value;
  switch (tipo) {
    case 'num': { const n = pnum(v); return isNaN(n) ? 0 : n; }
    case 'int': { const n = pnum(v); return isNaN(n) ? 0 : Math.round(n); }
    case 'int1': { const n = Math.round(pnum(v)); return isNaN(n) ? (atual || 1) : Math.max(1, n); }
    case 'h24': { const n = Math.round(pnum(v)); return isNaN(n) ? (atual || 8) : Math.min(24, Math.max(1, n)); }
    case 'pct': { const n = pnum(v); return isNaN(n) ? 0 : Math.min(100, Math.max(0, n)); }
    case 'tel': return v.replace(/\D/g, '');
    default: return v.trim();
  }
}

function bindConfigFields() {
  CONFIG_CAMPOS.forEach(([id, path, tipo]) => {
    const el = document.getElementById(id);
    el.addEventListener(tipo === 'chk' ? 'change' : 'input', () => {
      if (!guardaEdicao()) { renderConfigForm(); return; }
      let v = lerCampo(el, tipo);
      if (typeof v === 'number') {
        v = Math.max(0, v);
        if (path === 'impostoVendas') v = Math.min(IMPOSTO_MAX, v);
        if (['taxaFalha', 'taxaDevolucao', 'impostoRenda'].includes(path)) v = Math.min(100, v);
      }
      state.settings[path] = v;
      scheduleSave();
      renderAllObjetosGrids();
    });
  });
  NEGOCIO_CAMPOS.forEach(([id, path, tipo]) => {
    const el = document.getElementById(id);
    const ev = (tipo === 'chk' || tipo === 'sel') ? 'change' : 'input';
    el.addEventListener(ev, () => {
      if (!guardaEdicao()) { renderConfigForm(); return; }
      const c = state.orcamentoConfig;
      c[path] = lerCampo(el, tipo, c[path]);
      if (path === 'empresa') atualizarMarca();
      scheduleSave();
    });
    if (id === 'neg-pixchave') {
      const mostra = () => {
        const av = document.getElementById('neg-pixchave-aviso');
        const r = pixClassificaChave(el.value);
        av.textContent = r.vazio ? 'Se a chave for o seu celular, digite com +55 e DDD: +5511988887777.' : r.aviso;
        av.classList.toggle('ok', !r.vazio && r.ok);
        el.classList.toggle('campo-invalido', !r.vazio && !r.ok);
      };
      el.addEventListener('input', mostra);
      el.addEventListener('blur', () => {
        const r = pixClassificaChave(el.value);
        if (r.ok && !r.vazio && r.tipo === 'telefone' && el.value !== r.chave) { el.value = r.chave; state.orcamentoConfig.pixChave = r.chave; scheduleSave(); }
        mostra();
      });
      el._mostraPix = mostra;
    }
    // campos numéricos só normalizam o texto ao sair, para não atrapalhar a digitação
    if (['int1', 'h24', 'pct', 'tel'].includes(tipo)) el.addEventListener('blur', () => { el.value = state.orcamentoConfig[path]; });
  });
}

// "Feito com Kmada" no PDF: nos planos Demo e Básico (e com o plano vencido) é obrigatório: o interruptor fica ligado e travado, com a explicação.
// No Premium o aluno escolhe (padrão: desligado; o valor fica em orcamentoConfig.marcaPdfPremium, que o PDF só lê quando o plano é Premium em dia).
function atualizarControleMarcaPdf() {
  const el = document.getElementById('neg-rodape-marca'); const info = document.getElementById('neg-rodape-marca-info');
  if (!el || !state || !state.orcamentoConfig) return;
  const forcada = typeof planoMarcaPdfObrigatoria === 'function' ? planoMarcaPdfObrigatoria() : false;
  if (forcada) { el.checked = true; el.disabled = true; el.removeAttribute('data-leitura-off'); }
  else { el.checked = state.orcamentoConfig.marcaPdfPremium === true; if (!leituraAtiva()) el.disabled = false; }
  if (info) info.textContent = forcada
    ? `Disponível no plano Premium. Nos planos Demo e Básico o PDF do orçamento sempre leva “Feito com ${PRODUTO.nome}” e o logo K, pequenos, no rodapé.`
    : 'Plano Premium: você escolhe. Desligado, o PDF sai só com a marca do seu negócio.';
}

function renderConfigForm() {
  CONFIG_CAMPOS.forEach(([id, path, tipo]) => {
    const el = document.getElementById(id);
    if (tipo === 'chk') el.checked = !!state.settings[path]; else el.value = state.settings[path];
  });
  NEGOCIO_CAMPOS.forEach(([id, path, tipo]) => {
    const el = document.getElementById(id);
    const v = state.orcamentoConfig[path];
    if (tipo === 'chk') el.checked = path === 'marcaPdfPremium' ? v === true : v !== false; else el.value = v == null ? '' : v;
  });
  atualizarControleMarcaPdf();
  const pk = document.getElementById('neg-pixchave');
  if (pk && pk._mostraPix) pk._mostraPix();
  renderLogoNegocio();
  renderMateriaisList();
  renderImpressorasList();
  renderCaixasList();
  renderFerragensList();
  if (typeof renderConfigGestao === 'function') renderConfigGestao();
}

// ============================================================
// Reordenar catálogos arrastando pela alcinha (⠿)
// ============================================================
let dragReorderState = null; // { list, fromIdx } | null

function attachDragReorder(row, handle, list, idx, rerenderFn, afterReorder) {
  handle.setAttribute('draggable', 'true');
  handle.addEventListener('dragstart', (e) => {
    if (!podeEditar()) { e.preventDefault(); return; }      // somente leitura: não reordena
    dragReorderState = { list, fromIdx: idx };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
    row.classList.add('dragging');
  });
  handle.addEventListener('dragend', () => {
    row.classList.remove('dragging');
    if (row.parentElement) {
      row.parentElement.querySelectorAll('.drag-over-top, .drag-over-bottom').forEach((r) => {
        r.classList.remove('drag-over-top', 'drag-over-bottom');
      });
    }
    dragReorderState = null;
  });
  row.addEventListener('dragover', (e) => {
    if (!dragReorderState || dragReorderState.list !== list) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = row.getBoundingClientRect();
    const before = (e.clientY - rect.top) < rect.height / 2;
    row.classList.toggle('drag-over-top', before);
    row.classList.toggle('drag-over-bottom', !before);
  });
  row.addEventListener('dragleave', () => {
    row.classList.remove('drag-over-top', 'drag-over-bottom');
  });
  row.addEventListener('drop', (e) => {
    if (!dragReorderState || dragReorderState.list !== list) return;
    e.preventDefault();
    row.classList.remove('drag-over-top', 'drag-over-bottom');
    const fromIdx = dragReorderState.fromIdx;
    const rect = row.getBoundingClientRect();
    const before = (e.clientY - rect.top) < rect.height / 2;
    let toIdx = idx + (before ? 0 : 1);
    dragReorderState = null;
    if (fromIdx === toIdx || fromIdx + 1 === toIdx) return;
    const [moved] = list.splice(fromIdx, 1);
    if (toIdx > fromIdx) toIdx -= 1;
    list.splice(toIdx, 0, moved);
    rerenderFn();
    if (afterReorder) afterReorder();
  });
}

function renderMateriaisList() {
  const container = document.getElementById('materiais-list');
  container.innerHTML = '';
  state.settings.materiais.forEach((mat, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row material-row';
    row.innerHTML = `
      <button type="button" class="drag-handle" title="Arrastar para reordenar">⠿</button>
      <div><label>Nome do material e cor <small>(ex.: PLA Vermelho)</small></label><div class="nome-cor"><input type="text" data-f="nome" value="${escapeAttr(mat.nome)}" /><input type="color" data-f="cor" value="${corHexValida(mat.cor) ? mat.cor : '#cccccc'}" title="Cor do filamento (opcional)" aria-label="Cor do filamento" /></div></div>
      <div><label>Preço do rolo (R$) ${idx === 0 ? Q('rolo') : ''}</label><input type="text" inputmode="decimal" data-num step="0.01" data-f="custoRolo" value="${nv(mat.custoRolo)}" /></div>
      <div><label>Peso do rolo (g)</label><input type="text" inputmode="decimal" data-num step="1" data-f="pesoRolo" value="${nv(mat.pesoRolo)}" /></div>
      <div><label>Perda (%) ${idx === 0 ? Q('perda') : ''}</label><input type="text" inputmode="decimal" data-num step="0.1" min="0" data-f="perdaPct" value="${nv(mat.perdaPct || 0)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover material">✕</button>
    `;
    row.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.f;
        mat[field] = field === 'nome' ? input.value : field === 'cor' ? input.value : (pnum(input.value) || 0);
        marcarObrigatorios(row);
        scheduleSave();
        renderAllObjetosGrids();
        refreshObjMaterialOptions();
      });
    });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      if (state.settings.materiais.length <= 1) {
        alert('É preciso manter ao menos um material.');
        return;
      }
      const removidoId = mat.id;
      state.settings.materiais.splice(idx, 1);
      const novoPrimeiroId = state.settings.materiais[0].id;
      // Produtos que usavam o material removido passam a usar o primeiro da lista.
      state.objetos.forEach((o) => {
        if (o.materialId === removidoId) o.materialId = novoPrimeiroId;
        (o.materiaisExtras || []).forEach((ex) => { if (ex.materialId === removidoId) ex.materialId = novoPrimeiroId; });
      });
      renderMateriaisList();
      scheduleSave();
      renderAllObjetosGrids();
    });
    attachDragReorder(row, row.querySelector('.drag-handle'), state.settings.materiais, idx, renderMateriaisList, () => {
      scheduleSave();
      renderAllObjetosGrids();
      refreshObjMaterialOptions();
    });
    container.appendChild(row);
    marcarObrigatorios(row);
  });
}

function renderImpressorasList() {
  const container = document.getElementById('impressoras-list');
  container.innerHTML = '';
  state.settings.impressoras.forEach((imp, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row impressora-row';
    row.innerHTML = `
      <button type="button" class="drag-handle" title="Arrastar para reordenar">⠿</button>
      <div><label>Modelo / nome</label><input type="text" data-f="nome" value="${escapeAttr(imp.nome)}" /></div>
      <div><label>Preço (R$) ${idx === 0 ? Q('impressora_preco') : ''}</label><input type="text" inputmode="decimal" data-num step="0.01" data-f="custo" value="${nv(imp.custo)}" /></div>
      <div><label>Vida útil (h) ${idx === 0 ? Q('impressora_vida') : ''}</label><input type="text" inputmode="decimal" data-num step="1" data-f="vidaUtilHoras" value="${nv(imp.vidaUtilHoras)}" /></div>
      <div><label>Consumo (W) ${idx === 0 ? Q('impressora_w') : ''}</label><input type="text" inputmode="decimal" data-num step="1" data-f="potenciaW" value="${nv(imp.potenciaW)}" /></div>
      <div><label>Manutenção (R$/h) ${idx === 0 ? Q('manutencao') : ''}</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="manutencaoHora" value="${nv(imp.manutencaoHora || 0)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover impressora">✕</button>
    `;
    row.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.f;
        imp[field] = field === 'nome' ? input.value : (pnum(input.value) || 0);
        marcarObrigatorios(row);
        scheduleSave();
        renderAllObjetosGrids();
        refreshObjImpressoraOptions();
      });
    });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      if (state.settings.impressoras.length <= 1) {
        alert('É preciso manter ao menos uma impressora.');
        return;
      }
      state.settings.impressoras.splice(idx, 1);
      renderImpressorasList();
      scheduleSave();
      renderAllObjetosGrids();
    });
    attachDragReorder(row, row.querySelector('.drag-handle'), state.settings.impressoras, idx, renderImpressorasList, () => {
      scheduleSave();
      renderAllObjetosGrids();
      refreshObjImpressoraOptions();
    });
    container.appendChild(row);
    marcarObrigatorios(row);
  });
}

function renderCaixasList() {
  const container = document.getElementById('caixas-list');
  container.innerHTML = '';
  state.settings.caixas.forEach((caixa, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row caixa-row';
    row.innerHTML = `
      <button type="button" class="drag-handle" title="Arrastar para reordenar">⠿</button>
      <div><label>Nome</label><input type="text" data-f="nome" value="${escapeAttr(caixa.nome)}" /></div>
      <div><label>Custo (R$)</label><input type="text" inputmode="decimal" data-num step="0.01" data-f="custo" value="${nv(caixa.custo)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover tamanho de caixa">✕</button>
    `;
    row.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.f;
        const antigo = caixa.nome;
        caixa[field] = field === 'nome' ? input.value : (pnum(input.value) || 0);
        // produtos ligam à caixa pelo nome: acompanha a renomeação
        if (field === 'nome') state.objetos.forEach((o) => { if (o.caixaNome === antigo) o.caixaNome = caixa.nome; });
        scheduleSave();
        renderAllObjetosGrids();
        refreshObjCaixaOptions();
      });
    });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      if (state.settings.caixas.length <= 1) {
        alert('É preciso manter ao menos um tamanho de caixa.');
        return;
      }
      state.settings.caixas.splice(idx, 1);
      renderCaixasList();
      scheduleSave();
      renderAllObjetosGrids();
    });
    attachDragReorder(row, row.querySelector('.drag-handle'), state.settings.caixas, idx, renderCaixasList, () => {
      scheduleSave();
      renderAllObjetosGrids();
      refreshObjCaixaOptions();
    });
    container.appendChild(row);
  });
}

// Catálogo de parafusos, ímãs e afins. Pode ficar vazio.
function renderFerragensList() {
  const container = document.getElementById('ferragens-list');
  if (!container) return;
  container.innerHTML = '';
  const lista = state.settings.ferragens || [];
  if (lista.length === 0) {
    container.innerHTML = '<p class="hint">Nenhum item cadastrado ainda. Clique em “+ Adicionar item” para começar.</p>';
    return;
  }
  lista.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row ferragem-row';
    row.innerHTML = `
      <button type="button" class="drag-handle" title="Arrastar para reordenar">⠿</button>
      <div><label>Nome</label><input type="text" data-f="nome" value="${escapeAttr(item.nome)}" /></div>
      <div><label>Custo unitário (R$)</label><input type="text" inputmode="decimal" data-num step="0.01" data-f="custo" value="${nv(item.custo)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover item">✕</button>
    `;
    row.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.f;
        item[field] = field === 'nome' ? input.value : (pnum(input.value) || 0);
        scheduleSave();
        renderAllObjetosGrids();
        renderObjFerragensList();
      });
    });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      const removidoId = item.id;
      state.settings.ferragens.splice(idx, 1);
      // Remove só o item usado (não o produto) de quem referenciava essa ferragem.
      state.objetos.forEach((o) => {
        if (Array.isArray(o.ferragens)) o.ferragens = o.ferragens.filter((f) => f.ferragemId !== removidoId);
      });
      renderFerragensList();
      scheduleSave();
      renderAllObjetosGrids();
      renderObjFerragensList();
    });
    attachDragReorder(row, row.querySelector('.drag-handle'), state.settings.ferragens, idx, renderFerragensList, () => {
      scheduleSave();
      renderAllObjetosGrids();
      renderObjFerragensList();
    });
    container.appendChild(row);
  });
}

document.getElementById('btn-add-material').addEventListener('click', () => {
  state.settings.materiais.push({ id: 'mat_' + Date.now(), nome: 'Novo material', custoRolo: 110.0, pesoRolo: 1000, perdaPct: 0 });
  renderMateriaisList();
  refreshObjMaterialOptions();
  scheduleSave();
});

document.getElementById('btn-add-impressora').addEventListener('click', () => {
  state.settings.impressoras.push({ id: 'imp_' + Date.now(), nome: 'Nova impressora', custo: 2500, vidaUtilHoras: 5000, potenciaW: 250, manutencaoHora: 0 });
  renderImpressorasList();
  refreshObjImpressoraOptions();
  scheduleSave();
});

document.getElementById('btn-add-caixa').addEventListener('click', () => {
  state.settings.caixas.push({ nome: 'Nova caixa', custo: 0 });
  renderCaixasList();
  refreshObjCaixaOptions();
  scheduleSave();
});

document.getElementById('btn-add-ferragem').addEventListener('click', () => {
  state.settings.ferragens.push({ id: 'ferr_' + Date.now(), nome: 'Novo item', custo: 0 });
  renderFerragensList();
  renderObjFerragensList();
  scheduleSave();
});

// ---- Logo do negócio ----
async function renderLogoNegocio() {
  const prev = document.getElementById('neg-logo-preview');
  const rem = document.getElementById('btn-neg-logo-remover');
  const f = state.orcamentoConfig.logo;
  if (f) {
    const url = await readImageAsDataUrl(f, imagesDir);
    prev.innerHTML = url ? `<img src="${url}" alt="Logo" />` : '<span>Sem logo</span>';
    rem.hidden = !url;
  } else { prev.innerHTML = '<span>Sem logo</span>'; rem.hidden = true; }
}

// Confere se o arquivo é mesmo uma imagem que o programa consegue abrir.
async function arquivoEhImagem(file) {
  try {
    const url = URL.createObjectURL(file);
    const ok = await new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = url; });
    URL.revokeObjectURL(url);
    return ok;
  } catch (e) { return false; }
}

async function salvarLogoDoArquivo(file) {
  if (!guardaEdicao()) throw new Error('somente-leitura');
  if (!(await arquivoEhImagem(file))) throw new Error('arquivo-nao-e-imagem');
  let buffer = await file.arrayBuffer();
  const ext0 = (file.name.split('.').pop() || '').toLowerCase();
  let ext = /^(png|jpg|jpeg|webp)$/.test(ext0) ? (ext0 === 'jpeg' ? 'jpg' : ext0) : 'png';
  if (buffer.byteLength > 600 * 1024 || ext === 'webp') {
    const tipo = ext === 'jpg' ? 'image/jpeg' : 'image/png';
    const red = await reduzirImagem(file, 800, tipo, 0.9);
    if (red) { buffer = red; ext = ext === 'jpg' ? 'jpg' : 'png'; }
  }
  const nome = `logo_${Date.now()}.${ext}`;
  await Neutralino.filesystem.writeBinaryFile(imagesDir + '/' + nome, buffer);
  await Neutralino.filesystem.getStats(imagesDir + '/' + nome);
  const antigo = state.orcamentoConfig.logo;
  state.orcamentoConfig.logo = nome;
  if (antigo && antigo !== nome) { try { await Neutralino.filesystem.remove(imagesDir + '/' + antigo); } catch (e) { /* ignora */ } }
  scheduleSave();
  atualizarMarca();
  return nome;
}

document.getElementById('btn-neg-logo').addEventListener('click', () => document.getElementById('neg-logo-input').click());
document.getElementById('neg-logo-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { await salvarLogoDoArquivo(file); await renderLogoNegocio(); }
  catch (err) { if (err && err.message === 'somente-leitura') return; console.error(err); alert(err && err.message === 'arquivo-nao-e-imagem' ? 'Este arquivo não é uma imagem válida. Escolha um PNG, JPG ou WEBP.' : 'Não foi possível usar esta imagem como logo.'); }
});
document.getElementById('btn-neg-logo-remover').addEventListener('click', async () => {
  if (!guardaEdicao()) return;
  const f = state.orcamentoConfig.logo;
  state.orcamentoConfig.logo = '';
  if (f) { try { await Neutralino.filesystem.remove(imagesDir + '/' + f); } catch (e) { /* ignora */ } }
  scheduleSave(); atualizarMarca(); renderLogoNegocio();
});

// Marca na barra lateral, título e nomes do produto.
async function atualizarMarca() {
  const nomeProduto = PRODUTO.nome;
  document.title = nomeProduto;
  document.querySelectorAll('.produto-nome').forEach((el) => { el.textContent = nomeProduto; });
  const emp = state && state.orcamentoConfig && state.orcamentoConfig.empresa;
  // Menu: "Kmada" (o produto) em cima; embaixo, o nome do negócio do aluno (com o logo dele, miudinho) ou o subnome da marca.
  const bn = document.getElementById('brand-nome');
  if (bn) bn.textContent = emp || (typeof MARCA !== 'undefined' ? MARCA.subnomeCurto : '');
  const lg = document.getElementById('brand-logo-aluno');
  if (lg && state) {
    const f = state.orcamentoConfig.logo;
    const url = f ? await readImageAsDataUrl(f, imagesDir) : null;
    if (url) { lg.src = url; lg.hidden = false; } else { lg.removeAttribute('src'); lg.hidden = true; }
  }
}

// ============================================================
// Produtos — grid
// ============================================================
function reajusteCausasHtml(causas) {
  return `<ul class="reaj-causas" aria-label="Motivo da mudança">${causas.map((c) => `<li>${escapeHtml(c.texto)}</li>`).join('')}</ul>`;
}

// Faixa da aba Produtos: contador + filtro "só os que precisam de reajuste".
function atualizarBarraReajuste(n) {
  const barra = document.getElementById('reaj-barra');
  if (!barra) return;
  barra.hidden = !state.objetos.length;
  const cont = document.getElementById('reaj-contador');
  cont.textContent = n === 0 ? 'Nenhum produto precisa de reajuste' : (n === 1 ? '1 produto precisa de reajuste' : `${n} produtos precisam de reajuste`);
  cont.classList.toggle('reaj-contador-alerta', n > 0);
  const btn = document.getElementById('btn-filtro-reajuste');
  btn.setAttribute('aria-pressed', filtroReajuste ? 'true' : 'false');
  btn.classList.toggle('active', filtroReajuste);
}

function renderObjetosGrid() {
  const grid = document.getElementById('objetos-grid');
  const empty = document.getElementById('objetos-empty');
  const vazioFiltro = document.getElementById('reaj-vazio');
  grid.innerHTML = '';
  atualizarBotoesExemplos();
  // Sem produtos, a ação principal da tela é o botão do meio ("Cadastrar o primeiro produto"): o do cabeçalho vira secundário.
  const btnNovo = document.getElementById('btn-novo-objeto');
  if (btnNovo) { const vazioLista = !state.objetos.length; btnNovo.classList.toggle('primary-btn', !vazioLista); btnNovo.classList.toggle('ghost-btn', vazioLista); }

  const reajustes = listaReajustes();
  const porId = new Map(reajustes.map((r) => [r.id, r]));
  atualizarBarraReajuste(reajustes.length);

  if (!state.objetos.length) { empty.hidden = false; if (vazioFiltro) vazioFiltro.hidden = true; return; }
  empty.hidden = true;
  if (vazioFiltro) vazioFiltro.hidden = !(filtroReajuste && !reajustes.length);

  // Com o filtro ligado: só os desatualizados, do que mais variou para o que menos variou.
  const lista = filtroReajuste ? reajustes.map((r) => state.objetos.find((o) => o.id === r.id)).filter(Boolean) : state.objetos;

  lista.forEach((obj) => {
    const breakdown = calcularCusto(obj, state.settings);
    const card = document.createElement('div');
    card.className = 'objeto-card';
    card.dataset.id = obj.id;

    const thumb = document.createElement('div');
    thumb.className = 'objeto-thumb';
    if (obj.foto) {
      const img = document.createElement('img');
      readImageAsDataUrl(obj.foto, imagesDir).then((url) => { if (url) img.src = url; });
      thumb.appendChild(img);
    } else {
      thumb.innerHTML = '<span>Sem foto</span>';
    }
    if (obj.exemplo) thumb.insertAdjacentHTML('beforeend', '<span class="selo-exemplo">Exemplo</span>');

    const precoLabel = breakdown.temMargemManual
      ? 'Preço de venda real <span class="manual-tag">manual</span>'
      : 'Preço de venda sugerido';

    const rj = porId.get(obj.id);
    const avisoBlock = rj ? `
      <div class="objeto-aviso" role="group" aria-label="Preço para reajustar">
        <div class="objeto-aviso-text">${marcaIcone('aviso')}Preço mudou de ${fmtR$(rj.publicado)} para ${fmtR$(rj.novo)}${rj.pct == null ? '' : ` (${fmtVariacao(rj.pct)}, ${fmtDeltaPeca(rj.delta)})`}. Atualize na sua loja/anúncio.</div>
        ${reajusteCausasHtml(rj.causas)}
        <label class="objeto-aviso-check">
          <input type="checkbox" class="objeto-aviso-checkbox" />
          Já atualizei na minha loja/anúncio
        </label>
        <button type="button" class="link-btn objeto-aviso-parar" title="Este produto deixa de aparecer como preço para reajustar (você pode voltar a acompanhar depois)">Não acompanhar este produto</button>
      </div>
    ` : '';
    const semAcompanhar = (!obj.exemplo && obj.acompanharPreco === false) ? `
      <div class="objeto-sem-acomp">Sem aviso de reajuste <button type="button" class="link-btn objeto-acompanhar">Acompanhar</button></div>` : '';

    const loteTxt = breakdown.lote > 1 ? ` · lote de ${breakdown.lote}` : '';
    const body = document.createElement('div');
    body.className = 'objeto-body';
    body.innerHTML = `
      <div class="objeto-nome">${escapeHtml(obj.nome || 'Sem nome')}</div>
      <div class="objeto-meta">${Math.round(breakdown.gramasPorPeca * 10) / 10} g${breakdown.lote > 1 ? '/peça' : ''} · ${escapeHtml(breakdown.materialNome)} · ${fmtHorasMin(breakdown.horasTotais)}${loteTxt} · ${escapeHtml(breakdown.impressoraNome)}</div>
      <div class="objeto-custo"><small>Custo total de produção</small>${fmtR$(breakdown.subtotal)}</div>
      <div class="objeto-preco${breakdown.temMargemManual ? ' manual' : ''}"><small>${precoLabel}</small>${fmtR$(breakdown.retailPrice)}</div>
      <div class="objeto-com-imposto">Com impostos e taxas: <strong>${fmtR$(breakdown.precoComImposto)}</strong></div>
      ${breakdown.avisos.length ? `<div class="objeto-erro">${marcaIcone('aviso')}Preço incompleto: ${breakdown.avisos.map(escapeHtml).join(' ')}</div>` : ''}
      ${avisoBlock}
      ${semAcompanhar}
      <div class="objeto-actions"></div>
    `;

    const avisoCheckbox = body.querySelector('.objeto-aviso-checkbox');
    if (avisoCheckbox) {
      avisoCheckbox.addEventListener('change', () => {
        if (avisoCheckbox.checked) {
          marcarPrecoPublicado(obj);
          scheduleSave();
          renderAllObjetosGrids();
        }
      });
    }
    const btnParar = body.querySelector('.objeto-aviso-parar');
    if (btnParar) btnParar.addEventListener('click', () => { obj.acompanharPreco = false; scheduleSave(); renderAllObjetosGrids(); });
    const btnAcomp = body.querySelector('.objeto-acompanhar');
    if (btnAcomp) btnAcomp.addEventListener('click', () => { obj.acompanharPreco = true; marcarPrecoPublicado(obj); scheduleSave(); renderAllObjetosGrids(); });

    const actions = body.querySelector('.objeto-actions');
    const mk = (txt, cls, fn, title) => {
      const b = document.createElement('button'); b.className = cls; b.textContent = txt; if (title) b.title = title;
      b.addEventListener('click', fn); actions.appendChild(b);
    };
    mk('Editar', 'ghost-btn', () => openModal(obj.id));
    mk('Duplicar', 'ghost-btn', () => duplicarObjeto(obj.id));
    mk('Excluir', 'ghost-btn danger', () => excluirObjeto(obj.id));
    mk('Orçar', 'ghost-btn', () => abrirOrcamento({ objId: obj.id }), 'Criar um orçamento com este produto');

    card.append(thumb, body);
    grid.appendChild(card);
  });
}

function duplicarObjeto(id) {
  if (!guardaEdicao('novo_produto')) return;
  const orig = state.objetos.find((o) => o.id === id);
  if (!orig) return;
  const copy = JSON.parse(JSON.stringify(orig));
  copy.id = 'obj_' + Date.now();
  copy.nome = orig.nome + ' (cópia)';
  copy.foto = null; // não duplica arquivo de imagem
  delete copy.exemplo; // a cópia é do aluno
  copy.acompanharPreco = orig.exemplo ? true : orig.acompanharPreco !== false; marcarPrecoPublicado(copy); // a cópia é um produto novo: o preço atual é o ponto de partida
  state.objetos.push(copy);
  scheduleSave();
  renderObjetosGrid();
}

async function excluirObjeto(id) {
  if (!guardaEdicao()) return;
  const obj = state.objetos.find((o) => o.id === id);
  if (!obj) return;
  if (!(await kmConfirm(`Excluir "${obj.nome}"? Essa ação não pode ser desfeita.`))) return;
  if (obj.foto) {
    try { await Neutralino.filesystem.remove(imagesDir + '/' + obj.foto); } catch (e) { /* ignora */ }
  }
  const idx = state.objetos.findIndex((o) => o.id === id);
  if (idx >= 0) state.objetos.splice(idx, 1);
  scheduleSave();
  renderAllObjetosGrids();
}

// ============================================================
// Modal de produto
// ============================================================
const modal = document.getElementById('modal-objeto');

function refreshObjMaterialOptions() {
  const sel = document.getElementById('obj-material');
  const current = sel.value;
  sel.innerHTML = state.settings.materiais
    .map((m) => `<option value="${escapeAttr(m.id)}">${escapeHtml(m.nome)}</option>`)
    .join('');
  if (state.settings.materiais.some((m) => m.id === current)) sel.value = current;
  renderMateriaisExtras();
}

function refreshObjImpressoraOptions() {
  const sel = document.getElementById('obj-impressora');
  const current = sel.value;
  sel.innerHTML = state.settings.impressoras
    .map((p) => `<option value="${escapeAttr(p.id)}">${escapeHtml(p.nome)}</option>`)
    .join('');
  if (state.settings.impressoras.some((p) => p.id === current)) sel.value = current;
}

function refreshObjCaixaOptions() {
  const sel = document.getElementById('obj-caixa');
  const current = sel.value;
  sel.innerHTML = state.settings.caixas
    .map((c) => `<option value="${escapeAttr(c.nome)}">${escapeHtml(c.nome)} (${fmtR$(c.custo)})</option>`)
    .join('');
  if (state.settings.caixas.some((c) => c.nome === current)) sel.value = current;
}

function ferragensSelectOptionsHtml(selectedId) {
  const lista = state.settings.ferragens || [];
  if (lista.length === 0) return '<option value="">— cadastre itens em Configurações —</option>';
  return lista
    .map((f) => `<option value="${escapeAttr(f.id)}"${f.id === selectedId ? ' selected' : ''}>${escapeHtml(f.nome)} (${fmtR$(f.custo)}/un)</option>`)
    .join('');
}

function renderObjFerragensList() {
  const container = document.getElementById('obj-ferragens-list');
  if (!container) return;
  container.innerHTML = '';
  ferragensObjTemp.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'outro-row ferragem-item-row';
    row.innerHTML = `
      <select data-f="ferragemId">${ferragensSelectOptionsHtml(item.ferragemId)}</select>
      <input type="text" inputmode="decimal" data-num step="1" min="0" placeholder="Qtde" value="${nv(item.quantidade)}" data-f="quantidade" />
      <button class="remove-btn" aria-label="Remover item">✕</button>
    `;
    row.querySelector('[data-f="ferragemId"]').addEventListener('change', (e) => { item.ferragemId = e.target.value; updatePricePanel(); });
    row.querySelector('[data-f="quantidade"]').addEventListener('input', (e) => { item.quantidade = pnum(e.target.value) || 0; updatePricePanel(); });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      ferragensObjTemp.splice(idx, 1);
      renderObjFerragensList();
      updatePricePanel();
    });
    container.appendChild(row);
  });
}

document.getElementById('btn-add-ferragem-item').addEventListener('click', () => {
  const primeiro = (state.settings.ferragens || [])[0];
  if (!primeiro) {
    alert('Cadastre ao menos um parafuso/ímã/insumo em Configurações primeiro.');
    return;
  }
  ferragensObjTemp.push({ ferragemId: primeiro.id, quantidade: 1 });
  renderObjFerragensList();
  updatePricePanel();
});

// Cor do material: guardada como "#RRGGBB" em settings.materiais[].cor (opcional). Só enfeite/identificação: não muda preço.
function corHexValida(c) { return /^#[0-9a-f]{6}$/i.test(String(c || '')); }
function corPontoHtml(mat) { return mat && corHexValida(mat.cor) ? `<span class="cor-ponto" style="background:${mat.cor}" aria-hidden="true"></span>` : ''; }
function materiaisSelectOptionsHtml(selectedId) {
  return state.settings.materiais
    .map((m) => `<option value="${escapeAttr(m.id)}"${m.id === selectedId ? ' selected' : ''}>${escapeHtml(m.nome)}</option>`)
    .join('');
}

function renderMateriaisExtras() {
  const container = document.getElementById('obj-materiais-extras-list');
  if (!container) return;
  container.innerHTML = '';
  materiaisExtrasTemp.forEach((item, idx) => {
    const hm = decimalHorasToHM(item.horasImpressao);
    const temTempo = Number(item.horasImpressao) > 0;     // produtos antigos podem ter tempo na linha extra: continua contando e aparece para editar
    const row = document.createElement('div');
    row.className = 'material-extra-row' + (temTempo ? '' : ' sem-tempo');
    row.innerHTML = `
      <div><label>Material / cor</label><select data-f="materialId">${materiaisSelectOptionsHtml(item.materialId)}</select></div>
      <div><label>Gramas <span class="unit">g</span></label><input type="text" inputmode="decimal" data-num step="0.1" min="0" data-f="gramas" value="${nv(item.gramas || '')}" /></div>
      ${temTempo ? `<div><label>Tempo — horas</label><input type="text" inputmode="decimal" data-num step="1" min="0" data-f="h" value="${nv(hm.h || '')}" /></div>
      <div><label>Tempo — min</label><input type="text" inputmode="decimal" data-num step="1" min="0" max="59" data-f="m" value="${nv(hm.m || '')}" /></div>` : ''}
      <button class="remove-btn" title="Remover" aria-label="Remover material">✕</button>
    `;
    const atualizarTempo = () => {
      item.horasImpressao = hmToDecimalHoras(row.querySelector('[data-f="h"]').value, row.querySelector('[data-f="m"]').value);
      updatePricePanel();
    };
    row.querySelector('[data-f="materialId"]').addEventListener('change', (e) => { item.materialId = e.target.value; updatePricePanel(); });
    row.querySelector('[data-f="gramas"]').addEventListener('input', (e) => { item.gramas = pnum(e.target.value) || 0; updatePricePanel(); });
    if (temTempo) {
      row.querySelector('[data-f="h"]').addEventListener('input', atualizarTempo);
      row.querySelector('[data-f="m"]').addEventListener('input', atualizarTempo);
    }
    row.querySelector('.remove-btn').addEventListener('click', () => {
      materiaisExtrasTemp.splice(idx, 1);
      renderMateriaisExtras();
      updatePricePanel();
    });
    container.appendChild(row);
  });
}

document.getElementById('btn-add-material-extra').addEventListener('click', () => {
  const primeiro = (state.settings.materiais || [])[0];
  materiaisExtrasTemp.push({ materialId: primeiro ? primeiro.id : '', gramas: 0, horasImpressao: 0 });
  renderMateriaisExtras();
  updatePricePanel();
});

function renderOutrosList() {
  const container = document.getElementById('obj-outros-list');
  container.innerHTML = '';
  outrosCustosTemp.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'outro-row';
    row.innerHTML = `
      <input type="text" placeholder="Descrição (ex: tinta, cola)" value="${escapeAttr(item.desc)}" data-f="desc" />
      <input type="text" inputmode="decimal" data-num step="0.01" placeholder="R$" value="${nv(item.valor)}" data-f="valor" />
      <button class="remove-btn" aria-label="Remover item">✕</button>
    `;
    row.querySelector('[data-f="desc"]').addEventListener('input', (e) => { item.desc = e.target.value; });
    row.querySelector('[data-f="valor"]').addEventListener('input', (e) => {
      item.valor = pnum(e.target.value) || 0;
      updatePricePanel();
    });
    row.querySelector('.remove-btn').addEventListener('click', () => {
      outrosCustosTemp.splice(idx, 1);
      renderOutrosList();
      updatePricePanel();
    });
    container.appendChild(row);
  });
}

document.getElementById('btn-add-outro').addEventListener('click', () => {
  outrosCustosTemp.push({ desc: '', valor: 0 });
  renderOutrosList();
});

function collectObjFromForm() {
  const lote = Math.max(1, Math.floor(pnum(document.getElementById('obj-pecasLote').value) || 1));
  const obj = {
    id: editingId || ('obj_' + Date.now()),
    nome: document.getElementById('obj-nome').value.trim() || 'Sem nome',
    foto: currentFotoFilename,
    gramas: pnum(document.getElementById('obj-gramas').value) || 0,
    materialId: document.getElementById('obj-material').value,
    horasImpressao: hmToDecimalHoras(
      document.getElementById('obj-horasImpressaoH').value,
      document.getElementById('obj-horasImpressaoMin').value
    ),
    pecasPorLote: lote,
    materiaisExtras: materiaisExtrasTemp.filter((m) => m.materialId && (m.gramas > 0 || m.horasImpressao > 0)),
    impressoraId: document.getElementById('obj-impressora').value,
    posProcessamento: pnum(document.getElementById('obj-posProcessamento').value) || 0,
    embalagemMin: pnum(document.getElementById('obj-embalagemMin').value) || 0,
    atendimentoMin: pnum(document.getElementById('obj-atendimentoMin').value) || 0,
    caixaNome: document.getElementById('obj-caixa').value,
    caixaCustom: pnum(document.getElementById('obj-caixaCustom').value) || 0,
    ferragens: ferragensObjTemp.filter((f) => f.ferragemId && f.quantidade > 0),
    outros: outrosCustosTemp.filter((o) => o.desc || o.valor),
    incluirFrete: document.getElementById('obj-incluirFrete').checked,
    custoFrete: pnum(document.getElementById('obj-custoFrete').value) || 0,
    notas: document.getElementById('obj-notas').value,
    devMin: pnum(document.getElementById('obj-devMin').value) || 0,
    devValorHora: pnum(document.getElementById('obj-devValorHora').value) || 0,
    margemManual: currentMargemManual,
    precoConfirmado: currentPrecoConfirmado,
    custosRef: currentCustosRef,
    acompanharPreco: currentAcompanhar,
  };
  return obj;
}

// Aviso de purga: peça com mais de uma cor/material numa bandeja só.
const PURGA_AVISO_PRODUTO = 'Peça com mais de uma cor: em impressora que não troca de cabeçote (a maioria; as de troca de ferramenta, como Snapmaker U1 ou Bambu H2C, são exceção) o fatiador descarta filamento (purga/torre) a cada troca de cor, e esse descarte é gasto UMA vez por bandeja, não por peça. O Kmada divide as gramas e o tempo por “Peças por lote” e multiplica pela quantidade do orçamento, então a purga só fica certa se a quantidade vendida for a mesma da bandeja. Para vender várias unidades, fatie no fatiador a quantidade que vai imprimir na mesma bandeja (com a purga) e cadastre como um produto novo, com “Peças por lote” igual a essa quantidade. O Kmada não consegue separar a purga do arquivo .3mf/.gcode: as gramas que ele traz são as da bandeja inteira.';
const PURGA_AVISO_ORCAMENTO = 'Peça com mais de uma cor: a purga (filamento descartado na troca de cor) é calculada por peça. Se vai imprimir esta quantidade na mesma bandeja, o preço pode estar acima do real — fatie a quantidade pedida no fatiador e cadastre como um produto novo (impressoras com troca de cabeçote não têm esse problema).';

function updatePricePanel() {
  const obj = collectObjFromForm();
  const b = calcularCusto(obj, state.settings);

  const totalEl = document.getElementById('obj-materiais-total');
  if (totalEl) {
    const temExtras = (obj.materiaisExtras || []).length > 0;
    totalEl.hidden = !temExtras;
    if (temExtras) totalEl.textContent = `Total da mesa: ${Math.round(b.gramasTotais * 10) / 10} g · ${fmtHorasMin(b.horasTotais)} de impressão (${b.materialNome})`;
    let pa = document.getElementById('obj-purga-aviso');
    if (!pa) { pa = document.createElement('div'); pa.id = 'obj-purga-aviso'; pa.className = 'g-alert g-alert-amber purga-aviso'; pa.textContent = PURGA_AVISO_PRODUTO; totalEl.insertAdjacentElement('afterend', pa); }
    pa.hidden = !temExtras;
  }
  const dica = document.getElementById('obj-lote-dica');
  if (dica) {
    dica.hidden = b.lote <= 1;
    if (b.lote > 1) dica.textContent = `Lote de ${b.lote} peças: gramas e tempo acima são da mesa inteira. Por peça: ${Math.round(b.gramasPorPeca * 10) / 10} g e ${fmtHorasMin(b.horasPorPeca)}.`;
  }

  const erroPainel = document.getElementById('obj-price-erro');
  if (erroPainel) {
    erroPainel.hidden = !b.avisos.length;
    erroPainel.innerHTML = b.avisos.length ? '<strong>' + marcaIcone('aviso') + 'Preço incompleto.</strong> ' + b.avisos.map(escapeHtml).join(' ') : '';
  }

  document.getElementById('obj-price-lines-top').innerHTML = `
    <div class="price-line"><span>Material</span><span>${fmtR$(b.materialCost)}</span></div>
    <div class="price-line"><span>Mão de obra</span><span>${fmtR$(b.laborCost)}</span></div>
    <div class="price-line"><span>Energia</span><span>${fmtR$(b.electricityCost)}</span></div>
    <div class="price-line"><span>Depreciação (${escapeHtml(b.impressoraNome)})</span><span>${fmtR$(b.depreciationCost)}</span></div>
    ${b.maintenanceCost > 0 ? `<div class="price-line"><span>Manutenção</span><span>${fmtR$(b.maintenanceCost)}</span></div>` : ''}
    <div class="price-line"><span>Custos fixos</span><span>${fmtR$(b.rentPerPart)}</span></div>
    <div class="price-line"><span>Taxa de falha</span><span>${fmtR$(b.failureCost)}</span></div>
    <div class="price-line"><span>Embalagem</span><span>${fmtR$(b.packagingCost)}</span></div>
    <div class="price-line"><span>Parafusos e insumos</span><span>${fmtR$(b.ferragensTotal)}</span></div>
    <div class="price-line"><span>Outros custos</span><span>${fmtR$(b.outrosTotal)}</span></div>
    <div class="price-line"><span>Devoluções</span><span>${fmtR$(b.returnsCost)}</span></div>
    <div class="price-line total"><span>Custo total de produção</span><span>${fmtR$(b.subtotal)}</span></div>
  `;

  document.getElementById('obj-price-lines-bottom').innerHTML = `
    <div class="price-line"><span>Margem sobre o custo</span><span>${fmtR$(b.marginAmount)} (${fmtPct(b.margemEfetiva)})</span></div>
    <div class="price-line"><span>Margem real sobre o preço ${Q('margem')}</span><span>${fmtPct(b.margemSobrePreco)}</span></div>
    <div class="price-line"><span>Impostos e taxas sobre a venda</span><span>${fmtR$(b.salesTaxAmount)}</span></div>
    <div class="price-line"><span>Frete separado</span><span>${fmtR$(b.shippingSeparate)}</span></div>

    <div class="price-line total"><span>Total pago pelo cliente</span><span>${fmtR$(b.total)}</span></div>
    <div class="price-line" style="margin-top:10px;"><span>Lucro líquido (após IR)</span><span>${fmtR$(b.netProfit)}</span></div>
  `;

  updateVendaRealUI(b);
}

// Campo "Preço de venda": mostra a sugestão até o aluno digitar um valor
// diferente; então guarda o markup implícito (não o número), para o preço
// acompanhar o custo se ele mudar.
function updateVendaRealUI(breakdown) {
  const b = breakdown || calcularCusto(collectObjFromForm(), state.settings);
  const input = document.getElementById('obj-preco-real');
  const note = document.getElementById('obj-preco-real-note');
  const btnReset = document.getElementById('btn-reset-preco-real');
  const label = document.getElementById('venda-real-label');
  const hero = document.getElementById('venda-real-hero');
  const warningBox = document.getElementById('venda-real-warning');
  const warningText = document.getElementById('venda-real-warning-text');
  const chkConfirmado = document.getElementById('chk-preco-confirmado');

  if (document.activeElement !== input) input.value = b.retailPrice.toFixed(2);

  hero.classList.toggle('manual', b.temMargemManual);
  if (b.temMargemManual) {
    label.textContent = 'Preço de venda real';
    note.textContent = `Valor definido manualmente — markup de ${fmtPct(b.margemEfetiva)} sobre o custo`;
    btnReset.hidden = false;
  } else {
    label.textContent = 'Preço de venda sugerido';
    note.textContent = `Calculado automaticamente com a margem de ${fmtPct(b.margemEfetiva)} das Configurações`;
    btnReset.hidden = true;
  }

  const chkAcomp = document.getElementById('chk-acompanhar');
  if (chkAcomp) chkAcomp.checked = currentAcompanhar;
  const rj = currentAcompanhar ? reajusteDe(collectObjFromForm(), state.settings) : null;
  warningBox.hidden = !rj;
  if (rj) {
    warningText.innerHTML = marcaIcone('aviso') + escapeHtml(`O preço mudou de ${fmtR$(rj.publicado)} para ${fmtR$(rj.novo)}${rj.pct == null ? '' : ` (${fmtVariacao(rj.pct)}, ${fmtDeltaPeca(rj.delta)})`}. Atualize esse valor na sua loja/anúncio.`);
    document.getElementById('venda-real-warning-causas').innerHTML = reajusteCausasHtml(rj.causas);
    chkConfirmado.checked = false;
  }
}

// O aluno digitou o preço que realmente cobra: ele passa a ser o preço publicado de referência.
function publicarPrecoDoFormulario(preco) {
  const o = collectObjFromForm();
  currentPrecoConfirmado = preco !== undefined ? preco : calcularCusto(o, state.settings).retailPrice;
  currentCustosRef = custosRefDe(o, state.settings);
}

document.getElementById('obj-preco-real').addEventListener('change', () => {
  const input = document.getElementById('obj-preco-real');
  const typed = pnum(input.value);
  const b = calcularCusto(collectObjFromForm(), state.settings);
  if (isNaN(typed) || b.subtotal <= 0) {
    currentMargemManual = null; // volta à sugestão automática; o preço publicado continua o mesmo
  } else {
    currentMargemManual = ((typed - b.subtotal) / b.subtotal) * 100;
    publicarPrecoDoFormulario(typed);
  }
  updatePricePanel();
});

document.getElementById('obj-preco-real').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
});

document.getElementById('btn-reset-preco-real').addEventListener('click', () => {
  currentMargemManual = null; // o preço publicado continua o que está na loja
  updatePricePanel();
});

document.getElementById('chk-preco-confirmado').addEventListener('change', (e) => {
  if (e.target.checked) {
    publicarPrecoDoFormulario();
    updatePricePanel();
  }
});

document.getElementById('chk-acompanhar').addEventListener('change', (e) => {
  currentAcompanhar = e.target.checked;
  if (currentAcompanhar) publicarPrecoDoFormulario(); // volta a acompanhar a partir do preço de agora
  updatePricePanel();
});

function attachLiveRecalc() {
  const ids = [
    'obj-gramas', 'obj-material', 'obj-horasImpressaoH', 'obj-horasImpressaoMin', 'obj-impressora', 'obj-pecasLote',
    'obj-posProcessamento', 'obj-embalagemMin', 'obj-atendimentoMin',
    'obj-caixa', 'obj-caixaCustom', 'obj-incluirFrete', 'obj-custoFrete',
  ];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', updatePricePanel);
    el.addEventListener('change', updatePricePanel);
  });
  ['obj-devMin', 'obj-devValorHora'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', updateDevCostDisplay);
    el.addEventListener('change', updateDevCostDisplay);
  });
}

function updateDevCostDisplay() {
  const min = pnum(document.getElementById('obj-devMin').value) || 0;
  const rate = pnum(document.getElementById('obj-devValorHora').value) || 0;
  document.getElementById('obj-dev-cost-display').innerHTML = `
    <div class="price-line total"><span>Custo de desenvolvimento (informativo)</span><span>${fmtR$((min / 60) * rate)}</span></div>
  `;
}

function setupModalTabs() {
  document.querySelectorAll('.modal-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.modal-tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.modal-tab-panel').forEach((p) => p.classList.remove('active'));
      document.querySelector(`.modal-tab-panel[data-tabpanel="${btn.dataset.tab}"]`).classList.add('active');
    });
  });
}

function resetModalTabs() {
  document.querySelectorAll('.modal-tab-btn').forEach((b, idx) => b.classList.toggle('active', idx === 0));
  document.querySelectorAll('.modal-tab-panel').forEach((p, idx) => p.classList.toggle('active', idx === 0));
}

function openModal(id) {
  if (!id && !guardaEdicao('novo_produto')) return;      // produto novo: bloqueado em somente leitura e no limite do Demo (editar um existente só consulta)
  editingId = id || null;
  currentFotoFilename = null;
  outrosCustosTemp = [];
  materiaisExtrasTemp = [];
  ferragensObjTemp = [];
  currentMargemManual = null;
  currentPrecoConfirmado = null;
  currentCustosRef = null;
  currentAcompanhar = true;

  refreshObjMaterialOptions();
  refreshObjImpressoraOptions();
  refreshObjCaixaOptions();

  const isEdit = !!id;
  document.getElementById('modal-titulo').textContent = isEdit ? (podeEditar() ? 'Editar produto' : 'Produto (somente leitura)') : 'Novo produto';
  const obj = isEdit ? state.objetos.find((o) => o.id === id) : null;
  currentExemplo = !!(obj && obj.exemplo);
  document.getElementById('obj-aviso-exemplo').hidden = !currentExemplo;

  document.getElementById('obj-nome').value = obj ? obj.nome : '';
  document.getElementById('obj-gramas').value = obj ? obj.gramas : '';
  document.getElementById('obj-material').value = obj ? obj.materialId : (state.settings.materiais[0] || {}).id;
  const hm = decimalHorasToHM(obj ? obj.horasImpressao : 0);
  document.getElementById('obj-horasImpressaoH').value = obj ? hm.h : '';
  document.getElementById('obj-horasImpressaoMin').value = obj ? hm.m : '';
  document.getElementById('obj-pecasLote').value = obj && obj.pecasPorLote > 1 ? obj.pecasPorLote : '';
  document.getElementById('obj-impressora').value = obj ? obj.impressoraId : (state.settings.impressoras[0] || {}).id;
  document.getElementById('obj-posProcessamento').value = obj ? obj.posProcessamento : 5;
  document.getElementById('obj-embalagemMin').value = obj ? obj.embalagemMin : 5;
  document.getElementById('obj-atendimentoMin').value = obj ? obj.atendimentoMin : 10;
  document.getElementById('obj-caixa').value = obj ? obj.caixaNome : (state.settings.caixas[0] || {}).nome;
  document.getElementById('obj-caixaCustom').value = obj ? obj.caixaCustom : 0;
  document.getElementById('obj-incluirFrete').checked = obj ? obj.incluirFrete : false;
  document.getElementById('obj-custoFrete').value = obj ? obj.custoFrete : 0;
  document.getElementById('obj-notas').value = obj ? (obj.notas || '') : '';
  document.getElementById('obj-devMin').value = obj ? (obj.devMin || 0) : 0;
  document.getElementById('obj-devValorHora').value = obj ? (obj.devValorHora || 0) : (state.settings.valorHora || 0);
  currentMargemManual = obj && obj.margemManual !== undefined ? obj.margemManual : null;
  currentPrecoConfirmado = obj && precoPublicadoValido(obj.precoConfirmado) ? Number(obj.precoConfirmado) : null;
  currentCustosRef = obj && obj.custosRef ? JSON.parse(JSON.stringify(obj.custosRef)) : null;
  currentAcompanhar = !(obj && obj.acompanharPreco === false);

  materiaisExtrasTemp = obj && obj.materiaisExtras ? JSON.parse(JSON.stringify(obj.materiaisExtras)) : [];
  renderMateriaisExtras();
  outrosCustosTemp = obj && obj.outros ? JSON.parse(JSON.stringify(obj.outros)) : [];
  renderOutrosList();
  ferragensObjTemp = obj && obj.ferragens ? JSON.parse(JSON.stringify(obj.ferragens)) : [];
  renderObjFerragensList();

  currentFotoFilename = obj ? obj.foto : null;
  updateFotoPreview();
  resetModalTabs();

  modal.hidden = false;
  if (typeof fatiadorAoAbrirModal === 'function') fatiadorAoAbrirModal();
  updatePricePanel();
  updateDevCostDisplay();
  const nome = document.getElementById('obj-nome'); if (!isEdit) nome.focus();
}

function closeModal() { modal.hidden = true; }

async function updateFotoPreview() {
  const preview = document.getElementById('obj-foto-preview');
  const removeBtn = document.getElementById('btn-remover-foto');
  if (currentFotoFilename) {
    const url = await readImageAsDataUrl(currentFotoFilename, imagesDir);
    preview.innerHTML = url ? `<img src="${url}" />` : '<span>Sem foto</span>';
    removeBtn.hidden = false;
  } else {
    preview.innerHTML = '<span>Sem foto</span>';
    removeBtn.hidden = true;
  }
}

// <input type="file"> comum do WebView + writeBinaryFile (mais confiável que a caixa nativa).
document.getElementById('btn-escolher-foto').addEventListener('click', () => {
  document.getElementById('obj-foto-input').click();
});

document.getElementById('obj-foto-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!(await arquivoEhImagem(file))) { alert('Este arquivo não é uma imagem válida. Escolha um PNG, JPG ou WEBP.'); return; }
  try {
    let buffer = await file.arrayBuffer();
    const extFromName = (file.name.split('.').pop() || '').toLowerCase();
    let ext = /^(png|jpg|jpeg|webp|gif|bmp)$/.test(extFromName) ? extFromName : 'png';
    if (buffer.byteLength > 1.2 * 1024 * 1024) {
      const red = await reduzirImagem(file, 1600, 'image/jpeg', 0.85);
      if (red) { buffer = red; ext = 'jpg'; }
    }
    const destName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    try { await Neutralino.filesystem.createDirectory(imagesDir); } catch (e2) { /* já existe */ }
    const destPath = imagesDir + '/' + destName;
    await Neutralino.filesystem.writeBinaryFile(destPath, buffer);
    await Neutralino.filesystem.getStats(destPath);
    currentFotoFilename = destName;
    await updateFotoPreview();
  } catch (err) {
    console.error('Falha ao selecionar foto', err);
    alert('Não foi possível anexar essa imagem ao produto. Detalhe técnico: ' + (err && err.message ? err.message : JSON.stringify(err)));
  }
});

document.getElementById('btn-remover-foto').addEventListener('click', () => {
  currentFotoFilename = null;
  updateFotoPreview();
});

document.getElementById('btn-fechar-modal').addEventListener('click', closeModal);
document.getElementById('btn-cancelar-objeto').addEventListener('click', closeModal);
document.getElementById('btn-filtro-reajuste').addEventListener('click', () => { filtroReajuste = !filtroReajuste; renderObjetosGrid(); });
document.getElementById('btn-novo-objeto').addEventListener('click', () => openModal(null));
document.getElementById('btn-novo-objeto-2').addEventListener('click', () => openModal(null));

document.getElementById('btn-salvar-objeto').addEventListener('click', () => {
  // produto novo, ou exemplo que vira produto do aluno ao salvar: conta no limite do Demo
  const antigoEx = editingId ? (state.objetos.find((o) => o.id === editingId) || {}).exemplo : false;
  if (!guardaEdicao(!editingId || antigoEx ? 'novo_produto' : undefined)) return;
  const obj = collectObjFromForm();
  // Produto novo: o preço de agora é o ponto de partida do aviso de reajuste. Produto antigo sem referência: completa.
  if (!editingId) marcarPrecoPublicado(obj, state.settings); else garantirReferenciaDePreco(obj, state.settings);
  if (editingId) {
    const idx = state.objetos.findIndex((o) => o.id === editingId);
    if (idx >= 0) {
      const antigo = state.objetos[idx];
      // foto trocada/removida: apaga o arquivo antigo
      if (antigo.foto && antigo.foto !== obj.foto) Neutralino.filesystem.remove(imagesDir + '/' + antigo.foto).catch(() => {});
      state.objetos[idx] = obj; // salvar = passa a ser do aluno (sem selo "Exemplo")
    }
  } else {
    state.objetos.push(obj);
  }
  scheduleSave();
  renderAllObjetosGrids();
  closeModal();
});

// ============================================================
// Sobre (versão, licença) e avisos
// ============================================================
function renderSobre(semAtualizar) {
  const box = document.getElementById('sobre-box');
  if (!box) return;
  if (typeof licencaReverificar === 'function' && !licencaReverificar()) return;
  const teste = typeof LICENCA_BUILD_DE_TESTE !== 'undefined' && LICENCA_BUILD_DE_TESTE;
  box.innerHTML = `
    <div class="sobre-marca">
      <img class="sobre-logo" data-marca-img="logoPalavra" alt="${escapeAttr(PRODUTO.nome)}" />
      <div class="sobre-marca-texto">
        <p>${escapeHtml(MARCA.subnome)}</p>
        <div class="assinatura sobre-assina" data-marca-assinatura="logo"></div>
      </div>
    </div>
    <div class="sobre-grid">
      <div><small>Versão</small><strong>${escapeHtml(PRODUTO.versao)}</strong></div>
    </div>
    ${teste ? `<div class="g-alert g-alert-red">Esta é uma versão de TESTE (servidor e chave de licença de desenvolvimento: ${escapeHtml(LICENCA_SERVIDOR_URL)}). Não distribua.</div>` : ''}
    <h3>Licença</h3>
    ${licencaPainelHtml()}
    <h3>Como atualizar o programa</h3>
    <p class="hint">Baixe o arquivo <strong>${escapeHtml(produtoArquivoExe())}</strong> novo e substitua o antigo (pode apagar o antigo). Seus dados ficam na pasta dos dados e <strong>não são perdidos</strong> — a licença também continua ativada.</p>
    <p class="hint">${escapeHtml(licencaSuporteTexto())}</p>
    <p class="hint">Bibliotecas de código aberto incluídas: jsPDF (MIT), qrcode-generator (MIT), TweetNaCl.js (domínio público), Neutralino.js (MIT). Os textos de licença acompanham o programa (arquivo LICENCAS-TERCEIROS.txt).</p>
    <p class="hint">Este programa tem caráter educativo; os valores calculados são estimativas. Não substituem orientação de contador.</p>`;
  licencaPainelLigar();
  if (typeof marcaAplicar === 'function') marcaAplicar();
  if (!semAtualizar && typeof licencaAtualizarEmSegundoPlano === 'function') licencaAtualizarEmSegundoPlano();
}

function atualizarAvisoLicenca() {
  const el = document.getElementById('aviso-licenca');
  if (!el) return;
  const avisos = (typeof licencaAvisos === 'function') ? licencaAvisos() : [];
  el.textContent = '';
  avisos.forEach((t) => { const d = document.createElement('div'); d.textContent = t; el.appendChild(d); });
  el.hidden = !avisos.length;
}

// ============================================================
// Inicialização
// ============================================================
async function init() {
  await Neutralino.init();

  Neutralino.events.on('windowClose', async () => {
    try { await salvarAgora(); await backupFinalDoDia(); } catch (e) { /* sai mesmo assim */ }
    Neutralino.app.exit();
  });

  document.title = PRODUTO.nome;
  document.getElementById('versao-rodape').textContent = `${PRODUTO.nome} v${PRODUTO.versao}`;
  document.querySelectorAll('.produto-nome').forEach((el) => { el.textContent = PRODUTO.nome; });

  try { await carregarLocalCfg(); } catch (e) { console.error('Falha ao ler configuração local', e); localCfg = {}; }
  menuLateralIniciar();
  // tema claro/escuro: preferência guardada em config-local.json (campo 'tema'; ausente = automático)
  try { if (window.Tema) window.Tema.iniciar(localCfg.tema, (v) => { if (v === 'auto') delete localCfg.tema; else localCfg.tema = v; salvarLocalCfg(); }); } catch (e) { console.error('Falha ao aplicar o tema', e); }

  // 0) Aceite dos Termos de Uso e da Política de Privacidade (antes de qualquer chamada ao servidor)
  if (typeof aceiteGarantir === 'function') await aceiteGarantir();

  // 1) Licença: nada do programa aparece antes de uma chave válida.
  await licencaGarantirAtiva();

  // 2) Dados
  try { await resolveDataFolder(); } catch (e) { console.error('Falha ao preparar pasta de dados', e); }
  const situacao = await carregarDadosDoDisco();
  document.getElementById('app-shell').hidden = false;

  setupNav();
  setupModalTabs();
  bindConfigFields();
  attachLiveRecalc();
  renderTudo();
  await updateStoragePathUI();
  if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); else atualizarAvisoLicenca();

  if (situacao === 'danificado') {
    await tratarArquivoDanificado();
    renderTudo();
  } else if (situacao === 'ausente' && await getCustomFolder()) {
    // Pasta personalizada configurada, mas sem dados.json: pode ser drive desconectado ou pasta errada.
    bloquearSalvar = true;
    atualizarIndicador('Pasta de dados não encontrada — não está salvando', true);
    setTimeout(async () => {
      const pasta = await getCustomFolder();
      if ((await kmConfirm('Não encontrei os dados do programa na pasta:\n' + pasta + '\n\nPode ser que o drive não esteja conectado, ou que a pasta escolhida esteja errada.\n\nOK = criar um arquivo novo nesta pasta e continuar.\nCancelar = NÃO gravar nada (vá em Configurações → Pasta dos dados e escolha a pasta certa).'))) {
        bloquearSalvar = false;
        scheduleSave();
        if (!state.onboarding.concluido && podeEditar()) abrirOnboarding(false);
      }
    }, 600);
  } else if (situacao === 'ausente') {
    scheduleSave(); // cria o dados.json já na primeira execução
  }

  if (situacao === 'ok' && typeof backupDiarioSeNecessario === 'function') backupDiarioSeNecessario();
  if (typeof aceiteIniciar === 'function') aceiteIniciar();             // reler os textos em Configurações > Sobre + envio da prova do aceite
  if (typeof atualizacaoIniciar === 'function') atualizacaoIniciar();   // aviso de nova versão (não bloqueia a abertura)
  if (typeof nuvemIniciar === 'function') nuvemIniciar().catch((e) => console.error('Nuvem', e));   // cartão em Configurações e sincronização (se estiver ligada)
  if (!state.onboarding.concluido && !bloquearSalvar && podeEditar()) abrirOnboarding(false);
}

init().catch((e) => {
  console.error('Falha na inicialização', e);
  document.body.insertAdjacentHTML('afterbegin', '<div style="padding:24px;color:var(--erro-texto, #70201E);font-family:sans-serif">Não foi possível iniciar o programa. Feche e abra novamente. Detalhe: ' + escapeHtml(e && e.message ? e.message : String(e)) + '</div>');
});

// Atalho para gravar vídeo no formato de celular: Ctrl+Alt+M alterna entre o tamanho de celular (9:16) e o tamanho normal da janela.
(function () {
  let antes = null;
  document.addEventListener('keydown', async (e) => {
    if (!(e.ctrlKey && e.altKey && String(e.key).toLowerCase() === 'm')) return;
    e.preventDefault();
    try {
      if (!(window.Neutralino && Neutralino.window && Neutralino.window.setSize)) return;
      if (antes) { await Neutralino.window.setSize(antes); antes = null; return; }
      const el = document.documentElement;
      antes = { width: Math.max(el.clientWidth, 980), height: Math.max(el.clientHeight, 640) };
      await Neutralino.window.setSize({ width: 432, height: 800, minWidth: 320, minHeight: 480 });
    } catch (err) { console.warn('Tamanho de celular indisponível', err); antes = null; }
  });
})();


// Menu lateral que encolhe: botão no topo do menu; fica só com os ícones (a escolha é lembrada em config-local.json, campo "menuEncolhido").
// Na tela estreita (menu em barra no topo, abaixo de 800 px) o botão não aparece e nada muda.
function menuLateralIniciar() {
  const brand = document.querySelector('.sidebar .brand');
  if (!brand || document.getElementById('btn-menu-encolher')) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'btn-menu-encolher'; btn.className = 'menu-encolher';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  brand.appendChild(btn);
  document.querySelectorAll('.sidebar .nav-btn').forEach((b) => { b.dataset.rotulo = b.textContent.replace(/\s+/g, ' ').replace(/\d+$/, '').trim(); });
  const aplicar = (enc, salvar) => {
    document.getElementById('app-shell').classList.toggle('menu-encolhido', enc);
    btn.setAttribute('aria-expanded', enc ? 'false' : 'true');
    const txt = enc ? 'Abrir o menu' : 'Encolher o menu';
    btn.title = txt; btn.setAttribute('aria-label', txt);
    document.querySelectorAll('.sidebar .nav-btn').forEach((b) => { if (enc) b.title = b.dataset.rotulo; else b.removeAttribute('title'); });
    if (salvar) { if (enc) localCfg.menuEncolhido = true; else delete localCfg.menuEncolhido; salvarLocalCfg(); }
  };
  btn.addEventListener('click', () => aplicar(!document.getElementById('app-shell').classList.contains('menu-encolhido'), true));
  aplicar(!!localCfg.menuEncolhido, false);
}
