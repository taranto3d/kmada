// ============================================================
// Mensagens prontas (cobrança, aviso de pedido pronto, pós-venda, reativação) e acompanhamento.
//
// - Modelos de texto com variáveis {cliente}, {valor}... Os padrões ficam aqui; o que o aluno editar em
//   Configurações → Gestão fica em state.gestao.mensagens (só o que foi alterado).
// - "Copiar mensagem" copia para a área de transferência; "Abrir WhatsApp" abre
//   https://wa.me/55<telefone>?text=… no navegador padrão (Neutralino.os.open) SOMENTE quando o usuário clica.
//   Nada é enviado automaticamente e nenhum dado sai do programa por conta própria.
// - Ao copiar/abrir, o programa anota a data do contato (orçamento: ultimaCobranca; pedido: ultimaCobranca;
//   cliente: ultimaReativacao) para o item sair de "Para cobrar"/"Para reativar" por alguns dias.
// Carregado depois do gestao.js (usa gModal/gBotao).
// ============================================================

const MSG_MODELOS = {
  cobrancaOrcamento: {
    titulo: 'Cobrança de orçamento',
    contexto: 'orcamento',
    texto: 'Olá, {primeiroNome}! Tudo bem? Aqui é da {negocio}. Passando para saber se você conseguiu ver o orçamento Nº {orcamento}, no valor de {valor}, válido até {validade}. Se quiser ajustar algo (cor, quantidade, prazo), é só me avisar. Fico à disposição!',
  },
  pedidoPronto: {
    titulo: 'Aviso de pedido pronto',
    contexto: 'pedido',
    texto: 'Olá, {primeiroNome}! Boas notícias: o seu pedido Nº {pedido} ficou pronto. Vamos combinar a retirada ou a entrega? Qualquer dúvida, estou à disposição. {negocio}',
  },
  cobrancaSaldo: {
    titulo: 'Cobrança de saldo',
    contexto: 'pedido',
    texto: 'Olá, {primeiroNome}! Tudo bem? Passando para lembrar do saldo de {saldo} do pedido Nº {pedido}, com vencimento em {vencimento}. Para pagar por Pix, a chave é: {pix}. Quando pagar, me envie o comprovante, por favor. Obrigado! {negocio}',
  },
  posVenda: {
    titulo: 'Pós-venda e avaliação',
    contexto: 'pedido',
    texto: 'Olá, {primeiroNome}! Aqui é da {negocio}. O seu pedido Nº {pedido} chegou direitinho? Se puder, conte para mim o que achou: a sua opinião ajuda muito um negócio pequeno como o nosso. Se houver qualquer problema, me avise que resolvemos. Obrigado pela confiança!',
  },
  reativacao: {
    titulo: 'Reativação de cliente',
    contexto: 'cliente',
    texto: 'Olá, {primeiroNome}! Faz um tempo ({dias} dias) desde o seu último pedido na {negocio}. Tenho novidades e posso fazer um novo orçamento sob medida para você. Quer ver o que há de novo ou repetir aquele pedido? Estou à disposição!',
  },
};

// Variáveis disponíveis (mostradas em Configurações → Gestão).
const MSG_VARIAVEIS = [
  ['{cliente}', 'nome completo do cliente'], ['{primeiroNome}', 'primeiro nome'], ['{negocio}', 'nome do seu negócio'],
  ['{valor}', 'valor total do orçamento ou do pedido'], ['{entrada}', 'valor da entrada do orçamento'], ['{saldo}', 'saldo ainda a receber do pedido'],
  ['{orcamento}', 'número do orçamento'], ['{pedido}', 'número do pedido'], ['{prazo}', 'prazo do orçamento ou entrega prevista do pedido'],
  ['{validade}', 'data de validade do orçamento'], ['{vencimento}', 'vencimento do saldo do pedido'], ['{pix}', 'sua chave Pix'],
  ['{dias}', 'dias desde o envio do orçamento ou desde a última compra'],
];

function msgModeloTexto(chave) {
  const m = state && state.gestao && state.gestao.mensagens && state.gestao.mensagens[chave];
  return m && m.trim() ? m : MSG_MODELOS[chave].texto;
}

// Modelos que fazem sentido para o contexto aberto ({orcId} | {pedId} | {cliId}).
function msgModelosDoContexto(ctx) {
  if (ctx.orcId) return ['cobrancaOrcamento'];
  if (ctx.pedId) return ['pedidoPronto', 'cobrancaSaldo', 'posVenda'];
  return ['reativacao', 'posVenda'];
}

function msgResolver(ctx) {
  const peds = state.pedidos || [];
  let orc = ctx.orcId ? state.orcamentos.find((o) => o.id === ctx.orcId) : null;
  let ped = ctx.pedId ? peds.find((p) => p.id === ctx.pedId) : null;
  let cli = ctx.cliId ? (state.clientes || []).find((c) => c.id === ctx.cliId) : null;
  if (ped && !orc) orc = finPedidoOrc(ped);
  if (!cli && ped && ped.clienteId) cli = (state.clientes || []).find((c) => c.id === ped.clienteId);
  if (!cli && orc && orc.clienteId) cli = (state.clientes || []).find((c) => c.id === orc.clienteId);
  if (cli && !ped && !orc) {                                  // cliente: usa o último pedido dele
    ped = finPedidosDoCliente(cli).sort((a, b) => (a.data < b.data ? 1 : -1))[0] || null;
    if (ped) orc = finPedidoOrc(ped);
  }
  return { orc, ped, cli };
}

function msgVariaveis(ctx) {
  const { orc, ped, cli } = msgResolver(ctx);
  const cfg = state.orcamentoConfig || {};
  const hoje = finHoje();
  const nome = (cli && cli.nome) || (ped && ped.cliente) || (orc && orc.cliente && orc.cliente.nome) || '';
  const v = {
    cliente: nome || 'cliente',
    primeiroNome: (nome.trim().split(/\s+/)[0]) || 'tudo bem',
    negocio: cfg.empresa || 'nossa loja',
    pix: (cfg.pixChave && pixClassificaChave(cfg.pixChave).ok ? pixNormalizaChave(cfg.pixChave) : '[chave Pix]'),
  };
  if (orc) {
    const total = gOrcTotal(orc);
    v.orcamento = orcPad(orc.numero); v.valor = orcMoeda(total);
    v.entrada = orcMoeda(orcEntrada(total, orc.entradaPct == null ? 100 : orc.entradaPct).entrada);
    v.validade = orcFmtData(gOrcValidoAte(orc)); v.prazo = orc.prazo || '';
    v.saldo = orcMoeda(total);
    const d = finOrcDiasSemResposta(orc, hoje); if (d != null) v.dias = String(d);
  }
  if (ped) {
    const r = finPedResumo(ped, hoje);
    v.pedido = orcPad(ped.numero); v.valor = finMoedaC(r.totalC); v.saldo = finMoedaC(Math.max(0, r.saldoC));
    v.vencimento = finFmtData(r.venc); v.prazo = finFmtData(ped.entregaPrevista);
    if (!orc) v.orcamento = ped.orcNumero ? orcPad(ped.orcNumero) : '';
    if (cli) { const s = finClienteStats(cli, hoje); if (s.diasSemComprar != null) v.dias = String(s.diasSemComprar); }
  }
  return v;
}

// Troca {variavel} pelo valor; variáveis desconhecidas ficam como estão.
function msgRender(texto, vars) {
  return String(texto || '').replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? vars[k] : m));
}

// Telefone brasileiro -> número do wa.me (55 + DDD + número). '' se não parece um telefone.
function msgTelefoneWa(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(d)) return d;
  if (/^\d{10,11}$/.test(d)) return '55' + d;
  return '';
}
function msgUrlWhatsApp(tel, texto) {
  const n = msgTelefoneWa(tel);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : '';
}
const MSG_URL_MAX = 1900;   // acima disso o link pode falhar: nesse caso só copiamos

// Copia para a área de transferência (API moderna; se falhar, o método antigo).
async function msgCopiar(texto) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(texto); return true; }
  } catch (e) { /* tenta o método antigo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return !!ok;
  } catch (e) { return false; }
}

// Anota o contato feito (só se a edição estiver liberada — copiar a mensagem nunca é bloqueado).
function msgRegistrarContato(ctx, modelo) {
  if (!podeEditar()) return;
  const { orc, ped, cli } = msgResolver(ctx);
  const hoje = finHoje();
  if (modelo === 'cobrancaOrcamento' && orc) orc.ultimaCobranca = hoje;
  else if (modelo === 'cobrancaSaldo' && ped) ped.ultimaCobranca = hoje;
  else if (modelo === 'reativacao' && cli) cli.ultimaReativacao = hoje;
  else return;
  scheduleSave();
  gestaoAtualizar();
}

function abrirMensagem(ctx, modeloInicial) {
  if (!guardaRecurso('funil')) return null;      // mensagens prontas e WhatsApp: Premium (cobrança e funil)
  const { orc, ped, cli } = msgResolver(ctx);
  const nome = (cli && cli.nome) || (ped && ped.cliente) || (orc && orc.cliente && orc.cliente.nome) || 'cliente';
  const tel = (cli && cli.telefone) || (orc && orc.cliente && orc.cliente.telefone) || '';
  const modelos = msgModelosDoContexto(ctx);
  const atual = modelos.includes(modeloInicial) ? modeloInicial : modelos[0];
  const m = gModal('Mensagem para ' + nome, 560);
  const waOk = !!msgTelefoneWa(tel);
  m.body.innerHTML = `
    <div class="field-row"><label for="msg-modelo">Modelo ${Q('mensagens')}</label>
      <select id="msg-modelo" data-leitura-ok>${modelos.map((k) => `<option value="${k}"${k === atual ? ' selected' : ''}>${escapeHtml(MSG_MODELOS[k].titulo)}</option>`).join('')}</select></div>
    <div class="field-row"><label for="msg-texto">Mensagem (você pode ajustar antes de enviar)</label><textarea id="msg-texto" rows="8" data-leitura-ok></textarea></div>
    <p class="hint" id="msg-para">${waOk ? `Para: ${escapeHtml(nome)} · ${escapeHtml(tel)}` : `${escapeHtml(nome)} está sem um telefone válido cadastrado. Copie a mensagem e envie pelo canal que preferir, ou edite o cliente e informe o WhatsApp (com DDD).`}</p>
    <p class="hint" id="msg-status" role="status" aria-live="polite"></p>
    <p class="hint"><button type="button" class="link-btn" id="msg-editar-modelos">Editar os modelos de mensagem</button></p>`;
  const sel = m.body.querySelector('#msg-modelo'), ta = m.body.querySelector('#msg-texto'), st = m.body.querySelector('#msg-status');
  const preencher = () => { ta.value = msgRender(msgModeloTexto(sel.value), msgVariaveis(ctx)); st.textContent = ''; };
  preencher();
  sel.addEventListener('change', preencher);
  m.body.querySelector('#msg-editar-modelos').addEventListener('click', () => {
    m.fechar(); irParaView('config');
    const alvo = document.getElementById('cfg-gestao'); if (alvo) { alvo.scrollIntoView({ block: 'start' }); const d = alvo.querySelector('details'); if (d) d.open = true; }
  });
  gBotao(m.footer, 'Fechar', 'ghost-btn', m.fechar);
  const bWa = gBotao(m.footer, 'Abrir WhatsApp', 'ghost-btn', async () => {
    const url = msgUrlWhatsApp(tel, ta.value);
    if (!url) { st.textContent = 'Sem telefone válido: use “Copiar mensagem”.'; return; }
    if (url.length > MSG_URL_MAX) {
      const ok = await msgCopiar(ta.value);
      st.textContent = ok ? 'A mensagem é longa demais para o link do WhatsApp. Copiei o texto: abra o WhatsApp e cole.' : 'A mensagem é longa demais para o link do WhatsApp. Reduza o texto.';
      if (ok) msgRegistrarContato(ctx, sel.value);
      return;
    }
    let aberto = false;
    try { await Neutralino.os.open(url); aberto = true; } catch (e) { console.error('Falha ao abrir o WhatsApp', e); }
    if (aberto) { st.textContent = 'Abrindo o WhatsApp no navegador. Confira o texto e envie por lá.'; msgRegistrarContato(ctx, sel.value); }
    else {
      const ok = await msgCopiar(ta.value);
      st.textContent = ok ? 'Não consegui abrir o WhatsApp. A mensagem foi copiada: abra o WhatsApp e cole.' : 'Não consegui abrir o WhatsApp nem copiar. Selecione o texto e copie com Ctrl+C.';
    }
  });
  if (!waOk) { bWa.disabled = true; bWa.title = 'Cadastre um telefone com DDD para o cliente'; }
  const bCopiar = gBotao(m.footer, 'Copiar mensagem', 'primary-btn', async () => {
    const ok = await msgCopiar(ta.value);
    st.textContent = ok ? 'Mensagem copiada. Cole no WhatsApp, e-mail ou onde preferir.' : 'Não consegui copiar. Selecione o texto e use Ctrl+C.';
    if (ok) msgRegistrarContato(ctx, sel.value);
  });
  bCopiar.id = 'msg-copiar'; bWa.id = 'msg-whatsapp';
  ta.focus();
  return m;
}
