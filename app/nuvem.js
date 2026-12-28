// ============================================================
// Sincronização na nuvem (plano Premium): os mesmos dados em mais de um computador.
//
//  - Cada item (produto, orçamento, cliente, pedido, despesa) e cada bloco de configurações é um "documento".
//  - Tudo é CRIPTOGRAFADO neste computador (AES-GCM, chave derivada da "senha de sincronização" com PBKDF2): o servidor só guarda texto cifrado.
//  - O programa não precisa saber onde cada tela edita: a cada ciclo ele compara o estado atual com o que sincronizou da última vez (hash por documento)
//    e guarda a DATA da alteração de cada item. Se o mesmo item mudou nos dois lugares, pergunta ao usuário qual versão manter.
//  - Estado de sincronização (por computador): nuvem-estado.json ao lado do config-local.json. A chave de criptografia fica em config-local.json (localCfg.nuvem).
// ============================================================

const NUVEM_COLECOES = ['objetos', 'orcamentos', 'clientes', 'pedidos', 'despesas'];
const NUVEM_PBKDF2 = 200000;
const NUVEM_INTERVALO_MS = 90 * 1000;
const NUVEM_LIM_FOTO = 1000 * 1024;          // foto maior que isso (bytes) não sobe (o servidor aceita ~1,4 MB já criptografado em base64)
const NUVEM_NOMES = {                         // nomes amigáveis para mostrar as diferenças entre duas versões
  nome: 'nome', gramas: 'gramas', horasImpressao: 'tempo de impressão', materialId: 'material', impressoraId: 'impressora', margemManual: 'preço de venda',
  precoConfirmado: 'preço publicado', foto: 'foto', notas: 'observações', telefone: 'telefone', email: 'e-mail', endereco: 'endereço', doc: 'CPF/CNPJ',
  status: 'situação', itens: 'itens', desconto: 'desconto', frete: 'frete', pagamentos: 'pagamentos', valor: 'valor', data: 'data', descricao: 'descrição',
  categoria: 'categoria', materiais: 'materiais', impressoras: 'impressoras', caixas: 'caixas', ferragens: 'ferragens', valorHora: 'valor da hora',
  tarifaEnergia: 'preço do kWh', margem: 'margem', taxaFalha: 'taxa de falha', impostoVendas: 'impostos', aluguelMensal: 'custos fixos', pecasPorMes: 'peças por mês',
  empresa: 'nome do negócio', cidade: 'cidade', pixChave: 'chave Pix', instagram: 'Instagram', whatsapp: 'WhatsApp', logo: 'logo', termos: 'termos',
  metaMensal: 'meta mensal', disponivel: 'filamento em estoque', entrega: 'prazo de entrega', canal: 'canal de venda', tipo: 'tipo', origem: 'origem', anotacoes: 'anotações',
};

let nuvemEst = null;                // estado local da sincronização (ver nuvemEstadoNovo)
let nuvemChave = null;              // CryptoKey AES-GCM
let nuvemRodando = false;
let nuvemPendente = false;
let nuvemAplicando = false;         // true enquanto a sincronização grava dados vindos da nuvem (para não disparar outro ciclo por causa disso)
let nuvemTimerSalvar = null;
let nuvemIntervalo = null;
let nuvemStatus = { estado: 'desligada', msg: '' };
let nuvemDialogoAberto = false;

// ---------------------------------------------------------------- utilidades
const nuvemEsc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s));
function nuvemB64(buf) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function nuvemDeB64(t) { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
function nuvemOrdenar(v) {
  if (Array.isArray(v)) return v.map(nuvemOrdenar);
  if (v && typeof v === 'object') { const o = {}; Object.keys(v).sort().forEach((k) => { if (v[k] !== undefined) o[k] = nuvemOrdenar(v[k]); }); return o; }
  return v;
}
const nuvemTextoEstavel = (v) => JSON.stringify(nuvemOrdenar(v));
async function nuvemHash(v) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof v === 'string' ? v : nuvemTextoEstavel(v)));
  return Array.from(new Uint8Array(buf).slice(0, 12)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const nuvemDocId = (col, id) => col + '/' + String(id).replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 80);
const nuvemClone = (v) => JSON.parse(JSON.stringify(v));
function nuvemQuando(t) { try { return new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return '—'; } }

// ---------------------------------------------------------------- criptografia
async function nuvemDerivar(senha, saltB64) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: nuvemDeB64(saltB64), iterations: NUVEM_PBKDF2 }, base, 512));
  const ver = await crypto.subtle.digest('SHA-256', bits.slice(32));
  return { chaveB64: nuvemB64(bits.slice(0, 32)), verificador: nuvemB64(ver) };
}
async function nuvemCarregarChave() {
  if (nuvemChave) return nuvemChave;
  const k = localCfg.nuvem && localCfg.nuvem.chave;
  if (!k) throw new Error('sem-chave');
  nuvemChave = await crypto.subtle.importKey('raw', nuvemDeB64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return nuvemChave;
}
async function nuvemCifrar(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await nuvemCarregarChave(), new TextEncoder().encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return nuvemB64(out);
}
async function nuvemDecifrar(b64) {
  const b = nuvemDeB64(b64);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await nuvemCarregarChave(), b.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function nuvemCifrarBytes(buf) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await nuvemCarregarChave(), buf));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return nuvemB64(out);
}
async function nuvemDecifrarBytes(b64) {
  const b = nuvemDeB64(b64);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await nuvemCarregarChave(), b.slice(12)));
}

// ---------------------------------------------------------------- estado local da sincronização
const nuvemEstadoNovo = () => ({ versao: 1, pasta: dataFolderPath || '', desde: 0, docs: {}, conflitos: {}, ultimoSync: 0, fotosOk: {}, modoInicial: '' });
const nuvemArquivoEstado = () => localDir + '/nuvem-estado.json';
async function nuvemLerEstado() {
  try {
    const j = JSON.parse(String(await Neutralino.filesystem.readFile(nuvemArquivoEstado())).replace(/^\uFEFF/, ''));
    if (j && j.versao === 1 && j.docs) { j.conflitos = j.conflitos || {}; j.fotosOk = j.fotosOk || {}; return j; }
  } catch (e) { /* sem arquivo ainda */ }
  return null;
}
async function nuvemGravarEstado() {
  if (!nuvemEst) return;
  try { await Neutralino.filesystem.writeFile(nuvemArquivoEstado(), JSON.stringify(nuvemEst)); } catch (e) { console.error('Falha ao gravar estado da nuvem', e); }
}
const nuvemAtiva = () => !!(localCfg && localCfg.nuvem && localCfg.nuvem.chave && nuvemEst);

// ---------------------------------------------------------------- documentos locais
function nuvemDocsLocais() {
  const out = {};
  NUVEM_COLECOES.forEach((col) => (state[col] || []).forEach((it) => { if (it && it.id && !it.exemplo) out[nuvemDocId(col, it.id)] = { c: col, i: String(it.id), v: it }; }));
  const neg = Object.assign({}, state.orcamentoConfig || {}); const cont = { proximoNumero: neg.proximoNumero || 1, proximoPedido: neg.proximoPedido || 1 };
  delete neg.proximoNumero; delete neg.proximoPedido;
  out['cfg/settings'] = { c: 'cfg', i: 'settings', v: state.settings };
  out['cfg/negocio'] = { c: 'cfg', i: 'negocio', v: neg };
  out['cfg/contador'] = { c: 'cfg', i: 'contador', v: cont };
  out['cfg/gestao'] = { c: 'cfg', i: 'gestao', v: state.gestao || {} };
  out['cfg/filamento'] = { c: 'cfg', i: 'filamento', v: state.filamento || { disponivel: {} } };
  return out;
}
// Compara o estado atual com o último conhecido: guarda a data de cada alteração e marca os itens apagados.
async function nuvemVarrer() {
  const agora = Date.now();
  const locais = nuvemDocsLocais();
  for (const [doc, d] of Object.entries(locais)) {
    const h = await nuvemHash(d.v);
    let m = nuvemEst.docs[doc];
    if (!m) { m = nuvemEst.docs[doc] = { h, hs: null, base: 0, t: (!nuvemEst.ultimoSync && state.salvoEm && isFinite(Date.parse(state.salvoEm))) ? Date.parse(state.salvoEm) : agora }; continue; }
    if (m.h !== h) { m.h = h; m.t = agora; delete m.del; }
  }
  for (const [doc, m] of Object.entries(nuvemEst.docs)) {
    if (locais[doc] || m.del) continue;
    if (m.hs === null || m.hs === undefined) { delete nuvemEst.docs[doc]; continue; }   // nunca foi para a nuvem: some sem deixar rastro
    m.h = 'DEL'; m.del = true; m.t = agora;
  }
}
const nuvemSujo = (m) => m.h !== m.hs;

// ---------------------------------------------------------------- rede
async function nuvemApi(caminho, extra, ms) {
  const cfg = localCfg.licenca || {};
  const id = await licencaIdMaquina();
  const r = await licencaApi(caminho, licencaCorpo(cfg.chave, id, extra), ms || 40000);
  if (r.rede) { const e = new Error('Sem internet ou servidor fora do ar.'); e.codigo = 'rede'; throw e; }
  if (!r.j.ok) { const e = new Error(r.j.mensagem || ('Erro ' + r.status)); e.codigo = r.j.codigo || ('http_' + r.status); e.resp = r.j; throw e; }
  return r.j;
}

// ---------------------------------------------------------------- aplicar dados recebidos
function nuvemAplicarNoEstado(p, apagado) {
  // p = { c, i, d }
  if (NUVEM_COLECOES.includes(p.c)) {
    const arr = state[p.c] || (state[p.c] = []);
    const ix = arr.findIndex((x) => String(x.id) === String(p.i));
    if (apagado) { if (ix >= 0) arr.splice(ix, 1); } else if (ix >= 0) arr[ix] = p.d; else arr.push(p.d);
    return;
  }
  if (p.i === 'settings') state.settings = p.d;
  else if (p.i === 'negocio') { const c = state.orcamentoConfig || {}; state.orcamentoConfig = Object.assign(defaultOrcamentoConfig(), p.d, { proximoNumero: c.proximoNumero, proximoPedido: c.proximoPedido }); }
  else if (p.i === 'contador') { const c = state.orcamentoConfig; c.proximoNumero = Math.max(Number(c.proximoNumero) || 1, Number(p.d.proximoNumero) || 1); c.proximoPedido = Math.max(Number(c.proximoPedido) || 1, Number(p.d.proximoPedido) || 1); }
  else if (p.i === 'gestao') state.gestao = p.d;
  else if (p.i === 'filamento') state.filamento = p.d;
}
// lista = [{ doc, rev, t, apagado, p (conteúdo decifrado) }]
async function nuvemAplicarLote(lista) {
  if (!lista.length) return;
  nuvemAplicando = true;
  try {
    lista.forEach((x) => nuvemAplicarNoEstado(x.p, x.apagado));
    state = garantirEstado(state);
    const locais = nuvemDocsLocais();
    for (const x of lista) {
      const h = x.apagado ? 'DEL' : (locais[x.doc] ? await nuvemHash(locais[x.doc].v) : 'DEL');
      nuvemEst.docs[x.doc] = { h, hs: h, base: x.rev, t: x.t || Date.now(), del: h === 'DEL' ? true : undefined };
      if (!nuvemEst.docs[x.doc].del) delete nuvemEst.docs[x.doc].del;
    }
    if (typeof renderTudo === 'function') renderTudo();
    scheduleSave();
  } finally { setTimeout(() => { nuvemAplicando = false; }, 1500); }
}

// ---------------------------------------------------------------- receber
// Decide, para cada documento que veio da nuvem, se aplica direto, se já é igual ou se é conflito.
async function nuvemReceber(d, paraAplicar, conflitos) {
  let p = null; let hR = 'DEL';
  if (!d.apagado) { p = await nuvemDecifrar(d.dado); hR = await nuvemHash(p.d); }
  const m = nuvemEst.docs[d.doc];
  if (m && m.h === hR) { m.hs = hR; m.base = d.rev; if (m.h === 'DEL') m.del = true; return; }                       // já são iguais
  if (!m || !nuvemSujo(m)) { paraAplicar.push({ doc: d.doc, rev: d.rev, t: d.t, apagado: !!d.apagado, p: p || { c: d.doc.split('/')[0], i: d.doc.split('/')[1] } }); return; }
  conflitos[d.doc] = { rev: d.rev, dado: d.dado, apagado: !!d.apagado, t: d.t };
}

// ---------------------------------------------------------------- conflitos
function nuvemRotulo(doc, v) {
  const c = doc.split('/')[0];
  if (!v) return doc;
  if (c === 'objetos') return 'Produto: ' + (v.nome || 'sem nome');
  if (c === 'orcamentos') return `Orçamento nº ${v.numero || '?'}${v.cliente ? ' — ' + (v.cliente.nome || v.cliente) : (v.clienteNome ? ' — ' + v.clienteNome : '')}`;
  if (c === 'clientes') return 'Cliente: ' + (v.nome || 'sem nome');
  if (c === 'pedidos') return `Pedido nº ${v.numero || '?'}${v.clienteNome ? ' — ' + v.clienteNome : ''}`;
  if (c === 'despesas') return 'Despesa: ' + (v.descricao || v.categoria || '');
  return ({ 'cfg/settings': 'Configurações de custos (materiais, impressoras, energia, margem…)', 'cfg/negocio': 'Dados do negócio e do PDF', 'cfg/gestao': 'Metas e configurações de gestão', 'cfg/filamento': 'Estoque de filamento' })[doc] || doc;
}
function nuvemDiferencas(a, b) {
  if (!a || !b) return '';
  const chaves = new Set([...Object.keys(a), ...Object.keys(b)]);
  const dif = [];
  chaves.forEach((k) => { if (k === 'id') return; if (nuvemTextoEstavel(a[k]) !== nuvemTextoEstavel(b[k])) dif.push(NUVEM_NOMES[k] || k); });
  return dif.slice(0, 8).join(', ') + (dif.length > 8 ? '…' : '');
}

// Pergunta, item por item, qual versão manter. Devolve { doc: 'meu' | 'nuvem' } ou null se o usuário adiou.
function nuvemPerguntar(itens) {
  return new Promise((resolve) => {
    nuvemDialogoAberto = true;
    const m = gModal('Itens alterados nos dois lugares', 780);
    m.ov.style.zIndex = '270';
    m.ov.classList.add('nuvem-conflitos');
    const escolha = {};
    const pc = (localCfg.nuvem && localCfg.nuvem.pc) || 'este computador';
    m.body.innerHTML = `<p class="guia-intro">Estes itens foram alterados <strong>aqui e na nuvem</strong> desde a última sincronização. Escolha, para cada um, qual versão manter. A versão mais recente já vem marcada. A outra é descartada.</p>
      <div class="storage-actions"><button type="button" class="ghost-btn small" id="nv-todos-recentes">Manter sempre a mais recente</button><button type="button" class="ghost-btn small" id="nv-todos-meus">Manter todos os deste computador</button><button type="button" class="ghost-btn small" id="nv-todos-nuvem">Manter todos os da nuvem</button></div>
      <div id="nv-lista"></div>`;
    const lista = m.body.querySelector('#nv-lista');
    itens.forEach((it, i) => {
      escolha[it.doc] = it.tLocal >= it.tNuvem ? 'meu' : 'nuvem';
      const card = document.createElement('div'); card.className = 'guia-caixa nv-item';
      const dif = nuvemDiferencas(it.vLocal, it.vNuvem);
      card.innerHTML = `<strong>${nuvemEsc(it.rotulo)}</strong>${dif ? `<p class="hint">O que mudou: ${nuvemEsc(dif)}</p>` : ''}
        <label class="nv-op"><input type="radio" name="nv-${i}" value="meu" ${escolha[it.doc] === 'meu' ? 'checked' : ''} /> <span><strong>Neste computador</strong> — ${it.apagadoLocal ? 'apagado' : 'alterado'} em ${nuvemEsc(nuvemQuando(it.tLocal))}${it.tLocal >= it.tNuvem ? ' <em>(mais recente)</em>' : ''}</span></label>
        <label class="nv-op"><input type="radio" name="nv-${i}" value="nuvem" ${escolha[it.doc] === 'nuvem' ? 'checked' : ''} /> <span><strong>Na nuvem</strong> — ${it.apagadoNuvem ? 'apagado' : 'alterado'} em ${nuvemEsc(nuvemQuando(it.tNuvem))}${it.pcNuvem ? ' (por ' + nuvemEsc(it.pcNuvem) + ')' : ''}${it.tNuvem > it.tLocal ? ' <em>(mais recente)</em>' : ''}</span></label>`;
      card.querySelectorAll('input').forEach((r) => r.addEventListener('change', () => { escolha[it.doc] = r.value; }));
      lista.appendChild(card);
    });
    const marcar = (fn) => { itens.forEach((it, i) => { const v = fn(it); escolha[it.doc] = v; const r = lista.querySelector(`input[name="nv-${i}"][value="${v}"]`); if (r) r.checked = true; }); };
    m.body.querySelector('#nv-todos-recentes').addEventListener('click', () => marcar((it) => (it.tLocal >= it.tNuvem ? 'meu' : 'nuvem')));
    m.body.querySelector('#nv-todos-meus').addEventListener('click', () => marcar(() => 'meu'));
    m.body.querySelector('#nv-todos-nuvem').addEventListener('click', () => marcar(() => 'nuvem'));
    let fechado = false;
    const terminar = (v) => { if (fechado) return; fechado = true; if (typeof obs !== 'undefined') obs.disconnect(); nuvemDialogoAberto = false; m.fechar(); resolve(v); };
    m.footer.innerHTML = '';
    gBotao(m.footer, 'Decidir depois', 'ghost-btn', () => terminar(null));
    gBotao(m.footer, 'Concluir', 'primary-btn', () => terminar(Object.assign({}, escolha)));
    m.ov.querySelector('[data-x]').addEventListener('click', () => terminar(null));
    const obs = new MutationObserver(() => { if (!m.ov.isConnected) { obs.disconnect(); terminar(null); } });
    obs.observe(document.body, { childList: true });
  });
}

// Monta a lista de conflitos pendentes e aplica a decisão do usuário.
async function nuvemResolver(perguntar) {
  const docs = Object.keys(nuvemEst.conflitos);
  if (!docs.length) return true;
  const locais = nuvemDocsLocais();
  // contador de numeração: resolve sozinho (vale o maior número)
  const auto = [];
  for (const doc of docs) if (doc === 'cfg/contador') auto.push(doc);
  const aplicar = [];
  for (const doc of auto) {
    const c = nuvemEst.conflitos[doc]; const p = await nuvemDecifrar(c.dado);
    aplicar.push({ doc, rev: c.rev, t: c.t, apagado: false, p });
    delete nuvemEst.conflitos[doc];
  }
  if (aplicar.length) {
    await nuvemAplicarLote(aplicar);
    const m = nuvemEst.docs['cfg/contador']; if (m) { const loc = nuvemDocsLocais()['cfg/contador']; m.h = await nuvemHash(loc.v); m.hs = null; m.base = aplicar[0].rev; m.t = Date.now(); }   // volta a subir o maior valor
  }
  const resto = Object.keys(nuvemEst.conflitos);
  if (!resto.length) return true;
  let decisao = {};
  if (nuvemEst.modoInicial === 'nuvem') resto.forEach((d) => { decisao[d] = 'nuvem'; });
  else {
    if (!perguntar || nuvemDialogoAberto) return false;
    const itens = [];
    for (const doc of resto) {
      const c = nuvemEst.conflitos[doc]; const p = c.apagado ? null : await nuvemDecifrar(c.dado);
      const m = nuvemEst.docs[doc] || {};
      itens.push({ doc, rotulo: nuvemRotulo(doc, (locais[doc] && locais[doc].v) || (p && p.d)), vLocal: locais[doc] ? locais[doc].v : null, vNuvem: p ? p.d : null,
        tLocal: m.t || 0, tNuvem: (p && p.t) || c.t || 0, apagadoLocal: !!m.del, apagadoNuvem: !!c.apagado, pcNuvem: p && p.pc });
    }
    decisao = await nuvemPerguntar(itens);
    if (!decisao) return false;
  }
  const lote = [];
  for (const doc of resto) {
    const c = nuvemEst.conflitos[doc];
    if (decisao[doc] === 'nuvem') { lote.push({ doc, rev: c.rev, t: c.t, apagado: c.apagado, p: c.apagado ? { c: doc.split('/')[0], i: doc.split('/')[1] } : await nuvemDecifrar(c.dado) }); }
    else { const m = nuvemEst.docs[doc]; if (m) { m.base = c.rev; if (m.t < c.t) m.t = Date.now(); } }   // "manter o meu": passa a valer sobre a versão da nuvem no próximo envio
    delete nuvemEst.conflitos[doc];
  }
  await nuvemAplicarLote(lote);
  return true;
}

// ---------------------------------------------------------------- fotos
function nuvemFotosUsadas() {
  const s = new Set();
  (state.objetos || []).forEach((o) => { if (o.foto && !o.exemplo) s.add(o.foto); });
  if (state.orcamentoConfig && state.orcamentoConfig.logo) s.add(state.orcamentoConfig.logo);
  return [...s].filter((n) => /^[A-Za-z0-9_.-]{1,100}$/.test(n));
}
// Foto grande demais para a nuvem: manda uma cópia reduzida (mesmo formato e mesmo nome); o arquivo original continua intacto neste aparelho.
async function nuvemReduzirFoto(bytes, nome) {
  try {
    const ext = (nome.split('.').pop() || '').toLowerCase();
    const tipo = ext === 'png' ? 'image/png' : (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : '';
    if (!tipo) return null;
    const bmp = await createImageBitmap(new Blob([bytes], { type: tipo }));
    let esc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    for (let i = 0; i < 8; i++) {
      const w = Math.max(16, Math.round(bmp.width * esc)), h = Math.max(16, Math.round(bmp.height * esc));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise((r) => cv.toBlob(r, tipo, 0.82));
      if (blob && blob.size <= NUVEM_LIM_FOTO) return new Uint8Array(await blob.arrayBuffer());
      esc *= 0.75;
    }
  } catch (e) { /* sem como reduzir */ }
  return null;
}
async function nuvemSincronizarFotos() {
  const usadas = nuvemFotosUsadas();
  if (!usadas.length) return { subiu: 0, desceu: 0, grande: 0 };
  const lista = (await nuvemApi('/v1/sync/foto-lista', {})).nomes || [];
  const naNuvem = new Set(lista);
  let subiu = 0, desceu = 0, grande = 0;
  for (const nome of usadas) {
    const caminho = imagesDir + '/' + nome;
    let local = null;
    try { local = await Neutralino.filesystem.readBinaryFile(caminho); } catch (e) { local = null; }
    if (local && !naNuvem.has(nome)) {
      let env = local;
      if (local.byteLength > NUVEM_LIM_FOTO) { env = await nuvemReduzirFoto(local, nome); if (!env) { grande++; continue; } }
      await nuvemApi('/v1/sync/foto-enviar', { nome, dado: await nuvemCifrarBytes(env) });
      subiu++;
    } else if (!local && naNuvem.has(nome)) {
      const r = await nuvemApi('/v1/sync/foto-obter', { nome });
      const bytes = await nuvemDecifrarBytes(r.dado);
      await Neutralino.filesystem.writeBinaryFile(caminho, bytes.buffer);
      desceu++;
    }
  }
  if (desceu) {
    try { if (typeof orcFotoCache !== 'undefined') for (const k of Object.keys(orcFotoCache)) delete orcFotoCache[k]; } catch (e) { /* ignora */ }
    try { if (typeof renderObjetosGrid === 'function') renderObjetosGrid(); if (typeof renderLogoNegocio === 'function') await renderLogoNegocio(); if (typeof atualizarMarca === 'function') await atualizarMarca(); } catch (e) { /* ignora */ }
  }
  return { subiu, desceu, grande };
}

// ---------------------------------------------------------------- ciclo
function nuvemMostrar(estado, msg) {
  nuvemStatus = { estado, msg, quando: Date.now() };
  const ind = document.getElementById('nuvem-indicador');
  if (ind) {
    ind.textContent = estado === 'ok' ? 'Nuvem: sincronizada' : estado === 'sincronizando' ? 'Nuvem: sincronizando…' : estado === 'pendente' ? 'Nuvem: aguardando sua decisão' : estado === 'erro' ? 'Nuvem: erro' : estado === 'offline' ? 'Nuvem: sem internet' : '';
    ind.hidden = !ind.textContent;
    ind.title = msg || '';
    ind.className = 'nuvem-indicador nuvem-' + estado;
  }
  nuvemRenderCartao();
}
function nuvemModalAberto() { return !!document.querySelector('.modal-overlay:not([hidden]):not(.nuvem-conflitos)'); }
function nuvemPodeRodar() {
  if (!nuvemAtiva() || !state) return false;
  if (typeof leituraAtiva === 'function' && leituraAtiva()) return false;
  if (typeof recursoLiberado === 'function' && !recursoLiberado('nuvem')) return false;
  if (typeof bloquearSalvar !== 'undefined' && bloquearSalvar) return false;
  return true;
}

async function nuvemCiclo(opcoes) {
  opcoes = opcoes || {};
  if (!nuvemPodeRodar()) {
    if (nuvemAtiva() && typeof recursoLiberado === 'function' && !recursoLiberado('nuvem')) nuvemMostrar('erro', 'Seu plano atual não inclui a nuvem (Premium). Seus dados continuam neste computador.');
    return { ok: false, motivo: 'inativa' };
  }
  if (nuvemRodando) { nuvemPendente = true; return { ok: false, motivo: 'ocupada' }; }
  if (!opcoes.manual && nuvemModalAberto()) { clearTimeout(nuvemTimerSalvar); nuvemTimerSalvar = setTimeout(() => nuvemCiclo(opcoes), 15000); return { ok: false, motivo: 'modal' }; }
  nuvemRodando = true; nuvemPendente = false;
  nuvemMostrar('sincronizando', '');
  const resumo = { enviados: 0, recebidos: 0, conflitos: 0, fotos: null };
  try {
    if (nuvemEst.pasta && nuvemEst.pasta !== dataFolderPath) { nuvemEst = nuvemEstadoNovo(); }       // outra pasta de dados: recomeça a comparação do zero (sem perder nada)
    nuvemEst.pasta = dataFolderPath;
    await nuvemVarrer();
    // 1) receber
    let desde = nuvemEst.desde || 0; let r;
    const paraAplicar = []; const novosConflitos = {};
    do {
      r = await nuvemApi('/v1/sync/trocar', { desde, docs: [] });
      for (const d of r.docs || []) await nuvemReceber(d, paraAplicar, novosConflitos);
      desde = r.ultimaRev;
    } while (r.mais);
    resumo.recebidos = paraAplicar.length;
    await nuvemAplicarLote(paraAplicar);
    nuvemEst.desde = desde;
    Object.assign(nuvemEst.conflitos, novosConflitos);
    const havia = Object.keys(nuvemEst.conflitos).length;
    resumo.conflitos = havia;
    // 2) decidir conflitos (pergunta quando apareceu algo novo, ou a pedido do usuário)
    if (havia) await nuvemResolver(opcoes.manual || opcoes.perguntar || Object.keys(novosConflitos).length > 0);
    // 3) enviar
    for (let volta = 0; volta < 3; volta++) {
      const sujos = Object.entries(nuvemEst.docs).filter(([doc, m]) => nuvemSujo(m) && !nuvemEst.conflitos[doc]);
      if (!sujos.length) break;
      const locais = nuvemDocsLocais(); const pc = (localCfg.nuvem && localCfg.nuvem.pc) || '';
      let houveConflito = false;
      for (let i = 0; i < sujos.length; i += 150) {
        const parte = sujos.slice(i, i + 150); const envio = []; const hEnviado = {};
        for (const [doc, m] of parte) {
          hEnviado[doc] = m.h;
          if (m.del) envio.push({ doc, base: m.base || 0, t: m.t, apagado: true });
          else { const d = locais[doc]; if (!d) continue; envio.push({ doc, base: m.base || 0, t: m.t, apagado: false, dado: await nuvemCifrar({ v: 1, t: m.t, pc, c: d.c, i: d.i, d: d.v }) }); }
        }
        const rr = await nuvemApi('/v1/sync/trocar', { desde: nuvemEst.desde, docs: envio });
        (rr.aceitos || []).forEach((a) => { const m = nuvemEst.docs[a.doc]; if (m) { m.hs = hEnviado[a.doc]; m.base = a.rev; } resumo.enviados++; });
        const outros = []; const nc = {};
        for (const d of rr.docs || []) await nuvemReceber(d, outros, nc);
        for (const c of rr.conflitos || []) nc[c.doc] = { rev: c.rev, dado: c.dado, apagado: !!c.apagado, t: c.t };
        // conflitos devolvidos no envio que na verdade são iguais ao nosso conteúdo: só atualiza a base
        for (const [doc, c] of Object.entries(nc)) {
          const m = nuvemEst.docs[doc]; let igual = false;
          if (m) { const hR = c.apagado ? 'DEL' : await nuvemHash((await nuvemDecifrar(c.dado)).d); igual = (m.h === hR); if (igual) { m.hs = hR; m.base = c.rev; delete nc[doc]; } }
        }
        await nuvemAplicarLote(outros);
        if (Object.keys(nc).length) { Object.assign(nuvemEst.conflitos, nc); houveConflito = true; }
        if (rr.ultimaRev > nuvemEst.desde && !rr.mais) nuvemEst.desde = rr.ultimaRev;
      }
      if (houveConflito) { resumo.conflitos = Object.keys(nuvemEst.conflitos).length; await nuvemResolver(true); continue; }
      break;
    }
    // 4) fotos
    try { resumo.fotos = await nuvemSincronizarFotos(); } catch (e) { if (e.codigo === 'limite_fotos') resumo.fotos = { limite: true }; else throw e; }
    nuvemEst.ultimoSync = Date.now();
    if (nuvemEst.modoInicial) nuvemEst.modoInicial = '';
    await nuvemGravarEstado();
    const pend = Object.keys(nuvemEst.conflitos).length;
    const avisoFotos = resumo.fotos && resumo.fotos.grande ? ` ${resumo.fotos.grande} foto(s) grande(s) demais (acima de 1 MB) ficaram só neste computador.` : (resumo.fotos && resumo.fotos.limite ? ' O limite de fotos da nuvem foi atingido.' : '');
    nuvemMostrar(pend ? 'pendente' : 'ok', (pend ? `${pend} item(ns) aguardando a sua decisão.` : 'Tudo sincronizado.') + avisoFotos);
    return Object.assign({ ok: true, pendentes: pend }, resumo);
  } catch (e) {
    console.error('Sincronização', e);
    const cod = e.codigo || '';
    if (cod === 'rede') nuvemMostrar('offline', 'Sem internet. Tentaremos de novo.');
    else if (cod === 'requer_premium') nuvemMostrar('erro', 'Seu plano atual não inclui a nuvem.');
    else if (cod === 'sem_conta') nuvemMostrar('erro', 'A cópia da nuvem foi apagada. Desligue e ligue a sincronização de novo.');
    else if (e.name === 'OperationError') nuvemMostrar('erro', 'Não foi possível abrir os dados da nuvem: a senha de sincronização deste computador não confere. Desligue e ligue de novo com a senha certa.');
    else nuvemMostrar('erro', e.message || 'Falha na sincronização.');
    try { await nuvemGravarEstado(); } catch (e2) { /* ignora */ }
    return { ok: false, erro: e.message, codigo: cod };
  } finally {
    nuvemRodando = false;
    if (nuvemPendente) { nuvemPendente = false; setTimeout(() => nuvemCiclo({}), 1500); }
  }
}
// Chamado depois de cada gravação local: agenda um ciclo logo em seguida (junta várias gravações seguidas).
function nuvemAgendar() {
  if (!nuvemAtiva() || nuvemAplicando) return;
  clearTimeout(nuvemTimerSalvar);
  nuvemTimerSalvar = setTimeout(() => nuvemCiclo({}), 4000);
}

// ---------------------------------------------------------------- ligar / desligar
// Confere a senha contra a nuvem (sem ligar nada). Devolve { existe, documentos, salt, k } ou lança erro (senha_errada, rede...).
function nuvemLocalVazio() {
  const so = (a) => (a || []).filter((x) => !x.exemplo).length;
  return !so(state.objetos) && !so(state.orcamentos) && !so(state.clientes) && !so(state.pedidos) && !so(state.despesas);
}
async function nuvemConferirSenha(senha) {
  const cfg = localCfg.licenca || {};
  if (!cfg.chave) throw Object.assign(new Error('Ative uma licença primeiro.'), { codigo: 'sem_licenca' });
  const c = await nuvemApi('/v1/sync/conta', {});
  const existe = !!c.existe;
  const salt = existe ? c.salt : nuvemB64(crypto.getRandomValues(new Uint8Array(16)));
  const k = await nuvemDerivar(senha, salt);
  if (existe && k.verificador !== c.verificador) throw Object.assign(new Error('A senha de sincronização não confere com a que foi criada para esta chave.'), { codigo: 'senha_errada' });
  return { existe, documentos: c.documentos || 0, salt, k };
}
async function nuvemLigar(senha, modo, pcNome) {
  const v = await nuvemConferirSenha(senha);
  if (!v.existe) await nuvemApi('/v1/sync/criar', { salt: v.salt, verificador: v.k.verificador });
  localCfg.nuvem = { chave: v.k.chaveB64, pc: String(pcNome || '').slice(0, 40), desde: new Date().toISOString() };
  await salvarLocalCfg();
  nuvemChave = null;
  nuvemEst = nuvemEstadoNovo();
  nuvemEst.modoInicial = modo === 'nuvem' ? 'nuvem' : '';
  await nuvemGravarEstado();
  return { existe: v.existe, documentos: v.documentos };
}
async function nuvemDesligarLocal() {
  clearTimeout(nuvemTimerSalvar); clearInterval(nuvemIntervalo); nuvemIntervalo = null;
  delete localCfg.nuvem; nuvemEst = null; nuvemChave = null;
  await salvarLocalCfg();
  try { await Neutralino.filesystem.remove(nuvemArquivoEstado()); } catch (e) { /* já não existia */ }
  nuvemMostrar('desligada', '');
}


// ---------------------------------------------------------------- acesso pelo celular / navegador (Configurações)
// Premium: mostra o endereço do Kmada na web (celular, MacBook, tablet, qualquer navegador) + QR code + o passo a passo.
// Quem não é Premium vê uma apresentação do recurso e o botão para conhecer o plano. Dentro do próprio app web o cartão não aparece.
const KMADA_APP_WEB_URL = 'https://taranto3d.github.io/kmada/app/';
function acessoWebQrSvg(url) {
  try {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), m = 2, t = n + m * 2; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg viewBox="0 0 ${t} ${t}" width="168" height="168" role="img" aria-label="QR code para abrir o Kmada no celular" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
  } catch (e) { return ''; }
}
async function acessoWebAbrir() {
  try { if (typeof planoAbrirUrl === 'function') { if (await planoAbrirUrl(KMADA_APP_WEB_URL)) return; } else await Neutralino.os.open(KMADA_APP_WEB_URL); }
  catch (e) { /* planoAbrirUrl já avisa */ }
}
async function acessoWebCopiar() {
  let ok = false;
  try { await navigator.clipboard.writeText(KMADA_APP_WEB_URL); ok = true; } catch (e) {
    try { const ta = document.createElement('textarea'); ta.value = KMADA_APP_WEB_URL; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e2) { ok = false; }
  }
  if (typeof avisoToast === 'function') avisoToast(ok ? 'Endereço copiado.' : 'Não consegui copiar. Selecione o endereço e copie com Ctrl+C.', ok ? 'ok' : 'aviso');
}
function acessoWebRender() {
  const box = document.getElementById('acesso-web-conteudo'); if (!box) return;
  const sec = document.getElementById('cfg-acesso-web');
  if (document.documentElement.classList.contains('web-mode')) { if (sec) sec.hidden = true; return; }   // já estamos no navegador
  const premium = typeof recursoLiberado === 'function' ? recursoLiberado('nuvem') && !(typeof leituraAtiva === 'function' && leituraAtiva()) : false;
  const nome = nuvemEsc(typeof PRODUTO !== 'undefined' ? PRODUTO.nome : 'Kmada');
  if (!premium) {
    const h0 = `<div class="recurso-painel" role="note"><div class="recurso-painel-txt"><strong>${typeof recursoSeloHtml === 'function' ? recursoSeloHtml() : ''} Seu ${nome} no celular, no MacBook e em qualquer navegador</strong>
      <p>Abra os seus orçamentos, clientes e pedidos de qualquer lugar: no celular na frente do cliente, no MacBook, no tablet ou em outro computador. Sem instalar nada, com os mesmos dados do computador, sempre sincronizados e criptografados. Exclusivo do plano Premium.</p></div>
      ${typeof planoTemLink === 'function' && planoTemLink() ? `<button type="button" class="primary-btn small" data-plano-acao="premium">${nuvemEsc(typeof recursoRotuloBotao === 'function' ? recursoRotuloBotao() : 'Conhecer o Premium')}</button>` : ''}</div>`;
    if (box._h === h0) return; box._h = h0; box.innerHTML = h0;
    if (typeof planoLigarAcoes === 'function') planoLigarAcoes(box);
    return;
  }
  const faltaLigar = !nuvemAtiva();
  const h1 = `<p class="hint">O ${nome} também funciona no navegador — no <strong>celular, MacBook, tablet</strong> ou em qualquer computador, sem instalar nada. Seus dados vêm da sincronização na nuvem (criptografada).</p>
    <div class="acesso-web-grade">
      <div class="acesso-web-qr">${acessoWebQrSvg(KMADA_APP_WEB_URL)}<small>Aponte a câmera do celular</small></div>
      <div class="acesso-web-info">
        <div class="field-row"><label for="acesso-web-url">Endereço</label><input type="text" id="acesso-web-url" readonly value="${nuvemEsc(KMADA_APP_WEB_URL)}" /></div>
        <div class="storage-actions"><button class="primary-btn small" id="acesso-web-abrir">Abrir no navegador</button><button class="ghost-btn small" id="acesso-web-copiar">Copiar endereço</button></div>
        <ol class="acesso-web-passos">
          <li>${faltaLigar ? '<strong>Ligue a sincronização na nuvem</strong> no cartão logo abaixo (é ela que leva os dados para o outro aparelho).' : 'Sincronização na nuvem ligada neste computador. ✔'}</li>
          <li>No outro aparelho, abra o endereço ou o QR code.</li>
          <li>Informe a <strong>chave de licença</strong> e a <strong>senha de sincronização</strong>.</li>
        </ol>
        <p class="hint">Dica: no iPhone use Compartilhar → Adicionar à Tela de Início; no Mac (Safari) use Arquivo → Adicionar ao Dock; no Chrome ou Edge use o ícone de instalar na barra de endereço. Assim abre como um aplicativo.</p>
      </div>
    </div>`;
  if (box._h === h1) return; box._h = h1; box.innerHTML = h1;
  box.querySelector('#acesso-web-abrir').addEventListener('click', acessoWebAbrir);
  box.querySelector('#acesso-web-copiar').addEventListener('click', acessoWebCopiar);
  const u = box.querySelector('#acesso-web-url'); if (u) u.addEventListener('focus', () => u.select());
}

// ---------------------------------------------------------------- tela (Configurações → Nuvem)
function nuvemRenderCartao() {
  const box = document.getElementById('nuvem-conteudo'); if (!box) return;
  acessoWebRender();
  if (typeof recursoLiberado === 'function' && !recursoLiberado('nuvem')) {
    box.innerHTML = (typeof recursoPainelHtml === 'function' ? recursoPainelHtml('nuvem') : '') + '<p class="hint">A sincronização na nuvem é do plano Premium.</p>';
    if (typeof planoLigarAcoes === 'function') planoLigarAcoes(box);
    return;
  }
  if (!nuvemAtiva()) {
    box.innerHTML = `<p class="hint">Use o ${nuvemEsc(typeof PRODUTO !== 'undefined' ? PRODUTO.nome : 'programa')} em mais de um computador com os <strong>mesmos dados</strong>, sempre atualizados. Seus dados são <strong>criptografados aqui</strong> com uma senha que só você conhece, antes de irem para a nuvem: nem o suporte consegue ler. Se o mesmo item for alterado nos dois lugares, o programa pergunta qual versão manter.</p>
      <div class="storage-actions"><button class="primary-btn" id="nuvem-ligar">Ligar a sincronização</button></div>`;
    box.querySelector('#nuvem-ligar').addEventListener('click', nuvemAbrirLigar);
    return;
  }
  const pend = Object.keys(nuvemEst.conflitos || {}).length;
  const cor = nuvemStatus.estado === 'erro' ? 'g-alert-red' : (nuvemStatus.estado === 'offline' || nuvemStatus.estado === 'pendente') ? 'g-alert-amber' : 'g-alert-ok';
  box.innerHTML = `<div class="g-alert ${cor}" id="nuvem-status">${nuvemEsc(nuvemStatus.estado === 'sincronizando' ? 'Sincronizando…' : (nuvemStatus.msg || 'Sincronização ligada.'))}</div>
    <div class="price-line"><span>Última sincronização</span><span>${nuvemEst.ultimoSync ? nuvemEsc(nuvemQuando(nuvemEst.ultimoSync)) : 'ainda não'}</span></div>
    <div class="price-line"><span>Este computador</span><span>${nuvemEsc((localCfg.nuvem && localCfg.nuvem.pc) || '—')}</span></div>
    ${pend ? `<div class="storage-actions"><button class="primary-btn small" id="nuvem-resolver">Resolver ${pend} item(ns) alterado(s) nos dois lugares</button></div>` : ''}
    <div class="storage-actions">
      <button class="ghost-btn small" id="nuvem-agora">Sincronizar agora</button>
      <button class="ghost-btn small" id="nuvem-desligar">Desligar neste computador</button>
      <button class="ghost-btn small danger" id="nuvem-apagar">Apagar a cópia da nuvem…</button>
    </div>
    <p class="hint">Dados e fotos vão criptografados. Para usar em outro computador, ligue a sincronização lá com a <strong>mesma senha</strong>. Esqueceu a senha? Não há como recuperar a cópia da nuvem: apague-a e ligue de novo (seus dados deste computador continuam aqui).</p>`;
  box.querySelector('#nuvem-agora').addEventListener('click', async () => { const r = await nuvemCiclo({ manual: true }); if (r && r.ok && !r.pendentes) avisoToast(`Sincronizado: ${r.enviados} enviado(s), ${r.recebidos} recebido(s).`, 'ok'); });
  box.querySelector('#nuvem-desligar').addEventListener('click', async () => {
    if (!(await kmConfirm('Desligar a sincronização neste computador?\n\nSeus dados aqui continuam como estão, e a cópia da nuvem não é apagada. Para voltar, é só ligar de novo com a mesma senha.'))) return;
    await nuvemDesligarLocal(); nuvemRenderCartao();
  });
  box.querySelector('#nuvem-apagar').addEventListener('click', nuvemAbrirApagar);
  const rs = box.querySelector('#nuvem-resolver'); if (rs) rs.addEventListener('click', () => nuvemCiclo({ manual: true, perguntar: true }));
}

function nuvemAbrirLigar() {
  if (!guardaEdicao()) return;
  if (!guardaRecurso('nuvem')) return;
  const m = gModal('Ligar a sincronização', 560);
  m.ov.style.zIndex = '260';
  m.body.innerHTML = `
    <p class="guia-intro">Escolha uma <strong>senha de sincronização</strong>. Ela criptografa seus dados neste computador antes de enviá-los. Você vai digitá-la de novo em cada computador que ligar.</p>
    <div class="g-alert g-alert-amber">${marcaIcone('aviso')}Anote a senha. <strong>Se você esquecer, ninguém consegue recuperar a cópia da nuvem</strong> (nem nós). Ela não é a senha da sua licença.</div>
    <div class="field-grid">
      <div class="field-row"><label for="nv-senha">Senha de sincronização</label><input type="password" id="nv-senha" autocomplete="new-password" /></div>
      <div class="field-row" id="nv-linha-senha2"><label for="nv-senha2">Repita a senha (só na primeira vez)</label><input type="password" id="nv-senha2" autocomplete="new-password" /></div>
      <div class="field-row"><label for="nv-pc">Nome deste computador (aparece quando há diferença entre versões)</label><input type="text" id="nv-pc" value="${escapeAttr((typeof licencaNomeParaServidor === 'function' && _licIdMaq) ? _licIdMaq.nome : '')}" maxlength="40" /></div>
    </div>
    <div class="field-row checkbox-row" id="nv-linha-modo" hidden><label><input type="checkbox" id="nv-modo" /> <span>Esta cópia da nuvem já tem dados: <strong>em caso de diferença, preferir os da nuvem</strong> (sem esta opção, o programa pergunta item por item)</span></label></div>
    <div id="nv-erro" class="obj-erro" hidden></div>`;
  m.footer.innerHTML = '';
  gBotao(m.footer, 'Cancelar', 'ghost-btn', () => m.fechar());
  const q = (id) => m.body.querySelector('#' + id);
  const ok = gBotao(m.footer, 'Ligar', 'primary-btn', async () => {
    const senha = q('nv-senha').value; const erro = (t) => { q('nv-erro').hidden = !t; q('nv-erro').textContent = t || ''; };
    erro('');
    if (senha.length < 8) { erro('Use uma senha de pelo menos 8 caracteres.'); return; }
    ok.disabled = true; ok.textContent = 'Conferindo…';
    try {
      const c = await nuvemConferirSenha(senha);
      if (!c.existe && senha !== q('nv-senha2').value) { erro('As duas senhas não são iguais.'); return; }
      const vazio = nuvemLocalVazio();   // aparelho novo (sem dados): a nuvem manda, não há o que decidir
      if (c.existe && c.documentos && !vazio && !q('nv-linha-modo').dataset.visto) {
        q('nv-linha-modo').hidden = false; q('nv-linha-modo').dataset.visto = '1'; q('nv-linha-senha2').hidden = true;
        erro(`Senha conferida. A nuvem já tem ${c.documentos} itens: escolha a opção abaixo, se quiser, e clique em Ligar de novo.`);
        return;
      }
      if (typeof backupAgora === 'function') { try { await backupAgora('manual'); } catch (e) { /* backup é só uma garantia a mais */ } }
      ok.textContent = 'Sincronizando…';
      await nuvemLigar(senha, (q('nv-modo').checked || (vazio && c.existe)) ? 'nuvem' : '', q('nv-pc').value.trim());
      m.fechar();
      nuvemIniciarTimers();
      nuvemMostrar('sincronizando', '');
      const r = await nuvemCiclo({ manual: true });
      if (r && r.ok && vazio && !nuvemLocalVazio() && state.onboarding && !state.onboarding.concluido && typeof fecharOnboarding === 'function') fecharOnboarding(true);   // veio tudo da nuvem: não refaz a configuração inicial
      if (r && r.ok) avisoToast(r.pendentes ? 'Sincronização ligada. Há itens para você decidir.' : `Sincronização ligada: ${r.enviados} enviado(s), ${r.recebidos} recebido(s).`, 'ok');
      else if (r && !r.ok) avisoToast('Sincronização ligada, mas o primeiro envio falhou: ' + (r.erro || 'tente de novo'), 'aviso');
    } catch (e) {
      erro(e.codigo === 'rede' ? 'Sem internet no momento. Tente de novo.' : (e.codigo === 'requer_premium' ? 'Seu plano atual não inclui a nuvem (Premium).' : e.message));
    } finally { ok.disabled = false; if (ok.isConnected) ok.textContent = 'Ligar'; }
  });
  nuvemApi('/v1/sync/conta', {}).then((c) => { if (c.existe && q('nv-linha-senha2')) q('nv-linha-senha2').hidden = true; }).catch(() => { /* a checagem real acontece ao clicar */ });
}

function nuvemAbrirApagar() {
  const m = gModal('Apagar a cópia da nuvem', 520);
  m.ov.style.zIndex = '260';
  m.body.innerHTML = `<div class="g-alert g-alert-red">${marcaIcone('aviso')}Isto apaga <strong>todos os dados e fotos que estão na nuvem</strong> (não os do seu computador) e desliga a sincronização aqui. Outros computadores ligados vão avisar que a nuvem foi apagada.</div>
    <div class="field-row"><label for="nv-apagar">Digite APAGAR para confirmar</label><input type="text" id="nv-apagar" autocomplete="off" /></div><div id="nv-erro2" class="obj-erro" hidden></div>`;
  m.footer.innerHTML = '';
  gBotao(m.footer, 'Cancelar', 'ghost-btn', () => m.fechar());
  const b = gBotao(m.footer, 'Apagar a nuvem', 'primary-btn', async () => {
    if (m.body.querySelector('#nv-apagar').value.trim() !== 'APAGAR') { const e = m.body.querySelector('#nv-erro2'); e.hidden = false; e.textContent = 'Digite APAGAR (em maiúsculas) para confirmar.'; return; }
    b.disabled = true;
    try { await nuvemApi('/v1/sync/apagar', { confirmar: 'APAGAR' }); await nuvemDesligarLocal(); m.fechar(); nuvemRenderCartao(); avisoToast('A cópia da nuvem foi apagada.', 'ok'); }
    catch (e) { const el = m.body.querySelector('#nv-erro2'); el.hidden = false; el.textContent = e.message; b.disabled = false; }
  });
}

// ---------------------------------------------------------------- início
function nuvemIniciarTimers() {
  clearInterval(nuvemIntervalo);
  nuvemIntervalo = setInterval(() => { if (!document.hidden) nuvemCiclo({}); }, NUVEM_INTERVALO_MS);
}
async function nuvemIniciar() {
  // cartão em Configurações + indicador no menu (criados uma vez)
  const sobre = document.getElementById('cfg-sobre');
  if (sobre && !document.getElementById('cfg-nuvem')) {
    const sec = document.createElement('section'); sec.className = 'card wide'; sec.id = 'cfg-nuvem';
    sec.innerHTML = '<h2>Sincronização na nuvem <span class="selo-premium">Premium</span></h2><div id="nuvem-conteudo"></div>';
    sobre.parentNode.insertBefore(sec, sobre);
    const web = document.createElement('section'); web.className = 'card wide'; web.id = 'cfg-acesso-web';
    web.innerHTML = '<h2>Use em qualquer aparelho <span class="selo-premium">Premium</span></h2><div id="acesso-web-conteudo"></div>';
    sec.parentNode.insertBefore(web, sec);
    const chip = document.querySelector('.g-chip[data-goto="cfg-sobre"]');
    if (chip) { const w = chip.cloneNode(true); w.dataset.goto = 'cfg-acesso-web'; w.textContent = 'Celular e web'; chip.parentNode.insertBefore(w, chip); const c = chip.cloneNode(true); c.dataset.goto = 'cfg-nuvem'; c.textContent = 'Nuvem'; chip.parentNode.insertBefore(c, chip); }
  }
  const ind0 = document.getElementById('save-indicator');
  if (ind0 && !document.getElementById('nuvem-indicador')) {
    const s = document.createElement('div'); s.id = 'nuvem-indicador'; s.className = 'nuvem-indicador'; s.hidden = true;
    s.addEventListener('click', () => { if (Object.keys((nuvemEst && nuvemEst.conflitos) || {}).length) nuvemCiclo({ manual: true, perguntar: true }); else irParaView('config'); });
    ind0.parentNode.insertBefore(s, ind0.nextSibling);
  }
  if (localCfg.nuvem && localCfg.nuvem.chave) {
    nuvemEst = await nuvemLerEstado();
    if (!nuvemEst) nuvemEst = nuvemEstadoNovo();
    nuvemIniciarTimers();
    window.addEventListener('focus', () => nuvemCiclo({}));
    nuvemMostrar('sincronizando', '');
    nuvemCiclo({ perguntar: true });
  } else nuvemRenderCartao();
}
