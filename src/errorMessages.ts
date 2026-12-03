const errorMessages: Record<string, string> = {
  INVALID_CREDENTIALS: 'E-mail ou senha inválidos.',
  UNAUTHORIZED: 'Sua sessão expirou. Entre novamente.',
  INVALID_TOKEN: 'Sua sessão é inválida. Entre novamente.',
  SESSION_INVALID: 'Sua sessão expirou ou foi encerrada. Entre novamente.',
  SESSION_EXPIRED: 'Sua sessão expirou. Entre novamente.',
  PERMISSION_DENIED: 'Você não tem permissão para realizar esta ação.',
  TENANT_ACCESS_DENIED: 'Você não tem acesso a este provedor.',
  TENANT_NOT_FOUND: 'Provedor não encontrado.',
  TENANT_UNAVAILABLE: 'Este provedor está indisponível no momento.',
  CLIENT_NOT_FOUND: 'Cliente não encontrado.',
  USER_NOT_FOUND: 'Usuário não encontrado.',
  FEATURE_DISABLED: 'Este recurso não está habilitado para o provedor.',
  RATE_LIMITED: 'Muitas tentativas. Aguarde um momento e tente novamente.',
  PASSWORD_POLICY_VIOLATION: 'A senha não atende aos requisitos mínimos.',
  RESOURCE_CONFLICT: 'Este e-mail ou vínculo já está sendo usado.',
  INVALID_ERP_MAPPING: 'Informe os identificadores válidos do cliente e do contrato no ERP.',
  INVALID_ERP_CONTRACT: 'Informe um identificador válido de contrato no ERP.',
  ERP_CUSTOMER_MAPPING_REQUIRED: 'Vincule este cliente a um cadastro do ERP antes de adicionar contratos.',
  ERP_CONTRACT_NOT_FOUND: 'Este contrato não está vinculado à sua conta.',
  ERP_CLIENT_MAPPING_REQUIRED: 'O provedor ainda não vinculou sua conta a um cliente e contrato do ERP.',
  ERP_NOT_CONNECTED: 'A integração com o ERP do provedor não está conectada.',
  ERP_NOT_CONFIGURED: 'Configure a integração com o ERP antes de continuar.',
  ERP_ENCRYPTION_KEY_INVALID: 'A chave INTEGRATION_ENCRYPTION_KEY da API está ausente ou inválida. Configure-a com 64 caracteres hexadecimais e reinicie a API.',
  ERP_CREDENTIALS_REQUIRED: 'Informe o aplicativo e o token do SGP.',
  SGP_SERVER_URL_INVALID: 'Informe uma URL HTTPS do domínio sgp.net.br, sem usuário, senha, parâmetros ou porta personalizada.',
  SGP_CREDENTIALS_REJECTED: 'O SGP recusou as credenciais ou o App. Confira a URL do servidor, o nome do App e o token da API.',
  SGP_UNAVAILABLE: 'Não foi possível alcançar o servidor do SGP. Confira a URL e a conexão de rede da API.',
  SGP_TIMEOUT: 'O servidor do SGP demorou para responder. Tente novamente.',
  SGP_RESPONSE_INVALID: 'O SGP respondeu em um formato inesperado ou sem empresas acessíveis para este App.',
  SGP_RESPONSE_TOO_LARGE: 'A resposta do SGP excedeu o tamanho permitido.',
  ERP_CONTRACT_CONFLICT: 'Este contrato já está vinculado a esta conta.',
  PRIMARY_ERP_CONTRACT: 'O contrato principal não pode ser removido. Altere o vínculo principal primeiro.',
  INVALID_TICKET: 'Informe um título e uma descrição válidos para o chamado.',
  INVALID_CHAT_MESSAGE: 'A mensagem não pode ficar vazia.',
  CHAT_ACCESS_DENIED: 'Esta conta não pode acessar o atendimento online.',
  CHAT_CONVERSATION_NOT_FOUND: 'Conversa não encontrada.',
  INVALID_NOTIFICATION_SCHEDULE: 'A data final deve ser posterior à data inicial.',
  INVALID_MAINTENANCE_SCHEDULE: 'Informe um título e uma data final posterior à data inicial.',
  INVALID_BANNER_SCHEDULE: 'O título ou o período do banner é inválido.',
  INVALID_VERSION_RANGE: 'A versão mínima não pode ser superior à versão mais recente.',
  DATABASE_UNAVAILABLE: 'O serviço está temporariamente indisponível. Tente novamente.',
  INTERNAL_SERVER_ERROR: 'Ocorreu um erro inesperado. Tente novamente.'
};

const knownMessages: Record<string, string> = {
  'Invalid email or password.': 'E-mail ou senha inválidos.',
  'Failed to fetch': 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
  'Network request failed': 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
  'xhr poll error': 'Não foi possível conectar ao atendimento em tempo real. Inicie também a API principal (porta 3000).',
  'websocket error': 'Não foi possível conectar ao atendimento em tempo real. Inicie também a API principal (porta 3000).'
};

export function portugueseErrorMessage(code?: string, message?: string, status?: number): string {
  if (code && errorMessages[code]) return errorMessages[code];
  if (message && knownMessages[message]) return knownMessages[message];
  if (message && /[áàâãéêíóôõúç]/i.test(message)) return message;
  if (status === 401) return 'E-mail ou senha inválidos ou sessão expirada.';
  if (status === 403) return 'Você não tem permissão para realizar esta ação.';
  if (status === 404) return 'O item solicitado não foi encontrado.';
  if (status === 409) return 'Não foi possível concluir a operação por causa de um conflito.';
  if (status === 429) return 'Muitas tentativas. Aguarde um momento e tente novamente.';
  if (status && status >= 500) return 'O serviço está temporariamente indisponível. Tente novamente.';
  return 'Não foi possível concluir a solicitação. Verifique os dados e tente novamente.';
}
