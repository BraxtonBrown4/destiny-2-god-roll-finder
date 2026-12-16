import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionButton } from './ActionButton';

it('exposes disabled state and prevents activation', async () => {
  const onPress = jest.fn();
  await render(<ActionButton label="Continue" disabled onPress={onPress} />);
  const button = screen.getByRole('button', { name: 'Continue', disabled: true });
  await fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
});
