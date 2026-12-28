// ============================================================
// Licença (ativação ONLINE com limite de computadores por chave).
//
//  - licenca-config.js : endereço do servidor + chave PÚBLICA do servidor (único arquivo que o dono edita)
//  - licenca-core.js   : funções puras (token, SHA-256, chave, relógio)
//  - este arquivo      : telas, rede (fetch), guarda local e renovação
//
// Planos (servidor v2): o token traz `nivel` (demo | basico | premium; sem nivel = premium). planoAtual() (abaixo) é a função central que o resto
// do programa consulta (permissoes.js, planos.js, PDF). Teste grátis: POST /v1/demo (nome + e-mail). Vencido/cancelado/Demo vencido = SOMENTE LEITURA
// (o programa abre, mostra e exporta tudo, mas não cria nem edita; nada é apagado).
//
// Fluxo: o aluno cola a chave → /v1/ativar → o servidor devolve um TOKEN assinado preso a este computador
// (validade de 14 dias). Ao abrir e a cada 24 h o programa chama /v1/renovar. Sem internet, o token vale até
// `validoAte`; depois disso o programa pede conexão (os dados do aluno NUNCA são apagados).
// Relógio: a cada abertura o programa confere  agora ≥ max(data de emissão do token, última "marca de uso") − 2 h.  As marcas ficam em
// 5 lugares (config-local.json, Neutralino.storage, uso.dat, localStorage, pasta de dados); sem nenhuma marca válida exige internet.
// ============================================================

const LIC_TIMEOUT_MS = 8000;
const LIC_RENOVAR_MS = 24 * 3600 * 1000;      // renovação enquanto o programa fica aberto
const LIC_REPETIR_MS = 15 * 60 * 1000;        // se a última tentativa falhou, tenta de novo a cada 15 min
const LIC_CMD_TIMEOUT_MS = 4000;              // cada comando de leitura do GUID do Windows
const LIC_ESPERA_ABERTURA_MS = 2500;          // na abertura, espera a renovação no máximo isto; depois abre o programa e segue em segundo plano
const LIC_MARCA_INTERVALO_MS = 5 * 60 * 1000; // grava a "marca de uso" no máximo a cada 5 min
const LIC_CHAVE_USO = 'kmada_uso';              // Neutralino.storage / localStorage
const LIC_MSG_ASSINATURA = 'A resposta do servidor de licenças não passou na conferência de segurança (assinatura inválida). Se você é usuário: atualize o programa ou fale com o suporte. Se você é o dono do programa: a chave pública gravada neste programa (licenca-config.js) não é a do seu servidor — rode "npm run verificar" na pasta do servidor, corrija e recompile.';
const LIC_COMANDOS_GUID = [
  'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
  'powershell -NoProfile -NonInteractive -Command "(Get-ItemProperty -Path \'HKLM:\\SOFTWARE\\Microsoft\\Cryptography\' -Name MachineGuid).MachineGuid"',
  'wmic csproduct get uuid',
];

let _licenca = null;           // { ok, carga, chave, validoAteMs, diasParaConectar, diasLicenca }
let _licIdMaq = null;          // { hash, nome, fraco }
let _licOnOk = null;
let _licModo = 'ativar';
let _licSemConexao = false;
let _licUltimaTentativa = 0;
let _licUltimaRenovOk = 0;
let _licRenovando = null;
let _licOcupado = false;
let _licUltimoUso = null;      // ms — maior "marca de uso" válida encontrada/gravada
let _licSemMarcas = false;     // true = nenhuma marca válida em nenhum lugar
let _licLeitura = null;        // somente leitura SEM token (revogada/expirada confirmada pelo servidor): { codigo, mensagem, nivel, plano, nome, tipo, fim }
let _licCliqueAssinar = 0;     // quando o usuário clicou em "Assinar": ao voltar para o programa, confere o plano de novo
let _licDemoAtivo = false;     // a tela está no modo "Testar grátis"
const LIC_CODIGOS_LEITURA = ['revogada', 'expirada'];   // negações assinadas que levam a SOMENTE LEITURA (as outras bloqueiam e pedem a chave)

const licencaSleep = (ms) => new Promise((r) => setTimeout(r, ms));

function licencaAtual() { return _licenca; }
function licencaEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function licencaTelaAberta() { return !document.getElementById('licenca-tela').hidden; }

// Texto de contato configurável em produto.js (PRODUTO.suporte); sem ele, um texto genérico.
function licencaSuporteTexto() {
  const s = (typeof PRODUTO !== 'undefined' && PRODUTO.suporte) ? String(PRODUTO.suporte).trim()
    : ((typeof PLANOS_CONFIG !== 'undefined' && PLANOS_CONFIG.suporteEmail) ? String(PLANOS_CONFIG.suporteEmail).trim() : '');
  return s ? 'Suporte: ' + s : 'Dúvidas? Fale com o suporte do Kmada (o mesmo contato de onde veio a sua chave de licença).';
}

// ---------------------------------------------------------------- identificador do computador
function licencaComTimeout(promessa, ms) {
  return Promise.race([promessa, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo')), ms))]);
}
async function licencaLerGuid(rodadas) {
  if (typeof Neutralino === 'undefined' || !Neutralino.os || !Neutralino.os.execCommand) return null;
  for (let tentativa = 0; tentativa < (rodadas || 1); tentativa++) {
    for (const cmd of LIC_COMANDOS_GUID) {
      try {
        const r = await licencaComTimeout(Neutralino.os.execCommand(cmd), LIC_CMD_TIMEOUT_MS);
        const g = LicencaCore.extrairGuid(r && r.stdOut);
        if (g) return g;
      } catch (e) { /* tenta o próximo comando */ }
    }
  }
  return null;
}
// Hash SHA-256 (sal + GUID do Windows). O GUID cru nunca sai do computador. Se o Windows não entregar o GUID,
// usa um número aleatório guardado em config-local.json ("id fraco": quem copiar essa pasta copia a identidade).
async function licencaIdMaquina(refazer) {
  if (_licIdMaq && !refazer) return _licIdMaq;
  let nome = 'Computador';
  try { const n = await Neutralino.os.getEnv('COMPUTERNAME'); if (n && String(n).trim()) nome = String(n).trim().slice(0, 50); } catch (e) { /* mantém */ }
  const guid = await licencaLerGuid(refazer ? 2 : 1);      // abertura: 1 rodada (rápido); "Tentar de novo": 2 rodadas
  const hashFraco = () => LicencaCore.sha256Hex(`${LICENCA_SAL}|fraco|${localCfg.idMaquinaFraco}`);
  if (guid) {
    const hashGuid = LicencaCore.idMaquinaDe(guid, LICENCA_SAL);
    // Se este computador foi ativado com o id "fraco" (o Windows não entregou o GUID naquela hora), continua com ele: trocar de
    // identidade agora ocuparia uma segunda vaga e o mesmo computador apareceria duas vezes na lista.
    const tk = (localCfg.licenca || {}).token;
    if (tk && /^[0-9a-f]{32}$/.test(localCfg.idMaquinaFraco || '')) {
      const v = LicencaCore.verificarToken(tk, { nacl: window.nacl, chavePublica: LICENCA_SERVIDOR_PUBKEY });
      if (v.ok && v.carga.idMaquina === hashFraco() && v.carga.idMaquina !== hashGuid) { _licIdMaq = { hash: hashFraco(), nome, fraco: true }; return _licIdMaq; }
    }
    _licIdMaq = { hash: hashGuid, nome, fraco: false }; return _licIdMaq;
  }
  if (!/^[0-9a-f]{32}$/.test(localCfg.idMaquinaFraco || '')) {
    const b = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
    localCfg.idMaquinaFraco = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    await salvarLocalCfg();
  }
  _licIdMaq = { hash: hashFraco(), nome, fraco: true };
  return _licIdMaq;
}
// No app web (navegador/celular) não existe identificador do Windows: o id próprio do aparelho é o normal, não um defeito.
const licencaEmNavegador = () => document.documentElement.classList.contains('web-mode');
const licencaNomeParaServidor = (id) => (id.nome + (id.fraco && !licencaEmNavegador() ? ' (id fraco)' : '')).slice(0, 60);

// ---------------------------------------------------------------- rede
async function licencaApi(caminho, corpo, ms) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = setTimeout(() => { if (ctl) ctl.abort(); }, ms || LIC_TIMEOUT_MS);
  try {
    const r = await fetch(LICENCA_SERVIDOR_URL + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    return { rede: false, status: r.status, j: j || {}, json: !!j };
  } catch (e) { return { rede: true, status: 0, j: {}, json: false }; } finally { clearTimeout(t); }
}
// Falha "suave": sem rede, servidor fora do ar, limite de requisições ou resposta que não é do nosso servidor.
const licencaFalhaSuave = (r) => r.rede || r.status >= 500 || !r.json || (r.status === 429) || !(r.j.ok || r.j.codigo);
function licencaNonce() {
  const b = new Uint8Array(16);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
  return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
}
function licencaCorpo(chave, id, extra) {
  return Object.assign({ chave, idMaquina: id.hash, nomeMaquina: licencaNomeParaServidor(id), versaoApp: String((typeof PRODUTO !== 'undefined' && PRODUTO.versao) || '') }, extra || {});
}

// ---------------------------------------------------------------- guarda local / avaliação
function licencaAvaliarGuardada(id) {
  const cfg = localCfg.licenca || {};
  if (!cfg.token) return { ok: false, codigo: 'sem_token', mensagem: '' };
  const av = LicencaCore.avaliarToken(cfg.token, { nacl: window.nacl, chavePublica: LICENCA_SERVIDOR_PUBKEY, idMaquina: id.hash, agora: Date.now(), ultimoUso: _licUltimoUso, semMarcas: _licSemMarcas });
  if (av.ok) av.chave = cfg.chave;
  return av;
}

// ---- marcas de uso: o "último momento em que o programa foi usado" fica em VÁRIOS lugares (cada um com selo, amarrado a este PC).
// Apagar só o config-local.json não adianta: a maior marca válida entre os lugares vale, e os lugares apagados são regravados.
function licencaPastaMarca() {
  const custom = localCfg.pastaDados && String(localCfg.pastaDados).trim();
  const pasta = (typeof dataFolderPath !== 'undefined' && dataFolderPath) ? dataFolderPath : (custom || (localDir ? localDir + '/dados' : null));
  return pasta ? String(pasta).replace(/[\\/]+$/, '') + '/.kmada-uso' : null;
}
async function licencaLerMarcas(id) {
  const fontes = [localCfg.ultimoUso];
  try { fontes.push(await Neutralino.storage.getData(LIC_CHAVE_USO)); } catch (e) { fontes.push(null); }
  try { fontes.push(await Neutralino.filesystem.readFile(localDir + '/uso.dat')); } catch (e) { fontes.push(null); }
  try { fontes.push(localStorage.getItem(LIC_CHAVE_USO)); } catch (e) { fontes.push(null); }
  const pm = licencaPastaMarca();
  if (pm) { try { fontes.push(await Neutralino.filesystem.readFile(pm)); } catch (e) { fontes.push(null); } }
  let max = null, validas = 0;
  for (const f of fontes) {
    const ms = LicencaCore.lerMarca(f, LICENCA_SAL, id.hash);
    if (ms != null) { validas++; if (max == null || ms > max) max = ms; }
  }
  _licUltimoUso = max; _licSemMarcas = validas === 0;
  if (max != null && validas < fontes.length) await licencaGravarMarcas(max, id);   // restaura o que foi apagado/adulterado
}
async function licencaGravarMarcas(ms, id) {
  id = id || _licIdMaq; if (!id) return;
  const m = LicencaCore.codificarMarca(ms, LICENCA_SAL, id.hash);
  localCfg.ultimoUso = m;
  await salvarLocalCfg();
  try { await Neutralino.storage.setData(LIC_CHAVE_USO, m); } catch (e) { /* um lugar a menos */ }
  try { await Neutralino.filesystem.writeFile(localDir + '/uso.dat', m); } catch (e) { /* idem */ }
  try { localStorage.setItem(LIC_CHAVE_USO, m); } catch (e) { /* idem */ }
  if (typeof dataFolderPath !== 'undefined' && dataFolderPath) { try { await Neutralino.filesystem.writeFile(dataFolderPath.replace(/[\\/]+$/, '') + '/.kmada-uso', m); } catch (e) { /* idem */ } }
  _licUltimoUso = ms; _licSemMarcas = false;
}
// Chamado pelo app.js quando a pasta de dados já é conhecida: grava ali também a marca atual (sem avançar o tempo).
async function licencaMarcasPastaDados() {
  if (_licUltimoUso == null || !_licIdMaq || typeof dataFolderPath === 'undefined' || !dataFolderPath) return;
  try { await Neutralino.filesystem.writeFile(dataFolderPath.replace(/[\\/]+$/, '') + '/.kmada-uso', LicencaCore.codificarMarca(_licUltimoUso, LICENCA_SAL, _licIdMaq.hash)); } catch (e) { /* idem */ }
}
async function licencaMarcarUso(forcar) {
  const agora = Date.now();
  if (_licUltimoUso != null && agora <= _licUltimoUso) return;                                   // relógio atrás (dentro da tolerância): não rebaixa
  if (!forcar && _licUltimoUso != null && agora < _licUltimoUso + LIC_MARCA_INTERVALO_MS) return;
  await licencaGravarMarcas(agora);
}

// Guarda a resposta do servidor (ativar/renovar). Retorna { ok:true } ou { ok:false, codigo, mensagem }.
async function licencaAplicarOk(j, chave, id) {
  const agora = Date.now();
  const sv = Date.parse(j.serverTime);
  if (!isNaN(sv) && (agora - sv > LicencaCore.TOLERANCIA_RELOGIO || sv - agora > LicencaCore.TOLERANCIA_ULTIMO_USO)) {
    return { ok: false, codigo: 'relogio', mensagem: `A data do seu computador (${LicencaCore.dataHoraBR(agora)}) é diferente da data do servidor (${LicencaCore.dataHoraBR(sv)}). Corrija a data e a hora do Windows e tente de novo.` };
  }
  const av = LicencaCore.avaliarToken(j.token, { nacl: window.nacl, chavePublica: LICENCA_SERVIDOR_PUBKEY, idMaquina: id.hash, agora, ultimoUso: null });
  if (!av.ok) {
    return { ok: false, codigo: 'resposta_invalida', mensagem: LIC_MSG_ASSINATURA };
  }
  // Sempre grava a chave que o servidor devolve (contrato 5.4): se ela mudou (chaveAlterada), a nova é a que vale daqui para frente.
  const norm = typeof j.chave === 'string' ? LicencaCore.normalizarChave(j.chave) : null;
  const chaveAntes = chave;
  if (norm) chave = LicencaCore.formatarChave(norm);
  const chaveAlterada = j.chaveAlterada === true && chave !== chaveAntes;
  const maquinas = (j.maquinas || []).map((m) => ({ idMaquina: m.idMaquina, nomeMaquina: m.nomeMaquina, ativadaEm: m.ativadaEm, ultimoUso: m.ultimoUso }));
  const eu = maquinas.find((m) => m.idMaquina === id.hash);
  localCfg.licenca = {
    chave, token: j.token, ativadaEm: (eu && eu.ativadaEm) || (localCfg.licenca && localCfg.licenca.ativadaEm) || new Date().toISOString(),
    info: { maquinas, maxMaquinas: j.maxMaquinas || 2, liberacoesRestantes: j.liberacoesRestantes, atualizadoEm: new Date().toISOString() },
  };
  await licencaGravarMarcas(isNaN(sv) ? agora : sv, id);       // o servidor confirmou o relógio: regrava TODAS as marcas (e salva o config)
  av.chave = chave; _licenca = av; _licLeitura = null;
  if (av.nivel !== 'demo' && !av.vencido && !av.nivelVencido) _licCliqueAssinar = 0;     // já assinou: não precisa mais conferir ao voltar para o app
  _licSemConexao = false; _licUltimaRenovOk = Date.now();
  return { ok: true, chaveAlterada, chave };
}

// Servidor negou de forma definitiva: apaga o token (mas NUNCA os dados do aluno) e lembra o motivo.
async function licencaDescartarToken(codigo, mensagem) {
  const cfg = localCfg.licenca || {};
  delete cfg.token; delete cfg.info; cfg.bloqueio = { codigo, mensagem: mensagem || '' }; localCfg.licenca = cfg;   // a chave digitada é mantida (aparece de volta na tela)
  _licenca = null;
  await salvarLocalCfg();
}

// Servidor confirmou (negação ASSINADA) que a licença está revogada/expirada: o programa continua abrindo, em SOMENTE LEITURA.
// O token é apagado (não vale mais), a chave e os dados do aluno ficam; o motivo é lembrado entre aberturas.
async function licencaEntrarLeitura(codigo, j, neg) {
  const cfg = localCfg.licenca || {};
  let antigo = _licenca && _licenca.carga;
  if (!antigo && cfg.token) { const v = LicencaCore.verificarToken(cfg.token, { nacl: window.nacl, chavePublica: LICENCA_SERVIDOR_PUBKEY }); if (v.ok) antigo = v.carga; }
  antigo = antigo || {};
  const nivel = LicencaCore.nivelDe((neg && neg.nivel) || (j && j.nivel) || antigo.nivel);
  const fim = neg && neg.fim !== undefined ? neg.fim : ((j && j.validade) || antigo.fimLicenca || null);
  const b = { codigo, mensagem: (j && j.mensagem) || '', nivel, fim, plano: antigo.plano || '', nome: antigo.nome || '', tipo: antigo.tipo || '', em: new Date().toISOString() };
  delete cfg.token; delete cfg.info; cfg.bloqueio = b; localCfg.licenca = cfg;
  _licenca = null; _licLeitura = b;
  await salvarLocalCfg();
}

// ---------------------------------------------------------------- renovar
async function licencaRenovar() {
  if (_licRenovando) return _licRenovando;
  _licRenovando = (async () => {
    const cfg = localCfg.licenca;
    if (!cfg || !cfg.chave) return { ok: false, codigo: 'sem_licenca', mensagem: '' };
    const id = await licencaIdMaquina();
    const nonce = licencaNonce();
    const r = await licencaApi('/v1/renovar', licencaCorpo(cfg.chave, id, { nonce }));
    _licUltimaTentativa = Date.now();
    if (licencaFalhaSuave(r)) { _licSemConexao = true; return { ok: false, codigo: 'sem_conexao', mensagem: licencaMsgFalhaSuave(r) }; }
    if (r.j.ok && r.j.token) {
      const a = await licencaAplicarOk(r.j, cfg.chave, id);
      if (!a.ok && a.codigo === 'relogio') return Object.assign({ bloqueio: false }, a);
      if (!a.ok) { _licSemConexao = true; return a; }
      return { ok: true, chaveAlterada: a.chaveAlterada, chave: a.chave };
    }
    const c = r.j.codigo;
    if (['revogada', 'expirada', 'chave_invalida', 'maquina_nao_registrada'].includes(c)) {
      // Só tranca o aluno com negação ASSINADA pelo servidor (com o nonce deste pedido). Portal de Wi-Fi, proxy ou servidor
      // falso que respondam "revogada" não valem: tratado como falha de conexão (o programa continua com o token guardado).
      const neg = LicencaCore.verificarNegacao(r.j.negacao, { nacl: window.nacl, chavePublica: LICENCA_SERVIDOR_PUBKEY, nonce, idMaquina: id.hash, codigo: c });
      if (neg.ok) {
        if (LIC_CODIGOS_LEITURA.includes(c)) {       // revogada/expirada: o programa abre em somente leitura (não trava)
          await licencaEntrarLeitura(c, r.j, neg.carga);
          return { ok: false, codigo: c, mensagem: r.j.mensagem, leitura: true };
        }
        await licencaDescartarToken(c, r.j.mensagem);
        return { ok: false, codigo: c, mensagem: r.j.mensagem, bloqueio: true };
      }
      _licSemConexao = true;
      return { ok: false, codigo: 'sem_conexao', mensagem: 'O servidor respondeu, mas a resposta não pôde ser conferida (sem a assinatura do servidor de licenças). Isso acontece com portais de login de Wi-Fi ou internet com filtro. Tente de novo em outra rede; se continuar, fale com o suporte.' };
    }
    _licSemConexao = true;      // 400 (programa antigo), 429...: não tranca o aluno por isso
    return { ok: false, codigo: 'sem_conexao', mensagem: r.j.mensagem || licencaMsgFalhaSuave(r) };
  })();
  try { return await _licRenovando; } finally { _licRenovando = null; }
}

// ---------------------------------------------------------------- plano atual (função central)
// Estado do plano NESTE instante, calculado do token assinado (ou, sem token, da negação assinada guardada). Nunca do JSON "solto" do servidor.
//   { nivel: 'demo'|'basico'|'premium'|null, ativo, vencido, somenteLeitura, motivo: 'ativo'|'expirada'|'nivel_vencido'|'revogada'|'sem_licenca',
//     fim (ISO|null), diasRestantes (null = sem fim), plano (texto de exibição), nome, tipo, chave, marcaPdfObrigatoria }
function planoAtual(agora) {
  agora = agora != null ? agora : Date.now();
  const vazio = { nivel: null, ativo: false, vencido: false, somenteLeitura: true, motivo: 'sem_licenca', fim: null, diasRestantes: null, plano: '', nome: '', tipo: '', chave: '', mensagem: '' };
  let p = vazio;
  if (_licenca && _licenca.ok) {
    const e = LicencaCore.estadoPlano(_licenca.carga, agora);
    p = { nivel: e.nivel, ativo: !e.vencido, vencido: e.vencido, somenteLeitura: e.vencido, motivo: e.motivo, fim: e.fim, diasRestantes: e.diasRestantes,
      plano: e.plano, nome: e.nome, tipo: e.tipo, chave: _licenca.chave || ((localCfg.licenca || {}).chave) || '', mensagem: '' };
  } else if (_licLeitura) {
    const b = _licLeitura; const fimMs = b.fim ? Date.parse(b.fim) : null;
    p = { nivel: LicencaCore.nivelDe(b.nivel), ativo: false, vencido: true, somenteLeitura: true, motivo: b.codigo === 'revogada' ? 'revogada' : 'expirada',
      fim: fimMs != null && !isNaN(fimMs) ? b.fim : null, diasRestantes: 0, plano: b.plano || '', nome: b.nome || '', tipo: b.tipo || '', chave: (localCfg.licenca || {}).chave || '', mensagem: b.mensagem || '' };
  }
  p.marcaPdfObrigatoria = p.nivel !== 'premium' || p.vencido || p.motivo === 'sem_licenca';
  return p;
}

// "Já assinei / Já renovei / Atualizar": pergunta ao servidor e aplica o plano novo (upgrade sem trocar a chave). Retorna o resultado da renovação.
async function licencaAtualizarPlano() {
  const rr = await licencaRenovar();
  licencaTratarRenovacao(rr, { silencioso: true });
  return rr;
}
// O usuário clicou em "Assinar": quando ele voltar para o programa (foco da janela), conferimos o plano de novo, uma vez a cada 20 s, por até 2 horas.
function licencaMarcarCliqueAssinar() { _licCliqueAssinar = Date.now(); }

// ---------------------------------------------------------------- inicialização
function licencaFecharTela() { document.getElementById('licenca-tela').hidden = true; }
function licencaAposSucesso(info) {
  licencaFecharTela();
  const cb = _licOnOk; _licOnOk = null;
  if (cb) cb(_licenca);
  if (typeof renderSobre === 'function') renderSobre();
  if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); else if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca();
  if (info && info.chaveAlterada) avisoToast(`Sua licença foi atualizada. A chave que vale daqui para frente é ${info.chave} (também enviada para o seu e-mail). Guarde-a.`, 'ok');
  else if (info && info.demo) { const p = planoAtual(); avisoToast(`Teste grátis iniciado${p.fim ? ', válido até ' + LicencaCore.dataBRBrasilia(p.fim) : ''}. Enviamos a sua chave para o e-mail informado.`, 'ok'); }
}

// O que fazer com o resultado de uma renovação que chegou DEPOIS de o programa já estar aberto (ou durante o uso).
function licencaTratarRenovacao(rr, opcoes) {
  if (rr.leitura) {
    if (typeof planoAtualizarUI === 'function') planoAtualizarUI();
    if (!(opcoes && opcoes.silencioso)) avisoBloqueioEdicao(planoMensagemLeitura(planoAtual(), true));
    return;
  }
  if (rr.bloqueio || rr.codigo === 'relogio') {
    const modo = rr.codigo === 'relogio' ? 'relogio' : (rr.codigo === 'maquina_nao_registrada' ? 'ativar' : 'bloqueio');
    licencaAbrirTela({ modo, mensagem: rr.mensagem, prefill: (modo === 'ativar' || modo === 'bloqueio') ? ((localCfg.licenca || {}).chave || '') : '', onOk: () => { if (typeof renderSobre === 'function') renderSobre(); if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); } });
  } else if (rr.ok) {
    if (typeof planoAtualizarUI === 'function') planoAtualizarUI();
    if (rr.chaveAlterada && !(opcoes && opcoes.silencioso)) avisoToast(`Sua licença foi atualizada. A chave que vale daqui para frente é ${rr.chave}. Guarde-a.`, 'ok');
    else if (rr.chaveAlterada) avisoToast(`Sua chave mudou: agora é ${rr.chave}. Guarde-a (também enviada por e-mail).`, 'ok');
  }
  if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca();
}

// Resolve com a licença válida. Mostra a tela adequada (ativar / conectar / relógio / bloqueio) se não houver.
// Plano vencido, cancelado ou Demo vencido NÃO trava: o programa abre em somente leitura (resolve com null ou com o token vencido).
async function licencaGarantirAtiva() {
  licencaAbrirTela({ modo: 'verificando' });          // já na primeira imagem: "Verificando a sua licença…" (ler o GUID do Windows pode demorar)
  const id = await licencaIdMaquina();
  await licencaLerMarcas(id);
  let modo = 'ativar', mensagem = '', prefill = '';
  const cfg = localCfg.licenca;
  const eLeitura = (b) => b && LIC_CODIGOS_LEITURA.includes(b.codigo);
  if (cfg && cfg.chave) {
    const av0 = licencaAvaliarGuardada(id);
    let rr = null;
    const venceu = av0.ok && (av0.vencido || av0.nivelVencido);
    if (av0.ok && !venceu) {
      // Token bom: confere com o servidor, mas espera no máximo ~2,5 s; se demorar, abre o programa e termina a conferência em segundo plano.
      const p = licencaRenovar();
      const pronto = await Promise.race([p.then((r) => ({ r })), licencaSleep(LIC_ESPERA_ABERTURA_MS).then(() => null)]);
      if (pronto) rr = pronto.r;
      else {
        _licenca = av0; licencaFecharTela(); await licencaMarcarUso();
        p.then((r) => licencaTratarRenovacao(r));
        return av0;
      }
    } else if (venceu || av0.codigo === 'token_expirado' || av0.codigo === 'relogio' || av0.codigo === 'sem_marca') {
      rr = await licencaRenovar();            // aqui a conferência é obrigatória (pode ter renovado/pago): espera a resposta (no máximo 8 s)
    } else if (av0.codigo === 'sem_token' && eLeitura(cfg.bloqueio)) {
      // Já estava em somente leitura: confere se o usuário renovou, sem segurar a abertura por mais de ~2,5 s.
      const p = licencaRenovar();
      const pronto = await Promise.race([p.then((r) => ({ r })), licencaSleep(LIC_ESPERA_ABERTURA_MS).then(() => null)]);
      if (pronto) rr = pronto.r;
      else {
        _licLeitura = cfg.bloqueio; licencaFecharTela();
        p.then((r) => licencaTratarRenovacao(r, { silencioso: true }));
        return null;
      }
    }
    licencaFecharTela();
    const av = licencaAvaliarGuardada(id);
    if (av.ok) { _licenca = av; _licLeitura = null; await licencaMarcarUso(); return av; }     // inclui token vencido (somente leitura)
    const cfg2 = localCfg.licenca || {};
    if (rr && rr.codigo === 'relogio') { modo = 'relogio'; mensagem = rr.mensagem; }
    else if (rr && rr.bloqueio) {
      mensagem = rr.mensagem;
      if (rr.codigo === 'maquina_nao_registrada') { modo = 'ativar'; prefill = cfg.chave; } else { modo = 'bloqueio'; prefill = cfg.chave; }
    }
    else if (av.codigo === 'sem_token' && eLeitura(cfg2.bloqueio)) { _licLeitura = cfg2.bloqueio; return null; }
    else if (av.codigo === 'token_expirado' || av.codigo === 'sem_marca') { modo = 'conexao'; mensagem = av.mensagem; }
    else if (av.codigo === 'relogio') { modo = 'relogio'; mensagem = av.mensagem; }
    else if (av.codigo === 'sem_token' && cfg2.bloqueio) {
      mensagem = cfg2.bloqueio.mensagem || '';
      if (cfg2.bloqueio.codigo === 'maquina_nao_registrada') { modo = 'ativar'; prefill = cfg2.chave; } else { modo = 'bloqueio'; prefill = cfg2.chave; }
    }
    else if (av.codigo === 'outra_maquina' && id.fraco && !licencaEmNavegador()) { modo = 'conexao'; mensagem = 'Não foi possível identificar este computador agora (a leitura do identificador do Windows falhou). Feche e abra o programa de novo; se continuar, fale com o suporte.'; }
    else if (av.codigo === 'outra_maquina' || av.codigo === 'token_invalido' || av.codigo === 'semChave') mensagem = av.mensagem;
  }
  return new Promise((resolve) => { licencaAbrirTela({ modo, mensagem, prefill, onOk: (res) => resolve(res) }); });
}

// ---------------------------------------------------------------- tela
const licQ = (i) => document.getElementById(i);
function licencaMostrarMsg(texto, tipo) {
  const el = licQ('lic-msg');
  el.hidden = !texto; el.textContent = texto || ''; el.className = 'lic-msg ' + (tipo === 'ok' ? 'ok' : tipo === 'info' ? 'info' : 'erro');
}
const LIC_BOTOES = ['lic-ativar', 'lic-tentar', 'lic-relogio-btn', 'lic-demo-iniciar'];
function licencaOcupado(sim) {
  _licOcupado = !!sim;
  for (const i of LIC_BOTOES) licQ(i).disabled = !!sim;
  licQ('lic-op-chave').disabled = !!sim; licQ('lic-op-demo').disabled = !!sim;
  licQ('lic-ativar').textContent = sim && !_licDemoAtivo ? 'Aguarde…' : (_licCodigo === 'vinculo' ? 'Confirmar código' : 'Ativar');
  licQ('lic-demo-iniciar').textContent = sim && _licDemoAtivo ? 'Aguarde…' : (_licCodigo === 'demo' ? 'Confirmar código' : 'Começar teste grátis');
}

// ---- Confirmação do e-mail por código de 6 dígitos (servidor v2.2): teste grátis e chave de cortesia. O campo é criado aqui (sem mexer no index.html).
let _licCodigo = null;        // null | 'demo' | 'vinculo' — qual pedido está esperando o código
function licencaCodigoBox() {
  let b = licQ('lic-codigo-box'); if (b) return b;
  b = document.createElement('div'); b.id = 'lic-codigo-box'; b.className = 'lic-form'; b.hidden = true;
  const l = document.createElement('label'); l.className = 'lic-label'; l.setAttribute('for', 'lic-codigo'); l.textContent = 'Código de 6 dígitos (enviado para o seu e-mail)';
  const i = document.createElement('input'); i.type = 'text'; i.id = 'lic-codigo'; i.inputMode = 'numeric'; i.maxLength = 6; i.autocomplete = 'one-time-code'; i.placeholder = '000000'; i.spellcheck = false;
  i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); licencaMarcarCampo('lic-codigo', false); });
  i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (_licCodigo === 'vinculo') licencaTentarAtivar(); else licencaIniciarDemo(); } });
  b.appendChild(l); b.appendChild(i);
  licQ('lic-msg').parentNode.insertBefore(b, licQ('lic-msg'));
  return b;
}
function licencaTravarCampos(sim) { for (const id of ['lic-demo-nome', 'lic-demo-email', 'lic-vinc-nome', 'lic-vinc-email', 'lic-chave']) { const el = licQ(id); if (el) el.readOnly = !!sim; } }
function licencaCodigoFechar() {
  _licCodigo = null; licencaTravarCampos(false);
  const b = licQ('lic-codigo-box'); if (b) { b.hidden = true; licQ('lic-codigo').value = ''; licencaMarcarCampo('lic-codigo', false); }
  licQ('lic-ativar').textContent = 'Ativar'; licQ('lic-demo-iniciar').textContent = 'Começar teste grátis';
}
function licencaCodigoAbrir(tipo, mensagem) {
  _licCodigo = tipo; licencaTravarCampos(true);
  const b = licencaCodigoBox(); b.hidden = false; licQ('lic-codigo').value = '';
  licQ('lic-ativar').textContent = tipo === 'vinculo' ? 'Confirmar código' : 'Ativar'; licQ('lic-demo-iniciar').textContent = tipo === 'demo' ? 'Confirmar código' : 'Começar teste grátis';
  licencaMostrarMsg(mensagem || 'Enviamos um código de 6 dígitos para o seu e-mail. Digite-o abaixo. Não chegou? Confira a caixa de spam.', 'info');
  licencaExtras([
    { texto: 'Reenviar código', fn: () => { licQ('lic-codigo').value = ''; if (tipo === 'vinculo') licencaTentarAtivar(true); else licencaIniciarDemo(true); } },
    { texto: 'Mudar e-mail', fn: () => { licencaCodigoFechar(); licencaExtras([]); licencaMostrarMsg('', 'erro'); const alvo = licQ(tipo === 'vinculo' ? 'lic-vinc-email' : 'lic-demo-email'); if (alvo) alvo.focus(); } },
  ]);
  licQ('lic-codigo').focus();
}
// Lê o código digitado; devolve null (e avisa) se não tiver 6 dígitos.
function licencaLerCodigo() {
  const c = licQ('lic-codigo').value.replace(/\D/g, '');
  if (c.length !== 6) { licencaMarcarCampo('lic-codigo', true); licencaMostrarMsg('Digite os 6 dígitos do código que enviamos para o seu e-mail.', 'erro'); licQ('lic-codigo').focus(); return null; }
  return c;
}
// Resposta 400 codigo_invalido: mostra quantas tentativas restam.
function licencaMsgCodigoInvalido(j) {
  const n = Number(j && j.tentativasRestantes);
  licencaMarcarCampo('lic-codigo', true);
  return (n > 0 ? `Código incorreto. Você ainda tem ${n} ${n === 1 ? 'tentativa' : 'tentativas'}.` : 'Código inválido ou expirado. Use “Reenviar código” para receber um novo.');
}
function licencaExtras(botoes) {
  const box = licQ('lic-extra'); box.textContent = '';
  (botoes || []).forEach((b) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'ghost-btn small'; x.textContent = b.texto; x.addEventListener('click', b.fn); box.appendChild(x); });
  box.hidden = !(botoes && botoes.length);
}
function licencaEmailOk(e) { return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(String(e || '').trim()); }
function licencaMarcarCampo(id, ruim) { const el = licQ(id); if (!el) return; el.classList.toggle('campo-invalido', !!ruim); if (ruim) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }

// Alterna entre "Já tenho uma chave" e "Testar grátis por 7 dias" (as duas opções da primeira abertura).
function licencaEscolherOpcao(op, semFoco) {
  _licDemoAtivo = op === 'demo';
  licQ('lic-op-chave').setAttribute('aria-selected', String(!_licDemoAtivo)); licQ('lic-op-chave').classList.toggle('ativo', !_licDemoAtivo);
  licQ('lic-op-demo').setAttribute('aria-selected', String(_licDemoAtivo)); licQ('lic-op-demo').classList.toggle('ativo', _licDemoAtivo);
  licQ('lic-op-chave').tabIndex = _licDemoAtivo ? -1 : 0; licQ('lic-op-demo').tabIndex = _licDemoAtivo ? 0 : -1;
  const pedeChave = ['ativar', 'limite', 'bloqueio', 'trocar'].includes(_licModo);
  licQ('lic-entrada').hidden = !pedeChave || _licDemoAtivo;
  licQ('lic-demo').hidden = !(pedeChave && _licDemoAtivo);
  licQ('lic-ativar').hidden = !pedeChave || _licDemoAtivo;
  licQ('lic-demo-iniciar').hidden = !(pedeChave && _licDemoAtivo);
  licQ('lic-vinculo').hidden = true; _licVinculo = false; licencaCodigoFechar();
  licQ('lic-recuperar-box').hidden = true;
  licQ('lic-perdi').hidden = !pedeChave || _licDemoAtivo;
  licencaMostrarMsg('', 'erro'); licencaExtras([]);
  licQ('lic-rodape').textContent = _licDemoAtivo
    ? 'O teste grátis precisa de internet para começar. Seus dados ficam guardados neste computador. ' + licencaSuporteTexto()
    : 'A ativação precisa de internet. Cada chave vale para até 2 computadores. Seus dados ficam guardados neste computador. ' + licencaSuporteTexto();
  if (!semFoco) { const alvo = _licDemoAtivo ? licQ('lic-demo-nome') : licQ('lic-chave'); if (alvo) alvo.focus(); }
}
let _licVinculo = false;       // chave de resgate: o formulário de nome + e-mail está aberto

// modo: ativar | limite | conexao | relogio | bloqueio | verificando | trocar (ativar com "Cancelar", vindo do modo somente leitura/Sobre)
function licencaAbrirTela(o) {
  o = o || {};
  _licOnOk = o.onOk || _licOnOk;
  _licModo = o.modo || 'ativar';
  const m = _licModo;
  licQ('lic-chave').value = o.prefill || '';
  licQ('lic-maquinas').hidden = true; licQ('lic-maquinas').textContent = '';
  const pedeChave = m === 'ativar' || m === 'limite' || m === 'bloqueio' || m === 'trocar';
  const comOpcoes = m === 'ativar' && !o.prefill && !o.semDemo;       // as duas opções só na 1ª abertura (sem chave conhecida)
  licQ('lic-opcoes').hidden = !comOpcoes;
  licQ('lic-relogio-btn').hidden = m !== 'relogio';
  licQ('lic-tentar').hidden = !(m === 'conexao' || m === 'bloqueio');
  licQ('lic-cancelar').hidden = m !== 'trocar';
  licQ('lic-ativar').textContent = 'Ativar';
  for (const i of LIC_BOTOES) licQ(i).disabled = false;
  licQ('lic-op-chave').disabled = false; licQ('lic-op-demo').disabled = false;
  licQ('lic-demo-nome').value = ''; licQ('lic-demo-email').value = '';
  licencaMarcarCampo('lic-demo-nome', false); licencaMarcarCampo('lic-demo-email', false);
  licQ('lic-vinc-nome').value = ''; licQ('lic-vinc-email').value = ''; licencaCodigoFechar();
  const subs = {
    ativar: comOpcoes ? 'Como você quer começar?' : (o.mensagem ? 'Para continuar, ative o programa com a sua chave de licença.' : 'Ative o programa com a chave de licença que você recebeu por e-mail.'),
    trocar: 'Digite a nova chave de licença para ativar este computador.',
    limite: 'Esta chave já está em uso no número máximo de computadores.',
    conexao: 'Precisamos confirmar a sua licença pela internet.',
    relogio: 'Confira a data e a hora do computador.',
    bloqueio: 'Não foi possível liberar o programa.',
    verificando: 'Verificando a sua licença…',
  };
  licQ('lic-sub').textContent = subs[m] || subs.ativar;
  const L = typeof PLANOS_LIMITES_DEMO !== 'undefined' ? PLANOS_LIMITES_DEMO : { DIAS: 7, MAX_ORCAMENTOS: 1, MAX_PRODUTOS: 5 };
  const prod = (typeof PRODUTO !== 'undefined' && PRODUTO.nome) || 'Kmada';
  licQ('lic-op-demo').textContent = `Testar grátis por ${L.DIAS} dias`;
  licQ('lic-demo-txt').textContent = `Experimente por ${L.DIAS} dias, sem pagar: até ${L.MAX_ORCAMENTOS} orçamento e ${L.MAX_PRODUTOS} produtos, e o PDF sai com a marca ${prod}. Enviamos a sua chave de teste para o e-mail abaixo.`;
  licencaEscolherOpcao('chave', true);
  licencaMostrarMsg(o.mensagem || '', 'erro');           // depois de escolherOpcao (que limpa a mensagem)
  if (m === 'verificando') licQ('lic-rodape').textContent = '';
  licQ('licenca-tela').hidden = false;
  if (pedeChave) licQ('lic-chave').focus();
}

function licencaMostrarLimite(j) {
  _licModo = 'limite';
  licQ('lic-sub').textContent = 'Esta chave já está em uso no número máximo de computadores.';
  const box = licQ('lic-maquinas');
  box.textContent = '';
  const restantes = j.liberacoesRestantes;
  const titulo = document.createElement('div'); titulo.className = 'lic-maq-titulo';
  titulo.textContent = `Computadores com esta chave (${(j.maquinas || []).length} de ${j.maxMaquinas || 2}):`;
  box.appendChild(titulo);
  (j.maquinas || []).forEach((m) => {
    const linha = document.createElement('div'); linha.className = 'lic-maq';
    const t = document.createElement('div'); t.className = 'lic-maq-info';
    t.innerHTML = `<strong>${licencaEsc(m.nomeMaquina)}</strong><small>ativado em ${licencaEsc(LicencaCore.dataBR(m.ativadaEm))} · último uso ${licencaEsc(LicencaCore.dataBR(m.ultimoUso))}</small>`;
    const b = document.createElement('button'); b.className = 'ghost-btn small'; b.textContent = 'Liberar este computador';
    b.disabled = !(restantes > 0);
    b.addEventListener('click', () => licencaLiberarDaTela(m, restantes));
    linha.appendChild(t); linha.appendChild(b); box.appendChild(linha);
  });
  const rod = document.createElement('div'); rod.className = 'hint';
  rod.textContent = restantes > 0
    ? `Ao liberar um computador, ele deixa de funcionar até ser ativado de novo. Liberações restantes este ano: ${restantes}. Se o seu computador aparece duas vezes na lista (por exemplo, depois de reinstalar o Windows), libere o antigo.`
    : 'Você já usou todas as liberações deste ano. Fale com o suporte para liberar mais um computador.';
  box.appendChild(rod);
  box.hidden = false;
  licencaMostrarMsg(j.mensagem || 'Esta chave já está ativada no número máximo de computadores. Libere um deles para ativar este.', 'erro');
}

async function licencaLiberarDaTela(m, restantes) {
  if (_licOcupado) return;
  if (!(await kmConfirm(`Liberar o computador “${m.nomeMaquina}”?\n\nEle deixará de funcionar até ser ativado de novo. Isso usa 1 das suas ${restantes} liberações restantes deste ano.\n\nDepois deste computador será ativado.`))) return;
  const chave = LicencaCore.normalizarChave(licQ('lic-chave').value);
  const id = await licencaIdMaquina();
  licencaOcupado(true);
  const r = await licencaApi('/v1/liberar', licencaCorpo(LicencaCore.formatarChave(chave), id, { idMaquinaAlvo: m.idMaquina }));
  licencaOcupado(false);
  if (licencaFalhaSuave(r)) { licencaMostrarMsg(licencaMsgFalhaSuave(r), 'erro'); return; }
  if (!r.j.ok) { licencaMostrarMsg(r.j.mensagem || 'Não foi possível liberar o computador.', 'erro'); return; }
  licencaTentarAtivar();
}

// Entra no modo SOMENTE LEITURA a partir da tela de ativação (o servidor disse "expirada"/"revogada"/"demo vencido" e o usuário quer ver e exportar os dados dele).
// Com a chave conhecida, lembra o estado (na próxima abertura o programa confere de novo se ele renovou).
async function licencaVerSomenteLeitura(info) {
  const b = { codigo: info.codigo === 'revogada' ? 'revogada' : 'expirada', mensagem: info.mensagem || '', nivel: LicencaCore.nivelDe(info.nivel), fim: info.fim || null, plano: '', nome: '', tipo: '', em: new Date().toISOString() };
  _licLeitura = b; _licenca = null;
  if (info.chave) { const cfg = localCfg.licenca || {}; cfg.chave = info.chave; cfg.bloqueio = b; delete cfg.token; delete cfg.info; localCfg.licenca = cfg; await salvarLocalCfg(); }
  licencaFecharTela();
  const cb = _licOnOk; _licOnOk = null;
  if (cb) cb(null);
  if (typeof planoAtualizarUI === 'function') planoAtualizarUI();
}
function licencaBotoesFim(info) {   // botões "Assinar" (se houver link) e "Ver meus dados" para respostas de plano vencido
  const bs = [];
  if (typeof planoTemLink === 'function' && planoTemLink()) bs.push({ texto: info.nivel === 'demo' ? 'Assinar' : 'Renovar', fn: () => planoAssinar('licenca') });
  bs.push({ texto: 'Ver meus dados (somente leitura)', fn: () => licencaVerSomenteLeitura(info) });
  return bs;
}

// Mensagens em PT-BR para cada erro do contrato (servidor v2). Código desconhecido: mostra a mensagem do servidor e não trava.
function licencaMsgFalhaSuave(r) {
  if (r.rede) return 'Sem conexão com o servidor de licenças. Verifique a sua internet e tente de novo.';
  if (r.status === 429) {
    if (r.j && r.j.codigo === 'limite_diario' && r.j.mensagem) return r.j.mensagem;
    const seg = Number(r.j && r.j.aguardarSegundos);
    if (seg >= 7200) return 'Muitas tentativas por hoje. Tente de novo mais tarde ou amanhã, ou fale com o suporte.';
    const quando = seg > 0 ? ` Tente de novo em cerca de ${seg >= 120 ? Math.ceil(seg / 60) + ' minutos' : (seg >= 60 ? '1 minuto' : 'instantes')}.` : ' Aguarde alguns minutos e tente de novo.';
    return 'Muitas tentativas em pouco tempo.' + quando;
  }
  return 'O servidor de licenças não respondeu direito agora. Tente de novo em alguns minutos.';
}
function licencaTextoErro(j, status, padrao) {
  const c = j && j.codigo;
  // Mensagens do servidor já vêm em PT-BR (contrato 5.2): valem, exceto estas, que o aplicativo diz melhor (o servidor fala de telas que o app não tem).
  const propria = {
    requisicao_invalida: 'O servidor não entendeu o pedido. Confira os dados; se continuar, atualize o programa ou fale com o suporte.',
    ja_possui_licenca: 'Já existe uma licença para este e-mail ou computador, então o teste grátis não se aplica. Use a chave que enviamos por e-mail (se perdeu, clique em “Perdi minha chave”).',
  }[c];
  if (propria) return propria;
  if (j && j.mensagem) return j.mensagem;
  const reserva = {
    chave_invalida: status === 404 ? 'Esta chave não foi encontrada. Confira se copiou a chave inteira, exatamente como veio no e-mail (ela começa com KMD-).' : 'Esta chave não tem o formato correto. Copie a chave inteira, exatamente como veio no e-mail (ela começa com KMD-).',
    nome_invalido: 'Informe o seu nome (pelo menos 2 letras).',
    email_invalido: 'Informe um e-mail válido, por exemplo nome@exemplo.com.',
    maquina_nao_registrada: 'Este computador foi liberado desta chave. Digite a chave para ativá-lo de novo.',
    demo_indisponivel: 'O teste grátis não está disponível no momento. Tente de novo mais tarde, ou use uma chave.',
    nao_configurado: 'O servidor de licenças ainda não está pronto. Tente de novo mais tarde ou fale com o suporte.',
  }[c];
  return reserva || padrao || 'Não foi possível concluir. Tente de novo.';
}

// ---- chave de resgate (cortesia em lote): o servidor responde 422 requer_vinculo e o app pede nome e e-mail
function licencaMostrarVinculo(j) {
  _licVinculo = true;
  licQ('lic-vinculo').hidden = false;
  licencaMostrarMsg(j.mensagem || 'Esta é uma chave de cortesia e ainda não tem dono. Informe seu nome e seu e-mail para ativar.', 'info');
  licencaExtras([]);
  licQ('lic-vinc-nome').focus();
}

async function licencaTentarAtivar(reenviar) {
  if (_licOcupado) return;
  const norm = LicencaCore.normalizarChave(licQ('lic-chave').value);
  if (!norm) {
    const vazio = !licQ('lic-chave').value.trim();
    licencaMostrarMsg(vazio ? 'Cole a chave de licença no campo acima.' : 'Esta chave não tem o formato correto. Copie a chave inteira, exatamente como veio no e-mail (ela começa com KMD-).', 'erro');
    return;
  }
  const chave = LicencaCore.formatarChave(norm);
  licQ('lic-chave').value = chave;
  let extra = {};
  if (_licVinculo) {
    const nome = licQ('lic-vinc-nome').value.trim(), email = licQ('lic-vinc-email').value.trim();
    licencaMarcarCampo('lic-vinc-nome', nome.length < 2); licencaMarcarCampo('lic-vinc-email', !licencaEmailOk(email));
    if (nome.length < 2) { licencaMostrarMsg(licencaTextoErro({ codigo: 'nome_invalido' }), 'erro'); licQ('lic-vinc-nome').focus(); return; }
    if (!licencaEmailOk(email)) { licencaMostrarMsg(licencaTextoErro({ codigo: 'email_invalido' }), 'erro'); licQ('lic-vinc-email').focus(); return; }
    extra = { nome, email };
    if (_licCodigo === 'vinculo' && !reenviar) { const cod = licencaLerCodigo(); if (!cod) return; extra.codigo = cod; }
  }
  licencaOcupado(true); licencaMostrarMsg(extra.codigo ? 'Conferindo o código…' : 'Ativando…', 'ok'); licencaExtras([]);
  const id = await licencaIdMaquina();
  const r = await licencaApi('/v1/ativar', licencaCorpo(chave, id, extra));
  licencaOcupado(false);
  if (licencaFalhaSuave(r)) { licencaMostrarMsg(licencaMsgFalhaSuave(r), 'erro'); return; }
  if (r.j.ok && r.j.token) {
    const a = await licencaAplicarOk(r.j, chave, id);
    if (!a.ok) { licencaMostrarMsg(a.mensagem, 'erro'); if (a.codigo === 'relogio') licencaAbrirTela({ modo: 'relogio', mensagem: a.mensagem }); return; }
    licencaAposSucesso({ chaveAlterada: a.chaveAlterada, chave: a.chave });
    return;
  }
  const c = r.j.codigo;
  if (c === 'limite_maquinas') { licQ('lic-maquinas').hidden = false; licencaMostrarLimite(r.j); return; }
  licQ('lic-maquinas').hidden = true;
  if (c === 'requer_vinculo') { licencaCodigoFechar(); licencaMostrarVinculo(r.j); return; }
  if (c === 'requer_codigo') { licencaCodigoAbrir('vinculo', `Enviamos um código de 6 dígitos para ${extra.email || 'o seu e-mail'}. Digite-o abaixo para confirmar. Não chegou? Confira a caixa de spam.`); return; }
  if (c === 'codigo_invalido') { licencaMostrarMsg(licencaMsgCodigoInvalido(r.j), 'erro'); licencaExtras([{ texto: 'Reenviar código', fn: () => licencaTentarAtivar(true) }, { texto: 'Mudar e-mail', fn: () => { licencaCodigoFechar(); licencaExtras([]); licencaMostrarMsg('', 'erro'); licQ('lic-vinc-email').focus(); } }]); licQ('lic-codigo').focus(); return; }
  if (c === 'nome_invalido' || c === 'email_invalido') { licencaMarcarCampo(c === 'nome_invalido' ? 'lic-vinc-nome' : 'lic-vinc-email', true); licencaMostrarMsg(licencaTextoErro(r.j, r.status), 'erro'); return; }
  licencaMostrarMsg(licencaTextoErro(r.j, r.status, 'Não foi possível ativar. Tente de novo.'), 'erro');
  if (c === 'expirada' || c === 'revogada') licencaExtras(licencaBotoesFim({ codigo: c, mensagem: r.j.mensagem || '', nivel: r.j.nivel, fim: r.j.validade, chave }));
}

// ---- Testar grátis por 7 dias: POST /v1/demo (nome + e-mail). Precisa de internet. Um teste por e-mail e por computador.
async function licencaIniciarDemo(reenviar) {
  if (_licOcupado) return;
  const nome = licQ('lic-demo-nome').value.trim(), email = licQ('lic-demo-email').value.trim();
  licencaMarcarCampo('lic-demo-nome', nome.length < 2); licencaMarcarCampo('lic-demo-email', !licencaEmailOk(email));
  if (nome.length < 2) { licencaMostrarMsg(licencaTextoErro({ codigo: 'nome_invalido' }), 'erro'); licQ('lic-demo-nome').focus(); return; }
  if (!licencaEmailOk(email)) { licencaMostrarMsg(licencaTextoErro({ codigo: 'email_invalido' }), 'erro'); licQ('lic-demo-email').focus(); return; }
  const corpoDemo = { nome, email };
  if (_licCodigo === 'demo' && !reenviar) { const cod = licencaLerCodigo(); if (!cod) return; corpoDemo.codigo = cod; }
  licencaOcupado(true); licencaMostrarMsg(corpoDemo.codigo ? 'Conferindo o código…' : 'Enviando o código para o seu e-mail…', 'ok'); licencaExtras([]);
  const id = await licencaIdMaquina();
  const r = await licencaApi('/v1/demo', { ...corpoDemo, idMaquina: id.hash, nomeMaquina: licencaNomeParaServidor(id), versaoApp: String((typeof PRODUTO !== 'undefined' && PRODUTO.versao) || '') });
  licencaOcupado(false);
  if (r.rede) {
    // Servidor ANTIGO (sem /v1/demo): o navegador barra a chamada (sem CORS na rota desconhecida) e parece "sem internet". Se o servidor responde à checagem de saúde, é isso.
    let servidorOk = false;
    try { const h = await fetch(LICENCA_SERVIDOR_URL + '/v1/saude', { cache: 'no-store' }); servidorOk = h.ok; } catch (e) { servidorOk = false; }
    if (servidorOk) licencaMostrarMsg('O teste grátis ainda não está disponível neste servidor. Use uma chave de licença ou tente de novo mais tarde.', 'erro');
    else licencaMostrarMsg('Sem conexão com a internet. O teste grátis precisa de internet para começar: conecte-se e tente de novo.', 'erro');
    return;
  }
  if (r.status === 503 && r.j && r.j.codigo === 'demo_indisponivel') { licencaMostrarMsg(r.j.mensagem || 'O teste grátis não está disponível no momento. Tente de novo mais tarde.', 'erro'); return; }
  if (r.status === 404 || r.status === 405) { licencaMostrarMsg('O teste grátis ainda não está disponível no servidor. Tente de novo mais tarde, ou use uma chave de licença.', 'erro'); return; }
  if (licencaFalhaSuave(r)) { licencaMostrarMsg(licencaMsgFalhaSuave(r), 'erro'); return; }
  if (r.j.ok && r.j.token) {
    const a = await licencaAplicarOk(r.j, r.j.chave || '', id);
    if (!a.ok) { licencaMostrarMsg(a.mensagem, 'erro'); if (a.codigo === 'relogio') licencaAbrirTela({ modo: 'relogio', mensagem: a.mensagem }); return; }
    licencaAposSucesso({ demo: true, chaveAlterada: false, chave: a.chave });
    return;
  }
  if (r.j.ok && r.j.codigoEnviado) { licencaCodigoAbrir('demo', `Enviamos um código de 6 dígitos para ${email}. Digite-o abaixo para começar o teste. Não chegou? Confira a caixa de spam. (Se este e-mail já usou o teste ou já tem licença, nenhum código é enviado: use a opção “Já tenho uma chave”.)`); return; }
  const c = r.j.codigo;
  if (c === 'codigo_invalido') { licencaMostrarMsg(licencaMsgCodigoInvalido(r.j), 'erro'); licencaExtras([{ texto: 'Reenviar código', fn: () => licencaIniciarDemo(true) }, { texto: 'Mudar e-mail', fn: () => { licencaCodigoFechar(); licencaExtras([]); licencaMostrarMsg('', 'erro'); licQ('lic-demo-email').focus(); } }]); licQ('lic-codigo').focus(); return; }
  if (c === 'nome_invalido' || c === 'email_invalido') { licencaMarcarCampo(c === 'nome_invalido' ? 'lic-demo-nome' : 'lic-demo-email', true); licencaMostrarMsg(licencaTextoErro(r.j, r.status), 'erro'); return; }
  if (c === 'demo_ja_usado') {
    const d = r.j.demo || {};
    const quando = d.inicio && d.fim ? ` (de ${LicencaCore.dataBRBrasilia(d.inicio)} a ${LicencaCore.dataBRBrasilia(d.fim)})` : '';
    const quem = r.j.motivo === 'maquina' ? 'Este computador já usou' : 'Este e-mail já usou';
    licencaMostrarMsg(`${quem} o teste grátis${quando}, e ele só pode ser usado uma vez. Para continuar, assine um plano — ou, se já tem uma chave (enviada por e-mail), use a opção “Já tenho uma chave”.`, 'erro');
    const bs = [];
    if (typeof planoTemLink === 'function' && planoTemLink()) bs.push({ texto: 'Assinar', fn: () => planoAssinar('licenca') });
    bs.push({ texto: 'Já tenho uma chave', fn: () => licencaEscolherOpcao('chave') });
    if (r.j.vencido) bs.push({ texto: 'Ver meus dados (somente leitura)', fn: () => licencaVerSomenteLeitura({ codigo: 'expirada', mensagem: r.j.mensagem || '', nivel: 'demo', fim: d.fim || null, chave: '' }) });
    licencaExtras(bs);
    return;
  }
  if (c === 'ja_possui_licenca') {
    licencaMostrarMsg(licencaTextoErro(r.j, r.status), 'erro');
    licencaExtras([{ texto: 'Enviar minha chave por e-mail', fn: () => licencaRecuperar(email) }, { texto: 'Já tenho uma chave', fn: () => licencaEscolherOpcao('chave') }]);
    return;
  }
  licencaMostrarMsg(licencaTextoErro(r.j, r.status, 'Não foi possível iniciar o teste grátis. Tente de novo.'), 'erro');
}

// "Perdi minha chave": o servidor reenvia a chave para o e-mail da compra (resposta sempre igual, para não revelar quem comprou).
async function licencaRecuperar(email) {
  email = String(email || '').trim();
  if (!licencaEmailOk(email)) { licencaMostrarMsg(licencaTextoErro({ codigo: 'email_invalido' }), 'erro'); licQ('lic-rec-email').focus(); return; }
  licencaOcupado(true); licencaMostrarMsg('Enviando…', 'ok');
  const r = await licencaApi('/v1/recuperar', { email });
  licencaOcupado(false);
  if (licencaFalhaSuave(r)) { licencaMostrarMsg(licencaMsgFalhaSuave(r), 'erro'); return; }
  if (r.j.ok) licencaMostrarMsg(r.j.mensagem || 'Se existir uma licença ativa para este e-mail, enviamos a chave para ele. Confira também o spam.', 'ok');
  else licencaMostrarMsg(licencaTextoErro(r.j, r.status, 'Não foi possível enviar agora. Tente de novo.'), 'erro');
}

// "Tentar de novo" (precisa de conexão) e "Já corrigi o relógio" (a conferência com o servidor é o que prova o relógio).
async function licencaTentarDeNovo(eRelogio) {
  if (_licOcupado) return;
  const id = await licencaIdMaquina(_licIdMaq && _licIdMaq.fraco);   // se o id era "fraco", tenta ler o GUID de novo
  void id;
  licencaOcupado(true); licencaMostrarMsg('Conferindo com o servidor…', 'ok');
  const rr = await licencaRenovar();
  licencaOcupado(false);
  if (rr.ok) { licencaAposSucesso({ chaveAlterada: rr.chaveAlterada, chave: rr.chave }); return; }
  if (rr.leitura) { licencaFecharTela(); const cb = _licOnOk; _licOnOk = null; if (cb) cb(null); if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); return; }
  if (rr.codigo === 'sem_conexao') {
    licencaMostrarMsg(eRelogio ? 'Para confirmar o relógio é preciso estar conectado à internet. ' + rr.mensagem : rr.mensagem, 'erro');
    return;
  }
  if (rr.codigo === 'relogio') { licencaMostrarMsg(rr.mensagem, 'erro'); return; }
  if (rr.codigo === 'maquina_nao_registrada') { licencaAbrirTela({ modo: 'ativar', mensagem: rr.mensagem, prefill: (localCfg.licenca || {}).chave || '' }); return; }
  licencaAbrirTela({ modo: 'bloqueio', mensagem: rr.mensagem || '' });
}

// ---------------------------------------------------------------- verificação contínua
// Reavalia o token guardado (sem rede): pega prazo vencido e relógio voltado. Retorna false se travou o programa.
// Licença vencida NÃO trava: passa para somente leitura (a faixa do topo e os campos se ajustam sozinhos).
function licencaReverificar() {
  if (!_licenca || licencaTelaAberta() || !_licIdMaq) return true;
  const av = licencaAvaliarGuardada(_licIdMaq);
  if (av.ok) { _licenca = av; licencaMarcarUso(); if (typeof planoVerificarMudanca === 'function') planoVerificarMudanca(); return true; }
  const modo = (av.codigo === 'token_expirado' || av.codigo === 'sem_marca') ? 'conexao' : av.codigo === 'relogio' ? 'relogio' : 'bloqueio';
  licencaAbrirTela({ modo, mensagem: av.mensagem, onOk: () => { if (typeof renderSobre === 'function') renderSobre(); if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); } });
  return false;
}

// Renova a cada 24 h com o programa aberto (a cada 15 min enquanto a última tentativa falhou ou o plano está vencido: pode ter sido renovado).
async function licencaTick() {
  if (licencaTelaAberta() || (!_licenca && !_licLeitura)) return;
  if (typeof atualizacaoIniciar === 'function') atualizacaoIniciar();   // junto com a conferência da licença: vê se há versão nova (no máx. 1 vez a cada 20 min)
  if (!licencaReverificar()) return;
  const p = planoAtual();
  const idade = Date.now() - (_licUltimaTentativa || 0);
  const vencido = p.somenteLeitura && p.motivo !== 'sem_licenca';
  const devia = (_licSemConexao || vencido) ? idade > LIC_REPETIR_MS : (Date.now() - _licUltimaRenovOk > LIC_RENOVAR_MS);
  if (!devia) { if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca(); return; }
  licencaTratarRenovacao(await licencaRenovar(), { silencioso: true });
}
setInterval(licencaTick, 10 * 60 * 1000);
window.addEventListener('focus', () => {
  licencaTick();
  // Depois do clique em "Assinar" (compra no navegador), ao voltar para o programa confere o plano de novo (no máx. 1 vez a cada 20 s, por 2 horas).
  const agora = Date.now();
  if (_licCliqueAssinar && agora - _licCliqueAssinar < 2 * 3600 * 1000 && agora - (_licUltimaTentativa || 0) > 20000 && !licencaTelaAberta() && (_licenca || _licLeitura)) {
    const antes = typeof planoAssinaturaEstado === 'function' ? planoAssinaturaEstado() : '';
    licencaAtualizarPlano().then(() => { const p = planoAtual(); if (!p.somenteLeitura && p.nivel !== 'demo') _licCliqueAssinar = 0; if (antes && typeof planoAssinaturaEstado === 'function' && planoAssinaturaEstado() !== antes) avisoToast(`Plano atualizado: ${p.plano || planoNomeNivel(p.nivel)}.`, 'ok'); });
  }
});

// ---------------------------------------------------------------- avisos (faixa no topo)
// Só conexão e vencimento "longe" (8 a 30 dias). Os últimos 7 dias e o modo somente leitura têm a faixa própria (planos.js → #faixa-plano).
function licencaAvisos() {
  const lic = _licenca; const out = [];
  if (!lic || !lic.ok) return out;
  const p = planoAtual();
  if (_licSemConexao && !p.somenteLeitura) {      // em somente leitura a faixa do topo já explica (e o prazo de conexão do token não faz mais sentido)
    const n = Math.max(1, lic.diasParaConectar);
    out.push(`Não consegui confirmar a sua licença pela internet. Conecte-se nos próximos ${n} dia${n === 1 ? '' : 's'} (até ${LicencaCore.dataBR(lic.validoAteMs)}) para continuar usando o programa.`);
  }
  if (!p.somenteLeitura && p.fim && p.diasRestantes != null && p.diasRestantes > PLANOS_AVISO_DIAS && p.diasRestantes <= 30) {
    out.push(`Sua licença vence em ${p.diasRestantes} dia${p.diasRestantes === 1 ? '' : 's'} (${LicencaCore.dataBRBrasilia(p.fim)}). Renove com o suporte para não interromper o uso.`);
  }
  return out;
}

// ---------------------------------------------------------------- painel "Sobre → Licença"
function licencaPainelHtml() {
  const lic = _licenca; const cfg = localCfg.licenca || {}; const info = cfg.info;
  const plano = typeof planoSobreHtml === 'function' ? planoSobreHtml() : '';
  const p = planoAtual();
  if (!lic) {
    if (!_licLeitura) return '<p class="hint">Programa ainda não ativado.</p>';
    return `${plano}<div class="sobre-grid"><div><small>Licenciado para</small><strong>${licencaEsc(p.nome || '—')}</strong></div><div><small>Chave</small><strong>${licencaEsc(p.chave || '—')}</strong></div></div><div id="lic-sobre-msg" class="hint" role="status"></div>`;
  }
  const c = lic.carga; const id = _licIdMaq || { hash: '', nome: 'este computador', fraco: false };
  const eu = info && info.maquinas.find((m) => m.idMaquina === id.hash);
  const maquinas = info ? info.maquinas : [];
  let lista = '';
  if (maquinas.length) {
    lista = maquinas.map((m) => {
      const meu = m.idMaquina === id.hash;
      return `<div class="lic-maq"><div class="lic-maq-info"><strong>${licencaEsc(m.nomeMaquina)}${meu ? ' <span class="lic-tag">este computador</span>' : ''}</strong><small>ativado em ${licencaEsc(LicencaCore.dataHoraBR(m.ativadaEm))} · último uso ${licencaEsc(LicencaCore.dataBR(m.ultimoUso))}</small></div>`
        + (meu ? '' : `<button class="ghost-btn small" data-lic-liberar="${licencaEsc(m.idMaquina)}">Liberar este computador</button>`) + '</div>';
    }).join('');
  } else lista = '<p class="hint">Lista de computadores indisponível no momento (precisa de internet).</p>';
  const rest = info && info.liberacoesRestantes != null ? info.liberacoesRestantes : null;
  return `
    ${plano}
    <div class="sobre-grid">
      <div><small>Licenciado para</small><strong>${licencaEsc(c.nome || '—')}</strong></div>
      <div><small>Este computador</small><strong>${licencaEsc(id.nome)}${eu ? ` (ativado em ${licencaEsc(LicencaCore.dataBR(eu.ativadaEm))})` : (cfg.ativadaEm ? ` (ativado em ${licencaEsc(LicencaCore.dataBR(cfg.ativadaEm))})` : '')}</strong></div>
      <div><small>Última conferência com o servidor</small><strong>${licencaEsc(LicencaCore.dataHoraBR(c.emitidoEm))}</strong></div>
      <div><small>Conectar à internet até</small><strong>${licencaEsc(LicencaCore.dataBR(lic.validoAteMs))}</strong></div>
    </div>
    ${id.fraco && !licencaEmNavegador() ? '<div class="g-alert g-alert-amber">Não foi possível identificar este computador com segurança. A licença funciona, mas pode ser copiada junto com a pasta de dados do programa. Fale com o suporte se quiser resolver.</div>' : ''}
    <h3>Computadores ativados (${maquinas.length} de ${info ? info.maxMaquinas : 2})</h3>
    <div class="lic-maquinas-sobre" id="lic-lista-sobre">${lista}</div>
    ${rest != null ? `<p class="hint">Liberações restantes este ano: <strong>${rest}</strong>. Liberar um computador (ou desativar este) usa uma delas.</p>` : ''}
    <div class="storage-actions" style="margin-top:8px;">
      <button class="ghost-btn small" id="btn-atualizar-licenca">Atualizar lista</button>
      <button class="ghost-btn small" id="btn-desativar-licenca">Desativar este computador</button>
    </div>
    <div id="lic-sobre-msg" class="hint" role="status"></div>`;
}

function licencaSobreMsg(t, erro) { const e = document.getElementById('lic-sobre-msg'); if (e) { e.textContent = t || ''; e.className = erro ? 'hint lic-erro' : 'hint'; } }

function licencaPainelLigar() {
  if (typeof planoSobreLigar === 'function') planoSobreLigar();
  const b1 = document.getElementById('btn-atualizar-licenca');
  if (b1) b1.addEventListener('click', async () => {
    licencaSobreMsg('Atualizando…');
    const rr = await licencaRenovar();
    if (rr.ok) { if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); else if (typeof renderSobre === 'function') renderSobre(true); } else if (rr.leitura) licencaTratarRenovacao(rr); else licencaSobreMsg(rr.mensagem || 'Não foi possível atualizar.', true);
    if (rr.bloqueio) licencaReverificar();
  });
  const b2 = document.getElementById('btn-desativar-licenca');
  if (b2) b2.addEventListener('click', licencaDesativar);
  document.querySelectorAll('[data-lic-liberar]').forEach((b) => b.addEventListener('click', () => licencaLiberarDoPainel(b.getAttribute('data-lic-liberar'))));
}

async function licencaLiberarDoPainel(alvo) {
  const cfg = localCfg.licenca || {}; const info = cfg.info || { maquinas: [] };
  const m = info.maquinas.find((x) => x.idMaquina === alvo); if (!m) return;
  const msg = licencaSobreMsg;
  if (!(await kmConfirm(`Liberar o computador “${m.nomeMaquina}”?\n\nEle deixará de funcionar até ser ativado de novo. Isso usa 1 das suas ${info.liberacoesRestantes != null ? info.liberacoesRestantes : ''} liberações restantes deste ano.`))) return;
  const id = await licencaIdMaquina();
  msg('Liberando…');
  const r = await licencaApi('/v1/liberar', licencaCorpo(cfg.chave, id, { idMaquinaAlvo: alvo }));
  if (licencaFalhaSuave(r)) { msg(licencaMsgFalhaSuave(r), true); return; }
  if (!r.j.ok) { msg(r.j.mensagem || 'Não foi possível liberar.', true); return; }
  info.maquinas = (r.j.maquinas || []).map((x) => ({ idMaquina: x.idMaquina, nomeMaquina: x.nomeMaquina, ativadaEm: x.ativadaEm, ultimoUso: x.ultimoUso }));
  info.liberacoesRestantes = r.j.liberacoesRestantes; info.atualizadoEm = new Date().toISOString();
  cfg.info = info; localCfg.licenca = cfg; await salvarLocalCfg();
  if (typeof renderSobre === 'function') renderSobre(true);
  msg('Computador liberado.');
}

async function licencaDesativar() {
  const cfg = localCfg.licenca || {}; const rest = cfg.info ? cfg.info.liberacoesRestantes : null;
  if (!(await kmConfirm(`Desativar este computador?\n\nO programa vai pedir a chave de novo aqui, e a vaga fica livre para outro computador. Seus dados continuam guardados neste computador.\n\nIsso usa 1 das suas ${rest != null ? rest + ' ' : ''}liberações restantes deste ano.`))) return;
  const id = await licencaIdMaquina();
  licencaSobreMsg('Desativando…');
  const r = await licencaApi('/v1/desativar', licencaCorpo(cfg.chave, id));
  if (licencaFalhaSuave(r)) { licencaSobreMsg('Para desativar é preciso estar conectado à internet. ' + licencaMsgFalhaSuave(r), true); return; }
  if (!r.j.ok) { licencaSobreMsg(r.j.mensagem || 'Não foi possível desativar.', true); return; }
  delete localCfg.licenca; _licenca = null; _licLeitura = null;
  await salvarLocalCfg();
  licencaAbrirTela({ modo: 'ativar', semDemo: true, mensagem: 'Este computador foi desativado. Para usar o programa de novo aqui, digite a chave. Seus dados continuam guardados.', onOk: () => { if (typeof renderSobre === 'function') renderSobre(); if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); } });
  if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); else if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca();
}

// Ao abrir "Sobre": usa o que está guardado e, se estiver online, confere de novo em segundo plano.
function licencaAtualizarEmSegundoPlano() {
  if ((!_licenca && !_licLeitura) || licencaTelaAberta() || Date.now() - _licUltimaTentativa < 60000) return;
  licencaRenovar().then((rr) => {
    if (rr.leitura) { licencaTratarRenovacao(rr, { silencioso: true }); return; }
    if (rr.bloqueio || rr.codigo === 'relogio') { licencaReverificar(); if (rr.bloqueio) licencaAbrirTela({ modo: rr.codigo === 'maquina_nao_registrada' ? 'ativar' : 'bloqueio', mensagem: rr.mensagem, prefill: rr.codigo === 'maquina_nao_registrada' ? (localCfg.licenca || {}).chave : '' }); }
    else if (rr.ok && typeof renderSobre === 'function' && document.getElementById('sobre-box') && document.getElementById('sobre-box').offsetParent) { if (typeof planoAtualizarUI === 'function') planoAtualizarUI(); else renderSobre(true); }
    if (typeof atualizarAvisoLicenca === 'function') atualizarAvisoLicenca();
  });
}

licQ('lic-ativar').addEventListener('click', () => licencaTentarAtivar());
licQ('lic-demo-iniciar').addEventListener('click', () => licencaIniciarDemo());
licQ('lic-tentar').addEventListener('click', () => licencaTentarDeNovo(false));
licQ('lic-relogio-btn').addEventListener('click', () => licencaTentarDeNovo(true));
licQ('lic-chave').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); licencaTentarAtivar(); } });
['lic-demo-nome', 'lic-demo-email'].forEach((i) => licQ(i).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); licencaIniciarDemo(); } }));
['lic-vinc-nome', 'lic-vinc-email'].forEach((i) => licQ(i).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); licencaTentarAtivar(); } }));
licQ('lic-rec-email').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); licencaRecuperar(licQ('lic-rec-email').value); } });
licQ('lic-rec-enviar').addEventListener('click', () => licencaRecuperar(licQ('lic-rec-email').value));
licQ('lic-perdi').addEventListener('click', () => { const b = licQ('lic-recuperar-box'); b.hidden = !b.hidden; if (!b.hidden) licQ('lic-rec-email').focus(); });
licQ('lic-op-chave').addEventListener('click', () => licencaEscolherOpcao('chave'));
licQ('lic-op-demo').addEventListener('click', () => licencaEscolherOpcao('demo'));
['lic-op-chave', 'lic-op-demo'].forEach((i) => licQ(i).addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const vai = i === 'lic-op-chave' ? 'demo' : 'chave'; licencaEscolherOpcao(vai); licQ(vai === 'demo' ? 'lic-op-demo' : 'lic-op-chave').focus(); } }));
licQ('lic-cancelar').addEventListener('click', licencaFecharTela);
