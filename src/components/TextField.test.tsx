import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TextField } from './TextField';

it('labels the controlled field and reports clearing it', async () => {
  const onChangeText = jest.fn();
  await render(<TextField label="Name" value="Example" onChangeText={onChangeText} />);
  const input = screen.getByLabelText('Name');
  expect(input).toHaveDisplayValue('Example');
  await fireEvent.changeText(input, '');
  expect(onChangeText).toHaveBeenCalledWith('');
});
