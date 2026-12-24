// Test audit of #44: what Features gives Train while the collection in the URL
// is still loading.
import React from 'react';
import { render, wait, act } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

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

// Props of every render of the stubbed Train
let mockTrainRenders = [];
jest.mock('./Train', () => ({
  __esModule: true,
  ...jest.requireActual('./Train'),
  default: (props) => {
    mockTrainRenders.push(props);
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
  name: 'First',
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
  n_collections: 1,
  n_models: 0,
};
const collection = (id, setupID) => ({
  collection: {
    id,
    name: `Saved ${id}`,
    setup_id: setupID,
    feature_ids: ['CT‑GTV‑f1'],
  },
  features: ['f1'],
  modalities: ['CT'],
  rois: ['GTV'],
});
const COLLECTIONS = { 5: collection(5, 13), 6: collection(6, 14) };

beforeEach(() => {
  mockTrainRenders = [];
  jest.spyOn(console, 'error').mockImplementation(() => {});
  Kheops.album.mockResolvedValue({ album_id: 'A1', name: 'Album 1' });
  Backend.extractions.mockResolvedValue({
    id: 7,
    modalities: ['CT'],
    rois: ['GTV'],
    created_at: '2026-01-01T10:00:00',
  });
  Backend.setupsByExtraction.mockResolvedValue([
    SETUP,
    { ...SETUP, id: 14, name: 'Second' },
  ]);
  Backend.collectionDetails.mockImplementation((token, id) =>
    Promise.resolve(COLLECTIONS[id])
  );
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
        f2: 2,
      })),
      featuresChart: [
        { FeatureID: 'CT‑GTV‑f1', P1: 1 },
        { FeatureID: 'CT‑GTV‑f2', P1: 2 },
      ],
    })
  );
  Backend.listClinicalFeatureFiles.mockResolvedValue([]);
  Backend.loadClinicalFeatures.mockResolvedValue({});
  Backend.loadClinicalFeatureDefinitions.mockResolvedValue([]);
  Backend.models.mockResolvedValue([]);
});

afterEach(() => {
  console.error.mockRestore();
});

it('does not give Train the All features count while the collection of another setup loads', async () => {
  let resolveSecond;
  Backend.collectionsByExtraction.mockImplementation((token, id, setupID) =>
    +setupID === 13
      ? Promise.resolve([COLLECTIONS[5]])
      : new Promise((resolve) => {
          resolveSecond = () => resolve([COLLECTIONS[6]]);
        })
  );
  const router = createMemoryRouter(
    [
      {
        path: '/features/:albumID/setup/:setupID/collection/:collectionID/:tab',
        element: <Features />,
      },
    ],
    { initialEntries: ['/features/A1/setup/13/collection/5/train'] }
  );
  render(<RouterProvider router={router} />);
  const latest = () => mockTrainRenders[mockTrainRenders.length - 1];
  await wait(() => expect(latest()?.collectionInfos).toEqual(COLLECTIONS[5]));

  // E.g. browser Back to a collection of another setup: Train is shown again
  // before the collection is known, with everything else loaded
  mockTrainRenders = [];
  await act(async () => {
    await router.navigate('/features/A1/setup/14/collection/6/train');
  });
  await wait(() => {
    expect(latest()?.setup.id).toBe(14);
    expect(latest().collectionInfos).toBeNull();
  });

  // Over 500, that count would mark CoxPH as not trained for a small collection
  expect(latest().nAllFeatures).toBeNull();

  await act(async () => resolveSecond());
  await wait(() => expect(latest().collectionInfos).toEqual(COLLECTIONS[6]));
});
