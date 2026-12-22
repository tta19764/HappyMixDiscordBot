import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { renderInServer } from '@/test/render';
import { Slider } from './Slider';

test('a slider that fits has no arrows', async () => {
  await renderInServer(<Slider title="Clips" items={[{ key: 'a', content: 'One clip' }]} itemClass="w-10" />);
  expect(screen.getByRole('region', { name: 'Clips' })).toHaveTextContent('One clip');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
