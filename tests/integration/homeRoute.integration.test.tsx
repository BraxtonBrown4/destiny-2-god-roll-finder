import { expect, it } from '@jest/globals';
import { renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '../../src/app/_layout';
import HomeScreen from '../../src/app/index';

it('displays the God Roll Finder title at the home route', async () => {
  await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

  expect(screen).toHavePathname('/');
  expect(screen.getByRole('header', { name: 'God Roll Finder' })).toBeVisible();
});
