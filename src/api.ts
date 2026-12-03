import { portugueseErrorMessage } from './errorMessages';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'https://superapp.shardweb.app').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return new URL(path, `${API_BASE_URL}/`).toString();
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId: string | null;
};

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  status: string;
};

export async function fetchApi(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(apiUrl(path), init);
  } catch {
    throw new Error(portugueseErrorMessage(undefined, 'Failed to fetch'));
  }
}

export type TicketComment = {
  id: string;
  author: string;
  text: string;
  createdAt: string;
};

export type Ticket = {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  comments: TicketComment[];
};

export type Invoice = {
  id: string;
  customerId: string;
  description: string;
  dueDate: string;
  status: 'paid' | 'pending' | 'overdue';
  amount: number;
  paidAt?: string | null;
};

export type Notification = {
  id: string;
  tenantId: string;
  title: string;
  message: string;
  type: 'information' | 'warning' | 'alert';
  status: 'active' | 'inactive';
  startAt: string;
  expiresAt: string;
  targetUserId?: string | null;
};

export type SgpIntegration = {
  provider: 'sgp';
  apiUrl: string;
  configured: boolean;
  status: 'not_configured' | 'configured' | 'connected' | 'error';
  app: string;
  lastCheckedAt: string | null;
};

export type AppConfig = {
  tenant: Tenant;
  branding: { primaryColor: string };
  app: {
    name: string;
    supportEmail: string;
    privacyUrl: string;
    termsUrl: string;
  };
};

export type User = SessionUser & {
  active: boolean;
  sgpCustomerId?: string | null;
  sgpContractId?: string | null;
};

type ApiOptions = RequestInit & {
  token: string;
  tenantId: string;
};

export async function apiRequest<T>(path: string, options: ApiOptions): Promise<T> {
  const { token, tenantId, headers, ...requestOptions } = options;
  const response = await fetchApi(path, {
    ...requestOptions,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-tenant-id': tenantId,
      ...headers
    }
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorBody = body as { message?: string; error?: string; code?: string };
    throw new Error(portugueseErrorMessage(errorBody.code, errorBody.message || errorBody.error, response.status));
  }
  return body as T;
}

export async function login(email: string, password: string) {
  const response = await fetchApi('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const body = await response.json() as { token?: string; user?: SessionUser; message?: string; error?: string; code?: string };
  if (!response.ok || !body.token || !body.user) {
    throw new Error(portugueseErrorMessage(body.code, body.message || body.error, response.status));
  }
  return { token: body.token, user: body.user };
}
