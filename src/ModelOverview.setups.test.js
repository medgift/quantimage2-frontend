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

const MODELS = [
  model(3, { feature_collection_id: 5 }),
  model(2, { training_patient_ids: ['P1'], test_patient_ids: ['P2', 'P3'] }),
  model(1),
];

const renderOverview = (models = MODELS) =>
  render(
    <MemoryRouter initialEntries={['/features/A1']}>
      <Routes>
        <Route
          path="/features/:albumID"
          element={
            <ModelOverview
              albums={[ALBUM]}
              showBackButton={false}
              initialModels={models}
              setup={SETUP}
            />
          }
        />
      </Routes>
    </MemoryRouter>
  );

// Cells: checkbox, expand icon, Model ID (may start with a Latest/Best badge)
const checkModel = (container, id) => {
  const row = [...container.querySelectorAll('tr.model-row')].find((tr) =>
    new RegExp(`(^|\\D)${id}$`).test(tr.children[2].textContent)
  );
  fireEvent.click(row.querySelector('input[type="checkbox"]'));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockServerWarning = null;
  Backend.collectionsByExtraction.mockResolvedValue([
    { collection: { id: 5, name: 'Shape only' } },
  ]);
});

describe('ModelOverview in an analysis setup', () => {
  it('lists the setup models and fetches only its collections', async () => {
    const { container, getAllByText } = renderOverview();

    await wait(() =>
      expect(Backend.collectionsByExtraction).toHaveBeenCalledWith('tok', 11, 7)
    );
    expect(Backend.models).not.toHaveBeenCalled();
    expect(container.querySelectorAll('tr.model-row')).toHaveLength(3);
    await wait(() => expect(getAllByText('Shape only')).toHaveLength(1));
    expect(getAllByText('All features')).toHaveLength(2);
  });

  it('warns when selected models were trained on different splits', async () => {
    const { container, queryByTestId, getByTestId } = renderOverview();
    await wait(() => expect(getAllRows(container)).toHaveLength(3));

    checkModel(container, 1);
    checkModel(container, 3);
    expect(queryByTestId('split-warning')).toBeNull();

    checkModel(container, 2);
    await wait(() =>
      expect(getByTestId('split-warning').textContent).toMatch(
        /Model 2 \(All features\)/
      )
    );
    expect(getByTestId('split-warning').textContent).not.toMatch(/Model 1 /);
    expect(getByTestId('split-warning').textContent).not.toMatch(/Model 3 /);
  });

  it('prefers the server list of compare-data when it covers the selection', async () => {
    mockServerWarning = [3];
    Backend.plotTestPredictions.mockResolvedValue([
      { model_id: 2, model_type: 'classification' },
      { model_id: 3, model_type: 'classification' },
    ]);
    const { container, getByTestId, getByText } = renderOverview();
    await wait(() => expect(getAllRows(container)).toHaveLength(3));

    checkModel(container, 3);
    checkModel(container, 2);
    await wait(() =>
      expect(getByTestId('split-warning').textContent).toMatch(/Model 2 /)
    );

    fireEvent.click(getByText('Show Performance Plots'));
    await wait(() =>
      expect(getByTestId('split-warning').textContent).toMatch(
        /Model 3 \(Shape only\)/
      )
    );
    expect(getByTestId('split-warning').textContent).not.toMatch(/Model 2 /);
  });

  it('shows backend errors of the plot calls with the alert', async () => {
    Backend.plotTestPredictions.mockRejectedValue(
      Object.assign(new Error('Models belong to different analysis setups'), {
        status: 400,
      })
    );
    const { container, getByText } = renderOverview();
    await wait(() => expect(getAllRows(container)).toHaveLength(3));

    checkModel(container, 1);
    fireEvent.click(getByText('Show Performance Plots'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        expect.stringMatching(/Models belong to different analysis setups/)
      )
    );
  });
});

function getAllRows(container) {
  return container.querySelectorAll('tr.model-row');
}
