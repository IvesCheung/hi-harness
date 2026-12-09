import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { DesktopToastLayer } from '../src/renderer/ui/result-toast.js';
import { client } from '../src/renderer/host/chat-client';
import { initializeLanguage } from '../src/renderer/i18n/locale';
import { HarnessSettingsPanel } from '../src/renderer/pages/harnesses/harness-settings';

const scope = { tenantId: 'fixture', accountId: 'fixture', agentId: 'fixture' };
const noop = () => {};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const piProfile = {
  profileId: 'pi-fixture',
  kind: 'pi',
  availability: 'ready',
  label: 'Pi fixture',
  desktopDefaultConnection: false,
};

client.profiles = async (kind) => (kind === 'pi' ? [piProfile] : []);
client.harnessInstallations = async () => ({
  pi: true,
  codex: false,
  openclaw: false,
  opencode: false,
  canManage: false,
});
client.models = async () => [{ id: 'fixture-model', name: 'Fixture Model', source: 'profile' }];
client.modelConfigurations = async () => [];
client.codexInstallation = async () => ({ installed: false });
window.fetch = async () => {
  throw new Error('offline fixture');
};

const ringWidth = (shadow) => {
  const match = shadow.match(/rgba?\([^)]*\)\s*(-?\d+(?:\.\d+)?)px(?:\s+(-?\d+(?:\.\d+)?)px)?/);
  return match ? Math.max(1, Math.abs(Number(match[2] ?? 0))) : 0;
};

function focusProbe(element) {
  const style = getComputedStyle(element);
  const shadow = style.boxShadow;
  const inset = /inset/.test(shadow);
  const ring = shadow === 'none' ? 0 : inset ? 0 : ringWidth(shadow);
  const box = element.getBoundingClientRect();
  const clipping = [];
  for (
    let node = element.parentElement;
    node && node !== document.documentElement;
    node = node.parentElement
  ) {
    const nodeStyle = getComputedStyle(node);
    if (nodeStyle.overflowX === 'visible' && nodeStyle.overflowY === 'visible') continue;
    const rect = node.getBoundingClientRect();
    clipping.push({
      className: String(node.className).slice(0, 60),
      overflowX: nodeStyle.overflowX,
      cutLeft: Math.round((rect.left - (box.left - ring)) * 100) / 100,
      cutRight: Math.round((box.right + ring - rect.right) * 100) / 100,
    });
  }
  const label = element.querySelector('span');
  return {
    shadow,
    ring,
    inset,
    labelUnderline: label
      ? getComputedStyle(label).textDecorationLine.includes('underline')
      : false,
    outline: [style.outlineStyle, style.outlineWidth, style.outlineColor].join(' '),
    focusVisible: element.matches(':focus-visible'),
    dataFocusVisible: element.getAttribute('data-focus-visible'),
    focused: document.activeElement === element,
    clipping,
  };
}

function click(element) {
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
}

async function run() {
  window.__hhDesktopLanguage = 'en';
  localStorage.setItem('hh.desktop.language', 'en');
  initializeLanguage();

  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <>
        <HarnessSettingsPanel
          scope={scope}
          codexWarning={undefined}
          initiallyExpandCodex={false}
          codexProgress={null}
          onConfigureModel={noop}
          onModelsChanged={noop}
          modelSettingsRevision={0}
          selection={{
            currentProfileId: piProfile.profileId,
            currentModel: undefined,
            pendingProfile: null,
            selectionLocked: false,
            onSelectProfile: noop,
          }}
          countSlot={null}
        />
        <DesktopToastLayer />
      </>,
    );
  });

  let row;
  for (let attempt = 0; attempt < 60 && !row; attempt += 1) {
    await act(async () => {
      await wait(50);
    });
    row = [...document.querySelectorAll('.settings-list-row')].find((node) =>
      /pi/i.test(node.textContent ?? ''),
    );
  }
  if (!row) throw new Error('Pi settings row was not rendered');

  await act(async () => {
    click(row);
    await wait(120);
  });

  let catalog;
  for (let attempt = 0; attempt < 60 && !catalog; attempt += 1) {
    await act(async () => {
      await wait(50);
    });
    catalog = document.querySelector('.cr-catalog');
  }
  if (!catalog) throw new Error('Pi model catalog row was not rendered');

  await act(async () => {
    click(catalog);
    await wait(200);
  });
  const dialog = document.querySelector('dialog.cr-model-dialog');
  if (!dialog) throw new Error('Pi model dialog did not open');

  await act(async () => {
    const close = dialog.querySelector('.icon-button');
    if (!close) throw new Error('Pi model dialog has no close control');
    // A keyboard user gets the focus ring after the dialog closes; the fixture
    // switches react-aria's input modality before dismissing the dialog.
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }),
    );
    click(close);
    await wait(400);
  });
  if (document.querySelector('dialog.cr-model-dialog'))
    throw new Error('Pi model dialog did not close');

  const returned = document.activeElement === catalog;
  // Pointer dismissal restores focus without the keyboard ring. Mark the row
  // the way react-aria does for keyboard input, then check the styles that fix
  // the clipped outline reported in #80.
  await act(async () => {
    catalog.setAttribute('data-focus-visible', 'true');
    await wait(50);
  });

  const probe = focusProbe(catalog);
  const clipped = probe.clipping.filter((entry) => entry.cutLeft > 0.5 || entry.cutRight > 0.5);
  document.body.dataset.probe = JSON.stringify({ returned, ...probe });
  if (!returned) {
    throw new Error('Focus did not return to the model catalog row: ' + JSON.stringify(probe));
  }
  if (!probe.outline.startsWith('none')) {
    throw new Error(
      'The model catalog row paints an outline its scroll container can clip: ' +
        JSON.stringify(probe),
    );
  }
  if (probe.ring > 0 && !probe.inset) {
    throw new Error('The model catalog row paints an outer focus ring: ' + JSON.stringify(probe));
  }
  if (!probe.labelUnderline) {
    throw new Error(
      'Keyboard focus is no longer visible on the model catalog row: ' + JSON.stringify(probe),
    );
  }
  if (clipped.length) {
    throw new Error('The focus indicator is clipped by an ancestor: ' + JSON.stringify(clipped));
  }
}

run().then(
  () => {
    document.body.dataset.verification = 'passed';
  },
  (error) => {
    document.body.dataset.verification = 'failed';
    const output = document.createElement('pre');
    output.id = 'failure';
    output.textContent = String(error && error.stack ? error.stack : error);
    document.body.append(output);
  },
);
