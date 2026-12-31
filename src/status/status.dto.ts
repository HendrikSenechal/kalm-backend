// ok: works. overloaded: too busy. limit: free limit or credit used up. key:
// wrong or not allowed. model: doesn't exist (any more). slow: no answer in
// time. error: anything else. off: no key.
export const SERVICE_STATES = [
  'ok',
  'overloaded',
  'limit',
  'key',
  'model',
  'slow',
  'error',
  'off',
] as const;
export type ServiceState = (typeof SERVICE_STATES)[number];

export class LastUseDto {
  status: ServiceState;
  at: string;
}

export class ServiceStatusDto {
  key: string;
  kind: 'database' | 'ai';
  name: string;
  model?: string;
  status: ServiceState;
  message?: string;
  /** How long the check took */
  ms?: number;
  /** How its last real request went, since the server started */
  lastUse?: LastUseDto | null;
}

export class StatusDto {
  checkedAt: string;
  services: ServiceStatusDto[];
}
