// ============================================================
// Recibo simples em PDF de um recebimento de pedido.
// Documento NEUTRO do aluno: usa só a marca do NEGÓCIO dele (nome, logo e contatos de Configurações → Meu negócio),
// sem a marca do programa. Não é nota fiscal e diz isso no rodapé.
// Reaproveita de orcamento.js (sem alterá-lo): pdfTexto, orcLogoParaPdf, orcAbrirArquivo, orcPastaPdfs.
// Salvo em <pasta dos dados>/recibos/.
// ============================================================

async function gerarPdfRecibo(ped, pg) {
  const jsPDF = window.jspdf && window.jspdf.jsPDF;
  if (!jsPDF) throw new Error('Biblioteca de PDF não carregou.');
  const cfg = state.orcamentoConfig;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  {   // todo texto passa pelo filtro de caracteres do PDF (como no orçamento)
    const t0 = doc.text.bind(doc), sp0 = doc.splitTextToSize.bind(doc), w0 = doc.getTextWidth.bind(doc);
    const limpa = (t) => (Array.isArray(t) ? t.map(pdfTexto) : pdfTexto(t));
    doc.text = (t, ...r) => t0(limpa(t), ...r);
    doc.splitTextToSize = (t, ...r) => sp0(limpa(t), ...r);
    doc.getTextWidth = (t) => w0(limpa(t));
  }
  const W = 210, M = 20;
  const DARK = [34, 34, 42], GREY = [105, 105, 115], LIGHT = [243, 243, 245], LINE = [200, 200, 206];
  const setC = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const nomeNegocio = cfg.empresa || 'Meu negócio';
  const ordem = finPagamentosOrdenados(ped);
  const idx = ordem.findIndex((q) => q.id === pg.id);
  const ateAquiC = ordem.slice(0, idx + 1).reduce((s, q) => s + cent(q.valor), 0);
  const totalC = finPedTotalC(ped);
  const saldoC = totalC - ateAquiC;
  const valorC = cent(pg.valor);
  const numero = `${orcPad(ped.numero)}-${String(pg.numero || idx + 1).padStart(2, '0')}`;
  const cli = (state.clientes || []).find((c) => c.id === ped.clienteId) || (finPedidoOrc(ped) || {}).cliente || {};

  let y = M;
  // ---- cabeçalho: logo + negócio | RECIBO ----
  const logo = await orcLogoParaPdf();
  let textX = M;
  if (logo) {
    let lh = 22, lw = lh * (logo.w / logo.h);
    if (lw > 50) { lw = 50; lh = lw * (logo.h / logo.w); }
    doc.addImage(logo.data, logo.tipo, M, y, lw, lh);
    textX = M + lw + 5;
  }
  doc.setFont('helvetica', 'bold'); setC(DARK);
  let fs = 16; doc.setFontSize(fs);
  while (fs > 10 && doc.getTextWidth(nomeNegocio) > W - M - 60 - textX) { fs -= 1; doc.setFontSize(fs); }
  doc.text(nomeNegocio, textX, y + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); setC(GREY);
  let cy = y + 12.5;
  [cfg.telefone, cfg.email, cfg.instagram, cfg.cidade].filter(Boolean).forEach((c) => { doc.text(String(c), textX, cy); cy += 4.3; });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); setC(DARK);
  doc.text('RECIBO', W - M, y + 7, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setC(GREY);
  doc.text(`Nº ${numero}`, W - M, y + 13, { align: 'right' });
  doc.text(`Data: ${finFmtData(pg.data)}`, W - M, y + 18, { align: 'right' });
  y = Math.max(cy, y + 24) + 3;
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.4); doc.line(M, y, W - M, y);
  y += 9;

  // ---- valor ----
  doc.setFillColor(LIGHT[0], LIGHT[1], LIGHT[2]); doc.roundedRect(M, y, W - 2 * M, 22, 2, 2, 'F');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); setC(GREY);
  doc.text('VALOR RECEBIDO', M + 5, y + 6.5);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); setC(DARK);
  doc.text(orcMoeda(pg.valor), M + 5, y + 15);
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9); setC(GREY);
  const ext = doc.splitTextToSize('(' + extensoMoeda(valorC) + ')', W - 2 * M - 70);
  doc.text(ext, W - M - 5, y + 9, { align: 'right' });
  y += 22 + 8;

  // ---- texto do recibo ----
  const docCli = cli.doc ? `, CPF/CNPJ ${cli.doc}` : '';
  const itens = (ped.itens || []).map((it) => `${it.qtd}x ${it.nome}`).join('; ');
  const corpo = `Recebi de ${ped.cliente || cli.nome || 'cliente'}${docCli}, a importância de ${orcMoeda(pg.valor)} (${extensoMoeda(valorC)}), por meio de ${FIN_FORMAS[pg.forma] || 'outro'}, em ${finFmtData(pg.data)}, referente ao pedido Nº ${orcPad(ped.numero)}${ped.orcNumero ? ` (orçamento Nº ${orcPad(ped.orcNumero)})` : ''}.`;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); setC(DARK);
  const ls = doc.splitTextToSize(corpo, W - 2 * M);
  ls.forEach((l) => { doc.text(l, M, y); y += 5.8; });
  y += 2;
  if (itens) {
    doc.setFontSize(9.5); setC(GREY);
    const li = doc.splitTextToSize('Itens do pedido: ' + itens, W - 2 * M);
    li.forEach((l) => { doc.text(l, M, y); y += 4.6; });
    y += 1;
  }
  if (pg.obs) {
    doc.setFontSize(9.5); setC(GREY);
    doc.splitTextToSize('Observação: ' + pg.obs, W - 2 * M).forEach((l) => { doc.text(l, M, y); y += 4.6; });
  }
  y += 5;

  // ---- resumo do pedido ----
  const linhas = [['Valor total do pedido', orcMoeda(reaisDe(totalC))], ['Total recebido até este recibo', orcMoeda(reaisDe(ateAquiC))],
    [saldoC > 0 ? 'Saldo restante' : (saldoC < 0 ? 'Recebido a mais' : 'Situação'), saldoC > 0 ? orcMoeda(reaisDe(saldoC)) : (saldoC < 0 ? orcMoeda(reaisDe(-saldoC)) : 'Pedido quitado')]];
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.2);
  linhas.forEach(([r, v], i) => {
    doc.line(M, y - 4.2, W - M, y - 4.2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setC(GREY); doc.text(r, M + 1, y);
    doc.setFont('helvetica', i === 2 ? 'bold' : 'normal'); setC(DARK); doc.text(v, W - M - 1, y, { align: 'right' });
    y += 7;
  });
  doc.line(M, y - 4.2, W - M, y - 4.2);
  y += 16;

  // ---- local, data e assinatura ----
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setC(DARK);
  doc.text(`${cfg.cidade ? cfg.cidade + ', ' : ''}${finFmtData(pg.data)}`, M, y);
  y += 20;
  doc.setDrawColor(DARK[0], DARK[1], DARK[2]); doc.setLineWidth(0.3);
  doc.line(M + 40, y, W - M - 40, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(nomeNegocio, W / 2, y + 5, { align: 'center' });
  y += 20;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); setC(GREY);
  doc.text('Recibo simples de pagamento. Não substitui nota fiscal.', W / 2, y, { align: 'center' });
  return doc.output('arraybuffer');
}

function reciboNomeArquivo(ped, pg) {
  const nome = String(ped.cliente || 'cliente').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'cliente';
  return `Recibo_${orcPad(ped.numero)}-${String(pg.numero || 1).padStart(2, '0')}_${nome}.pdf`;
}

async function reciboGerarEAbrir(pedId, pgId) {
  if (!guardaRecurso('recebimentos')) return;      // recibo em PDF: Premium (recebimentos)
  const ped = (state.pedidos || []).find((p) => p.id === pedId);
  const pg = ped && (ped.pagamentos || []).find((q) => q.id === pgId);
  if (!ped || !pg) throw new Error('Recebimento não encontrado.');
  const bytes = await gerarPdfRecibo(ped, pg);
  const dir = dataFolderPath + '/recibos';
  try { await Neutralino.filesystem.createDirectory(dir); } catch (e) { /* já existe */ }
  const caminho = dir + '/' + reciboNomeArquivo(ped, pg);
  await Neutralino.filesystem.writeBinaryFile(caminho, bytes);
  await Neutralino.filesystem.getStats(caminho);          // confirma que o arquivo existe antes de dizer que salvou
  const abriu = await orcAbrirArquivo(caminho);
  alert((abriu ? 'Recibo gerado e aberto.\n\n' : 'Recibo gerado, mas não consegui abri-lo automaticamente.\n\n') + 'Arquivo salvo em:\n' + caminho.replace(/\//g, '\\'));
  return caminho;
}
