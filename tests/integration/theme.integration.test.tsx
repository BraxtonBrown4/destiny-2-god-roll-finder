import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { ActionButton } from '../../src/components/ActionButton';
import { Feedback } from '../../src/components/Feedback';
import { Screen } from '../../src/components/Screen';
import { TextField } from '../../src/components/TextField';
import { DARK_THEME, LIGHT_THEME, ThemeProvider, type Theme } from '../../src/components/theme';

function expectTheme(theme: Theme) {
  expect(screen.getByLabelText('Name')).toHaveStyle({
    color: theme.text,
    borderColor: theme.border,
  });
  expect(screen.getByText('Loading')).toHaveStyle({ color: theme.text });
  expect(screen.getByText('No results')).toHaveStyle({ color: theme.text });
  expect(screen.getByRole('alert')).toHaveStyle({ color: theme.error });
  expect(screen.getByRole('button', { name: 'Retry' })).toHaveStyle({
    backgroundColor: theme.action,
  });
  expect(screen.getByText('Retry')).toHaveStyle({ color: theme.onAction });
  expect(screen.getByRole('button', { name: 'Clear', disabled: true })).toHaveStyle({
    backgroundColor: theme.disabled,
  });
}

it('defaults to dark and updates unchanged children when the provider changes', async () => {
  const children = (
    <Screen>
      <TextField label="Name" value="" onChangeText={jest.fn()} />
      <ActionButton label="Clear" disabled onPress={jest.fn()} />
      <Feedback kind="loading" message="Loading" />
      <Feedback kind="empty" message="No results" />
      <Feedback kind="error" message="Unavailable" onRetry={jest.fn()} />
    </Screen>
  );
  await render(children);
  expectTheme(DARK_THEME);
  for (const theme of [LIGHT_THEME, { ...LIGHT_THEME, action: '#305634', error: '#770044' }]) {
    await screen.rerender(<ThemeProvider value={theme}>{children}</ThemeProvider>);
    expectTheme(theme);
  }
});
