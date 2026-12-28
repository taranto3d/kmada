// ============================================================
// Extras do Kmada no CELULAR. Carregado DEPOIS do app.js.
//  - Só o plano Premium usa o celular (Demo e Básico veem um aviso).
//  - Esconde o que só faz sentido no computador (pasta dos dados, atualização do .exe).
//  - Service worker (funciona sem internet depois da primeira abertura) e aviso de nova versão.
//  - Dica de "Adicionar à tela inicial".
// ============================================================
(function () {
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
    const ok = p.nivel === 'premium' && !p.somenteLeitura;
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
    if (!p || p.nivel !== 'premium' || p.somenteLeitura) return;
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
  function trocaTexto(raiz) {
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); let n; const lista = [];
    while ((n = w.nextNode())) if (/computador/i.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest('[data-pc]'))) lista.push(n);
    lista.forEach((t) => { t.nodeValue = t.nodeValue.replace(/computador/g, 'celular').replace(/Computador/g, 'Celular'); });
  }
  let _tt = 0;
  new MutationObserver(() => { if (_tt) return; _tt = setTimeout(() => { _tt = 0; try { trocaTexto(document.body); } catch (e) { /* ignora */ } }, 60); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });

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
