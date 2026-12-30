// The count of the values that a function reads from its lists. The count is the same on each computer, so a test can
// hold the growth of the work with no measure of time.

/**
 * This function counts the values that `work` takes from the iterators of arrays. A spread, a `for` loop, `new Map` and
 * `Map.groupBy` use them. So a list that is copied again for each new value gives a count that grows with the square.
 */
export function valuesRead(work: () => unknown): number {
  const own = Array.prototype[Symbol.iterator];
  let values = 0;
  Array.prototype[Symbol.iterator] = function* <T>(this: T[]) {
    for (let at = 0; at < this.length; at += 1) {
      values += 1;
      yield this[at] as T;
    }
  } as typeof own;
  try {
    work();
  } finally {
    Array.prototype[Symbol.iterator] = own;
  }
  return values;
}
