import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  apiRequest,
  AppConfig,
  Invoice,
  login,
  Notification,
  SgpIntegration,
  SessionUser,
  Tenant,
  Ticket,
  User
} from './api';
import PasswordField from './PasswordField';
import { getFeatureLabel } from './featureLabels';

type Section = 'overview' | 'tickets' | 'billing' | 'notifications' | 'integrations' | 'users' | 'settings';

const sections: { key: Section; label: string; glyph: string }[] = [
  { key: 'overview', label: 'Visão geral', glyph: '◫' },
  { key: 'tickets', label: 'Atendimento', glyph: '◷' },
  { key: 'billing', label: 'Faturamento', glyph: '＄' },
  { key: 'notifications', label: 'Notificações', glyph: '◉' },
  { key: 'integrations', label: 'Integrações', glyph: '⌘' },
  { key: 'users', label: 'Usuários', glyph: '♙' },
  { key: 'settings', label: 'Configurações', glyph: '⚙' }
];

const statusLabels: Record<string, string> = {
  open: 'Aberto',
  in_progress: 'Em andamento',
  resolved: 'Resolvido',
  closed: 'Fechado',
  paid: 'Paga',
  pending: 'Pendente',
  overdue: 'Vencida',
  enabled: 'Ativa',
  disabled: 'Desativada',
  not_configured: 'Não configurado',
  configured: 'Credenciais salvas',
  connected: 'Conectado',
  error: 'Falha na conexão'
};

function dateLabel(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR');
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('super-admin-token') || '');
  const [user, setUser] = useState<SessionUser | null>(() => {
    const saved = localStorage.getItem('super-admin-user');
    return saved ? JSON.parse(saved) as SessionUser : null;
  });
  const [tenantId, setTenantId] = useState(() => localStorage.getItem('super-admin-tenant') || 'tenant-1');
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginEmail, setLoginEmail] = useState('admin@netvip.local');
  const [loginPassword, setLoginPassword] = useState('admin123');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [sgpIntegration, setSgpIntegration] = useState<SgpIntegration | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [flags, setFlags] = useState<{ key: string; name: string; status: string }[]>([]);
  const [ticketStatus, setTicketStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [dashboard, setDashboard] = useState<Record<string, string | number>>({});

  const api = useCallback(<T,>(path: string, options: RequestInit = {}) => {
    return apiRequest<T>(path, { ...options, token, tenantId });
  }, [tenantId, token]);

  const loadData = useCallback(async () => {
    if (!token || !user) return;
    setError('');
    try {
      const results = await Promise.all([
        api<{ stats: Record<string, string | number>; tenant: Tenant }>('/api/dashboard'),
        api<{ tickets: Ticket[] }>('/api/tickets'),
        api<{ users: User[] }>('/api/users'),
        api<AppConfig>('/api/app-config'),
        api<{ featureFlags: { key: string; name: string; status: string }[] }>('/api/feature-flags'),
        user.role === 'super_admin' ? api<{ tenants: Tenant[] }>('/api/tenants') : Promise.resolve(null)
      ]);
      setDashboard(results[0].stats);
      setTenant(results[0].tenant);
      setTickets(results[1].tickets);
      setUsers(results[2].users);
      setConfig(results[3]);
      setFlags(results[4].featureFlags);
      if (results[4].featureFlags.some((flag) => flag.key === 'billing' && flag.status === 'enabled')) {
        const billing = await api<{ billing: { invoices: Invoice[] } }>('/api/client/billing');
        setInvoices(billing.billing.invoices);
      } else {
        setInvoices([]);
      }
      if (results[4].featureFlags.some((flag) => flag.key === 'notifications' && flag.status === 'enabled')) {
        const noticeData = await api<{ notifications: Notification[] }>('/api/notifications');
        setNotifications(noticeData.notifications);
      } else {
        setNotifications([]);
      }
      if (['super_admin', 'provider_admin'].includes(user.role) && results[4].featureFlags.some((flag) => flag.key === 'integrations' && flag.status === 'enabled')) {
        const integrationData = await api<{ integration: SgpIntegration }>('/api/integrations/sgp');
        setSgpIntegration(integrationData.integration);
      } else {
        setSgpIntegration(null);
      }
      if (results[5]) setTenantChoices(results[5].tenants);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Falha ao carregar os dados.';
      setError(message);
      if (message.toLowerCase().includes('token') || message.toLowerCase().includes('unauthorized')) {
        signOut();
      }
    }
  }, [api, token, user]);

  const [tenantChoices, setTenantChoices] = useState<Tenant[]>([]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function signOut() {
    localStorage.removeItem('super-admin-token');
    localStorage.removeItem('super-admin-user');
    setToken('');
    setUser(null);
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login(loginEmail, loginPassword);
      const activeTenantId = result.user.role === 'super_admin' ? tenantId : (result.user.tenantId || tenantId);
      setTenantId(activeTenantId);
      localStorage.setItem('super-admin-tenant', activeTenantId);
      localStorage.setItem('super-admin-token', result.token);
      localStorage.setItem('super-admin-user', JSON.stringify(result.user));
      setToken(result.token);
      setUser(result.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Falha ao entrar.');
    } finally {
      setBusy(false);
    }
  }

  async function mutate(path: string, options: RequestInit, successMessage: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(path, options);
      await loadData();
      setNotice(successMessage);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  const filteredTickets = useMemo(() => tickets.filter((ticket) => {
    const matchesStatus = ticketStatus === 'all' || ticket.status === ticketStatus;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${ticket.id} ${ticket.title} ${ticket.category}`.toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  }), [search, ticketStatus, tickets]);

  if (!token || !user) {
    return (
      <main className="login-layout">
        <section className="login-brand">
          <div className="brand-mark">S</div>
          <p className="eyebrow">SUPER APPS · ISP PLATFORM</p>
          <h1>Uma operação mais simples começa por aqui.</h1>
          <p>Gerencie atendimento, clientes e serviços em um só lugar.</p>
          <div className="login-decoration"><span /><span /><span /><span /></div>
        </section>
        <section className="login-side">
          <form className="login-card" onSubmit={handleLogin}>
            <p className="eyebrow">BEM-VINDO DE VOLTA</p>
            <h2>Acesse o painel</h2>
            <p className="muted">Entre com sua conta administrativa do provedor.</p>
            <label>E-mail<input type="email" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} required autoComplete="username" /></label>
            <PasswordField label="Senha" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required autoComplete="current-password" />
            <label>Tenant ID<input value={tenantId} onChange={(event) => setTenantId(event.target.value)} required /></label>
            {error && <p className="alert error">{error}</p>}
            <button className="primary-button full-width" disabled={busy}>{busy ? 'Entrando…' : 'Entrar no painel'} <span>→</span></button>
            <p className="login-hint">Demonstração: admin@netvip.local · admin123</p>
          </form>
        </section>
      </main>
    );
  }

  const canManage = ['super_admin', 'provider_admin'].includes(user.role);
  const activeCount = tickets.filter((ticket) => ['open', 'in_progress'].includes(ticket.status)).length;
  const balance = invoices.filter((invoice) => ['pending', 'overdue'].includes(invoice.status)).reduce((sum, invoice) => sum + invoice.amount, 0);

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <a className="brand" href={import.meta.env.BASE_URL}><span className="brand-mark small">S</span><span>super<span className="brand-light">apps</span><small>ISP MANAGEMENT</small></span></a>
        <div className="tenant-picker">
          <span className="tenant-avatar">{(tenant?.name || 'N').slice(0, 1)}</span>
          <span><strong>{tenant?.name || 'Carregando…'}</strong><small>Provedor ativo</small></span>
          {user.role === 'super_admin' && tenantChoices.length > 0 && (
            <select aria-label="Selecionar tenant" value={tenantId} onChange={(event) => {
              setTenantId(event.target.value);
              localStorage.setItem('super-admin-tenant', event.target.value);
            }}>
              {tenantChoices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          )}
        </div>
        <span className="nav-caption">WORKSPACE</span>
        <nav className="main-nav">
          {sections.filter((item) => item.key !== 'integrations' || canManage).map((item) => (
            <button className={section === item.key ? 'nav-item selected' : 'nav-item'} key={item.key} onClick={() => setSection(item.key)}>
              <span className="nav-glyph">{item.glyph}</span>{item.label}
              {item.key === 'tickets' && activeCount > 0 && <span className="nav-badge">{activeCount}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-card"><span className="user-avatar">{user.name.slice(0, 1)}</span><span><strong>{user.name}</strong><small>{user.role.replace('_', ' ')}</small></span><button title="Sair" onClick={signOut}>↗</button></div>
          <span className="sidebar-version">SUPER APPS · MVP 1.0</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{sections.find((item) => item.key === section)?.label}</strong></div>
          <div className="topbar-actions"><span className="connection-state"><i /> Sistema operacional</span><button className="icon-button" onClick={() => void loadData()} title="Atualizar">↻</button><span className="top-avatar">{user.name.slice(0, 1)}</span></div>
        </header>
        <div className="page-content">
          {(error || notice) && <div className={`alert ${error ? 'error' : 'success'}`}>{error || notice}<button onClick={() => { setError(''); setNotice(''); }}>×</button></div>}
          {section === 'overview' && (
            <>
              <div className="page-heading"><div><p className="eyebrow">PAINEL DO PROVEDOR</p><h1>Olá, {user.name.split(' ')[0]} <span>✦</span></h1><p className="muted">Aqui está o panorama da sua operação hoje.</p></div><button className="secondary-button" onClick={() => void loadData()}>↻ Atualizar dados</button></div>
              <div className="metric-grid">
                <Metric label="Usuários ativos" value={dashboard.activeUsers ?? users.length} trend="Base de clientes" icon="♙" tone="blue" />
                <Metric label="Chamados ativos" value={activeCount} trend={`${tickets.length} chamados no período`} icon="◷" tone="orange" />
                <Metric label="Saldo em aberto" value={balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} trend="Faturas pendentes e vencidas" icon="＄" tone="purple" />
                <Metric label="Versão do app" value={dashboard.currentVersion ?? '—'} trend="Todos os sistemas online" icon="⌁" tone="green" />
              </div>
              <div className="content-grid">
                <section className="surface-card"><div className="card-heading"><div><h2>Atendimento recente</h2><p>Chamados que precisam de atenção</p></div><button className="text-button" onClick={() => setSection('tickets')}>Ver todos →</button></div>
                  <TicketTable tickets={tickets.slice(0, 5)} onStatusChange={(id, status) => void mutate(`/api/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, 'Status do chamado atualizado.')} />
                </section>
                <section className="surface-card"><div className="card-heading"><div><h2>Visão financeira</h2><p>Faturas do seu tenant</p></div><button className="text-button" onClick={() => setSection('billing')}>Abrir financeiro →</button></div>
                  <div className="billing-highlight"><span className="highlight-icon">＄</span><span><small>Total em aberto</small><strong>{balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></span></div>
                  <div className="invoice-mini-list">{invoices.slice(0, 4).map((invoice) => <div className="mini-row" key={invoice.id}><span><strong>{invoice.description || invoice.id}</strong><small>Vencimento {dateLabel(invoice.dueDate)}</small></span><StatusPill status={invoice.status} /><b>{invoice.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b></div>)}</div>
                </section>
              </div>
            </>
          )}
          {section === 'tickets' && (
            <section className="surface-card full-card">
              <div className="page-heading compact"><div><p className="eyebrow">CENTRAL DE SUPORTE</p><h1>Atendimento</h1><p className="muted">Acompanhe e atualize os chamados dos clientes.</p></div></div>
              <div className="table-toolbar"><input className="search-input" placeholder="Buscar chamado…" value={search} onChange={(event) => setSearch(event.target.value)} /><select value={ticketStatus} onChange={(event) => setTicketStatus(event.target.value)}><option value="all">Todos os status</option><option value="open">Abertos</option><option value="in_progress">Em andamento</option><option value="resolved">Resolvidos</option><option value="closed">Fechados</option></select><span>{filteredTickets.length} chamados</span></div>
              <TicketTable tickets={filteredTickets} onStatusChange={(id, status) => void mutate(`/api/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, 'Status do chamado atualizado.')} />
            </section>
          )}
          {section === 'billing' && flags.some((flag) => flag.key === 'billing' && flag.status === 'enabled') && (
            <BillingSection
              invoices={invoices}
              users={users.filter((item) => item.role === 'client')}
              canManage={canManage}
              busy={busy}
              onCreate={(payload) => void mutate('/api/invoices', { method: 'POST', body: JSON.stringify(payload) }, 'Fatura de demonstração criada.')}
              onStatusChange={(id, status) => void mutate(`/api/invoices/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, 'Status da fatura atualizado.')}
            />
          )}
          {section === 'billing' && !flags.some((flag) => flag.key === 'billing' && flag.status === 'enabled') && (
            <section className="surface-card full-card"><h2>Faturamento desativado</h2><p className="muted">Ative o recurso Financeiro em Configurações para acessar as faturas deste tenant.</p></section>
          )}
          {section === 'users' && <UsersSection users={users} canManage={canManage} canMapSgp={canManage && flags.some((flag) => flag.key === 'integrations' && flag.status === 'enabled')} busy={busy} onCreate={(payload) => void mutate('/api/users', { method: 'POST', body: JSON.stringify(payload) }, 'Usuário criado.')} onMapSgp={(id, payload) => void mutate(`/api/users/${encodeURIComponent(id)}/sgp-mapping`, { method: 'PATCH', body: JSON.stringify(payload) }, 'Vínculo do cliente com o SGP salvo.')} />}
          {section === 'notifications' && flags.some((flag) => flag.key === 'notifications' && flag.status === 'enabled') && (
            <NotificationsSection
              notifications={notifications}
              users={users.filter((item) => item.role === 'client')}
              canManage={canManage}
              busy={busy}
              onCreate={(payload) => void mutate('/api/notifications', { method: 'POST', body: JSON.stringify(payload) }, 'Notificação publicada no app dos clientes.')}
              onDelete={(id) => void mutate(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'Notificação removida.')}
            />
          )}
          {section === 'notifications' && !flags.some((flag) => flag.key === 'notifications' && flag.status === 'enabled') && (
            <section className="surface-card full-card"><h2>Notificações desativadas</h2><p className="muted">Ative o módulo Notificações em Configurações para publicar comunicados no app.</p></section>
          )}
          {section === 'integrations' && flags.some((flag) => flag.key === 'integrations' && flag.status === 'enabled') && sgpIntegration && (
            <IntegrationsSection
              integration={sgpIntegration}
              canManage={canManage}
              busy={busy}
              onSave={(payload) => void mutate('/api/integrations/sgp', { method: 'PUT', body: JSON.stringify(payload) }, 'Credenciais do SGP salvas com segurança.')}
              onTest={() => void mutate('/api/integrations/sgp/test', { method: 'POST' }, 'Conexão com a API SGP validada.')}
            />
          )}
          {section === 'integrations' && !flags.some((flag) => flag.key === 'integrations' && flag.status === 'enabled') && (
            <section className="surface-card full-card"><h2>Integrações desativadas</h2><p className="muted">Ative Integrações ERP em Configurações para configurar o SGP.</p></section>
          )}
          {section === 'settings' && config && <SettingsSection config={config} flags={flags} canManage={canManage} busy={busy} onSave={(payload) => void mutate('/api/app-config', { method: 'PUT', body: JSON.stringify(payload) }, 'Configurações salvas.')} onToggle={(key) => void mutate(`/api/feature-flags/${encodeURIComponent(key)}/toggle`, { method: 'POST' }, 'Recurso atualizado.')} />}
        </div>
      </main>
    </div>
  );
}

function Metric({ label, value, trend, icon, tone }: { label: string; value: string | number; trend: string; icon: string; tone: string }) {
  return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><p>{label}</p><strong>{value}</strong><small><i />{trend}</small></article>;
}

function StatusPill({ status }: { status: string }) {
  return <span className={`status-pill ${status}`}>{statusLabels[status] || status}</span>;
}

function TicketTable({ tickets, onStatusChange }: { tickets: Ticket[]; onStatusChange: (id: string, status: string) => void }) {
  if (!tickets.length) return <div className="empty-state"><span>✓</span><strong>Nenhum chamado encontrado</strong><small>Novos chamados aparecerão aqui.</small></div>;
  return <div className="table-wrap"><table><thead><tr><th>CHAMADO</th><th>CLIENTE / CATEGORIA</th><th>PRIORIDADE</th><th>STATUS</th><th>ATUALIZADO</th><th /></tr></thead><tbody>{tickets.map((ticket) => (
    <tr key={ticket.id}><td><strong>{ticket.title}</strong><small>{ticket.id}</small></td><td><span>{ticket.category}</span><small>{ticket.description}</small></td><td><span className={`priority ${ticket.priority}`}>● {ticket.priority}</span></td><td><select aria-label={`Status de ${ticket.title}`} value={ticket.status} onChange={(event) => onStatusChange(ticket.id, event.target.value)}><option value="open">Aberto</option><option value="in_progress">Em andamento</option><option value="resolved">Resolvido</option><option value="closed">Fechado</option></select></td><td>{new Date(ticket.updatedAt || ticket.createdAt).toLocaleDateString('pt-BR')}</td><td><details className="ticket-comments"><summary aria-label="Comentários">···</summary><div>{ticket.comments?.length ? ticket.comments.map((comment) => <p key={comment.id}>{comment.text}</p>) : <p>Sem comentários.</p>}</div></details></td></tr>
  ))}</tbody></table></div>;
}

function BillingSection({ invoices, users, canManage, busy, onCreate, onStatusChange }: {
  invoices: Invoice[];
  users: User[];
  canManage: boolean;
  busy: boolean;
  onCreate: (payload: { customerId: string; description: string; dueDate: string; amount: number }) => void;
  onStatusChange: (id: string, status: string) => void;
}) {
  const [form, setForm] = useState({ customerId: users[0]?.id || '', description: '', dueDate: '', amount: '' });
  useEffect(() => setForm((current) => ({ ...current, customerId: current.customerId || users[0]?.id || '' })), [users]);
  const balance = invoices.filter((invoice) => ['pending', 'overdue'].includes(invoice.status)).reduce((sum, invoice) => sum + invoice.amount, 0);
  return <div className="stacked-content"><div className="page-heading compact"><div><p className="eyebrow">GESTÃO FINANCEIRA</p><h1>Faturamento</h1><p className="muted">Controle demonstrativo das faturas do provedor.</p></div><div className="balance-chip"><small>Em aberto</small><strong>{balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></div></div>
    {canManage && <form className="surface-card create-invoice" onSubmit={(event) => { event.preventDefault(); onCreate({ ...form, amount: Number(form.amount) }); setForm({ customerId: users[0]?.id || '', description: '', dueDate: '', amount: '' }); }}>
      <div><h2>Nova fatura</h2><p>Somente registro demonstrativo. Não processa pagamentos.</p></div>
      <label>Cliente<select required value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></label>
      <label>Descrição<input required value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label>Vencimento<input type="date" required value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
      <label>Valor (R$)<input type="number" min="0.01" step="0.01" required value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></label>
      <button className="primary-button" disabled={busy || !users.length}>Criar fatura</button>
    </form>}
    <section className="surface-card full-card"><div className="card-heading"><div><h2>Faturas</h2><p>{invoices.length} registros</p></div></div><div className="table-wrap"><table><thead><tr><th>FATURA</th><th>CLIENTE</th><th>VENCIMENTO</th><th>VALOR</th><th>STATUS</th><th>AÇÃO</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id}><td><strong>{invoice.description || invoice.id}</strong><small>{invoice.id}</small></td><td>{users.find((user) => user.id === invoice.customerId)?.name || 'Cliente'}</td><td>{dateLabel(invoice.dueDate)}</td><td><strong>{invoice.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></td><td><StatusPill status={invoice.status} /></td><td>{canManage && <button className="small-button" disabled={busy} onClick={() => onStatusChange(invoice.id, invoice.status === 'paid' ? 'pending' : 'paid')}>{invoice.status === 'paid' ? 'Reabrir' : 'Registrar baixa'}</button>}</td></tr>)}</tbody></table></div></section>
  </div>;
}

function NotificationsSection({ notifications, users, canManage, busy, onCreate, onDelete }: {
  notifications: Notification[];
  users: User[];
  canManage: boolean;
  busy: boolean;
  onCreate: (payload: { title: string; message: string; type: string; status: string; targetUserId: string | null; expiresAt: string }) => void;
  onDelete: (id: string) => void;
}) {
  const defaultExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const [form, setForm] = useState({ title: '', message: '', type: 'information', targetUserId: '', expiresAt: defaultExpiry });
  const activeCount = notifications.filter((notification) => notification.status === 'active').length;
  return <div className="stacked-content">
    <div className="page-heading compact">
      <div><p className="eyebrow">COMUNICAÇÃO COM CLIENTES</p><h1>Notificações</h1><p className="muted">Publique comunicados na caixa de entrada do app do cliente.</p></div>
      <div className="balance-chip"><small>Publicadas</small><strong>{activeCount}</strong></div>
    </div>
    {canManage && <form className="surface-card create-invoice notification-form" onSubmit={(event) => {
      event.preventDefault();
      onCreate({
        title: form.title.trim(),
        message: form.message.trim(),
        type: form.type,
        status: 'active',
        targetUserId: form.targetUserId || null,
        expiresAt: new Date(form.expiresAt).toISOString()
      });
      setForm({ title: '', message: '', type: 'information', targetUserId: '', expiresAt: defaultExpiry });
    }}>
      <div><h2>Novo comunicado</h2><p>O aviso ficará disponível no app enquanto estiver ativo.</p></div>
      <label>Título<input required maxLength={100} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label>Tipo<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="information">Informação</option><option value="warning">Aviso</option><option value="alert">Alerta</option></select></label>
      <label>Destinatários<select value={form.targetUserId} onChange={(event) => setForm({ ...form, targetUserId: event.target.value })}><option value="">Todos os clientes</option>{users.map((client) => <option key={client.id} value={client.id}>{client.name} · {client.email}</option>)}</select></label>
      <label>Disponível até<input type="datetime-local" required value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></label>
      <label className="notification-message">Mensagem<textarea required maxLength={1000} rows={3} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></label>
      <button className="primary-button" disabled={busy || !users.length}>Publicar no app</button>
    </form>}
    <section className="surface-card full-card">
      <div className="card-heading"><div><h2>Comunicados</h2><p>{notifications.length} registros deste tenant</p></div></div>
      {!notifications.length ? <div className="empty-state"><span>◉</span><strong>Nenhum comunicado ainda</strong><small>Publique um aviso para exibi-lo na caixa de entrada dos clientes.</small></div> : <div className="users-list">
        {notifications.map((notification) => {
          const target = users.find((client) => client.id === notification.targetUserId);
          return <article className="notification-row" key={notification.id}>
            <div className={`notification-icon ${notification.type}`}>{notification.type === 'alert' ? '!' : notification.type === 'warning' ? '△' : 'i'}</div>
            <div className="notification-copy"><div className="notification-title-row"><strong>{notification.title}</strong><StatusPill status={notification.status === 'active' ? 'enabled' : 'disabled'} /></div><p>{notification.message}</p><small>{target ? `Para ${target.name}` : 'Todos os clientes'} · Até {dateLabel(notification.expiresAt)}</small></div>
            {canManage && <button className="small-button" disabled={busy} onClick={() => onDelete(notification.id)}>Remover</button>}
          </article>;
        })}
      </div>}
    </section>
  </div>;
}

function IntegrationsSection({ integration, canManage, busy, onSave, onTest }: {
  integration: SgpIntegration;
  canManage: boolean;
  busy: boolean;
  onSave: (payload: { app: string; token?: string }) => void;
  onTest: () => void;
}) {
  const [appName, setAppName] = useState(integration.app);
  const [token, setToken] = useState('');
  useEffect(() => setAppName(integration.app), [integration.app]);
  const status = integration.status;
  return <div className="stacked-content">
    <div className="page-heading compact">
      <div><p className="eyebrow">SISTEMAS EXTERNOS</p><h1>Integrações ERP</h1><p className="muted">Conecte os dados do provedor ao aplicativo do cliente.</p></div>
      <StatusPill status={status} />
    </div>
    <form className="surface-card integration-card" onSubmit={(event) => {
      event.preventDefault();
      onSave({ app: appName.trim(), ...(token.trim() ? { token: token.trim() } : {}) });
      setToken('');
    }}>
      <div className="card-heading"><div><h2>SGP</h2><p>API Pública · autenticação recomendada por Token + App</p></div><span className={`integration-state ${status}`}>{statusLabels[status] || status}</span></div>
      <label>Endpoint da API<input value={integration.apiUrl} readOnly /></label>
      <label>Nome do App SGP<input required maxLength={100} value={appName} onChange={(event) => setAppName(event.target.value)} placeholder="Nome configurado no SGP" /></label>
      <label>Token do SGP<input type="password" autoComplete="new-password" value={token} onChange={(event) => setToken(event.target.value)} placeholder={integration.configured ? 'Token salvo; preencha apenas para substituir' : 'Cole o token criado no SGP'} required={!integration.configured} /></label>
      <p className="integration-security">O token é criptografado no servidor e nunca é devolvido ao painel. Configure <code>INTEGRATION_ENCRYPTION_KEY</code> na API antes de salvar pela primeira vez.</p>
      {canManage && <div className="integration-actions"><button className="primary-button" disabled={busy}>Salvar credenciais</button><button className="secondary-button" type="button" disabled={busy || !integration.configured} onClick={onTest}>Testar conexão</button></div>}
      <small className="integration-check">{integration.lastCheckedAt ? `Último teste: ${new Date(integration.lastCheckedAt).toLocaleString('pt-BR')}` : 'Ainda não houve teste de conexão.'}</small>
      <a className="integration-docs" href="https://documenter.getpostman.com/view/6682240/2sB34hHg2V" target="_blank" rel="noreferrer">Abrir documentação da API SGP ↗</a>
    </form>
  </div>;
}

function UsersSection({ users, canManage, canMapSgp, busy, onCreate, onMapSgp }: {
  users: User[];
  canManage: boolean;
  canMapSgp: boolean;
  busy: boolean;
  onCreate: (payload: object) => void;
  onMapSgp: (id: string, payload: { sgpCustomerId: string; sgpContractId: string }) => void;
}) {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'client' });
  return <div className="stacked-content"><div className="page-heading compact"><div><p className="eyebrow">ACESSO E EQUIPE</p><h1>Usuários</h1><p className="muted">Gerencie os acessos associados a este tenant.</p></div></div>
    {canManage && <form className="surface-card create-invoice user-create" onSubmit={(event) => { event.preventDefault(); onCreate(form); setForm({ name: '', email: '', password: '', role: 'client' }); }}><div><h2>Novo usuário</h2><p>Convide clientes e equipe do provedor.</p></div><label>Nome<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>E-mail<input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><PasswordField label="Senha" minLength={6} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} autoComplete="new-password" /><label>Perfil<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="client">Cliente</option><option value="attendant">Atendente</option><option value="provider_admin">Administrador</option></select></label><button className="primary-button" disabled={busy}>Adicionar usuário</button></form>}
    <section className="surface-card full-card"><div className="card-heading"><div><h2>Equipe e clientes</h2><p>{users.length} usuários</p></div></div><div className="users-list">{users.map((item) => <article className="user-management-item" key={item.id}>
      <div className="user-row"><span className="user-avatar">{item.name.slice(0, 1)}</span><span><strong>{item.name}</strong><small>{item.email}</small></span><span className="role-label">{item.role.replace('_', ' ')}</span></div>
      {canMapSgp && item.role === 'client' && <SgpMappingEditor user={item} busy={busy} onSave={(payload) => onMapSgp(item.id, payload)} />}
    </article>)}</div></section>
  </div>;
}

function SgpMappingEditor({ user, busy, onSave }: {
  user: User;
  busy: boolean;
  onSave: (payload: { sgpCustomerId: string; sgpContractId: string }) => void;
}) {
  const [customerId, setCustomerId] = useState(user.sgpCustomerId || '');
  const [contractId, setContractId] = useState(user.sgpContractId || '');
  useEffect(() => {
    setCustomerId(user.sgpCustomerId || '');
    setContractId(user.sgpContractId || '');
  }, [user.sgpCustomerId, user.sgpContractId]);
  return <details className="sgp-mapping">
    <summary>{user.sgpCustomerId && user.sgpContractId ? `SGP · Cliente ${user.sgpCustomerId} / Contrato ${user.sgpContractId}` : 'Vincular cliente e contrato SGP'}</summary>
    <form onSubmit={(event) => { event.preventDefault(); onSave({ sgpCustomerId: customerId.trim(), sgpContractId: contractId.trim() }); }}>
      <label>ID do cliente<input inputMode="numeric" pattern="[0-9]+" required value={customerId} onChange={(event) => setCustomerId(event.target.value)} /></label>
      <label>ID do contrato<input inputMode="numeric" pattern="[0-9]+" required value={contractId} onChange={(event) => setContractId(event.target.value)} /></label>
      <button className="small-button" disabled={busy}>Salvar vínculo</button>
      {customerId && contractId && <button type="button" className="text-button" disabled={busy} onClick={() => { setCustomerId(''); setContractId(''); onSave({ sgpCustomerId: '', sgpContractId: '' }); }}>Remover vínculo</button>}
    </form>
  </details>;
}

function SettingsSection({ config, flags, canManage, busy, onSave, onToggle }: {
  config: AppConfig;
  flags: { key: string; name: string; status: string }[];
  canManage: boolean;
  busy: boolean;
  onSave: (payload: object) => void;
  onToggle: (key: string) => void;
}) {
  const [form, setForm] = useState({ tenantName: config.tenant.name, appName: config.app.name, supportEmail: config.app.supportEmail, primaryColor: config.branding.primaryColor });
  useEffect(() => setForm({ tenantName: config.tenant.name, appName: config.app.name, supportEmail: config.app.supportEmail, primaryColor: config.branding.primaryColor }), [config]);
  return <div className="stacked-content"><div className="page-heading compact"><div><p className="eyebrow">PERSONALIZAÇÃO</p><h1>Configurações</h1><p className="muted">Identidade do provedor e recursos habilitados.</p></div></div>
    <form className="surface-card settings-form" onSubmit={(event) => { event.preventDefault(); onSave({ tenantName: form.tenantName, branding: { primaryColor: form.primaryColor }, app: { name: form.appName, supportEmail: form.supportEmail } }); }}><div className="card-heading"><div><h2>Identidade do app</h2><p>Essas informações aparecem na experiência do cliente.</p></div></div><label>Nome do provedor<input value={form.tenantName} onChange={(event) => setForm({ ...form, tenantName: event.target.value })} /></label><label>Nome do aplicativo<input value={form.appName} onChange={(event) => setForm({ ...form, appName: event.target.value })} /></label><label>E-mail de suporte<input type="email" value={form.supportEmail} onChange={(event) => setForm({ ...form, supportEmail: event.target.value })} /></label><label>Cor da marca<input type="color" value={form.primaryColor} onChange={(event) => setForm({ ...form, primaryColor: event.target.value })} /></label>{canManage && <button className="primary-button" disabled={busy}>Salvar alterações</button>}</form>
    <section className="surface-card full-card"><div className="card-heading"><div><h2>Funcionalidades</h2><p>Ative ou desative recursos do aplicativo para este provedor.</p></div></div><div className="users-list">{flags.map((flag) => { const feature = getFeatureLabel(flag.key, flag.name); return <div className="user-row" key={flag.key}><span className="feature-dot">✦</span><span><strong>{feature.name}</strong><small>{feature.description}</small></span><StatusPill status={flag.status} />{canManage && <button className="small-button" disabled={busy} onClick={() => onToggle(flag.key)}>{flag.status === 'enabled' ? 'Desativar' : 'Ativar'}</button>}</div>; })}</div></section>
  </div>;
}

export default App;
