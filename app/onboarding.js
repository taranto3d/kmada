// ============================================================
// Primeira execução (onboarding) e produtos de exemplo.
//
// O assistente edita state.settings / state.orcamentoConfig diretamente (tudo
// é salvo na hora); "Pular" e "Voltar" são sempre permitidos. Termina marcando
// state.onboarding.concluido. Pode ser reaberto em Configurações ou na Ajuda.
// ============================================================

let onbPasso = 0;
let onbRevisao = false;
let onbExemplosMarcado = true;

const ONB_PASSOS = [
  { id: 'negocio', titulo: 'Seu negócio' },
  { id: 'energia', titulo: 'Energia elétrica' },
  { id: 'impressoras', titulo: 'Suas impressoras' },
  { id: 'materiais', titulo: 'Seus materiais' },
  { id: 'trabalho', titulo: 'Seu tempo e custos fixos' },
  { id: 'preco', titulo: 'Margem, impostos e falhas' },
  { id: 'fim', titulo: 'Tudo pronto' },
];

const $onb = (id) => document.getElementById(id);

function abrirOnboarding(revisao) {
  if (!guardaEdicao()) return;      // a configuração guiada grava as Configurações: em somente leitura não abre
  onbRevisao = !!revisao;
  onbPasso = 0;
  onbExemplosMarcado = !temExemplos() && !(state.objetos || []).length;
  $onb('onboarding').hidden = false;
  renderOnb();
}

function fecharOnboarding(concluir) {
  $onb('onboarding').hidden = true;
  if (concluir) {
    state.onboarding = { concluido: true, concluidoEm: new Date().toISOString(), exemplos: temExemplos() };
    scheduleSave();
  }
  renderTudo();
  if (concluir) irParaView('objetos');
}

function onbLinha(rotulo, campo, ajuda) {
  return `<div class="field-row"><label>${rotulo} ${ajuda ? Q(ajuda) : ''}</label>${campo}</div>`;
}

function renderOnb() {
  const total = ONB_PASSOS.length;
  const passo = ONB_PASSOS[onbPasso];
  const s = state.settings;
  $onb('onb-titulo').textContent = `${passo.titulo}`;
  $onb('onb-progresso').innerHTML = ONB_PASSOS.map((p, i) => `<span class="onb-bolinha${i === onbPasso ? ' atual' : (i < onbPasso ? ' feito' : '')}" title="${escapeAttr(p.titulo)}"></span>`).join('') + `<span class="onb-contagem">Passo ${onbPasso + 1} de ${total}</span>`;
  $onb('onb-voltar').hidden = onbPasso === 0;
  $onb('onb-pular').hidden = onbPasso === total - 1;
  $onb('onb-proximo').textContent = onbPasso === total - 1 ? 'Concluir' : 'Próximo →';
  const corpo = $onb('onb-corpo');

  if (passo.id === 'negocio') {
    corpo.innerHTML = `
      <div class="onb-boas-vindas">
        <div class="onb-marca"><img class="onb-palavra" data-marca-img="logoPalavra" alt="${escapeAttr(PRODUTO.nome)}" /><div class="assinatura onb-assina" data-marca-assinatura></div></div>
        <p class="onb-intro">Bem-vindo(a) ao <strong>${escapeHtml(PRODUTO.nome)}</strong>! Vamos configurar o básico em poucos passos. Os valores já vêm preenchidos com exemplos — troque pelos seus. <strong>Você pode pular qualquer passo</strong> e ajustar tudo depois em Configurações.</p>
      </div>
      <div class="negocio-topo">
        <div class="logo-box">
          <div class="photo-preview logo-preview" id="onb-logo-preview"><span>Sem logo</span></div>
          <div class="photo-actions">
            <button type="button" class="ghost-btn small" id="onb-logo-btn">Escolher logo</button>
            <input type="file" id="onb-logo-input" accept="image/png,image/jpeg,image/webp" hidden />
          </div>
        </div>
        <div style="flex:1">
          ${onbLinha('Nome do seu negócio', `<input type="text" id="onb-nome" placeholder="Ex.: Oficina 3D da Ana" value="${escapeAttr(state.orcamentoConfig.empresa)}" />`, 'negocio')}
          <p class="hint">O nome e o logo aparecem nos PDFs de orçamento que você enviar aos clientes.</p>
        </div>
      </div>`;
    $onb('onb-nome').addEventListener('input', (e) => { state.orcamentoConfig.empresa = e.target.value.trim(); scheduleSave(); });
    $onb('onb-logo-btn').addEventListener('click', () => $onb('onb-logo-input').click());
    $onb('onb-logo-input').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { await salvarLogoDoArquivo(f); onbMostrarLogo(); } catch (err) { console.error(err); alert(err && err.message === 'arquivo-nao-e-imagem' ? 'Este arquivo não é uma imagem válida. Escolha um PNG, JPG ou WEBP.' : 'Não foi possível usar esta imagem como logo.'); }
    });
    onbMostrarLogo();
    if (typeof marcaAplicar === 'function') marcaAplicar();   // põe o logo do dragão (nome do arquivo vem de marca.js)
  } else if (passo.id === 'energia') {
    corpo.innerHTML = `
      <p class="onb-intro">A impressora gasta energia enquanto imprime. Para saber quanto isso custa em cada peça, precisamos do preço do <strong>kWh</strong> — está na sua conta de luz.</p>
      ${onbLinha('Custo do kWh <span class="unit">R$/kWh</span>', `<input type="text" inputmode="decimal" data-num step="0.001" min="0" id="onb-kwh" value="${nv(s.tarifaEnergia)}" />`, 'kwh')}
      <p class="hint">Exemplo: se o kWh custa R$ 0,90 e a impressora usa 250 W (0,25 kW) por 4 horas, a energia dessa peça custa 0,25 × 4 × 0,90 = R$ 0,90.</p>`;
    $onb('onb-kwh').addEventListener('input', (e) => { s.tarifaEnergia = pnum(e.target.value) || 0; scheduleSave(); });
  } else if (passo.id === 'impressoras') {
    corpo.innerHTML = `
      <p class="onb-intro">Cadastre a(s) impressora(s) que você usa. O <strong>consumo</strong> define a energia; o <strong>preço</strong> e a <strong>vida útil</strong> definem o desgaste (depreciação) que entra no custo de cada hora impressa.</p>
      <div id="onb-lista-imp" class="subtable"></div>
      <button type="button" class="ghost-btn small" id="onb-add-imp">+ Adicionar impressora</button>`;
    renderOnbImpressoras();
    $onb('onb-add-imp').addEventListener('click', () => {
      s.impressoras.push({ id: 'imp_' + Date.now(), nome: 'Nova impressora', custo: 2500, vidaUtilHoras: 5000, potenciaW: 250, manutencaoHora: 0 });
      scheduleSave(); renderOnbImpressoras();
    });
  } else if (passo.id === 'materiais') {
    corpo.innerHTML = `
      <p class="onb-intro">Cadastre os filamentos que você usa. O custo por grama é o <strong>preço do rolo ÷ peso do rolo</strong>. Você pode adicionar outros materiais depois.</p>
      <div id="onb-lista-mat" class="subtable"></div>
      <button type="button" class="ghost-btn small" id="onb-add-mat">+ Adicionar material</button>`;
    renderOnbMateriais();
    $onb('onb-add-mat').addEventListener('click', () => {
      s.materiais.push({ id: 'mat_' + Date.now(), nome: 'Novo material', custoRolo: 110, pesoRolo: 1000, perdaPct: 0 });
      scheduleSave(); renderOnbMateriais();
    });
  } else if (passo.id === 'trabalho') {
    corpo.innerHTML = `
      <p class="onb-intro">Seu tempo também custa — mesmo que você ainda não se pague. Defina quanto vale a sua hora de trabalho (pós-processamento, embalagem, atendimento). Se tiver custos fixos (aluguel, internet…), informe também; senão deixe 0.</p>
      <div class="field-grid">
        ${onbLinha('Valor da hora de trabalho <span class="unit">R$/h</span>', `<input type="text" inputmode="decimal" data-num step="0.01" min="0" id="onb-hora" value="${nv(s.valorHora)}" />`, 'hora')}
        ${onbLinha('Custos fixos por mês (opcional) <span class="unit">R$/mês</span>', `<input type="text" inputmode="decimal" data-num step="0.01" min="0" id="onb-aluguel" value="${nv(s.aluguelMensal)}" />`, 'aluguel')}
        ${onbLinha('Peças que você produz por mês <span class="unit">peças</span>', `<input type="text" inputmode="decimal" data-num step="1" min="1" id="onb-pecasmes" value="${nv(s.pecasPorMes)}" />`, 'pecasmes')}
      </div>`;
    $onb('onb-hora').addEventListener('input', (e) => { s.valorHora = pnum(e.target.value) || 0; scheduleSave(); });
    $onb('onb-aluguel').addEventListener('input', (e) => { s.aluguelMensal = pnum(e.target.value) || 0; scheduleSave(); });
    $onb('onb-pecasmes').addEventListener('input', (e) => { s.pecasPorMes = Math.round(pnum(e.target.value) || 0); scheduleSave(); });
  } else if (passo.id === 'preco') {
    corpo.innerHTML = `
      <p class="onb-intro">Agora, como o preço de venda é formado: o programa soma todos os custos e acrescenta a <strong>margem</strong> desejada; depois soma <strong>impostos e taxas</strong> de venda. Uma <strong>taxa de falha</strong> cobre as impressões que dão errado.</p>
      <div class="field-grid">
        ${onbLinha('Margem desejada sobre o custo <span class="unit">%</span>', `<input type="text" inputmode="decimal" data-num step="0.1" min="0" id="onb-margem" value="${nv(s.margem)}" />`, 'margem')}
        ${onbLinha('Impostos e taxas de venda <span class="unit">%</span>', `<input type="text" inputmode="decimal" data-num step="0.1" min="0" max="95" id="onb-imposto" value="${nv(s.impostoVendas)}" />`, 'imposto')}
        ${onbLinha('Taxa de falha <span class="unit">%</span>', `<input type="text" inputmode="decimal" data-num step="0.1" min="0" max="100" id="onb-falha" value="${nv(s.taxaFalha)}" />`, 'falha')}
      </div>
      <p class="hint">Exemplo: custo de R$ 10,00 com margem de 80% → preço de R$ 18,00 (lucro de R$ 8,00, que é 44% do preço). Os valores acima são só ponto de partida.</p>
      <p class="hint">Já vende alguma peça? <button type="button" class="link-btn" id="onb-margem-nao-sei">Não sei qual % colocar</button> — o programa calcula a sua margem de hoje a partir de um produto que você vende.</p>`;
    { const bm = $onb('onb-margem-nao-sei'); if (bm && typeof margemAssistente === 'function') bm.addEventListener('click', () => margemAssistente()); }
    $onb('onb-margem').addEventListener('input', (e) => { s.margem = pnum(e.target.value) || 0; scheduleSave(); });
    $onb('onb-imposto').addEventListener('input', (e) => { s.impostoVendas = pnum(e.target.value) || 0; scheduleSave(); });
    $onb('onb-falha').addEventListener('input', (e) => { s.taxaFalha = pnum(e.target.value) || 0; scheduleSave(); });
  } else {
    const tem = temExemplos();
    corpo.innerHTML = `
      <p class="onb-intro">Pronto! Você pode mudar tudo isso a qualquer momento em <strong>Configurações</strong>. Dica: os balões <button type="button" class="help-q" data-help="comoUsarAjuda" aria-label="Exemplo de balão de ajuda">?</button> ao lado dos campos explicam cada um${(typeof PRODUTO !== 'undefined' && PRODUTO.referenciasCurso === true) ? ' e indicam o módulo do curso para aprofundar' : ''}.</p>
      <div class="onb-resumo">
        <div><small>Negócio</small><strong>${escapeHtml(state.orcamentoConfig.empresa || '(sem nome)')}</strong></div>
        <div><small>kWh</small><strong>${fmtR$(s.tarifaEnergia)}</strong></div>
        <div><small>Impressoras</small><strong>${s.impressoras.length}</strong></div>
        <div><small>Materiais</small><strong>${s.materiais.length}</strong></div>
        <div><small>Hora de trabalho</small><strong>${fmtR$(s.valorHora)}</strong></div>
        <div><small>Margem · impostos</small><strong>${s.margem}% · ${s.impostoVendas}%</strong></div>
      </div>
      ${tem ? '<p class="hint">Os produtos de exemplo já estão carregados. Remova-os com “Remover exemplos” em Produtos.</p>' : `
      <label class="onb-exemplos"><input type="checkbox" id="onb-exemplos" ${onbExemplosMarcado ? 'checked' : ''} />
        <span><strong>Carregar 3 produtos de exemplo</strong> (Benchy, chaveiro suporte de celular e chaveiro polvo, com tempo e filamento reais e foto). Servem para você ver como o cálculo funciona; saem com um clique em “Remover exemplos”.</span></label>`}`;
    const cb = $onb('onb-exemplos');
    if (cb) cb.addEventListener('change', () => { onbExemplosMarcado = cb.checked; });
  }
}

async function onbMostrarLogo() {
  const prev = $onb('onb-logo-preview'); if (!prev) return;
  const f = state.orcamentoConfig.logo;
  const url = f ? await readImageAsDataUrl(f, imagesDir) : null;
  prev.innerHTML = url ? `<img src="${url}" alt="Logo" />` : '<span>Sem logo</span>';
}

function renderOnbImpressoras() {
  const box = $onb('onb-lista-imp'); box.innerHTML = '';
  const lista = state.settings.impressoras;
  lista.forEach((imp, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row onb-imp-row';
    row.innerHTML = `
      <div><label>Modelo / nome</label><input type="text" data-f="nome" value="${escapeAttr(imp.nome)}" /></div>
      <div><label>Consumo (W) ${idx === 0 ? Q('impressora_w') : ''}</label><input type="text" inputmode="decimal" data-num step="1" min="0" data-f="potenciaW" value="${nv(imp.potenciaW)}" /></div>
      <div><label>Preço (R$) ${idx === 0 ? Q('impressora_preco') : ''}</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="custo" value="${nv(imp.custo)}" /></div>
      <div><label>Vida útil (horas) ${idx === 0 ? Q('impressora_vida') : ''}</label><input type="text" inputmode="decimal" data-num step="1" data-f="vidaUtilHoras" value="${nv(imp.vidaUtilHoras)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover impressora">✕</button>`;
    row.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => {
      const f = i.dataset.f; imp[f] = f === 'nome' ? i.value : (pnum(i.value) || 0); marcarObrigatorios(row); scheduleSave();
    }));
    row.querySelector('.remove-btn').addEventListener('click', () => {
      if (lista.length <= 1) { alert('É preciso manter ao menos uma impressora.'); return; }
      lista.splice(idx, 1); scheduleSave(); renderOnbImpressoras();
    });
    box.appendChild(row);
    marcarObrigatorios(row);
  });
}

function renderOnbMateriais() {
  const box = $onb('onb-lista-mat'); box.innerHTML = '';
  const lista = state.settings.materiais;
  lista.forEach((mat, idx) => {
    const row = document.createElement('div');
    row.className = 'subtable-row onb-mat-row';
    row.innerHTML = `
      <div><label>Nome do material</label><input type="text" data-f="nome" value="${escapeAttr(mat.nome)}" /></div>
      <div><label>Preço do rolo (R$) ${idx === 0 ? Q('rolo') : ''}</label><input type="text" inputmode="decimal" data-num step="0.01" min="0" data-f="custoRolo" value="${nv(mat.custoRolo)}" /></div>
      <div><label>Peso do rolo (g)</label><input type="text" inputmode="decimal" data-num step="1" data-f="pesoRolo" value="${nv(mat.pesoRolo)}" /></div>
      <button class="remove-btn" title="Remover" aria-label="Remover material">✕</button>`;
    row.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => {
      const f = i.dataset.f; mat[f] = f === 'nome' ? i.value : (pnum(i.value) || 0); marcarObrigatorios(row); scheduleSave();
    }));
    row.querySelector('.remove-btn').addEventListener('click', () => {
      if (lista.length <= 1) { alert('É preciso manter ao menos um material.'); return; }
      const id = mat.id; lista.splice(idx, 1);
      state.objetos.forEach((o) => { if (o.materialId === id) o.materialId = lista[0].id; });
      scheduleSave(); renderOnbMateriais();
    });
    box.appendChild(row);
    marcarObrigatorios(row);
  });
}

$onb('onb-voltar').addEventListener('click', () => { if (onbPasso > 0) { onbPasso--; renderOnb(); } });
// Campos obrigatórios (divisores) do passo atual; devolve o texto do problema ou ''.
function onbValidarPasso() {
  const id = ONB_PASSOS[onbPasso].id;
  const s = state.settings;
  if (id === 'impressoras') {
    const r = s.impressoras.find((i) => !(Number(i.vidaUtilHoras) > 0));
    if (r) return `Preencha a vida útil (em horas) da impressora “${r.nome || 'impressora'}” — precisa ser maior que zero (o desgaste é o preço dividido por ela). Dica: 5000 h é um valor comum.`;
  } else if (id === 'materiais') {
    const r = s.materiais.find((m) => !(Number(m.pesoRolo) > 0));
    if (r) return `Preencha o peso do rolo de “${r.nome || 'material'}” — precisa ser maior que zero (o custo por grama é o preço dividido por ele). Rolos comuns têm 1000 g.`;
  } else if (id === 'trabalho') {
    if (Number(s.aluguelMensal) > 0 && !(Number(s.pecasPorMes) > 0)) return 'Informe quantas peças você produz por mês (maior que zero) para os custos fixos entrarem no preço.';
  }
  return '';
}
function onbMostrarErro(msg) {
  let el = $onb('onb-erro');
  if (!el) { el = document.createElement('div'); el.id = 'onb-erro'; el.className = 'obj-erro'; $onb('onb-corpo').prepend(el); }
  el.hidden = !msg; el.innerHTML = msg ? marcaIcone('aviso') + escapeHtml(msg) : '';
  if (msg) marcarObrigatorios($onb('onb-corpo'));
  if (msg) el.scrollIntoView({ block: 'nearest' });
}
$onb('onb-pular').addEventListener('click', async () => {
  if (onbPasso >= ONB_PASSOS.length - 1) return;
  const msg = onbValidarPasso();
  if (msg && !(await kmConfirm(msg + '\n\nSe pular agora, os preços ficarão INCOMPLETOS até você preencher (um aviso vermelho vai ficar no topo do programa).\n\nPular mesmo assim?'))) { onbMostrarErro(msg); return; }
  onbPasso++; renderOnb();
});
$onb('onb-proximo').addEventListener('click', () => {
  const msg = onbValidarPasso();
  if (msg) { onbMostrarErro(msg); return; }
  if (onbPasso < ONB_PASSOS.length - 1) { onbPasso++; renderOnb(); return; }
  if (onbExemplosMarcado && !temExemplos()) carregarExemplos(true);
  fecharOnboarding(true);
});
$onb('onb-pular-tudo').addEventListener('click', () => fecharOnboarding(true));
document.getElementById('btn-rever-onboarding').addEventListener('click', () => abrirOnboarding(true));

// ============================================================
// Produtos de exemplo (fictícios) — com selo "Exemplo", removíveis com um clique
// ============================================================
function temExemplos() {
  return !!(state && (state.objetos || []).some((o) => o.exemplo));
}

function atualizarBotoesExemplos() {
  const tem = temExemplos();
  const c = document.getElementById('btn-carregar-exemplos'), r = document.getElementById('btn-remover-exemplos');
  if (c) c.hidden = tem;
  if (r) r.hidden = !tem;
}

// Copia uma foto que vem junto do programa (images/exemplos/) para a pasta de imagens do usuário. Devolve o nome do arquivo ou null.
async function copiarFotoExemplo(arquivo, tag) {
  try {
    const r = await fetch('images/exemplos/' + arquivo);
    if (!r.ok) return null;
    const buf = await r.arrayBuffer();
    const nome = `img_ex_${tag}.jpg`;
    await Neutralino.filesystem.writeBinaryFile(imagesDir + '/' + nome, buf);
    return nome;
  } catch (e) { return null; }
}

let carregandoExemplos = false;
async function carregarExemplos(silencioso) {
  if (!guardaEdicao()) return;
  if (carregandoExemplos) return;
  if (temExemplos()) { if (!silencioso) alert('Os exemplos já estão carregados.'); return; }
  carregandoExemplos = true;
  try {
    const s = state.settings;
    const matPor = (re, alt) => (s.materiais.find((m) => re.test(m.nome) && !m.exemplo) || s.materiais.find((m) => re.test(m.nome)) || s.materiais[alt] || s.materiais[0]).id;
    const pla = matPor(/pla/i, 0);
    // O polvo usa 3 cores de PLA: cada cor é um material próprio, porque o preço do rolo muda de cor para cor.
    // Se você já tem a cor cadastrada ("PLA Vermelho"...), usa a sua; senão cria com o custo do seu PLA mais um acréscimo por cor (vermelho +R$ 5, branco +R$ 10, preto igual), só para o exemplo mostrar que o rolo muda de preço (e sai junto ao remover os exemplos).
    const plaBase = s.materiais.find((m) => m.id === pla) || s.materiais[0];
    const corPla = (cor, id, acrescimo) => {
      const ja = s.materiais.find((m) => new RegExp('pla.*' + cor, 'i').test(m.nome) || new RegExp(cor + '.*pla', 'i').test(m.nome));
      if (ja) return ja.id;
      s.materiais.push({ id, nome: 'PLA ' + cor.charAt(0).toUpperCase() + cor.slice(1), custoRolo: Math.round((plaBase.custoRolo + acrescimo) * 100) / 100, pesoRolo: plaBase.pesoRolo, perdaPct: plaBase.perdaPct || 0, exemplo: true });
      return id;
    };
    const plaVermelho = corPla('vermelho', 'mat_ex_vermelho', 5), plaBranco = corPla('branco', 'mat_ex_branco', 10), plaPreto = corPla('preto', 'mat_ex_preto', 0);
    const imp = s.impressoras[0].id;
    const caixa = (i) => (s.caixas[Math.min(i, s.caixas.length - 1)] || s.caixas[0]).nome;
    const novosItens = [{ id: 'ferr_ex_argola', nome: 'Argola de chaveiro com corrente', custo: 0.24, exemplo: true }];
    novosItens.forEach((f) => { if (!s.ferragens.some((x) => x.id === f.id)) s.ferragens.push(f); });

    // Exemplos com dados reais de impressão (tempo e filamento medidos no fatiador), modelos do MakerWorld.
    const nota = (txt) => 'Produto de EXEMPLO — tempo e filamento reais de impressão, para você ver como o cálculo funciona. Modelo e foto: MakerWorld. ' + txt;
    const base = { foto: null, impressoraId: imp, caixaCustom: 0, ferragens: [], outros: [], materiaisExtras: [], incluirFrete: false, custoFrete: 0, devMin: 0, devValorHora: s.valorHora, margemManual: null, precoConfirmado: null, pecasPorLote: 1, exemplo: true };
    const t = Date.now();
    const exemplos = [
      Object.assign({}, base, { id: 'obj_ex_' + t + '_1', nome: 'Benchy (barquinho de teste)', gramas: 11, materialId: pla, horasImpressao: 28 / 60, posProcessamento: 2, embalagemMin: 1, atendimentoMin: 2, caixaNome: caixa(0), _foto: 'benchy.jpg',
        notas: nota('Impressão: 28 min e 11 g de PLA.') }),
      Object.assign({}, base, { id: 'obj_ex_' + t + '_2', nome: 'Chaveiro suporte de celular', gramas: 18, materialId: pla, horasImpressao: 41 / 60, posProcessamento: 3, embalagemMin: 2, atendimentoMin: 3, caixaNome: caixa(0), ferragens: [{ ferragemId: 'ferr_ex_argola', quantidade: 1 }], _foto: 'chaveiro-suporte-celular.jpg',
        notas: nota('Impressão: 41 min e 18 g de PLA, mais a argola do chaveiro (R$ 0,24).') }),
      Object.assign({}, base, { id: 'obj_ex_' + t + '_3', nome: 'Chaveiro polvo (3 cores)', gramas: 9, materialId: plaVermelho, materiaisExtras: [{ materialId: plaBranco, gramas: 2, horasImpressao: 0 }, { materialId: plaPreto, gramas: 1, horasImpressao: 0 }], horasImpressao: 58 / 60, posProcessamento: 5, embalagemMin: 2, atendimentoMin: 3, caixaNome: caixa(0), ferragens: [{ ferragemId: 'ferr_ex_argola', quantidade: 1 }], _foto: 'chaveiro-polvo.jpg',
        notas: nota('Duas bandejas: corpo 45 min (9 g vermelho) + olhos 13 min (2 g branco e 1 g preto) = 58 min e 12 g de PLA. Cada cor é um material separado (o tempo entra uma vez só), assim o preço do rolo de cada cor conta certo (no exemplo: vermelho +R$ 5 e branco +R$ 10 sobre o seu PLA; ajuste em Configurações → Materiais); mais a argola do chaveiro (R$ 0,24).') }),
    ];
    for (let i = 0; i < exemplos.length; i++) {
      const ex = exemplos[i];
      ex.foto = await copiarFotoExemplo(ex._foto, t + '_' + (i + 1));
      delete ex._foto;
    }
    if (temExemplos()) return;   // outra janela/ação carregou enquanto copiava as fotos
    state.objetos.push(...exemplos);
    scheduleSave();
    renderObjetosGrid();
    if (typeof gestaoAtualizar === 'function') gestaoAtualizar();
    renderConfigForm();
    if (!silencioso) irParaView('objetos');
  } finally { carregandoExemplos = false; }
}

async function removerExemplos() {
  if (!guardaEdicao()) return;
  if (!temExemplos()) { alert('Não há produtos de exemplo para remover.'); return; }
  const n = state.objetos.filter((o) => o.exemplo).length;
  const fotosEx = state.objetos.filter((o) => o.exemplo && o.foto && /^img_ex_/.test(o.foto)).map((o) => o.foto);
  if (!(await kmConfirm(`Remover os ${n} produtos de exemplo?\n\nSó saem os produtos com o selo “Exemplo”. O que você criou (ou editou e salvou) continua.`))) return;
  state.objetos = state.objetos.filter((o) => !o.exemplo);
  fotosEx.forEach((f) => { Neutralino.filesystem.remove(imagesDir + '/' + f).catch(() => {}); });   // só as fotos que vieram com o programa
  // itens de insumo de exemplo que nenhum produto restante usa
  // cores de PLA criadas só para o exemplo: saem se nenhum produto usa (nunca fica sem material)
  const matUsado = (id) => state.objetos.some((o) => o.materialId === id || (o.materiaisExtras || []).some((x) => x.materialId === id));
  const restantes = state.settings.materiais.filter((m) => !m.exemplo || matUsado(m.id));
  if (restantes.length) state.settings.materiais = restantes;
  state.settings.ferragens = state.settings.ferragens.filter((f) => !f.exemplo || state.objetos.some((o) => (o.ferragens || []).some((x) => x.ferragemId === f.id)));
  state.onboarding.exemplos = false;
  scheduleSave();
  renderObjetosGrid();
  renderConfigForm();
  if (typeof gestaoAtualizar === 'function') gestaoAtualizar();
}

['btn-carregar-exemplos', 'btn-cfg-carregar-exemplos'].forEach((id) => document.getElementById(id).addEventListener('click', () => carregarExemplos(false)));
['btn-remover-exemplos', 'btn-cfg-remover-exemplos'].forEach((id) => document.getElementById(id).addEventListener('click', removerExemplos));
