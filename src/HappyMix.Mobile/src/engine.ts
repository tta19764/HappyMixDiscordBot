/** What the phone's JavaScript engine lacks and browsers have. It has to load before the rest of the app. */
if (!Array.prototype.toSorted)
  Object.defineProperty(Array.prototype, 'toSorted', {
    value: function toSorted<T>(this: T[], compare?: (one: T, other: T) => number) {
      return Array.from(this).sort(compare);
    },
    configurable: true,
    writable: true,
  });
