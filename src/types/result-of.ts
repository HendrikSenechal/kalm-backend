/** What a method of a service gives, once it's there. */
export type ResultOf<T extends (...args: never[]) => Promise<unknown>> =
  Awaited<ReturnType<T>>;
