/** Every typed word must start or be in a word of the entry; matches at a word's start come first. */
export function score(entry: string, search: string) {
  const text = entry.toLocaleLowerCase();
  let total = 1;
  for (const word of search.toLocaleLowerCase().split(/\s+/).filter(Boolean)) {
    const at = text.indexOf(word);
    if (at < 0) return 0;
    total *= at === 0 ? 1 : /[\s_-]/.test(text[at - 1] ?? '') ? 0.9 : 0.5;
  }
  return total;
}
