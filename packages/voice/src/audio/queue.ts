/** A push-to-pull queue: a producer pushes, one consumer reads with `for await`. */
export interface AsyncQueue<T> extends AsyncIterable<T> {
  /** Add a value; ignored once the queue has ended. */
  push(value: T): void;
  /** No more values: the reader finishes after what is queued. Idempotent. */
  end(): void;
  /** End with a failure: the reader throws it after what is queued. */
  fail(error: unknown): void;
  /** Whether `end` or `fail` was called. */
  readonly ended: boolean;
}

/**
 * A queue for audio frames and recognised text: values pushed before the reader asks are kept in order; values pushed
 * while it waits are handed over at once. Stopping the reader early (`break`) ends the queue.
 */
export function createAsyncQueue<T>(): AsyncQueue<T> {
  const values: T[] = [];
  let waiting: ((result: IteratorResult<T>) => void) | undefined;
  let rejectWaiting: ((error: unknown) => void) | undefined;
  let done = false;
  let failure: { error: unknown } | undefined;

  const settle = () => {
    if (!waiting) return;
    const resolve = waiting;
    const reject = rejectWaiting!;
    if (values.length) {
      waiting = rejectWaiting = undefined;
      resolve({ value: values.shift()!, done: false });
    } else if (failure) {
      waiting = rejectWaiting = undefined;
      reject(failure.error);
    } else if (done) {
      waiting = rejectWaiting = undefined;
      resolve({ value: undefined, done: true });
    }
  };

  return {
    push(value) {
      if (done) return;
      values.push(value);
      settle();
    },
    end() {
      done = true;
      settle();
    },
    fail(error) {
      if (done) return;
      failure = { error };
      done = true;
      settle();
    },
    get ended() {
      return done;
    },
    [Symbol.asyncIterator]() {
      return {
        next: () =>
          new Promise<IteratorResult<T>>((resolve, reject) => {
            waiting = resolve;
            rejectWaiting = reject;
            settle();
          }),
        return: async () => {
          done = true;
          values.length = 0;
          return { value: undefined, done: true };
        },
      };
    },
  };
}
