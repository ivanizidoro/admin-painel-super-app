import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import PasswordField from './PasswordField';
import { fetchApi } from './api';
import { portugueseErrorMessage } from './errorMessages';
import { getFeatureLabel } from './featureLabels';
import { getConfigItemLabel, localizeAppConfigTitles } from './appConfigLabels';

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId: string | null;
};

type Tenant = {
  id: string;
  name: string;
  slug: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
  createdAt: string;
};

type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  createdAt: string;
};

type TenantNotification = {
  id: string;
  title: string;
  message: string;
  type: 'information' | 'warning' | 'alert';
  status: 'draft' | 'active' | 'inactive';
  startsAt: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type MaintenanceSchedule = {
  id: string;
  title: string;
  description: string;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
  startsAt: string;
  endsAt: string;
  affectedAreas: string[];
  affectedPlans: string[];
  affectedCustomers: string[];
};

type ChatMessage = {
  id: string;
  conversationId: string;
  tenantId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
};

type ChatConversation = {
  id: string;
  tenantId: string;
  clientId: string;
  client: { id: string; name: string };
  status: 'open' | 'closed';
  satisfactionRating: number | null;
  createdAt: string;
  updatedAt: string;
  latestMessage: ChatMessage | null;
};

type HomeComponent = {
  key: string;
  title: string;
  icon: string;
  enabled: boolean;
  order: number;
};

type MenuItem = HomeComponent & { route: string };

type RemoteAppConfig = {
  tenant: { id: string; slug: string };
  branding: {
    name: string;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    backgroundColor: string;
    theme: 'light' | 'dark' | 'system';
  };
  app: {
    name: string;
    description: string;
    supportEmail: string | null;
    privacyUrl: string | null;
    termsUrl: string | null;
  };
  login: {
    title: string;
    subtitle: string;
    cpfLabel: string;
    passwordLabel: string;
    buttonText: string;
    helpText: string;
    backgroundImageUrl: string | null;
  };
  features: Record<string, boolean>;
  home: HomeComponent[];
  menu: MenuItem[];
  version: {
    minimumVersion: string;
    latestVersion: string;
    forceUpdate: boolean;
    maintenanceMode: boolean;
    maintenanceMessage: string | null;
  };
};

type AppBanner = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  buttonText: string | null;
  actionUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  enabled: boolean;
};

type ErpIntegration = {
  provider: string;
  configured: boolean;
  server: string;
  status: string;
  lastCheckedAt: string | null;
};

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
};

type Tokens = {
  accessToken: string;
  refreshToken: string;
  user: AdminUser;
};

const ADMIN_SESSION_STORAGE_KEY = 'super-apps-admin-session';
const ADMIN_SECTION_STORAGE_KEY = 'super-apps-admin-section';

type ProviderSection = 'team' | 'notifications' | 'maintenance' | 'chat' | 'app' | 'banners' | 'integration';

function isProviderSection(value: string | null): value is ProviderSection {
  return value === 'team'
    || value === 'notifications'
    || value === 'maintenance'
    || value === 'chat'
    || value === 'app'
    || value === 'banners'
    || value === 'integration';
}

function readProviderSection(): ProviderSection {
  if (typeof window === 'undefined') return 'team';
  const section = window.sessionStorage.getItem(ADMIN_SECTION_STORAGE_KEY);
  return isProviderSection(section) ? section : 'team';
}

function defaultProviderSection(role: string): ProviderSection {
  if (role === 'SUPPORT_MANAGER' || role === 'ATTENDANT') return 'chat';
  if (role === 'MARKETING_MANAGER') return 'banners';
  if (role === 'APP_MANAGER') return 'app';
  return 'team';
}

function canAccessProviderSection(role: string, section: ProviderSection): boolean {
  if (role === 'TENANT_ADMIN') return true;
  if (role === 'SUPPORT_MANAGER' || role === 'ATTENDANT') return section === 'chat';
  if (role === 'APP_MANAGER') return section === 'app' || section === 'banners';
  if (role === 'MARKETING_MANAGER') return section === 'banners';
  return false;
}

function isAdminSession(value: unknown): value is Tokens {
  if (
    typeof value !== 'object'
    || value === null
    || !('accessToken' in value)
    || !('refreshToken' in value)
    || !('user' in value)
  ) return false;
  const user = value.user;
  return typeof value.accessToken === 'string'
    && typeof value.refreshToken === 'string'
    && typeof user === 'object'
    && user !== null
    && 'id' in user
    && 'name' in user
    && 'email' in user
    && 'role' in user
    && 'tenantId' in user
    && typeof user.id === 'string'
    && typeof user.name === 'string'
    && typeof user.email === 'string'
    && typeof user.role === 'string'
    && (typeof user.tenantId === 'string' || user.tenantId === null);
}

function readAdminSession(): Tokens | null {
  if (typeof window === 'undefined') return null;
  const stored = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
  if (!stored) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored) as unknown;
  } catch {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    return null;
  }
  if (!isAdminSession(value)) {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    return null;
  }
  return value;
}

const staffRoles = [
  ['APP_MANAGER', 'Gestor do aplicativo'],
  ['MARKETING_MANAGER', 'Gestor de marketing'],
  ['SUPPORT_MANAGER', 'Gestor de suporte'],
  ['ATTENDANT', 'Atendente'],
  ['VIEWER', 'Visualizador']
];

function roleLabel(role: string) {
  return staffRoles.find(([value]) => value === role)?.[1] || role.replaceAll('_', ' ');
}

function statusLabel(status: Tenant['status']) {
  return {
    PENDING: 'Pendente',
    ACTIVE: 'Ativo',
    SUSPENDED: 'Suspenso',
    CANCELLED: 'Cancelado'
  }[status];
}

function slugify(value: string) {
  return value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function toLocalDateTime(value: string | Date) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function parseList(value: string) {
  return [...new Set(value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean))];
}

export default function PlatformAdmin() {
  const [tokens, setTokens] = useState<Tokens | null>(readAdminSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [tenantNotifications, setTenantNotifications] = useState<TenantNotification[]>([]);
  const [maintenanceSchedules, setMaintenanceSchedules] = useState<MaintenanceSchedule[]>([]);
  const [chatConversations, setChatConversations] = useState<ChatConversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<ChatConversation | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatConnected, setChatConnected] = useState(false);
  const [remoteConfig, setRemoteConfig] = useState<RemoteAppConfig | null>(null);
  const [banners, setBanners] = useState<AppBanner[]>([]);
  const [providerSection, setProviderSection] = useState<ProviderSection>(readProviderSection);
  const [erpIntegration, setErpIntegration] = useState<ErpIntegration | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [tenantForm, setTenantForm] = useState({ name: '', slug: '', adminName: '', adminEmail: '', adminPassword: '' });
  const [staffForm, setStaffForm] = useState({ name: '', email: '', password: '', role: 'APP_MANAGER' });
  const [notificationForm, setNotificationForm] = useState({
    title: '',
    message: '',
    type: 'information' as TenantNotification['type'],
    startsAt: toLocalDateTime(new Date()),
    expiresAt: toLocalDateTime(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  });
  const [maintenanceForm, setMaintenanceForm] = useState({
    id: '',
    title: '',
    description: '',
    status: 'scheduled' as MaintenanceSchedule['status'],
    startsAt: toLocalDateTime(new Date()),
    endsAt: toLocalDateTime(new Date(Date.now() + 2 * 60 * 60 * 1000)),
    affectedAreas: '',
    affectedPlans: ''
  });
  const [bannerForm, setBannerForm] = useState({ title: '', imageUrl: '', buttonText: '', actionUrl: '' });
  const [erpForm, setErpForm] = useState({ server: '', app: '', token: '' });
  const tokensRef = useRef(tokens);
  const chatSocket = useRef<Socket | null>(null);
  const chatSelectionRequest = useRef(0);

  useEffect(() => {
    if (tokens) {
      window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, JSON.stringify(tokens));
    } else {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    }
  }, [tokens]);

  useEffect(() => {
    if (!tokens) {
      window.sessionStorage.removeItem(ADMIN_SECTION_STORAGE_KEY);
      return;
    }
    if (!canAccessProviderSection(tokens.user.role, providerSection)) {
      setProviderSection(defaultProviderSection(tokens.user.role));
      return;
    }
    window.sessionStorage.setItem(ADMIN_SECTION_STORAGE_KEY, providerSection);
  }, [providerSection, tokens]);

  useEffect(() => {
    tokensRef.current = tokens;
  }, [tokens]);

  const request = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    if (!tokens) throw new Error('Faça login para continuar.');
    const send = (accessToken: string) => fetchApi(`/api/v1${path}`, {
      ...init,
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${accessToken}`,
        ...init.headers
      }
    });

    let response = await send(tokens.accessToken);
    if (response.status === 401) {
      const refreshResponse = await fetchApi('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken })
      });
      const refreshed = await refreshResponse.json() as ApiEnvelope<Omit<Tokens, 'user'>>;
      if (!refreshResponse.ok || !refreshed.data?.accessToken || !refreshed.data?.refreshToken) {
        setTokens(null);
        throw new Error('Sua sessão expirou. Entre novamente.');
      }
      const nextTokens = { ...tokens, ...refreshed.data };
      tokensRef.current = nextTokens;
      setTokens(nextTokens);
      response = await send(nextTokens.accessToken);
    }

    const body = await response.json().catch(() => null) as ApiEnvelope<T> | null;
    if (!response.ok || !body?.success) {
      throw new Error(portugueseErrorMessage(body?.error?.code, body?.error?.message, response.status));
    }
    return body.data;
  }, [tokens]);

  const loadData = useCallback(async () => {
    if (!tokens) return;
    setError('');
    try {
      if (tokens.user.role === 'SUPER_ADMIN') {
        const result = await request<{ items: Tenant[] }>('/admin/tenants?limit=100');
        setTenants(result.items);
      } else if (tokens.user.tenantId) {
        const tenantPath = `/tenants/${tokens.user.tenantId}`;
        if (tokens.user.role === 'TENANT_ADMIN') {
          const result = await request<{ items: StaffUser[] }>(`${tenantPath}/admin/users?limit=100`);
          setStaffUsers(result.items);
          const integrationResult = await request<{ integration: ErpIntegration }>(`${tenantPath}/integrations/sgp`);
          setErpIntegration(integrationResult.integration);
          setErpForm((current) => ({ ...current, server: integrationResult.integration.server }));
        }
        if (['TENANT_ADMIN', 'APP_MANAGER'].includes(tokens.user.role)) {
          const result = await request<RemoteAppConfig>(`${tenantPath}/app/config`);
          setRemoteConfig(localizeAppConfigTitles(result));
          if (tokens.user.role === 'TENANT_ADMIN' && result.features.notifications) {
            const notificationsResult = await request<{ items: TenantNotification[] }>(`${tenantPath}/notifications?limit=100`);
            setTenantNotifications(notificationsResult.items);
          } else {
            setTenantNotifications([]);
          }
          if (tokens.user.role === 'TENANT_ADMIN' && result.features.maintenance) {
            const maintenanceResult = await request<{ items: MaintenanceSchedule[] }>(`${tenantPath}/maintenance?limit=100`);
            setMaintenanceSchedules(maintenanceResult.items);
          } else {
            setMaintenanceSchedules([]);
          }
          if (tokens.user.role === 'TENANT_ADMIN' && result.features.chat) {
            const chatResult = await request<{ items: ChatConversation[] }>(`${tenantPath}/chat/conversations?limit=100`);
            setChatConversations(chatResult.items);
          } else if (tokens.user.role === 'TENANT_ADMIN') {
            setChatConversations([]);
          }
        }
        if (['SUPPORT_MANAGER', 'ATTENDANT'].includes(tokens.user.role)) {
          const chatResult = await request<{ items: ChatConversation[] }>(`${tenantPath}/chat/conversations?limit=100`);
          setChatConversations(chatResult.items);
        }
        if (['TENANT_ADMIN', 'APP_MANAGER', 'MARKETING_MANAGER'].includes(tokens.user.role)) {
          const result = await request<{ banners: AppBanner[] }>(`${tenantPath}/app/banners`);
          setBanners(result.banners);
        }
      } else {
        setTokens(null);
        setError('Esta conta não possui acesso ao painel administrativo.');
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível carregar o painel.');
    }
  }, [request, tokens]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (remoteConfig?.features.chat === false) {
      setChatConnected(false);
      setChatError('');
      return;
    }
    if (
      providerSection !== 'chat'
      || (tokens?.user.role === 'TENANT_ADMIN' && remoteConfig?.features.chat !== true)
      || !tokens?.user.tenantId
      || !['TENANT_ADMIN', 'SUPPORT_MANAGER', 'ATTENDANT'].includes(tokens.user.role)
    ) return;
    const socket = io(`${window.location.origin}/api/v1/chat`, {
      path: '/socket.io',
      autoConnect: false,
      auth: (callback) => {
        void request('/chat/socket-context')
          .then(() => callback({ token: tokensRef.current?.accessToken || tokens.accessToken }))
          .catch((socketAuthError: unknown) => {
            setChatError(socketAuthError instanceof Error ? socketAuthError.message : 'Não foi possível autenticar o atendimento.');
            callback({ token: '' });
          });
      }
    });
    chatSocket.current = socket;
    socket.on('connect', () => setChatConnected(true));
    socket.on('disconnect', () => setChatConnected(false));
    socket.on('connect_error', (socketError) => setChatError(portugueseErrorMessage(undefined, socketError.message)));
    socket.on('chat:message', (event: { tenantId: string; conversation: ChatConversation; message: ChatMessage }) => {
      if (event.tenantId !== tokens.user.tenantId) return;
      setChatConversations((current) => [
        event.conversation,
        ...current.filter((item) => item.id !== event.conversation.id)
      ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
      setSelectedConversation((current) => current?.id === event.conversation.id ? event.conversation : current);
      setChatMessages((current) => current.some((message) => message.id === event.message.id)
        ? current
        : [...current, event.message]);
      setChatError('');
    });
    socket.on('chat:status', (event: { tenantId: string; conversationId: string; status: 'open' | 'closed' }) => {
      if (event.tenantId !== tokens.user.tenantId) return;
      setChatConversations((current) => current.map((conversation) =>
        conversation.id === event.conversationId
          ? { ...conversation, status: event.status }
          : conversation
      ));
      setSelectedConversation((current) =>
        current?.id === event.conversationId
          ? { ...current, status: event.status }
          : current
      );
    });
    socket.on('chat:error', (event: { error?: { code?: string; message?: string } }) => {
      setChatError(portugueseErrorMessage(event.error?.code, event.error?.message));
    });
    socket.on('chat:auth-expired', () => {
      void request('/chat/socket-context').catch((authError: unknown) => {
        setChatError(authError instanceof Error ? authError.message : 'Sua sessão expirou. Entre novamente.');
      });
    });
    socket.connect();
    return () => {
      socket.disconnect();
      setChatConnected(false);
      if (chatSocket.current === socket) chatSocket.current = null;
    };
  }, [providerSection, remoteConfig?.features.chat, request, tokens]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetchApi('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, ...(tenantSlug.trim() ? { tenantSlug: tenantSlug.trim().toLowerCase() } : {}) })
      });
      const result = await response.json() as ApiEnvelope<Tokens>;
      if (!response.ok || !result.success) {
        throw new Error(portugueseErrorMessage(result.error?.code, result.error?.message, response.status));
      }
      if (!['SUPER_ADMIN', 'TENANT_ADMIN', 'APP_MANAGER', 'MARKETING_MANAGER'].includes(result.data.user.role)) {
        if (['SUPPORT_MANAGER', 'ATTENDANT'].includes(result.data.user.role)) {
          setTokens(result.data);
          setProviderSection('chat');
          setPassword('');
          return;
        }
        throw new Error('Esta conta não possui acesso ao painel administrativo.');
      }
      setTokens(result.data);
      setProviderSection(result.data.user.role === 'TENANT_ADMIN' ? 'team' : result.data.user.role === 'MARKETING_MANAGER' ? 'banners' : 'app');
      setPassword('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request('/admin/tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: tenantForm.name.trim(),
          slug: tenantForm.slug,
          admin: {
            name: tenantForm.adminName.trim(),
            email: tenantForm.adminEmail.trim(),
            password: tenantForm.adminPassword
          }
        })
      });
      setTenantForm({ name: '', slug: '', adminName: '', adminEmail: '', adminPassword: '' });
      setNotice('Provedor criado como pendente. Ative-o para permitir o primeiro acesso.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível criar o provedor.');
    } finally {
      setBusy(false);
    }
  }

  async function updateTenantStatus(tenant: Tenant, status: Tenant['status']) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/admin/tenants/${tenant.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice(`Status do provedor ${tenant.name} atualizado.`);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar o provedor.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/admin/users`, {
        method: 'POST',
        body: JSON.stringify({ ...staffForm, name: staffForm.name.trim(), email: staffForm.email.trim() })
      });
      setStaffForm({ name: '', email: '', password: '', role: 'APP_MANAGER' });
      setNotice('Usuário administrativo criado.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível criar o usuário.');
    } finally {
      setBusy(false);
    }
  }

  async function createNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/notifications`, {
        method: 'POST',
        body: JSON.stringify({
          title: notificationForm.title.trim(),
          message: notificationForm.message.trim(),
          type: notificationForm.type,
          status: 'active',
          targetUserId: null,
          startsAt: new Date(notificationForm.startsAt).toISOString(),
          expiresAt: notificationForm.expiresAt ? new Date(notificationForm.expiresAt).toISOString() : null
        })
      });
      setNotificationForm((current) => ({ ...current, title: '', message: '' }));
      setNotice('Comunicado publicado na caixa de entrada dos clientes.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível publicar o comunicado.');
    } finally {
      setBusy(false);
    }
  }

  async function updateNotificationStatus(notification: TenantNotification) {
    if (!tokens?.user.tenantId) return;
    const status = notification.status === 'active' ? 'inactive' : 'active';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/notifications/${notification.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice(`Comunicado ${status === 'active' ? 'ativado' : 'desativado'}.`);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar o comunicado.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteNotification(notification: TenantNotification) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/notifications/${notification.id}`, { method: 'DELETE' });
      setNotice('Comunicado removido.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível remover o comunicado.');
    } finally {
      setBusy(false);
    }
  }

  async function selectChatConversation(conversation: ChatConversation) {
    setSelectedConversation(conversation);
    setChatMessages([]);
    setChatError('');
    const requestId = ++chatSelectionRequest.current;
    try {
      const result = await request<{ conversation: ChatConversation; messages: ChatMessage[] }>(
        `/tenants/${conversation.tenantId}/chat/conversations/${conversation.id}/messages?limit=100`
      );
      if (requestId !== chatSelectionRequest.current) return;
      setSelectedConversation(result.conversation);
      setChatMessages(result.messages);
    } catch (requestError) {
      if (requestId === chatSelectionRequest.current) {
        setChatError(requestError instanceof Error ? requestError.message : 'Não foi possível carregar a conversa.');
      }
    }
  }

  useEffect(() => {
    if (providerSection !== 'chat' || selectedConversation || !chatConversations.length) return;
    const conversation = chatConversations.find((item) => item.status === 'open')
      ?? chatConversations[0];
    void selectChatConversation(conversation);
  }, [chatConversations, providerSection, selectedConversation]);

  function sendChatReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = chatInput.trim();
    const socket = chatSocket.current;
    if (!selectedConversation || !body || !socket?.connected || busy) {
      if (!socket?.connected) setChatError('A conexão em tempo real não está disponível. Aguarde a reconexão.');
      return;
    }
    setBusy(true);
    setChatError('');
    socket.timeout(10000).emit(
      'chat:send',
      { conversationId: selectedConversation.id, body },
      (timeoutError: Error | null, result: ApiEnvelope<{ conversation: ChatConversation; message: ChatMessage }> & { success?: boolean }) => {
        setBusy(false);
        if (timeoutError || !result?.success || !result.data) {
          setChatError(timeoutError
            ? 'O envio demorou demais. Verifique a conexão e tente novamente.'
            : portugueseErrorMessage(result?.error?.code, result?.error?.message));
          return;
        }
        setSelectedConversation(result.data.conversation);
        setChatMessages((current) => current.some((message) => message.id === result.data.message.id)
          ? current
          : [...current, result.data.message]);
        setChatInput('');
      }
    );
  }

  async function updateChatStatus(conversation: ChatConversation) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setChatError('');
    try {
      const result = await request<{ conversation: ChatConversation }>(
        `/tenants/${tokens.user.tenantId}/chat/conversations/${conversation.id}`,
        { method: 'PATCH', body: JSON.stringify({ status: conversation.status === 'open' ? 'closed' : 'open' }) }
      );
      setSelectedConversation(result.conversation);
      setChatConversations((current) => current.map((item) => item.id === result.conversation.id ? result.conversation : item));
    } catch (requestError) {
      setChatError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar a conversa.');
    } finally {
      setBusy(false);
    }
  }

  async function saveMaintenance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { id, ...form } = maintenanceForm;
      const schedule = {
        title: form.title.trim(),
        description: form.description.trim(),
        status: form.status,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        affectedAreas: parseList(form.affectedAreas),
        affectedPlans: parseList(form.affectedPlans),
        affectedCustomers: []
      };
      await request(`/tenants/${tokens.user.tenantId}/maintenance${id ? `/${id}` : ''}`, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(schedule)
      });
      setMaintenanceForm((current) => ({
        ...current,
        id: '',
        title: '',
        description: '',
        affectedAreas: '',
        affectedPlans: ''
      }));
      setNotice(id ? 'Manutenção atualizada.' : 'Manutenção programada.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível salvar a manutenção.');
    } finally {
      setBusy(false);
    }
  }

  function editMaintenance(schedule: MaintenanceSchedule) {
    setMaintenanceForm({
      id: schedule.id,
      title: schedule.title,
      description: schedule.description,
      status: schedule.status,
      startsAt: toLocalDateTime(schedule.startsAt),
      endsAt: toLocalDateTime(schedule.endsAt),
      affectedAreas: schedule.affectedAreas.join(', '),
      affectedPlans: schedule.affectedPlans.join(', ')
    });
  }

  async function deleteMaintenance(schedule: MaintenanceSchedule) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/maintenance/${schedule.id}`, { method: 'DELETE' });
      if (maintenanceForm.id === schedule.id) {
        setMaintenanceForm((current) => ({ ...current, id: '', title: '', description: '' }));
      }
      setNotice('Manutenção removida.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível remover a manutenção.');
    } finally {
      setBusy(false);
    }
  }

  async function saveErpCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ integration: ErpIntegration }>(`/tenants/${tokens.user.tenantId}/integrations/sgp`, {
        method: 'PUT',
        body: JSON.stringify({ credentials: { server: erpForm.server.trim(), app: erpForm.app.trim(), token: erpForm.token.trim() } })
      });
      setErpIntegration(result.integration);
      setErpForm((current) => ({ ...current, token: '' }));
      setNotice('Credenciais do SGP salvas criptografadas. Teste a conexão para ativar a integração.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível salvar as credenciais ERP.');
    } finally {
      setBusy(false);
    }
  }

  async function testErpConnection() {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ integration: ErpIntegration }>(`/tenants/${tokens.user.tenantId}/integrations/sgp/test`, {
        method: 'POST'
      });
      setErpIntegration(result.integration);
      setNotice('Conexão com o SGP validada.');
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Não foi possível validar a conexão com o SGP.';
      await loadData();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function updateStaff(user: StaffUser, changes: { active?: boolean; role?: string }) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes)
      });
      setNotice('Permissões do usuário atualizadas.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar o usuário.');
    } finally {
      setBusy(false);
    }
  }

  function updateAppConfig(
    section: 'branding' | 'app' | 'login' | 'version',
    key: string,
    value: string | boolean | null
  ) {
    setRemoteConfig((current) => current
      ? { ...current, [section]: { ...current[section], [key]: value } }
      : current);
  }

  function reorderItems<T extends { order: number }>(items: T[], index: number, offset: number) {
    const reordered = [...items].sort((a, b) => a.order - b.order);
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= reordered.length) return items;
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    return reordered.map((item, order) => ({ ...item, order }));
  }

  function moveHomeComponent(index: number, offset: number) {
    setRemoteConfig((current) => current
      ? { ...current, home: reorderItems(current.home, index, offset) }
      : current);
  }

  function moveMenuItem(index: number, offset: number) {
    setRemoteConfig((current) => current
      ? { ...current, menu: reorderItems(current.menu, index, offset) }
      : current);
  }

  async function saveAppConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId || !remoteConfig) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { branding, app, login, home, menu, version } = remoteConfig;
      const saved = await request<RemoteAppConfig>(`/tenants/${tokens.user.tenantId}/app/config`, {
        method: 'PUT',
        body: JSON.stringify({
          branding: { ...branding, name: branding.name.trim() },
          app: {
            ...app,
            name: app.name.trim(),
            description: app.description.trim(),
            supportEmail: app.supportEmail?.trim() || null,
            privacyUrl: app.privacyUrl?.trim() || null,
            termsUrl: app.termsUrl?.trim() || null
          },
          login: {
            ...login,
            title: login.title.trim(),
            subtitle: login.subtitle.trim(),
            cpfLabel: login.cpfLabel.trim(),
            passwordLabel: login.passwordLabel.trim(),
            buttonText: login.buttonText.trim(),
            helpText: login.helpText.trim(),
            backgroundImageUrl: login.backgroundImageUrl?.trim() || null
          },
          home: home.map((item, order) => ({ ...item, order })),
          menu: menu.map((item, order) => ({ ...item, order })),
          version: {
            ...version,
            maintenanceMessage: version.maintenanceMessage?.trim() || null
          }
        })
      });
      setRemoteConfig(localizeAppConfigTitles(saved));
      setNotice('Configuração remota do aplicativo salva.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível salvar a configuração.');
    } finally {
      setBusy(false);
    }
  }

  async function setFeature(key: string, enabled: boolean) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/app/features/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled })
      });
      setRemoteConfig((current) => current
        ? { ...current, features: { ...current.features, [key]: enabled } }
        : current);
      setNotice(`Funcionalidade ${enabled ? 'ativada' : 'desativada'}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar a funcionalidade.');
    } finally {
      setBusy(false);
    }
  }

  async function createBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/app/banners`, {
        method: 'POST',
        body: JSON.stringify({
          title: bannerForm.title.trim(),
          description: null,
          imageUrl: bannerForm.imageUrl.trim(),
          buttonText: bannerForm.buttonText.trim() || null,
          actionUrl: bannerForm.actionUrl.trim() || null,
          startsAt: null,
          endsAt: null,
          sortOrder: banners.length,
          enabled: true
        })
      });
      setBannerForm({ title: '', imageUrl: '', buttonText: '', actionUrl: '' });
      setNotice('Banner criado e publicado.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível criar o banner.');
    } finally {
      setBusy(false);
    }
  }

  async function setBannerEnabled(banner: AppBanner, enabled: boolean) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/app/banners/${banner.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: banner.title,
          description: banner.description,
          imageUrl: banner.imageUrl,
          buttonText: banner.buttonText,
          actionUrl: banner.actionUrl,
          startsAt: banner.startsAt,
          endsAt: banner.endsAt,
          sortOrder: banner.sortOrder,
          enabled
        })
      });
      setNotice(`Banner ${enabled ? 'publicado' : 'desativado'}.`);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar o banner.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteBanner(banner: AppBanner) {
    if (!tokens?.user.tenantId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/tenants/${tokens.user.tenantId}/app/banners/${banner.id}`, { method: 'DELETE' });
      setNotice('Banner removido.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível remover o banner.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    let logoutError = '';
    if (tokens) {
      try {
        const response = await fetchApi('/api/v1/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokens.accessToken}` }
        });
        if (!response.ok) logoutError = 'A sessão foi removida deste navegador, mas a API não confirmou o logout remoto.';
      } catch {
        logoutError = 'A sessão foi removida deste navegador, mas o logout remoto não pôde ser confirmado.';
      }
    }
    setTokens(null);
    window.sessionStorage.removeItem(ADMIN_SECTION_STORAGE_KEY);
    setTenants([]);
    setStaffUsers([]);
    if (logoutError) setError(logoutError);
  }

  if (!tokens) {
    return (
      <main className="platform-login">
        <form className="platform-login-card" onSubmit={handleLogin}>
          <div className="brand-mark">S</div>
          <p className="eyebrow">SUPER APPS · ADMINISTRAÇÃO V1</p>
          <h1>Acesse a plataforma</h1>
          <p className="muted">Use uma conta Super Admin ou Administrador do provedor.</p>
          {error && <div className="alert error">{error}</div>}
          <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Identificador do provedor (se necessário)<input value={tenantSlug} onChange={(event) => setTenantSlug(event.target.value.toLowerCase())} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={100} autoComplete="organization" /></label>
          <PasswordField label="Senha" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        </form>
      </main>
    );
  }

  return (
    <main className="platform-admin">
      <header className="platform-header">
        <div className="platform-brand"><span className="brand-mark small">S</span><span><strong>superapps</strong><small>ADMINISTRAÇÃO DA PLATAFORMA</small></span></div>
        <div className="platform-account"><span>{tokens.user.name} · {roleLabel(tokens.user.role)}</span><button className="secondary-button" onClick={() => void signOut()}>Sair</button></div>
      </header>
      <div className="platform-content">
        {(error || notice) && <div className={`alert ${error ? 'error' : 'success'}`}>{error || notice}<button onClick={() => { setError(''); setNotice(''); }}>×</button></div>}
        {tokens.user.role === 'SUPER_ADMIN' ? (
          <>
            <div className="platform-heading"><div><p className="eyebrow">GESTÃO MULTI-TENANT</p><h1>Provedores</h1><p className="muted">Crie tenants e gerencie seu ciclo de ativação.</p></div><button className="secondary-button" onClick={() => void loadData()}>Atualizar</button></div>
            <div className="platform-grid">
              <form className="surface-card platform-form" onSubmit={handleCreateTenant}>
                <h2>Novo provedor</h2>
                <p className="muted">O primeiro administrador receberá acesso depois que o tenant for ativado.</p>
                <label>Nome do provedor<input value={tenantForm.name} onChange={(event) => setTenantForm((current) => ({ ...current, name: event.target.value, slug: slugify(event.target.value) }))} minLength={2} maxLength={160} required /></label>
                <label>Identificador<input value={tenantForm.slug} onChange={(event) => setTenantForm((current) => ({ ...current, slug: slugify(event.target.value) }))} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" minLength={2} maxLength={100} required /></label>
                <label>Nome do administrador<input value={tenantForm.adminName} onChange={(event) => setTenantForm((current) => ({ ...current, adminName: event.target.value }))} minLength={2} maxLength={160} required /></label>
                <label>E-mail administrativo<input type="email" value={tenantForm.adminEmail} onChange={(event) => setTenantForm((current) => ({ ...current, adminEmail: event.target.value }))} maxLength={320} required /></label>
                <PasswordField label="Senha inicial" value={tenantForm.adminPassword} onChange={(event) => setTenantForm((current) => ({ ...current, adminPassword: event.target.value }))} minLength={8} maxLength={1024} autoComplete="new-password" required helpText="Mínimo de 8 caracteres." />
                <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Criar provedor'}</button>
              </form>
              <section className="surface-card platform-table-card">
                <div className="card-heading"><div><h2>Tenants cadastrados</h2><p>{tenants.length} provedores nesta página</p></div></div>
                {tenants.length === 0 ? <p className="muted">Nenhum provedor cadastrado.</p> : (
                  <div className="platform-tenant-list">
                    {tenants.map((tenant) => (
                      <article className="platform-tenant-row" key={tenant.id}>
                        <div><strong>{tenant.name}</strong><small>{tenant.slug} · {statusLabel(tenant.status)}</small></div>
                        {tenant.status === 'PENDING' && <button className="small-button" disabled={busy} onClick={() => void updateTenantStatus(tenant, 'ACTIVE')}>Ativar</button>}
                        {tenant.status === 'ACTIVE' && <button className="small-button" disabled={busy} onClick={() => void updateTenantStatus(tenant, 'SUSPENDED')}>Suspender</button>}
                        {tenant.status === 'SUSPENDED' && <button className="small-button" disabled={busy} onClick={() => void updateTenantStatus(tenant, 'ACTIVE')}>Reativar</button>}
                      </article>
                    ))}
                  </div>
                )}
              </section>
              <section className="surface-card platform-table-card">
                <div className="card-heading"><div><h2>Financeiro do SaaS</h2><p>Uso do painel e do aplicativo pelos provedores</p></div></div>
                <p className="muted">A cobrança pelo uso da plataforma está em preparação. Não há cobranças automáticas ativas; os boletos e pagamentos dos clientes permanecem somente no aplicativo do cliente.</p>
                <small className="muted">Status: cobrança ainda não configurada</small>
              </section>
            </div>
          </>
        ) : (
          <>
            <div className="platform-heading"><div><p className="eyebrow">ADMINISTRAÇÃO DO PROVEDOR</p><h1>{tokens.user.role === 'TENANT_ADMIN' ? 'Configurações do provedor' : 'Aplicativo do provedor'}</h1><p className="muted">Gerencie equipe, identidade, funcionalidades e conteúdo publicado no aplicativo.</p></div><button className="secondary-button" onClick={() => void loadData()}>Atualizar</button></div>
            <nav className="platform-tabs" aria-label="Administração do provedor">
              {tokens.user.role === 'TENANT_ADMIN' && <button className={providerSection === 'team' ? 'selected' : ''} onClick={() => setProviderSection('team')}>Equipe e permissões</button>}
              {tokens.user.role === 'TENANT_ADMIN' && <button className={providerSection === 'notifications' ? 'selected' : ''} onClick={() => setProviderSection('notifications')}>Notificações</button>}
              {tokens.user.role === 'TENANT_ADMIN' && <button className={providerSection === 'maintenance' ? 'selected' : ''} onClick={() => setProviderSection('maintenance')}>Manutenções</button>}
              {['TENANT_ADMIN', 'SUPPORT_MANAGER', 'ATTENDANT'].includes(tokens.user.role) && <button className={providerSection === 'chat' ? 'selected' : ''} onClick={() => setProviderSection('chat')}>Atendimento online</button>}
              {['TENANT_ADMIN', 'APP_MANAGER'].includes(tokens.user.role) && <button className={providerSection === 'app' ? 'selected' : ''} onClick={() => setProviderSection('app')}>Aplicativo</button>}
              {tokens.user.role === 'TENANT_ADMIN' && <button className={providerSection === 'integration' ? 'selected' : ''} onClick={() => setProviderSection('integration')}>Integração ERP</button>}
              {['TENANT_ADMIN', 'APP_MANAGER', 'MARKETING_MANAGER'].includes(tokens.user.role) && <button className={providerSection === 'banners' ? 'selected' : ''} onClick={() => setProviderSection('banners')}>Banners</button>}
            </nav>
            {providerSection === 'integration' && tokens.user.role === 'TENANT_ADMIN' && (
              <div className="platform-grid">
                <form className="surface-card platform-form" onSubmit={saveErpCredentials}>
                  <h2>Conectar ao SGP</h2>
                  <p className="muted">Informe o servidor, o nome do App e o token da API SGP. Os dados são criptografados e nunca retornam ao painel.</p>
                  <label>URL base do servidor SGP<input type="url" value={erpForm.server} onChange={(event) => setErpForm((current) => ({ ...current, server: event.target.value }))} maxLength={2048} placeholder="https://api.sgp.net.br" autoComplete="url" required /></label>
                  <label>Identificador do App SGP<input value={erpForm.app} onChange={(event) => setErpForm((current) => ({ ...current, app: event.target.value }))} maxLength={100} autoComplete="off" required /></label>
                  <label>Token SGP<input type="password" value={erpForm.token} onChange={(event) => setErpForm((current) => ({ ...current, token: event.target.value }))} maxLength={4096} autoComplete="new-password" required /></label>
                  <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar credenciais'}</button>
                </form>
                <section className="surface-card platform-table-card">
                  <div className="card-heading"><div><h2>Status da integração</h2><p>Provedor: SGP</p></div></div>
                  <div className="platform-tenant-list">
                    <article className="platform-tenant-row">
                      <div><strong>{erpIntegration?.configured ? 'Credenciais configuradas' : 'Não configurada'}</strong><small>Status: {erpIntegration?.status || 'not_configured'}</small></div>
                    </article>
                    {erpIntegration?.lastCheckedAt && <p className="muted">Último teste: {new Date(erpIntegration.lastCheckedAt).toLocaleString('pt-BR')}</p>}
                    <button className="secondary-button" type="button" disabled={busy || !erpIntegration?.configured} onClick={() => void testErpConnection()}>{busy ? 'Testando…' : 'Testar conexão'}</button>
                  </div>
                </section>
              </div>
            )}
            {providerSection === 'notifications' && tokens.user.role === 'TENANT_ADMIN' && (
              <div className="platform-grid">
                <form className="surface-card platform-form" onSubmit={(event) => void createNotification(event)}>
                  <h2>Novo comunicado</h2>
                  <p className="muted">
                    {remoteConfig?.features.notifications
                      ? 'O aviso ficará disponível na caixa de entrada do app durante o período definido.'
                      : 'Ative Notificações na aba Aplicativo antes de publicar comunicados.'}
                  </p>
                  <label>Título<input value={notificationForm.title} onChange={(event) => setNotificationForm((current) => ({ ...current, title: event.target.value }))} minLength={1} maxLength={160} required /></label>
                  <label>Tipo<select value={notificationForm.type} onChange={(event) => setNotificationForm((current) => ({ ...current, type: event.target.value as TenantNotification['type'] }))}><option value="information">Informação</option><option value="warning">Aviso</option><option value="alert">Alerta</option></select></label>
                  <label>Início<input type="datetime-local" value={notificationForm.startsAt} onChange={(event) => setNotificationForm((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
                  <label>Disponível até<input type="datetime-local" value={notificationForm.expiresAt} onChange={(event) => setNotificationForm((current) => ({ ...current, expiresAt: event.target.value }))} /></label>
                  <label>Mensagem<textarea value={notificationForm.message} onChange={(event) => setNotificationForm((current) => ({ ...current, message: event.target.value }))} minLength={1} maxLength={2000} rows={4} required /></label>
                  <button className="primary-button" type="submit" disabled={busy || !remoteConfig?.features.notifications}>{busy ? 'Publicando…' : 'Publicar comunicado'}</button>
                </form>
                <section className="surface-card platform-table-card">
                  <div className="card-heading"><div><h2>Comunicados</h2><p>{tenantNotifications.length} registros deste provedor</p></div></div>
                  <div className="platform-tenant-list">
                    {tenantNotifications.map((notification) => (
                      <article className="platform-tenant-row" key={notification.id}>
                        <div>
                          <strong>{notification.title}</strong>
                          <small>{notification.type === 'alert' ? 'Alerta' : notification.type === 'warning' ? 'Aviso' : 'Informação'} · {notification.status === 'active' ? 'Ativo' : notification.status === 'draft' ? 'Rascunho' : 'Inativo'}</small>
                          <p className="muted">{notification.message}</p>
                          <small>Todos os clientes · Início: {new Date(notification.startsAt).toLocaleString('pt-BR')} · {notification.expiresAt ? `Até ${new Date(notification.expiresAt).toLocaleString('pt-BR')}` : 'Sem expiração'}</small>
                        </div>
                        <div className="staff-actions">
                          <button className="small-button" disabled={busy || notification.status === 'draft'} onClick={() => void updateNotificationStatus(notification)}>{notification.status === 'active' ? 'Desativar' : 'Ativar'}</button>
                          <button className="small-button" disabled={busy} onClick={() => void deleteNotification(notification)}>Remover</button>
                        </div>
                      </article>
                    ))}
                    {!tenantNotifications.length && <p className="muted">{remoteConfig?.features.notifications ? 'Nenhum comunicado publicado.' : 'Ative o recurso para gerenciar comunicados.'}</p>}
                  </div>
                </section>
              </div>
            )}
            {providerSection === 'maintenance' && tokens.user.role === 'TENANT_ADMIN' && (
              <div className="platform-grid">
                <form className="surface-card platform-form" onSubmit={(event) => void saveMaintenance(event)}>
                  <h2>{maintenanceForm.id ? 'Editar manutenção' : 'Programar manutenção'}</h2>
                  <p className="muted">
                    {remoteConfig?.features.maintenance
                      ? 'Planos são comparados ao nome do plano no SGP. Áreas são exibidas como contexto, pois o vínculo atual não contém localização residencial.'
                      : 'Ative Manutenções na aba Aplicativo antes de publicar avisos.'}
                  </p>
                  <label>Título<input value={maintenanceForm.title} onChange={(event) => setMaintenanceForm((current) => ({ ...current, title: event.target.value }))} minLength={1} maxLength={160} required /></label>
                  <label>Descrição<textarea value={maintenanceForm.description} onChange={(event) => setMaintenanceForm((current) => ({ ...current, description: event.target.value }))} maxLength={2000} rows={4} /></label>
                  <label>Início<input type="datetime-local" value={maintenanceForm.startsAt} onChange={(event) => setMaintenanceForm((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
                  <label>Fim<input type="datetime-local" value={maintenanceForm.endsAt} onChange={(event) => setMaintenanceForm((current) => ({ ...current, endsAt: event.target.value }))} min={maintenanceForm.startsAt} required /></label>
                  <label>Status<select value={maintenanceForm.status} onChange={(event) => setMaintenanceForm((current) => ({ ...current, status: event.target.value as MaintenanceSchedule['status'] }))}><option value="scheduled">Programada</option><option value="active">Ativa</option><option value="completed">Concluída</option><option value="cancelled">Cancelada</option></select></label>
                  <label>Áreas afetadas<input value={maintenanceForm.affectedAreas} onChange={(event) => setMaintenanceForm((current) => ({ ...current, affectedAreas: event.target.value }))} placeholder="Bairros ou regiões separados por vírgula" /></label>
                  <label>Planos afetados<input value={maintenanceForm.affectedPlans} onChange={(event) => setMaintenanceForm((current) => ({ ...current, affectedPlans: event.target.value }))} placeholder="Nomes dos planos no SGP, separados por vírgula" /></label>
                  <div className="staff-actions">
                    <button className="primary-button" type="submit" disabled={busy || !remoteConfig?.features.maintenance}>{busy ? 'Salvando…' : maintenanceForm.id ? 'Salvar alterações' : 'Programar'}</button>
                    {maintenanceForm.id && <button className="secondary-button" type="button" disabled={busy} onClick={() => setMaintenanceForm((current) => ({ ...current, id: '', title: '', description: '' }))}>Cancelar edição</button>}
                  </div>
                </form>
                <section className="surface-card platform-table-card">
                  <div className="card-heading"><div><h2>Manutenções</h2><p>{maintenanceSchedules.length} registros deste provedor</p></div></div>
                  <div className="platform-tenant-list">
                    {maintenanceSchedules.map((schedule) => (
                      <article className="platform-tenant-row" key={schedule.id}>
                        <div>
                          <strong>{schedule.title}</strong>
                          <small>{schedule.status === 'cancelled' ? 'Cancelada' : schedule.status === 'completed' ? 'Concluída' : schedule.status === 'active' ? 'Ativa' : 'Programada'} · {new Date(schedule.startsAt).toLocaleString('pt-BR')} – {new Date(schedule.endsAt).toLocaleString('pt-BR')}</small>
                          {schedule.description && <p className="muted">{schedule.description}</p>}
                          {schedule.affectedAreas.length > 0 && <small>Áreas: {schedule.affectedAreas.join(', ')}</small>}
                          {schedule.affectedPlans.length > 0 && <small>Planos: {schedule.affectedPlans.join(', ')}</small>}
                        </div>
                        <div className="staff-actions">
                          <button className="small-button" disabled={busy || !remoteConfig?.features.maintenance} onClick={() => editMaintenance(schedule)}>Editar</button>
                          <button className="small-button" disabled={busy} onClick={() => void deleteMaintenance(schedule)}>Remover</button>
                        </div>
                      </article>
                    ))}
                    {!maintenanceSchedules.length && <p className="muted">{remoteConfig?.features.maintenance ? 'Nenhuma manutenção programada.' : 'Ative o recurso para gerenciar manutenções.'}</p>}
                  </div>
                </section>
              </div>
            )}
            {providerSection === 'chat' && ['TENANT_ADMIN', 'SUPPORT_MANAGER', 'ATTENDANT'].includes(tokens.user.role) && (
              <div className="platform-grid">
                <section className="surface-card platform-table-card">
                  <div className="card-heading">
                    <div><h2>Conversas</h2><p>{chatConversations.filter((conversation) => conversation.status === 'open').length} abertas · {remoteConfig?.features.chat === false ? 'Desativado' : chatConnected ? 'Conectado' : 'Reconectando…'}</p></div>
                    <button className="secondary-button" type="button" onClick={() => void loadData()}>Atualizar</button>
                  </div>
                  <div className="platform-tenant-list">
                    {chatConversations.map((conversation) => (
                      <button
                        className="platform-tenant-row platform-chat-conversation"
                        type="button"
                        key={conversation.id}
                        onClick={() => void selectChatConversation(conversation)}
                      >
                        <div>
                          <strong>{conversation.client.name}</strong>
                          <small>{conversation.status === 'open' ? 'Aberta' : 'Encerrada'}</small>
                          {conversation.satisfactionRating !== null && <small>Avaliação: {conversation.satisfactionRating}/5</small>}
                          {conversation.latestMessage && <small>{conversation.latestMessage.body}</small>}
                        </div>
                      </button>
                    ))}
                    {!chatConversations.length && <p className="muted">{remoteConfig?.features.chat === false ? 'Ative o recurso Chat na aba Aplicativo.' : 'Nenhuma conversa foi iniciada.'}</p>}
                  </div>
                </section>
                <section className="surface-card platform-table-card">
                  <div className="card-heading">
                    <div>
                      <h2>{selectedConversation?.client.name || 'Selecione uma conversa'}</h2>
                      {selectedConversation && <p>{selectedConversation.status === 'open' ? 'Aberta' : 'Encerrada'}</p>}
                      {selectedConversation && selectedConversation.satisfactionRating !== null && <p>Avaliação do cliente: {selectedConversation.satisfactionRating}/5</p>}
                    </div>
                    {selectedConversation && <button className="small-button" type="button" disabled={busy} onClick={() => void updateChatStatus(selectedConversation)}>{selectedConversation.status === 'open' ? 'Encerrar' : 'Reabrir'}</button>}
                  </div>
                  {chatError && <div className="alert error">{chatError}</div>}
                  <div className="platform-tenant-list platform-chat-messages">
                    {chatMessages.map((message) => (
                      <article className="platform-tenant-row" key={message.id}>
                        <div><strong>{message.senderName}</strong><small>{new Date(message.createdAt).toLocaleString('pt-BR')}</small><p>{message.body}</p></div>
                      </article>
                    ))}
                  </div>
                  {!selectedConversation && <p className="chat-reply-hint">Selecione uma conversa para começar a responder. Novas conversas aparecem quando o cliente envia a primeira mensagem.</p>}
                  {selectedConversation?.status === 'closed' && <p className="chat-reply-hint">Esta conversa está encerrada. Reabra-a para poder responder.</p>}
                  <form className="platform-form" onSubmit={sendChatReply}>
                    <label>Resposta<textarea value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder={!selectedConversation ? 'Selecione uma conversa primeiro' : selectedConversation.status !== 'open' ? 'Reabra a conversa para responder' : 'Digite sua resposta'} maxLength={2000} rows={3} disabled={!selectedConversation || selectedConversation.status !== 'open'} required /></label>
                    <button className="primary-button" type="submit" disabled={busy || !chatConnected || !selectedConversation || selectedConversation.status !== 'open' || !chatInput.trim()}>{busy ? 'Enviando…' : 'Enviar resposta'}</button>
                  </form>
                </section>
              </div>
            )}
            {providerSection === 'team' && tokens.user.role === 'TENANT_ADMIN' && (
              <div className="platform-grid">
                <form className="surface-card platform-form" onSubmit={handleCreateStaff}>
                  <h2>Novo usuário</h2>
                  <label>Nome<input value={staffForm.name} onChange={(event) => setStaffForm((current) => ({ ...current, name: event.target.value }))} minLength={2} maxLength={160} required /></label>
                  <label>E-mail<input type="email" value={staffForm.email} onChange={(event) => setStaffForm((current) => ({ ...current, email: event.target.value }))} maxLength={320} required /></label>
                  <PasswordField label="Senha inicial" value={staffForm.password} onChange={(event) => setStaffForm((current) => ({ ...current, password: event.target.value }))} minLength={8} maxLength={1024} autoComplete="new-password" required />
                  <label>Perfil<select value={staffForm.role} onChange={(event) => setStaffForm((current) => ({ ...current, role: event.target.value }))}>{staffRoles.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
                  <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Criar usuário'}</button>
                </form>
                <section className="surface-card platform-table-card">
                  <div className="card-heading"><div><h2>Equipe administrativa</h2><p>{staffUsers.length} usuários nesta página</p></div></div>
                  <div className="platform-tenant-list">
                    {staffUsers.map((user) => (
                      <article className="platform-tenant-row staff-row" key={user.id}>
                        <div><strong>{user.name}</strong><small>{user.email} · {roleLabel(user.role)} · {user.active ? 'Ativo' : 'Inativo'}</small></div>
                        {user.role !== 'TENANT_ADMIN' && (
                          <div className="staff-actions">
                            <select aria-label={`Perfil de ${user.name}`} value={user.role} disabled={busy} onChange={(event) => void updateStaff(user, { role: event.target.value })}>
                              {staffRoles.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                            </select>
                            <button className="small-button" disabled={busy} onClick={() => void updateStaff(user, { active: !user.active })}>{user.active ? 'Desativar' : 'Ativar'}</button>
                          </div>
                        )}
                      </article>
                    ))}
                    {staffUsers.length === 0 && <p className="muted">Nenhum usuário administrativo cadastrado.</p>}
                  </div>
                </section>
              </div>
            )}
            {providerSection === 'app' && remoteConfig && (
              <>
                <div className="platform-grid remote-config-layout">
                  <form className="surface-card platform-form" onSubmit={saveAppConfig}>
                    <h2>Identidade e publicação</h2>
                    <label>Nome da marca<input value={remoteConfig.branding.name} onChange={(event) => updateAppConfig('branding', 'name', event.target.value)} minLength={2} maxLength={160} required /></label>
                    <label>Nome do aplicativo<input value={remoteConfig.app.name} onChange={(event) => updateAppConfig('app', 'name', event.target.value)} minLength={2} maxLength={160} required /></label>
                    <label>Descrição<input value={remoteConfig.app.description} onChange={(event) => updateAppConfig('app', 'description', event.target.value)} maxLength={500} /></label>
                    <label>URL segura do logo<input type="url" value={remoteConfig.branding.logoUrl || ''} onChange={(event) => updateAppConfig('branding', 'logoUrl', event.target.value || null)} placeholder="https://..." /></label>
                    <div className="color-fields">
                      <label>Primária<input type="color" value={remoteConfig.branding.primaryColor} onChange={(event) => updateAppConfig('branding', 'primaryColor', event.target.value)} /></label>
                      <label>Secundária<input type="color" value={remoteConfig.branding.secondaryColor} onChange={(event) => updateAppConfig('branding', 'secondaryColor', event.target.value)} /></label>
                      <label>Fundo<input type="color" value={remoteConfig.branding.backgroundColor} onChange={(event) => updateAppConfig('branding', 'backgroundColor', event.target.value)} /></label>
                    </div>
                    <label>Tema<select value={remoteConfig.branding.theme} onChange={(event) => updateAppConfig('branding', 'theme', event.target.value)}><option value="light">Claro</option><option value="dark">Escuro</option><option value="system">Sistema</option></select></label>
                    <label>E-mail de suporte<input type="email" value={remoteConfig.app.supportEmail || ''} onChange={(event) => updateAppConfig('app', 'supportEmail', event.target.value || null)} /></label>
                    <label>Política de privacidade<input type="url" value={remoteConfig.app.privacyUrl || ''} onChange={(event) => updateAppConfig('app', 'privacyUrl', event.target.value || null)} placeholder="https://..." /></label>
                    <label>Termos de uso<input type="url" value={remoteConfig.app.termsUrl || ''} onChange={(event) => updateAppConfig('app', 'termsUrl', event.target.value || null)} placeholder="https://..." /></label>
                    <h3>Tela de acesso do cliente</h3>
                    <label>Título<textarea value={remoteConfig.login.title} onChange={(event) => updateAppConfig('login', 'title', event.target.value)} maxLength={80} rows={2} required /></label>
                    <label>Subtítulo<textarea value={remoteConfig.login.subtitle} onChange={(event) => updateAppConfig('login', 'subtitle', event.target.value)} maxLength={240} rows={2} /></label>
                    <label>Imagem de fundo (URL HTTPS)<input type="url" value={remoteConfig.login.backgroundImageUrl || ''} onChange={(event) => updateAppConfig('login', 'backgroundImageUrl', event.target.value || null)} placeholder="https://..." /></label>
                    <label>Rótulo do CPF/CNPJ<input value={remoteConfig.login.cpfLabel} onChange={(event) => updateAppConfig('login', 'cpfLabel', event.target.value)} maxLength={80} required /></label>
                    <label>Rótulo da senha<input value={remoteConfig.login.passwordLabel} onChange={(event) => updateAppConfig('login', 'passwordLabel', event.target.value)} maxLength={80} required /></label>
                    <label>Texto do botão de acesso<input value={remoteConfig.login.buttonText} onChange={(event) => updateAppConfig('login', 'buttonText', event.target.value)} maxLength={80} required /></label>
                    <label>Texto de ajuda<textarea value={remoteConfig.login.helpText} onChange={(event) => updateAppConfig('login', 'helpText', event.target.value)} maxLength={240} rows={2} /></label>
                    <div className="version-fields">
                      <label>Versão mínima<input value={remoteConfig.version.minimumVersion} onChange={(event) => updateAppConfig('version', 'minimumVersion', event.target.value)} pattern="[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9.-]+)?" required /></label>
                      <label>Última versão<input value={remoteConfig.version.latestVersion} onChange={(event) => updateAppConfig('version', 'latestVersion', event.target.value)} pattern="[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9.-]+)?" required /></label>
                    </div>
                    <label className="toggle-row"><input type="checkbox" checked={remoteConfig.version.forceUpdate} onChange={(event) => updateAppConfig('version', 'forceUpdate', event.target.checked)} />Exigir atualização do aplicativo</label>
                    <label className="toggle-row"><input type="checkbox" checked={remoteConfig.version.maintenanceMode} onChange={(event) => updateAppConfig('version', 'maintenanceMode', event.target.checked)} />Modo de manutenção</label>
                    <label>Mensagem de manutenção<input value={remoteConfig.version.maintenanceMessage || ''} onChange={(event) => updateAppConfig('version', 'maintenanceMessage', event.target.value || null)} maxLength={500} /></label>
                    <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Publicar configuração'}</button>
                  </form>
                  <div className="remote-config-side">
                    <section className="surface-card">
                      <div className="card-heading"><div><h2>Funcionalidades</h2><p>Recursos desativados também são ocultados pela configuração remota.</p></div></div>
                      <div className="feature-toggle-list">
                        {Object.entries(remoteConfig.features).map(([key, enabled]) => (
                          <label className="feature-toggle-row" key={key}>
                            <span><strong>{getFeatureLabel(key).name}</strong><small>{getFeatureLabel(key).description} {enabled ? 'Disponível no aplicativo.' : 'Desativada.'}</small></span>
                            <input type="checkbox" checked={enabled} disabled={busy} onChange={(event) => void setFeature(key, event.target.checked)} />
                          </label>
                        ))}
                      </div>
                    </section>
                    <section className="surface-card">
                      <div className="card-heading"><div><h2>Home do aplicativo</h2><p>Ative e ordene os componentes da tela inicial.</p></div></div>
                      <div className="builder-list">
                        {[...remoteConfig.home].sort((a, b) => a.order - b.order).map((item, index, list) => (
                          <div className="builder-row" key={item.key}>
                            <div className="builder-fields">
                              <label className="toggle-row"><input type="checkbox" checked={item.enabled} onChange={(event) => setRemoteConfig((current) => current ? { ...current, home: current.home.map((entry) => entry.key === item.key ? { ...entry, enabled: event.target.checked } : entry) } : current)} /><span>{getConfigItemLabel(item.key)}</span></label>
                              <input aria-label={`Título de ${getConfigItemLabel(item.key)}`} title={`Título de ${getConfigItemLabel(item.key)}`} value={item.title} placeholder={getConfigItemLabel(item.key)} maxLength={80} onChange={(event) => setRemoteConfig((current) => current ? { ...current, home: current.home.map((entry) => entry.key === item.key ? { ...entry, title: event.target.value } : entry) } : current)} />
                              <input aria-label={`Ícone de ${getConfigItemLabel(item.key)}`} title={`Ícone de ${getConfigItemLabel(item.key)}`} value={item.icon} maxLength={80} onChange={(event) => setRemoteConfig((current) => current ? { ...current, home: current.home.map((entry) => entry.key === item.key ? { ...entry, icon: event.target.value } : entry) } : current)} />
                            </div>
                            <div><button type="button" className="small-button" aria-label={`Mover ${item.title} para cima`} disabled={index === 0} onClick={() => moveHomeComponent(index, -1)}>↑</button><button type="button" className="small-button" aria-label={`Mover ${item.title} para baixo`} disabled={index === list.length - 1} onClick={() => moveHomeComponent(index, 1)}>↓</button></div>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className="surface-card">
                      <div className="card-heading"><div><h2>Menu dinâmico</h2><p>Controle a navegação apresentada ao cliente.</p></div></div>
                      <div className="builder-list">
                        {[...remoteConfig.menu].sort((a, b) => a.order - b.order).map((item, index, list) => (
                          <div className="builder-row" key={item.key}>
                            <div className="builder-fields menu-builder-fields">
                              <label className="toggle-row"><input type="checkbox" checked={item.enabled} onChange={(event) => setRemoteConfig((current) => current ? { ...current, menu: current.menu.map((entry) => entry.key === item.key ? { ...entry, enabled: event.target.checked } : entry) } : current)} /><span>{getConfigItemLabel(item.key)}</span></label>
                              <input aria-label={`Título de ${getConfigItemLabel(item.key)}`} title={`Título de ${getConfigItemLabel(item.key)}`} value={item.title} placeholder={getConfigItemLabel(item.key)} maxLength={80} onChange={(event) => setRemoteConfig((current) => current ? { ...current, menu: current.menu.map((entry) => entry.key === item.key ? { ...entry, title: event.target.value } : entry) } : current)} />
                              <input aria-label={`Ícone de ${getConfigItemLabel(item.key)}`} title={`Ícone de ${getConfigItemLabel(item.key)}`} value={item.icon} maxLength={80} onChange={(event) => setRemoteConfig((current) => current ? { ...current, menu: current.menu.map((entry) => entry.key === item.key ? { ...entry, icon: event.target.value } : entry) } : current)} />
                              <input aria-label={`Rota interna de ${getConfigItemLabel(item.key)}`} title={`Rota interna de ${getConfigItemLabel(item.key)}`} value={item.route} maxLength={200} onChange={(event) => setRemoteConfig((current) => current ? { ...current, menu: current.menu.map((entry) => entry.key === item.key ? { ...entry, route: event.target.value } : entry) } : current)} />
                            </div>
                            <div><button type="button" className="small-button" aria-label={`Mover ${item.title} para cima`} disabled={index === 0} onClick={() => moveMenuItem(index, -1)}>↑</button><button type="button" className="small-button" aria-label={`Mover ${item.title} para baixo`} disabled={index === list.length - 1} onClick={() => moveMenuItem(index, 1)}>↓</button></div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              </>
            )}
            {providerSection === 'banners' && (
              <div className="platform-grid">
                {tokens.user.role !== 'MARKETING_MANAGER' && (
                  <form className="surface-card platform-form" onSubmit={createBanner}>
                    <h2>Novo banner</h2>
                    <p className="muted">Imagens devem usar HTTPS. Agendamento avançado pode ser configurado pela API.</p>
                    <label>Título<input value={bannerForm.title} onChange={(event) => setBannerForm((current) => ({ ...current, title: event.target.value }))} maxLength={160} required /></label>
                    <label>URL HTTPS da imagem<input type="url" value={bannerForm.imageUrl} onChange={(event) => setBannerForm((current) => ({ ...current, imageUrl: event.target.value }))} pattern="https://.+" required /></label>
                    <label>Texto do botão<input value={bannerForm.buttonText} onChange={(event) => setBannerForm((current) => ({ ...current, buttonText: event.target.value }))} maxLength={80} /></label>
                    <label>Ação (URL HTTPS ou rota do app)<input value={bannerForm.actionUrl} onChange={(event) => setBannerForm((current) => ({ ...current, actionUrl: event.target.value }))} placeholder="/billing ou https://..." /></label>
                    <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Publicando…' : 'Publicar banner'}</button>
                  </form>
                )}
                <section className="surface-card platform-table-card">
                  <div className="card-heading"><div><h2>Banners publicados</h2><p>{banners.length} banners configurados</p></div></div>
                  <div className="platform-tenant-list">
                    {banners.map((banner) => (
                      <article className="platform-tenant-row" key={banner.id}>
                        <div><strong>{banner.title}</strong><small>{banner.enabled ? 'Publicado' : 'Desativado'} · Ordem {banner.sortOrder}</small></div>
                        <div className="staff-actions">
                          <button className="small-button" disabled={busy} onClick={() => void setBannerEnabled(banner, !banner.enabled)}>{banner.enabled ? 'Desativar' : 'Publicar'}</button>
                          {tokens.user.role !== 'MARKETING_MANAGER' && <button className="small-button danger-button" disabled={busy} onClick={() => void deleteBanner(banner)}>Excluir</button>}
                        </div>
                      </article>
                    ))}
                    {banners.length === 0 && <p className="muted">Nenhum banner criado.</p>}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
