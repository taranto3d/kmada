// ============================================================
// Aviso de NOVA VERSÃO do programa.
// O programa pergunta ao SERVIDOR DE LICENÇAS (GET /v1/versao) qual é a versão mais nova publicada (o servidor lê a última Release
// do GitHub). Se for maior que a deste programa, mostra uma faixa com "Baixar" (abre o navegador, só quando o usuário clica) e "Depois".
//  - Consulta ao abrir o programa e depois junto com a conferência da licença (a cada 10 min enquanto o programa está aberto, e ao voltar para a janela),
//    mas no máximo 1 vez a cada 20 minutos; sem internet ou com erro: não faz nada e não incomoda. Quem deixa o Kmada aberto dias também é avisado.
//  - Não envia nada do usuário (é um GET sem corpo, sem chave de licença) e não instala nada sozinho.
//  - "Depois" esconde o aviso daquela versão; quando sair uma versão ainda mais nova, ele volta.
//  - Não roda na versão web do celular (ela é atualizada reconstruindo o add-on).
// ============================================================
const ATUALIZACAO_INTERVALO_MS = 20 * 60 * 1000;
let _atualizacaoOcupada = false;

function atualizacaoNum(v) { return String(v || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0); }
// true se a versão `a` é MAIOR que `b` (ex.: '1.0.10' > '1.0.9')
function atualizacaoMaior(a, b) {
  const x = atualizacaoNum(a), y = atualizacaoNum(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
const atualizacaoEsc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const atualizacaoHttps = (u) => { try { return new URL(String(u)).protocol === 'https:'; } catch (e) { return false; } };

async function atualizacaoConsultar() {
  const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), 6000) : null;
  try {
    const r = await fetch(LICENCA_SERVIDOR_URL + '/v1/versao', { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || !/^\d+(\.\d+){0,3}$/.test(String(j.versao || ''))) return null;
    return { versao: String(j.versao), link: atualizacaoHttps(j.link) ? String(j.link) : '', pagina: atualizacaoHttps(j.pagina) ? String(j.pagina) : '' };
  } catch (e) { return null; } finally { if (t) clearTimeout(t); }
}

function atualizacaoMostrar(info) {
  const el = document.getElementById('faixa-atualizacao');
  if (!el) return;
  const atual = (typeof PRODUTO !== 'undefined' && PRODUTO.versao) || '0';
  const st = (localCfg && localCfg.atualizacao) || {};
  if (!info || !atualizacaoMaior(info.versao, atual) || st.dispensada === info.versao) { el.hidden = true; el.innerHTML = ''; return; }
  const destino = info.link || info.pagina;
  el.innerHTML = `<span><strong>Nova versão disponível: ${atualizacaoEsc(info.versao)}</strong> (você usa a ${atualizacaoEsc(atual)}). Seus dados e sua licença continuam como estão: é só baixar, fechar o Kmada e abrir o arquivo novo.</span>
    <span class="faixa-plano-acoes">${destino ? '<button type="button" class="ghost-btn small" data-atu="baixar">Baixar</button>' : ''}<button type="button" class="link-btn" data-atu="depois">Depois</button></span>`;
  el.hidden = false;
  const b = el.querySelector('[data-atu="baixar"]');
  if (b) b.addEventListener('click', async () => {
    try { await Neutralino.os.open(destino); }
    catch (e) { alert('Não consegui abrir o navegador. Copie este endereço e cole no navegador:\n\n' + destino); }
  });
  el.querySelector('[data-atu="depois"]').addEventListener('click', async () => {
    if (!localCfg.atualizacao) localCfg.atualizacao = {};
    localCfg.atualizacao.dispensada = info.versao;
    try { await salvarLocalCfg(); } catch (e) { /* sem problema */ }
    el.hidden = true; el.innerHTML = '';
  });
}

async function atualizacaoIniciar() {
  if (_atualizacaoOcupada) return;
  _atualizacaoOcupada = true;
  try {
    if (window.NL_WEB) return;
    if (!localCfg) return;
    if (!localCfg.atualizacao || typeof localCfg.atualizacao !== 'object') localCfg.atualizacao = {};
    const st = localCfg.atualizacao;
    if (!st.ultima || Date.now() - st.ultima > ATUALIZACAO_INTERVALO_MS || !st.info) {
      const info = await atualizacaoConsultar();
      if (info) { st.info = info; st.ultima = Date.now(); try { await salvarLocalCfg(); } catch (e) { /* ignora */ } }
    }
    atualizacaoMostrar(st.info);
  } catch (e) { console.error('Aviso de atualização', e); } finally { _atualizacaoOcupada = false; }
}
// Junto com a conferência da licença: a cada 10 min (licencaTick, em licenca.js) e ao voltar para a janela — o limite de 20 min acima evita consultas demais.
window.addEventListener('focus', () => { atualizacaoIniciar(); });
