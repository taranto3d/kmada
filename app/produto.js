// ============================================================
// ConfiguraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o do produto Kmada ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã†â€™Ãƒâ€¦Ã‚Â¡NICO lugar para trocar nome e versÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o.
//
// Para renomear o produto: troque `nome` aqui e rode
//   node tools/sincronizar-config.js
// (atualiza o tÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­tulo da janela, o nome do .exe e a versÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o em
// neutralino.config.json). Veja LEIA-ME-DESENVOLVIMENTO.md.
//
// ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã‚Â¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã‚Â¯Ãƒâ€šÃ‚Â¸Ãƒâ€šÃ‚Â `idDados` NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢O ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© o nome exibido: ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© o identificador ESTÃƒÆ’Ã†â€™Ãƒâ€šÃ‚ÂVEL da pasta onde cada aluno guarda
// a configuraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o local e a licenÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§a (ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦/AppData/<idDados>/). Defina UMA vez, antes da primeira
// venda, e NUNCA mais mude: se mudar, quem atualizar o programa "perde" a licenÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§a e a pasta
// de dados padrÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o (os dados continuam no disco, mas o programa deixa de achÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡-los).
// SÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ letras AÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œZ, nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºmeros, "_" e "-" (sem acentos/espaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§os).
// ============================================================
const PRODUTO = {
  nome: 'Kmada',
  versao: '1.0.5',
  idDados: 'Kmada',
  // Linha que aparece no rodapÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© dos PDFs de orÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§amento. Nos planos Demo e BÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡sico ela ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© obrigatÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ria (propaganda do Kmada);
  // no Premium o aluno liga ou desliga. Se deixar '', o programa usa "Feito com " + nome.
  rodapeMarca: 'Feito com Kmada',
  // Contato de suporte mostrado nas telas de licenÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§a e em ConfiguraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âµes ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ Sobre.
  // Escreva o que preferir entre as aspas: um e-mail, um WhatsApp ou um site. Exemplos (apague as barras para usar):
  //   suporte: 'suporte@seudominio.com.br',
  //   suporte: 'WhatsApp (11) 90000-0000',
  // Deixando '' (vazio), o programa mostra o texto genÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rico "fale com o suporte do curso".
  suporte: '@taranto3D',
};

// Nome do arquivo do programa (sem acentos/espaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§os), igual ao gerado pelo build.
function produtoArquivoExe() {
  return String(PRODUTO.nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '') + '.exe';
}
