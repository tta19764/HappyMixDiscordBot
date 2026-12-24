import { expect, test } from 'vitest';

test('toSorted works on an engine that lacks it, and leaves the list as it was', async () => {
  const own = Object.getOwnPropertyDescriptor(Array.prototype, 'toSorted') as PropertyDescriptor;
  Reflect.deleteProperty(Array.prototype, 'toSorted');
  try {
    await import('../src/engine');
    const list = [3, 1, 2];
    expect(list.toSorted((one, other) => one - other)).toEqual([1, 2, 3]);
    expect(list).toEqual([3, 1, 2]);
    expect(Object.keys(list)).toEqual(['0', '1', '2']);
  } finally {
    Object.defineProperty(Array.prototype, 'toSorted', own);
  }
});
