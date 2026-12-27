// Tema claro / escuro (modo noturno).
// Preferência: 'auto' (segue o tema do Windows, é o padrão), 'claro' ou 'escuro'.
// Este arquivo é carregado no <head>, antes da tela aparecer, para o tema certo valer desde o primeiro quadro (sem "piscar").
// A preferência escolhida pelo usuário é guardada por app.js em config-local.json (campo "tema"): o Neutralino usa uma porta
// aleatória a cada abertura, então localStorage não serve para isso. PDFs e recibos NÃO mudam: continuam sempre claros.
(function () {
  const VALIDOS = ['auto', 'claro', 'escuro'];
  const mq = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)')) || null;
  let pref = 'auto';
  let aoMudar = null;

  function efetivo() {
    if (pref === 'escuro') return 'escuro';
    if (pref === 'claro') return 'claro';
    return mq && mq.matches ? 'escuro' : 'claro';
  }

  function atualizarUI() {
    const esc = efetivo() === 'escuro';
    const btn = document.getElementById('btn-tema');
    if (btn) {
      btn.setAttribute('aria-pressed', esc ? 'true' : 'false');
      const rot = btn.querySelector('.tema-rotulo');
      if (rot) rot.textContent = esc ? 'Modo claro' : 'Modo noturno';
      btn.title = esc ? 'Voltar para o modo claro' : 'Ligar o modo noturno';
    }
    document.querySelectorAll('input[name="tema-pref"]').forEach((r) => { r.checked = (r.value === pref); });
    const nota = document.getElementById('tema-atual');
    if (nota) nota.textContent = pref === 'auto' ? ('Agora: ' + (esc ? 'escuro' : 'claro') + ' (segue o Windows)') : '';
  }

  function aplicar() {
    document.documentElement.setAttribute('data-tema', efetivo());
    atualizarUI();
  }

  function definir(v, avisar) {
    pref = VALIDOS.indexOf(v) >= 0 ? v : 'auto';
    aplicar();
    if (avisar && typeof aoMudar === 'function') { try { aoMudar(pref); } catch (e) { /* salvar é opcional */ } }
  }

  window.Tema = {
    preferencia() { return pref; },
    efetivo,
    // app.js chama depois de ler config-local.json: valor salvo (ou undefined) e a função que grava a escolha
    iniciar(valorSalvo, callbackSalvar) { aoMudar = callbackSalvar; definir(valorSalvo, false); },
    escolher(v) { definir(v, true); },
    alternar() { definir(efetivo() === 'escuro' ? 'claro' : 'escuro', true); },
  };

  // tema do Windows mudou enquanto o programa está aberto: só vale no modo automático
  if (mq) {
    const aoSistema = () => { if (pref === 'auto') aplicar(); };
    if (mq.addEventListener) mq.addEventListener('change', aoSistema); else if (mq.addListener) mq.addListener(aoSistema);
  }

  aplicar(); // padrão (automático) já na primeira pintura

  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('btn-tema');
    if (btn) btn.addEventListener('click', () => window.Tema.alternar());
    document.querySelectorAll('input[name="tema-pref"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) window.Tema.escolher(r.value); }));
    atualizarUI();
  });
})();
