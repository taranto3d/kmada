// ============================================================
// Janelas de aviso e de confirmação DO PROGRAMA.
// O alert/confirm do navegador mostra o endereço interno (127.0.0.1:porta) no título da janela. Estas aparecem como "Kmada", no estilo do programa
// (claro/escuro). kmAlert(msg) e kmConfirm(msg, { ok, cancelar }) devolvem uma Promise; kmConfirm resolve true (OK) ou false (Cancelar / Esc).
// window.alert passa a usar kmAlert (não bloqueia, mas nenhum fluxo do programa depende disso).
// Para os testes automáticos: com window.__DIALOGOS_NATIVOS = true voltam as janelas nativas.
// ============================================================
function kmDialogo(msg, confirmar, opc) {
  opc = opc || {};
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'modal-overlay km-dialogo';
    const abriu = document.activeElement;
    ov.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="km-dlg-t" aria-describedby="km-dlg-m" style="width:min(480px,94vw);height:auto;"><header class="modal-header"><h2 id="km-dlg-t">${opc.titulo || 'Kmada'}</h2></header><div class="modal-body"><div id="km-dlg-m" class="km-msg"></div></div><footer class="modal-footer"></footer></div>`;
    ov.querySelector('#km-dlg-m').textContent = String(msg == null ? '' : msg);
    const rodape = ov.querySelector('.modal-footer');
    let fechado = false;
    const fim = (v) => {
      if (fechado) return; fechado = true;
      document.removeEventListener('keydown', onKey, true);
      ov.remove();
      if (abriu && abriu.isConnected && abriu.focus) { try { abriu.focus(); } catch (e) { /* ignora */ } }
      resolve(v);
    };
    const onKey = (e) => {
      if (ov !== [...document.querySelectorAll('.modal-overlay')].pop()) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fim(false); }
    };
    if (confirmar) {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'ghost-btn'; c.textContent = opc.cancelar || 'Cancelar'; c.addEventListener('click', () => fim(false)); rodape.appendChild(c);
    }
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary-btn'; ok.textContent = opc.ok || 'OK'; ok.addEventListener('click', () => fim(true)); rodape.appendChild(ok);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    setTimeout(() => { try { ok.focus(); } catch (e) { /* ignora */ } }, 0);
  });
}
function kmAlert(msg, opc) { return kmDialogo(msg, false, opc).then(() => undefined); }
function kmConfirm(msg, opc) {
  if (window.__DIALOGOS_NATIVOS) return Promise.resolve(window.confirm(msg));
  return kmDialogo(msg, true, opc);
}
if (!window.__DIALOGOS_NATIVOS) { window.alert = (msg) => { kmAlert(msg); }; }
