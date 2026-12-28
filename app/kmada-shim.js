// ============================================================
// Adaptador "Neutralino" para o Kmada no CELULAR (navegador / PWA).
// O app.js do computador chama Neutralino.filesystem/storage/os...; aqui os "arquivos" ficam no IndexedDB do navegador
// (mesma estrutura de caminhos do aplicativo de computador). Os dados do celular vêm da sincronização na nuvem (Premium).
// ============================================================
(function () {
  // Nome mostrado na lista de aparelhos da licença (painel e Configurações): iPhone, iPad, Android, Mac, Windows...
  function nomeDoAparelho() {
    const ua = navigator.userAgent || '';
    if (/iPhone/.test(ua)) return 'iPhone (navegador)';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return 'iPad (navegador)';
    if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Celular Android (navegador)' : 'Tablet Android (navegador)';
    if (/Macintosh|Mac OS X/.test(ua)) return 'Mac (navegador)';
    if (/Windows/.test(ua)) return 'Windows (navegador)';
    if (/CrOS/.test(ua)) return 'Chromebook (navegador)';
    if (/Linux/.test(ua)) return 'Linux (navegador)';
    return 'Aparelho (navegador)';
  }
  document.documentElement.classList.add('web-mode', 'celular-mode');
  window.NL_WEB = true; window.NL_CELULAR = true; window.NL_OS = 'Web';

  const BANCO = 'kmada-celular', LOJA = 'arquivos';
  let _db = null;
  function abrirBanco() {
    if (_db) return Promise.resolve(_db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(BANCO, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore(LOJA); };
      r.onsuccess = () => { _db = r.result; res(_db); };
      r.onerror = () => rej(r.error);
    });
  }
  const tx = async (modo, fn) => {
    const db = await abrirBanco();
    return new Promise((res, rej) => {
      const t = db.transaction(LOJA, modo); const s = t.objectStore(LOJA); let out;
      try { out = fn(s); } catch (e) { rej(e); return; }
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
  const err = (code, message) => ({ code, message });
  const enc = new TextEncoder(), dec = new TextDecoder();

  const obter = (p) => tx('readonly', (s) => s.get(norm(p)));
  const gravar = (p, v) => tx('readwrite', (s) => { s.put(v, norm(p)); });
  const todasChaves = () => tx('readonly', (s) => s.getAllKeys());

  const fsApi = {
    async readFile(p) { const v = await obter(p); if (v == null) throw err('NE_FS_FILRDER', 'não encontrado'); return v.t === 'txt' ? v.d : dec.decode(v.d); },
    async readBinaryFile(p) { const v = await obter(p); if (v == null) throw err('NE_FS_FILRDER', 'não encontrado'); return v.t === 'bin' ? v.d.slice(0) : enc.encode(v.d).buffer; },
    async writeFile(p, data) { await gravar(p, { t: 'txt', d: String(data), m: Date.now() }); },
    async writeBinaryFile(p, buf) { await gravar(p, { t: 'bin', d: buf instanceof ArrayBuffer ? buf.slice(0) : new Uint8Array(buf).buffer, m: Date.now() }); },
    async createDirectory() { /* as pastas são implícitas */ },
    async getStats(p) {
      const v = await obter(p);
      if (v != null) return { size: v.t === 'txt' ? v.d.length : v.d.byteLength, isFile: true, isDirectory: false, modifiedAt: v.m };
      const pre = norm(p) + '/'; const ks = await todasChaves();
      if (ks.some((k) => k.startsWith(pre))) return { size: 0, isFile: false, isDirectory: true };
      throw err('NE_FS_NOPATHE', 'não encontrado');
    },
    async remove(p) {
      const alvo = norm(p); const ks = await todasChaves();
      const apagar = ks.filter((k) => k === alvo || k.startsWith(alvo + '/'));
      if (!apagar.length) throw err('NE_FS_REMVERR', 'não encontrado');
      await tx('readwrite', (s) => { apagar.forEach((k) => s.delete(k)); });
    },
    async readDirectory(p) {
      const pre = norm(p) + '/'; const ks = await todasChaves(); const vistos = new Map();
      ks.forEach((k) => { if (!k.startsWith(pre)) return; const resto = k.slice(pre.length); const i = resto.indexOf('/'); const nome = i < 0 ? resto : resto.slice(0, i); if (!vistos.has(nome) || i >= 0) vistos.set(nome, i >= 0 ? 'DIRECTORY' : 'FILE'); });
      if (!vistos.size) throw err('NE_FS_NOPATHE', 'não encontrado');
      return [...vistos].map(([entry, type]) => ({ entry, path: norm(p) + '/' + entry, type }));
    },
  };

  const storage = {
    async getData(k) { let v = null; try { v = localStorage.getItem('kmada_nl_' + k); } catch (e) { v = null; } if (v == null) throw err('NE_ST_NOSTKEX', 'sem dado'); return v; },
    async setData(k, v) { try { localStorage.setItem('kmada_nl_' + k, v); } catch (e) { /* ignora */ } },
  };

  // Abre um arquivo gerado (PDF, recibo): vira um Blob e abre numa nova aba (ou baixa).
  async function abrir(p) {
    const v = await obter(p); if (v == null) throw err('NE_FS_FILRDER', 'não encontrado');
    const ext = (String(p).split('.').pop() || '').toLowerCase();
    const tipo = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', csv: 'text/csv;charset=utf-8', json: 'application/json', txt: 'text/plain;charset=utf-8' }[ext] || 'application/octet-stream';
    const blob = new Blob([v.t === 'txt' ? v.d : v.d], { type: tipo });
    const url = URL.createObjectURL(blob);
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.download = String(p).split('/').pop(); document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  window.Neutralino = {
    async init() { try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* sem permissão: tudo bem */ } },
    events: { on() {} },
    app: { exit() {} },
    window: { focus() { return Promise.resolve(); }, async setSize() {} },
    storage, filesystem: fsApi,
    os: {
      async getPath() { return '/kmada'; },
      async getEnv(nome) { return nome === 'COMPUTERNAME' ? nomeDoAparelho() : ''; },
      open: abrir,
      async showFolderDialog() { return null; },
      async execCommand() { return { stdOut: '', stdErr: '', exitCode: 1 }; },     // sem GUID do Windows: a licença usa o id próprio deste aparelho
    },
  };
  window.NL_abrirArquivoWeb = abrir;
})();
