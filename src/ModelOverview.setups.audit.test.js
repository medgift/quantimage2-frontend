// Audit tests of ModelOverview split warnings and setup scoping (#42).
// Mocks mirror ModelOverview.setups.test.js (only external boundaries + plots).
import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import Backend from './services/backend';
import ModelOverview from './ModelOverview';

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
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn(), react: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));

// The plots are covered elsewhere; the Bootstrap stub reports the server's
// split warning like the real component does after compare-data
let mockServerWarning = null;
jest.mock('./components/InteractivePredictionsPlot', () => () => null);
jest.mock('./components/ROCCurveComponent', () => () => null);
jest.mock('./components/BootstrapHistogram', () => {
  const { useEffect } = require('react');
  return ({ modelsData, onSplitWarning }) => {
    useEffect(() => {
      if (mockServerWarning && onSplitWarning)
        onSplitWarning(
          modelsData.map((m) => m.model_id),
          mockServerWarning
        );
    }, [modelsData, onSplitWarning]);
    return null;
  };
});

const ALBUM = { album_id: 'A1', name: 'Album' };

const SETUP = {
  id: 7,
  name: 'Legacy 1',
  kind: 'legacy',
  mixed_splits: true,
  feature_extraction_id: 11,
  data_splitting_type: 'traintest',
  training_patients: ['P1', 'P2'],
  test_patients: ['P3'],
};

const model = (id, fields) => ({
  id,
  created_at: '2026-01-01T10:00:00',
  label_category: 'Outcome',
  best_algorithm: 'logistic',
  best_data_normalization: 'standardization',
  feature_names: ['f1'],
  training_validation: 'Repeated Stratified K-Fold',
  test_validation: 'Bootstrap',
  training_metrics: {},
  test_metrics: null,
  test_bootstrap_values: null,
  type: 'Classification',
  feature_collection_id: null,
  setup_id: SETUP.id,
  data_splitting_type: 'traintest',
  training_patient_ids: ['P2', 'P1'],
  test_patient_ids: ['P3'],
  ...fields,
});

const LEGACY_SETUP = SETUP;
const OTHER_SETUP = {
  ...SETUP,
  id: 8,
  name: 'Locked 2',
  kind: 'standard',
  mixed_splits: false,
};

function Overview({ setup, models }) {
  return (
    <ModelOverview
      albums={[ALBUM]}
      showBackButton={false}
      initialModels={models}
      setup={setup}
    />
  );
}

function renderOverview(setup, models) {
  const ui = (s, m) => (
    <MemoryRouter initialEntries={['/features/A1']}>
      <Routes>
        <Route
          path="/features/:albumID"
          element={<Overview setup={s} models={m} />}
        />
      </Routes>
    </MemoryRouter>
  );
  const utils = render(ui(setup, models));
  return { ...utils, rerenderWith: (s, m) => utils.rerender(ui(s, m)) };
}

const rowOf = (container, id) =>
  [...container.querySelectorAll('tr.model-row')].find((tr) =>
    new RegExp(`(^|\\D)${id}$`).test(tr.children[2].textContent)
  );
const checkModel = (container, id) =>
  fireEvent.click(rowOf(container, id).querySelector('input[type="checkbox"]'));
const rows = (container) => container.querySelectorAll('tr.model-row');

beforeEach(() => {
  jest.clearAllMocks();
  mockServerWarning = null;
  Backend.collectionsByExtraction.mockResolvedValue([]);
});

describe('ModelOverview split warning (audit)', () => {
  it('no warning for full-dataset models, whatever their patient lists', async () => {
    const setup = {
      ...LEGACY_SETUP,
      data_splitting_type: 'fulldataset',
      training_patients: ['P1', 'P2', 'P3'],
      test_patients: null,
    };
    const models = [
      model(1, {
        data_splitting_type: 'fulldataset',
        training_patient_ids: ['P1', 'P2', 'P3'],
        test_patient_ids: null,
      }),
      model(2, {
        data_splitting_type: 'fulldataset',
        training_patient_ids: ['P1'],
        test_patient_ids: null,
      }),
    ];
    const { container, queryByTestId } = renderOverview(setup, models);
    await wait(() => expect(rows(container)).toHaveLength(2));
    checkModel(container, 1);
    checkModel(container, 2);
    await wait(() => {});
    expect(queryByTestId('split-warning')).toBeNull();
  });

  it('no warning when the patient lists only differ in order', async () => {
    const models = [
      model(1, {
        training_patient_ids: ['P1', 'P2'],
        test_patient_ids: ['P3'],
      }),
      model(2, {
        training_patient_ids: ['P2', 'P1'],
        test_patient_ids: ['P3'],
      }),
    ];
    const { container, queryByTestId } = renderOverview(LEGACY_SETUP, models);
    await wait(() => expect(rows(container)).toHaveLength(2));
    checkModel(container, 1);
    checkModel(container, 2);
    await wait(() => {});
    expect(queryByTestId('split-warning')).toBeNull();
  });

  it('no warning for a single selected model on another split', async () => {
    const models = [
      model(1),
      model(2, {
        training_patient_ids: ['P1'],
        test_patient_ids: ['P2', 'P3'],
      }),
    ];
    const { container, queryByTestId } = renderOverview(LEGACY_SETUP, models);
    await wait(() => expect(rows(container)).toHaveLength(2));
    checkModel(container, 2);
    await wait(() => {});
    expect(queryByTestId('split-warning')).toBeNull();
  });

  it('swapped train/test lists are a different split', async () => {
    const models = [
      model(1, {
        training_patient_ids: ['P1', 'P2'],
        test_patient_ids: ['P3'],
      }),
      model(2, {
        training_patient_ids: ['P3'],
        test_patient_ids: ['P1', 'P2'],
      }),
    ];
    const { container, getByTestId } = renderOverview(LEGACY_SETUP, models);
    await wait(() => expect(rows(container)).toHaveLength(2));
    checkModel(container, 1);
    checkModel(container, 2);
    await wait(() =>
      expect(getByTestId('split-warning').textContent).toMatch(/Model 2 /)
    );
    expect(getByTestId('split-warning').textContent).not.toMatch(/Model 1 /);
  });

  it('names every selected model when none matches the setup split', async () => {
    const models = [
      model(1, { training_patient_ids: ['P1'], test_patient_ids: ['P3'] }),
      model(2, { training_patient_ids: ['P2'], test_patient_ids: ['P3'] }),
    ];
    const { container, getByTestId } = renderOverview(LEGACY_SETUP, models);
    await wait(() => expect(rows(container)).toHaveLength(2));
    checkModel(container, 1);
    checkModel(container, 2);
    await wait(() =>
      expect(getByTestId('split-warning').textContent).toMatch(/Model 1 /)
    );
    expect(getByTestId('split-warning').textContent).toMatch(/Model 2 /);
  });

  it('opening another setup drops the selection and the warning', async () => {
    const models = [
      model(1),
      model(2, {
        training_patient_ids: ['P1'],
        test_patient_ids: ['P2', 'P3'],
      }),
    ];
    const utils = renderOverview(LEGACY_SETUP, models);
    await wait(() => expect(rows(utils.container)).toHaveLength(2));
    checkModel(utils.container, 1);
    checkModel(utils.container, 2);
    await wait(() => expect(utils.getByTestId('split-warning')).toBeTruthy());

    const otherModels = [
      model(10, { setup_id: 8 }),
      model(11, { setup_id: 8 }),
    ];
    utils.rerenderWith(OTHER_SETUP, otherModels);
    await wait(() => expect(rows(utils.container)).toHaveLength(2));
    expect(utils.queryByTestId('split-warning')).toBeNull();
    const checked = utils.container.querySelectorAll(
      'tr.model-row input[type="checkbox"]:checked'
    );
    expect(checked).toHaveLength(0);
    await wait(() =>
      expect(Backend.collectionsByExtraction).toHaveBeenLastCalledWith(
        'tok',
        11,
        8
      )
    );
  });

  it('a failed collections fetch is alerted', async () => {
    Backend.collectionsByExtraction.mockRejectedValue(
      new Error('Analysis setup not found')
    );
    renderOverview(LEGACY_SETUP, [model(1)]);
    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        expect.stringContaining('Analysis setup not found')
      )
    );
  });
});
