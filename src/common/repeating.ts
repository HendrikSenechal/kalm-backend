import {
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

/** Runs again and again while the app does; not in tests. */
export abstract class Repeating
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer?: NodeJS.Timeout;

  protected constructor(private readonly everyMs: number) {}

  /** Handles its own errors. */
  abstract run(): Promise<void>;

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), this.everyMs);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
