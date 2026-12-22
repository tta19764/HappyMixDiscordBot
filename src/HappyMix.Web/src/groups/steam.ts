/** A typed name, or a Steam store link, which carries the game's number and usually its name. */
export function gameEntry(text: string): { name: string; steam: string | null } {
  const link = /(?:store\.steampowered|steamcommunity)\.com\/app\/(\d+)(?:\/([^/?#]+))?/.exec(text);
  if (!link) return { name: text.trim(), steam: null };
  const [, id = '', slug = ''] = link;
  return { name: decodeURIComponent(slug).replaceAll('_', ' ').trim() || `Steam ${id}`, steam: id };
}
