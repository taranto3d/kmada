// ============================================================
// Configuração dos PLANOS (Demo / Básico / Premium) — arquivo EDITÁVEL PELO DONO.
//
// Aqui ficam só coisas que mudam com o seu negócio: links de compra/assinatura, textos de preço e e-mail de suporte.
// Nada daqui é segredo (o programa abre estes links no navegador do aluno, só quando ele clica).
// Os limites do Demo e as regras dos planos ficam em planos.js; o servidor de licenças em licenca-config.js (outro arquivo).
//
// REGRAS
//  - Link VAZIO ('') = o programa ESCONDE o botão correspondente (nada quebra e nada aparece "pela metade").
//  - Preço VAZIO ('') = o programa NÃO mostra preço nenhum. O preço que o aluno paga é o da página da Hotmart; o texto abaixo
//    é só um aviso na tela do programa. Se você mudar o preço na Hotmart, lembre de mudar aqui (ou deixe vazio).
//  - Só são aceitos links que comecem com https://  (qualquer outro é ignorado).
//  - Depois de editar este arquivo não precisa rodar nada: basta recompilar (veja RECOMPILAR.md). Não precisa do sincronizar-config.
//
// >>> Todos os valores abaixo são EXEMPLOS/VAZIOS. Troque pelos seus quando for vender. <<<
// ============================================================
const PLANOS_CONFIG = {
  // Links de assinatura/compra (Hotmart). Exemplo de formato: 'https://pay.hotmart.com/XXXXXXXXX'
  links: {
    basico: 'https://pay.hotmart.com/I109155755Y',           // Básico mensal
    premium: 'https://pay.hotmart.com/O109155837P',          // Premium mensal
    basicoAnual: '',      // Básico anual (deixe '' se não vender)
    premiumAnual: '',     // Premium anual (deixe '' se não vender)
    vitalicio: '',        // Premium vitalício (deixe '' se não vender)
    planos: '',           // OPCIONAL: uma página sua com todos os planos. Se preenchida e os links acima estiverem vazios, "Assinar" abre esta.
  },
  // Textos de preço mostrados ao lado de cada plano. Exemplos: 'R$ 12,90 por mês', 'R$ 129 por ano'. Vazio = não mostra.
  precos: {
    basico: 'R$ 12,90 por mês',
    premium: 'R$ 19,90 por mês',
    basicoAnual: '',
    premiumAnual: '',
    vitalicio: '',
  },
  // E-mail (ou texto de contato) do suporte mostrado nas telas de licença. Vazio = usa PRODUTO.suporte (produto.js) ou o texto genérico.
  suporteEmail: '',
};
