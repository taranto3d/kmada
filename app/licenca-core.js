// ============================================================
// Núcleo da licença — funções puras (sem rede, sem tela). Funciona no navegador (global `LicencaCore`)
// e no Node (module.exports), onde os testes conferem os tokens do servidor com ESTE mesmo código.
//
// Modelo (ativação online): o servidor entrega um TOKEN assinado (Ed25519) preso ao computador:
//   P3T1.<carga JSON em base64url>.<assinatura em base64url>      (assinatura sobre "P3T1\n" + carga)
//   carga = {v, licencaId, nome, plano, tipo, idMaquina, emitidoEm, validoAte, fimLicenca, serverTime, nivel, nivelAte}
//     nivel = "demo" | "basico" | "premium" (servidor v2). Token SEM nivel (servidor/app antigo) = "premium".
//     nivelAte = até quando o nível vale (null = sem fim); fimLicenca = fim da licença como um todo (null = vitalícia/assinatura em dia).
//   negação assinada (resposta do /v1/renovar quando bloqueia):  P3N1.<carga>.<assinatura>  (carga = {v, codigo, idMaquina, nonce, serverTime, nivel?, fim?})
// O aplicativo só guarda a chave PÚBLICA do servidor (licenca-config.js) e usa o `nacl` (tweetnacl).
//
// Relógio sem internet: a cada abertura exige-se  agora ≥ max(serverTime de emissão do token, maior "marca de uso") − 2 h  e
// agora ≤ validoAte. As marcas de uso (`T:<data>:<selo>`) ficam em VÁRIOS lugares (veja licenca.js); se não houver nenhuma marca
// válida em lugar nenhum, o programa exige uma conferência com o servidor (internet) antes de abrir.
// ============================================================
(function (root) {
  const PREFIXO_TOKEN = 'P3T1';
  const ALFABETO_CHAVE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sem I, O, 0, 1
  const DIA = 86400000;
  const TOLERANCIA_RELOGIO = DIA;                               // relógio ADIANTADO em relação ao servidor: até 1 dia é aceito
  const TOLERANCIA_ULTIMO_USO = 2 * 3600 * 1000;                // relógio ATRASADO: até 2 h abaixo do maior valor já visto (emissão do token / marcas de uso)

  // ---------- bytes / texto ----------
  function b64urlDecode(s) {
    s = String(s || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
    const t = atob(s); const u = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
    return u;
  }
  function utf8Encode(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }
  function utf8Decode(b) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(b);
    return Buffer.from(b).toString('utf8');
  }

  // ---------- SHA-256 em JS puro (não depende de crypto.subtle, que exige contexto seguro) ----------
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Hex(texto) {
    const dados = utf8Encode(String(texto));
    const n = dados.length;
    const total = (((n + 9 + 63) >> 6) << 6);
    const m = new Uint8Array(total);
    m.set(dados); m[n] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(total - 8, Math.floor((n * 8) / 4294967296), false);
    dv.setUint32(total - 4, (n * 8) >>> 0, false);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x, c) => (x >>> c) | (x << (32 - c));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return Array.from(h).map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  // ---------- chave de licença (KMD-XXXXX-XXXXX-XXXXX-XXXXX) ----------
  // Acha a chave dentro de um texto colado (e-mail inteiro, "Chave: KMD-…", com espaços, quebras de linha, minúsculas…).
  // Devolve 'KMD' + 20 símbolos (sem hífens) ou null.
  function normalizarChave(texto) {
    const t = String(texto || '').replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, '').toUpperCase();
    const reP = /KMD/g; let m;
    while ((m = reP.exec(t))) {
      let out = '';
      for (let i = m.index + 3; i < t.length && out.length < 20; i++) {
        const ch = t[i];
        if (/[\s\-\u2010-\u2015\u2212_.]/.test(ch)) continue;
        if (ALFABETO_CHAVE.indexOf(ch) < 0) break;
        out += ch;
      }
      if (out.length === 20) return 'KMD' + out;
    }
    const solta = t.replace(/[\s\-\u2010-\u2015\u2212_.]/g, '');          // colou só os 20 símbolos, sem o "KMD"
    if (solta.length === 20 && [...solta].every((c) => ALFABETO_CHAVE.indexOf(c) >= 0)) return 'KMD' + solta;
    return null;
  }
  function formatarChave(norm) {
    const r = norm.slice(3);
    return 'KMD-' + (r.match(/.{1,5}/g) || []).join('-');
  }

  // ---------- identificador do computador ----------
  // Extrai o GUID da saída de `reg query ... MachineGuid`, do PowerShell ou do `wmic csproduct get uuid`.
  const RE_GUID = /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/;
  function extrairGuid(saida) {
    const t = String(saida || '');
    const m = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(t);
    const g = (m && RE_GUID.exec(m[1])) || RE_GUID.exec(t);
    if (!g) return null;
    const v = g[0].toLowerCase();
    if (/^(0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12})$/.test(v)) return null;   // placeholders de BIOS
    return v;
  }
  // Hash que vai para o servidor (o GUID cru NUNCA sai do computador).
  function idMaquinaDe(guid, sal) { return sha256Hex(`${sal}|maquina|${String(guid).toLowerCase()}`); }

  // ---------- token ----------
  function lerToken(token) {
    const p = String(token || '').split('.');
    if (p.length !== 3 || p[0] !== PREFIXO_TOKEN) return null;
    try { return { carga: b64urlDecode(p[1]), assinatura: b64urlDecode(p[2]) }; } catch (e) { return null; }
  }
  // Confere assinatura e estrutura. Retorna { ok:true, carga } ou { ok:false, codigo }.
  function verificarToken(token, opcoes) {
    opcoes = opcoes || {};
    const nacl = opcoes.nacl || root.nacl;
    const pubTxt = opcoes.chavePublica || '';
    if (!nacl || !pubTxt) return { ok: false, codigo: 'sem_chave_publica' };
    let pub; try { pub = b64urlDecode(pubTxt); } catch (e) { pub = null; }
    if (!pub || pub.length !== 32) return { ok: false, codigo: 'sem_chave_publica' };
    const t = lerToken(token);
    if (!t || t.assinatura.length !== 64) return { ok: false, codigo: 'token_invalido' };
    const msg = new Uint8Array(PREFIXO_TOKEN.length + 1 + t.carga.length);
    msg.set(utf8Encode(PREFIXO_TOKEN + '\n'), 0); msg.set(t.carga, PREFIXO_TOKEN.length + 1);
    let ok = false;
    try { ok = nacl.sign.detached.verify(msg, t.assinatura, pub); } catch (e) { ok = false; }
    if (!ok) return { ok: false, codigo: 'token_invalido' };
    let carga;
    try { carga = JSON.parse(utf8Decode(t.carga)); } catch (e) { return { ok: false, codigo: 'token_invalido' }; }
    const dataOk = (s) => typeof s === 'string' && !isNaN(Date.parse(s));
    if (!carga || typeof carga !== 'object' || carga.v !== 1 || typeof carga.licencaId !== 'string' || typeof carga.idMaquina !== 'string'
      || !dataOk(carga.emitidoEm) || !dataOk(carga.validoAte) || !dataOk(carga.serverTime) || !(carga.fimLicenca === null || dataOk(carga.fimLicenca))) {
      return { ok: false, codigo: 'token_invalido' };
    }
    carga.nome = typeof carga.nome === 'string' ? carga.nome : '';
    carga.plano = typeof carga.plano === 'string' ? carga.plano : '';
    carga.nivel = nivelDe(carga.nivel);
    carga.nivelAte = dataOk(carga.nivelAte) ? carga.nivelAte : null;
    return { ok: true, carga };
  }

  // ---------- negação assinada ----------
  // Confere assinatura, código, computador e o "nonce" que ESTE pedido enviou. { ok:true, carga } ou { ok:false }.
  function verificarNegacao(token, opcoes) {
    opcoes = opcoes || {};
    const nacl = opcoes.nacl || root.nacl;
    let pub; try { pub = b64urlDecode(opcoes.chavePublica || ''); } catch (e) { pub = null; }
    if (!nacl || !pub || pub.length !== 32 || !opcoes.nonce) return { ok: false };
    const p = String(token || '').split('.');
    if (p.length !== 3 || p[0] !== 'P3N1') return { ok: false };
    let carga, sig, cargaTxt;
    try { cargaTxt = b64urlDecode(p[1]); sig = b64urlDecode(p[2]); } catch (e) { return { ok: false }; }
    if (sig.length !== 64) return { ok: false };
    const msg = new Uint8Array(5 + cargaTxt.length);
    msg.set(utf8Encode('P3N1\n'), 0); msg.set(cargaTxt, 5);
    let ok = false; try { ok = nacl.sign.detached.verify(msg, sig, pub); } catch (e) { ok = false; }
    if (!ok) return { ok: false };
    try { carga = JSON.parse(utf8Decode(cargaTxt)); } catch (e) { return { ok: false }; }
    const agora = opcoes.agora != null ? opcoes.agora : Date.now();
    if (!carga || carga.v !== 1 || carga.nonce !== opcoes.nonce || carga.idMaquina !== opcoes.idMaquina
      || (opcoes.codigo && carga.codigo !== opcoes.codigo) || isNaN(Date.parse(carga.serverTime))
      || Math.abs(agora - Date.parse(carga.serverTime)) > 2 * DIA) return { ok: false };
    return { ok: true, carga };
  }

  // ---------- marcas de uso (anti-retrocesso do relógio) ----------
  // Formato:  T:<ISO>:<12 hex do SHA-256 de "SAL|uso|ISO|idMaquina">. O selo amarra a marca a ESTE programa e a ESTE computador
  // (uma marca copiada de outro PC, ou editada à mão, não vale). Não é segredo criptográfico — veja ARQUITETURA-LICENCA.md §5.
  function codificarMarca(ms, sal, idMaq) {
    const iso = new Date(ms).toISOString();
    return `T:${iso}:${sha256Hex(`${sal}|uso|${iso}|${idMaq}`).slice(0, 12)}`;
  }
  // Devolve o instante (ms) se a marca for válida; senão null.
  function lerMarca(txt, sal, idMaq) {
    const m = /^T:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z):([0-9a-f]{12})$/.exec(String(txt == null ? '' : txt).trim());
    if (!m) return null;
    if (sha256Hex(`${sal}|uso|${m[1]}|${idMaq}`).slice(0, 12) !== m[2]) return null;
    const ms = Date.parse(m[1]);
    return isNaN(ms) ? null : ms;
  }

  // ---------- datas ----------
  const p2 = (n) => String(n).padStart(2, '0');
  function dataBR(v) { if (!v) return ''; const d = new Date(v); return isNaN(d) ? String(v) : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; }
  function dataHoraBR(v) { if (!v) return ''; const d = new Date(v); return isNaN(d) ? String(v) : `${dataBR(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  const diasAte = (alvoMs, agoraMs) => Math.ceil((alvoMs - agoraMs) / DIA);

  const MSG = {
    semChave: 'Este programa foi gerado sem a chave pública do servidor de licenças. Fale com o suporte.',
    token_invalido: 'Os dados de licença guardados neste computador não são válidos. Digite a sua chave para ativar de novo.',
    outra_maquina: 'Estes dados de licença pertencem a outro computador. Digite a sua chave para ativar ESTE computador.',
    sem_marca: 'Para conferir a data do seu computador é preciso uma conexão com a internet. Conecte-se e clique em “Tentar de novo”.',
    relogio: 'A data do seu computador parece errada (está atrás do último uso do programa ou da última conferência com o servidor). Corrija a data e a hora do Windows e clique em “Já corrigi o relógio” (é preciso estar com internet).',
  };

  // Avalia o token guardado AGORA (sem rede). opcoes: {nacl, chavePublica, idMaquina, agora(ms), ultimoUso(ms|ISO|null) = maior marca válida,
  //   semMarcas(bool) = nenhuma marca válida foi achada em nenhum dos lugares}
  // Retorna { ok:true, carga, validoAteMs, diasParaConectar, diasLicenca [, vencido:true | nivelVencido:true] } ou { ok:false, codigo, mensagem [, carga] }.
  //   vencido      = a licença passou do fim (fimLicenca): o token continua "bom" (assinatura e computador conferem) e o programa abre em SOMENTE LEITURA.
  //   nivelVencido = o nível (nivelAte) acabou mas a licença não: o app deve tentar renovar (o servidor pode devolver o nível seguinte);
  //                  sem conseguir renovar, também fica em somente leitura (contrato do servidor v2, seção 6).
  function avaliarToken(token, opcoes) {
    const falha = (codigo, mensagem, carga) => ({ ok: false, codigo, mensagem: mensagem || MSG[codigo] || codigo, carga });
    const v = verificarToken(token, opcoes);
    if (!v.ok) return falha(v.codigo === 'sem_chave_publica' ? 'semChave' : v.codigo);
    const c = v.carga;
    if (c.idMaquina !== opcoes.idMaquina) return falha('outra_maquina', null, c);
    const agora = opcoes.agora != null ? opcoes.agora : Date.now();
    const emitido = Date.parse(c.emitidoEm);
    const visto = opcoes.ultimoUso == null ? NaN : (typeof opcoes.ultimoUso === 'number' ? opcoes.ultimoUso : Date.parse(opcoes.ultimoUso));
    const piso = Math.max(emitido, isNaN(visto) ? 0 : visto);
    if (agora < piso - TOLERANCIA_ULTIMO_USO) return falha('relogio', null, c);
    // Sem NENHUMA marca de uso (apagadas?) e o token já tem mais de 1 dia: só a internet prova a data.
    if (opcoes.semMarcas && agora - emitido > DIA) return falha('sem_marca', null, c);
    const validoAteMs = Date.parse(c.validoAte);
    const fimMs = c.fimLicenca ? Date.parse(c.fimLicenca) : null;
    const nivelAteMs = c.nivelAte ? Date.parse(c.nivelAte) : null;
    const diasLicenca = fimMs != null ? diasAte(fimMs, agora) : null;
    if (fimMs != null && agora > fimMs) {
      return { ok: true, vencido: true, carga: c, validoAteMs, diasParaConectar: 0, diasLicenca };
    }
    if (nivelAteMs != null && agora > nivelAteMs) {
      return { ok: true, nivelVencido: true, carga: c, validoAteMs, diasParaConectar: 0, diasLicenca };
    }
    if (agora > validoAteMs) {
      const dias = Math.max(1, Math.round((validoAteMs - Date.parse(c.emitidoEm)) / DIA));
      return falha('token_expirado', `Faz mais de ${dias} dias que o programa não confirma a licença pela internet. Conecte-se à internet e clique em “Tentar de novo”. Seus dados continuam guardados neste computador.`, c);
    }
    return { ok: true, carga: c, validoAteMs, diasParaConectar: Math.max(0, diasAte(validoAteMs, agora)), diasLicenca };
  }

  // ---------- plano (nível) ----------
  const NIVEIS = ['demo', 'basico', 'premium'];
  // Token/resposta sem nível = premium (servidor e app antigos). Valor desconhecido (nível futuro): trata como básico (não libera o Premium por engano).
  function nivelDe(n) { if (n == null || n === '') return 'premium'; return NIVEIS.indexOf(n) >= 0 ? n : 'basico'; }

  // Brasília (UTC−3, sem horário de verão desde 2019): o servidor encerra Demo e planos "por dias" às 23:59:59 de Brasília.
  const BRT = 3 * 3600 * 1000;
  function dataBRBrasilia(v) {
    if (!v) return '';
    const ms = typeof v === 'number' ? v : Date.parse(v);
    if (isNaN(ms)) return String(v);
    const d = new Date(ms - BRT);
    return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }
  // Dias de calendário (em Brasília) entre dois instantes: 0 = no mesmo dia.
  function diasCorridosBrasilia(deMs, ateMs) { return Math.floor((ateMs - BRT) / DIA) - Math.floor((deMs - BRT) / DIA); }

  // Situação do plano que o token descreve NESTE instante (função pura, sem rede):
  //   { nivel, vencido, motivo:'ativo'|'expirada'|'nivel_vencido', fim (ISO|null), diasRestantes (null = sem fim), tipo, plano, nome, fimLicenca, nivelAte }
  // `fim` = o que vem primeiro entre fimLicenca e nivelAte. `vencido` = acabou o direito (modo somente leitura).
  function estadoPlano(c, agora) {
    agora = agora != null ? agora : Date.now();
    const nivel = nivelDe(c && c.nivel);
    const fimMs = c && c.fimLicenca ? Date.parse(c.fimLicenca) : null;
    const nvMs = c && c.nivelAte ? Date.parse(c.nivelAte) : null;
    const licVencida = fimMs != null && agora > fimMs;
    const nivelVencido = !licVencida && nvMs != null && agora > nvMs;
    const alvos = [fimMs, nvMs].filter((x) => x != null && !isNaN(x));
    const fimMsPlano = alvos.length ? Math.min.apply(null, alvos) : null;
    return {
      nivel, vencido: licVencida || nivelVencido, motivo: licVencida ? 'expirada' : (nivelVencido ? 'nivel_vencido' : 'ativo'),
      fim: fimMsPlano != null ? new Date(fimMsPlano).toISOString() : null,
      diasRestantes: fimMsPlano != null ? Math.max(0, diasCorridosBrasilia(agora, fimMsPlano)) : null,
      tipo: (c && c.tipo) || '', plano: (c && c.plano) || '', nome: (c && c.nome) || '',
      fimLicenca: (c && c.fimLicenca) || null, nivelAte: (c && c.nivelAte) || null,
    };
  }

  const api = { NIVEIS, nivelDe, estadoPlano, dataBRBrasilia, diasCorridosBrasilia, PREFIXO_TOKEN, ALFABETO_CHAVE, TOLERANCIA_RELOGIO, TOLERANCIA_ULTIMO_USO, codificarMarca, lerMarca, verificarNegacao, sha256Hex, normalizarChave, formatarChave, extrairGuid, idMaquinaDe, verificarToken, avaliarToken, dataBR, dataHoraBR, diasAte, MSG };
  root.LicencaCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
