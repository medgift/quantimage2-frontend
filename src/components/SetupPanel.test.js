import React from 'react';
import { render, fireEvent, wait, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Backend from '../services/backend';
import SetupPanel from './SetupPanel';

// Every Backend method is a jest.fn (including methods that don't exist yet).
jest.mock('../services/backend', () => {
  const fns = {};
  return {
    __esModule: true,
    default: new Proxy(fns, {
      get: (target, key) => {
        if (typeof key !== 'string' || key === 'then' || key === '__esModule')
          return undefined;
        if (!(key in target)) target[key] = jest.fn();
        return target[key];
      },
    }),
  };
});
const mockAlert = {
  error: jest.fn(),
  success: jest.fn(),
  show: jest.fn(),
  info: jest.fn(),
};
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: ({ title }) => (title ? <span title={title} /> : null),
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const DRAFT = {
  id: 12,
  created_at: '2026-03-01T10:00:00',
  updated_at: '2026-03-01T10:00:00',
  user_id: 'u1',
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  label_type: 'Classification',
  name: 'My draft',
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['PAT-001', 'PAT-002', 'PAT-003'],
  test_patients: ['PAT-004'],
  locked_at: null,
  copied_from_setup_id: null,
  n_collections: 2,
  n_models: 5,
};
const LOCKED = {
  ...DRAFT,
  id: 13,
  name: 'Locked setup',
  locked_at: '2026-03-04T10:20:00',
};
const LOCKED_FULL = {
  ...LOCKED,
  id: 14,
  name: 'Locked full dataset',
  data_splitting_type: 'fulldataset',
  training_patients: ['PAT-001', 'PAT-002', 'PAT-003', 'PAT-004'],
  test_patients: null,
};
const LEGACY = {
  ...LOCKED,
  id: 15,
  name: 'Legacy setup',
  kind: 'legacy',
};
const UNASSIGNED = {
  ...DRAFT,
  id: 20,
  name: 'Unassigned',
  kind: 'unassigned',
  label_category_id: null,
  label_category: null,
  data_splitting_type: 'fulldataset',
  training_patients: null,
  test_patients: null,
  locked_at: null,
  n_collections: 1,
  n_models: 0,
};

const LABEL_COUNTS = { 0: 10, 1: 4 };

function renderPanel(props = {}) {
  const callbacks = {
    onSetupChange: jest.fn(),
    onSetupDeleted: jest.fn(),
    onCopyInPlace: jest.fn(),
  };
  const utils = render(
    <MemoryRouter>
      <SetupPanel
        setup={DRAFT}
        labelCounts={LABEL_COUNTS}
        draftContent={<div data-testid="draft-content">Draft editors</div>}
        {...callbacks}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...utils, ...callbacks };
}

function findButton(root, text) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === text
  );
}

function bodyText() {
  return document.body.textContent;
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function isHidden(el) {
  if (!el) return true;
  return (
    el.closest('.collapse:not(.show)') !== null ||
    el.closest('[hidden]') !== null ||
    el.closest('[style*="display: none"]') !== null
  );
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Object.values(mockAlert).forEach((fn) => fn.mockClear());
  Backend.lockSetup.mockReset();
  Backend.deleteSetup.mockReset();
  Backend.updateSetup.mockReset();
});

afterEach(() => {
  console.log.mockRestore();
});

describe('SetupPanel empty state', () => {
  it('shows "No analysis setup yet" when there is no setup', () => {
    const { getByText } = renderPanel({ setup: null });
    expect(getByText(/No analysis setup yet/)).toBeTruthy();
  });
});

describe('SetupPanel draft', () => {
  it('renders the draft editors with Lock and Delete actions', () => {
    const { getByTestId } = renderPanel();

    expect(getByTestId('draft-content')).toBeTruthy();
    expect(findButton(document.body, 'Lock setup')).toBeDefined();
    expect(findButton(document.body, 'Delete setup')).toBeDefined();
  });

  it('asks for confirmation before locking', async () => {
    const { getByText } = renderPanel();

    fireEvent.click(getByText('Lock setup'));

    await wait(() => expect(findButton(document.body, 'Lock')).toBeDefined());
    expect(bodyText()).toMatch(/labels/i);
    expect(bodyText()).toMatch(/split/i);
    expect(bodyText()).toMatch(/final/i);
    expect(Backend.lockSetup).not.toHaveBeenCalled();
  });

  it('locks the setup on confirm and reports the locked setup', async () => {
    const lockedResult = {
      ...DRAFT,
      locked_at: '2026-03-05T10:00:00',
      removed_unlabelled_patients: 0,
    };
    Backend.lockSetup.mockResolvedValue(lockedResult);
    const { getByText, onSetupChange } = renderPanel();

    fireEvent.click(getByText('Lock setup'));
    await wait(() => expect(findButton(document.body, 'Lock')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Lock'));

    await wait(() => expect(onSetupChange).toHaveBeenCalledTimes(1));
    expect(Backend.lockSetup).toHaveBeenCalledTimes(1);
    expect(Backend.lockSetup).toHaveBeenCalledWith('tok', 12);
    expect(onSetupChange).toHaveBeenCalledWith(lockedResult);
    expect(bodyText()).not.toMatch(/without a complete label/);
    expect(mockAlert.error).not.toHaveBeenCalled();
  });

  it('tells how many unlabelled patients were removed from the split', async () => {
    Backend.lockSetup.mockResolvedValue({
      ...DRAFT,
      locked_at: '2026-03-05T10:00:00',
      removed_unlabelled_patients: 3,
    });
    const { getByText, onSetupChange } = renderPanel();

    fireEvent.click(getByText('Lock setup'));
    await wait(() => expect(findButton(document.body, 'Lock')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Lock'));

    await wait(() => expect(onSetupChange).toHaveBeenCalled());
    await wait(() =>
      expect(bodyText()).toMatch(
        '3 patients without a complete label were removed from the split'
      )
    );
  });

  it('lists the validation errors returned by the backend and keeps the draft', async () => {
    const error = Object.assign(new Error('Setup cannot be locked'), {
      status: 400,
      details: [
        'Patient PAT-009 has no label',
        'The test set contains a single class',
      ],
    });
    Backend.lockSetup.mockRejectedValue(error);
    const { getByText, onSetupChange } = renderPanel();

    fireEvent.click(getByText('Lock setup'));
    await wait(() => expect(findButton(document.body, 'Lock')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Lock'));

    await wait(() => {
      expect(bodyText()).toMatch('Patient PAT-009 has no label');
      expect(bodyText()).toMatch('The test set contains a single class');
    });
    expect(Backend.lockSetup).toHaveBeenCalledWith('tok', 12);
    expect(onSetupChange).not.toHaveBeenCalled();
  });

  it('surfaces other lock errors with an alert', async () => {
    Backend.lockSetup.mockRejectedValue(
      Object.assign(new Error('Analysis setup is already locked'), {
        status: 409,
      })
    );
    const { getByText, onSetupChange } = renderPanel();

    fireEvent.click(getByText('Lock setup'));
    await wait(() => expect(findButton(document.body, 'Lock')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Lock'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Analysis setup is already locked'
      )
    );
    expect(onSetupChange).not.toHaveBeenCalled();
  });
});

describe('SetupPanel locked', () => {
  it('shows no draft editors and no Lock button', () => {
    const { queryByTestId } = renderPanel({ setup: LOCKED });

    expect(queryByTestId('draft-content')).toBeNull();
    expect(findButton(document.body, 'Lock setup')).toBeUndefined();
  });

  it('shows a read-only summary of outcome, labels and split', () => {
    renderPanel({ setup: LOCKED });

    const text = bodyText();
    expect(text).toMatch('Locked setup');
    expect(text).toMatch('Recurrence');
    expect(text).toMatch('0: 10');
    expect(text).toMatch('1: 4');
    expect(text).toMatch('Train/test split');
    expect(text).toMatch('Training patients: 3');
    expect(text).toMatch('Test patients: 1');
    // locked date (format unspecified, but it shows the year)
    expect(text).toMatch('2026');
  });

  it('shows "Full dataset" and no test count for a full-dataset setup', () => {
    renderPanel({ setup: LOCKED_FULL });

    const text = bodyText();
    expect(text).toMatch('Full dataset');
    expect(text).not.toMatch('Train/test split');
    expect(text).toMatch('Training patients: 4');
    expect(text).not.toMatch('Test patients:');
  });

  it('reveals the patient IDs only after clicking "Show patient IDs"', async () => {
    const { getByText, queryByText } = renderPanel({ setup: LOCKED });

    expect(isHidden(queryByText(/PAT-001/))).toBe(true);
    expect(isHidden(queryByText(/PAT-004/))).toBe(true);

    fireEvent.click(getByText('Show patient IDs'));

    await wait(() => {
      expect(isHidden(queryByText(/PAT-001/))).toBe(false);
      expect(isHidden(queryByText(/PAT-004/))).toBe(false);
    });
  });

  it('offers "New setup from this one" (copy in place)', () => {
    const { getByText, onCopyInPlace } = renderPanel({ setup: LOCKED });

    fireEvent.click(getByText('New setup from this one'));

    expect(onCopyInPlace).toHaveBeenCalledTimes(1);
    expect(onCopyInPlace).toHaveBeenCalledWith(LOCKED);
  });

  it('does not write to the setup when rendered', async () => {
    renderPanel({ setup: LOCKED });
    await flush();

    expect(Backend.updateSetup).not.toHaveBeenCalled();
    expect(Backend.lockSetup).not.toHaveBeenCalled();
  });
});

describe('SetupPanel legacy', () => {
  it('shows the legacy banner, read-only, without Lock', () => {
    const { queryByTestId } = renderPanel({ setup: LEGACY });

    expect(bodyText()).toMatch('Created from data before setups existed');
    expect(bodyText()).not.toMatch(/trained on different splits/);
    expect(queryByTestId('draft-content')).toBeNull();
    expect(findButton(document.body, 'Lock setup')).toBeUndefined();
    expect(findButton(document.body, 'Delete setup')).toBeDefined();
  });

  it('warns that models were trained on different splits when mixed', () => {
    renderPanel({ setup: { ...LEGACY, mixed_splits: true } });

    expect(bodyText()).toMatch('Created from data before setups existed');
    expect(bodyText()).toMatch(/trained on different splits/);
  });
});

describe('SetupPanel unassigned', () => {
  it('offers no Lock, Delete or copy-in-place action', () => {
    renderPanel({ setup: UNASSIGNED });

    expect(findButton(document.body, 'Lock setup')).toBeUndefined();
    expect(findButton(document.body, 'Delete setup')).toBeUndefined();
    expect(bodyText()).not.toMatch('New setup from this one');
  });
});

describe('SetupPanel delete', () => {
  it('asks for confirmation naming the collections and models that go with it', async () => {
    const { getByText } = renderPanel();

    fireEvent.click(getByText('Delete setup'));

    await wait(() => expect(findButton(document.body, 'Delete')).toBeDefined());
    expect(bodyText()).toMatch('2 collections');
    expect(bodyText()).toMatch('5 models');
    expect(Backend.deleteSetup).not.toHaveBeenCalled();
  });

  it('deletes the setup on confirm and reports it', async () => {
    Backend.deleteSetup.mockResolvedValue({});
    const { getByText, onSetupDeleted } = renderPanel();

    fireEvent.click(getByText('Delete setup'));
    await wait(() => expect(findButton(document.body, 'Delete')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Delete'));

    await wait(() => expect(onSetupDeleted).toHaveBeenCalledTimes(1));
    expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 12);
    expect(onSetupDeleted).toHaveBeenCalledWith(DRAFT);
  });

  it('can delete a locked setup too', async () => {
    Backend.deleteSetup.mockResolvedValue({});
    const { getByText, onSetupDeleted } = renderPanel({ setup: LOCKED });

    fireEvent.click(getByText('Delete setup'));
    await wait(() => expect(findButton(document.body, 'Delete')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Delete'));

    await wait(() => expect(onSetupDeleted).toHaveBeenCalledWith(LOCKED));
    expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 13);
  });

  it('shows the backend error and keeps the setup when deletion fails', async () => {
    Backend.deleteSetup.mockRejectedValue(
      Object.assign(new Error('Analysis setup not found'), { status: 404 })
    );
    const { getByText, onSetupDeleted } = renderPanel();

    fireEvent.click(getByText('Delete setup'));
    await wait(() => expect(findButton(document.body, 'Delete')).toBeDefined());
    fireEvent.click(findButton(document.body, 'Delete'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith('Analysis setup not found')
    );
    expect(onSetupDeleted).not.toHaveBeenCalled();
  });
});
