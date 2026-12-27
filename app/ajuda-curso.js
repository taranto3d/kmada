// ============================================================
// Ajuda do curso — ÚNICO arquivo para editar os textos dos "?" e o mapa
// campo → módulo do curso.
//
// Os módulos seguem o "Mapa para a ferramenta" da ementa do curso. Se a
// numeração do curso mudar, ajuste MODULOS_CURSO e o campo `curso` de cada
// dica abaixo. Formato de `curso`: [trilha, módulo, 'aula' (opcional; aceita '7.1–7.2')].
// ============================================================

const MODULOS_CURSO = {
  1: {
    nome: 'Trilha 1 · Iniciante',
    modulos: {
      1: 'Impressão 3D para quem vai vender',
      2: 'Anatomia do custo',
      3: 'Medindo peso e tempo no fatiador (e configurando a ferramenta)',
      4: 'Do custo ao preço: markup × margem',
      5: 'Seu primeiro produto, na prática',
      6: 'Onde vender',
      7: 'Orçamento, atendimento e prazos',
      8: 'Formalização (MEI) e direitos de uso de modelos 3D',
    },
  },
  2: {
    nome: 'Trilha 2 · Avançada',
    modulos: {
      1: 'Custo real por lote e taxa de falha',
      2: 'A máquina: depreciação, manutenção e payback',
      3: 'Preço por valor percebido e faixas de cliente',
      4: 'Marketplaces: taxas e frete',
      5: 'Impostos: MEI × Simples Nacional (visão geral)',
      6: 'Ponto de equilíbrio e mix de produtos',
      7: 'Capacidade produtiva, fila e prazos',
      8: 'Política de entrada, sinal e estoque de filamento',
      9: 'Indicadores e reajuste de preços',
    },
  },
};

// "Trilha 1 · Módulo 2 (aula 2.2)" — com o nome do módulo se `comNome`.
function cursoRotulo(ref, comNome) {
  const [t, m, aula] = ref;
  const tr = MODULOS_CURSO[t];
  let s = `Trilha ${t} · Módulo ${m}`;
  if (aula) s += ` (${/[–-]/.test(aula) ? 'aulas' : 'aula'} ${aula})`;
  if (comNome && tr && tr.modulos[m]) s += ` — ${tr.modulos[m]}`;
  return s;
}

// Dicas "?" — chave usada em data-help="..." no HTML e em Q('chave') no JS.
const AJUDA_CAMPOS = {
  negocio: {
    titulo: 'Meu negócio',
    texto: 'Nome, logo e contatos que aparecem nos PDFs de orçamento. Nada disso muda o cálculo de preço.',
    curso: [[1, 7, '7.2']],
  },
  kwh: {
    titulo: 'Custo do kWh',
    texto: 'Preço de cada kWh na sua conta de luz. A impressora consome energia (potência em watts × horas de impressão) e isso entra no custo de cada peça.',
    curso: [[1, 2, '2.2']],
  },
  rolo: {
    titulo: 'Preço e peso do rolo',
    texto: 'O custo por grama é o preço do rolo dividido pelo peso do rolo (ex.: R$ 110 ÷ 1.000 g = R$ 0,11/g). Use o preço que você realmente paga, com frete.',
    curso: [[1, 2, '2.1'], [2, 1, '1.2']],
  },
  perda: {
    titulo: 'Perda de material (%)',
    texto: 'Material que vai para o lixo além da peça: purga, troca de cor e descarte (primeira camada que falhou, restos do rolo). Os gramas do fatiador JÁ incluem os suportes — não conte suportes de novo aqui. O custo (e o filamento necessário) sobe nesse percentual. Deixe 0 se ainda não mediu.',
    curso: [[1, 2, '2.1'], [2, 1, '1.2']],
  },
  gramas: {
    titulo: 'Gramas usadas',
    texto: 'Peso da peça que o fatiador mostra (inclua suportes). Com lote, informe os gramas da mesa inteira.',
    curso: [[1, 3, '3.1']],
  },
  tempo: {
    titulo: 'Tempo de impressão',
    texto: 'O tempo total estimado pelo fatiador (ex.: 2 h 30 min). Ele define a energia e o desgaste da impressora. Com lote, é o tempo da mesa inteira.',
    curso: [[1, 3, '3.1']],
  },
  material_obj: {
    titulo: 'Material do produto',
    texto: 'Escolha o filamento usado. O custo por grama vem do cadastro em Configurações → Materiais.',
    curso: [[1, 2, '2.1']],
  },
  lote: {
    titulo: 'Peças por impressão (lote)',
    texto: 'Se a mesa imprime várias peças iguais de uma vez, informe quantas. Material, energia e desgaste da mesa são divididos entre elas; a mão de obra continua por peça.',
    curso: [[2, 1, '1.1'], [1, 3, '3.3']],
  },
  impressora_w: {
    titulo: 'Consumo da impressora (W)',
    texto: 'Potência média em watts durante a impressão (olhe na etiqueta ou no manual; a média real costuma ser menor que o máximo). Com um medidor de tomada você descobre o valor exato.',
    curso: [[1, 2, '2.2']],
  },
  impressora_preco: {
    titulo: 'Preço da impressora',
    texto: 'Quanto você pagou (ou pagaria hoje) pela impressora. Esse valor é diluído nas horas de vida útil para cobrir o desgaste.',
    curso: [[1, 2, '2.2'], [2, 2, '2.1']],
  },
  impressora_vida: {
    titulo: 'Vida útil (horas)',
    texto: 'Quantas horas de impressão você espera da máquina até trocar. Depreciação por hora = preço ÷ vida útil. Impressoras de entrada costumam ser usadas por alguns milhares de horas.',
    curso: [[1, 2, '2.2'], [2, 2, '2.1']],
  },
  manutencao: {
    titulo: 'Manutenção (R$/hora)',
    texto: 'Reserva por hora de impressão para bico, correia, mesa e peças que se gastam. Se não quiser considerar, deixe 0.',
    curso: [[2, 2, '2.2']],
  },
  hora: {
    titulo: 'Valor da hora de trabalho',
    texto: 'Quanto vale o seu tempo. Multiplica os minutos de pós-processamento, embalagem e atendimento de cada peça. Não deixe em zero: seu tempo também custa.',
    curso: [[1, 2, '2.3']],
  },
  posproc: {
    titulo: 'Mão de obra por peça',
    texto: 'Minutos que VOCÊ gasta por peça fora da impressão: remover suportes, lixar, montar, embalar e atender o cliente. Impressão rodando sozinha não conta como mão de obra.',
    curso: [[1, 2, '2.3']],
  },
  caixa: {
    titulo: 'Embalagem',
    texto: 'Caixa, plástico-bolha, fita e etiqueta. Cadastre tamanhos com o custo médio de cada um ou informe um custo personalizado no produto.',
    curso: [[1, 2, '2.4']],
  },
  ferragens: {
    titulo: 'Parafusos, ímãs e insumos',
    texto: 'Itens que não são filamento: parafusos, ímãs, argolas, LEDs… Cadastre o custo unitário em Configurações e informe a quantidade em cada produto.',
    curso: [[1, 2, '2.4']],
  },
  outros: {
    titulo: 'Outros custos',
    texto: 'Qualquer custo extra desta peça: tinta, cola, cartão de agradecimento, taxa de um modelo comprado etc. Informe o valor por peça.',
    curso: [[1, 2, '2.4']],
  },
  frete: {
    titulo: 'Frete',
    texto: 'Se marcar “incluir frete no preço”, o frete entra no custo e é diluído no preço. Se não marcar, ele aparece à parte no total pago pelo cliente.',
    curso: [[1, 2, '2.4'], [2, 4, '4.3']],
  },
  aluguel: {
    titulo: 'Custos fixos',
    texto: 'Aluguel, internet, MEI, assinatura de programas… O total do mês é dividido pelas peças produzidas por mês e entra no custo de cada peça.',
    curso: [[2, 6, '6.1']],
  },
  pecasmes: {
    titulo: 'Peças por mês',
    texto: 'Estimativa de quantas peças você produz por mês. Quanto mais peças, menor o custo fixo por peça. Seja realista: comece com o que vendeu nos últimos meses.',
    curso: [[2, 6, '6.2']],
  },
  falha: {
    titulo: 'Taxa de falha',
    texto: 'Percentual extra para cobrir impressões que dão errado (descolou, entupiu, quebrou). Conte quantas peças falharam em 20 impressões para achar o seu número.',
    curso: [[2, 1, '1.2']],
  },
  devolucao: {
    titulo: 'Devoluções',
    texto: 'Reserva para trocas e reembolsos. Venda direta tem poucos casos; em marketplaces é mais comum. Só ative se você já teve devoluções ou vende em marketplace.',
    curso: [[2, 4, '4.3']],
  },
  margem: {
    titulo: 'Margem desejada',
    texto: 'Percentual somado ao custo de produção para formar o preço (markup). Atenção: 100% sobre o custo é lucro de 50% do preço. Veja o quadro “Margem real” no resumo de cada produto.',
    curso: [[1, 4, '4.1']],
  },
  imposto: {
    titulo: 'Impostos e taxas de venda',
    texto: 'Percentual que “sai” do que o cliente paga: imposto do Simples, taxa de marketplace, taxa da maquininha ou do Pix. Some tudo o que for cobrado em cima da venda.',
    curso: [[1, 4, '4.2'], [2, 4], [2, 5]],
  },
  impostoModo: {
    titulo: 'Imposto “por dentro”',
    texto: 'Desligado: o % é somado ao preço (preço × (1 + %)). Ligado: o % é calculado sobre o preço final, como acontece de verdade (preço ÷ (1 − %)) — o valor cobrado sobe um pouco, mas o imposto não come a sua margem.',
    curso: [[1, 4, '4.2']],
  },
  impostoRenda: {
    titulo: 'Imposto de renda (informativo)',
    texto: 'Usado só para mostrar o lucro líquido estimado depois do imposto de renda; não muda o preço. Para MEI, normalmente deixe 0 e converse com seu contador.',
    curso: [[2, 5, '5.3']],
  },
  precoReal: {
    titulo: 'Preço de venda',
    texto: 'Começa na sugestão calculada (custo + margem). Você pode digitar o preço que realmente cobra; o programa lembra o markup e recalcula se o custo mudar. Se o custo mudar, o programa avisa que o preço precisa ser atualizado na sua loja (veja “Aviso de reajuste”).',
    curso: [[1, 4, '4.3'], [2, 3], [2, 9, '9.2–9.3']],
  },
  reajuste: {
    titulo: 'Aviso de reajuste de preço',
    texto: 'Cada produto guarda o último preço que você confirmou na sua loja/anúncio (o “preço publicado”). Se um custo mudar (filamento, ímã ou parafuso, energia, sua hora, margem…), o preço calculado deixa de bater: o produto entra em “Preços para reajustar” (Orçamentos e Pedidos), com o motivo e a diferença por peça. Atualize o preço na loja e marque “Já atualizei”. Não anuncia este produto? Desmarque “Acompanhar reajuste”. Exemplos não geram aviso.',
    curso: [[2, 9, '9.2–9.3']],
  },
  desenvolvimento: {
    titulo: 'Custo de desenvolvimento',
    texto: 'Tempo gasto modelando ou ajustando esta peça. É só informativo (não entra no preço), mas ajuda a decidir se vale vender projetos sob medida.',
    curso: [[2, 3, '3.3']],
  },
  validade: {
    titulo: 'Validade do orçamento',
    texto: 'Quantos dias o preço vale. Depois disso o orçamento aparece como “vencido” e você pode reajustar (filamento e dólar mudam).',
    curso: [[1, 7, '7.1']],
  },
  entrada: {
    titulo: 'Entrada (%)',
    texto: 'Parte paga na aprovação do orçamento (sinal). O QR Code Pix do PDF pode levar só o valor da entrada; o restante é pago na entrega.',
    curso: [[1, 7, '7.1–7.2'], [2, 8, '8.1']],
  },
  prazo: {
    titulo: 'Prazo de entrega',
    texto: '“Sugerir” estima, em DIAS CORRIDOS (contando fins de semana), pelo tempo de impressão dos itens, a capacidade de produção (impressoras × horas por dia) e 1 dia para acabamento. É o mesmo critério da “Entrega prevista” do pedido. Ajuste conforme a sua fila.',
    curso: [[1, 7, '7.3'], [2, 7]],
  },
  pix: {
    titulo: 'Pix no PDF',
    texto: 'Informe a chave Pix, o nome e a cidade do recebedor (como estão no banco). O PDF ganha um QR Code com “copia e cola”. ATENÇÃO: se a chave for o seu TELEFONE, digite com +55 e DDD (ex.: +5511988887777) — o programa avisa e completa o +55 quando reconhece um telefone, e confere CPF, CNPJ, e-mail e chave aleatória (máximo de 77 caracteres). Confira sempre pagando R$ 0,01 para você mesmo antes de enviar ao cliente.',
    curso: [[1, 7, '7.1–7.2'], [2, 8, '8.2']],
  },
  termos: {
    titulo: 'Termos e garantia',
    texto: 'Texto curto no PDF: garantia contra defeito de impressão, política de troca, prazos. Escreva só o que você consegue cumprir. Há um modelo em materiais do curso.',
    curso: [[1, 7, '7.4']],
  },
  capacidade: {
    titulo: 'Capacidade de produção',
    texto: 'Impressoras trabalhando × horas de impressão por dia = horas de produção por dia. É com esse número que o programa estima prazos e o tempo para zerar a fila de pedidos.',
    curso: [[2, 7, '7.1']],
  },
  filamento: {
    titulo: 'Filamento necessário × disponível',
    texto: 'Informe quantos gramas você tem de cada material (some os rolos). O programa soma o que os pedidos em andamento vão gastar e avisa se não der. Não controla rolo por rolo.',
    curso: [[2, 8, '8.3']],
  },
  painel: {
    titulo: 'Painel',
    texto: 'Mostra, por mês, faturamento, custo estimado, lucro, ticket médio e produtos mais vendidos dos orçamentos aprovados.',
    curso: [[2, 9, '9.1']],
  },
  pastaDados: {
    titulo: 'Pasta dos dados',
    texto: 'Onde ficam seus dados. Escolher uma pasta do Google Drive/OneDrive dá uma cópia na nuvem, mas use em um computador por vez.',
    curso: [[1, 3]],
  },
  backup: {
    titulo: 'Backups',
    texto: 'Uma cópia diária automática (14 últimas) na pasta “backups”, mais exportar/importar manual. Guarde também uma cópia fora do computador de vez em quando.',
    curso: [[1, 3]],
  },
  comoUsarAjuda: {
    titulo: 'Os balões de ajuda',
    texto: 'Este balão “?” aparece ao lado dos campos: clique para ler o que o campo significa. Esc ou um clique fora fecha.',
    curso: [],
  },
  licencaModelos: {
    titulo: 'Modelos 3D de terceiros',
    texto: 'Antes de vender uma peça cujo modelo você baixou, confira a licença do modelo: muitas proíbem uso comercial.',
    curso: [[1, 8, '8.2']],
  },
  // ---- Gestão (recebimentos, funil, clientes, despesas, MEI) ----
  recebimentos: {
    titulo: 'Recebimentos do pedido',
    texto: 'Cada pagamento que o cliente faz (a entrada, o saldo, uma parcela) vira uma linha: data, valor e forma (Pix, dinheiro, cartão, transferência). O programa soma o que já entrou e mostra quanto falta. A situação do pedido é automática: Pendente (nada recebido), Parcial (recebeu parte), Pago ou Atrasado (passou o vencimento do saldo sem quitar). Em cada recebimento você pode gerar um recibo simples em PDF, com a marca do seu negócio.',
    curso: [[2, 8, '8.1–8.2']],
  },
  vencimento: {
    titulo: 'Vencimento do saldo',
    texto: 'Data limite para o cliente pagar o que falta. Se você não mudar, vale a entrega prevista do pedido. Passou dessa data com saldo em aberto, o pedido aparece como Atrasado em “A receber”.',
    curso: [[2, 8, '8.2']],
  },
  areceber: {
    titulo: 'A receber',
    texto: 'Lista os pedidos que ainda têm saldo: valor do pedido menos o que já foi recebido. Os atrasados vêm primeiro, com uma linha vermelha discreta. “Cobrar” abre uma mensagem pronta de cobrança do saldo, que você copia ou envia pelo WhatsApp.',
    curso: [[2, 8, '8.2']],
  },
  cobrar: {
    titulo: 'Para cobrar',
    texto: 'Orçamentos enviados que o cliente ainda não respondeu depois de alguns dias (o número de dias você muda em Configurações → Gestão). Um lembrete simpático costuma fechar vendas. Ao copiar ou abrir a mensagem, o programa anota o dia da cobrança e deixa o orçamento fora da lista até passar o prazo de novo.',
    curso: [[1, 7, '7.1'], [1, 7, '7.4']],
  },
  reativar: {
    titulo: 'Para reativar',
    texto: 'Clientes que já compraram, mas não voltam há muitos dias (o padrão é 90; mude em Configurações → Gestão). Uma mensagem pronta de reativação lembra que você existe e oferece um novo orçamento. Conta como compra o pedido criado.',
    curso: [[1, 7, '7.4']],
  },
  mensagens: {
    titulo: 'Mensagens prontas',
    texto: 'Modelos de texto para cobrar orçamento, avisar que o pedido ficou pronto, cobrar saldo, pedir avaliação e reativar clientes. Você ajusta o texto antes de enviar e pode editar os modelos em Configurações → Gestão. “Abrir WhatsApp” só abre o navegador quando você clica; nada é enviado sozinho. Sem telefone válido, use “Copiar mensagem”.',
    curso: [[1, 7, '7.4']],
  },
  quadro: {
    titulo: 'Lista ou quadro',
    texto: 'A lista mostra uma linha por orçamento ou pedido. O quadro mostra colunas (rascunho, enviado, aprovado, recusado; ou na fila, imprimindo, pronto, entregue) e você muda a situação com os botões do cartão, ou arrastando o cartão para outra coluna. O programa lembra a sua escolha.',
    curso: [[2, 7, '7.2']],
  },
  despesas: {
    titulo: 'Despesas',
    texto: 'Tudo o que sai do seu bolso para tocar o negócio: filamento, peças, embalagem, frete, DAS, energia, ferramentas. Marque “Repete todo mês” para o que é fixo (DAS, internet). O Painel usa as despesas para calcular o lucro real do mês. Não precisa lançar o que já está no custo de cada produto: aqui vale o dinheiro que realmente saiu.',
    curso: [[2, 6, '6.1'], [2, 9, '9.2']],
  },
  lucroReal: {
    titulo: 'Lucro real do mês',
    texto: 'Regime de caixa: o que você recebeu no mês menos as despesas do mês. O lucro calculado nos orçamentos é uma estimativa (preço menos custo de produção e impostos dos pedidos aprovados). A diferença acontece porque a venda e o recebimento podem cair em meses diferentes, houve descontos, ou algo custou diferente do previsto. Competência é o mês em que a venda foi aprovada, caixa é o mês em que o dinheiro entrou.',
    curso: [[2, 9, '9.1']],
  },
  metaMensal: {
    titulo: 'Meta mensal de faturamento',
    texto: 'Quanto você quer vender (ou receber) por mês. A barra mostra o quanto do mês já foi alcançado. Em Configurações → Gestão você define o valor e se a meta conta o que foi vendido (orçamentos aprovados) ou o que foi recebido.',
    curso: [[2, 6, '6.2'], [2, 9, '9.1']],
  },
  mei: {
    titulo: 'Limite anual do MEI',
    texto: 'O MEI tem um teto de faturamento por ano, e o limite vale sobre a receita bruta (o que você vende), não sobre o lucro. O programa soma o ano e compara com o limite que você digitou em Configurações → Gestão. Se deixar vazio, usa a sugestão do curso: R$ 81.000 até 2026 e, pela Lei Complementar nº 238/2026, R$ 110.000 em 2027 e R$ 140.000 a partir de 2028. Confira o valor vigente no Portal do Empreendedor ou com o contador: este programa não substitui orientação contábil.',
    curso: [[1, 8, '8.1'], [2, 5, '5.1']],
  },
  canais: {
    titulo: 'Canal de venda',
    texto: 'Onde cada pedido nasceu (direto, WhatsApp, Instagram, Shopee, Mercado Livre, feira…). Escolha o canal em cada pedido; o quadro “Vendas por canal” soma os pedidos do mês e mostra quanto cada canal representa. Ajuda a decidir onde investir e quais taxas pesam.',
    curso: [[1, 6, '6.2'], [2, 4, '4.1']],
  },
  csv: {
    titulo: 'Exportar para o contador',
    texto: 'Gera arquivos CSV (pedidos, recebimentos, despesas e clientes) para abrir no Excel ou enviar ao contador. Valores no padrão brasileiro (1234,56), separador ponto e vírgula e acentos corretos. Os arquivos vão para a pasta de Downloads; nada é enviado pela internet.',
    curso: [[2, 5, '5.3']],
  },
  gestaoCfg: {
    titulo: 'Gestão, metas e MEI',
    texto: 'Ajustes dos avisos (quantos dias sem resposta para cobrar um orçamento, quantos dias sem comprar para reativar um cliente), da meta mensal, do limite do MEI e dos textos das mensagens prontas. Tudo fica salvo no seu computador, junto com os demais dados.',
    curso: [[2, 9, '9.2']],
  },
};

// Glossário (aba Ajuda). Cada item: termo, definição em linguagem simples, curso opcional.
const AJUDA_GLOSSARIO = [
  { termo: 'Custo direto', def: 'O que você gasta para fazer cada peça e que muda conforme a quantidade: filamento, energia, desgaste da impressora, o seu tempo, embalagem, parafusos e frete.', curso: [1, 2] },
  { termo: 'Custo indireto (custo fixo)', def: 'O que você paga todo mês mesmo sem vender: aluguel, internet, assinatura de programas, MEI. No programa, ele é dividido pelas peças do mês.', curso: [2, 6, '6.1'] },
  { termo: 'Custo variável', def: 'O que aumenta quando você produz mais: material, energia, embalagem, taxas.', curso: [2, 6, '6.1'] },
  { termo: 'Custo por grama', def: 'Preço do rolo ÷ peso do rolo. Ex.: R$ 110 ÷ 1.000 g = R$ 0,11 por grama.', curso: [1, 2, '2.1'] },
  { termo: 'Depreciação', def: 'O desgaste da impressora: preço ÷ vida útil em horas. Cada hora impressa “gasta” um pedacinho da máquina e esse pedacinho entra no custo.', curso: [2, 2, '2.1'] },
  { termo: 'Manutenção', def: 'Reserva por hora para bico, correias, mesa e peças que se gastam.', curso: [2, 2, '2.2'] },
  { termo: 'Taxa de falha', def: 'Percentual do custo reservado para impressões que dão errado e vão para o lixo.', curso: [2, 1, '1.2'] },
  { termo: 'Lote', def: 'Quando a mesa imprime várias peças iguais de uma vez. O material, a energia e o desgaste da mesa são divididos entre as peças.', curso: [2, 1, '1.1'] },
  { termo: 'Margem (markup)', def: 'No programa, a “margem” é um percentual somado ao custo (markup). 100% de margem = preço igual ao dobro do custo.', curso: [1, 4, '4.1'] },
  { termo: 'Margem sobre o preço', def: 'Quanto do preço final é lucro. Se o custo é R$ 10 e o preço R$ 20, o markup é 100%, mas a margem sobre o preço é 50%. Não confunda os dois.', curso: [1, 4, '4.1'] },
  { termo: 'Preço de venda', def: 'Custo de produção + margem. É o preço sugerido; o preço com impostos e taxas é o que o cliente paga.', curso: [1, 4] },
  { termo: 'Impostos “por fora” e “por dentro”', def: '“Por fora”: soma-se o % ao preço. “Por dentro”: o % é calculado sobre o preço final (preço ÷ (1 − %)). O “por dentro” é o que acontece na prática com taxas de marketplace e Simples.', curso: [1, 4, '4.2'] },
  { termo: 'Preço publicado', def: 'O último preço de venda que você confirmou estar na sua loja ou anúncio. O programa compara esse valor com o preço calculado agora e avisa quando deixam de bater.', curso: [2, 9, '9.2–9.3'] },
  { termo: 'Preço para reajustar', def: 'Produto cujo custo mudou desde a última confirmação: o preço calculado já não é o publicado. O programa lista o motivo (qual material, insumo ou configuração mudou) e a diferença por peça.', curso: [2, 9, '9.3'] },
  { termo: 'Ticket médio', def: 'Faturamento ÷ número de vendas (ou orçamentos aprovados) no mês.', curso: [2, 9, '9.1'] },
  { termo: 'Ponto de equilíbrio', def: 'Quanto você precisa vender no mês para pagar todos os custos (fixos e variáveis), sem lucro e sem prejuízo.', curso: [2, 6, '6.2'] },
  { termo: 'Margem de contribuição', def: 'Preço − custos variáveis. É o que sobra de cada venda para pagar os custos fixos e gerar lucro.', curso: [2, 6, '6.1'] },
  { termo: 'Entrada (sinal)', def: 'Parte do valor paga na aprovação do orçamento, antes de imprimir. Protege você de pedidos cancelados.', curso: [2, 8, '8.1'] },
  { termo: 'Capacidade produtiva', def: 'Quantas horas de impressão você consegue produzir por dia: impressoras × horas por dia.', curso: [2, 7, '7.1'] },
  { termo: 'Fila de produção', def: 'Pedidos aprovados que ainda não foram impressos. O programa soma as horas e estima quando a fila zera.', curso: [2, 7, '7.2'] },
  { termo: 'Payback', def: 'Em quanto tempo a impressora “se paga” com o lucro das vendas.', curso: [2, 2, '2.3'] },
  { termo: 'MEI', def: 'Microempreendedor Individual: forma simples de se formalizar. Há limite de faturamento anual e atividades permitidas — confira as regras vigentes com seu contador.', curso: [1, 8, '8.1'] },
  { termo: 'Pix copia e cola', def: 'Texto que representa o QR Code do Pix. O cliente pode colá-lo no app do banco em vez de apontar a câmera.', curso: [1, 7, '7.2'] },
  { termo: 'A receber', def: 'Saldo de um pedido: o valor total menos o que o cliente já pagou. Pode estar pendente, parcial, pago ou atrasado.', curso: [2, 8, '8.2'] },
  { termo: 'Regime de caixa', def: 'Conta o dinheiro no dia em que ele entra ou sai. O “recebido no mês” do Painel é caixa.', curso: [2, 9, '9.1'] },
  { termo: 'Regime de competência', def: 'Conta a venda no mês em que ela aconteceu (foi aprovada), mesmo que o pagamento caia depois.', curso: [2, 9, '9.1'] },
  { termo: 'Receita bruta', def: 'Tudo o que você fatura com vendas, antes de descontar custos. É a base do limite anual do MEI.', curso: [1, 8, '8.1'] },
  { termo: 'DAS', def: 'Guia mensal única do MEI (vence todo dia 20). Lance como despesa “Impostos (DAS)” e marque “Repete todo mês”.', curso: [1, 8, '8.1'] },
  { termo: 'Canal de venda', def: 'O lugar onde a venda aconteceu: direto, WhatsApp, Instagram, Shopee, Mercado Livre, feira etc.', curso: [1, 6, '6.1'] },
  { termo: 'Reativação', def: 'Contato com um cliente que já comprou e sumiu, oferecendo um novo orçamento.', curso: [1, 7, '7.4'] },
  { termo: 'Filamento', def: 'O “fio” plástico que a impressora derrete (PLA, PETG, ABS, TPU…). Vem em rolos, geralmente de 1 kg.', curso: [1, 1, '1.2'] },
  { termo: 'Fatiador', def: 'Programa que transforma o modelo 3D em instruções para a impressora e informa o peso e o tempo estimados da peça.', curso: [1, 3, '3.1'] },
];

// Passo a passo "Como calcular o preço" (aba Ajuda).
const AJUDA_PASSOS = [
  { titulo: 'Material', texto: 'Gramas da peça × custo por grama do filamento (+ a perda de material, se você informou).', curso: [1, 2, '2.1'] },
  { titulo: 'Energia', texto: 'Potência da impressora (kW) × horas de impressão × tarifa do kWh.', curso: [1, 2, '2.2'] },
  { titulo: 'Desgaste da impressora', texto: '(Preço da impressora ÷ vida útil em horas) × horas de impressão. Se você informou manutenção por hora, ela soma aqui.', curso: [1, 2, '2.2'] },
  { titulo: 'Mão de obra', texto: 'Minutos de pós-processamento + embalagem + atendimento, em horas, × valor da sua hora.', curso: [1, 2, '2.3'] },
  { titulo: 'Falhas', texto: 'Um percentual (taxa de falha) sobre material + energia + desgaste + mão de obra.', curso: [2, 1, '1.2'] },
  { titulo: 'Custos fixos, embalagem, insumos e outros', texto: 'Custos fixos do mês ÷ peças por mês, mais a caixa, os parafusos/ímãs, outros custos e o frete (se incluído no preço).', curso: [1, 2, '2.4'] },
  { titulo: 'Devoluções', texto: 'Se ativado, um percentual sobre o custo acima. O resultado é o Custo Total de Produção.', curso: [2, 4, '4.3'] },
  { titulo: 'Margem', texto: 'Custo total × (1 + margem%) = preço de venda sugerido.', curso: [1, 4, '4.1'] },
  { titulo: 'Impostos e taxas', texto: 'Somados ao preço (ou “por dentro”, se você marcou a opção). O resultado é o total que o cliente paga, sem o frete cobrado à parte.', curso: [1, 4, '4.2'] },
  { titulo: 'Teste de realidade', texto: 'Imprima, pese e cronometre uma peça. Se os números do fatiador estavam diferentes, corrija o produto — o preço se ajusta sozinho.', curso: [1, 5, '5.3'] },
];

// Fluxo de trabalho resumido (aba Ajuda → "Comece por aqui").
const AJUDA_INICIO = [
  'Em Configurações, confira os seus materiais, impressoras, hora de trabalho, energia, margem e impostos.',
  'Em Produtos, clique em “+ Novo produto”, informe gramas e tempo do fatiador e veja o preço sugerido.',
  'Em Orçamentos e Pedidos, clique em “Novo Orçamento”, escolha os produtos e gere o PDF para o cliente.',
  'Quando o cliente aprovar, mude o status para “Aprovado” e crie o pedido. Acompanhe fila, filamento e o Painel do mês.',
  'Registre cada pagamento do cliente em “Recebimentos” (no pedido). A aba “A receber” mostra o que falta e o que está atrasado, e o Painel compara o que entrou com as despesas.',
  'Quando o preço de um filamento, ímã ou outro insumo mudar, confira “Preços para reajustar” (em Orçamentos e Pedidos): lá aparecem os produtos que precisam de preço novo na sua loja.',
];
