// ============================================================
// Ajuda embutida: balões "?" ao lado dos campos e a aba "Ajuda".
// Os textos e o mapa para o curso ficam em ajuda-curso.js.
// ============================================================

// HTML de um botão "?" (para usar dentro de templates).
function Q(chave) {
  const d = (typeof AJUDA_CAMPOS !== 'undefined') ? AJUDA_CAMPOS[chave] : null;
  const rot = d ? 'Ajuda: ' + d.titulo : 'Ajuda';
  return `<button type="button" class="help-q" data-help="${chave}" aria-label="${rot.replace(/"/g, '&quot;')}">?</button>`;
}

// As referências ao curso só aparecem se produto.js tiver referenciasCurso: true.
const ajudaMostraCurso = () => !(typeof PRODUTO !== 'undefined' && PRODUTO.referenciasCurso !== true);

function ajudaCursoHtml(lista) {
  if (!ajudaMostraCurso() || !lista || !lista.length) return '';
  return lista.map((ref) => `<span class="help-curso">Veja ${escapeHtml(cursoRotulo(ref, true))}</span>`).join('');
}

let ajudaBotaoAtual = null;
function fecharBalaoAjuda() {
  const pop = document.getElementById('help-pop');
  if (pop) pop.hidden = true;
  ajudaBotaoAtual = null;
}

function abrirBalaoAjuda(btn) {
  const d = AJUDA_CAMPOS[btn.dataset.help];
  const pop = document.getElementById('help-pop');
  if (!d || !pop) return;
  if (ajudaBotaoAtual === btn && !pop.hidden) { fecharBalaoAjuda(); return; }
  pop.innerHTML = `<strong>${escapeHtml(d.titulo)}</strong><p>${escapeHtml(d.texto)}</p>${ajudaCursoHtml(d.curso)}<button type="button" class="help-mais" data-act="abrir-ajuda">Abrir a Ajuda completa</button>`;
  pop.hidden = false;
  ajudaBotaoAtual = btn;
  const r = btn.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), window.innerWidth - pw - 8);
  let top = r.bottom + 8;
  if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('.help-q');
  if (btn) { e.preventDefault(); e.stopPropagation(); abrirBalaoAjuda(btn); return; }
  const mais = e.target.closest && e.target.closest('[data-act="abrir-ajuda"]');
  if (mais) { fecharBalaoAjuda(); irParaView('ajuda'); return; }
  if (!e.target.closest || !e.target.closest('#help-pop')) fecharBalaoAjuda();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharBalaoAjuda(); });
window.addEventListener('resize', fecharBalaoAjuda);
document.addEventListener('scroll', fecharBalaoAjuda, true);

// ---------------- aba Ajuda ----------------
let ajudaBusca = '';

function renderAjuda() {
  const box = document.getElementById('ajuda-conteudo');
  if (!box) return;
  const q = ajudaBusca.trim().toLowerCase();
  const gl = AJUDA_GLOSSARIO.filter((g) => !q || (g.termo + ' ' + g.def).toLowerCase().includes(q));
  const refCurso = (ref) => ref && ajudaMostraCurso() ? `<span class="help-curso">${escapeHtml(cursoRotulo(ref, true))}</span>` : '';
  const trilhas = Object.entries(MODULOS_CURSO).map(([t, tr]) => `
    <div class="card ajuda-trilha"><h3>${escapeHtml(tr.nome)}</h3>
      <ol>${Object.entries(tr.modulos).map(([m, nome]) => `<li><strong>Módulo ${m}</strong> — ${escapeHtml(nome)}</li>`).join('')}</ol></div>`).join('');
  box.innerHTML = `
    <section class="card wide ajuda-bloco guia-card">
      <h2>Guia passo a passo completo</h2>
      <p class="hint">Do zero até o primeiro orçamento em PDF: o guia explica cada informação (impressoras e horas de uso, energia, materiais, seu tempo, custos fixos, dados do PDF, cliente, orçamento…) e você preenche tudo ali mesmo. Dá para sair e continuar depois.</p>
      <div class="storage-actions">
        <button class="primary-btn" id="ajuda-guia">${Number.isInteger(localCfg.guiaPasso) && localCfg.guiaPasso > 0 ? 'Continuar o guia (passo ' + (localCfg.guiaPasso + 1) + ')' : 'Começar o guia'}</button>
        ${Number.isInteger(localCfg.guiaPasso) && localCfg.guiaPasso > 0 ? '<button class="ghost-btn" id="ajuda-guia-zero">Recomeçar do início</button>' : ''}
        <button class="ghost-btn" id="ajuda-margem">Descobrir minha margem de lucro</button>
      </div>
    </section>

    <section class="card wide ajuda-bloco">
      <h2>Comece por aqui</h2>
      <ol class="ajuda-lista">${AJUDA_INICIO.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ol>
      <div class="storage-actions">
        <button class="ghost-btn small" data-go="config">Ir para Configurações</button>
        <button class="ghost-btn small" data-go="objetos">Ir para Produtos</button>
        <button class="ghost-btn small" id="ajuda-onboarding">Rever configuração guiada</button>
      </div>
    </section>

    <section class="card wide ajuda-bloco" id="ajuda-calculo">
      <h2>Como calcular o preço — passo a passo</h2>
      <p class="hint">É exatamente o que o programa faz em cada produto. Cada linha aparece no “Resumo do preço”.</p>
      <ol class="ajuda-passos">${AJUDA_PASSOS.map((p) => `<li><strong>${escapeHtml(p.titulo)}.</strong> ${escapeHtml(p.texto)} ${refCurso(p.curso)}</li>`).join('')}</ol>
      <div class="ajuda-exemplo" id="ajuda-exemplo"></div>
    </section>

    <section class="card wide ajuda-bloco" id="ajuda-glossario">
      <h2>Glossário</h2>
      <div class="g-bar"><input type="search" id="ajuda-busca" placeholder="Buscar termo…" value="${escapeAttr(ajudaBusca)}" /></div>
      <dl class="ajuda-gl">${gl.length ? gl.map((g) => `<dt>${escapeHtml(g.termo)}</dt><dd>${escapeHtml(g.def)} ${refCurso(g.curso)}</dd>`).join('') : '<p class="hint">Nenhum termo encontrado.</p>'}</dl>
    </section>

    ${ajudaMostraCurso() ? `<section class="card wide ajuda-bloco">
      <h2>Mapa do curso</h2>
      <p class="hint">Os balões “?” ao lado dos campos indicam em qual módulo aprofundar. Estes são os módulos:</p>
      <div class="config-grid ajuda-trilhas">${trilhas}</div>
    </section>` : ''}

    <section class="card wide ajuda-bloco">
      <h2>Perguntas frequentes</h2>
      <details><summary>Como ligo o modo noturno?</summary><p>Clique em <strong>Modo noturno</strong>, no menu lateral (embaixo), para alternar entre claro e escuro. Em <strong>Configurações → Aparência</strong> você também pode escolher <strong>Automático</strong> (segue o tema do Windows), <strong>Claro</strong> ou <strong>Escuro</strong>. O modo noturno vale só para a tela: os PDFs de orçamento e os recibos continuam sempre claros.</p></details>
      <details><summary>Onde ficam os meus dados?</summary><p>Na pasta indicada em Configurações → Pasta dos dados, no arquivo <code>dados.json</code>, com fotos em <code>imagens</code>, PDFs de orçamento em <code>orcamentos</code>, recibos em <code>recibos</code> e cópias em <code>backups</code>. Por padrão, seus dados (produtos, clientes, orçamentos) nunca são enviados pela internet: a única conversa com a internet é a conferência da licença (chave, nome do computador e um código irreversível dele). A exceção é a sincronização na nuvem do plano Premium (que também dá acesso pelo celular): se você ligar, uma cópia criptografada com uma senha que só você conhece fica no servidor do Kmada, e você pode desligar e apagar essa cópia quando quiser. Para pedir a exclusão dos seus dados pessoais (cadastro e nuvem), fale com o suporte.</p></details>
      <details><summary>Como funciona a licença? Posso usar em outro computador?</summary><p>A chave vale para até 2 computadores ao mesmo tempo. O programa confirma a licença pela internet ao abrir e funciona até 14 dias sem conexão. Para trocar de computador, abra Configurações → Sobre → Licença e use “Liberar este computador” (ou “Desativar este computador”); são 3 liberações por ano. Seus dados nunca são apagados por causa da licença.</p></details>
      <details><summary>Esqueci a senha da sincronização (Premium). E agora?</summary><p>Se você guardou a <strong>chave de recuperação</strong> (ela é mostrada quando a sincronização é criada), vá em Configurações → Sincronização na nuvem → Ligar → <strong>Esqueci a senha</strong>, digite a chave e escolha uma senha nova: nada se perde. Sem a chave, ninguém consegue abrir a cópia da nuvem (nem o suporte). Nesse caso, no mesmo lugar, apague a cópia da nuvem e crie de novo: o computador que tem os seus dados envia tudo outra vez. Dica: guarde a chave de recuperação em um gerenciador de senhas ou em papel.</p></details>
      <details><summary>Como atualizo o programa sem perder nada?</summary><p>Substitua o arquivo .exe pelo novo. Os dados ficam na pasta de dados e continuam lá.</p></details>
      <details><summary>Mudei o preço do filamento. E os produtos?</summary><p>Altere o preço do rolo em Configurações → Materiais. Todos os produtos que usam aquele filamento são recalculados na hora, e os que ficaram com o preço diferente do que está na sua loja aparecem em “Preços para reajustar” (Orçamentos e Pedidos), com o motivo e quanto muda por peça. Orçamentos já salvos mantêm os valores da época. ${ajudaCursoHtml(AJUDA_CAMPOS.reajuste.curso)}</p></details>
      <details><summary>Como registro o pagamento de um cliente?</summary><p>Em Orçamentos e Pedidos → Pedidos, clique em “Recebimentos” no pedido, informe data, valor e forma e clique em “Registrar recebimento”. Quando você cria o pedido, o programa sugere lançar a entrada combinada no orçamento. Em cada recebimento há o botão “Recibo”, que gera um PDF simples com a marca do seu negócio. ${ajudaCursoHtml(AJUDA_CAMPOS.recebimentos.curso)}</p></details>
      <details><summary>Onde vejo quem está me devendo?</summary><p>Na aba “A receber”: saldo de cada pedido, vencimento e atrasados em primeiro lugar. O botão “Cobrar” abre uma mensagem pronta para copiar ou enviar pelo WhatsApp (só quando você clica). ${ajudaCursoHtml(AJUDA_CAMPOS.areceber.curso)}</p></details>
      <details><summary>Qual a diferença entre lucro real e lucro calculado?</summary><p>O lucro calculado vem dos orçamentos aprovados (preço menos custo de produção e impostos estimados). O lucro real é o que entrou no mês (recebimentos) menos as despesas que você lançou. Eles diferem quando a venda e o pagamento caem em meses diferentes, quando há descontos ou custos que o orçamento não previa. ${ajudaCursoHtml(AJUDA_CAMPOS.lucroReal.curso)}</p></details>
      <details><summary>Como entrego os números ao contador?</summary><p>No Painel, abra “Exportar para o contador (CSV)”, escolha o período e baixe pedidos, recebimentos, despesas e clientes. Os arquivos abrem direto no Excel. Confira o limite do MEI do ano com o contador. ${ajudaCursoHtml(AJUDA_CAMPOS.csv.curso)}</p></details>
      <details><summary>O QR Code do Pix não aparece no PDF.</summary><p>Preencha a chave Pix em Configurações → Meu negócio. Sem chave, o PDF sai sem QR Code.</p></details>
      <details><summary>Posso vender qualquer modelo 3D que baixei?</summary><p>Não necessariamente. Cada modelo tem uma licença; muitas proíbem uso comercial. Confira antes de vender. ${ajudaCursoHtml(AJUDA_CAMPOS.licencaModelos.curso)}</p></details>
      <p class="hint">Este conteúdo é educativo e não substitui orientação de contador ou advogado.</p>
    </section>
    <div class="assinatura ajuda-assina" data-marca-assinatura></div>`;
  renderAjudaExemplo();
  if (typeof marcaAplicar === 'function') marcaAplicar();
  const busca = document.getElementById('ajuda-busca');
  if (busca) busca.addEventListener('input', (e) => {
    ajudaBusca = e.target.value;
    renderAjuda();
    const nova = document.getElementById('ajuda-busca');
    if (nova) { nova.focus(); nova.setSelectionRange(nova.value.length, nova.value.length); }
  });
  box.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => irParaView(b.dataset.go)));
  const gb = document.getElementById('ajuda-guia'); if (gb) gb.addEventListener('click', () => { if (typeof guiaAbrir === 'function') guiaAbrir(); });
  const gz = document.getElementById('ajuda-guia-zero'); if (gz) gz.addEventListener('click', () => { if (typeof guiaAbrir === 'function') guiaAbrir(0); });
  const gm = document.getElementById('ajuda-margem'); if (gm) gm.addEventListener('click', () => { if (typeof margemAssistente === 'function') margemAssistente(); });
  const ob = document.getElementById('ajuda-onboarding');
  if (ob) ob.addEventListener('click', () => { if (typeof abrirOnboarding === 'function') abrirOnboarding(true); });
}

// Exemplo vivo: usa o primeiro produto cadastrado e mostra cada etapa com os valores reais.
function renderAjudaExemplo() {
  const el = document.getElementById('ajuda-exemplo');
  if (!el || !state || !state.settings) return;
  const obj = (state.objetos || [])[0];
  if (!obj) { el.innerHTML = '<p class="hint">Cadastre um produto para ver aqui o cálculo dele linha por linha.</p>'; return; }
  const b = calcularCusto(obj, state.settings);
  const L = (n, v) => `<div class="price-line"><span>${n}</span><span>${fmtR$(v)}</span></div>`;
  el.innerHTML = `<h3>Exemplo com o seu produto “${escapeHtml(obj.nome || 'Sem nome')}”</h3>
    ${L('Material', b.materialCost)}${L('Energia', b.electricityCost)}${L('Desgaste da impressora', b.depreciationCost + b.maintenanceCost)}${L('Mão de obra', b.laborCost)}
    ${L('Falhas', b.failureCost)}${L('Custos fixos', b.rentPerPart)}${L('Embalagem, insumos, outros', b.packagingCost + b.ferragensTotal + b.outrosTotal)}${L('Devoluções', b.returnsCost)}
    <div class="price-line total"><span>Custo total de produção</span><span>${fmtR$(b.subtotal)}</span></div>
    ${L('Margem (' + fmtPct(b.margemEfetiva) + ')', b.marginAmount)}
    <div class="price-line total"><span>Preço de venda sugerido</span><span>${fmtR$(b.retailPrice)}</span></div>
    ${L('Impostos e taxas', b.salesTaxAmount)}
    <div class="price-line total"><span>Total pago pelo cliente</span><span>${fmtR$(b.precoComImposto)}</span></div>`;
}
