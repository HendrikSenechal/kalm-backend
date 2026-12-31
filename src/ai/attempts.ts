import { type ServiceState } from '../status/status.dto';

/**
 * Which model to ask next, as long as none has answered. One that used a tool
 * the wrong way is often right the second time; one that was too busy often
 * has a place a moment later. `spare` comes last: it can only talk.
 */
export function* attempts<T>(
  models: T[],
  spare: T[],
  failed: Map<T, ServiceState>,
): Generator<T> {
  for (const one of models) {
    yield one;
    if (failed.get(one) === 'error') yield one;
  }
  yield* models.filter((one) => failed.get(one) === 'overloaded');
  yield* spare;
}
