import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import SetupSelection from './SetupSelection';

jest.mock('@fortawesome/react-fontawesome', () => ({
  // Keep the title so that "lock" icons can be found by title="Locked"
  FontAwesomeIcon: ({ title }) => (title ? <span title={title} /> : null),
}));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const base = {
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  label_type: 'Classification',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['P1'],
  test_patients: ['P2'],
  n_collections: 0,
  n_models: 0,
};

const OLDER_LOCKED = {
  ...base,
  id: 1,
  name: 'Older locked setup',
  kind: 'standard',
  created_at: '2026-01-01T10:00:00',
  updated_at: '2026-01-01T10:00:00',
  locked_at: '2026-01-02T10:00:00',
};
const LOCKED = {
  ...base,
  id: 2,
  name: 'Locked setup',
  kind: 'standard',
  created_at: '2026-02-01T10:00:00',
  updated_at: '2026-02-01T10:00:00',
  locked_at: '2026-02-02T10:00:00',
};
const DRAFT = {
  ...base,
  id: 3,
  name: 'Draft setup',
  kind: 'standard',
  created_at: '2026-03-01T10:00:00',
  updated_at: '2026-03-01T10:00:00',
  locked_at: null,
};
const LEGACY_A = {
  ...base,
  id: 10,
  name: 'Legacy A',
  kind: 'legacy',
  created_at: '2025-01-01T10:00:00',
  updated_at: '2025-01-01T10:00:00',
  locked_at: '2025-01-01T10:00:00',
};
const LEGACY_B = {
  ...base,
  id: 11,
  name: 'Legacy B',
  kind: 'legacy',
  created_at: '2025-02-01T10:00:00',
  updated_at: '2025-02-01T10:00:00',
  locked_at: '2025-02-01T10:00:00',
};
const UNASSIGNED = {
  ...base,
  id: 20,
  name: 'Unassigned',
  kind: 'unassigned',
  label_category_id: null,
  label_category: null,
  data_splitting_type: 'fulldataset',
  training_patients: null,
  test_patients: null,
  created_at: '2024-01-01T10:00:00',
  updated_at: '2024-01-01T10:00:00',
  locked_at: null,
};

// Shuffled on purpose: the component must sort standard setups itself.
const ALL = [LEGACY_A, OLDER_LOCKED, UNASSIGNED, DRAFT, LEGACY_B, LOCKED];

function renderSelection(props = {}) {
  const onNewSetup = jest.fn();
  const onCopySetup = jest.fn();
  const utils = render(
    <MemoryRouter>
      <SetupSelection
        albumID="alb1"
        setups={ALL}
        currentSetupID={null}
        onNewSetup={onNewSetup}
        onCopySetup={onCopySetup}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...utils, onNewSetup, onCopySetup };
}

// The visual "item" of a setup: list item if any, otherwise its link.
function itemOf(el) {
  return el.closest('.list-group-item') || el.closest('li') || el.closest('a');
}

function linkOf(el) {
  const item = itemOf(el);
  if (item.tagName === 'A') return item;
  return el.closest('a') || item.querySelector('a');
}

function isActive(el) {
  const item = itemOf(el);
  const link = linkOf(el);
  return (
    item.classList.contains('active') ||
    (link !== null && link.classList.contains('active'))
  );
}

function isHidden(el) {
  if (!el) return true;
  return (
    el.closest('.collapse:not(.show)') !== null ||
    el.closest('[hidden]') !== null ||
    el.closest('[style*="display: none"]') !== null
  );
}

function findButton(container, regex) {
  return [...container.querySelectorAll('button')].find((b) =>
    regex.test(b.textContent.trim())
  );
}

describe('SetupSelection', () => {
  it('lists standard setups newest first', () => {
    const { getByText } = renderSelection();

    const draft = getByText('Draft setup');
    const locked = getByText('Locked setup');
    const older = getByText('Older locked setup');

    // draft (March) before locked (Feb) before older (Jan)
    expect(
      draft.compareDocumentPosition(locked) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      locked.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('links drafts to their setup tab and locked setups to the overview', () => {
    const { getByText } = renderSelection();

    expect(linkOf(getByText('Draft setup')).getAttribute('href')).toBe(
      '/features/alb1/setup/3/setup'
    );
    expect(linkOf(getByText('Locked setup')).getAttribute('href')).toBe(
      '/features/alb1/setup/2/overview'
    );
    expect(linkOf(getByText('Older locked setup')).getAttribute('href')).toBe(
      '/features/alb1/setup/1/overview'
    );
  });

  it('marks drafts with a "Draft" badge and locked setups with a lock', () => {
    const { getByText } = renderSelection();

    const draftItem = itemOf(getByText('Draft setup'));
    const lockedItem = itemOf(getByText('Locked setup'));

    expect(draftItem.textContent).toMatch(/Draft/);
    expect(draftItem.querySelector('[title="Locked"]')).toBeNull();

    expect(lockedItem.querySelector('[title="Locked"]')).not.toBeNull();
    expect(lockedItem.textContent).not.toMatch(/\bDraft\b/);
  });

  it('groups legacy setups under a collapsed "Legacy (n)" toggle', async () => {
    const { container, queryByText, getByText } = renderSelection();

    const toggle = findButton(container, /^Legacy/);
    expect(toggle).toBeDefined();
    expect(toggle.textContent).toMatch(/2/);

    expect(isHidden(queryByText('Legacy A'))).toBe(true);
    expect(isHidden(queryByText('Legacy B'))).toBe(true);

    fireEvent.click(toggle);

    await wait(() => {
      expect(isHidden(queryByText('Legacy A'))).toBe(false);
      expect(isHidden(queryByText('Legacy B'))).toBe(false);
    });

    expect(linkOf(getByText('Legacy A')).getAttribute('href')).toBe(
      '/features/alb1/setup/10/overview'
    );
    // Newest legacy first
    expect(
      getByText('Legacy B').compareDocumentPosition(getByText('Legacy A')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows the Unassigned setup linking to its overview', () => {
    const { queryAllByText } = renderSelection();

    const links = queryAllByText(/Unassigned/)
      .map((el) => linkOf(el))
      .filter(Boolean);

    expect(links.length).toBeGreaterThan(0);
    expect(links[0].getAttribute('href')).toBe(
      '/features/alb1/setup/20/overview'
    );
  });

  it('does not show Unassigned when there is no unassigned setup', () => {
    const { queryByText } = renderSelection({
      setups: [DRAFT, LOCKED],
    });

    expect(queryByText(/Unassigned/)).toBeNull();
  });

  it('highlights the current setup (numeric ID)', () => {
    const { getByText } = renderSelection({ currentSetupID: 3 });

    expect(isActive(getByText('Draft setup'))).toBe(true);
    expect(isActive(getByText('Locked setup'))).toBe(false);
    expect(isActive(getByText('Older locked setup'))).toBe(false);
  });

  it('highlights the current setup given as a string URL param', () => {
    const { getByText } = renderSelection({ currentSetupID: '2' });

    expect(isActive(getByText('Locked setup'))).toBe(true);
    expect(isActive(getByText('Draft setup'))).toBe(false);
  });

  it('calls onNewSetup and onCopySetup from their buttons', () => {
    const { getByText, onNewSetup, onCopySetup } = renderSelection();

    fireEvent.click(getByText('New setup'));
    expect(onNewSetup).toHaveBeenCalledTimes(1);
    expect(onCopySetup).not.toHaveBeenCalled();

    fireEvent.click(getByText('Copy setup…'));
    expect(onCopySetup).toHaveBeenCalledTimes(1);
  });
});
