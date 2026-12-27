// ============================================================
// MARCA — identidade visual e textos de marca do programa (Kmada, por Taranto3D).
//
// Trocar logo/assinatura depois = mexer SÓ aqui e nos arquivos das pastas images/ e icons/ (mesmos nomes):
//   images/logo-kmada.png          DRAGÃO INTEIRO + K de metal. Aparece em UM só lugar: a tela de licença/ativação
//                                  (primeira impressão). Mantenha < 150 KB.
//   images/logo-kmada-palavra.png  K com cauda + "mada" em metal (sem dragão). Cabeçalhos maiores: passo 1 da
//                                  abertura (onboarding) e Configurações → Sobre. Mantenha < 150 KB.
//   images/marca-k.png             K com cauda de dragão (128 px, exibido a ~38 px): símbolo do dia a dia (menu lateral).
//   images/taranto3d.png           Logo da Taranto3D (escudo + nome, vertical, ~160 px na tela). Aparece SÓ em Configurações →
//                                  Sobre, sob o "por". Em todos os outros lugares (menu, licença, abertura, Ajuda) fica só o
//                                  texto "por Taranto3D". Se o arquivo não existir, o Sobre também mostra só o texto.
//   icons/appIcon.png              ícone da janela (256 px: K com cauda sobre fundo grafite arredondado)
//   icons/favicon.png              ícone pequeno (64 px, mesmo desenho)
// As CORES ficam em app.css (bloco ":root", seção "Paleta da marca").
//
// O NOME do produto (Kmada) vem de produto.js (PRODUTO.nome) — não é repetido aqui.
// O PDF do orçamento NÃO usa nada daqui: é o documento do aluno, com a marca dele.
// ============================================================
const MARCA = {
  assinaturaPrefixo: 'por',
  assinatura: 'Taranto3D',
  subnome: 'Custos, preços e orçamentos de impressão 3D, de forma fácil e prática.',
  subnomeCurto: 'Custos, preços e orçamentos',
  logo: 'images/logo-kmada.png',                  // dragão inteiro: só na tela de licença
  logoPalavra: 'images/logo-kmada-palavra.png',   // K com cauda + "mada": abertura (passo 1) e Sobre
  kCauda: 'images/marca-k.png',                   // K com cauda: menu lateral
  logoAssinatura: 'images/taranto3d.png',
};

function marcaEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// "por Taranto3D". Só o texto, EXCETO onde o contêiner pede o logo (data-marca-assinatura="logo": hoje só Configurações → Sobre).
// O logo nasce escondido até o arquivo ser confirmado; confirmado, o nome em texto sai (o logo já traz o nome) e fica só o "por".
function marcaAssinaturaHtml(comLogo) {
  const txt = `<span class="assinatura-txt">${marcaEsc(MARCA.assinaturaPrefixo)} <strong>${marcaEsc(MARCA.assinatura)}</strong></span>`;
  return comLogo ? txt + `<img class="assinatura-logo" alt="${marcaEsc(MARCA.assinatura)}" hidden />` : txt;
}

// O logo da Taranto3D é opcional: só usamos se o arquivo existir. A sondagem é feita uma vez.
// Em navegador automatizado (testes) não sondamos, para não gerar um 404 de propósito no console.
let _marcaSonda = null;
function marcaSondarLogoAssinatura() {
  if (_marcaSonda) return _marcaSonda;
  _marcaSonda = new Promise((resolve) => {
    if (!MARCA.logoAssinatura) { resolve(false); return; }
    if (navigator.webdriver && !window.__MARCA_SONDAR__) { resolve(false); return; }
    const im = new Image();
    im.onload = () => resolve(true);
    im.onerror = () => resolve(false);
    im.src = MARCA.logoAssinatura;
  });
  return _marcaSonda;
}

// Ícones de linha da marca (SVG, herdam a cor do texto). Único ícone de aviso do programa: use marcaIcone('aviso').
function marcaIcone(nome) {
  if (nome === 'aviso') return '<svg class="ico-aviso" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.4h.01"/></svg>';
  return '';
}

// Preenche as imagens e assinaturas da página. Pode ser chamada de novo depois de redesenhar um bloco.
function marcaAplicar() {
  document.querySelectorAll('img[data-marca-img]').forEach((img) => {
    const arq = MARCA[img.getAttribute('data-marca-img')];
    if (arq && img.getAttribute('src') !== arq) img.setAttribute('src', arq);
  });
  document.querySelectorAll('[data-marca-assinatura]').forEach((el) => { if (!el.firstChild) el.innerHTML = marcaAssinaturaHtml(el.getAttribute('data-marca-assinatura') === 'logo'); });
  if (!document.querySelector('img.assinatura-logo')) return;   // nenhum contêiner pede o logo: nem sondamos o arquivo
  marcaSondarLogoAssinatura().then((ok) => {
    if (!ok) return;
    document.querySelectorAll('img.assinatura-logo').forEach((img) => {
      if (img.getAttribute('src') !== MARCA.logoAssinatura) img.setAttribute('src', MARCA.logoAssinatura);
      img.hidden = false;
      if (img.parentElement) img.parentElement.classList.add('tem-logo');
      const bloco = img.closest('.sobre-marca'); if (bloco) bloco.classList.add('com-logo');   // layout do Sobre com o escudo à direita
    });
  });
}
marcaAplicar();
