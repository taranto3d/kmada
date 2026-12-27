// ============================================================
// Guia passo a passo completo (aba Ajuda) e "Descobrir minha margem".
//
// O guia explica cada etapa em linguagem simples e deixa o usuário preencher tudo ali mesmo: negócio e PDF, impressoras e horas de uso,
// materiais, energia, tempo, custos fixos, embalagem, falhas e impostos, margem, primeiro produto, cliente, orçamento e pedido.
// Tudo é gravado na hora (state.settings / state.orcamentoConfig); dá para sair e continuar depois (o passo fica em config-local.json).
//
// "Descobrir minha margem": o usuário escolhe (ou cadastra) um produto que JÁ vende, diz por quanto vende e o programa mostra o
// custo real, o lucro e a margem de hoje. Muita gente descobre ali que está no prejuízo.
// ============================================================

// ---------------------------------------------------------------- margem
const MARGEM_OPCOES = [30, 50, 80, 100, 150];
let margemAssistPend = null;        // { antes: n de produtos, aoUsar } enquanto o usuário cadastra um produto para o assistente

// Análise de um produto vendido por `precoPago` (o que o cliente paga pela peça, sem frete). Tira os impostos/taxas para achar o preço
// "de tabela" (o mesmo que o programa chama de preço de venda) e compara com o custo de produção.
function margemAnalise(obj, precoPago) {
  const s = state.settings;
  const b = calcularCusto(obj, s);
  const tx = (Number(s.impostoVendas) || 0) / 100;
  const porDentro = !!s.impostoPorDentro && tx < 1;
  const venda = porDentro ? precoPago * (1 - tx) : precoPago / (1 + tx);   // preço antes de impostos/taxas
  const custo = b.subtotal;
  const lucro = venda - custo;
  return {
    b, custo, venda, lucro, imposto: precoPago - venda,
    markup: custo > 0 ? (lucro / custo) * 100 : null,
    sobrePreco: precoPago > 0 ? (lucro / precoPago) * 100 : 0,
    minimo: porDentro ? custo / (1 - tx) : custo * (1 + tx),         // preço pago que só empata (lucro zero)
  };
}
// Preço que o cliente pagaria com uma margem de `m`% sobre o custo (mesma conta do programa).
function margemPrecoCom(custo, m) {
  const s = state.settings;
  const tx = (Number(s.impostoVendas) || 0) / 100;
  const venda = custo * (1 + m / 100);
  return (!!s.impostoPorDentro && tx < 1) ? venda / (1 - tx) : venda * (1 + tx);
}

function margemAplicar(valor) {
  if (!guardaEdicao()) return false;
  const v = Math.max(0, Math.round(valor * 10) / 10);
  state.settings.margem = v;
  scheduleSave();
  if (typeof renderConfigForm === 'function') renderConfigForm();
  if (typeof renderAllObjetosGrids === 'function') renderAllObjetosGrids();
  ['onb-margem', 'gd-margem'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = nv(v); });
  if (typeof gdAtualizarExemploMargem === 'function') gdAtualizarExemploMargem();
  avisoToast(`Margem de ${fmtNumBR(v)}% aplicada nas Configurações.`, 'ok');
  return true;
}

function margemAssistente(opts) {
  opts = opts || {};
  if (!state || !Array.isArray(state.objetos)) return;
  const lista = state.objetos;
  const m = gModal('Descobrir minha margem de lucro', 700);
  m.ov.style.zIndex = '260';
  let sel = opts.objId && lista.some((o) => o.id === opts.objId) ? opts.objId : '';
  const c = (o) => fmtR$(calcularCusto(o, state.settings).subtotal);
  const opcoes = lista.map((o) => `<option value="${escapeAttr(o.id)}"${o.id === sel ? ' selected' : ''}>${escapeHtml(o.nome || 'Sem nome')}${o.exemplo ? ' (exemplo)' : ''} — custa ${c(o)}</option>`).join('');
  m.body.innerHTML = `
    <p class="guia-intro">Escolha <strong>um produto que você já vende</strong> e diga <strong>por quanto você vende hoje</strong>. O programa calcula o custo real dele (material, energia, desgaste da impressora, seu tempo, embalagem, falhas e custos fixos) e mostra quanto sobra de lucro e qual é a sua margem atual.</p>
    <div class="field-grid">
      <div class="field-row"><label for="mg-prod">Produto</label>
        <select id="mg-prod"><option value="">— escolha —</option>${opcoes}</select></div>
      <div class="field-row"><label for="mg-preco">Por quanto você vende <span class="unit">R$ por peça</span></label>
        <input type="text" inputmode="decimal" data-num step="0.01" id="mg-preco" placeholder="Ex.: 35,00" /></div>
    </div>
    <p class="hint">Use o valor que o cliente paga pela peça (sem o frete). Seu produto não está na lista? <button type="button" class="link-btn" id="mg-novo">Cadastrar um produto que eu já vendo</button></p>
    <div id="mg-res" aria-live="polite"></div>`;
  m.footer.innerHTML = '';
  gBotao(m.footer, 'Fechar', 'ghost-btn', () => m.fechar());
  const $ = (id) => m.body.querySelector('#' + id);

  const desenhar = () => {
    const res = $('mg-res');
    const obj = lista.find((o) => o.id === $('mg-prod').value);
    const preco = pnum($('mg-preco').value);
    if (!obj) { res.innerHTML = lista.length ? '' : '<div class="g-alert g-alert-amber">Você ainda não tem produtos cadastrados. Cadastre um que você já vende (botão acima) e volte aqui.</div>'; return; }
    if (!(preco > 0)) { res.innerHTML = '<p class="hint">Digite o preço de venda para ver o resultado.</p>'; return; }
    const a = margemAnalise(obj, preco);
    const av = [];
    const s = state.settings;
    if (a.b.avisos && a.b.avisos.length) av.push('O custo deste produto está incompleto: ' + a.b.avisos.join(' '));
    if (!(Number(s.valorHora) > 0)) av.push('O valor da sua hora de trabalho está em R$ 0,00: o custo não está contando o seu tempo, então a margem real é MENOR do que a mostrada.');
    if (!(Number(obj.gramas) > 0) && !(obj.materiaisExtras || []).length) av.push('Este produto está sem gramas de material.');
    if (!(Number(obj.horasImpressao) > 0)) av.push('Este produto está sem o tempo de impressão.');
    const avHtml = av.map((t) => `<div class="g-alert g-alert-amber">${marcaIcone('aviso')}${escapeHtml(t)}</div>`).join('');
    let veredito;
    if (a.lucro < 0) veredito = `<div class="g-alert g-alert-red margem-veredito"><strong>Você está tendo prejuízo.</strong> Cada peça custa ${fmtR$(a.custo)} para produzir e você vende por ${fmtR$(preco)}${a.imposto > 0.005 ? ` (descontando ${fmtR$(a.imposto)} de impostos e taxas, sobram ${fmtR$(a.venda)})` : ''}. A cada peça vendida você <strong>perde ${fmtR$(-a.lucro)}</strong>. Para só empatar o preço mínimo seria ${fmtR$(a.minimo)}.</div>`;
    else if (a.markup !== null && a.markup < 30) veredito = `<div class="g-alert g-alert-amber margem-veredito"><strong>Margem apertada.</strong> Sobram ${fmtR$(a.lucro)} por peça (${fmtPct(a.markup)} sobre o custo). Um refugo, um frete ou um desconto já consome isso tudo.</div>`;
    else veredito = `<div class="g-alert g-alert-ok margem-veredito"><strong>Você lucra ${fmtR$(a.lucro)} por peça.</strong> São ${fmtPct(a.markup)} sobre o custo (${fmtPct(a.sobrePreco)} do preço de venda).</div>`;
    const linhas = MARGEM_OPCOES.map((p) => {
      const pr = margemPrecoCom(a.custo, p);
      return `<tr><td>${p}%</td><td>${fmtR$(pr)}</td><td>${fmtR$(a.custo * p / 100)}</td><td><button type="button" class="ghost-btn small" data-usar="${p}">Usar ${p}%</button></td></tr>`;
    }).join('');
    res.innerHTML = `${avHtml}${veredito}
      <div class="onb-resumo">
        <div><small>Custo de produção</small><strong>${fmtR$(a.custo)}</strong></div>
        <div><small>Você vende por</small><strong>${fmtR$(preco)}</strong></div>
        <div><small>Lucro por peça</small><strong>${fmtR$(a.lucro)}</strong></div>
        <div><small>Margem sobre o custo</small><strong>${a.markup === null ? '—' : fmtPct(a.markup)}</strong></div>
      </div>
      <h3>Quanto cobrar para cada margem</h3>
      <table class="guia-tabela"><thead><tr><th>Margem</th><th>Preço ao cliente</th><th>Lucro por peça</th><th></th></tr></thead><tbody>${linhas}</tbody></table>
      <div class="storage-actions">${a.markup !== null && a.markup >= 0 ? `<button type="button" class="primary-btn" id="mg-usar-atual">Usar a minha margem atual (${fmtNumBR(Math.round(a.markup * 10) / 10)}%) nas Configurações</button>` : ''}</div>
      <p class="hint">A margem das Configurações vale para todos os produtos novos e para os que seguem a margem automática. Você pode mudar o preço de um produto específico dentro dele. O que sobra ainda não desconta imposto de renda. Estas contas são uma estimativa; confira com seu contador.</p>`;
    res.querySelectorAll('[data-usar]').forEach((b) => b.addEventListener('click', () => { if (margemAplicar(Number(b.dataset.usar))) m.fechar(); }));
    const ua = res.querySelector('#mg-usar-atual');
    if (ua) ua.addEventListener('click', () => { if (margemAplicar(a.markup)) m.fechar(); });
  };

  $('mg-prod').addEventListener('change', () => {
    const o = lista.find((x) => x.id === $('mg-prod').value);
    if (o) {
      const b = calcularCusto(o, state.settings);
      if (b.temMargemManual) $('mg-preco').value = nv(b.precoComImposto, 2);   // o preço que ele já digitou no produto
    }
    desenhar();
  });
  $('mg-preco').addEventListener('input', desenhar);
  $('mg-novo').addEventListener('click', () => {
    if (!guardaEdicao('novo_produto')) return;
    margemAssistPend = { antes: lista.length, aoUsar: opts.aoUsar };
    m.fechar();
    irParaView('objetos');
    avisoToast('Cadastre o produto como você já vende e, em “Preço de venda real”, digite por quanto vende. Salve e voltamos ao cálculo.', 'aviso');
    openModal(null);
  });
  if (sel) { const o = lista.find((x) => x.id === sel); const b = calcularCusto(o, state.settings); if (b.temMargemManual) $('mg-preco').value = nv(b.precoComImposto, 2); }
  desenhar();
}

// Quando o usuário termina de cadastrar o produto para o assistente, reabre o assistente já com ele selecionado.
(function margemObservarModalProduto() {
  const modalObj = document.getElementById('modal-objeto');
  if (!modalObj || typeof MutationObserver === 'undefined') return;
  new MutationObserver(() => {
    if (!modalObj.hidden || !margemAssistPend) return;
    const p = margemAssistPend; margemAssistPend = null;
    if (state.objetos.length > p.antes) {
      const novo = state.objetos[state.objetos.length - 1];
      setTimeout(() => margemAssistente({ objId: novo.id, aoUsar: p.aoUsar }), 150);
    } else avisoToast('Tudo bem. Para calcular a sua margem é só tocar de novo em “Não sei qual % colocar”.', 'aviso');
  }).observe(modalObj, { attributes: true, attributeFilter: ['hidden'] });
})();

// Botão “Não sei qual % colocar” em Configurações → 9. Margem desejada.
(function margemBotaoIniciar() {
  const campo = document.getElementById('cfg-margem');
  if (!campo || document.getElementById('btn-margem-nao-sei')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ghost-btn small'; b.id = 'btn-margem-nao-sei'; b.textContent = 'Não sei qual % colocar';
  b.addEventListener('click', () => margemAssistente());
  campo.closest('.field-row').appendChild(b);
})();

// ---------------------------------------------------------------- guia passo a passo
const GUIA_PASSOS = [
  { id: 'inicio', titulo: 'Como funciona' },
  { id: 'negocio', titulo: 'Seu negócio e o PDF' },
  { id: 'impressoras', titulo: 'Suas impressoras' },
  { id: 'producao', titulo: 'Horas de uso' },
  { id: 'materiais', titulo: 'Seus materiais' },
  { id: 'energia', titulo: 'Energia elétrica' },
  { id: 'tempo', titulo: 'Seu tempo de trabalho' },
  { id: 'fixos', titulo: 'Custos fixos' },
  { id: 'embalagem', titulo: 'Embalagem' },
  { id: 'falhas', titulo: 'Falhas e impostos' },
  { id: 'margem', titulo: 'Margem de lucro' },
  { id: 'produto', titulo: 'Seu primeiro produto' },
  { id: 'cliente', titulo: 'Clientes' },
  { id: 'orcamento', titulo: 'Orçamento e PDF' },
  { id: 'pedido', titulo: 'Pedidos e recebimentos' },
  { id: 'fim', titulo: 'Tudo pronto' },
];
let guiaPasso = 0;
let guiaM = null;
let guiaDias = 26;                    // dias de trabalho por mês (só para as estimativas)
let guiaHorasPeca = 2;                // horas médias de impressão por peça (só para a estimativa de peças por mês)

const gdq = (id) => (guiaM ? guiaM.body.querySelector('#' + id) : null);
const gdLinha = (id, rotulo, campo, dica, ajuda) => `<div class="field-row"><label for="${id}">${rotulo}${ajuda ? ' ' + Q(ajuda) : ''}</label>${campo}${dica ? `<p class="hint">${dica}</p>` : ''}</div>`;
const gdNum = (id, valor, passo) => `<input type="text" inputmode="decimal" data-num step="${passo || 0.01}" min="0" id="${id}" value="${escapeAttr(nv(valor))}" />`;
const gdTxt = (id, valor, ph) => `<input type="text" id="${id}" value="${escapeAttr(valor == null ? '' : valor)}"${ph ? ` placeholder="${escapeAttr(ph)}"` : ''} />`;
const gdCaixa = (titulo, html) => `<div class="guia-caixa"><strong>${titulo}</strong>${html}</div>`;
// Liga um campo: a cada digitação grava com `fn(valor)`.
function gdLigar(id, tipo, fn) {
  const el = gdq(id); if (!el) return;
  el.addEventListener('input', () => {
    let v = el.value;
    if (tipo === 'num') { v = pnum(v); if (!isFinite(v) || v < 0) v = 0; }
    else if (tipo === 'int') { v = Math.round(pnum(v)); if (!isFinite(v) || v < 0) v = 0; }
    else if (tipo === 'chk') v = el.checked;
    else v = String(v).trim();
    fn(v); scheduleSave();
  });
  if (tipo === 'chk') el.addEventListener('change', () => { fn(el.checked); scheduleSave(); });
}

function gdAtualizarExemploMargem() {
  const el = gdq('gd-margem-ex'); if (!el) return;
  const m = Number(state.settings.margem) || 0;
  const preco = margemPrecoCom(10, m);
  el.textContent = `Exemplo: uma peça que custa R$ 10,00 para produzir seria vendida por ${fmtR$(preco)} e deixaria ${fmtR$(10 * m / 100)} de lucro.`;
}

function guiaAbrir(passoInicial) {
  if (!guardaEdicao()) return;                         // o guia grava as Configurações: em somente leitura não abre
  const salvo = Number.isInteger(localCfg.guiaPasso) ? localCfg.guiaPasso : 0;
  guiaPasso = Math.min(Math.max(passoInicial != null ? passoInicial : salvo, 0), GUIA_PASSOS.length - 1);
  guiaM = gModal('Guia passo a passo', 820);
  guiaM.ov.style.zIndex = '240';
  guiaM.ov.classList.add('guia-overlay');
  guiaRender();
}
function guiaSair(concluir) {
  if (concluir) delete localCfg.guiaPasso; else localCfg.guiaPasso = guiaPasso;
  if (typeof salvarLocalCfg === 'function') salvarLocalCfg();
  if (guiaM) { guiaM.fechar(); guiaM = null; }
  if (typeof renderTudo === 'function') renderTudo();
  if (typeof renderConfigForm === 'function') renderConfigForm();
  if (document.getElementById('view-ajuda').classList.contains('active')) renderAjuda();
}
// Fecha o guia para o usuário ir fazer algo em outra tela, lembrando em qual passo estava (o próximo passo é o seguinte).
function guiaIrPara(view, depois) {
  guiaPasso = Math.min(guiaPasso + 1, GUIA_PASSOS.length - 1);
  guiaSair(false);
  irParaView(view);
  if (depois) depois();
  avisoToast('Quando terminar, volte em Ajuda → “Continuar o guia” para seguir do ponto onde parou.', 'aviso');
}

function guiaRender() {
  if (!guiaM) return;
  const p = GUIA_PASSOS[guiaPasso];
  const total = GUIA_PASSOS.length;
  guiaM.ov.querySelector('h2').textContent = `${guiaPasso + 1}. ${p.titulo}`;
  guiaM.body.innerHTML = `<div class="onb-progresso guia-prog" id="gd-prog">${GUIA_PASSOS.map((x, i) => `<button type="button" class="onb-bolinha${i === guiaPasso ? ' atual' : (i < guiaPasso ? ' feito' : '')}" data-ir="${i}" title="${escapeAttr((i + 1) + '. ' + x.titulo)}" aria-label="${escapeAttr('Ir para ' + x.titulo)}"></button>`).join('')}<span class="onb-contagem">Passo ${guiaPasso + 1} de ${total}</span></div><div id="gd-corpo"></div>`;
  guiaM.body.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { guiaPasso = Number(b.dataset.ir); guiaRender(); }));
  const f = guiaM.footer; f.innerHTML = '';
  if (guiaPasso > 0) gBotao(f, '← Voltar', 'ghost-btn', () => { guiaPasso--; guiaRender(); });
  const esp = document.createElement('span'); esp.style.flex = '1'; f.appendChild(esp);
  gBotao(f, 'Sair e continuar depois', 'ghost-btn', () => guiaSair(false));
  gBotao(f, guiaPasso === total - 1 ? 'Concluir' : 'Próximo →', 'primary-btn', () => { if (guiaPasso === total - 1) guiaSair(true); else { guiaPasso++; guiaRender(); } });
  const corpo = gdq('gd-corpo');
  GUIA_RENDER[p.id](corpo);
  const rolo = guiaM.body; if (rolo) rolo.scrollTop = 0;
  if (typeof marcaAplicar === 'function') marcaAplicar();
}

const GUIA_RENDER = {
  inicio(c) {
    c.innerHTML = `
      <p class="guia-intro">Este guia leva você, passo a passo, do zero até o <strong>primeiro orçamento em PDF</strong>. Em cada tela explicamos o que é a informação, de onde tirá-la e <strong>você já preenche aqui mesmo</strong>. Tudo é salvo na hora.</p>
      <ol class="guia-lista">
        <li><strong>Seu negócio e o PDF</strong> — nome, logo, contato e Pix que aparecem no orçamento.</li>
        <li><strong>Impressoras e horas de uso</strong> — o desgaste e a energia de cada hora impressa.</li>
        <li><strong>Materiais, energia e seu tempo</strong> — o custo do filamento, da luz e do seu trabalho.</li>
        <li><strong>Custos fixos, embalagem, falhas e impostos</strong> — o que costuma ser esquecido e faz o preço ficar baixo demais.</li>
        <li><strong>Margem de lucro</strong> — com ajuda para descobrir a sua, se você já vende.</li>
        <li><strong>Primeiro produto, cliente e orçamento</strong> — a prática, com um PDF de verdade no final.</li>
      </ol>
      ${gdCaixa('Quanto tempo leva?', '<p>De 15 a 30 minutos, com a conta de luz e o preço do filamento à mão. Você pode <strong>sair a qualquer momento</strong> e continuar depois pela aba Ajuda; nada se perde.</p>')}
      <p class="hint">Os valores que já aparecem são só exemplos. Troque pelos seus. Não sabe um valor? Cada tela diz o que usar enquanto você descobre.</p>`;
  },

  negocio(c) {
    const o = state.orcamentoConfig;
    c.innerHTML = `
      <p class="guia-intro">Estas informações aparecem no <strong>cabeçalho e no rodapé do PDF</strong> que você envia ao cliente. Quanto mais completo, mais profissional (e mais fácil para o cliente pagar).</p>
      <div class="negocio-topo">
        <div class="logo-box">
          <div class="photo-preview logo-preview" id="gd-logo-prev"><span>Sem logo</span></div>
          <div class="photo-actions"><button type="button" class="ghost-btn small" id="gd-logo-btn">Escolher logo</button><input type="file" id="gd-logo-input" accept="image/png,image/jpeg,image/webp" hidden /></div>
        </div>
        <div style="flex:1" class="field-grid">
          ${gdLinha('gd-nome', 'Nome do negócio', gdTxt('gd-nome', o.empresa, 'Ex.: Oficina 3D da Ana'))}
          ${gdLinha('gd-tel', 'WhatsApp com DDD', gdTxt('gd-tel', o.whatsapp || o.telefone, '11999990000'))}
          ${gdLinha('gd-email', 'E-mail', gdTxt('gd-email', o.email))}
          ${gdLinha('gd-insta', 'Instagram ou site', gdTxt('gd-insta', o.instagram, '@minhaloja'))}
          ${gdLinha('gd-cidade', 'Cidade', gdTxt('gd-cidade', o.cidade))}
        </div>
      </div>
      <h3>Pix no PDF</h3>
      <p class="hint">Com a chave Pix, o PDF sai com um QR Code: o cliente paga a entrada com um toque. Pode deixar em branco e voltar depois.</p>
      <div class="field-grid">
        <div class="field-row"><label for="gd-pix">Chave Pix</label>${gdTxt('gd-pix', o.pixChave, 'CPF, CNPJ, e-mail, +5511988887777 ou chave aleatória')}<div class="campo-aviso" id="gd-pix-aviso"></div></div>
        ${gdLinha('gd-pixnome', 'Nome de quem recebe (como aparece no banco)', gdTxt('gd-pixnome', o.pixNome, 'máx. 25 letras'))}
        ${gdLinha('gd-pixcidade', 'Cidade de quem recebe', gdTxt('gd-pixcidade', o.pixCidade, 'máx. 15 letras'))}
      </div>
      <h3>Padrões dos orçamentos</h3>
      <div class="field-grid">
        ${gdLinha('gd-validade', 'Validade do orçamento <span class="unit">dias</span>', gdNum('gd-validade', o.validadeDias, 1), 'Depois desse prazo o preço pode mudar.')}
        ${gdLinha('gd-entrada', 'Entrada pedida <span class="unit">%</span>', gdNum('gd-entrada', o.entradaPadrao, 1), 'Quanto o cliente paga adiantado para você começar a imprimir (ex.: 50).')}
      </div>`;
    const set = (k) => (v) => { state.orcamentoConfig[k] = v; if (k === 'empresa' && typeof atualizarMarca === 'function') atualizarMarca(); };
    gdLigar('gd-nome', 'txt', set('empresa'));
    gdLigar('gd-tel', 'txt', (v) => { state.orcamentoConfig.telefone = v; state.orcamentoConfig.whatsapp = v.replace(/\D/g, ''); });
    gdLigar('gd-email', 'txt', set('email')); gdLigar('gd-insta', 'txt', set('instagram')); gdLigar('gd-cidade', 'txt', set('cidade'));
    gdLigar('gd-pixnome', 'txt', set('pixNome')); gdLigar('gd-pixcidade', 'txt', set('pixCidade'));
    gdLigar('gd-validade', 'int', (v) => { state.orcamentoConfig.validadeDias = Math.max(1, v); });
    gdLigar('gd-entrada', 'num', (v) => { state.orcamentoConfig.entradaPadrao = Math.min(100, v); });
    const pix = gdq('gd-pix');
    const mostraPix = () => {
      const av = gdq('gd-pix-aviso'); const r = pixClassificaChave(pix.value);
      av.textContent = r.vazio ? 'Se a chave for o seu celular, digite com +55 e DDD: +5511988887777.' : r.aviso;
      av.classList.toggle('ok', !r.vazio && r.ok); pix.classList.toggle('campo-invalido', !r.vazio && !r.ok);
    };
    pix.addEventListener('input', () => { state.orcamentoConfig.pixChave = pix.value.trim(); scheduleSave(); mostraPix(); });
    pix.addEventListener('blur', () => { const r = pixClassificaChave(pix.value); if (r.ok && !r.vazio && r.tipo === 'telefone' && pix.value !== r.chave) { pix.value = r.chave; state.orcamentoConfig.pixChave = r.chave; scheduleSave(); } mostraPix(); });
    mostraPix();
    const mostrarLogo = async () => { const prev = gdq('gd-logo-prev'); if (!prev) return; const f = state.orcamentoConfig.logo; const url = f ? await readImageAsDataUrl(f, imagesDir) : null; prev.innerHTML = url ? `<img src="${url}" alt="Logo" />` : '<span>Sem logo</span>'; };
    gdq('gd-logo-btn').addEventListener('click', () => gdq('gd-logo-input').click());
    gdq('gd-logo-input').addEventListener('change', async (e) => {
      const arq = e.target.files && e.target.files[0]; e.target.value = ''; if (!arq) return;
      try { await salvarLogoDoArquivo(arq); mostrarLogo(); } catch (err) { console.error(err); alert(err && err.message === 'arquivo-nao-e-imagem' ? 'Este arquivo não é uma imagem válida. Escolha um PNG, JPG ou WEBP.' : 'Não foi possível usar esta imagem.'); }
    });
    mostrarLogo();
  },

  impressoras(c) {
    c.innerHTML = `
      <p class="guia-intro">Cada hora que a impressora trabalha tem dois custos escondidos: a <strong>energia</strong> que ela consome e o <strong>desgaste</strong> (ela vai ficando velha e um dia precisa ser trocada). O programa divide o preço da impressora pela vida útil dela para saber quanto cada hora “gasta”.</p>
      <div id="gd-imp" class="subtable"></div>
      <button type="button" class="ghost-btn small" id="gd-imp-add">+ Adicionar impressora</button>
      <div id="gd-imp-res" class="guia-calc"></div>
      ${gdCaixa('De onde tiro estes números?', `<ul><li><strong>Consumo (W):</strong> está na etiqueta da impressora ou no manual (potência). Em geral a impressora usa menos que isso na média; se não souber, deixe o da etiqueta: erra para o lado seguro.</li><li><strong>Preço:</strong> quanto você pagou (ou quanto custaria repor).</li><li><strong>Vida útil:</strong> quantas horas ela deve durar. Se não souber, <strong>5000 horas</strong> é um valor prudente e muito usado.</li></ul>`)}`;
    const desenha = () => {
      const box = gdq('gd-imp'); box.innerHTML = '';
      const lista = state.settings.impressoras;
      lista.forEach((imp, idx) => {
        const row = document.createElement('div'); row.className = 'subtable-row onb-imp-row';
        row.innerHTML = `<div><label>Modelo / nome</label><input type="text" data-f="nome" value="${escapeAttr(imp.nome)}" /></div>
          <div><label>Consumo (W)</label><input type="text" inputmode="decimal" data-num step="1" min="0" data-f="potenciaW" value="${escapeAttr(nv(imp.potenciaW))}" /></div>
          <div><label>Preço (R$)</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="custo" value="${escapeAttr(nv(imp.custo))}" /></div>
          <div><label>Vida útil (horas)</label><input type="text" inputmode="decimal" data-num step="1" min="0" data-f="vidaUtilHoras" value="${escapeAttr(nv(imp.vidaUtilHoras))}" /></div>
          <button class="remove-btn" title="Remover" aria-label="Remover impressora">✕</button>`;
        row.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => { const f = i.dataset.f; imp[f] = f === 'nome' ? i.value : (pnum(i.value) || 0); if (typeof marcarObrigatorios === 'function') marcarObrigatorios(row); scheduleSave(); resumo(); }));
        row.querySelector('.remove-btn').addEventListener('click', () => { if (lista.length <= 1) { alert('É preciso manter ao menos uma impressora.'); return; } lista.splice(idx, 1); scheduleSave(); desenha(); });
        box.appendChild(row);
        if (typeof marcarObrigatorios === 'function') marcarObrigatorios(row);
      });
      resumo();
    };
    const resumo = () => {
      const kwh = Number(state.settings.tarifaEnergia) || 0;
      gdq('gd-imp-res').innerHTML = '<h3>O que isso significa por hora impressa</h3>' + state.settings.impressoras.map((i) => {
        const desg = i.vidaUtilHoras > 0 ? i.custo / i.vidaUtilHoras : 0; const en = (i.potenciaW / 1000) * kwh;
        return `<div class="price-line"><span>${escapeHtml(i.nome || 'Impressora')}: desgaste ${fmtR$(desg)} + energia ${fmtR$(en)}</span><span><strong>${fmtR$(desg + en)} por hora</strong></span></div>`;
      }).join('') + '<p class="hint">Uma peça de 4 horas já carrega esse valor vezes 4, antes de material e mão de obra.</p>';
    };
    gdq('gd-imp-add').addEventListener('click', () => { state.settings.impressoras.push({ id: 'imp_' + Date.now(), nome: 'Nova impressora', custo: 2500, vidaUtilHoras: 5000, potenciaW: 250, manutencaoHora: 0 }); scheduleSave(); desenha(); });
    desenha();
  },

  producao(c) {
    const o = state.orcamentoConfig;
    c.innerHTML = `
      <p class="guia-intro">Quantas impressoras você mantém ligadas e por quantas horas por dia? Isso serve para <strong>estimar o prazo de entrega</strong> que aparece no orçamento e, no passo dos custos fixos, para calcular quantas peças você consegue produzir por mês.</p>
      <div class="field-grid">
        ${gdLinha('gd-nimpr', 'Impressoras trabalhando', gdNum('gd-nimpr', o.impressorasAtivas, 1), 'Conte só as que realmente imprimem para vender.')}
        ${gdLinha('gd-horasdia', 'Horas de impressão por dia, por impressora', gdNum('gd-horasdia', o.horasPorDia, 1), 'Pense no que ela realmente imprime, não nas 24 horas. Quem deixa imprimindo de madrugada pode usar mais; se você só liga quando está em casa, use menos. Na dúvida, 10 horas.', 'capacidade')}
        ${gdLinha('gd-dias', 'Dias de trabalho por mês', gdNum('gd-dias', guiaDias, 1), 'Só para a conta abaixo (não é salvo).')}
      </div>
      <div id="gd-cap" class="guia-calc"></div>`;
    const cap = () => {
      const h = (Number(state.orcamentoConfig.impressorasAtivas) || 1) * (Number(state.orcamentoConfig.horasPorDia) || 0);
      gdq('gd-cap').innerHTML = `<div class="price-line"><span>Capacidade por dia</span><span><strong>${fmtNumBR(h)} horas de impressão</strong></span></div><div class="price-line"><span>Capacidade por mês (${guiaDias} dias)</span><span><strong>${fmtNumBR(h * guiaDias)} horas</strong></span></div>`;
    };
    gdLigar('gd-nimpr', 'int', (v) => { state.orcamentoConfig.impressorasAtivas = Math.max(1, v); cap(); });
    gdLigar('gd-horasdia', 'int', (v) => { state.orcamentoConfig.horasPorDia = Math.min(24, Math.max(1, v)); cap(); });
    gdq('gd-dias').addEventListener('input', () => { guiaDias = Math.min(31, Math.max(1, Math.round(pnum(gdq('gd-dias').value) || 26))); cap(); });
    cap();
  },

  materiais(c) {
    c.innerHTML = `
      <p class="guia-intro">Cadastre os filamentos que você usa. O programa calcula o <strong>custo por grama</strong> dividindo o preço do rolo pelo peso dele, e usa isso em cada produto conforme as gramas que a peça gasta.</p>
      <div id="gd-mat" class="subtable"></div>
      <button type="button" class="ghost-btn small" id="gd-mat-add">+ Adicionar material</button>
      ${gdCaixa('Dicas', `<ul><li>Use o <strong>preço que você realmente paga</strong> por rolo (com frete, se pagou).</li><li>Rolos comuns têm 1000 g (1 kg). Confira a etiqueta.</li><li>Uma cor diferente com o mesmo preço pode ser cadastrada à parte (ex.: “PLA Vermelho”) ou escolhida depois, dentro do produto.</li><li>Se o preço do rolo mudar, é só alterar aqui: todos os produtos são recalculados.</li></ul>`)}`;
    const desenha = () => {
      const box = gdq('gd-mat'); box.innerHTML = '';
      const lista = state.settings.materiais;
      lista.forEach((mat, idx) => {
        const row = document.createElement('div'); row.className = 'subtable-row onb-mat-row';
        const g = mat.pesoRolo > 0 ? mat.custoRolo / mat.pesoRolo : 0;
        row.innerHTML = `<div><label>Nome do material</label><input type="text" data-f="nome" value="${escapeAttr(mat.nome)}" /></div>
          <div><label>Preço do rolo (R$)</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="custoRolo" value="${escapeAttr(nv(mat.custoRolo))}" /></div>
          <div><label>Peso do rolo (g)</label><input type="text" inputmode="decimal" data-num step="1" min="0" data-f="pesoRolo" value="${escapeAttr(nv(mat.pesoRolo))}" /></div>
          <button class="remove-btn" title="Remover" aria-label="Remover material">✕</button>
          <p class="hint" data-g style="grid-column:1/-1;margin:2px 0 0">Custo: ${fmtR$(g)} por grama</p>`;
        row.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => { const f = i.dataset.f; mat[f] = f === 'nome' ? i.value : (pnum(i.value) || 0); if (typeof marcarObrigatorios === 'function') marcarObrigatorios(row); scheduleSave(); row.querySelector('[data-g]').textContent = `Custo: ${fmtR$(mat.pesoRolo > 0 ? mat.custoRolo / mat.pesoRolo : 0)} por grama`; }));
        row.querySelector('.remove-btn').addEventListener('click', () => {
          if (lista.length <= 1) { alert('É preciso manter ao menos um material.'); return; }
          const id = mat.id; lista.splice(idx, 1); state.objetos.forEach((o) => { if (o.materialId === id) o.materialId = lista[0].id; }); scheduleSave(); desenha();
        });
        box.appendChild(row);
        if (typeof marcarObrigatorios === 'function') marcarObrigatorios(row);
      });
    };
    gdq('gd-mat-add').addEventListener('click', () => { state.settings.materiais.push({ id: 'mat_' + Date.now(), nome: 'Novo material', custoRolo: 110, pesoRolo: 1000, perdaPct: 0 }); scheduleSave(); desenha(); });
    desenha();
  },

  energia(c) {
    const s = state.settings;
    c.innerHTML = `
      <p class="guia-intro">A impressora gasta eletricidade o tempo todo que imprime. Para saber quanto isso custa em cada peça, o programa precisa do <strong>preço de 1 kWh</strong> na sua cidade.</p>
      <div class="field-grid">${gdLinha('gd-kwh', 'Preço do kWh <span class="unit">R$/kWh</span>', gdNum('gd-kwh', s.tarifaEnergia, 0.001), 'Em muitas regiões fica entre R$ 0,70 e R$ 1,20 com impostos. O mais exato é calcular pela sua conta, ao lado.', 'kwh')}</div>
      ${gdCaixa('Calcular pela conta de luz', `<div class="field-grid"><div class="field-row"><label for="gd-conta">Valor total da conta <span class="unit">R$</span></label>${gdNum('gd-conta', '', 0.01)}</div><div class="field-row"><label for="gd-consumo">Consumo do mês <span class="unit">kWh</span></label>${gdNum('gd-consumo', '', 1)}</div></div><p class="hint" id="gd-kwh-res">Digite os dois valores que estão na sua conta (total a pagar e consumo em kWh).</p><button type="button" class="ghost-btn small" id="gd-kwh-usar" hidden>Usar este valor</button>`)}
      <p class="hint">Exemplo: com o kWh a R$ 0,90, uma impressora de 250 W (0,25 kW) ligada por 4 horas gasta 0,25 × 4 × 0,90 = R$ 0,90 de energia.</p>`;
    gdLigar('gd-kwh', 'num', (v) => { state.settings.tarifaEnergia = v; });
    let calc = 0;
    const recalcula = () => {
      const conta = pnum(gdq('gd-conta').value) || 0; const kwh = pnum(gdq('gd-consumo').value) || 0;
      calc = conta > 0 && kwh > 0 ? conta / kwh : 0;
      gdq('gd-kwh-res').textContent = calc ? `Sua conta sai a ${fmtR$(calc)} por kWh.` : 'Digite os dois valores que estão na sua conta (total a pagar e consumo em kWh).';
      gdq('gd-kwh-usar').hidden = !calc;
    };
    ['gd-conta', 'gd-consumo'].forEach((id) => gdq(id).addEventListener('input', recalcula));
    gdq('gd-kwh-usar').addEventListener('click', () => { state.settings.tarifaEnergia = Math.round(calc * 1000) / 1000; scheduleSave(); gdq('gd-kwh').value = nv(state.settings.tarifaEnergia); });
  },

  tempo(c) {
    const s = state.settings;
    c.innerHTML = `
      <p class="guia-intro">Seu trabalho também custa: fatiar, tirar suportes, lixar, embalar, atender o cliente. Mesmo que você ainda não se pague, <strong>coloque um valor para a sua hora</strong>. Se deixar zero, o preço sai baixo demais e você trabalha de graça.</p>
      <div class="field-grid">${gdLinha('gd-hora', 'Valor da sua hora de trabalho <span class="unit">R$/h</span>', gdNum('gd-hora', s.valorHora, 0.01), 'O programa multiplica pelos minutos de pós-processamento, embalagem e atendimento de cada produto.', 'hora')}</div>
      ${gdCaixa('Descobrir o valor da hora', `<div class="field-grid"><div class="field-row"><label for="gd-quero">Quanto quero ganhar por mês <span class="unit">R$</span></label>${gdNum('gd-quero', '', 1)}</div><div class="field-row"><label for="gd-horasmes">Horas que trabalho por mês <span class="unit">h</span></label>${gdNum('gd-horasmes', '', 1)}</div></div><p class="hint" id="gd-hora-res">Exemplo: querer R$ 2.400 trabalhando 120 horas dá R$ 20,00 por hora.</p><button type="button" class="ghost-btn small" id="gd-hora-usar" hidden>Usar este valor</button>`)}`;
    gdLigar('gd-hora', 'num', (v) => { state.settings.valorHora = v; });
    let calc = 0;
    const recalcula = () => {
      const q = pnum(gdq('gd-quero').value) || 0; const h = pnum(gdq('gd-horasmes').value) || 0;
      calc = q > 0 && h > 0 ? q / h : 0;
      gdq('gd-hora-res').textContent = calc ? `Isso dá ${fmtR$(calc)} por hora.` : 'Exemplo: querer R$ 2.400 trabalhando 120 horas dá R$ 20,00 por hora.';
      gdq('gd-hora-usar').hidden = !calc;
    };
    ['gd-quero', 'gd-horasmes'].forEach((id) => gdq(id).addEventListener('input', recalcula));
    gdq('gd-hora-usar').addEventListener('click', () => { state.settings.valorHora = Math.round(calc * 100) / 100; scheduleSave(); gdq('gd-hora').value = nv(state.settings.valorHora); });
  },

  fixos(c) {
    const s = state.settings;
    c.innerHTML = `
      <p class="guia-intro">Custos fixos são os que você paga <strong>mesmo sem vender nada</strong>: aluguel do espaço, internet, a guia do MEI, software, parte da conta de luz da casa. O programa soma tudo, divide pelas peças que você produz no mês e coloca uma fatia em cada peça.</p>
      <div class="field-grid">
        ${gdLinha('gd-fixo', 'Custos fixos por mês <span class="unit">R$/mês</span>', gdNum('gd-fixo', s.aluguelMensal, 0.01), 'Se não tem nenhum, deixe 0.', 'aluguel')}
        ${gdLinha('gd-pecas', 'Peças que você produz por mês <span class="unit">peças</span>', gdNum('gd-pecas', s.pecasPorMes, 1), 'Quanto menos peças, mais cada uma carrega do custo fixo.', 'pecasmes')}
      </div>
      <p class="hint" id="gd-fixo-res"></p>
      ${gdCaixa('Não sei quantas peças faço por mês', `<div class="field-row"><label for="gd-hpeca">Tempo médio de impressão de uma peça sua <span class="unit">horas</span></label>${gdNum('gd-hpeca', guiaHorasPeca, 0.5)}</div><p class="hint" id="gd-est-res"></p><button type="button" class="ghost-btn small" id="gd-est-usar">Usar esta estimativa</button>`)}`;
    const fixoRes = () => { const f = Number(state.settings.aluguelMensal) || 0; const p = Number(state.settings.pecasPorMes) || 0; gdq('gd-fixo-res').textContent = f > 0 && p > 0 ? `Cada peça vai carregar ${fmtR$(f / p)} de custos fixos.` : ''; };
    let est = 0;
    const estima = () => {
      const o = state.orcamentoConfig; const hp = pnum(gdq('gd-hpeca').value) || 0; guiaHorasPeca = hp || guiaHorasPeca;
      const horas = (Number(o.impressorasAtivas) || 1) * (Number(o.horasPorDia) || 0) * guiaDias;
      est = hp > 0 ? Math.max(1, Math.round(horas / hp * 0.6)) : 0;
      gdq('gd-est-res').textContent = est ? `Suas impressoras têm ${fmtNumBR(horas)} horas por mês. Contando que nem toda hora vende (60% de uso), dá cerca de ${est} peças por mês. É uma estimativa: ajuste com os números reais depois.` : 'Informe o tempo médio de uma peça.';
    };
    gdLigar('gd-fixo', 'num', (v) => { state.settings.aluguelMensal = v; fixoRes(); });
    gdLigar('gd-pecas', 'int', (v) => { state.settings.pecasPorMes = v; fixoRes(); });
    gdq('gd-hpeca').addEventListener('input', estima);
    gdq('gd-est-usar').addEventListener('click', () => { if (!est) return; state.settings.pecasPorMes = est; scheduleSave(); gdq('gd-pecas').value = nv(est); fixoRes(); });
    fixoRes(); estima();
  },

  embalagem(c) {
    c.innerHTML = `
      <p class="guia-intro">A caixa, o plástico-bolha e a fita fazem parte do custo. Cadastre os <strong>tamanhos de caixa que você usa</strong> com o custo de cada embalagem pronta (caixa + enchimento + fita). Em cada produto você escolhe o tamanho.</p>
      <div id="gd-cx" class="subtable"></div>
      <button type="button" class="ghost-btn small" id="gd-cx-add">+ Adicionar tamanho</button>
      <p class="hint">Quer incluir também parafusos, ímãs ou argolas de chaveiro? Isso é cadastrado depois em Configurações → Ferragens e usado dentro do produto.</p>`;
    const desenha = () => {
      const box = gdq('gd-cx'); box.innerHTML = '';
      const lista = state.settings.caixas;
      lista.forEach((cx, idx) => {
        const row = document.createElement('div'); row.className = 'subtable-row';
        row.style.gridTemplateColumns = '1.5fr 1fr auto';
        row.innerHTML = `<div><label>Tamanho</label><input type="text" data-f="nome" value="${escapeAttr(cx.nome)}" /></div><div><label>Custo (R$)</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="custo" value="${escapeAttr(nv(cx.custo))}" /></div><button class="remove-btn" title="Remover" aria-label="Remover tamanho">✕</button>`;
        row.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => { const f = i.dataset.f; cx[f] = f === 'nome' ? i.value : (pnum(i.value) || 0); scheduleSave(); }));
        row.querySelector('.remove-btn').addEventListener('click', () => { if (lista.length <= 1) { alert('É preciso manter ao menos um tamanho de caixa.'); return; } lista.splice(idx, 1); scheduleSave(); desenha(); });
        box.appendChild(row);
      });
    };
    gdq('gd-cx-add').addEventListener('click', () => { state.settings.caixas.push({ nome: 'Novo tamanho', custo: 3 }); scheduleSave(); desenha(); });
    desenha();
  },

  falhas(c) {
    const s = state.settings;
    c.innerHTML = `
      <p class="guia-intro">Impressão 3D falha: descola da mesa, entope, acaba o filamento no meio. Quem não conta isso <strong>paga o prejuízo do próprio bolso</strong>. E os impostos e taxas de venda precisam estar no preço, senão comem o seu lucro.</p>
      <div class="field-grid">
        ${gdLinha('gd-falha', 'Taxa de falha <span class="unit">%</span>', gdNum('gd-falha', s.taxaFalha, 0.1), 'Percentual de impressões que dão errado. Um começo comum é de 5% a 10%. Anote por um mês quantas deram errado para saber o seu.', 'falha')}
        ${gdLinha('gd-imposto', 'Impostos e taxas sobre a venda <span class="unit">%</span>', gdNum('gd-imposto', s.impostoVendas, 0.1), 'Some o que sai de cada venda: imposto (se tiver), taxa da maquininha ou do Pix, comissão do marketplace. Venda direta com Pix costuma ter pouco ou nada. Marketplaces cobram bem mais: veja a tabela do seu. Na dúvida, pergunte ao seu contador.', 'imposto')}
      </div>
      <div class="field-row checkbox-row"><label><input type="checkbox" id="gd-dev" ${s.incluirDevolucoes ? 'checked' : ''} /> Considerar devoluções no cálculo</label></div>
      <div class="field-grid">${gdLinha('gd-taxadev', 'Taxa de devolução <span class="unit">%</span>', gdNum('gd-taxadev', s.taxaDevolucao, 0.1), 'Venda direta tem poucas devoluções; marketplaces têm mais. Só vale se a opção acima estiver marcada.', 'devolucao')}</div>`;
    gdLigar('gd-falha', 'num', (v) => { state.settings.taxaFalha = Math.min(100, v); });
    gdLigar('gd-imposto', 'num', (v) => { state.settings.impostoVendas = Math.min(IMPOSTO_MAX, v); });
    gdLigar('gd-dev', 'chk', (v) => { state.settings.incluirDevolucoes = v; });
    gdLigar('gd-taxadev', 'num', (v) => { state.settings.taxaDevolucao = Math.min(100, v); });
  },

  margem(c) {
    const s = state.settings;
    c.innerHTML = `
      <p class="guia-intro">A <strong>margem</strong> é o lucro que você coloca <em>em cima</em> do custo. O programa soma todos os custos que você acabou de preencher, acrescenta a margem e chega no <strong>preço de venda</strong>. Com 100% de margem, metade do preço é lucro.</p>
      <div class="field-grid">${gdLinha('gd-margem', 'Margem de lucro <span class="unit">%</span>', gdNum('gd-margem', s.margem, 0.1), '', 'margem')}</div>
      <p class="hint" id="gd-margem-ex"></p>
      ${gdCaixa('Não sei qual % colocar', `<p>Se você <strong>já vende</strong> alguma peça, o jeito mais seguro é descobrir a margem que você tem hoje: cadastre o produto, diga por quanto vende e o programa mostra o lucro real. <strong>Muita gente descobre aqui que está vendendo com prejuízo.</strong></p><button type="button" class="primary-btn small" id="gd-margem-assist">Descobrir minha margem</button>`)}
      <p class="hint">Se você ainda não vende, comece com 80% a 100% e ajuste conforme o mercado aceitar. Não existe número certo para todo mundo: depende do produto, da concorrência e do quanto o seu trabalho vale.</p>`;
    gdLigar('gd-margem', 'num', (v) => { state.settings.margem = v; gdAtualizarExemploMargem(); });
    gdq('gd-margem-assist').addEventListener('click', () => margemAssistente());
    gdAtualizarExemploMargem();
  },

  produto(c) {
    const meus = state.objetos.filter((o) => !o.exemplo);
    const ex = state.objetos.filter((o) => o.exemplo).length;
    c.innerHTML = `
      <p class="guia-intro">Agora a prática: cadastrar uma peça sua. O produto junta tudo o que você configurou e mostra o <strong>custo real</strong> e o <strong>preço de venda</strong> ao lado, na hora, conforme você digita.</p>
      ${meus.length ? `<div class="g-alert g-alert-ok">Você já tem ${meus.length} produto${meus.length > 1 ? 's' : ''} seu${meus.length > 1 ? 's' : ''} cadastrado${meus.length > 1 ? 's' : ''}. Pode cadastrar outros quando quiser.</div>` : ''}
      ${ex ? `<div class="g-alert g-alert-amber">Os ${ex} produtos de exemplo servem só para conhecer; remova-os depois em Produtos → “Remover exemplos”.</div>` : ''}
      ${gdCaixa('O que preencher no produto', `<ol><li><strong>Nome e foto</strong> — a foto aparece no orçamento em PDF.</li><li><strong>Gramas</strong> — quanto de filamento a peça gasta. Está no fatiador (Bambu Studio, Orca, Cura…) depois de fatiar.</li><li><strong>Tempo de impressão</strong> — também vem do fatiador.</li><li><strong>Material e impressora</strong> — escolha entre as que você cadastrou.</li><li><strong>Pós-processamento, embalagem e atendimento</strong> — minutos que você gasta em cada etapa.</li></ol><p class="hint">Dica: em vez de digitar gramas e tempo, use o botão <strong>“Importar do fatiador”</strong> (plano Premium) e escolha o arquivo .gcode ou .3mf fatiado: o programa preenche sozinho.</p>`)}
      <div class="storage-actions"><button type="button" class="primary-btn" id="gd-novo-prod">Cadastrar um produto agora</button></div>
      <p class="hint">O guia fecha para você cadastrar e fica salvo: depois é só voltar em Ajuda → “Continuar o guia”.</p>`;
    gdq('gd-novo-prod').addEventListener('click', () => { if (!guardaEdicao('novo_produto')) return; guiaIrPara('objetos', () => openModal(null)); });
  },

  cliente(c) {
    const n = state.clientes.length;
    c.innerHTML = `
      <p class="guia-intro">Cadastre quem compra de você. Com o cliente salvo, o orçamento já puxa nome e telefone, e o programa guarda o <strong>histórico de compras</strong> dele. Isso ajuda a lembrar quem comprou o quê e quando voltar a falar com ele.</p>
      ${n ? `<div class="g-alert g-alert-ok">Você tem ${n} cliente${n > 1 ? 's' : ''} cadastrado${n > 1 ? 's' : ''}.</div>` : ''}
      ${gdCaixa('Cadastrar um cliente agora', `<div class="field-grid">${gdLinha('gd-cli-nome', 'Nome', gdTxt('gd-cli-nome', ''))}${gdLinha('gd-cli-tel', 'WhatsApp com DDD', gdTxt('gd-cli-tel', ''))}${gdLinha('gd-cli-email', 'E-mail (opcional)', gdTxt('gd-cli-email', ''))}</div><button type="button" class="ghost-btn small" id="gd-cli-salvar">Salvar cliente</button> <span class="hint" id="gd-cli-ok"></span>`)}
      <p class="hint">Você também pode cadastrar clientes depois, na aba Orçamentos e Pedidos → Clientes, ou direto na hora de montar um orçamento.</p>`;
    gdq('gd-cli-salvar').addEventListener('click', () => {
      const nome = gdq('gd-cli-nome').value.trim();
      if (!nome) { gdq('gd-cli-ok').textContent = 'Digite o nome do cliente.'; return; }
      if (!guardaEdicao()) return;
      gClienteUpsert({ nome, telefone: gdq('gd-cli-tel').value.trim(), email: gdq('gd-cli-email').value.trim() });
      scheduleSave();
      ['gd-cli-nome', 'gd-cli-tel', 'gd-cli-email'].forEach((id) => { gdq(id).value = ''; });
      gdq('gd-cli-ok').textContent = `“${nome}” foi salvo. Total: ${state.clientes.length}.`;
    });
  },

  orcamento(c) {
    c.innerHTML = `
      <p class="guia-intro">O orçamento é o que você manda para o cliente: um <strong>PDF com o seu logo, os produtos, os preços, o prazo e o QR Code do Pix</strong>. Ele junta tudo o que você configurou nos passos anteriores.</p>
      ${gdCaixa('Como montar um orçamento', `<ol><li>Abra <strong>Orçamentos e Pedidos → Novo orçamento</strong>.</li><li>Escolha o cliente (ou cadastre na hora).</li><li>Adicione os produtos e as quantidades. O preço vem pronto do cálculo; você pode dar desconto.</li><li>Confira validade, entrada e pagamento (já vêm dos padrões que você definiu).</li><li>Clique em <strong>Gerar PDF</strong> e envie ao cliente por WhatsApp ou e-mail.</li></ol>`)}
      <p class="hint">No plano de teste (Demo) você pode fazer 1 orçamento. O PDF dos planos Demo e Básico leva uma linha discreta “Feito com ${escapeHtml(PRODUTO.nome)}” no rodapé.</p>
      <div class="storage-actions"><button type="button" class="primary-btn" id="gd-novo-orc">Montar um orçamento agora</button></div>`;
    gdq('gd-novo-orc').addEventListener('click', () => { if (!guardaEdicao('novo_orcamento')) return; guiaIrPara('gestao', () => abrirOrcamento({})); });
  },

  pedido(c) {
    const lib = (id) => (typeof recursoLiberado === 'function' ? recursoLiberado(id) : true);
    c.innerHTML = `
      <p class="guia-intro">Quando o cliente aprova o orçamento, ele vira um <strong>pedido</strong>. É no pedido que você acompanha a produção e o pagamento.</p>
      ${gdCaixa('O caminho de uma venda', `<ol><li><strong>Orçamento enviado</strong> — o cliente analisa.</li><li><strong>Aprovado</strong> — o programa oferece criar o pedido.</li><li><strong>Em produção</strong> — a aba Filamento mostra quanto de cada material você vai precisar.</li><li><strong>Pronto e entregue</strong> — você muda a situação do pedido.</li><li><strong>Recebimento</strong> — registre a entrada e o saldo. ${lib('recebimentos') ? 'O painel “A receber” mostra quem ainda deve.' : '<em>O controle de recebimentos, despesas e lucro real é do plano Premium.</em>'}</li></ol>`)}
      <p class="hint">Combine sempre a entrada antes de começar a imprimir: ela cobre o material e protege você de pedidos cancelados.</p>`;
  },

  fim(c) {
    const o = state.orcamentoConfig; const s = state.settings;
    const item = (ok, txt, passo) => `<li class="${ok ? 'guia-ok' : 'guia-pend'}"><span aria-hidden="true">${ok ? '✓' : '○'}</span> ${escapeHtml(txt)}${ok ? '' : ` <button type="button" class="link-btn" data-ir="${passo}">preencher</button>`}</li>`;
    const idx = (id) => GUIA_PASSOS.findIndex((p) => p.id === id);
    const prod = state.objetos.some((x) => !x.exemplo);
    c.innerHTML = `
      <p class="guia-intro">Parabéns! Veja o que já está pronto e o que ainda dá para completar. Você pode voltar a este guia sempre que quiser, em <strong>Ajuda</strong>.</p>
      <ul class="guia-checklist">
        ${item(!!o.empresa, 'Nome do negócio', idx('negocio'))}
        ${item(!!o.logo, 'Logo no PDF', idx('negocio'))}
        ${item(!!o.pixChave, 'Chave Pix para o QR Code', idx('negocio'))}
        ${item(s.impressoras.every((i) => i.vidaUtilHoras > 0 && i.custo > 0), 'Impressoras com preço e vida útil', idx('impressoras'))}
        ${item(s.materiais.every((m) => m.pesoRolo > 0 && m.custoRolo > 0), 'Materiais com preço e peso do rolo', idx('materiais'))}
        ${item(s.tarifaEnergia > 0, 'Preço do kWh', idx('energia'))}
        ${item(s.valorHora > 0, 'Valor da sua hora de trabalho', idx('tempo'))}
        ${item(prod, 'Um produto seu cadastrado', idx('produto'))}
        ${item(state.clientes.length > 0, 'Um cliente cadastrado', idx('cliente'))}
        ${item(state.orcamentos.length > 0, 'Um orçamento feito', idx('orcamento'))}
      </ul>
      <p class="hint">Resumo da sua margem: <strong>${fmtNumBR(s.margem)}%</strong> sobre o custo, com ${fmtNumBR(s.impostoVendas)}% de impostos e taxas. Se você já vende, confirme em Configurações → <em>Não sei qual % colocar</em> se o seu preço de hoje está dando lucro.</p>`;
    c.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { guiaPasso = Number(b.dataset.ir); guiaRender(); }));
  },
};
