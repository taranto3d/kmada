// ============================================================
// Importar do fatiador (Premium): lê um arquivo .gcode ou .3mf FATIADO e preenche o produto (tempo, gramas, material, peças, miniatura).
//
//  - Bambu Studio / OrcaSlicer: .gcode.3mf (ou .3mf fatiado) — tem tempo, peso por filamento e miniatura; e o .gcode (cabeçalho).
//  - PrusaSlicer / SuperSlicer / Orca: .gcode (comentários no fim do arquivo).
//  - Cura: .gcode (tempo e comprimento no cabeçalho; o peso é calculado pela densidade do material).
//  - .3mf SEM fatiar não tem tempo nem filamento: o programa explica como exportar.
//  Tudo é lido NO COMPUTADOR do usuário (nada é enviado a servidor). Só lê pedaços do arquivo (começo e fim), então G-code grande não pesa.
//  O 3MF é um ZIP: o leitor abaixo abre só as partes necessárias (usa DecompressionStream do navegador; não precisa de biblioteca).
// ============================================================

const FAT_TIPO_DENSIDADE = { PLA: 1.24, 'PLA+': 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, PA: 1.14, NYLON: 1.14, PC: 1.2, PVA: 1.23, HIPS: 1.04 };
const FAT_PONTA_GCODE = 384 * 1024;          // lê até 384 KB do começo e do fim do .gcode

// ---------------------------------------------------------------- utilidades
function fatEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const fatNum = (t) => { const n = parseFloat(String(t).replace(',', '.')); return isFinite(n) ? n : NaN; };

// "1d 2h 3m 4s", "46m 42s", "1h23m" -> segundos (0 se não entender)
function fatTempoParaSeg(t) {
  let seg = 0; let achou = false;
  String(t || '').replace(/(\d+(?:\.\d+)?)\s*([dhms])\b/gi, (m, v, u) => {
    achou = true; const n = parseFloat(v); u = u.toLowerCase();
    seg += n * (u === 'd' ? 86400 : u === 'h' ? 3600 : u === 'm' ? 60 : 1); return m;
  });
  return achou ? Math.round(seg) : 0;
}
function fatListaNum(t) { return String(t || '').split(/[,;\s]+/).map(fatNum).filter((n) => isFinite(n)); }
function fatTipoNorm(t) { return String(t || '').trim().toUpperCase().replace(/\s+/g, ''); }
function fatDensidade(tipo, dens) { const d = Number(dens); if (d > 0.5 && d < 5) return d; return FAT_TIPO_DENSIDADE[fatTipoNorm(tipo)] || 1.24; }
function fatGramasDeMm(mm, diam, dens) { const r = (diam > 0 ? diam : 1.75) / 2; return (mm * Math.PI * r * r / 1000) * dens; }   // mm³ -> cm³ -> g

// ---------------------------------------------------------------- .gcode (texto)
function fatParseGcode(texto) {
  const r = { segundos: 0, gramas: [], tipos: [], fatiador: '', avisos: [] };
  const m1 = (re) => { const m = texto.match(re); return m ? m[1] : ''; };

  if (/BambuStudio/i.test(texto.slice(0, 2000))) r.fatiador = 'Bambu Studio';
  else if (/OrcaSlicer/i.test(texto.slice(0, 2000))) r.fatiador = 'OrcaSlicer';
  else if (/PrusaSlicer/i.test(texto)) r.fatiador = 'PrusaSlicer';
  else if (/SuperSlicer/i.test(texto)) r.fatiador = 'SuperSlicer';
  else if (/Cura/i.test(texto.slice(0, 600)) || /^;FLAVOR:/m.test(texto)) r.fatiador = 'Cura';

  // tempo: Bambu/Orca (cabeçalho) > Prusa/Orca (fim) > Cura
  let t = m1(/^;\s*model printing time:[^;\r\n]*;\s*total estimated time:\s*([^\r\n]+)/mi);
  if (!t) t = m1(/^;\s*total estimated time:\s*([^\r\n]+)/mi);
  r.segundos = fatTempoParaSeg(t);
  if (!r.segundos) r.segundos = fatTempoParaSeg(m1(/^;\s*estimated printing time \(normal mode\)\s*=\s*([^\r\n]+)/mi));
  if (!r.segundos) r.segundos = fatTempoParaSeg(m1(/^;\s*estimated printing time\s*=\s*([^\r\n]+)/mi));
  if (!r.segundos) { const c = m1(/^;TIME:\s*(\d+)/m); if (c) r.segundos = parseInt(c, 10); }

  // material e densidade
  r.tipos = String(m1(/^;\s*filament_type\s*[=:]\s*([^\r\n]+)/mi)).split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  const dens = fatListaNum(m1(/^;\s*filament_density\s*[=:]\s*([^\r\n]+)/mi));
  const diam = fatListaNum(m1(/^;\s*filament_diameter\s*[=:]\s*([^\r\n]+)/mi));

  // gramas: lista por filamento > total
  let g = fatListaNum(m1(/^;\s*filament used \[g\]\s*=\s*([^\r\n]+)/mi));
  if (!g.length) { const tot = fatNum(m1(/^;\s*total filament weight \[g\]\s*[:=]\s*([\d.,]+)/mi)); if (isFinite(tot)) g = [tot]; }
  if (!g.length) { const tot = fatNum(m1(/^;\s*total filament used \[g\]\s*[:=]\s*([\d.,]+)/mi)); if (isFinite(tot)) g = [tot]; }
  if (!g.length) {   // só comprimento: calcula pelo diâmetro e pela densidade
    let mm = fatListaNum(m1(/^;\s*filament used \[mm\]\s*=\s*([^\r\n]+)/mi));
    if (!mm.length) { const tot = fatNum(m1(/^;\s*total filament length \[mm\]\s*[:=]\s*([\d.,]+)/mi)); if (isFinite(tot)) mm = [tot]; }
    if (!mm.length) {   // Cura: ;Filament used: 1.45287m
      const cura = m1(/^;\s*Filament used:\s*([^\r\n]+)/mi);
      if (cura) mm = String(cura).split(',').map((x) => fatNum(x.replace(/m\s*$/i, '')) * 1000).filter((n) => isFinite(n));
    }
    if (mm.length) {
      g = mm.map((v, i) => fatGramasDeMm(v, diam[i] || diam[0] || 1.75, fatDensidade(r.tipos[i] || r.tipos[0], dens[i] || dens[0])));
      r.avisos.push('O arquivo só informa o comprimento do filamento; o peso foi calculado pela densidade do material. Confira com o fatiador.');
    }
  }
  r.gramas = g.filter((n) => n > 0);
  return r;
}

async function fatLerPontasGcode(file) {
  const dec = new TextDecoder('utf-8');
  if (file.size <= FAT_PONTA_GCODE * 2) return dec.decode(await file.arrayBuffer());
  const ini = dec.decode(await file.slice(0, FAT_PONTA_GCODE).arrayBuffer());
  const fim = dec.decode(await file.slice(file.size - FAT_PONTA_GCODE).arrayBuffer());
  return ini + '\n' + fim;
}

// ---------------------------------------------------------------- ZIP (para o .3mf)
const fatU16 = (b, o) => b[o] | (b[o + 1] << 8);
const fatU32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const fatU64 = (b, o) => fatU32(b, o) + fatU32(b, o + 4) * 4294967296;

async function fatZipEntradas(file) {
  const tam = file.size;
  if (tam < 22) throw new Error('arquivo muito pequeno');
  const n = Math.min(tam, 66000);
  const cauda = new Uint8Array(await file.slice(tam - n).arrayBuffer());
  let e = -1;
  for (let i = cauda.length - 22; i >= 0; i--) { if (cauda[i] === 0x50 && cauda[i + 1] === 0x4b && cauda[i + 2] === 5 && cauda[i + 3] === 6) { e = i; break; } }
  if (e < 0) throw new Error('não é um arquivo ZIP/3MF válido');
  let total = fatU16(cauda, e + 10), cdTam = fatU32(cauda, e + 12), cdOff = fatU32(cauda, e + 16);
  if (cdOff === 0xFFFFFFFF || cdTam === 0xFFFFFFFF || total === 0xFFFF) {   // ZIP64
    const loc = e - 20;
    if (loc >= 0 && fatU32(cauda, loc) === 0x07064b50) {
      const off64 = fatU64(cauda, loc + 8);
      const r = new Uint8Array(await file.slice(off64, off64 + 56).arrayBuffer());
      if (fatU32(r, 0) === 0x06064b50) { total = fatU64(r, 32); cdTam = fatU64(r, 40); cdOff = fatU64(r, 48); }
    }
  }
  const cd = new Uint8Array(await file.slice(cdOff, cdOff + cdTam).arrayBuffer());
  const dec = new TextDecoder('utf-8');
  const lista = []; let p = 0;
  while (p + 46 <= cd.length && fatU32(cd, p) === 0x02014b50) {
    const metodo = fatU16(cd, p + 10);
    let comp = fatU32(cd, p + 20), desc = fatU32(cd, p + 24);
    const nomeLen = fatU16(cd, p + 28), extraLen = fatU16(cd, p + 30), comLen = fatU16(cd, p + 32);
    let off = fatU32(cd, p + 42);
    const nome = dec.decode(cd.subarray(p + 46, p + 46 + nomeLen));
    if (comp === 0xFFFFFFFF || desc === 0xFFFFFFFF || off === 0xFFFFFFFF) {   // campos ZIP64 no "extra"
      let q = p + 46 + nomeLen; const fim = q + extraLen;
      while (q + 4 <= fim) {
        const id = fatU16(cd, q), sz = fatU16(cd, q + 2);
        if (id === 1) { let k = q + 4; if (desc === 0xFFFFFFFF) { desc = fatU64(cd, k); k += 8; } if (comp === 0xFFFFFFFF) { comp = fatU64(cd, k); k += 8; } if (off === 0xFFFFFFFF) { off = fatU64(cd, k); } break; }
        q += 4 + sz;
      }
    }
    lista.push({ nome, metodo, comp, desc, off });
    p += 46 + nomeLen + extraLen + comLen;
  }
  return lista;
}

// Lê (e descomprime) uma entrada; `max` limita os bytes devolvidos (útil para ler só o começo de um .gcode grande).
async function fatZipLer(file, ent, max) {
  const lh = new Uint8Array(await file.slice(ent.off, ent.off + 30).arrayBuffer());
  if (fatU32(lh, 0) !== 0x04034b50) throw new Error('entrada ZIP inválida');
  const ini = ent.off + 30 + fatU16(lh, 26) + fatU16(lh, 28);
  const lim = max || Infinity;
  if (ent.metodo === 0) return new Uint8Array(await file.slice(ini, ini + Math.min(ent.comp, lim)).arrayBuffer());
  if (ent.metodo !== 8) throw new Error('compressão do ZIP não suportada');
  if (typeof DecompressionStream === 'undefined') throw new Error('este computador não consegue abrir o 3MF (falta o descompactador do Windows WebView2)');
  const stream = file.slice(ini, ini + ent.comp).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const rd = stream.getReader(); const partes = []; let tot = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    partes.push(value); tot += value.length;
    if (tot >= lim) { try { await rd.cancel(); } catch (e) { /* ignora */ } break; }
  }
  const out = new Uint8Array(Math.min(tot, lim)); let o = 0;
  for (const p of partes) { const t = Math.min(p.length, out.length - o); if (t <= 0) break; out.set(p.subarray(0, t), o); o += t; }
  return out;
}

// ---------------------------------------------------------------- .3mf fatiado (Bambu Studio / Orca)
async function fatParse3mf(file) {
  const ents = await fatZipEntradas(file);
  const por = (re) => ents.find((x) => re.test(x.nome));
  const info = por(/(^|\/)Metadata\/slice_info\.config$/i);
  if (!info) {
    const temModelo = ents.some((x) => /3D\/3dmodel\.model$/i.test(x.nome));
    const e = new Error(temModelo ? 'nao_fatiado' : 'sem_modelo'); e.codigo = temModelo ? 'nao_fatiado' : 'sem_modelo'; throw e;
  }
  const dec = new TextDecoder('utf-8');
  const xml = new DOMParser().parseFromString(dec.decode(await fatZipLer(file, info, 2 * 1024 * 1024)), 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('slice_info.config ilegível');
  const hdr = {}; xml.querySelectorAll('header_item').forEach((h) => { hdr[h.getAttribute('key')] = h.getAttribute('value'); });
  const placas = [];
  for (const pl of xml.querySelectorAll('plate')) {
    const meta = {}; pl.querySelectorAll('metadata').forEach((m) => { meta[m.getAttribute('key')] = m.getAttribute('value'); });
    const idx = parseInt(meta.index, 10) || (placas.length + 1);
    const fil = [...pl.querySelectorAll('filament')].map((f) => ({
      tipo: f.getAttribute('type') || '', cor: f.getAttribute('color') || '',
      gramas: fatNum(f.getAttribute('used_g')), metros: fatNum(f.getAttribute('used_m')),
    })).filter((f) => f.gramas > 0 || f.metros > 0);
    const objs = [...pl.querySelectorAll('object')].filter((o) => String(o.getAttribute('skipped')).toLowerCase() !== 'true');
    const nomes = [...new Set(objs.map((o) => String(o.getAttribute('name') || '').replace(/\.(stl|3mf|obj|step|stp)$/i, '').trim()).filter(Boolean))];
    placas.push({ idx, segundos: Math.round(fatNum(meta.prediction)) || 0, pesoTotal: fatNum(meta.weight), filamentos: fil, pecas: Math.max(1, objs.length), nomes });
  }
  if (!placas.length) { const e = new Error('nao_fatiado'); e.codigo = 'nao_fatiado'; throw e; }

  // completa o que faltar lendo o cabeçalho do G-code que vai dentro do arquivo
  for (const pl of placas) {
    if (pl.segundos > 0 && (pl.filamentos.length || pl.pesoTotal > 0)) continue;
    const g = por(new RegExp('(^|/)Metadata/plate_' + pl.idx + '\\.gcode$', 'i'));
    if (!g) continue;
    try {
      const txt = dec.decode(await fatZipLer(file, g, FAT_PONTA_GCODE));
      const r = fatParseGcode(txt);
      if (!pl.segundos) pl.segundos = r.segundos;
      if (!pl.filamentos.length && r.gramas.length) pl.filamentos = r.gramas.map((gr, i) => ({ tipo: r.tipos[i] || r.tipos[0] || '', cor: '', gramas: gr, metros: NaN }));
    } catch (e) { /* segue com o que tem */ }
  }
  // miniatura de cada placa
  for (const pl of placas) {
    const png = por(new RegExp('(^|/)Metadata/plate_' + pl.idx + '\\.png$', 'i'));
    if (png && png.desc <= 3 * 1024 * 1024) { try { pl.miniatura = await fatZipLer(file, png, 3 * 1024 * 1024); } catch (e) { pl.miniatura = null; } }
  }
  const base = String(file.name || '').replace(/\.gcode\.3mf$/i, '').replace(/\.3mf$/i, '');
  return { formato: '3mf', fatiador: hdr['X-BBL-Client-Version'] || hdr['X-BBL-Client-Type'] ? 'Bambu Studio / OrcaSlicer' : '3MF fatiado', arquivo: file.name, base, placas };
}

// ---------------------------------------------------------------- ponto de entrada da leitura
// Devolve { formato, fatiador, arquivo, base, placas: [{ idx, segundos, filamentos:[{tipo,cor,gramas}], pecas, nomes, miniatura, avisos }] }
async function fatiadorLerArquivo(file) {
  const nome = String(file.name || '');
  if (/\.bgcode$/i.test(nome)) { const e = new Error('bgcode'); e.codigo = 'bgcode'; throw e; }
  if (/\.3mf$/i.test(nome)) return await fatParse3mf(file);
  if (/\.(gcode|gco|gc|nc|ngc)$/i.test(nome)) {
    const txt = await fatLerPontasGcode(file);
    const r = fatParseGcode(txt);
    if (!r.segundos && !r.gramas.length) { const e = new Error('gcode_sem_dados'); e.codigo = 'gcode_sem_dados'; throw e; }
    const base = nome.replace(/\.[^.]+$/, '');
    const fil = r.gramas.map((g, i) => ({ tipo: r.tipos[i] || r.tipos[0] || '', cor: '', gramas: g }));
    return { formato: 'gcode', fatiador: r.fatiador || 'G-code', arquivo: nome, base, placas: [{ idx: 1, segundos: r.segundos, filamentos: fil, pecas: 1, nomes: [], miniatura: null, avisos: r.avisos }] };
  }
  const e = new Error('tipo'); e.codigo = 'tipo'; throw e;
}

function fatMensagemErro(e) {
  const c = e && e.codigo;
  if (c === 'nao_fatiado') return 'Este arquivo .3mf é só o modelo, sem fatiar: ele não tem tempo nem consumo de filamento.\n\nNo Bambu Studio ou Orca: clique em "Fatiar placa" e depois em Arquivo → Exportar → "Exportar arquivo fatiado" (.gcode.3mf) ou "Exportar G-code".';
  if (c === 'sem_modelo') return 'Este arquivo não parece ser um 3MF válido.';
  if (c === 'bgcode') return 'Este é um G-code binário (.bgcode). Desligue "G-code binário" nas configurações da impressora do PrusaSlicer e exporte de novo como .gcode.';
  if (c === 'gcode_sem_dados') return 'Não encontrei o tempo nem o consumo de filamento neste G-code. Ele precisa ter sido gerado por um fatiador (Bambu Studio, Orca, PrusaSlicer, Cura...) com as estimativas ligadas.';
  if (c === 'tipo') return 'Escolha um arquivo .gcode ou .3mf (fatiado).';
  return 'Não consegui ler este arquivo: ' + ((e && e.message) || e);
}

// ---------------------------------------------------------------- material do programa para o tipo do fatiador
function fatMaterialId(tipo) {
  const mats = (state && state.settings && state.settings.materiais) || [];
  const t = fatTipoNorm(tipo);
  if (t) {
    const exato = mats.find((m) => fatTipoNorm(m.nome) === t);
    if (exato) return { id: exato.id, nome: exato.nome, exato: true };
    const parte = mats.find((m) => fatTipoNorm(m.nome).includes(t) || (t.length >= 3 && t.includes(fatTipoNorm(m.nome))));
    if (parte) return { id: parte.id, nome: parte.nome, exato: true };
  }
  const p = mats[0];
  return { id: p ? p.id : '', nome: p ? p.nome : '', exato: !t };
}

// Junta filamentos do mesmo material e devolve { grupos:[{materialId,nome,gramas}] (maior primeiro), avisos }
function fatAgrupar(filamentos) {
  const avisos = []; const mapa = new Map();
  for (const f of filamentos) {
    if (!(f.gramas > 0)) continue;
    const m = fatMaterialId(f.tipo);
    if (!m.exato && f.tipo) avisos.push(`Material "${f.tipo}" não está cadastrado: usei "${m.nome}". Cadastre-o em Configurações → Materiais se quiser o custo certo.`);
    const g = mapa.get(m.id) || { materialId: m.id, nome: m.nome, gramas: 0 };
    g.gramas += f.gramas; mapa.set(m.id, g);
  }
  const grupos = [...mapa.values()].sort((a, b) => b.gramas - a.gramas);
  return { grupos, avisos: [...new Set(avisos)] };
}

const fatFmtTempo = (seg) => { const min = Math.round(seg / 60); const h = Math.floor(min / 60), m = min % 60; return (h ? h + ' h ' : '') + m + ' min'; };

// ---------------------------------------------------------------- cores
function fatHexNorm(c) { const m = String(c || '').match(/#?([0-9a-f]{6})/i); return m ? '#' + m[1].toUpperCase() : ''; }
const fatSemAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// "#FF0000" -> "Vermelho" (nome da cor mais parecida, em português). '' se não houver cor.
function fatNomeCor(hex) {
  const h = fatHexNorm(hex); if (!h) return '';
  const r = parseInt(h.slice(1, 3), 16) / 255, g = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hu = 0;
  if (d) { hu = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hu = (hu * 60 + 360) % 360; }
  if (l < 0.13) return 'Preto';
  if (l > 0.9 && s < 0.35) return 'Branco';
  if (s < 0.14) return l > 0.78 ? 'Branco' : 'Cinza';
  if (hu >= 15 && hu < 50 && l < 0.36) return 'Marrom';
  if (hu >= 20 && hu < 60 && s < 0.55 && l > 0.72) return 'Bege';
  if (hu < 15 || hu >= 345) return l > 0.75 ? 'Rosa' : 'Vermelho';
  if (hu < 42) return 'Laranja';
  if (hu < 70) return 'Amarelo';
  if (hu < 165) return 'Verde';
  if (hu < 200) return 'Ciano';
  if (hu < 255) return 'Azul';
  if (hu < 290) return 'Roxo';
  if (hu < 320 && l < 0.4) return 'Roxo';
  return 'Rosa';
}

// ---------------------------------------------------------------- várias bandejas -> um conjunto só
// Soma tempo e gramas das bandejas marcadas; filamentos iguais (mesmo tipo e mesma cor) viram uma linha só.
function fatJuntarPlacas(res, marcadas) {
  const pls = res.placas.filter((_, i) => marcadas.has(i));
  const mapa = new Map(); let segundos = 0; const avisos = []; const nomes = [];
  let miniatura = null;
  pls.forEach((p) => {
    segundos += p.segundos || 0;
    (p.avisos || []).forEach((a) => avisos.push(a));
    (p.nomes || []).forEach((n) => nomes.push(n));
    if (!miniatura && p.miniatura && p.miniatura.length) miniatura = p.miniatura;
    p.filamentos.forEach((f) => {
      if (!(f.gramas > 0)) return;
      const cor = fatHexNorm(f.cor); const chave = fatTipoNorm(f.tipo) + '|' + cor;
      const x = mapa.get(chave) || { chave, tipo: f.tipo || '', cor, corNome: fatNomeCor(cor), gramas: 0 };
      x.gramas += f.gramas; mapa.set(chave, x);
    });
  });
  const filamentos = [...mapa.values()].sort((a, b) => b.gramas - a.gramas);
  const nCores = new Set(filamentos.map((f) => f.cor).filter(Boolean)).size;
  return { segundos, filamentos, nCores, avisos: [...new Set(avisos)], nomes: [...new Set(nomes)], miniatura, pecas: pls.length === 1 ? pls[0].pecas : 0, nPlacas: pls.length };
}

const fatNomeNovo = (tipo, corNome) => [String(tipo || 'PLA').trim() || 'PLA', corNome].filter(Boolean).join(' ');

// Material do programa para um filamento do arquivo: { id, nome, criar, base, aviso }
//  1) já existe "PLA Vermelho" (nome com o tipo e a cor, ou cor cadastrada parecida) -> usa;  2) peça com várias cores -> sugere criar "PLA Vermelho" com o preço do PLA;
//  3) peça de uma cor só (ou arquivo sem cor) -> usa o material do tipo (PLA), sem encher a lista de cores.
function fatSugerirMaterial(f, multiCor) {
  const mats = (state && state.settings && state.settings.materiais) || [];
  const t = fatTipoNorm(f.tipo), cn = fatSemAcento(f.corNome);
  const base = fatMaterialId(f.tipo);
  if (cn) {
    const achou = mats.find((m) => {
      const nome = fatSemAcento(m.nome); const nomeNorm = fatTipoNorm(m.nome);
      const tipoOk = !t || nomeNorm.includes(t);
      return tipoOk && (nome.includes(cn) || (corHexValida(m.cor) && fatNomeCor(m.cor) === f.corNome));
    });
    if (achou) return { id: achou.id, nome: achou.nome, criar: false, base };
    if (multiCor && base.exato && f.tipo) return { id: '', nome: fatNomeNovo(f.tipo, f.corNome), criar: true, base };
  }
  return { id: base.id, nome: base.nome, criar: false, base, aviso: (!base.exato && f.tipo) ? `Material "${f.tipo}" não está cadastrado: usei "${base.nome}". Cadastre-o em Configurações → Materiais se quiser o custo certo.` : '' };
}

// Cria no cadastro o material de uma cor nova (mesmo preço/rolo/perda do material do tipo) e devolve o id.
function fatCriarMaterial(nome, cor, baseId) {
  const mats = state.settings.materiais;
  const ja = mats.find((m) => fatSemAcento(m.nome) === fatSemAcento(nome));
  if (ja) { if (!corHexValida(ja.cor) && cor) ja.cor = cor; return ja.id; }
  const b = mats.find((m) => m.id === baseId) || mats[0] || { custoRolo: 110, pesoRolo: 1000, perdaPct: 0 };
  const m = { id: 'mat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), nome, custoRolo: b.custoRolo, pesoRolo: b.pesoRolo, perdaPct: b.perdaPct || 0 };
  if (cor) m.cor = cor;
  mats.push(m);
  return m.id;
}

// ---------------------------------------------------------------- aplicar no formulário do produto
async function fatSalvarMiniatura(bytes) {
  const nome = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
  try { await Neutralino.filesystem.createDirectory(imagesDir); } catch (e) { /* já existe */ }
  await Neutralino.filesystem.writeBinaryFile(imagesDir + '/' + nome, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  await Neutralino.filesystem.getStats(imagesDir + '/' + nome);
  return nome;
}

let fatImportouNesteProduto = false;   // vira true depois da 1ª importação; a próxima já vem marcada para SOMAR

// ag = { segundos, pecas, nomes, miniatura, nPlacas }; linhas = [{ materialId, gramas }] (já resolvidas); opc = { nome, foto, somar, base }
async function fatiadorAplicar(res, ag, linhas, opc) {
  const campo = (id) => document.getElementById(id);
  const ev = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));
  const r1 = (n) => Math.round(n * 10) / 10;

  if (opc.nome && !campo('obj-nome').value.trim()) {
    const n = (ag.nPlacas === 1 && ag.nomes && ag.nomes.length === 1 ? ag.nomes[0] : res.base) || 'Peça importada';
    campo('obj-nome').value = n;
  }
  const soma = (arr) => { const m = new Map(); arr.forEach((l) => { const x = m.get(l.materialId); if (x) x.gramas += l.gramas; else m.set(l.materialId, { ...l }); }); return [...m.values()]; };
  if (linhas.length) {
    let todas;
    if (opc.somar) {
      const g0 = pnum(campo('obj-gramas').value) || 0;
      const atuais = [];
      if (g0 > 0) atuais.push({ materialId: campo('obj-material').value, gramas: g0, horasImpressao: 0 });
      (materiaisExtrasTemp || []).forEach((x) => { if (x.materialId && (x.gramas > 0 || x.horasImpressao > 0)) atuais.push({ materialId: x.materialId, gramas: Number(x.gramas) || 0, horasImpressao: Number(x.horasImpressao) || 0 }); });
      const mapa = new Map(); atuais.forEach((x) => { const y = mapa.get(x.materialId); if (y) { y.gramas += x.gramas; y.horasImpressao += x.horasImpressao; } else mapa.set(x.materialId, { ...x }); });
      linhas.forEach((l) => { const y = mapa.get(l.materialId); if (y) y.gramas += l.gramas; else mapa.set(l.materialId, { materialId: l.materialId, gramas: l.gramas, horasImpressao: 0 }); });
      todas = [...mapa.values()];
    } else {
      todas = soma(linhas).sort((a, b) => b.gramas - a.gramas).map((l) => ({ ...l, horasImpressao: 0 }));
    }
    const [principal, ...extras] = todas;
    campo('obj-gramas').value = r1(principal.gramas); ev(campo('obj-gramas'));
    if (principal.materialId) campo('obj-material').value = principal.materialId;
    materiaisExtrasTemp = extras.map((g) => ({ materialId: g.materialId, gramas: r1(g.gramas), horasImpressao: g.horasImpressao || 0 }));
    renderMateriaisExtras();
  }
  if (ag.segundos > 0) {
    const atual = opc.somar ? ((pnum(campo('obj-horasImpressaoH').value) || 0) * 60 + (pnum(campo('obj-horasImpressaoMin').value) || 0)) : 0;
    const min = Math.max(1, Math.round(ag.segundos / 60) + Math.round(atual));
    campo('obj-horasImpressaoH').value = Math.floor(min / 60); ev(campo('obj-horasImpressaoH'));
    campo('obj-horasImpressaoMin').value = min % 60; ev(campo('obj-horasImpressaoMin'));
  }
  if (!opc.somar && ag.pecas > 1) { campo('obj-pecasLote').value = ag.pecas; ev(campo('obj-pecasLote')); }
  if (opc.foto && ag.miniatura && ag.miniatura.length) {
    try { currentFotoFilename = await fatSalvarMiniatura(ag.miniatura); await updateFotoPreview(); }
    catch (e) { console.error('Falha ao salvar a miniatura', e); }
  }
  fatImportouNesteProduto = true;
  updatePricePanel();
}

// ---------------------------------------------------------------- janela de confirmação
function fatiadorMostrarResumo(res) {
  const m = gModal('Importar do fatiador', 620);
  const marcadas = new Set(res.placas.map((_, i) => i));   // por padrão, todas as bandejas
  const escolha = {};                                       // chave do filamento -> id do material | '__novo__'
  const jaTemFoto = !!currentFotoFilename;
  const g0 = pnum(document.getElementById('obj-gramas').value) || 0;
  const t0 = (pnum(document.getElementById('obj-horasImpressaoH').value) || 0) * 60 + (pnum(document.getElementById('obj-horasImpressaoMin').value) || 0);
  const jaTemDados = g0 > 0 || t0 > 0 || (materiaisExtrasTemp || []).some((x) => x.gramas > 0);
  let modoSomar = jaTemDados && fatImportouNesteProduto;
  const r1 = (n) => Math.round(n * 10) / 10;
  const matsOpts = (selId, sug) => {
    const mats = state.settings.materiais || [];
    return mats.map((x) => `<option value="${fatEsc(x.id)}"${selId === x.id ? ' selected' : ''}>${fatEsc(x.nome)}</option>`).join('')
      + (sug.criar ? `<option value="__novo__"${selId === '__novo__' ? ' selected' : ''}>➕ Criar “${fatEsc(sug.nome)}” (mesmo preço do ${fatEsc(sug.base.nome)})</option>` : '');
  };
  const corpo = () => {
    const ag = fatJuntarPlacas(res, marcadas);
    const multiCor = ag.nCores > 1;
    const avisos = [...ag.avisos];
    if (!ag.segundos) avisos.push('Não encontrei o tempo de impressão: preencha à mão.');
    if (!ag.filamentos.length) avisos.push('Não encontrei o consumo de filamento: preencha as gramas à mão.');
    if (ag.filamentos.length > 1) avisos.push('Mais de uma cor na bandeja: as gramas e o tempo incluem a purga da troca de cor da bandeja inteira. Para vender várias unidades, fatie a quantidade que vai imprimir e cadastre como produto novo (veja o aviso no produto).');
    if (ag.nPlacas > 1) avisos.push('Várias bandejas: o tempo e as gramas são somados; “Peças por lote” não é alterado (confira se precisa).');
    const sugs = ag.filamentos.map((f) => { const s = fatSugerirMaterial(f, multiCor); if (s.aviso) avisos.push(s.aviso); return s; });
    ag.filamentos.forEach((f, i) => { if (escolha[f.chave] === undefined || (escolha[f.chave] === '__novo__' && !sugs[i].criar)) escolha[f.chave] = sugs[i].criar ? '__novo__' : sugs[i].id; });
    const total = ag.filamentos.reduce((s, f) => s + f.gramas, 0);
    const nomeSug = (ag.nPlacas === 1 && ag.nomes.length === 1 ? ag.nomes[0] : res.base) || '';
    const temMini = !!ag.miniatura;
    m.body.innerHTML = `
      <p class="hint">${fatEsc(res.fatiador)} · arquivo <strong>${fatEsc(res.arquivo)}</strong></p>
      ${res.placas.length > 1 ? `<fieldset class="fat-placas"><legend>Bandejas a importar</legend>
        <div class="fat-placas-acoes"><button type="button" class="ghost-btn small" data-fat-todas="1">Marcar todas</button> <button type="button" class="ghost-btn small" data-fat-todas="0">Desmarcar</button></div>
        ${res.placas.map((p, i) => `<label class="linha fat-foto"><input type="checkbox" data-fat-placa="${i}"${marcadas.has(i) ? ' checked' : ''}> Bandeja ${p.idx}${p.nomes && p.nomes.length ? ' — ' + fatEsc(p.nomes.join(', ').slice(0, 60)) : ''} <small>(${p.segundos ? fatEsc(fatFmtTempo(p.segundos)) : 'sem tempo'} · ${nv(r1(p.filamentos.reduce((s, f) => s + f.gramas, 0)))} g)</small></label>`).join('')}
      </fieldset>` : ''}
      <table class="fat-tab"><tbody>
        <tr><th>Nome sugerido</th><td>${fatEsc(nomeSug) || '—'}</td></tr>
        <tr><th>Tempo de impressão${ag.nPlacas > 1 ? ' (soma)' : ''}</th><td>${ag.segundos ? fatEsc(fatFmtTempo(ag.segundos)) : '—'}</td></tr>
        <tr><th>Filamento por cor</th><td>${ag.filamentos.length ? `<div class="fat-fils">${ag.filamentos.map((f, i) => `<div class="fat-fil"><span class="fat-fil-nome">${f.cor ? `<span class="cor-ponto" style="background:${f.cor}"></span>` : ''}${fatEsc(f.tipo || 'Filamento')}${f.corNome ? ' · ' + fatEsc(f.corNome) : ''}: <strong>${nv(r1(f.gramas))} g</strong></span>
            <select data-fat-mat="${fatEsc(f.chave)}" aria-label="Material para ${fatEsc(f.tipo)} ${fatEsc(f.corNome)}">${matsOpts(escolha[f.chave], sugs[i])}</select></div>`).join('')}</div>${ag.filamentos.length > 1 ? `<small>Total: ${nv(r1(total))} g</small>` : ''}` : '—'}</td></tr>
        ${ag.nPlacas === 1 ? `<tr><th>Peças na bandeja</th><td>${ag.pecas}${ag.pecas > 1 ? ' <small>(vai em “Peças por lote”; tempo e gramas são da bandeja inteira)</small>' : ''}</td></tr>` : ''}
      </tbody></table>
      ${jaTemDados ? `<fieldset class="fat-placas"><legend>O produto já tem tempo/gramas preenchidos</legend>
        <label class="linha fat-foto"><input type="radio" name="fat-modo" value="somar"${modoSomar ? ' checked' : ''}> <span><strong>Somar</strong> ao que já está (tempo e gramas; cores iguais se juntam, cores novas viram uma linha nova)</span></label>
        <label class="linha fat-foto"><input type="radio" name="fat-modo" value="trocar"${modoSomar ? '' : ' checked'}> <span><strong>Substituir</strong> pelo que está no arquivo</span></label></fieldset>` : ''}
      ${temMini ? `<label class="linha fat-foto"><input type="checkbox" id="fat-foto"${jaTemFoto ? '' : ' checked'}> Usar a miniatura do fatiador como foto${jaTemFoto ? ' <small>(troca a foto atual)</small>' : ''}</label>` : ''}
      ${avisos.length ? `<div class="g-alert g-alert-amber">${[...new Set(avisos)].map(fatEsc).join('<br>')}</div>` : ''}
      <p class="hint">${multiCor ? 'Como a peça tem várias cores, sugeri uma linha por cor (cada uma com o preço do seu rolo). ' : ''}Isto só preenche os campos do produto: você confere e salva como de costume.</p>`;
    m.body.querySelectorAll('[data-fat-placa]').forEach((c) => c.addEventListener('change', () => { if (c.checked) marcadas.add(Number(c.dataset.fatPlaca)); else marcadas.delete(Number(c.dataset.fatPlaca)); corpo(); }));
    m.body.querySelectorAll('[data-fat-todas]').forEach((b) => b.addEventListener('click', () => { marcadas.clear(); if (b.dataset.fatTodas === '1') res.placas.forEach((_, i) => marcadas.add(i)); corpo(); }));
    m.body.querySelectorAll('[data-fat-mat]').forEach((s) => s.addEventListener('change', () => { escolha[s.dataset.fatMat] = s.value; }));
    m.body.querySelectorAll('input[name="fat-modo"]').forEach((r) => r.addEventListener('change', () => { modoSomar = r.value === 'somar'; }));
    if (btnOk) btnOk.disabled = !marcadas.size;
    ultimo = { ag, sugs };
  };
  let ultimo = null; let btnOk = null;
  corpo();
  gBotao(m.footer, 'Cancelar', 'ghost-btn', m.fechar);
  btnOk = gBotao(m.footer, 'Preencher o produto', 'primary-btn', async () => {
    if (!ultimo || !marcadas.size) return;
    const { ag, sugs } = ultimo;
    const chk = m.body.querySelector('#fat-foto');
    const somar = jaTemDados && modoSomar;
    m.fechar();
    try {
      const linhas = [];
      let criou = false;
      ag.filamentos.forEach((f, i) => {
        let id = escolha[f.chave];
        if (id === '__novo__') { id = fatCriarMaterial(sugs[i].nome, f.cor, sugs[i].base.id); criou = true; }
        if (!id) id = sugs[i].id;
        linhas.push({ materialId: id, gramas: f.gramas });
      });
      if (criou) {
        try { if (typeof renderMateriaisList === 'function') renderMateriaisList(); } catch (e) { /* ignora */ }
        if (typeof refreshObjMaterialOptions === 'function') refreshObjMaterialOptions();
        scheduleSave();
      }
      await fatiadorAplicar(res, ag, linhas, { nome: true, foto: !!(chk && chk.checked), somar });
    } catch (e) { console.error('Importar do fatiador', e); alert('Não consegui preencher o produto: ' + ((e && e.message) || e)); }
  });
  btnOk.disabled = !marcadas.size;
}

// ---------------------------------------------------------------- botão
function fatiadorAoAbrirModal() {
  fatImportouNesteProduto = false;
  const b = document.getElementById('btn-importar-fatiador'); if (!b) return;
  const lib = typeof recursoLiberado === 'function' ? recursoLiberado('fatiador') : true;
  b.innerHTML = 'Importar do fatiador (.gcode / .3mf)' + (lib ? '' : ' ' + (typeof recursoSeloHtml === 'function' ? recursoSeloHtml() : ''));
}

function fatiadorIniciar() {
  const b = document.getElementById('btn-importar-fatiador'); const inp = document.getElementById('obj-fatiador-input');
  if (!b || !inp) return;
  b.addEventListener('click', () => {
    if (typeof podeEditar === 'function' && !podeEditar()) return;
    if (typeof guardaRecurso === 'function' && !guardaRecurso('fatiador')) return;
    inp.click();
  });
  inp.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { fatiadorMostrarResumo(await fatiadorLerArquivo(file)); }
    catch (err) { if (!(err && err.codigo)) console.error('Importar do fatiador', err); alert(fatMensagemErro(err)); }
  });
}
fatiadorIniciar();
