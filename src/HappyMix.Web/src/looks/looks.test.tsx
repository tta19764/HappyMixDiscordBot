import { screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Avatar } from '@/components/Avatar';
import { renderInServer } from '@/test/render';
import { nothing } from './kinds';
import { PersonName } from './PersonName';
import { showOthersLooks, useWorn, Worn } from './worn';

afterEach(() => showOthersLooks(true));

const Ask = () => <p>{String(useWorn('7'))}</p>;
const both = { ...nothing, frame: 'frame-gold', badge: 'badge-star', name: 'name-ocean' };

it('puts the frame on the picture, and the colors and the badge on the name', async () => {
  const { container } = await renderInServer(
    <Worn value={(id) => (id === '7' ? both : null)}>
      <Avatar id="7" name="Ann" />
      <Avatar id="8" name="Bob" />
      <PersonName id="7" />
    </Worn>,
  );
  expect(container.querySelectorAll('.look-frame')).toHaveLength(1);
  expect(container.querySelector('.look-on-gold')).not.toBeNull();
  expect(container.querySelector('.look-name-ocean')).not.toBeNull();
  expect(screen.getByTitle('Star')).toBeTruthy();
});

it('shows a look it does not know as nothing', async () => {
  const { container } = await renderInServer(
    <Worn value={() => ({ ...nothing, frame: 'frame-new', badge: 'badge-new' })}>
      <Avatar id="7" name="Ann" />
      <PersonName id="7" />
    </Worn>,
  );
  expect(container.querySelector('.look-frame')?.childElementCount).toBe(0);
  expect(container.querySelector('.look-badge')).toBeNull();
});

it('dresses nobody outside a server', async () => {
  await renderInServer(<Ask />);
  expect(screen.getByText('null')).toBeTruthy();
});
