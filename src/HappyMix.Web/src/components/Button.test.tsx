import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { Button } from './ui';

function Two() {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button busy={busy} onClick={() => setBusy(true)}>
        Save
      </Button>
      <Button busy={busy}>Delete</Button>
    </>
  );
}

it('only the button that was pressed shows that it waits', () => {
  render(<Two />);
  const save = screen.getByRole('button', { name: 'Save' });
  const remove = screen.getByRole('button', { name: 'Delete' });
  fireEvent.click(save);
  expect([save, remove].map((button) => (button as HTMLButtonElement).disabled)).toEqual([true, true]);
  expect(save.querySelector('.spinner')).not.toBeNull();
  expect(remove.querySelector('.spinner')).toBeNull();
});
