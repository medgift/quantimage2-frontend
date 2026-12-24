// Number of features trained with "All features" (#44): Features gives it to
// Train, which compares it with the CoxPH limit.
import React from 'react';
import { render, wait } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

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
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn(), react: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({
    keycloak: { token: 'tok', idTokenParsed: { email: 'someone@x.ch' } },
    initialized: true,
  }),
}));

// Props of the stubbed Train (latest render)
let mockTrainProps = null;
jest.mock('./Train', () => ({
  __esModule: true,
  ...jest.requireActual('./Train'),
  default: (props) => {
    mockTrainProps = props;
    return null;
  },
}));
jest.mock('./Visualisation', () => ({
  __esModule: true,
  FEATURE_ID_SEPARATOR: '‑',
  default: () => null,
}));

const PATIENT_IDS = ['P1', 'P2', 'P3', 'P4'];
const SETUP = {
  id: 13,
  name: 'Locked one',
  kind: 'standard',
  mixed_splits: false,
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Overall survival',
  label_type: 'Survival',
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['P1', 'P2', 'P3'],
  test_patients: ['P4'],
  created_at: '2026-03-03T10:00:00',
  updated_at: '2026-03-04T10:00:00',
  locked_at: '2026-03-04T10:00:00',
  n_collections: 0,
  n_models: 0,
};

// 3 distinct features in 4 rows
const FEATURES_CHART = [
  { FeatureID: 'CT‑GTV‑f1', P1: 1 },
  { FeatureID: 'CT‑GTV‑f2', P1: 2 },
  { FeatureID: 'PT‑GTV‑f1', P1: 3 },
  { FeatureID: 'CT‑GTV‑f1', P1: 1 },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockTrainProps = null;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  Kheops.album.mockResolvedValue({ album_id: 'A1', name: 'Album 1' });
  Backend.extractions.mockResolvedValue({
    id: 7,
    modalities: ['CT', 'PT'],
    rois: ['GTV'],
    created_at: '2026-01-01T10:00:00',
  });
  Backend.setupsByExtraction.mockResolvedValue([SETUP]);
  Backend.collectionsByExtraction.mockResolvedValue([]);
  Backend.labelCategories.mockResolvedValue([
    {
      id: 3,
      name: 'Overall survival',
      label_type: 'Survival',
      locked_at: '2026-03-02T10:00:00',
      labels: PATIENT_IDS.map((p, i) => ({
        patient_id: p,
        label_content: { Time: `${100 + i}`, Event: `${i % 2}` },
      })),
    },
  ]);
  Backend.extractionFeatureDetails.mockImplementation(() =>
    Promise.resolve({
      featuresTabular: PATIENT_IDS.map((p) => ({
        PatientID: p,
        Modality: 'CT',
        ROI: 'GTV',
        f1: 1,
      })),
      featuresChart: FEATURES_CHART.map((row) => ({ ...row })),
    })
  );
  Backend.listClinicalFeatureFiles.mockResolvedValue([]);
  Backend.loadClinicalFeatures.mockResolvedValue({});
  Backend.models.mockResolvedValue([]);
});

afterEach(() => {
  console.error.mockRestore();
});

const renderTrainTab = () =>
  render(
    <MemoryRouter initialEntries={['/features/A1/setup/13/train']}>
      <Routes>
        <Route
          path="/features/:albumID/setup/:setupID/:tab"
          element={<Features />}
        />
      </Routes>
    </MemoryRouter>
  );

describe('Features – number of features given to Train', () => {
  it.each([
    ['no clinical features', [], 3],
    [
      'clinical features, one name in two CSVs',
      [
        { id: 1, name: 'Age', clinical_feature_file_id: 3 },
        { id: 2, name: 'Sex', clinical_feature_file_id: 3 },
        { id: 3, name: 'Age', clinical_feature_file_id: 4 },
      ],
      5,
    ],
  ])(
    'counts distinct radiomics and clinical features: %s',
    async (_, definitions, expected) => {
      Backend.loadClinicalFeatureDefinitions.mockResolvedValue(definitions);
      renderTrainTab();

      await wait(() => expect(mockTrainProps).not.toBeNull());
      await wait(() => expect(mockTrainProps.nAllFeatures).toBe(expected));
    }
  );

  it('counts the radiomics features alone, as a minimum, when the clinical features fail to load', async () => {
    Backend.loadClinicalFeatureDefinitions.mockRejectedValue(
      new Error('Server down')
    );
    renderTrainTab();

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        expect.stringContaining('Server down')
      )
    );
    await wait(() => expect(mockTrainProps).not.toBeNull());
    await wait(() => expect(mockTrainProps.nAllFeatures).toBe(3));
  });
});
