/** Leaves the page by sending a form, for addresses that answer by going on to another site. */
export function postForm(action: string, token: string, values: Record<string, string> = {}) {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = action;
  for (const [name, value] of Object.entries({ __RequestVerificationToken: token, ...values })) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    form.append(field);
  }
  document.body.append(form);
  form.submit();
}
