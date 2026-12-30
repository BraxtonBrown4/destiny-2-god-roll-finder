import { expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { ManifestController } from '../services/manifestController';
import { useManifestState } from './useManifestState';

const installation = {
  installationId: 1,
  manifestVersion: 'version-1',
  fileName: 'manifest-1-0.db',
  fileBytes: 10,
  installedAt: '2026-12-01T00:00:00.000Z',
  newerVersion: null,
};
const metadata = { version: 'version-2', contentPath: '/en/two.content' };

function createController() {
  return new ManifestController({
    client: { checkVersion: () => Promise.resolve({ status: 'update-available', metadata }) },
    downloader: { download: () => Promise.resolve({ status: 'failed' }) },
    openStore: () =>
      Promise.resolve({
        recover: () => Promise.resolve(installation),
        install: () => Promise.resolve({ status: 'busy' }),
        setNewerVersion: () => Promise.resolve(),
      }),
    logger: { log: jest.fn() },
  });
}

it('renders each change, including one made while nothing was mounted', async () => {
  const controller = createController();
  const first = await renderHook(() => useManifestState(controller));
  expect(first.result.current.operation).toEqual({ name: 'starting' });

  await act(async () => {
    controller.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(first.result.current.operation).toEqual({ name: 'update-available' });

  await first.unmount();
  controller.skip();
  const second = await renderHook(() => useManifestState(controller));
  expect(second.result.current).toBe(controller.getState());
  expect(second.result.current).toMatchObject({ isOpen: true, freshness: 'outdated' });
});

it('subscribes once across renders and unsubscribes on unmount', async () => {
  const controller = createController();
  const unsubscribe = jest.fn();
  const subscribe = jest.fn(() => unsubscribe);
  const source = { getState: controller.getState, subscribe };
  const { rerender, unmount } = await renderHook(() => useManifestState(source));
  await rerender(undefined);
  expect(subscribe).toHaveBeenCalledTimes(1);
  await unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
