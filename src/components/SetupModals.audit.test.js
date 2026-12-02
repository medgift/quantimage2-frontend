// Audit tests of the setup modals and lists (#42): NewSetupModal,
// CopySetupModal, CopyCollectionModal, CollectionSelection, and SetupPanel's
// state across a setup switch. Only external boundaries are mocked.
import React from 'react';
import { render, fireEvent, wait, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import Backend from '../services/backend';
import NewSetupModal from './NewSetupModal';
import CopySetupModal from './CopySetupModal';
import CopyCollectionModal from './CopyCollectionModal';
import CollectionSelection from './CollectionSelection';
import SetupPanel from './SetupPanel';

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

const base = {
  user_id: 'u1',
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  label_type: 'Classification',
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['P1', 'P2'],
  test_patients: ['P3'],
  created_at: '2026-03-01T10:00:00',
  updated_at: '2026-03-01T10:00:00',
  copied_from_setup_id: null,
  n_collections: 0,
  n_models: 0,
};
const DRAFT = { ...base, id: 12, name: 'Draft A', locked_at: null };
const DRAFT_B = { ...base, id: 22, name: 'Draft B', locked_at: null };
const LOCKED = {
  ...base,
  id: 13,
  name: 'Locked A',
  locked_at: '2026-03-02T10:00:00',
};
const LOCKED_B = {
  ...base,
  id: 14,
  name: 'Locked B',
  label_category: 'Death',
  locked_at: '2026-03-02T10:00:00',
};
const LEGACY = {
  ...base,
  id: 16,
  name: 'Legacy',
  kind: 'legacy',
  locked_at: '2026-01-02T10:00:00',
};
const UNASSIGNED = {
  ...base,
  id: 15,
  name: 'Unassigned',
  kind: 'unassigned',
  label_category_id: null,
  label_category: null,
  locked_at: null,
};
const OLD_EXTRACTION_SETUP = {
  ...LOCKED,
  id: 40,
  name: 'From old extraction',
  feature_extraction_id: 2,
};

const CATEGORIES = [
  { id: 3, name: 'Recurrence', label_type: 'Classification', labels: [] },
  { id: 4, name: 'Death', label_type: 'Survival', labels: [] },
];

const button = (text) =>
  [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === text
  );

beforeEach(() => {
  jest.clearAllMocks();
});

// ---------------------------------------------------------------------------
describe('NewSetupModal', () => {
  function renderModal(overrides = {}) {
    const props = {
      isOpen: true,
      toggle: jest.fn(),
      albumID: 'A1',
      extractionID: 7,
      labelCategories: CATEGORIES,
      setLabelCategories: jest.fn(),
      onCreated: jest.fn(),
      ...overrides,
    };
    const utils = render(<NewSetupModal {...props} />);
    return { ...utils, props };
  }

  const fillName = (utils, value) =>
    fireEvent.change(utils.getByLabelText('Setup name'), {
      target: { value },
    });
  const pickOutcome = (utils, value) =>
    fireEvent.change(utils.getByLabelText('Outcome'), { target: { value } });

  it('cannot be submitted with an empty or whitespace-only name', async () => {
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());
    pickOutcome(utils, '3');

    expect(button('Create setup').disabled).toBe(true);
    fillName(utils, '    ');
    expect(button('Create setup').disabled).toBe(true);

    // Submitting the form by Enter must not bypass the check either
    fireEvent.submit(utils.getByLabelText('Setup name').closest('form'));
    await act(async () => {});
    expect(Backend.createSetup).not.toHaveBeenCalled();
  });

  it('requires an outcome', async () => {
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());
    fillName(utils, 'Name');
    expect(button('Create setup').disabled).toBe(true);
    fireEvent.submit(utils.getByLabelText('Setup name').closest('form'));
    await act(async () => {});
    expect(Backend.createSetup).not.toHaveBeenCalled();
  });

  it('creates the setup with a trimmed name and a numeric outcome ID', async () => {
    const created = { ...DRAFT, id: 30, name: 'My setup' };
    Backend.createSetup.mockResolvedValue(created);
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());

    fillName(utils, '  My setup  ');
    pickOutcome(utils, '4');
    fireEvent.click(button('Create setup'));

    await wait(() =>
      expect(utils.props.onCreated).toHaveBeenCalledWith(created)
    );
    expect(Backend.createSetup).toHaveBeenCalledTimes(1);
    expect(Backend.createSetup).toHaveBeenCalledWith('tok', 7, 'My setup', 4);
    expect(Backend.saveLabelCategory).not.toHaveBeenCalled();
  });

  it('a double click creates only one setup', async () => {
    let resolve;
    Backend.createSetup.mockImplementation(
      () => new Promise((r) => (resolve = r))
    );
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());
    fillName(utils, 'Once');
    pickOutcome(utils, '3');

    const form = utils.getByLabelText('Setup name').closest('form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.click(button('Creating setup...'));

    await act(async () => resolve({ ...DRAFT, id: 31 }));
    expect(Backend.createSetup).toHaveBeenCalledTimes(1);
    expect(utils.props.onCreated).toHaveBeenCalledTimes(1);
  });

  it('creates a new outcome first and uses its ID', async () => {
    const outcome = { id: 9, name: 'Relapse', label_type: 'Survival' };
    Backend.saveLabelCategory.mockResolvedValue(outcome);
    Backend.createSetup.mockResolvedValue({ ...DRAFT, id: 32 });
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());

    fillName(utils, 'With new outcome');
    pickOutcome(utils, 'new');
    fireEvent.change(utils.getByLabelText('New outcome name'), {
      target: { value: ' Relapse ' },
    });
    fireEvent.change(utils.getByLabelText('Outcome type'), {
      target: { value: 'Survival' },
    });
    fireEvent.click(button('Create setup'));

    await wait(() => expect(utils.props.onCreated).toHaveBeenCalled());
    expect(Backend.saveLabelCategory).toHaveBeenCalledWith(
      'tok',
      'A1',
      'Survival',
      'Relapse'
    );
    expect(Backend.createSetup).toHaveBeenCalledWith(
      'tok',
      7,
      'With new outcome',
      9
    );
    // The new outcome is added to the page's outcomes
    const updater = utils.props.setLabelCategories.mock.calls[0][0];
    expect(updater(CATEGORIES)).toEqual([...CATEGORIES, outcome]);
  });

  it('without any outcome yet, asks directly for a new one', async () => {
    const utils = renderModal({ labelCategories: [] });
    await wait(() => expect(button('Create setup')).toBeDefined());
    expect(utils.queryByLabelText('Outcome')).toBeNull();
    expect(utils.getByLabelText('New outcome name')).toBeTruthy();
  });

  it('shows a backend rejection and does not report a creation', async () => {
    Backend.createSetup.mockRejectedValue(
      Object.assign(new Error('Outcome 4 not found'), { status: 404 })
    );
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());
    fillName(utils, 'X');
    pickOutcome(utils, '4');
    fireEvent.click(button('Create setup'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith('Outcome 4 not found')
    );
    expect(utils.props.onCreated).not.toHaveBeenCalled();
    // The form is kept for a retry
    expect(utils.getByLabelText('Setup name').value).toBe('X');
    expect(button('Create setup').disabled).toBe(false);
  });

  it('retrying after a failed creation does not create the new outcome twice', async () => {
    const outcome = { id: 9, name: 'Relapse', label_type: 'Classification' };
    Backend.saveLabelCategory.mockResolvedValue(outcome);
    Backend.createSetup
      .mockRejectedValueOnce(new Error('A non-empty name is required'))
      .mockResolvedValueOnce({ ...DRAFT, id: 33 });

    // Keep labelCategories in step like Features does
    function Harness() {
      const [categories, setCategories] = React.useState(CATEGORIES);
      return (
        <NewSetupModal
          isOpen
          toggle={jest.fn()}
          albumID="A1"
          extractionID={7}
          labelCategories={categories}
          setLabelCategories={setCategories}
          onCreated={jest.fn()}
        />
      );
    }
    const utils = render(<Harness />);
    await wait(() => expect(button('Create setup')).toBeDefined());
    fillName(utils, 'Retry');
    pickOutcome(utils, 'new');
    fireEvent.change(utils.getByLabelText('New outcome name'), {
      target: { value: 'Relapse' },
    });
    fireEvent.click(button('Create setup'));
    await wait(() => expect(mockAlert.error).toHaveBeenCalled());

    // Retry: the outcome created by the first attempt must be reused
    await wait(() => expect(button('Create setup').disabled).toBe(false));
    fireEvent.click(button('Create setup'));
    await wait(() => expect(Backend.createSetup).toHaveBeenCalledTimes(2));

    expect(Backend.saveLabelCategory).toHaveBeenCalledTimes(1);
    expect(Backend.createSetup).toHaveBeenLastCalledWith('tok', 7, 'Retry', 9);
  });

  it('closing resets the form', async () => {
    const utils = renderModal();
    await wait(() => expect(button('Create setup')).toBeDefined());
    fillName(utils, 'Typed');
    fireEvent.click(document.querySelector('.modal-header .close'));
    expect(utils.props.toggle).toHaveBeenCalled();
    expect(utils.getByLabelText('Setup name').value).toBe('');
  });
});

// ---------------------------------------------------------------------------
describe('CopySetupModal', () => {
  function renderModal(overrides = {}) {
    const props = {
      isOpen: true,
      toggle: jest.fn(),
      albumID: 'A1',
      extractionID: 7,
      sourceSetup: null,
      onCopied: jest.fn(),
      ...overrides,
    };
    const utils = render(<CopySetupModal {...props} />);
    return { ...utils, props };
  }

  const options = (utils) =>
    [...utils.getByLabelText('Setup to copy').querySelectorAll('option')].map(
      (o) => ({ value: o.value, text: o.textContent })
    );

  it('offers the album setups (older extractions included), never Unassigned', async () => {
    Backend.setupsByAlbum.mockResolvedValue([
      DRAFT,
      LOCKED,
      LEGACY,
      UNASSIGNED,
      OLD_EXTRACTION_SETUP,
    ]);
    const utils = renderModal();
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );

    expect(Backend.setupsByAlbum).toHaveBeenCalledWith('tok', 'A1');
    const opts = options(utils);
    expect(opts.map((o) => o.value)).toEqual(['', '12', '13', '16', '40']);
    const groupOf = (value) =>
      utils
        .getByLabelText('Setup to copy')
        .querySelector(`option[value="${value}"]`)
        .parentElement.getAttribute('label');
    expect(groupOf('40')).toMatch(/^Extraction #2/);
    expect(groupOf('13')).toMatch(/^Current extraction \(#7\)/);
    expect(opts.find((o) => o.value === '12').text).toContain('(draft)');
    // Nothing selected: copying is not possible
    expect(button('Copy setup').disabled).toBe(true);
  });

  it('names the album and dates the extractions', async () => {
    Backend.setupsByAlbum.mockResolvedValue([LOCKED, OLD_EXTRACTION_SETUP]);
    Backend.extraction.mockImplementation(async (token, id) => ({
      id,
      created_at:
        id === 7 ? '2026-11-28T10:00:00+00:00' : '2026-10-02T10:00:00+00:00',
    }));
    const utils = renderModal({ albumName: 'HECKTOR' });
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    expect(utils.getByText('HECKTOR')).toBeTruthy();
    const labels = () =>
      [
        ...utils.getByLabelText('Setup to copy').querySelectorAll('optgroup'),
      ].map((g) => g.getAttribute('label'));
    await wait(() => expect(labels()[0]).toMatch(/extracted/));
    expect(labels()).toEqual([
      `Current extraction (#7), extracted ${new Date(
        '2026-11-28T10:00:00+00:00'
      ).toLocaleDateString()}`,
      `Extraction #2, extracted ${new Date(
        '2026-10-02T10:00:00+00:00'
      ).toLocaleDateString()}`,
    ]);
    Backend.extraction.mockReset();
  });

  it('copies into the current extraction; a blank name lets the backend name it', async () => {
    Backend.setupsByAlbum.mockResolvedValue([LOCKED, OLD_EXTRACTION_SETUP]);
    Backend.copySetup.mockResolvedValue({
      setup: { ...DRAFT, id: 50, name: 'From old extraction (copy)' },
      dropped_patients: 1,
      new_patients: 2,
      collections: [{ collection: { id: 1 } }, { collection: { id: 2 } }],
      dropped_features: 3,
    });
    const utils = renderModal();
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );

    fireEvent.change(utils.getByLabelText('Setup to copy'), {
      target: { value: '40' },
    });
    fireEvent.change(utils.getByLabelText('Name of the copy (optional)'), {
      target: { value: '   ' },
    });
    fireEvent.click(button('Copy setup'));

    await wait(() => expect(Backend.copySetup).toHaveBeenCalledTimes(1));
    expect(Backend.copySetup).toHaveBeenCalledWith('tok', 40, 7, {
      name: '',
      includeCollections: false,
    });
    await wait(() => expect(button('Open the draft')).toBeDefined());
    expect(document.body.textContent).toContain('with 2 collections');
    expect(document.body.textContent).toMatch(/1 patients of the copied split/);
    expect(document.body.textContent).toMatch(/2 patients of this extraction/);
    expect(document.body.textContent).toMatch(/3 collection features/);
    expect(utils.props.onCopied).not.toHaveBeenCalled();
    fireEvent.click(button('Open the draft'));
    expect(utils.props.onCopied).toHaveBeenCalledTimes(1);
    expect(utils.props.onCopied.mock.calls[0][0].setup.id).toBe(50);
  });

  it('copy in place: the source setup is preselected', async () => {
    Backend.setupsByAlbum.mockResolvedValue([LOCKED, LOCKED_B]);
    Backend.copySetup.mockResolvedValue({
      setup: { ...DRAFT, id: 51 },
      dropped_patients: 0,
      new_patients: 0,
      collections: [],
      dropped_features: 0,
    });
    const utils = renderModal({ sourceSetup: LOCKED_B });
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    expect(utils.getByLabelText('Setup to copy').value).toBe('14');
    fireEvent.change(utils.getByLabelText('Name of the copy (optional)'), {
      target: { value: ' Renamed ' },
    });
    fireEvent.click(button('Copy setup'));
    await wait(() =>
      expect(Backend.copySetup).toHaveBeenCalledWith('tok', 14, 7, {
        name: 'Renamed',
        includeCollections: false,
      })
    );
  });

  it('shows a backend rejection and stays on the form', async () => {
    Backend.setupsByAlbum.mockResolvedValue([LOCKED]);
    Backend.copySetup.mockRejectedValue(
      Object.assign(new Error('The name must be at most 100 characters'), {
        status: 400,
      })
    );
    const utils = renderModal();
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    fireEvent.change(utils.getByLabelText('Setup to copy'), {
      target: { value: '13' },
    });
    fireEvent.click(button('Copy setup'));
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'The name must be at most 100 characters'
      )
    );
    expect(button('Open the draft')).toBeUndefined();
    expect(button('Copy setup').disabled).toBe(false);
    expect(utils.props.onCopied).not.toHaveBeenCalled();
  });

  it('alerts when the album setups cannot be loaded', async () => {
    Backend.setupsByAlbum.mockRejectedValue(new Error('Forbidden'));
    renderModal();
    await wait(() => expect(mockAlert.error).toHaveBeenCalledWith('Forbidden'));
    await wait(() =>
      expect(document.body.textContent).toContain('no setup to copy')
    );
  });

  it('a double click copies only once', async () => {
    let resolve;
    Backend.setupsByAlbum.mockResolvedValue([LOCKED]);
    Backend.copySetup.mockImplementation(
      () => new Promise((r) => (resolve = r))
    );
    const utils = renderModal();
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    fireEvent.change(utils.getByLabelText('Setup to copy'), {
      target: { value: '13' },
    });
    // Two clicks: the second one hits the disabled "Copying..." button
    fireEvent.click(button('Copy setup'));
    fireEvent.click(button('Copying...'));
    await act(async () =>
      resolve({
        setup: { ...DRAFT, id: 52 },
        dropped_patients: 0,
        new_patients: 0,
        collections: [],
        dropped_features: 0,
      })
    );
    expect(Backend.copySetup).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
describe('CopyCollectionModal', () => {
  const COLLECTION = {
    collection: { id: 70, name: 'Shape only', feature_ids: [] },
  };

  function renderModal(overrides = {}) {
    const props = {
      isOpen: true,
      toggle: jest.fn(),
      albumID: 'A1',
      collection: COLLECTION,
      setups: [DRAFT, LOCKED, LOCKED_B, LEGACY, UNASSIGNED],
      currentSetupID: '13', // from the URL: a string
      ...overrides,
    };
    const utils = render(
      <MemoryRouter>
        <CopyCollectionModal {...props} />
      </MemoryRouter>
    );
    return { ...utils, props };
  }

  it('lists only the other locked setups (not the current one, drafts or Unassigned)', async () => {
    renderModal();
    await wait(() => expect(document.body.textContent).toContain('Locked B'));
    const text = document.body.querySelector('.modal-body').textContent;
    expect(text).toContain('Legacy');
    expect(text).not.toContain('Locked A');
    expect(text).not.toContain('Draft A');
    expect(text).not.toContain('Unassigned');
    expect(
      [...document.body.querySelectorAll('button')].filter(
        (b) => b.textContent === 'Copy here'
      )
    ).toHaveLength(2);
  });

  it('from the Unassigned setup, every locked setup is a target', async () => {
    renderModal({ currentSetupID: '15' });
    await wait(() => expect(document.body.textContent).toContain('Locked A'));
    expect(
      [...document.body.querySelectorAll('button')].filter(
        (b) => b.textContent === 'Copy here'
      )
    ).toHaveLength(3);
  });

  it('copies into the chosen setup and links to the copy', async () => {
    Backend.copyCollection.mockResolvedValue({
      collection: { id: 99, name: 'Shape only', feature_ids: [] },
    });
    renderModal();
    await wait(() => expect(document.body.textContent).toContain('Locked B'));
    const row = [...document.body.querySelectorAll('.list-group-item')].find(
      (li) => li.textContent.includes('Locked B')
    );
    fireEvent.click(row.querySelector('button'));

    await wait(() =>
      expect(Backend.copyCollection).toHaveBeenCalledWith('tok', 70, 14)
    );
    await wait(() =>
      expect(document.body.textContent).toContain('Open the copy')
    );
    const link = [...document.body.querySelectorAll('a')].find(
      (a) => a.textContent === 'Open the copy'
    );
    expect(link.getAttribute('href')).toBe(
      '/features/A1/setup/14/collection/99/overview'
    );
  });

  it('shows a backend rejection (e.g. 409 draft target) and offers the list again', async () => {
    Backend.copyCollection.mockRejectedValue(
      Object.assign(new Error('Target setup must be locked'), { status: 409 })
    );
    renderModal();
    await wait(() => expect(document.body.textContent).toContain('Locked B'));
    const row = [...document.body.querySelectorAll('.list-group-item')].find(
      (li) => li.textContent.includes('Locked B')
    );
    fireEvent.click(row.querySelector('button'));
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Target setup must be locked'
      )
    );
    expect(document.body.textContent).not.toContain('Open the copy');
    expect(row.querySelector('button').disabled).toBe(false);
  });

  it('says when there is no target', async () => {
    renderModal({ setups: [LOCKED, DRAFT, UNASSIGNED] });
    await wait(() =>
      expect(document.body.textContent).toContain('no other locked setup')
    );
  });
});

// ---------------------------------------------------------------------------
describe('CollectionSelection', () => {
  const COLLECTIONS = [
    { collection: { id: 70, name: 'Shape only' } },
    { collection: { id: 71, name: 'Texture' } },
  ];

  function renderAt(path, props = {}) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          {[
            '/features/:albumID/setup/:setupID/:tab',
            '/features/:albumID/setup/:setupID/collection/:collectionID/:tab',
          ].map((p) => (
            <Route
              key={p}
              path={p}
              element={
                <CollectionSelection
                  setupName="Locked A"
                  collections={COLLECTIONS}
                  {...props}
                />
              }
            />
          ))}
        </Routes>
      </MemoryRouter>
    );
  }

  it('builds setup-scoped links that keep the current tab', () => {
    const { container, getByText } = renderAt('/features/A1/setup/13/train');
    expect(getByText('All features').getAttribute('href')).toBe(
      '/features/A1/setup/13/train'
    );
    expect(getByText('Texture').getAttribute('href')).toBe(
      '/features/A1/setup/13/collection/71/train'
    );
    // "All features" is active without a collection
    expect(container.querySelector('.list-group-item.active').textContent).toBe(
      'All features'
    );
    // No old-style (setup-less) link anywhere
    for (const a of container.querySelectorAll('a'))
      expect(a.getAttribute('href')).toMatch(/^\/features\/A1\/setup\/13\//);
  });

  it('marks the URL collection active (string ID from the URL)', () => {
    const { container } = renderAt(
      '/features/A1/setup/13/collection/71/overview'
    );
    const active = container.querySelectorAll('.list-group-item.active');
    expect(active).toHaveLength(1);
    expect(active[0].textContent).toContain('Texture');
  });

  it('"Copy to setup…" reports the collection and does not navigate', () => {
    const onCopyCollection = jest.fn();
    const { getAllByText } = renderAt('/features/A1/setup/13/overview', {
      onCopyCollection,
    });
    fireEvent.click(getAllByText('Copy to setup…')[1]);
    expect(onCopyCollection).toHaveBeenCalledWith(COLLECTIONS[1]);
  });

  it('names the setup the collections belong to', () => {
    const { getByText } = renderAt('/features/A1/setup/13/overview');
    expect(getByText(/Collections of/).textContent).toBe(
      'Collections of Locked A'
    );
  });
});

// ---------------------------------------------------------------------------
describe('SetupPanel across a setup switch', () => {
  const panel = (setup) => (
    <SetupPanel
      setup={setup}
      labelCounts={{}}
      draftContent={<div>editors</div>}
      onSetupChange={jest.fn()}
      onSetupDeleted={jest.fn()}
      onCopyInPlace={jest.fn()}
    />
  );

  it('the "patients removed" message of one setup is not shown on another', async () => {
    Backend.lockSetup.mockResolvedValue({
      ...DRAFT,
      locked_at: '2026-03-06T10:00:00',
      removed_unlabelled_patients: 3,
    });
    const { rerender } = render(panel(DRAFT));
    fireEvent.click(button('Lock setup'));
    await wait(() => expect(button('Lock')).toBeDefined());
    fireEvent.click(button('Lock'));
    await wait(() =>
      expect(document.body.textContent).toContain(
        '3 patients without a complete label were removed from the split'
      )
    );

    // Features keeps the same SetupPanel instance when another setup opens
    rerender(panel(DRAFT_B));
    expect(document.body.textContent).toContain('Draft B');
    expect(document.body.textContent).not.toContain(
      'patients without a complete label were removed'
    );
  });

  it('a double click on Lock locks only once', async () => {
    let resolve;
    Backend.lockSetup.mockImplementation(
      () => new Promise((r) => (resolve = r))
    );
    render(panel(DRAFT));
    fireEvent.click(button('Lock setup'));
    await wait(() => expect(button('Lock')).toBeDefined());
    const lock = button('Lock');
    fireEvent.click(lock);
    fireEvent.click(lock);
    await act(async () =>
      resolve({
        ...DRAFT,
        locked_at: '2026-03-06',
        removed_unlabelled_patients: 0,
      })
    );
    expect(Backend.lockSetup).toHaveBeenCalledTimes(1);
  });

  it('a legacy setup offers delete and copy-in-place but not Lock', () => {
    render(panel(LEGACY));
    expect(button('Lock setup')).toBeUndefined();
    expect(button('Delete setup')).toBeDefined();
    expect(button('New setup from this one')).toBeDefined();
    expect(document.body.textContent).not.toContain('editors');
  });
});
