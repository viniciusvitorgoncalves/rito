// Configuração do escritório para a landing page (Opção 1 da issue #15).
// Dados públicos do escritório, os mesmos divulgados na página. Nenhum segredo deve ir para este arquivo.
// O que for preenchido no painel (Configurações › Site) vence estes valores.
window.RITO_LANDING = {
  escritorio: 'Larissa Resende advocacia',
  advogadoNome: 'Larissa Resende',
  oab: 'OAB 181929/MG e 127852/PR',
  cidade: 'Telêmaco Borba - PR',
  atendimento: 'online',
  atendimentoForma: 'Online, por WhatsApp e videochamada',
  whatsapp: '5535984147294',
  telefoneExibicao: '+55 35 98414-7294',
  telefoneLink: '+5535984147294',
  email: 'larissaresende.advogada@gmail.com',
  horarioLinha1: 'Atendimento online',
  horarioLinha2: '9h às 18h',
  formacao: 'Direito, PUC Minas',
  especializacao: 'Pós-graduação em Direito Previdenciário e Prática Previdenciária (Legale Educacional) e em Direito Processual Civil (FAVENI)',
  // Endereço da API do Rito e ID numérico do escritório (conta_id em GET /api/eu).
  // Em produção, inclua o domínio desta landing em CORS_ORIGENS no .env da API.
  apiUrl: 'https://painel.larissaresendeadv.com',
  contaId: null,
};
