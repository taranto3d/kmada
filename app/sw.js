// Service worker do Kmada (celular). A versão e a lista de arquivos abaixo são preenchidas por tools/montar-celular.js.
const VERSAO = 'kmada-dbc7381bc287';
const ARQUIVOS = ["./aceite.js","./ajuda-curso.js","./ajuda.js","./app.css","./app.js","./atualizacao.js","./backup.js","./celular.css","./celular.js","./dialogos.js","./fatiador.js","./financeiro.js","./gestao-fin.js","./gestao.js","./guia.js","./icons/appIcon.png","./icons/favicon.png","./icons/icon-192.png","./icons/icon-512.png","./images/LEIA-ME-MARCA.txt","./images/exemplos/benchy.jpg","./images/exemplos/chaveiro-polvo.jpg","./images/exemplos/chaveiro-suporte-celular.jpg","./images/logo-kmada-palavra.png","./images/logo-kmada.png","./images/marca-k.png","./images/taranto3d.png","./index.html","./js/jspdf.LICENSE.txt","./js/jspdf.umd.min.js","./js/nacl-fast.min.js","./js/qrcode.LICENSE.txt","./js/qrcode.js","./js/tweetnacl.LICENSE.txt","./kmada-shim.js","./licenca-config.js","./licenca-core.js","./licenca.js","./manifest.webmanifest","./marca.js","./mensagens.js","./numeros.js","./nuvem.js","./onboarding.js","./orcamento.js","./permissoes.js","./planos-config.js","./planos.js","./produto.js","./qr.js","./recibo.js","./tema.js","./termos-texto.js","./"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;       // só o próprio app; a licença e a nuvem vão direto à rede
  e.respondWith(caches.open(VERSAO).then(async (c) => {
    const guardado = await c.match(r, { ignoreSearch: true });
    const rede = fetch(r).then((resp) => { if (resp && resp.ok) c.put(r, resp.clone()); return resp; }).catch(() => null);
    return guardado || (await rede) || new Response('Sem conexão', { status: 503 });
  }));
});

// ---------- Avisos (notificação push SEM conteúdo) ----------
// O servidor só "bate na porta"; o texto sai daqui, dos dados que já estão neste aparelho (a validade do Premium está no token de licença guardado no IndexedDB
// do app). Sem rede e sem pedir nada ao servidor. Se não der para calcular a data, mostra um texto genérico — o push SEMPRE mostra algo (exigência dos navegadores).
function kmLerConfigLocal() {
  return new Promise((res) => {
    try {
      const q = indexedDB.open('kmada-celular');
      q.onerror = () => res(null);
      q.onupgradeneeded = () => { try { q.transaction.abort(); } catch (e) { /* banco ainda não existe */ } };
      q.onsuccess = () => {
        const db = q.result;
        try {
          if (!db.objectStoreNames.contains('arquivos')) { db.close(); return res(null); }
          const s = db.transaction('arquivos', 'readonly').objectStore('arquivos');
          const ks = s.getAllKeys();
          ks.onsuccess = () => {
            const k = (ks.result || []).find((x) => /(^|\/)config-local\.json$/.test(String(x)));
            if (k === undefined) { db.close(); return res(null); }
            const g = s.get(k);
            g.onsuccess = () => { db.close(); try { const v = g.result; res(JSON.parse(String(v && v.t === 'txt' ? v.d : '').replace(/^\uFEFF/, ''))); } catch (e) { res(null); } };
            g.onerror = () => { db.close(); res(null); };
          };
          ks.onerror = () => { db.close(); res(null); };
        } catch (e) { try { db.close(); } catch (x) { /* ignora */ } res(null); }
      };
    } catch (e) { res(null); }
  });
}
function kmDiasAteVencer(cfg, agora) {
  try {
    const tk = cfg && cfg.licenca && cfg.licenca.token; if (!tk) return null;
    const bin = atob(String(tk).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    const datas = [c.nivelAte, c.fimLicenca].filter(Boolean).map((d) => new Date(d).getTime()).filter((n) => !isNaN(n));
    if (!datas.length) return null;
    const venc = Math.min.apply(null, datas);
    const ymd = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)).split('-').map(Number);
    const a = ymd(venc), b = ymd(agora);
    return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(b[0], b[1] - 1, b[2])) / 86400000);
  } catch (e) { return null; }
}
function kmTextoAviso(dias) {
  if (dias === null || dias < 0 || dias > 8) return { titulo: 'Kmada', corpo: 'Sua assinatura Premium está perto de vencer. Toque para ver e renovar.' };
  if (dias === 0) return { titulo: 'Kmada', corpo: 'Sua assinatura Premium vence hoje. Toque para renovar.' };
  if (dias === 1) return { titulo: 'Kmada', corpo: 'Sua assinatura Premium vence amanhã (1 dia). Toque para renovar.' };
  return { titulo: 'Kmada', corpo: `Sua assinatura Premium vence em ${dias} dias. Toque para renovar.` };
}
async function kmMostrarAviso() {
  const cfg = await kmLerConfigLocal();
  const t = kmTextoAviso(kmDiasAteVencer(cfg, Date.now()));
  await self.registration.showNotification(t.titulo, { body: t.corpo, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'kmada-vencimento', data: { url: self.registration.scope } });
}
self.addEventListener('push', (e) => { e.waitUntil(kmMostrarAviso().catch(() => self.registration.showNotification('Kmada', { body: 'Sua assinatura Premium está perto de vencer.', tag: 'kmada-vencimento' }))); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
    const aberta = lista.find((c) => c.url && c.url.startsWith(self.registration.scope));
    return aberta && 'focus' in aberta ? aberta.focus() : self.clients.openWindow(alvo);
  }));
});
