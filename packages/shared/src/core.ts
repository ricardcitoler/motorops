export const QUEUES = { email: 'email' } as const;

export interface HealthResponse {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
}

export const ROLES = ['ADMIN', 'RECEPTION', 'WORKSHOP_MANAGER', 'MECHANIC', 'ACCOUNTING', 'SALES'] as const;
export type Role = (typeof ROLES)[number];
