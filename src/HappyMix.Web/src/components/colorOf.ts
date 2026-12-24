const colors = ['bg-c-sky', 'bg-c-pink', 'bg-c-amber', 'bg-c-coral', 'bg-c-mint', 'bg-c-violet'];

/** The same colour for the same id every time. */
export const colorOf = (id: string) => {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return colors[sum % colors.length];
};
