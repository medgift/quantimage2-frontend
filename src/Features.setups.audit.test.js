// Audit tests of the Features page with analysis setups (#42): setup from the
// URL, derived outcome/split, tab gating, setup create/copy/delete/lock flows,
// Train "save from train" and the pending selection. Heavy children
// (Visualisation, Train, ModelOverview, Outcomes, DataSplitting, ...) are
// stubbed to capture the props Features gives them; the setup components
// (SetupSelection, SetupPanel, CollectionSelection, modals) are real.
import React from 'react';
import { render, fireEvent, wait, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

import Backend from './services/backend';
import Kheops from './services/kheops';
import Features from './Features';

jest.setTimeout(20000);

jest.mock('./services/backend', () => {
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
jest.mock('./services/kheops', () => ({
  __esModule: true,
  default: { album: jest.fn(), studies: jest.fn() },
}));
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
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn(), react: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({
    keycloak: { token: 'tok', idTokenParsed: { email: 'someone@x.ch' } },
    initialized: true,
  }),
}));

// Captured props of the stubbed children (latest render)
let mockProps = {};
jest.mock('./Visualisation', () => ({
  __esModule: true,
  FEATURE_ID_SEPARATOR: '‑',
  default: (props) => {
    mockProps.visualisation = props;
    return <div data-testid="visualisation-stub" />;
  },
}));
jest.mock('./Train', () => {
  const actual = jest.requireActual('./Train');
  return {
    __esModule: true,
    ...actual,
    default: (props) => {
      mockProps.train = props;
      return <div data-testid="train-stub" />;
    },
  };
});
jest.mock('./ModelOverview', () => ({
  __esModule: true,
  default: (props) => {
    mockProps.modelOverview = props;
    return <div data-testid="models-stub" />;
  },
}));
jest.mock('./Outcomes', () => ({
  __esModule: true,
  default: (props) => {
    mockProps.outcomes = props;
    return <div data-testid="outcomes-stub" />;
  },
}));
jest.mock('./DataSplitting', () => ({
  __esModule: true,
  default: (props) => {
    mockProps.dataSplitting = props;
    return <div data-testid="datasplitting-stub" />;
  },
}));
jest.mock('./ClinicalFeatures', () => ({
  __esModule: true,
  default: () => <div data-testid="clinical-stub" />,
}));
jest.mock('./components/FeatureTable', () => ({
  __esModule: true,
  default: () => <div data-testid="table-stub" />,
}));
jest.mock('./components/ExtractionSummary', () => ({
  __esModule: true,
  default: (props) => {
    mockProps.summary = props;
    return <div data-testid="summary-stub" />;
  },
}));

const EXTRACTION = {
  id: 7,
  modalities: ['CT'],
  rois: ['GTV'],
  created_at: '2026-01-01T10:00:00',
};

const PATIENT_IDS = ['P1', 'P2', 'P3', 'P4', 'P5'];
const OUTCOME_VALUES = { P1: '0', P2: '1', P3: '1', P4: '0', P5: '1' };

const CATEGORY = {
  id: 3,
  name: 'Recurrence',
  label_type: 'Classification',
  locked_at: '2026-03-02T10:00:00',
  labels: PATIENT_IDS.map((p) => ({
    patient_id: p,
    label_content: { Outcome: OUTCOME_VALUES[p] },
  })),
};
const OTHER_CATEGORY = {
  id: 4,
  name: 'Survival thing',
  label_type: 'Classification',
  locked_at: null,
  labels: PATIENT_IDS.map((p) => ({
    patient_id: p,
    label_content: { Outcome: '1' },
  })),
};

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
  copied_from_setup_id: null,
  n_collections: 0,
  n_models: 0,
};
const DRAFT = {
  ...base,
  id: 12,
  name: 'Draft one',
  created_at: '2026-03-05T10:00:00',
  updated_at: '2026-03-05T10:00:00',
  training_patients: null,
  test_patients: null,
  locked_at: null,
};
const LOCKED = {
  ...base,
  id: 13,
  name: 'Locked one',
  created_at: '2026-03-03T10:00:00',
  updated_at: '2026-03-04T10:00:00',
  training_patients: ['P1', 'P2', 'P3'],
  test_patients: ['P4'],
  locked_at: '2026-03-04T10:00:00',
  n_collections: 1,
  n_models: 2,
};
const LOCKED_FULL = {
  ...base,
  id: 14,
  name: 'Locked full',
  created_at: '2026-02-01T10:00:00',
  updated_at: '2026-02-01T10:00:00',
  data_splitting_type: 'fulldataset',
  training_patients: ['P1', 'P2', 'P3', 'P4', 'P5'],
  test_patients: null,
  locked_at: '2026-02-01T10:00:00',
};
const UNASSIGNED = {
  ...base,
  id: 15,
  name: 'Unassigned',
  kind: 'unassigned',
  label_category_id: null,
  label_category: null,
  created_at: '2026-01-01T10:00:00',
  updated_at: '2026-01-01T10:00:00',
  training_patients: null,
  test_patients: null,
  locked_at: null,
};
const ALL_SETUPS = [DRAFT, LOCKED, LOCKED_FULL, UNASSIGNED];

const FEATURES_TABULAR = PATIENT_IDS.map((p) => ({
  PatientID: p,
  Modality: 'CT',
  ROI: 'GTV',
  original_firstorder_Mean: 1,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

const FEATURES_ROUTES = [
  '/features/:albumID/setup/:setupID/:tab',
  '/features/:albumID/setup/:setupID/collection/:collectionID/:tab',
  '/features/:albumID/setups',
  '/features/:albumID/setups/:tab',
];

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        {FEATURES_ROUTES.map((p) => (
          <Route key={p} path={p} element={<Features />} />
        ))}
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

const locationOf = (utils) => utils.getByTestId('location').textContent;

// The NavItem (li) holding the tab whose text starts with `label`
const tabItem = (container, label) =>
  [...container.querySelectorAll('li.nav-item')].find((li) =>
    li.textContent.trim().startsWith(label)
  );
const tabLink = (container, label) =>
  tabItem(container, label).querySelector('.nav-link');

let setupsResponse;

beforeEach(() => {
  jest.clearAllMocks();
  mockProps = {};
  setupsResponse = ALL_SETUPS;
  Kheops.album.mockResolvedValue({ album_id: 'A1', name: 'Album 1' });
  Backend.extractions.mockResolvedValue(EXTRACTION);
  Backend.setupsByExtraction.mockImplementation(() =>
    Promise.resolve(setupsResponse)
  );
  Backend.collectionsByExtraction.mockResolvedValue([]);
  Backend.collectionDetails.mockResolvedValue(null);
  Backend.labelCategories.mockResolvedValue([CATEGORY, OTHER_CATEGORY]);
  // Fresh arrays on every call, like a real response (the page waits for new
  // data points to leave its spinner)
  Backend.extractionFeatureDetails.mockImplementation(() =>
    Promise.resolve({
      featuresTabular: FEATURES_TABULAR.map((row) => ({ ...row })),
      featuresChart: [],
    })
  );
  Backend.listClinicalFeatureFiles.mockResolvedValue([]);
  Backend.loadClinicalFeatures.mockResolvedValue({});
  Backend.loadClinicalFeatureDefinitions.mockResolvedValue([]);
  Backend.models.mockResolvedValue([]);
});

// Wait until the page left its spinner (selector rendered)
const waitForPage = (utils) =>
  wait(() => expect(utils.getByText('Analysis setups')).toBeTruthy());

describe('Features – setup from the URL', () => {
  it('scopes collections, features and models to the setup of the URL', async () => {
    const utils = renderAt('/features/A1/setup/13/overview');
    await waitForPage(utils);

    expect(Backend.setupsByExtraction).toHaveBeenCalledWith('tok', 7);
    await wait(() =>
      expect(Backend.collectionsByExtraction).toHaveBeenCalledWith(
        'tok',
        7,
        '13'
      )
    );
    expect(Backend.extractionFeatureDetails).toHaveBeenCalledWith(
      'tok',
      7,
      '13'
    );
    await wait(() =>
      expect(Backend.models).toHaveBeenCalledWith('tok', 'A1', '13')
    );
    // Never the extraction-wide (unscoped) collection list
    for (const call of Backend.collectionsByExtraction.mock.calls)
      expect(call[2]).not.toBeUndefined();

    // The selector marks the URL's setup as active
    const active = utils.container.querySelector(
      '.collections-list .list-group-item.active'
    );
    expect(active.textContent).toContain('Locked one');
    expect(utils.getByText(/Collections of/).textContent).toContain(
      'Locked one'
    );
    // Overview summary gets the setup
    await wait(() => expect(mockProps.summary.setupID).toBe(13));
  });

  it('derives the outcome and the split from the setup (draft)', async () => {
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.outcomes).toBeTruthy());

    expect(mockProps.outcomes.selectedLabelCategory.id).toBe(3);
    expect(mockProps.outcomes.labelsLocked).toBe(true);
    expect(mockProps.dataSplitting.locked).toBe(false);
    expect(mockProps.dataSplitting.dataSplittingType).toBe('traintest');
    expect(mockProps.dataSplitting.trainTestSplitType).toBe('automatic');
    // Draft without split: default 80% of the 5 data points
    expect(mockProps.dataSplitting.nbTrainingPatients).toBe(4);
    expect(mockProps.dataSplitting.patients).toEqual({
      training: null,
      test: null,
    });
  });

  it('a draft whose outcome is not locked can edit labels', async () => {
    setupsResponse = [{ ...DRAFT, label_category_id: 4 }, LOCKED];
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.outcomes).toBeTruthy());

    expect(mockProps.outcomes.selectedLabelCategory.id).toBe(4);
    expect(mockProps.outcomes.labelsLocked).toBe(false);
  });

  it('shows label counts of the locked setup split only (not every labelled patient)', async () => {
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Train/test split')).toBeTruthy());

    // Split P1..P4: 0 → P1, P4; 1 → P2, P3 (P5 is labelled 1 but not in it)
    expect(utils.getByText('0: 2')).toBeTruthy();
    expect(utils.getByText('1: 2')).toBeTruthy();
    expect(utils.queryByText('1: 3')).toBeNull();
    expect(utils.getByText('Training patients: 3')).toBeTruthy();
    expect(utils.getByText('Test patients: 1')).toBeTruthy();
    // Locked: no draft editors, no auto split writes
    expect(utils.queryByTestId('datasplitting-stub')).toBeNull();
    expect(utils.queryByText('Lock setup')).toBeNull();
    expect(Backend.updateSetup).not.toHaveBeenCalled();
  });

  it('label counts of a locked full-dataset setup use all its patients', async () => {
    const utils = renderAt('/features/A1/setup/14/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Full dataset')).toBeTruthy());
    expect(utils.getByText('0: 2')).toBeTruthy();
    expect(utils.getByText('1: 3')).toBeTruthy();
    expect(utils.queryByText(/Test patients/)).toBeNull();
  });

  it('an unknown setup ID alerts and goes to the most recently updated setup', async () => {
    const utils = renderAt('/features/A1/setup/999/overview');
    await waitForPage(utils);

    // Opened like any setup: the default (DRAFT) on its setup tab
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/12/setup')
    );
    expect(mockAlert.error).toHaveBeenCalledWith(
      expect.stringContaining('999')
    );
  });

  it('a non-numeric setup ID is handled like an unknown one', async () => {
    const utils = renderAt('/features/A1/setup/abc/train');
    await waitForPage(utils);

    // DRAFT is the default: train is blocked there, so it ends on Setup
    await wait(() =>
      expect(locationOf(utils)).toMatch(/^\/features\/A1\/setup\/12\//)
    );
    expect(mockAlert.error).toHaveBeenCalled();
  });

  it('an unknown setup ID with no setups at all lands on the empty state', async () => {
    setupsResponse = [];
    const utils = renderAt('/features/A1/setup/5/overview');

    await wait(() => expect(locationOf(utils)).toBe('/features/A1/setups'));
    await wait(() =>
      expect(utils.getByText(/No analysis setup yet/)).toBeTruthy()
    );
    // Only in the Setup tab, not in the setups list
    const buttons = (text) =>
      [...utils.container.querySelectorAll('button')].filter(
        (b) => b.textContent.trim() === text
      );
    expect(buttons('New setup')).toHaveLength(1);
    expect(buttons('Copy setup…')).toHaveLength(1);
    expect(
      utils.container.querySelector('.tab-pane.active').textContent
    ).toContain('New setup');
  });

  it('alerts when the setups cannot be loaded (not swallowed)', async () => {
    Backend.setupsByExtraction.mockRejectedValue(
      new Error('Feature extraction 7 not found')
    );
    renderAt('/features/A1/setup/13/overview');
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Feature extraction 7 not found'
      )
    );
  });

  it('alerts when the setup collections cannot be loaded', async () => {
    Backend.collectionsByExtraction.mockRejectedValue(
      new Error('Analysis setup not found')
    );
    renderAt('/features/A1/setup/13/overview');
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith('Analysis setup not found')
    );
  });
});

describe('Features – collection of the URL', () => {
  const COLLS = [
    { collection: { id: 70, name: 'Shape only', feature_ids: [] } },
    { collection: { id: 71, name: 'Texture', feature_ids: [] } },
  ];

  it('a collection of another setup in the URL does not replace a listed collection', async () => {
    Backend.collectionsByExtraction.mockResolvedValue(COLLS);
    // The details endpoint isn't setup-scoped: it returns the other setup's one
    Backend.collectionDetails.mockResolvedValue({
      collection: { id: 99, name: 'Other setup coll', feature_ids: [] },
    });
    const utils = renderAt('/features/A1/setup/13/collection/99/overview');
    await waitForPage(utils);

    const list = utils.container.querySelector('.collections-list');
    await wait(() => expect(list.textContent).toContain('Shape only'));
    expect(list.textContent).toContain('Texture');
    expect(list.textContent).not.toContain('Other setup coll');
  });

  it('a collection that no longer exists does not leave the page on a spinner', async () => {
    Backend.collectionsByExtraction.mockResolvedValue(COLLS);
    Backend.collectionDetails.mockRejectedValue(
      Object.assign(new Error('Collection not found'), { status: 404 })
    );
    const utils = renderAt('/features/A1/setup/13/collection/98/overview');
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith('Collection not found')
    );
    await wait(() => expect(utils.getByText('Analysis setups')).toBeTruthy());
  });
});

describe('Features – tab gating', () => {
  it('draft: blocked tabs carry "Lock the setup first" and cannot be opened', async () => {
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);

    for (const label of [
      'Feature Selection',
      'Model Training',
      'Model Evaluation',
    ]) {
      const item = tabItem(utils.container, label);
      expect(item.getAttribute('title')).toBe('Lock the setup first');
      expect(item.querySelector('.nav-link').className).toContain('disabled');
    }
    // Allowed tabs are not disabled
    for (const label of [
      'Overview',
      'Feature Table',
      'Outcome & Data Split',
      'Clinical',
    ])
      expect(tabItem(utils.container, label).getAttribute('title')).toBeNull();

    fireEvent.click(tabLink(utils.container, 'Model Training'));
    expect(locationOf(utils)).toBe('/features/A1/setup/12/setup');
    // Visualisation not mounted for a draft (no pending selection there)
    expect(utils.queryByTestId('visualisation-stub')).toBeNull();
  });

  it.each(['train', 'models', 'visualize'])(
    'draft: a URL to the blocked tab "%s" is replaced by the Setup tab',
    async (tab) => {
      const utils = renderAt(`/features/A1/setup/12/${tab}`);
      await waitForPage(utils);
      await wait(() =>
        expect(locationOf(utils)).toBe('/features/A1/setup/12/setup')
      );
      expect(utils.queryByTestId('train-stub')).toBeNull();
      expect(Backend.trainModel).not.toHaveBeenCalled();
    }
  );

  it.each(['setup', 'train', 'visualize', 'models', 'clinical-features'])(
    'unassigned: a URL to "%s" is replaced by Overview',
    async (tab) => {
      const utils = renderAt(`/features/A1/setup/15/${tab}`);
      await waitForPage(utils);
      await wait(() =>
        expect(locationOf(utils)).toBe('/features/A1/setup/15/overview')
      );
    }
  );

  it('unassigned: only Overview and Feature Table are enabled; no lock/train', async () => {
    const utils = renderAt('/features/A1/setup/15/overview');
    await waitForPage(utils);

    expect(
      tabItem(utils.container, 'Overview').getAttribute('title')
    ).toBeNull();
    expect(
      tabItem(utils.container, 'Feature Table').getAttribute('title')
    ).toBeNull();
    for (const label of [
      'Outcome & Data Split',
      'Clinical',
      'Feature Selection',
      'Model Training',
      'Model Evaluation',
    ]) {
      expect(tabItem(utils.container, label).getAttribute('title')).toMatch(
        /Unassigned/
      );
    }
    fireEvent.click(tabLink(utils.container, 'Model Training'));
    fireEvent.click(tabLink(utils.container, 'Outcome & Data Split'));
    expect(locationOf(utils)).toBe('/features/A1/setup/15/overview');
    expect(utils.queryByText('Lock setup')).toBeNull();
    expect(utils.queryByTestId('visualisation-stub')).toBeNull();
  });

  it('unassigned keeps a collection in the URL when redirecting to Overview', async () => {
    Backend.collectionsByExtraction.mockResolvedValue([
      { collection: { id: 40, name: 'Old coll', feature_ids: [] } },
    ]);
    Backend.collectionDetails.mockResolvedValue({
      collection: { id: 40, name: 'Old coll', feature_ids: [] },
    });
    const utils = renderAt('/features/A1/setup/15/collection/40/train');
    await waitForPage(utils);
    await wait(() =>
      expect(locationOf(utils)).toBe(
        '/features/A1/setup/15/collection/40/overview'
      )
    );
    // Each collection offers "Copy to setup…"
    expect(utils.getByText('Copy to setup…')).toBeTruthy();
  });

  it('locked: every tab is available', async () => {
    const utils = renderAt('/features/A1/setup/13/overview');
    await waitForPage(utils);
    for (const label of [
      'Overview',
      'Feature Table',
      'Outcome & Data Split',
      'Clinical',
      'Feature Selection',
      'Model Training',
      'Model Evaluation',
    ])
      expect(tabItem(utils.container, label).getAttribute('title')).toBeNull();

    fireEvent.click(tabLink(utils.container, 'Model Training'));
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/13/train')
    );
    await wait(() => expect(mockProps.train).toBeTruthy());
    expect(mockProps.train.setup.id).toBe(13);
  });

  it('no setup: Setup, Overview and Feature Table are available', async () => {
    setupsResponse = [];
    const utils = renderAt('/features/A1/setups');
    await wait(() =>
      expect(utils.getByText(/No analysis setup yet/)).toBeTruthy()
    );
    expect(
      tabItem(utils.container, 'Outcome & Data Split').getAttribute('title')
    ).toBeNull();
    expect(
      tabItem(utils.container, 'Overview').getAttribute('title')
    ).toBeNull();
    expect(
      tabItem(utils.container, 'Feature Table').getAttribute('title')
    ).toBeNull();
    expect(
      tabItem(utils.container, 'Model Training').getAttribute('title')
    ).toBeTruthy();

    fireEvent.click(tabLink(utils.container, 'Model Training'));
    expect(locationOf(utils)).toBe('/features/A1/setups');
    fireEvent.click(tabLink(utils.container, 'Feature Table'));
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setups/table')
    );
    fireEvent.click(tabLink(utils.container, 'Overview'));
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setups/overview')
    );
    // No setup → no collection list, no model fetch
    expect(utils.queryByText(/Collections of/)).toBeNull();
    expect(Backend.models).not.toHaveBeenCalled();
  });

  it('no setup: a blocked tab in the URL goes back to the Setup tab', async () => {
    setupsResponse = [];
    const utils = renderAt('/features/A1/setups/train');
    await wait(() => expect(locationOf(utils)).toBe('/features/A1/setups'));
  });

  it('no setup page with a setup: Feature Table opens in that setup', async () => {
    const utils = renderAt('/features/A1/setups/table');
    await wait(() =>
      expect(locationOf(utils)).toMatch(/^\/features\/A1\/setup\/\d+\/table$/)
    );
  });
});

describe('Features – draft edits and lock', () => {
  it('split writes go to the draft setup and replace it in the page', async () => {
    const updated = {
      ...DRAFT,
      training_patients: ['P1', 'P2', 'P3', 'P4'],
      test_patients: ['P5'],
    };
    Backend.updateSetup.mockResolvedValue(updated);
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.dataSplitting).toBeTruthy());

    await act(async () => {
      await mockProps.dataSplitting.updateSetup({
        training_patients: ['P1', 'P2', 'P3', 'P4'],
        test_patients: ['P5'],
      });
    });

    expect(Backend.updateSetup).toHaveBeenCalledWith('tok', 12, {
      training_patients: ['P1', 'P2', 'P3', 'P4'],
      test_patients: ['P5'],
    });
    await wait(() =>
      expect(mockProps.dataSplitting.patients).toEqual({
        training: ['P1', 'P2', 'P3', 'P4'],
        test: ['P5'],
      })
    );
    expect(mockProps.dataSplitting.nbTrainingPatients).toBe(4);
  });

  it('changing the split type PATCHes the setup with automatic split type', async () => {
    Backend.updateSetup.mockResolvedValue({
      ...DRAFT,
      data_splitting_type: 'fulldataset',
    });
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.dataSplitting).toBeTruthy());

    await act(async () => {
      await mockProps.dataSplitting.updateDataSplittingType('fulldataset');
    });
    expect(Backend.updateSetup).toHaveBeenCalledWith('tok', 12, {
      data_splitting_type: 'fulldataset',
      train_test_split_type: 'automatic',
    });
    await wait(() =>
      expect(mockProps.dataSplitting.dataSplittingType).toBe('fulldataset')
    );
  });

  it('a rejected split write is alerted and the setup kept', async () => {
    Backend.updateSetup.mockRejectedValue(
      Object.assign(new Error('A locked setup can only be renamed'), {
        status: 409,
      })
    );
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.dataSplitting).toBeTruthy());

    await act(async () => {
      await mockProps.dataSplitting.updateSetup({ training_patients: ['P1'] });
    });
    expect(mockAlert.error).toHaveBeenCalledWith(
      'A locked setup can only be renamed'
    );
    expect(mockProps.dataSplitting.patients).toEqual({
      training: null,
      test: null,
    });
  });

  it('changing the outcome (via Outcomes) re-derives the selected outcome', async () => {
    Backend.updateSetup.mockResolvedValue({
      ...DRAFT,
      label_category_id: 4,
      label_category: 'Survival thing',
    });
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    await wait(() => expect(mockProps.outcomes).toBeTruthy());

    await act(async () => {
      await mockProps.outcomes.updateSetup({
        label_category_id: 4,
        training_patients: null,
        test_patients: null,
      });
    });
    await wait(() =>
      expect(mockProps.outcomes.selectedLabelCategory.id).toBe(4)
    );
    expect(mockProps.outcomes.labelsLocked).toBe(false);
  });

  it('locking the draft unblocks the tabs, refreshes outcomes and keeps the URL', async () => {
    const locked = {
      ...DRAFT,
      training_patients: ['P1', 'P2', 'P3'],
      test_patients: ['P4'],
      locked_at: '2026-03-06T10:00:00',
      removed_unlabelled_patients: 1,
    };
    Backend.lockSetup.mockResolvedValue(locked);
    const utils = renderAt('/features/A1/setup/12/setup');
    await waitForPage(utils);
    expect(
      tabItem(utils.container, 'Model Training').getAttribute('title')
    ).toBe('Lock the setup first');
    const labelCategoriesCalls = Backend.labelCategories.mock.calls.length;

    fireEvent.click(utils.getByText('Lock setup'));
    await wait(() => expect(utils.getByText('Lock')).toBeTruthy());
    fireEvent.click(utils.getByText('Lock'));

    await wait(() => expect(Backend.lockSetup).toHaveBeenCalledWith('tok', 12));
    await wait(() =>
      expect(
        tabItem(utils.container, 'Model Training').getAttribute('title')
      ).toBeNull()
    );
    expect(Backend.labelCategories.mock.calls.length).toBe(
      labelCategoriesCalls + 1
    );
    expect(
      utils.getByText(
        '1 patients without a complete label were removed from the split'
      )
    ).toBeTruthy();
    expect(locationOf(utils)).toBe('/features/A1/setup/12/setup');
    // The Setup tab now shows the read-only summary
    expect(utils.getByText('Training patients: 3')).toBeTruthy();
    expect(utils.queryByTestId('datasplitting-stub')).toBeNull();
    // Selector: no more Draft badge for it
    const item = [
      ...utils.container.querySelectorAll('.collections-list a'),
    ].find((a) => a.textContent.includes('Draft one'));
    expect(item.querySelector('.badge')).toBeNull();
    expect(item.querySelector('[title="Locked"]')).toBeTruthy();
  });
});

describe('Features – create / copy / delete setups', () => {
  it('New setup: creates on the latest extraction and opens the draft on Setup', async () => {
    const created = {
      ...DRAFT,
      id: 30,
      name: 'Fresh',
      label_category_id: 4,
      created_at: '2026-03-10T10:00:00',
      updated_at: '2026-03-10T10:00:00',
    };
    Backend.createSetup.mockResolvedValue(created);
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);

    fireEvent.click(utils.getAllByText('New setup')[0]);
    await wait(() => expect(utils.getByLabelText('Setup name')).toBeTruthy());
    fireEvent.change(utils.getByLabelText('Setup name'), {
      target: { value: '  Fresh  ' },
    });
    fireEvent.change(utils.getByLabelText('Outcome'), {
      target: { value: '4' },
    });
    fireEvent.click(utils.getByText('Create setup'));

    await wait(() =>
      expect(Backend.createSetup).toHaveBeenCalledWith('tok', 7, 'Fresh', 4)
    );
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/30/setup')
    );
    const active = utils.container.querySelector(
      '.collections-list .list-group-item.active'
    );
    expect(active.textContent).toContain('Fresh');
    expect(active.textContent).toContain('Draft');
  });

  it('Copy setup: shows the copy summary and opens the draft', async () => {
    const copy = {
      ...DRAFT,
      id: 31,
      name: 'Locked one (copy)',
      copied_from_setup_id: 13,
      created_at: '2026-03-11T10:00:00',
      updated_at: '2026-03-11T10:00:00',
    };
    Backend.setupsByAlbum.mockResolvedValue([
      ...ALL_SETUPS,
      {
        ...LOCKED,
        id: 50,
        name: 'Old extraction setup',
        feature_extraction_id: 2,
      },
    ]);
    Backend.copySetup.mockResolvedValue({
      setup: copy,
      dropped_patients: 2,
      new_patients: 3,
      collections: [],
      dropped_features: 4,
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);

    fireEvent.click(utils.getAllByText('Copy setup…')[0]);
    await wait(() =>
      expect(Backend.setupsByAlbum).toHaveBeenCalledWith('tok', 'A1')
    );
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    // Unassigned is not offered; older extractions are
    const options = [
      ...utils.getByLabelText('Setup to copy').querySelectorAll('option'),
    ].map((o) => o.textContent);
    expect(options.some((o) => o.includes('Unassigned'))).toBe(false);
    const groups = [
      ...utils.getByLabelText('Setup to copy').querySelectorAll('optgroup'),
    ].map((g) => g.getAttribute('label'));
    expect(groups.some((g) => g.startsWith('Extraction #2'))).toBe(true);

    fireEvent.change(utils.getByLabelText('Setup to copy'), {
      target: { value: '50' },
    });
    fireEvent.click(utils.getByText('Copy its collections too'));
    fireEvent.click(utils.getByText('Copy setup'));

    await wait(() =>
      expect(Backend.copySetup).toHaveBeenCalledWith('tok', 50, 7, {
        name: '',
        includeCollections: true,
      })
    );
    await wait(() => expect(utils.getByText('Open the draft')).toBeTruthy());
    expect(utils.getByText(/2 patients of the copied split/)).toBeTruthy();
    expect(utils.getByText(/3 patients of this extraction/)).toBeTruthy();
    expect(utils.getByText(/4 collection features/)).toBeTruthy();

    fireEvent.click(utils.getByText('Open the draft'));
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/31/setup')
    );
    const active = utils.container.querySelector(
      '.collections-list .list-group-item.active'
    );
    expect(active.textContent).toContain('Locked one (copy)');
  });

  it('Copy setup: closing the result window still lists the created copy', async () => {
    const copy = {
      ...DRAFT,
      id: 32,
      name: 'Closed copy',
      created_at: '2026-03-12T10:00:00',
      updated_at: '2026-03-12T10:00:00',
    };
    Backend.setupsByAlbum.mockResolvedValue(ALL_SETUPS);
    Backend.copySetup.mockResolvedValue({
      setup: copy,
      dropped_patients: 0,
      new_patients: 0,
      collections: [],
      dropped_features: 0,
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);

    fireEvent.click(utils.getAllByText('Copy setup…')[0]);
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    fireEvent.change(utils.getByLabelText('Setup to copy'), {
      target: { value: '13' },
    });
    fireEvent.click(utils.getByText('Copy setup'));
    await wait(() => expect(utils.getByText('Open the draft')).toBeTruthy());

    // Close with the modal's × instead of "Open the draft"
    fireEvent.click(document.querySelector('.modal-header .close'));

    // The copy exists on the server: the selector must show it
    await wait(() => expect(utils.queryByText('Open the draft')).toBeNull());
    const selector = utils.container.querySelector('.collections-list');
    await wait(() => expect(selector.textContent).toContain('Closed copy'));
  });

  it('"New setup from this one" opens the copy window with the setup preselected', async () => {
    Backend.setupsByAlbum.mockResolvedValue(ALL_SETUPS);
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() =>
      expect(utils.getByText('New setup from this one')).toBeTruthy()
    );
    fireEvent.click(utils.getByText('New setup from this one'));
    await wait(() =>
      expect(utils.getByLabelText('Setup to copy')).toBeTruthy()
    );
    expect(utils.getByLabelText('Setup to copy').value).toBe('13');
  });

  it('deleting the current setup removes it and opens the next default setup', async () => {
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 1, models: 2 },
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());

    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText(/1 collections/)).toBeTruthy());
    expect(utils.getByText(/2 models/)).toBeTruthy();
    fireEvent.click(utils.getByText('Delete'));

    await wait(() =>
      expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 13)
    );
    // Default of the remaining = DRAFT (latest updated) → its Setup tab
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/12/setup')
    );
    expect(utils.queryByText('Locked one')).toBeNull();
  });

  it('deleting the only setup lands on the empty state', async () => {
    setupsResponse = [LOCKED];
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 1, models: 2 },
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText('Delete')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete'));

    await wait(() => expect(locationOf(utils)).toBe('/features/A1/setups'));
    await wait(() =>
      expect(utils.getByText(/No analysis setup yet/)).toBeTruthy()
    );
  });

  it('deleting the only setup of an outcome can delete the outcome too', async () => {
    setupsResponse = [LOCKED];
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 1, models: 2, outcome: true },
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() =>
      expect(
        utils.getByText(/Also delete the outcome "Recurrence"/)
      ).toBeTruthy()
    );
    // It has labels: not ticked by default
    const checkbox = document.body.querySelector('.modal input[type=checkbox]');
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    fireEvent.click(utils.getByText('Delete'));

    await wait(() =>
      expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 13, {
        deleteOutcome: true,
      })
    );
    await wait(() => expect(locationOf(utils)).toBe('/features/A1/setups'));
    // Gone from the New setup outcome list
    fireEvent.click(
      [...utils.container.querySelectorAll('button')].find(
        (b) => b.textContent.trim() === 'New setup'
      )
    );
    await wait(() =>
      expect(document.body.querySelector('#new-setup-outcome')).not.toBeNull()
    );
    const options = [
      ...document.body.querySelectorAll('#new-setup-outcome option'),
    ].map((o) => o.textContent);
    expect(options.some((o) => o.startsWith('Recurrence'))).toBe(false);
    expect(options.some((o) => o.startsWith('Survival thing'))).toBe(true);
  });

  it('a setup whose outcome another setup uses offers no outcome deletion', async () => {
    setupsResponse = [LOCKED, { ...DRAFT, label_category_id: 3 }];
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText('Delete')).toBeTruthy());

    expect(utils.queryByText(/Also delete the outcome/)).toBeNull();
  });

  it('an outcome kept by the backend is reported', async () => {
    setupsResponse = [LOCKED];
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 0, models: 0, outcome: false },
    });
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText('Delete')).toBeTruthy());
    fireEvent.click(document.body.querySelector('.modal input[type=checkbox]'));
    fireEvent.click(utils.getByText('Delete'));

    await wait(() =>
      expect(mockAlert.info).toHaveBeenCalledWith(
        expect.stringContaining('The outcome was kept')
      )
    );
  });

  it('a rejected delete is alerted and nothing moves', async () => {
    Backend.deleteSetup.mockRejectedValue(
      new Error('Analysis setup 13 not found')
    );
    const utils = renderAt('/features/A1/setup/13/setup');
    await waitForPage(utils);
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText('Delete')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Analysis setup 13 not found'
      )
    );
    expect(locationOf(utils)).toBe('/features/A1/setup/13/setup');
    expect(utils.getAllByText('Locked one').length).toBeGreaterThan(0);
  });

  it('the delete confirmation counts the collection saved in this session', async () => {
    // LOCKED starts with n_collections 1; a collection saved from Train adds one
    const utils = renderAt('/features/A1/setup/13/train');
    await waitForPage(utils);
    await wait(() => expect(mockProps.train).toBeTruthy());
    act(() => {
      mockProps.train.onCollectionSaved({
        collection: { id: 77, name: 'New one', feature_ids: [] },
      });
    });
    await wait(() =>
      expect(locationOf(utils)).toBe(
        '/features/A1/setup/13/collection/77/train'
      )
    );
    fireEvent.click(tabLink(utils.container, 'Outcome & Data Split'));
    await wait(() => expect(utils.getByText('Delete setup')).toBeTruthy());
    fireEvent.click(utils.getByText('Delete setup'));
    await wait(() => expect(utils.getByText(/collections and/)).toBeTruthy());
    expect(utils.getByText(/2 collections/)).toBeTruthy();
  });
});

describe('Features – pending selection and Train', () => {
  it('saving from Train opens the new collection Train tab with no pending state', async () => {
    const utils = renderAt('/features/A1/setup/13/visualize');
    await waitForPage(utils);
    await wait(() => expect(mockProps.visualisation).toBeTruthy());
    expect(mockProps.visualisation.setup.id).toBe(13);

    act(() => {
      mockProps.visualisation.setHasPendingChanges(true);
      mockProps.visualisation.setPendingFeatureIDs(['CT‑GTV‑f1']);
    });
    fireEvent.click(tabLink(utils.container, 'Model Training'));
    await wait(() => expect(mockProps.train).toBeTruthy());
    expect(mockProps.train.hasPendingChanges).toBe(true);
    expect(mockProps.train.pendingFeatureIDs).toEqual(['CT‑GTV‑f1']);

    act(() => {
      mockProps.train.onCollectionSaved({
        collection: { id: 77, name: 'From train', feature_ids: ['CT‑GTV‑f1'] },
      });
    });
    await wait(() =>
      expect(locationOf(utils)).toBe(
        '/features/A1/setup/13/collection/77/train'
      )
    );
    expect(mockProps.train.hasPendingChanges).toBe(false);
    expect(mockProps.train.pendingFeatureIDs).toBeNull();
  });

  it('switching setups clears the pending selection', async () => {
    const utils = renderAt('/features/A1/setup/13/visualize');
    await waitForPage(utils);
    await wait(() => expect(mockProps.visualisation).toBeTruthy());

    act(() => {
      mockProps.visualisation.setHasPendingChanges(true);
      mockProps.visualisation.setPendingFeatureIDs(['CT‑GTV‑f1']);
    });
    await wait(() =>
      expect(
        tabLink(utils.container, 'Feature Selection').textContent
      ).toContain('*')
    );

    fireEvent.click(utils.getByText('Locked full'));
    await wait(() =>
      expect(locationOf(utils)).toBe('/features/A1/setup/14/overview')
    );
    await wait(() =>
      expect(
        tabLink(utils.container, 'Feature Selection').textContent
      ).not.toContain('*')
    );
    fireEvent.click(tabLink(utils.container, 'Model Training'));
    await wait(() => expect(mockProps.train.setup.id).toBe(14));
    expect(mockProps.train.hasPendingChanges).toBe(false);
    expect(mockProps.train.pendingFeatureIDs).toBeNull();
  });

  it('Model Evaluation gets only the setup models (fetched with setup_id)', async () => {
    const models = [
      {
        id: 1,
        setup_id: 13,
        feature_collection_id: null,
        created_at: '2026-03-04T11:00:00',
      },
      {
        id: 2,
        setup_id: 13,
        feature_collection_id: 40,
        created_at: '2026-03-04T12:00:00',
      },
    ];
    Backend.models.mockResolvedValue(models);
    const utils = renderAt('/features/A1/setup/13/models');
    await waitForPage(utils);
    await wait(() => expect(mockProps.modelOverview).toBeTruthy());
    await wait(() =>
      expect(mockProps.modelOverview.initialModels.map((m) => m.id)).toEqual([
        2, 1,
      ])
    );
    expect(mockProps.modelOverview.setup.id).toBe(13);
    for (const call of Backend.models.mock.calls)
      expect(call).toEqual(['tok', 'A1', '13']);
  });

  it('Train (All features) only gets the setup models without a collection', async () => {
    Backend.models.mockResolvedValue([
      { id: 1, feature_collection_id: null, created_at: '2026-03-04T11:00:00' },
      { id: 2, feature_collection_id: 40, created_at: '2026-03-04T12:00:00' },
    ]);
    const utils = renderAt('/features/A1/setup/13/train');
    await waitForPage(utils);
    await wait(() =>
      expect(
        mockProps.train && mockProps.train.models.map((m) => m.id)
      ).toEqual([1])
    );
  });
});

describe('Features – unsaved selection in a collection survives tab switches', () => {
  it('switching to Train keeps the same collection (no refetch, no reset of the selection)', async () => {
    const saved = {
      collection: { id: 41, name: 'fdr', feature_ids: ['CT‑GTV‑a'] },
    };
    Backend.collectionsByExtraction.mockResolvedValue([saved]);
    Backend.collectionDetails.mockResolvedValue(saved);
    const utils = renderAt('/features/A1/setup/13/collection/41/visualize');
    await waitForPage(utils);
    await wait(() =>
      expect(mockProps.visualisation?.collectionInfos).toBeTruthy()
    );
    const before = mockProps.visualisation.collectionInfos;
    const fetches = Backend.collectionDetails.mock.calls.length;

    // The selection is changed, then Model Training is opened
    act(() => {
      mockProps.visualisation.setHasPendingChanges(true);
      mockProps.visualisation.setPendingFeatureIDs(['CT‑GTV‑b']);
    });
    fireEvent.click(tabLink(utils.container, 'Model Training'));
    await wait(() =>
      expect(locationOf(utils)).toBe(
        '/features/A1/setup/13/collection/41/train'
      )
    );
    await wait(() => expect(mockProps.train).toBeTruthy());
    // Let any refetch settle
    await act(() => new Promise((r) => setTimeout(r, 50)));

    expect(mockProps.train.hasPendingChanges).toBe(true);
    expect(mockProps.train.pendingFeatureIDs).toEqual(['CT‑GTV‑b']);
    expect(Backend.collectionDetails.mock.calls.length).toBe(fetches);
    // Visualisation (kept mounted) still has the very same collection object,
    // so it doesn't re-apply the saved features over the unsaved selection
    expect(mockProps.visualisation.collectionInfos).toBe(before);
  });
});
