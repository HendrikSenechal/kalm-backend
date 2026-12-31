import { type ServiceState } from '../status/status.dto';
import { attempts } from './attempts';

/** The order they are asked in, when they fail like this every time. */
const orderOf = (fails: Record<string, ServiceState>, spare: string[] = []) => {
  const failed = new Map<string, ServiceState>();
  const order: string[] = [];
  const models = Object.keys(fails).filter((name) => !spare.includes(name));
  for (const name of attempts(models, spare, failed)) {
    order.push(name);
    failed.set(name, fails[name]);
  }
  return order;
};

describe('attempts', () => {
  it('asks again right away after a mistake', () =>
    expect(orderOf({ a: 'error', b: 'limit' })).toEqual(['a', 'a', 'b']));

  it('comes back to the busy ones, before the spare one', () =>
    expect(orderOf({ a: 'overloaded', b: 'limit', c: 'limit' }, ['c'])).toEqual(
      ['a', 'b', 'a', 'c'],
    ));
});
