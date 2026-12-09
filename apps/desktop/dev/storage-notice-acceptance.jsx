import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeLanguage } from '../src/renderer/i18n/locale';
import { DesktopToastLayer } from '../src/renderer/ui/result-toast';
import {
  StorageSpacePanel,
  useStorageSpace,
} from '../src/renderer/pages/settings/storage/storage-space';

const snapshot = {
  id: 'fixture',
  usage: { data: 1024, runtime: 2048, history: 0, cache: 0, logs: 4096, other: 0 },
  cleanable: { logs: 4096, packages: 0 },
};

window.webkit = {
  messageHandlers: {
    hh: {
      async postMessage(input) {
        if (input.method === 'cleanStorageSpace') return { removed: 8, skipped: 0, failed: 0 };
        if (input.method === 'storageSpace') return snapshot;
        if (input.method === 'storageInstances')
          return {
            snapshot: {
              configRevision: 0,
              primaryStorageId: 'fixture',
              formats: [],
              instances: [],
            },
          };
        throw new Error('unexpected method ' + String(input.method));
      },
    },
  },
};

const toastSelector = '[data-slot="toast"]:not([data-exiting])';

function Harness() {
  const [page, setPage] = useState('general');
  const showing = page === 'storage-space';
  const storage = useStorageSpace(showing);
  return (
    <>
      <button id="to-general" onClick={() => setPage('general')}>
        general
      </button>
      <button id="to-storage" onClick={() => setPage('storage-space')}>
        storage
      </button>
      {showing && <StorageSpacePanel storage={storage} />}
      <DesktopToastLayer />
    </>
  );
}

function toasts() {
  return [...document.querySelectorAll(toastSelector)].map((node) => node.textContent.trim());
}

async function verify() {
  initializeLanguage();
  const root = createRoot(document.querySelector('#root'));
  const wait = (ms) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
  const click = (selector) =>
    act(async () => {
      const element = document.querySelector(selector);
      if (!element) throw new Error('missing ' + selector);
      element.click();
    });

  await act(async () => root.render(<Harness />));
  await click('#to-storage');
  await wait(60);
  if (!document.querySelector('.storage-cleanup-action')) throw new Error('no cleanup action');

  await click('.storage-cleanup-action');
  await wait(60);
  await click('.settings-form-dialog button[type="submit"]');
  await wait(120);
  if (toasts().length !== 1) throw new Error('cleanup toast missing: ' + JSON.stringify(toasts()));

  await wait(5600);
  if (toasts().length !== 0)
    throw new Error('cleanup toast did not dismiss: ' + JSON.stringify(toasts()));

  await click('#to-general');
  await wait(40);
  await click('#to-storage');
  await wait(60);
  const repeated = toasts();
  if (repeated.length) throw new Error('cleanup toast repeated: ' + JSON.stringify(repeated));
  document.body.dataset.verification = 'passed';
}

verify().catch((error) => {
  document.body.dataset.verification = 'failed';
  document.body.textContent = String(error && error.stack ? error.stack : error);
});
