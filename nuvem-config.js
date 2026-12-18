/* Zenite Voo · dados do projeto Firebase (sincronizar planos entre PC e celular).
   Estes dados NÃO são senha: quem protege os planos são as regras do banco (ferramentas/firestore.rules).
   Enquanto apiKey estiver vazio, o botão de conta mostra "sincronização ainda não configurada". */
window.ZV_NUVEM = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
  // "ID do cliente da Web" (Authentication → Google → Configuração do SDK da Web). Usado no login do app Android.
  webClientId: ''
};
