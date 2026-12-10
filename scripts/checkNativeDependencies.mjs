import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import watcher from '@parcel/watcher';

if (process.platform === 'darwin') {
  const require = createRequire(import.meta.url);
  require('fsevents');
  process.stdout.write('Loaded the fsevents native binding.\n');
}

const directory = await mkdtemp(join(tmpdir(), 'watcher-ci-'));
const watchPath = await realpath(directory);
const probeFile = join(watchPath, 'probe.txt');
let subscription;
let timeout;

try {
  const { promise, resolve, reject } = Promise.withResolvers();
  // A native callback can finish while the subscription or file write is still pending.
  const event = promise.then(
    () => ({ error: null }),
    (error) => ({ error }),
  );

  subscription = await watcher.subscribe(watchPath, (error, events) => {
    if (error) {
      reject(error);
    } else if (events.some(({ type, path }) => type === 'create' && path === probeFile)) {
      resolve();
    }
  });
  timeout = setTimeout(
    () => reject(new Error('Timed out waiting for @parcel/watcher create event.')),
    5000,
  );
  await writeFile(probeFile, 'native watcher probe');
  const { error } = await event;
  if (error) throw error;
  process.stdout.write('Received an @parcel/watcher file creation event.\n');
} finally {
  clearTimeout(timeout);
  try {
    await subscription?.unsubscribe();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
