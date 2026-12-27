// ============================================================
// Backups: cópia diária automática do dados.json (14 últimas) na subpasta
// "backups" da pasta de dados, backup manual, restauração, e exportar/importar
// um arquivo de backup completo (dados + fotos + logo).
//
// O dados.json já contém todo o histórico (produtos, orçamentos, pedidos, recebimentos,
// despesas, clientes, filamento), então a cópia diária cobre tudo isso. As fotos e os
// PDFs ficam em subpastas (imagens/, orcamentos/) e entram no "Exportar backup".
// ============================================================

// Versões de formato. BACKUP_FORMATO = arquivo do "Exportar backup" ({kmadaBackup, dados, imagens}); 1 = antigo (aceito sempre).
// O campo-marca do envelope chama-se `kmadaBackup`; backups de formato 1/2 gravados com o nome antigo (`p3dBackup`) continuam sendo aceitos na importação.
// VERSAO_DADOS (financeiro.js) = formato do dados.json: 3 = com recebimentos, despesas, funil e clientes completos.
// Backups mais antigos são completados por garantirEstado() ao restaurar/importar (nada é apagado).
const BACKUP_FORMATO = 2;
const BACKUP_MAX_AUTO = 14;
const BACKUP_MAX_MANUAL = 10;
let backupDiaFeito = null; // 'AAAA-MM-DD' do último backup automático conferido nesta sessão
let backupEmAndamento = false;

function backupDir() { return dataFolderPath + '/backups'; }

function bkpHoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function bkpAgoraCarimbo() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${bkpHoje()}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Nomes: dados_AAAA-MM-DD.json (auto) · dados_AAAA-MM-DD_HHMMSS_manual.json · ..._antes-de-restaurar.json / _antes-de-importar.json
function bkpInterpretar(nome) {
  let m = /^dados_(\d{4})-(\d{2})-(\d{2})\.json$/.exec(nome);
  if (m) return { tipo: 'auto', chave: `${m[1]}-${m[2]}-${m[3]}`, rotulo: `automático de ${m[3]}/${m[2]}/${m[1]}` };
  m = /^dados_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})_(manual|antes-de-restaurar|antes-de-importar)\.json$/.exec(nome);
  if (m) {
    const qual = m[7] === 'manual' ? 'manual' : (m[7] === 'antes-de-restaurar' ? 'antes de restaurar' : 'antes de importar');
    return { tipo: m[7] === 'manual' ? 'manual' : 'antes', chave: `${m[1]}-${m[2]}-${m[3]}_${m[4]}${m[5]}${m[6]}`, rotulo: `${qual} de ${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` };
  }
  return null;
}

// Lista os backups (mais recentes primeiro).
async function listarBackups() {
  const lista = await listarPasta(backupDir());
  if (!lista) return [];
  return lista.map((e) => {
    const info = bkpInterpretar(e.entry);
    return info ? Object.assign({ nome: e.entry, caminho: backupDir() + '/' + e.entry }, info) : null;
  }).filter(Boolean).sort((a, b) => (a.chave < b.chave ? 1 : a.chave > b.chave ? -1 : 0));
}

async function bkpPodar() {
  const todos = await listarBackups();
  const excesso = [
    ...todos.filter((b) => b.tipo === 'auto').slice(BACKUP_MAX_AUTO),
    ...todos.filter((b) => b.tipo !== 'auto').slice(BACKUP_MAX_MANUAL),
  ];
  for (const b of excesso) { try { await Neutralino.filesystem.remove(b.caminho); } catch (e) { /* ignora */ } }
}

async function bkpTextoAtual() {
  // o que está gravado em disco; se não conseguir ler, usa o estado em memória
  try { return await Neutralino.filesystem.readFile(dadosFilePath); } catch (e) { return JSON.stringify(state); }
}

// Faz o backup do dia, se ainda não existir. Barato: confere a data antes de tudo.
async function backupDiarioSeNecessario() {
  if (!state || bloquearSalvar || !dataFolderPath || backupEmAndamento) return false;
  // dados ainda "de fábrica" (primeira execução, nada cadastrado): não vale gastar o backup do dia
  if (!state.onboarding.concluido && !state.objetos.length && !state.orcamentos.length) return false;
  const hoje = bkpHoje();
  if (backupDiaFeito === hoje) return false;
  backupEmAndamento = true;
  try {
    try { await Neutralino.filesystem.createDirectory(backupDir()); } catch (e) { /* já existe */ }
    const existentes = await listarBackups();
    if (existentes.some((b) => b.tipo === 'auto' && b.chave === hoje)) { backupDiaFeito = hoje; await bkpPodar(); return false; }
    await Neutralino.filesystem.writeFile(`${backupDir()}/dados_${hoje}.json`, await bkpTextoAtual());
    backupDiaFeito = hoje;
    await bkpPodar();
    renderBackupLista();
    return true;
  } catch (e) {
    console.error('Backup automático falhou', e);
    return false;
  } finally { backupEmAndamento = false; }
}

// Ao fechar o programa: atualiza a cópia do dia com o estado final (o backup do dia
// nasce no início do dia e é renovado ao sair, para incluir o trabalho feito).
async function backupFinalDoDia() {
  if (!state || bloquearSalvar || !dataFolderPath) return;
  if (!state.onboarding.concluido && !state.objetos.length && !state.orcamentos.length) return;
  try {
    try { await Neutralino.filesystem.createDirectory(backupDir()); } catch (e) { /* já existe */ }
    await Neutralino.filesystem.writeFile(`${backupDir()}/dados_${bkpHoje()}.json`, await bkpTextoAtual());
    backupDiaFeito = bkpHoje();
    await bkpPodar();
  } catch (e) { console.error('Backup final do dia falhou', e); }
}

async function backupAgora(sufixo) {
  sufixo = sufixo || 'manual';
  await salvarAgora();
  try { await Neutralino.filesystem.createDirectory(backupDir()); } catch (e) { /* já existe */ }
  const nome = `dados_${bkpAgoraCarimbo()}_${sufixo}.json`;
  await Neutralino.filesystem.writeFile(`${backupDir()}/${nome}`, await bkpTextoAtual());
  await bkpPodar();
  renderBackupLista();
  return nome;
}

async function renderBackupLista() {
  const box = document.getElementById('backup-lista');
  if (!box || !dataFolderPath) return;
  const lista = await listarBackups();
  if (!lista.length) { box.innerHTML = '<p class="hint">Ainda não há backups. O primeiro automático é criado assim que você usar o programa.</p>'; return; }
  box.innerHTML = `<table class="backup-tabela"><thead><tr><th>Backup</th><th></th></tr></thead><tbody>${
    lista.map((b) => `<tr><td>${escapeHtml(b.rotulo)}<small> · ${escapeHtml(b.nome)}</small></td><td><button class="ghost-btn small" data-bkp="${escapeAttr(b.nome)}">Restaurar</button></td></tr>`).join('')
  }</tbody></table>`;
  box.querySelectorAll('[data-bkp]').forEach((btn) => btn.addEventListener('click', () => restaurarBackup(btn.dataset.bkp)));
}

const MSG_BACKUP_NOVO = 'Este backup foi criado por uma versão mais nova do programa e não pode ser lido por esta versão. Atualize o programa e tente de novo (nada foi alterado).';
function backupDeVersaoMaisNova(dados) { return (Number(dados && dados.versaoDados) || 0) > VERSAO_DADOS; }
// Frase extra quando o backup é de antes do controle financeiro (recebimentos, despesas, funil de clientes).
function avisoBackupAntigo(versaoOrigem) {
  return versaoOrigem < VERSAO_DADOS ? '\n\nEste backup é de uma versão anterior. Ele foi adaptado ao formato atual: nada foi perdido, e os pedidos antigos aparecem sem recebimentos registrados (veja a aba A receber).' : '';
}

async function restaurarBackup(nome) {
  if (!guardaEdicao()) return;      // restaurar substitui os dados: bloqueado em somente leitura (exportar e fazer backup continuam liberados)
  const b = (await listarBackups()).find((x) => x.nome === nome);
  if (!b) return;
  const r = await lerArquivoDados(b.caminho);
  if (r.estado !== 'ok') { alert('Não foi possível ler este backup.'); return; }
  if (backupDeVersaoMaisNova(r.dados)) { alert(MSG_BACKUP_NOVO); return; }
  if (!(await kmConfirm(`Restaurar o backup ${b.rotulo}?\n\nOs dados atuais serão substituídos (uma cópia deles é guardada antes, em “antes de restaurar”).`))) return;
  await backupAgora('antes-de-restaurar');
  const deVersao = Number(r.dados.versaoDados) || 0;
  state = garantirEstado(r.dados);
  bloquearSalvar = false;
  scheduleSave();
  renderTudo();
  alert('Backup restaurado.' + avisoBackupAntigo(deVersao));
}

document.getElementById('btn-backup-agora').addEventListener('click', async () => {
  try { const n = await backupAgora('manual'); alert('Backup criado: ' + n); }
  catch (e) { console.error(e); alert('Não foi possível criar o backup.'); }
});

// ---------------- Exportar / importar (arquivo único, com fotos) ----------------
function baixarJson(obj, nomeArquivo) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function montarBackupCompleto() {
  await salvarAgora();
  const imagens = {};
  const nomes = new Set();
  state.objetos.forEach((o) => { if (o.foto) nomes.add(o.foto); });
  if (state.orcamentoConfig.logo) nomes.add(state.orcamentoConfig.logo);
  for (const n of nomes) {
    const url = await readImageAsDataUrl(n, imagesDir);
    if (url) imagens[n] = url;
  }
  return { kmadaBackup: BACKUP_FORMATO, versaoDados: VERSAO_DADOS, produto: PRODUTO.nome, versao: PRODUTO.versao, exportadoEm: new Date().toISOString(), dados: state, imagens };
}

document.getElementById('btn-export').addEventListener('click', async () => {
  try {
    const bk = await montarBackupCompleto();
    baixarJson(bk, `backup_${nomePastaLocal().toLowerCase()}_${bkpHoje()}.json`);
    alert('Backup exportado para a sua pasta de Downloads, com as fotos incluídas. Guarde-o em um lugar seguro (nuvem, pen drive).');
  } catch (e) {
    console.error('Exportação falhou', e);
    alert('Não foi possível exportar o backup.');
  }
});

document.getElementById('btn-import').addEventListener('click', () => { if (guardaEdicao()) document.getElementById('btn-import-input').click(); });

document.getElementById('btn-import-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file || !guardaEdicao()) return;
  try {
    const imported = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    // aceita o formato novo ({kmadaBackup, dados, imagens}), o envelope antigo ({p3dBackup, ...}) ou um dados.json puro
    const fmtBackup = imported && (imported.kmadaBackup || imported.p3dBackup);
    const dados = fmtBackup ? imported.dados : imported;
    const imagens = (fmtBackup && imported.imagens) || {};
    if (!dados || typeof dados !== 'object' || !dados.settings || !Array.isArray(dados.objetos)) {
      alert('Este arquivo não parece ser um backup válido.');
      return;
    }
    if ((Number(fmtBackup) || 0) > BACKUP_FORMATO || backupDeVersaoMaisNova(dados)) { alert(MSG_BACKUP_NOVO); return; }
    if (!(await kmConfirm('Importar este backup vai substituir todos os dados atuais (produtos, orçamentos, pedidos, clientes e configurações). Uma cópia dos dados atuais é guardada antes. Continuar?'))) return;
    await backupAgora('antes-de-importar');
    for (const [nome, url] of Object.entries(imagens)) {
      const m = /^data:[^;]+;base64,(.*)$/.exec(url);
      if (!m || /[\\/]/.test(nome)) continue;
      const bin = atob(m[1]); const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      try { await Neutralino.filesystem.writeBinaryFile(imagesDir + '/' + nome, u.buffer); } catch (err) { console.error('Falha ao gravar imagem importada', nome, err); }
    }
    const deVersao = Number(dados.versaoDados) || 0;
    state = garantirEstado(dados);
    bloquearSalvar = false;
    await salvarAgora();
    renderTudo();
    alert('Backup importado com sucesso.' + avisoBackupAntigo(deVersao));
  } catch (err) {
    console.error('Importação falhou', err);
    alert('Não foi possível importar: o arquivo não é um backup válido.');
  }
});
