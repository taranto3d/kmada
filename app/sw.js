// Service worker do Kmada (celular). A versão e a lista de arquivos abaixo são preenchidas por tools/montar-celular.js.
const VERSAO = 'kmada-50847ed2fe4d';
const ARQUIVOS = ["./aceite.js","./ajuda-curso.js","./ajuda.js","./app.css","./app.js","./atualizacao.js","./backup.js","./celular.css","./celular.js","./dialogos.js","./fatiador.js","./financeiro.js","./gestao-fin.js","./gestao.js","./guia.js","./icons/appIcon.png","./icons/favicon.png","./icons/icon-192.png","./icons/icon-512.png","./images/LEIA-ME-MARCA.txt","./images/exemplos/benchy.jpg","./images/exemplos/chaveiro-polvo.jpg","./images/exemplos/chaveiro-suporte-celular.jpg","./images/logo-kmada-palavra.png","./images/logo-kmada.png","./images/marca-k.png","./images/taranto3d.png","./index.html","./js/jspdf.LICENSE.txt","./js/jspdf.umd.min.js","./js/nacl-fast.min.js","./js/qrcode.LICENSE.txt","./js/qrcode.js","./js/tweetnacl.LICENSE.txt","./kmada-shim.js","./licenca-config.js","./licenca-core.js","./licenca.js","./manifest.webmanifest","./marca.js","./mensagens.js","./numeros.js","./nuvem.js","./onboarding.js","./orcamento.js","./permissoes.js","./planos-config.js","./planos.js","./produto.js","./recibo.js","./tema.js","./termos-texto.js","./"];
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
