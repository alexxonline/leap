import type {
  AdminCompletion,
  AdminMission,
  Completion,
  CompletionStatus,
  Mission,
  MissionTemplate,
  Period,
  Role,
  User,
} from '@leap/shared';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** API errors are `{ error: string }`; validation failures carry Zod's issues as JSON in `error.message`. */
function errorMessage(data: any): string | undefined {
  if (typeof data.error === 'string') return data.error;
  try {
    const issues: { path: string[]; message: string }[] = JSON.parse(data.error.message);
    return issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  } catch {
    return data.message;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, errorMessage(data) ?? res.statusText);
  return data as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {});
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const del = (path: string) => request<void>('DELETE', path);

export type TemplateInput = { description: string; targetCount: number; period: Period };
export type UserInput = { email: string; name: string; role: Role };

export const api = {
  auth: {
    config: () => get<{ mode: 'dev' | 'google' }>('/auth/config'),
    me: () => get<User | null>('/auth/me'),
    logout: () => post<void>('/auth/logout'),
    devUsers: () => get<User[]>('/auth/dev/users'),
    devLogin: (userId: number) => post<User>('/auth/dev/login', { userId }),
  },
  me: {
    missions: () => get<Mission[]>('/me/missions'),
    completions: (missionId: number) => get<Completion[]>(`/me/missions/${missionId}/completions`),
    logCompletion: (missionId: number, note?: string) => post<Completion>(`/me/missions/${missionId}/completions`, { note }),
    withdraw: (completionId: number) => del(`/me/completions/${completionId}`),
  },
  admin: {
    users: () => get<User[]>('/admin/users'),
    createUser: (input: UserInput) => post<User>('/admin/users', input),
    updateUser: (id: number, input: Partial<Omit<UserInput, 'email'>>) => patch<User>(`/admin/users/${id}`, input),
    templates: () => get<MissionTemplate[]>('/admin/templates'),
    createTemplate: (input: TemplateInput) => post<MissionTemplate>('/admin/templates', input),
    updateTemplate: (id: number, input: Partial<TemplateInput>) => patch<MissionTemplate>(`/admin/templates/${id}`, input),
    archiveTemplate: (id: number) => del(`/admin/templates/${id}`),
    missions: (userId?: number) => get<AdminMission[]>(`/admin/missions${userId ? `?userId=${userId}` : ''}`),
    assign: (templateId: number, userIds: number[]) => post('/admin/missions', { templateId, userIds }),
    archiveMission: (id: number) => del(`/admin/missions/${id}`),
    completions: (status: CompletionStatus = 'pending') => get<AdminCompletion[]>(`/admin/completions?status=${status}`),
    review: (id: number, status: 'approved' | 'rejected') => post(`/admin/completions/${id}/review`, { status }),
  },
};
