import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { AiService } from '../assistant/ai.service';
import { type ServiceStatusDto, type StatusDto } from './status.dto';

// The checks are real (tiny) requests that count towards the free limits:
// kept for a minute, and checked again at most every 10 seconds
const KEEP_MS = 60_000;
const MIN_REFRESH_MS = 10_000;

/** Whether what the app depends on works: the database and the AIs. */
@Injectable()
export class StatusService {
  private last: { at: number; result: Promise<StatusDto> } | null = null;

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly ai: AiService,
  ) {}

  get(refresh = false): Promise<StatusDto> {
    const age = this.last ? Date.now() - this.last.at : Infinity;
    if (age > KEEP_MS || (refresh && age > MIN_REFRESH_MS)) {
      this.last = { at: Date.now(), result: this.check() };
    }
    return this.last!.result;
  }

  private async check(): Promise<StatusDto> {
    const services = await Promise.all([this.database(), ...this.ai.status()]);
    return { checkedAt: new Date().toISOString(), services };
  }

  private async database(): Promise<ServiceStatusDto> {
    const base = { key: 'database', kind: 'database' as const, name: 'MySQL' };
    const start = Date.now();
    try {
      await this.db.execute(sql`select 1`);
      return { ...base, status: 'ok', ms: Date.now() - start };
    } catch {
      return { ...base, status: 'error' };
    }
  }
}
