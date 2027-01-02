// ============================================================
// Extras do Kmada no CELULAR. Carregado DEPOIS do app.js.
//  - Só o plano Premium usa o celular (Demo e Básico veem um aviso).
//  - Esconde o que só faz sentido no computador (pasta dos dados, atualização do .exe).
//  - Service worker (funciona sem internet depois da primeira abertura) e aviso de nova versão.
//  - Dica de "Adicionar à tela inicial".
//  - Avisos de "assinatura vencendo" (notificação push sem conteúdo; o texto é montado pelo service worker).
// ============================================================
(function () {
  // ---------- QR do computador: o endereço chega como .../app/#k=CHAVE. Lemos a chave, apagamos do endereço (o # nunca vai para servidor nenhum)
  // e deixamos o campo da ativação já preenchido. Só preenche; quem toca em "Ativar" é a pessoa. Formato estranho é ignorado.
  let chaveQr = '';
  try {
    const m = /[#&]k=([A-Za-z0-9%-]{10,100})/.exec(location.hash || '');
    if (m) { const c = decodeURIComponent(m[1]).toUpperCase(); if (/^[A-Z0-9-]{10,80}$/.test(c)) chaveQr = c; }
    if (/[#&]k=/.test(location.hash || '')) history.replaceState(null, '', location.pathname + location.search);
  } catch (e) { chaveQr = ''; }
  function celularQrDica() { const sub = document.getElementById('lic-sub'); if (sub) sub.textContent = 'Chave preenchida pelo QR code. Toque em Ativar.'; }
  if (chaveQr && typeof licencaAbrirTela === 'function') {
    const abrirOriginal = licencaAbrirTela;
    licencaAbrirTela = function (o) {
      o = o || {};
      const usar = chaveQr && (o.modo || 'ativar') === 'ativar' && !o.prefill;
      if (usar) o = Object.assign({}, o, { prefill: chaveQr, semDemo: true });
      const r = abrirOriginal.call(this, o);
      if (usar) { chaveQr = ''; celularQrDica(); }
      return r;
    };
    // se a tela de ativação já estiver aberta (a ordem de carregamento pode variar), preenche agora
    let tentativas = 0;
    const espera = setInterval(() => {
      if (!chaveQr || ++tentativas > 40) { clearInterval(espera); return; }
      const tela = document.getElementById('licenca-tela'), campo = document.getElementById('lic-chave');
      if (tela && !tela.hidden && campo && !campo.value.trim() && !document.getElementById('lic-ativar').hidden) { campo.value = chaveQr; chaveQr = ''; celularQrDica(); clearInterval(espera); }
    }, 500);
  }

  // ---------- Premium
  // Sem Premium (nunca teve): tela de bloqueio. Com dados no aparelho (venceu/cancelou): SOMENTE LEITURA + exportar (os dados são do usuário).
  let gate = null, faixa = null, leitura = false, origPlano = null;
  function celularPlanoReal() { return origPlano ? origPlano() : planoAtual(); }
  function celularInstalarLeitura() {
    if (origPlano || typeof planoAtual !== 'function') return;
    origPlano = planoAtual;
    planoAtual = function () { const p = origPlano(); return leitura && !p.somenteLeitura ? Object.assign({}, p, { somenteLeitura: true, motivo: 'celular_premium' }) : p; };
    if (typeof planoMensagemLeitura === 'function') {
      const om = planoMensagemLeitura;
      planoMensagemLeitura = function (p, curta) { return p && p.motivo === 'celular_premium' ? 'O celular é do plano Premium. Você continua vendo seus dados e pode exportá-los, mas não pode criar nem editar aqui.' : om(p, curta); };
    }
  }
  function celularTemDados() { try { return typeof nuvemLocalVazio === 'function' ? !nuvemLocalVazio() : false; } catch (e) { return false; } }
  function celularLinkPremium() { return (typeof PLANOS_CONFIG !== 'undefined' && PLANOS_CONFIG.links && (PLANOS_CONFIG.links.premium || PLANOS_CONFIG.links.planos)) || (typeof PRODUTO !== 'undefined' && PRODUTO.paginaPlanos) || ''; }
  function celularVerificarPlano() {
    if (typeof planoAtual !== 'function') return;
    const shell = document.getElementById('app-shell'); if (!shell || shell.hidden) return;
    const lic = document.getElementById('licenca-tela'); if (lic && !lic.hidden) return;
    celularInstalarLeitura();
    let p = null; try { p = celularPlanoReal(); } catch (e) { p = null; }
    if (!p || !p.nivel || p.motivo === 'aceite') return;
    if (p.nivel === 'demo' && p.somenteLeitura) { if (gate) { gate.remove(); gate = null; } if (faixa) { faixa.remove(); faixa = null; } return; }   // fim do teste: quem trava é a tela de fim do Demo (planos.js)
    const ok = (p.nivel === 'premium' || p.nivel === 'demo') && !p.somenteLeitura;       // o teste grátis libera tudo do Premium, inclusive o celular
    if (ok) {
      if (gate) { gate.remove(); gate = null; } if (faixa) { faixa.remove(); faixa = null; }
      if (leitura) { leitura = false; if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); }
      return;
    }
    const nome = { demo: 'Teste grátis', basico: 'Básico' }[p.nivel] || 'seu plano';
    if (celularTemDados()) {
      if (gate) { gate.remove(); gate = null; }
      if (!leitura) { leitura = true; if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); }
      if (faixa) return;
      faixa = document.createElement('div'); faixa.className = 'celular-faixa';
      faixa.innerHTML = `<div><strong>Somente leitura no celular.</strong> O celular é do plano Premium (o plano desta chave: ${nome}${p.somenteLeitura && p.nivel === 'premium' ? ', vencido' : ''}). Seus dados continuam seus: veja tudo e exporte um backup quando quiser.</div>
        <div class="celular-faixa-botoes"><button type="button" class="primary-btn small" id="celular-faixa-exportar">Exportar meus dados</button><button type="button" class="ghost-btn small" id="celular-faixa-premium">Conhecer o Premium</button></div>`;
      document.body.appendChild(faixa); document.body.classList.add('celular-com-faixa');
      faixa.querySelector('#celular-faixa-exportar').addEventListener('click', () => { const b = document.getElementById('btn-export'); if (b) b.click(); });
      const bp = faixa.querySelector('#celular-faixa-premium'); const u = celularLinkPremium(); if (!u) bp.hidden = true; else bp.addEventListener('click', () => window.open(u, '_blank'));
      return;
    }
    if (gate) return;
    gate = document.createElement('div'); gate.className = 'celular-gate'; gate.setAttribute('role', 'alertdialog');
    gate.innerHTML = `<div class="celular-gate-card"><h2>O Kmada no celular é do plano Premium</h2>
      <p>Com o Premium você usa o Kmada no celular e no computador com os mesmos dados, sempre sincronizados. O plano desta chave é: <strong>${nome}</strong>${p.somenteLeitura && p.nivel === 'premium' ? ' (vencido)' : ''}.</p>
      <div class="celular-gate-botoes"><button type="button" class="primary-btn" id="celular-gate-planos">Conhecer o Premium</button><button type="button" class="ghost-btn" id="celular-gate-chave">Usar outra chave</button></div></div>`;
    document.body.appendChild(gate);
    const b = gate.querySelector('#celular-gate-planos'); const url = celularLinkPremium(); if (!url) b.hidden = true; else b.addEventListener('click', () => window.open(url, '_blank'));
    gate.querySelector('#celular-gate-chave').addEventListener('click', async () => {
      try { delete localCfg.licenca; await salvarLocalCfg(); } catch (e) { /* ignora */ }
      location.reload();
    });
  }
  setInterval(celularVerificarPlano, 1500);
  window.celularVerificarPlano = celularVerificarPlano;

  // ---------- celular novo: antes de configurar do zero, oferece puxar os dados do computador pela nuvem
  let boasVindasFeito = false, boasVindas = null;
  function celularBoasVindas() {
    if (boasVindasFeito || gate || typeof state === 'undefined' || typeof planoAtual !== 'function') return;
    const onb = document.getElementById('onboarding'); if (!onb || onb.hidden) return;
    if (localCfg && localCfg.nuvem && localCfg.nuvem.chave) { boasVindasFeito = true; return; }
    let p = null; try { p = planoAtual(); } catch (e) { return; }
    if (!p || (p.nivel !== 'premium' && p.nivel !== 'demo') || p.somenteLeitura) return;
    boasVindasFeito = true;
    boasVindas = document.createElement('div'); boasVindas.className = 'celular-gate celular-boas'; boasVindas.style.zIndex = '200'; boasVindas.setAttribute('role', 'dialog');
    boasVindas.innerHTML = `<div class="celular-gate-card"><h2>Você já usa o Kmada no <span data-pc>computador</span>?</h2>
      <p>Então não precisa configurar nada aqui: puxe seus produtos, clientes, orçamentos e configurações da nuvem com a <strong>senha de sincronização</strong> que você criou no <span data-pc>computador</span>.</p>
      <p class="hint">Ainda não ligou a sincronização no <span data-pc>computador</span>? Faça isso lá primeiro (Configurações &gt; Sincronização na nuvem) e volte aqui.</p>
      <div class="celular-gate-botoes"><button type="button" class="primary-btn" id="celular-boas-puxar">Puxar meus dados da nuvem</button><button type="button" class="ghost-btn" id="celular-boas-zero">Começar do zero</button></div></div>`;
    document.body.appendChild(boasVindas);
    boasVindas.querySelector('#celular-boas-zero').addEventListener('click', () => { boasVindas.remove(); boasVindas = null; });
    boasVindas.querySelector('#celular-boas-puxar').addEventListener('click', () => { boasVindas.remove(); boasVindas = null; if (typeof nuvemAbrirLigar === 'function') nuvemAbrirLigar(); });
  }
  setInterval(celularBoasVindas, 1200);


  // ---------- no celular o texto fala "celular", não "computador" (os textos da nuvem foram escritos para o computador)
  // Em celular: "celular"; em Mac, tablet ou outro computador no navegador: "aparelho" (o app web também roda nesses).
  const PALAVRA_APARELHO = /iPhone|Android.*Mobile|Mobile/.test(navigator.userAgent || '') ? 'celular' : 'aparelho';
  function trocaTexto(raiz) {
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); let n; const lista = [];
    while ((n = w.nextNode())) if (/computador/i.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest('[data-pc]'))) lista.push(n);
    const pal = PALAVRA_APARELHO, Pal = pal[0].toUpperCase() + pal.slice(1), pl = pal === 'celular' ? 'celulares' : 'aparelhos', Pl = pl[0].toUpperCase() + pl.slice(1);
    lista.forEach((t) => { t.nodeValue = t.nodeValue.replace(/computadores/g, pl).replace(/Computadores/g, Pl).replace(/computador/g, pal).replace(/Computador/g, Pal); });
  }
  let _tt = 0;
  new MutationObserver(() => { if (_tt) return; _tt = setTimeout(() => { _tt = 0; try { trocaTexto(document.body); } catch (e) { /* ignora */ } }, 60); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });

  // ---------- avisos no celular (notificação "assinatura vencendo"): card em Configurações
  // O servidor manda um push VAZIO e o service worker (sw.js) monta o texto. Aqui: pedir permissão, criar a inscrição e registrar no servidor.
  // Escondido quando o servidor ainda não tem as chaves, quando o navegador não suporta ou quando o plano não é Premium.
  const AV = { servidor: null, checadoEm: 0, ocupado: false, msg: '', chave: '' };
  const avIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const avInstalado = () => !!(window.matchMedia && (matchMedia('(display-mode: standalone)').matches || window.navigator.standalone));
  const avSuporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol !== 'file:';
  const avB64ParaU8 = (t) => { const p = '='.repeat((4 - (t.length % 4)) % 4); const b = atob((t + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const avEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const avAtivo = () => !!(localCfg && localCfg.avisos && localCfg.avisos.ativo);
  async function avServidor(forcar) {
    if (!forcar && AV.servidor !== null && Date.now() - AV.checadoEm < 10 * 60 * 1000) return AV.servidor;
    if (typeof licencaApi !== 'function') return false;
    const r = await licencaApi('/v1/push/chave', {}, 8000);
    AV.checadoEm = Date.now();
    if (r && r.j && r.j.ok && r.j.disponivel && typeof r.j.chavePublica === 'string') { AV.servidor = true; AV.chave = r.j.chavePublica; }
    else if (r && r.rede) { AV.servidor = AV.servidor === true ? true : null; AV.checadoEm = Date.now() - 9 * 60 * 1000; }   // sem rede: tenta de novo daqui a 1 min
    else AV.servidor = false;
    return AV.servidor;
  }
  async function avRegistrarNoServidor(sub) {
    const chave = localCfg.licenca && localCfg.licenca.chave; if (!chave) return { ok: false, mensagem: 'Ative a licença neste celular primeiro.' };
    const id = await licencaIdMaquina();
    const r = await licencaApi('/v1/push/assinar', licencaCorpo(chave, id, { subscription: sub.toJSON() }), 15000);
    if (r.rede) return { ok: false, mensagem: 'Sem conexão com o servidor. Tente de novo quando estiver com internet.' };
    if (r.j && r.j.ok) return { ok: true };
    const m = { requer_premium: 'Os avisos são do plano Premium.', limite_aparelhos: 'Já há 5 aparelhos recebendo avisos nesta chave. Desligue em outro para ligar aqui.', endpoint_invalido: 'Este navegador usa um serviço de notificações que o Kmada não aceita.', push_indisponivel: 'Os avisos ainda não estão disponíveis no servidor.', maquina_nao_registrada: 'Este celular não está ativado nesta chave. Ative de novo e tente outra vez.' }[r.j && r.j.codigo];
    return { ok: false, mensagem: m || (r.j && r.j.mensagem) || 'Não consegui ligar os avisos agora. Tente de novo mais tarde.' };
  }
  async function avLigar() {
    if (AV.ocupado) return; AV.ocupado = true; AV.msg = ''; avRender(true);
    let sub = null;
    try {
      if (!avSuporta()) throw new Error('Este navegador não permite avisos.');
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') { AV.msg = perm === 'denied' ? 'As notificações estão bloqueadas para o Kmada. Libere nas configurações do navegador ou do celular e tente de novo.' : 'Você não permitiu as notificações. Toque em “Ativar” de novo e escolha “Permitir”.'; return; }
      if (!(await avServidor(true))) { AV.msg = 'Os avisos ainda não estão disponíveis no servidor.'; return; }
      const reg = await navigator.serviceWorker.ready;
      sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: avB64ParaU8(AV.chave) });
      const r = await avRegistrarNoServidor(sub);
      if (!r.ok) { AV.msg = r.mensagem; try { await sub.unsubscribe(); } catch (e) { /* ignora */ } return; }
      localCfg.avisos = { ativo: true, endpoint: sub.endpoint, em: new Date().toISOString(), ultimaSync: Date.now() }; await salvarLocalCfg();
      AV.msg = 'Avisos ligados.';
    } catch (e) {
      AV.msg = e && e.name === 'NotAllowedError' ? 'O navegador não deixou ligar os avisos (permissão negada).' : /service|push/i.test(String(e && e.message)) ? 'Este navegador não conseguiu criar a inscrição de avisos. Tente de novo mais tarde.' : (e && e.message) || 'Não consegui ligar os avisos.';
      try { if (sub && !avAtivo()) await sub.unsubscribe(); } catch (x) { /* ignora */ }
    } finally { AV.ocupado = false; avRender(true); }
  }
  async function avDesligar() {
    if (AV.ocupado) return; AV.ocupado = true; AV.msg = ''; avRender(true);
    try {
      const chave = localCfg.licenca && localCfg.licenca.chave;
      if (chave) { try { const id = await licencaIdMaquina(); await licencaApi('/v1/push/cancelar', licencaCorpo(chave, id, {}), 10000); } catch (e) { /* o servidor limpa sozinho depois */ } }
      try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) { /* ignora */ }
      localCfg.avisos = { ativo: false }; await salvarLocalCfg(); AV.msg = 'Avisos desligados neste celular.';
    } finally { AV.ocupado = false; avRender(true); }
  }
  async function avTestar() {
    try { const reg = await navigator.serviceWorker.ready; await reg.showNotification('Kmada', { body: 'Os avisos estão funcionando neste celular.', icon: 'icons/icon-192.png', tag: 'kmada-teste' }); AV.msg = 'Mandei um aviso de teste. Se não apareceu, veja as configurações de notificação do celular.'; }
    catch (e) { AV.msg = 'Não consegui mostrar o aviso de teste.'; }
    avRender(true);
  }
  // Mantém a inscrição em dia: o navegador pode trocar o endereço dela; reenvia ao servidor ao abrir e 1x por semana.
  let avSincronizando = false;
  async function avManter() {
    if (!avAtivo() || avSincronizando || !avSuporta() || !localCfg.licenca || !localCfg.licenca.chave) return;
    avSincronizando = true;
    try {
      if (Notification.permission !== 'granted') { localCfg.avisos = { ativo: false }; await salvarLocalCfg(); return; }   // o usuário bloqueou depois: o card volta a oferecer "Ativar"
      if (!(await avServidor(false))) return;
      const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
      const velho = Date.now() - (localCfg.avisos.ultimaSync || 0) > 7 * 86400000;
      if (sub && sub.endpoint === localCfg.avisos.endpoint && !velho) return;
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: avB64ParaU8(AV.chave) });
      const r = await avRegistrarNoServidor(sub);
      if (r.ok) { localCfg.avisos.endpoint = sub.endpoint; localCfg.avisos.ultimaSync = Date.now(); await salvarLocalCfg(); }
    } catch (e) { /* tenta de novo na próxima abertura */ } finally { avSincronizando = false; }
  }
  let avUltimo = '';
  function avRender(forcar) {
    const sobre = document.getElementById('cfg-sobre'); if (!sobre) return;
    let sec = document.getElementById('cfg-avisos');
    const esconder = () => { if (sec) sec.hidden = true; const c = document.querySelector('.g-chip[data-goto="cfg-avisos"]'); if (c) c.hidden = true; };
    let p = null; try { p = celularPlanoReal(); } catch (e) { p = null; }
    const premium = !!(p && (p.nivel === 'premium' || p.nivel === 'demo') && !p.somenteLeitura);
    if (!premium || (localCfg && localCfg.licenca && !localCfg.licenca.token)) return esconder();
    const suporta = avSuporta();
    if (!suporta && !(avIOS && !avInstalado())) return esconder();
    if (suporta && AV.servidor === false && !avAtivo()) return esconder();
    if (suporta && AV.servidor === null && !avAtivo()) return esconder();                       // ainda não sabemos (sem rede ou checando)
    const perm = suporta ? Notification.permission : 'default';
    const chaveEstado = [premium, suporta, AV.servidor, perm, avAtivo(), AV.ocupado, AV.msg].join('|');
    if (!forcar && sec && !sec.hidden && chaveEstado === avUltimo) return;
    avUltimo = chaveEstado;
    if (!sec) {
      sec = document.createElement('section'); sec.className = 'card wide'; sec.id = 'cfg-avisos';
      sec.innerHTML = '<h2>Avisos no celular <span class="selo-premium">Premium</span></h2><div id="avisos-conteudo"></div>';
      sobre.parentNode.insertBefore(sec, sobre);
    }
    sec.hidden = false;
    let chip = document.querySelector('.g-chip[data-goto="cfg-avisos"]');
    if (!chip) { const base = document.querySelector('.g-chip[data-goto="cfg-sobre"]'); if (base) { chip = base.cloneNode(true); chip.dataset.goto = 'cfg-avisos'; chip.textContent = 'Avisos'; base.parentNode.insertBefore(chip, base); } }
    if (chip) chip.hidden = false;
    const box = sec.querySelector('#avisos-conteudo');
    const msg = AV.msg ? `<div class="g-alert ${/ligados\.|teste|desligados/.test(AV.msg) ? 'g-alert-ok' : 'g-alert-amber'}" role="status">${avEsc(AV.msg)}</div>` : '';
    let h = '';
    if (!suporta) {
      h = `<p class="hint">No iPhone os avisos só funcionam com o Kmada instalado na Tela de Início (iOS 16.4 ou mais novo): toque em <strong>Compartilhar</strong> → <strong>Adicionar à Tela de Início</strong>, abra o Kmada por lá e volte aqui.</p>`;
    } else if (avAtivo() && perm === 'granted') {
      h = `${msg}<p>Você receberá um aviso <strong>7 dias</strong> e <strong>1 dia</strong> antes do seu Premium vencer, por volta das 9h. O mesmo aviso também vai para o seu e-mail.</p>
        <div class="storage-actions"><button type="button" class="ghost-btn small" id="avisos-testar">Mandar um aviso de teste</button><button type="button" class="ghost-btn small" id="avisos-desligar"${AV.ocupado ? ' disabled' : ''}>Desligar avisos</button></div>`;
    } else if (perm === 'denied') {
      h = `${msg}<p class="hint">As notificações estão <strong>bloqueadas</strong> para o Kmada neste celular. Para ligar os avisos, libere em Configurações do celular (ou do navegador) → Notificações → Kmada, e volte aqui.</p>`;
    } else {
      h = `${msg}<p>Receba uma notificação antes do seu Premium vencer (7 dias e 1 dia antes, por volta das 9h), para não perder o acesso ao celular e à sincronização. O aviso também vai para o seu e-mail.</p>
        <div class="storage-actions"><button type="button" class="primary-btn" id="avisos-ligar"${AV.ocupado ? ' disabled' : ''}>${AV.ocupado ? 'Ligando…' : 'Ativar avisos de vencimento'}</button></div>
        <p class="hint">O aviso não leva nenhum dado seu: o servidor só avisa o celular, e o texto é montado aqui.</p>`;
    }
    box.innerHTML = h;
    const q = (id) => box.querySelector(id);
    if (q('#avisos-ligar')) q('#avisos-ligar').addEventListener('click', avLigar);
    if (q('#avisos-desligar')) q('#avisos-desligar').addEventListener('click', avDesligar);
    if (q('#avisos-testar')) q('#avisos-testar').addEventListener('click', avTestar);
  }
  async function avCiclo() {
    try {
      let p = null; try { p = celularPlanoReal(); } catch (e) { p = null; }
      if (p && (p.nivel === 'premium' || p.nivel === 'demo') && !p.somenteLeitura && avSuporta() && localCfg && localCfg.licenca && localCfg.licenca.token) { await avServidor(false); avManter(); }
      avRender(false);
    } catch (e) { /* ignora */ }
  }
  setInterval(avCiclo, 2500);
  window.celularAvisosRender = () => avRender(true);

  // ---------- service worker + nova versão
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Sem service worker', e));
    let tinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!tinha) { tinha = true; return; }
      if (typeof avisoToast === 'function') avisoToast('Há uma versão nova do Kmada.', 'aviso', { texto: 'Atualizar', fn: () => location.reload() });
    });
  }

  // ---------- dica de instalar na tela inicial
  const standalone = window.matchMedia && (matchMedia('(display-mode: standalone)').matches || window.navigator.standalone);
  let dicaVista = false; try { dicaVista = localStorage.getItem('kmada_dica_instalar') === '1'; } catch (e) { /* ignora */ }
  if (!standalone && !dicaVista) {
    setTimeout(() => {
      if (typeof avisoToast !== 'function') return;
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      avisoToast(ios ? 'Para ter o Kmada como aplicativo: toque em Compartilhar e em “Adicionar à Tela de Início”.' : 'Para ter o Kmada como aplicativo: menu do navegador → “Instalar aplicativo” / “Adicionar à tela inicial”.', 'aviso', { texto: 'Entendi', fn: () => { try { localStorage.setItem('kmada_dica_instalar', '1'); } catch (e) { /* ignora */ } } });
    }, 9000);
  }
})();
