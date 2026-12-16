import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Feedback } from './Feedback';

it('replaces busy feedback with an actionable error', async () => {
  const onRetry = jest.fn();
  await render(<Feedback kind="loading" message="Loading items" />);
  expect(screen.getByRole('progressbar', { name: 'Loading items', busy: true })).toBeVisible();
  await screen.rerender(<Feedback kind="error" message="Connection lost" onRetry={onRetry} />);
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('alert', { name: 'Error: Connection lost' })).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
it('omits unavailable recovery and distinguishes empty content from errors', async () => {
  await render(<Feedback kind="error" message="Unavailable" />);
  expect(screen.queryByRole('button')).toBeNull();
  await screen.rerender(<Feedback kind="empty" message="No items" />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('No items')).toBeVisible();
});
