import type {
  AdminCashout,
  AdminCompletion,
  AdminRedemption,
  Badge,
  Cashout,
  CashoutStatus,
  AdminMission,
  Completion,
  CompletionStatus,
  ImagePurgeFilter,
  Mission,
  MissionTemplate,
  MyBadge,
  Period,
  PointEntry,
  PointsBalance,
  PointsSettings,
  ProofType,
  Redemption,
  RedemptionStatus,
  Role,
  ShrinkResult,
  StorageStats,
  StorageTotal,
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
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const del = (path: string) => request<void>('DELETE', path);

export type TemplateInput = {
  description: string;
  targetCount: number;
  period: Period;
  proofType: ProofType | null;
  points: number;
  bonusPoints: number;
  badgeId: number | null;
};
export type BadgeInput = Omit<Badge, 'id' | 'createdAt' | 'archivedAt'>;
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
    logCompletion: (missionId: number, input: { note?: string; proof?: string }) =>
      post<Completion>(`/me/missions/${missionId}/completions`, input),
    proofImageUrl: (completionId: number) => `/api/me/completions/${completionId}/proof`,
    withdraw: (completionId: number) => del(`/me/completions/${completionId}`),
    points: () => get<PointsBalance>('/me/points'),
    pointsHistory: () => get<PointEntry[]>('/me/points/history'),
    cashouts: () => get<Cashout[]>('/me/cashouts'),
    requestCashout: (points: number) => post<Cashout>('/me/cashouts', { points }),
    badges: () => get<MyBadge[]>('/me/badges'),
    redemptions: () => get<Redemption[]>('/me/redemptions'),
    redeemBadge: (awardId: number) => post(`/me/awards/${awardId}/redeem`),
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
    proofImageUrl: (completionId: number) => `/api/admin/completions/${completionId}/proof`,
    review: (id: number, status: 'approved' | 'rejected') => post(`/admin/completions/${id}/review`, { status }),
    shrinkProof: (completionId: number) => post<ShrinkResult>(`/admin/completions/${completionId}/proof/shrink`),
    deleteProof: (completionId: number) => del(`/admin/completions/${completionId}/proof`),
    settings: () => get<PointsSettings>('/admin/settings'),
    saveSettings: (input: PointsSettings) => put<PointsSettings>('/admin/settings', input),
    cashouts: (status: CashoutStatus = 'pending') => get<AdminCashout[]>(`/admin/cashouts?status=${status}`),
    reviewCashout: (id: number, status: 'approved' | 'rejected') => post(`/admin/cashouts/${id}/review`, { status }),
    badges: () => get<Badge[]>('/admin/badges'),
    createBadge: (input: BadgeInput) => post<Badge>('/admin/badges', input),
    updateBadge: (id: number, input: Partial<BadgeInput>) => patch<Badge>(`/admin/badges/${id}`, input),
    archiveBadge: (id: number) => del(`/admin/badges/${id}`),
    redemptions: (status: RedemptionStatus = 'pending') => get<AdminRedemption[]>(`/admin/redemptions?status=${status}`),
    reviewRedemption: (id: number, status: 'delivered' | 'rejected') =>
      post(`/admin/redemptions/${id}/review`, { status }),
    storage: () => get<StorageStats>('/admin/storage'),
    purgePreview: (f: ImagePurgeFilter) =>
      get<StorageTotal>(`/admin/storage/purge?status=${f.status}&olderThanDays=${f.olderThanDays}`),
    purge: (f: ImagePurgeFilter) => post<StorageTotal>('/admin/storage/purge', f),
  },
};
