// ============================================================
// Gestão financeira e de clientes — DADOS E CÁLCULOS (sem tela).
//
// Tudo o que é dinheiro aqui é calculado em CENTAVOS INTEIROS (cent()), e só é convertido para reais
// na hora de gravar (2 casas) ou mostrar. Assim 0,1 + 0,2 não vira 0,30000000000000004.
//
// Onde ficam os dados (estado único `state`, salvo em dados.json e incluído nos backups):
//   state.pedidos[]   ganharam: pagamentos[], total (cópia do valor do orçamento), vencimentoSaldo, canal,
//                     clienteId, data, entradaSugerida, ultimaCobranca
//   state.despesas[]  { id, data, categoria, valor, descricao, recorrente, ate }
//   state.clientes[]  ganharam: tipo, origem, anotacoes, ultimaReativacao
//   state.orcamentos[] ganharam: enviadoEm, ultimaCobranca
//   state.gestao      { diasCobrar, diasReativar, metaMensal, baseMeta, meiLimite, meiAlertaPct, visao, mensagens }
//   state.versaoDados 3 = com recebimentos/despesas/funil (dados antigos são completados em garantirGestaoState)
// Carregado antes do gestao.js; só declarações (usa state, orcamento.js e app.js quando é chamado).
// ============================================================

const VERSAO_DADOS = 3;

const FIN_FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência', outro: 'Outro' };
const FIN_CATEGORIAS = {
  filamento: 'Filamento', manutencao: 'Manutenção e peças', embalagem: 'Embalagem', frete: 'Frete',
  impostos: 'Impostos (DAS)', energia: 'Energia', ferramentas: 'Ferramentas', outras: 'Outras',
};
const FIN_CANAIS = { direto: 'Direto', whatsapp: 'WhatsApp', instagram: 'Instagram', shopee: 'Shopee', mercadolivre: 'Mercado Livre', feira: 'Feira', outro: 'Outro' };
const FIN_ORIGENS = { instagram: 'Instagram', whatsapp: 'WhatsApp', indicacao: 'Indicação', shopee: 'Shopee', mercadolivre: 'Mercado Livre', feira: 'Feira', outro: 'Outro' };
const FIN_TIPOS = { consumidor: 'Consumidor', empresa: 'Empresa', revenda: 'Revenda' };
// canal de venda sugerido a partir de como o cliente chegou (Indicação não é um canal: vira "Direto")
const FIN_ORIGEM_CANAL = { instagram: 'instagram', whatsapp: 'whatsapp', indicacao: 'direto', shopee: 'shopee', mercadolivre: 'mercadolivre', feira: 'feira', outro: 'outro' };

// ---------------- centavos ----------------
// Reais (número ou texto "12,50") -> centavos inteiros. Arredonda meio-centavo para cima, sem erro de ponto flutuante.
function cent(v) {
  const n = typeof v === 'number' ? v : pnum(v);
  if (!isFinite(n)) return 0;
  return Math.round(Number((n * 100).toPrecision(15)));
}
function reaisDe(c) { return Math.round(c) / 100; }
function finMoedaC(c) { return orcMoeda(reaisDe(c)); }

// ---------------- datas (texto AAAA-MM-DD, sem fuso) ----------------
function finDataValida(iso) {
  const d = orcParseISO(iso);
  return !!d && gISO(d) === iso;
}
function finHoje() { return orcHojeISO(); }
function finMesDe(iso) { return String(iso || '').slice(0, 7); }
function finDataLocal(isoTimestamp) {          // "2026-12-23T01:00:00.000Z" -> data LOCAL "AAAA-MM-DD"
  const d = new Date(isoTimestamp);
  return isNaN(d) ? '' : gISO(d);
}
function finFmtData(iso) { const d = orcParseISO(iso); return d ? orcFmtData(d) : '—'; }
function finDiasEntre(deIso, ateIso) {        // dias corridos de uma data até outra (ateIso - deIso)
  const a = orcParseISO(deIso), b = orcParseISO(ateIso);
  return a && b ? Math.round((b - a) / 86400000) : null;
}
function finUltimoDiaDoMes(ym) { const [a, m] = ym.split('-').map(Number); return new Date(a, m, 0).getDate(); }
function finNomeMes(ym) { const [a, m] = ym.split('-').map(Number); return `${G_MESES[m - 1]}/${a}`; }

// ---------------- migração / saneamento dos dados da gestão ----------------
function gestaoPadrao() {
  return {
    diasCobrar: 3,            // orçamento enviado sem resposta há N dias entra em "Para cobrar"
    diasReativar: 90,         // cliente sem comprar há N dias entra em "Para reativar"
    metaMensal: 0,            // meta de faturamento do mês (R$); 0 = sem meta
    baseMeta: 'competencia',  // 'competencia' (vendas aprovadas no mês) | 'caixa' (recebido no mês)
    meiLimite: null,          // limite anual do MEI (R$) digitado pelo aluno; null = sugestão automática do ano
    meiAlertaPct: 80,         // % do limite a partir do qual o painel avisa
    visao: { orcamentos: 'lista', pedidos: 'lista' },
    mensagens: {},            // só os modelos que o aluno editou (os demais usam o padrão de mensagens.js)
  };
}

function finInteiro(v, padrao, min, max) {
  let n = Math.round(numSeguro(v, padrao, min, max));
  return isFinite(n) ? n : padrao;
}

// Completa/normaliza tudo o que a gestão financeira precisa. Chamado por garantirEstado() (disco, backup, importação).
// Nunca apaga nada: dados antigos só ganham os campos novos.
function garantirGestaoState(st) {
  if (!st || typeof st !== 'object') return st;
  const versaoOrigem = Number(st.versaoDados) || 0;
  const g = st.gestao && typeof st.gestao === 'object' && !Array.isArray(st.gestao) ? st.gestao : {};
  const d = gestaoPadrao();
  st.gestao = Object.assign(d, g);
  const x = st.gestao;
  x.diasCobrar = finInteiro(x.diasCobrar, 3, 1, 365);
  x.diasReativar = finInteiro(x.diasReativar, 90, 7, 3650);
  x.metaMensal = Math.max(0, reaisDe(cent(numSeguro(x.metaMensal, 0, 0))));
  const lim = (x.meiLimite === null || x.meiLimite === '' || x.meiLimite === undefined) ? NaN : pnum(x.meiLimite);
  x.meiLimite = isFinite(lim) && lim > 0 ? reaisDe(cent(lim)) : null;
  x.meiAlertaPct = finInteiro(x.meiAlertaPct, 80, 1, 100);
  if (x.baseMeta !== 'caixa') x.baseMeta = 'competencia';
  const v = x.visao && typeof x.visao === 'object' ? x.visao : {};
  x.visao = { orcamentos: v.orcamentos === 'quadro' ? 'quadro' : 'lista', pedidos: v.pedidos === 'quadro' ? 'quadro' : 'lista' };
  const ms = x.mensagens && typeof x.mensagens === 'object' && !Array.isArray(x.mensagens) ? x.mensagens : {};
  x.mensagens = {};
  Object.keys(ms).forEach((k) => { if (typeof ms[k] === 'string' && ms[k].trim()) x.mensagens[k] = ms[k]; });

  // despesas
  if (!Array.isArray(st.despesas)) st.despesas = [];
  st.despesas = st.despesas.filter((e) => e && typeof e === 'object').map((e) => {
    const data = finDataValida(e.data) ? e.data : finHoje();
    return {
      id: e.id || 'dsp_' + Date.now() + gRid(),
      data,
      categoria: FIN_CATEGORIAS[e.categoria] ? e.categoria : 'outras',
      valor: reaisDe(cent(numSeguro(e.valor, 0, 0))),
      descricao: String(e.descricao == null ? '' : e.descricao),
      recorrente: !!e.recorrente,
      ate: e.recorrente && /^\d{4}-(0[1-9]|1[0-2])$/.test(e.ate || '') ? e.ate : '',
    };
  });

  // clientes
  (st.clientes || []).forEach((c) => {
    if (!c.id) c.id = 'cli_' + Date.now() + gRid();
    if (!FIN_TIPOS[c.tipo]) c.tipo = 'consumidor';
    if (!FIN_ORIGENS[c.origem]) c.origem = '';
    c.anotacoes = String(c.anotacoes == null ? '' : c.anotacoes);
    c.ultimaReativacao = finDataValida(c.ultimaReativacao) ? c.ultimaReativacao : '';
  });

  // orçamentos: data de envio (para o "Para cobrar") e última cobrança
  (st.orcamentos || []).forEach((o) => {
    if (!finDataValida(o.enviadoEm)) o.enviadoEm = (o.status === 'enviado' && finDataValida(o.data)) ? o.data : '';
    o.ultimaCobranca = finDataValida(o.ultimaCobranca) ? o.ultimaCobranca : '';
  });

  // pedidos
  (st.pedidos || []).forEach((p) => {
    const orc = (st.orcamentos || []).find((o) => o.id === p.orcId);
    const eraAntigo = !Array.isArray(p.pagamentos);
    if (eraAntigo) { p.pagamentos = []; p.legado = true; }      // criado antes do controle de recebimentos
    p.pagamentos = p.pagamentos.filter((q) => q && typeof q === 'object').map((q, i) => ({
      id: q.id || 'pg_' + Date.now() + gRid(),
      numero: Math.max(1, Math.round(Number(q.numero)) || (i + 1)),
      data: finDataValida(q.data) ? q.data : finHoje(),
      valor: reaisDe(cent(numSeguro(q.valor, 0, 0))),
      forma: FIN_FORMAS[q.forma] ? q.forma : 'outro',
      obs: String(q.obs == null ? '' : q.obs),
    }));
    if (p.pagamentos.length) p.legado = false;
    if (p.total == null || !isFinite(Number(p.total))) p.total = orc ? orcCalcTotais(orc.itens || [], orc.desconto, orc.frete).total : 0;
    p.total = reaisDe(cent(numSeguro(p.total, 0, 0)));
    if (!p.clienteId) p.clienteId = (orc && orc.clienteId) || '';
    if (!p.clienteId) {
      const nome = String(p.cliente || '').trim().toLowerCase();
      const c = nome ? (st.clientes || []).find((x) => String(x.nome || '').trim().toLowerCase() === nome) : null;
      p.clienteId = c ? c.id : '';
    }
    if (!FIN_CANAIS[p.canal]) p.canal = '';
    p.vencimentoSaldo = finDataValida(p.vencimentoSaldo) ? p.vencimentoSaldo : '';
    p.ultimaCobranca = finDataValida(p.ultimaCobranca) ? p.ultimaCobranca : '';
    if (!finDataValida(p.data)) p.data = finDataLocal(p.criadoEm) || finHoje();
    if (p.entradaSugerida && !(Number(p.entradaSugerida.valor) > 0)) p.entradaSugerida = null;
    if (!p.entradaSugerida) p.entradaSugerida = null;
  });

  st.versaoDados = VERSAO_DADOS;
  return versaoOrigem;
}

// ---------------- pedidos: valor, recebido, saldo, situação ----------------
function finPedidoOrc(p) { return p && p.orcId ? (state.orcamentos || []).find((o) => o.id === p.orcId) : null; }

// Valor do pedido em centavos: o do orçamento (se ainda existir; acompanha edições) ou a cópia guardada.
function finPedTotalC(p) {
  const o = finPedidoOrc(p);
  return cent(o ? gOrcTotal(o) : p.total);
}
function finPagamentosOrdenados(p) {
  return (p.pagamentos || []).slice().sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : (a.numero || 0) - (b.numero || 0)));
}
function finVencimento(p) { return p.vencimentoSaldo || p.entregaPrevista || ''; }

// situação: 'pago' | 'atrasado' | 'parcial' | 'pendente'  (atrasado vale mesmo com pagamento parcial)
function finPedResumo(p, hoje) {
  hoje = hoje || finHoje();
  const totalC = finPedTotalC(p);
  const recebidoC = (p.pagamentos || []).reduce((s, q) => s + cent(q.valor), 0);
  const saldoC = totalC - recebidoC;
  const venc = finVencimento(p);
  let situacao;
  if (saldoC <= 0) situacao = 'pago';
  else if (venc && venc < hoje) situacao = 'atrasado';
  else if (recebidoC > 0) situacao = 'parcial';
  else situacao = 'pendente';
  return { totalC, recebidoC, saldoC, venc, situacao, diasAtraso: situacao === 'atrasado' ? finDiasEntre(venc, hoje) : 0 };
}
const FIN_SITUACAO = { pendente: 'Pendente', parcial: 'Parcial', pago: 'Pago', atrasado: 'Atrasado' };

function finResumoGeral(hoje) {
  hoje = hoje || finHoje();
  const r = { aReceberC: 0, atrasadoC: 0, nAbertos: 0, nAtrasados: 0, nLegado: 0 };
  (state.pedidos || []).forEach((p) => {
    const x = finPedResumo(p, hoje);
    if (x.saldoC > 0) {
      r.aReceberC += x.saldoC; r.nAbertos++;
      if (x.situacao === 'atrasado') { r.atrasadoC += x.saldoC; r.nAtrasados++; }
    }
    if (p.legado && !p.pagamentos.length) r.nLegado++;
  });
  return r;
}

// Recebido (regime de caixa) nas datas que começam com `prefixo` ("2026-12" = mês, "2026" = ano, "" = tudo).
function finRecebidoC(prefixo) {
  let s = 0;
  (state.pedidos || []).forEach((p) => (p.pagamentos || []).forEach((q) => { if ((q.data || '').startsWith(prefixo || '')) s += cent(q.valor); }));
  return s;
}
function finNumRecebimentos(prefixo) {
  let n = 0;
  (state.pedidos || []).forEach((p) => (p.pagamentos || []).forEach((q) => { if ((q.data || '').startsWith(prefixo || '')) n++; }));
  return n;
}

// Entrada sugerida ao criar o pedido: usa o MESMO cálculo do PDF do orçamento (orcEntrada) para bater com o Pix do PDF.
function finEntradaSugerida(orc) {
  const total = gOrcTotal(orc);
  const pct = orc.entradaPct == null ? 100 : orc.entradaPct;
  const e = orcEntrada(total, pct);
  return e.entrada > 0 ? { pct: e.pct, valor: reaisDe(cent(e.entrada)) } : null;
}

// ---------------- vendas por competência (orçamentos aprovados) ----------------
// Total do orçamento com frete (o que o cliente paga) dos aprovados cujo mês de aprovação começa com `prefixo`.
function finVendidoC(prefixo) {
  let s = 0;
  (state.orcamentos || []).forEach((o) => { if (o.status === 'aprovado' && gMesDe(o).startsWith(prefixo || '')) s += cent(gOrcTotal(o)); });
  return s;
}

// ---------------- despesas ----------------
// Ocorrências de despesas em um mês "AAAA-MM": as avulsas do mês + as recorrentes ativas nele.
function finDespesasDoMes(ym) {
  const out = [];
  (state.despesas || []).forEach((d) => {
    if (!d.recorrente) { if (finMesDe(d.data) === ym) out.push({ d, data: d.data, valorC: cent(d.valor), repete: false }); return; }
    const ini = finMesDe(d.data);
    if (ym < ini || (d.ate && ym > d.ate)) return;
    const dia = Math.min(Number(d.data.slice(8, 10)), finUltimoDiaDoMes(ym));
    out.push({ d, data: `${ym}-${String(dia).padStart(2, '0')}`, valorC: cent(d.valor), repete: true });
  });
  return out.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}
function finDespesasTotalC(ym) { return finDespesasDoMes(ym).reduce((s, x) => s + x.valorC, 0); }
function finMesesDoAno(ano) { return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`); }
// Ocorrências em um período: 'AAAA-MM' (mês), 'AAAA' (ano) ou '' (tudo, até o mês atual).
function finDespesasPeriodo(periodo) {
  if (/^\d{4}-\d{2}$/.test(periodo)) return finDespesasDoMes(periodo);
  let meses;
  if (/^\d{4}$/.test(periodo)) meses = finMesesDoAno(periodo);
  else {
    const todas = (state.despesas || []).map((d) => finMesDe(d.data)).sort();
    meses = [];
    if (todas.length) { const fim = finHoje().slice(0, 7); for (let m = todas[0]; m <= fim; m = gMesAnterior(m, -1)) meses.push(m); }
  }
  return meses.flatMap(finDespesasDoMes);
}
function finDespesasPorCategoriaC(ym) {
  const r = {};
  finDespesasDoMes(ym).forEach((x) => { r[x.d.categoria] = (r[x.d.categoria] || 0) + x.valorC; });
  return r;
}

// ---------------- MEI ----------------
// Limites do curso (Trilha 1 · Módulo 8, aula 8.1; Trilha 2 · Módulo 5, aula 5.1): R$ 81.000 até 2026;
// (valores do curso, sem citar norma: confirmar a lei vigente): R$ 110.000 em 2027 e R$ 140.000 a partir de 2028. É só uma SUGESTÃO:
// o campo em Configurações é editável e o aluno deve conferir o valor vigente.
function finMeiLimiteSugerido(ano) { return ano <= 2026 ? 81000 : (ano === 2027 ? 110000 : 140000); }
function finMeiLimite(ano) {
  const v = state.gestao && state.gestao.meiLimite;
  return v > 0 ? v : finMeiLimiteSugerido(ano);
}
// faturamento acumulado do ano, na base escolhida em Configurações (competência ou caixa), em centavos
function finFaturamentoAnoC(ano) {
  return state.gestao.baseMeta === 'caixa' ? finRecebidoC(String(ano)) : finVendidoC(String(ano));
}
function finFaturamentoMesC(ym) {
  return state.gestao.baseMeta === 'caixa' ? finRecebidoC(ym) : finVendidoC(ym);
}

// ---------------- canais de venda ----------------
// Pedidos criados em `prefixo` ("AAAA-MM", "AAAA" ou ""), agrupados por canal: { canal: { n, totalC } }.
function finVendasPorCanal(prefixo) {
  const r = {};
  (state.pedidos || []).forEach((p) => {
    if (!(p.data || '').startsWith(prefixo || '')) return;
    const k = p.canal || '';
    const x = r[k] || (r[k] = { n: 0, totalC: 0 });
    x.n++; x.totalC += finPedTotalC(p);
  });
  return r;
}

// ---------------- clientes ----------------
function finNormNome(t) { return String(t || '').trim().toLowerCase(); }
function finPedidosDoCliente(c) {
  return (state.pedidos || []).filter((p) => (p.clienteId ? p.clienteId === c.id : finNormNome(p.cliente) === finNormNome(c.nome)));
}
function finClienteStats(c, hoje) {
  hoje = hoje || finHoje();
  const ps = finPedidosDoCliente(c);
  let totalC = 0, saldoC = 0, ultima = '';
  ps.forEach((p) => {
    const r = finPedResumo(p, hoje);
    totalC += r.totalC; if (r.saldoC > 0) saldoC += r.saldoC;
    if (p.data > ultima) ultima = p.data;
  });
  const n = ps.length;
  return { n, totalC, ticketC: n ? Math.round(totalC / n) : 0, ultima, saldoC, diasSemComprar: ultima ? finDiasEntre(ultima, hoje) : null };
}

// ---------------- orçamentos: funil ----------------
// Dias desde o último contato (envio ou cobrança) de um orçamento enviado. null se não está "enviado".
function finOrcDiasSemResposta(o, hoje) {
  if (o.status !== 'enviado') return null;
  hoje = hoje || finHoje();
  const ref = [o.enviadoEm, o.ultimaCobranca].filter(Boolean).sort().pop() || o.data;
  return finDiasEntre(ref, hoje);
}
function finOrcParaCobrar(hoje) {
  const n = state.gestao.diasCobrar;
  return (state.orcamentos || []).map((o) => ({ o, dias: finOrcDiasSemResposta(o, hoje) }))
    .filter((x) => x.dias != null && x.dias >= n).sort((a, b) => b.dias - a.dias);
}
function finClientesParaReativar(hoje) {
  const n = state.gestao.diasReativar;
  hoje = hoje || finHoje();
  return (state.clientes || []).map((c) => ({ c, st: finClienteStats(c, hoje) }))
    .filter((x) => {
      if (!x.st.n || x.st.diasSemComprar == null || x.st.diasSemComprar < n) return false;
      if (x.c.ultimaReativacao) { const d = finDiasEntre(x.c.ultimaReativacao, hoje); if (d != null && d < n) return false; }
      return true;
    }).sort((a, b) => b.st.diasSemComprar - a.st.diasSemComprar);
}

// ---------------- valor por extenso (recibo) ----------------
const _EXT_U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const _EXT_D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const _EXT_C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function _ext999(n) {
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, partes = [];
  if (c) partes.push(_EXT_C[c]);
  if (r) {
    if (r < 20) partes.push(_EXT_U[r]);
    else { const dz = Math.floor(r / 10), u = r % 10; partes.push(_EXT_D[dz] + (u ? ' e ' + _EXT_U[u] : '')); }
  }
  return partes.join(' e ');
}
// Número inteiro (0 a 999.999.999) por extenso. Regra do "e": entra antes do último bloco quando ele é menor que 100 ou centena exata.
function extensoInteiro(n) {
  n = Math.floor(Number(n) || 0);
  if (n === 0) return 'zero';
  const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1e3), un = n % 1e3;
  const blocos = [];
  if (mi) blocos.push({ v: mi, t: _ext999(mi) + (mi === 1 ? ' milhão' : ' milhões') });
  if (mil) blocos.push({ v: mil, t: (mil === 1 ? 'mil' : _ext999(mil) + ' mil') });
  if (un) blocos.push({ v: un, t: _ext999(un) });
  return blocos.map((b, i) => (i === 0 ? '' : ((b.v < 100 || b.v % 100 === 0) ? ' e ' : ' ')) + b.t).join('');
}
// 123456 centavos -> "mil duzentos e trinta e quatro reais e cinquenta e seis centavos"
function extensoMoeda(centavos) {
  const c = Math.max(0, Math.round(Number(centavos) || 0));
  const reais = Math.floor(c / 100), cts = c % 100;
  const partes = [];
  if (reais > 0 || cts === 0) partes.push(extensoInteiro(reais) + ((reais >= 1e6 && reais % 1e6 === 0) ? ' de reais' : (reais === 1 ? ' real' : ' reais')));
  if (cts > 0) partes.push(extensoInteiro(cts) + (cts === 1 ? ' centavo' : ' centavos'));
  return partes.join(' e ');
}

// ---------------- CSV para o contador ----------------
// UTF-8 com BOM (o Excel abre com acentos certos), separador ";" e números no padrão brasileiro (1234,56).
function csvNumC(c) { const n = Math.round(c); const s = (Math.abs(n) / 100).toFixed(2).replace('.', ','); return (n < 0 ? '-' : '') + s; }
function csvData(iso) { return finDataValida(iso) ? finFmtData(iso) : ''; }
// Texto: aspas duplicadas quando preciso; e, para o Excel não "executar" um texto que começa com = + - @, coloca um apóstrofo antes.
function csvTexto(v) {
  let t = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t]/.test(t)) t = "'" + t;
  return /[;"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function csvMontar(cabecalho, linhas) {
  return '\uFEFF' + [cabecalho.join(';')].concat(linhas.map((l) => l.join(';'))).join('\r\n') + '\r\n';
}
function finNomeClientePedido(p) { return p.cliente || ''; }

// `periodo`: 'AAAA-MM', 'AAAA' ou '' (tudo). Cada função devolve o texto do CSV.
function csvPedidos(periodo, hoje) {
  const linhas = (state.pedidos || []).filter((p) => (p.data || '').startsWith(periodo || '')).sort((a, b) => a.numero - b.numero).map((p) => {
    const r = finPedResumo(p, hoje);
    return [orcPad(p.numero), csvData(p.data), csvTexto(finNomeClientePedido(p)), p.orcNumero ? orcPad(p.orcNumero) : '', csvTexto(G_PED_STATUS[p.status] || p.status),
      csvTexto(FIN_CANAIS[p.canal] || ''), csvData(p.entregaPrevista), csvData(r.venc), csvNumC(r.totalC), csvNumC(r.recebidoC), csvNumC(Math.max(0, r.saldoC)), FIN_SITUACAO[r.situacao]];
  });
  return csvMontar(['Pedido', 'Data', 'Cliente', 'Orçamento', 'Situação do pedido', 'Canal de venda', 'Entrega prevista', 'Vencimento do saldo', 'Valor total', 'Recebido', 'Saldo', 'Pagamento'], linhas);
}
function csvRecebimentos(periodo) {
  const linhas = [];
  (state.pedidos || []).forEach((p) => (p.pagamentos || []).forEach((q) => {
    if ((q.data || '').startsWith(periodo || '')) linhas.push({ q, p });
  }));
  linhas.sort((a, b) => (a.q.data < b.q.data ? -1 : a.q.data > b.q.data ? 1 : a.p.numero - b.p.numero || a.q.numero - b.q.numero));
  return csvMontar(['Data', 'Pedido', 'Cliente', 'Forma de pagamento', 'Valor', 'Observação'],
    linhas.map(({ q, p }) => [csvData(q.data), orcPad(p.numero), csvTexto(finNomeClientePedido(p)), csvTexto(FIN_FORMAS[q.forma]), csvNumC(cent(q.valor)), csvTexto(q.obs)]));
}
function csvDespesas(periodo) {
  return csvMontar(['Data', 'Categoria', 'Descrição', 'Valor', 'Recorrente'],
    finDespesasPeriodo(periodo).map((x) => [csvData(x.data), csvTexto(FIN_CATEGORIAS[x.d.categoria]), csvTexto(x.d.descricao), csvNumC(x.valorC), x.d.recorrente ? 'Sim' : 'Não']));
}
function csvClientes(hoje) {
  const linhas = (state.clientes || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR')).map((c) => {
    const s = finClienteStats(c, hoje);
    return [csvTexto(c.nome), csvTexto(c.telefone), csvTexto(c.email), csvTexto(c.doc), csvTexto(c.endereco), csvTexto(FIN_TIPOS[c.tipo]), csvTexto(FIN_ORIGENS[c.origem] || ''),
      String(s.n), csvNumC(s.totalC), csvNumC(s.ticketC), csvData(s.ultima), csvNumC(s.saldoC)];
  });
  return csvMontar(['Nome', 'Telefone', 'E-mail', 'CPF/CNPJ', 'Endereço', 'Tipo', 'Origem', 'Pedidos', 'Total comprado', 'Ticket médio', 'Última compra', 'Saldo a receber'], linhas);
}
