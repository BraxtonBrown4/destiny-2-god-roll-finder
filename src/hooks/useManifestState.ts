import { useSyncExternalStore } from 'react';

import type { ManifestController, ManifestState } from '../services/manifestController';

/** Render the controller's latest state. Mounting does not start the controller. */
export function useManifestState(
  controller: Pick<ManifestController, 'getState' | 'subscribe'>,
): ManifestState {
  return useSyncExternalStore(controller.subscribe, controller.getState);
}
