const configItemLabels: Record<string, string> = {
  greeting: 'Saudação',
  connection: 'Minha conexão',
  plan: 'Meu plano',
  invoice: 'Fatura',
  shortcuts: 'Atalhos',
  banner: 'Banners',
  maintenance: 'Manutenções',
  support: 'Atendimento',
  chat: 'Atendimento via chat',
  notifications: 'Notificações',
  tickets: 'Chamados',
  home: 'Início',
  billing: 'Faturamento',
  settings: 'Configurações'
};

const englishTitles: Record<string, string[]> = {
  greeting: ['welcome', 'greeting'],
  connection: ['connection status', 'connection', 'my connection'],
  plan: ['my plan', 'plan'],
  invoice: ['invoice', 'invoices', 'open invoices'],
  shortcuts: ['shortcuts', 'quick links'],
  banner: ['banner', 'banners'],
  maintenance: ['maintenance', 'maintenance notices'],
  support: ['support', 'customer support'],
  chat: ['chat', 'live chat'],
  notifications: ['notifications', 'notices'],
  tickets: ['tickets', 'support tickets'],
  home: ['home', 'dashboard'],
  billing: ['billing', 'financial'],
  settings: ['settings']
};

export function getConfigItemLabel(key: string) {
  return configItemLabels[key] || key.replaceAll('_', ' ');
}

export function localizeConfigItemTitle(key: string, title: string) {
  return englishTitles[key]?.includes(title.trim().toLowerCase())
    ? getConfigItemLabel(key)
    : title;
}

export function localizeAppConfigTitles<T extends {
  home: { key: string; title: string }[];
  menu: { key: string; title: string }[];
}>(config: T): T {
  return {
    ...config,
    home: config.home.map((item) => ({ ...item, title: localizeConfigItemTitle(item.key, item.title) })),
    menu: config.menu.map((item) => ({ ...item, title: localizeConfigItemTitle(item.key, item.title) }))
  };
}
