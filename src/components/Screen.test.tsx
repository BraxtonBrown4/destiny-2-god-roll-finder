import { expect, it } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { Dimensions, Text } from 'react-native';

import { Screen } from './Screen';

it('adjusts the scrollable column when a tablet window narrows', async () => {
  const original = Dimensions.get('window');
  try {
    Dimensions.set({ window: { ...original, width: 1024 } });
    await render(
      <Screen>
        <Text>Content</Text>
      </Screen>,
    );
    expect(screen.getByText('Content').parent).toHaveStyle({
      paddingHorizontal: 32,
      maxWidth: 704,
    });
    await act(() => Dimensions.set({ window: { ...original, width: 375 } }));
    expect(screen.getByText('Content').parent).toHaveStyle({ paddingHorizontal: 16 });
  } finally {
    await act(() => Dimensions.set({ window: original }));
  }
});
