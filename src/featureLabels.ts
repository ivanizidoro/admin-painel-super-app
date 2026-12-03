const featureLabels: Record<string, { name: string; description: string }> = {
  billing: { name: 'Faturamento', description: 'Consulta de faturas e pagamentos.' },
  connection: { name: 'Minha conexão', description: 'Status da conexão do cliente.' },
  plans: { name: 'Meu plano', description: 'Visualização do plano contratado.' },
  tickets: { name: 'Chamados', description: 'Abertura e acompanhamento de chamados.' },
  maintenance: { name: 'Manutenções', description: 'Avisos de manutenção programada.' },
  chat: { name: 'Atendimento via chat', description: 'Conversa com a equipe do provedor.' },
  notifications: { name: 'Notificações', description: 'Avisos e comunicações do provedor.' },
  integrations: { name: 'Integrações ERP', description: 'Conexão aos serviços operacionais do ERP.' }
};

export function getFeatureLabel(key: string, fallbackName?: string) {
  return featureLabels[key] || {
    name: fallbackName || 'Outra funcionalidade',
    description: 'Recurso disponibilizado no aplicativo.'
  };
}
