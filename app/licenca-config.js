// ============================================================
// Configuração do servidor de licenças do Kmada — é o ÚNICO arquivo que o dono edita para apontar o
// aplicativo para o servidor DELE. Depois de editar, rode:
//     node tools/sincronizar-config.js      (atualiza a política de segurança do index.html)
// e recompile (veja PASSO-A-PASSO.md, Parte 4).
//
//  1) LICENCA_SERVIDOR_URL    — endereço do seu Worker, SEM barra no final.
//                               Já vem preenchido com o endereço do Kmada. Só mude se o "npm run deploy"
//                               imprimir outro endereço.
//  2) LICENCA_SERVIDOR_PUBKEY — chave PÚBLICA do servidor. Hoje é o texto de aviso abaixo:
//                               o comando "npm run gerar-chaves" (na pasta do servidor) TROCA este texto
//                               pela chave certa, sozinho. Pode ficar no aplicativo; a chave PRIVADA NUNCA.
//                               Enquanto estiver "COLE-A-CHAVE-PUBLICA-AQUI", o "sincronizar-config" RECUSA e
//                               o programa não pode ser compilado (de propósito, para não sair um .exe que não ativa).
//  3) LICENCA_BUILD_DE_TESTE  — true = mostra o aviso vermelho "versão de TESTE" em Configurações → Sobre.
//                               Troque para false no build que vai para os alunos.
// ============================================================
const LICENCA_SERVIDOR_URL = 'https://kmada-licencas.taranto3d.workers.dev';
const LICENCA_SERVIDOR_PUBKEY = 'WRH7TxyC8RGwrSZuiNPdZ0qsxYiyS9hHUiA0Ah4k5FY';
const LICENCA_BUILD_DE_TESTE = false;

// Sal do identificador do computador (não é segredo). Não mude depois de vender: mudar faz todos os
// computadores já ativados parecerem "novos" e gastarem as vagas da chave.
const LICENCA_SAL = 'kmada-maquina-v1';
