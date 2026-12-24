import React from 'react';
import { render, fireEvent, wait, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Backend from './services/backend';
import Kheops from './services/kheops';
import SocketContext from './context/SocketContext';
import Train from './Train';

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
  default: { studies: jest.fn() },
}));
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const STUDIES = [{ study: 'S1' }];
const ALBUM = { album_id: 'alb1', name: 'Album 1' };
const PATIENTS = {
  training: ['P1', 'P2', 'P3', 'P4'],
  test: ['P5', 'P6'],
};
const OUTCOMES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((p, i) => ({
  patient_id: p,
  label_content: { Outcome: `${i % 2}` },
}));
const LABEL_CATEGORY = {
  id: 3,
  name: 'Recurrence',
  label_type: 'Classification',
  labels: OUTCOMES,
};
const SETUP = {
  id: 12,
  created_at: '2026-03-01T10:00:00',
  updated_at: '2026-03-01T10:00:00',
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  label_type: 'Classification',
  name: 'Setup Alpha',
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: PATIENTS.training,
  test_patients: PATIENTS.test,
  locked_at: '2026-03-02T10:00:00',
  n_collections: 1,
  n_models: 1,
};
const MODEL = {
  id: 100,
  name: 'Model 100',
  setup_id: 12,
  label_category: 'Recurrence',
  label_category_id: 3,
  data_splitting_type: 'traintest',
  training_patient_ids: PATIENTS.training,
  test_patient_ids: PATIENTS.test,
  type: 'Classification',
};
const COLLECTION_INFOS = {
  collection: { id: 5, name: 'Saved collection' },
};
const PENDING_IDS = ['CT‑GTV‑original_firstorder_Mean', '3::Age'];

const socket = { on: jest.fn(), off: jest.fn() };

function renderTrain(props = {}) {
  const callbacks = {
    setModels: jest.fn(),
    onNavigateToModels: jest.fn(),
    onCollectionSaved: jest.fn(),
  };
  const utils = render(
    <MemoryRouter>
      <SocketContext.Provider value={socket}>
        <Train
          album={ALBUM}
          albumExtraction={{ id: 7 }}
          collectionInfos={null}
          metadataColumns={{ Modality: ['CT'], ROI: ['GTV'] }}
          featureExtractionID={7}
          dataPoints={['P1', 'P2', 'P3', 'P4', 'P5', 'P6']}
          unlabelledPatients={[]}
          outcomes={OUTCOMES}
          selectedLabelCategory={LABEL_CATEGORY}
          labelCategories={[LABEL_CATEGORY]}
          models={[]}
          dataSplittingType="traintest"
          trainTestSplitType="automatic"
          patients={PATIENTS}
          setup={SETUP}
          hasPendingChanges={false}
          pendingFeatureIDs={null}
          {...callbacks}
          {...props}
        />
      </SocketContext.Provider>
    </MemoryRouter>
  );
  return { ...utils, ...callbacks };
}

function buttons() {
  return [...document.body.querySelectorAll('button')];
}

function trainButton() {
  return buttons().find((b) =>
    /^Train( & Test)? Model$/.test(b.textContent.trim())
  );
}

function buttonByText(text) {
  return buttons().find((b) => b.textContent.trim() === text);
}

const INTERCEPT_TEXT =
  'Your feature selection is not saved. Save it as a new collection to train on it.';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Object.values(mockAlert).forEach((fn) => fn.mockClear());
  Kheops.studies.mockReset();
  Kheops.studies.mockResolvedValue(STUDIES);
  Backend.trainModel.mockReset();
  Backend.trainModel.mockResolvedValue({
    'training-id': 'tr1',
    'n-steps': 10,
  });
  Backend.saveCollectionNew.mockReset();
  socket.on.mockClear();
  socket.off.mockClear();
});

afterEach(() => {
  console.log.mockRestore();
});

describe('Train single view', () => {
  it('shows the training form with the Train button when no model exists', () => {
    renderTrain({ models: [] });

    expect(trainButton()).toBeDefined();
  });

  it('shows the form and the models list together, without the old toggle buttons', () => {
    const { container } = renderTrain({ models: [MODEL] });

    expect(trainButton()).toBeDefined();
    expect(container.textContent).toMatch(/Model Training Queue/);
    expect(
      buttons().find((b) => /^Train a new/.test(b.textContent.trim()))
    ).toBeUndefined();
    expect(container.textContent).not.toMatch(/Back to existing models/);
  });

  it('shows the setup name and outcome in the header', () => {
    const { container } = renderTrain({ models: [MODEL] });

    expect(container.textContent).toMatch('Setup Alpha');
    expect(container.textContent).toMatch('Recurrence');
  });
});

describe('Train without pending changes', () => {
  it('trains on the setup with All features (no collection)', async () => {
    renderTrain();

    fireEvent.click(trainButton());

    await wait(() => expect(Backend.trainModel).toHaveBeenCalledTimes(1));
    expect(Backend.trainModel).toHaveBeenCalledWith(
      'tok',
      7,
      null,
      12,
      STUDIES,
      ALBUM,
      ['CT'],
      ['GTV']
    );
    expect(document.body.textContent).not.toMatch(INTERCEPT_TEXT);
  });

  it('trains on the setup with the current collection', async () => {
    renderTrain({ collectionInfos: COLLECTION_INFOS });

    fireEvent.click(trainButton());

    await wait(() => expect(Backend.trainModel).toHaveBeenCalledTimes(1));
    expect(Backend.trainModel).toHaveBeenCalledWith(
      'tok',
      7,
      5,
      12,
      STUDIES,
      ALBUM,
      ['CT'],
      ['GTV']
    );
  });

  it('shows no unsaved-selection warning', () => {
    renderTrain({ collectionInfos: COLLECTION_INFOS });

    expect(buttonByText('Save selection as new collection')).toBeUndefined();
  });

  it('shows the training error returned by the backend (regression)', async () => {
    Backend.trainModel.mockRejectedValue(new Error('Setup is not locked'));
    const { container } = renderTrain();

    fireEvent.click(trainButton());

    await wait(() =>
      expect(container.textContent).toMatch('Setup is not locked')
    );
  });
});

describe('Train with unsaved feature selection', () => {
  it('warns that the saved collection will be used and offers to save the selection', () => {
    const { container } = renderTrain({
      collectionInfos: COLLECTION_INFOS,
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    expect(buttonByText('Save selection as new collection')).toBeDefined();
    expect(container.textContent).toMatch('Saved collection');
  });

  it('names "All features" when there is no saved collection', () => {
    const { container } = renderTrain({
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    expect(buttonByText('Save selection as new collection')).toBeDefined();
    expect(container.textContent).toMatch('All features');
  });

  it('opens the save-collection window from the warning button', async () => {
    renderTrain({
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    expect(buttonByText('Save selection as new collection')).toBeDefined();
    fireEvent.click(buttonByText('Save selection as new collection'));

    await wait(() => expect(buttonByText('Save Collection')).toBeDefined());
  });

  it('clicking Train opens the save window instead of training', async () => {
    renderTrain({
      collectionInfos: COLLECTION_INFOS,
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    fireEvent.click(trainButton());

    await wait(() => expect(document.body.textContent).toMatch(INTERCEPT_TEXT));
    expect(buttonByText('Save Collection')).toBeDefined();
    expect(buttonByText("Train on 'Saved collection' instead")).toBeDefined();
    // Let any pending async work settle before checking nothing was trained
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(Backend.trainModel).not.toHaveBeenCalled();
  });

  it('"Train on … instead" trains on the saved collection in the setup', async () => {
    renderTrain({
      collectionInfos: COLLECTION_INFOS,
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    fireEvent.click(trainButton());
    await wait(() =>
      expect(buttonByText("Train on 'Saved collection' instead")).toBeDefined()
    );
    fireEvent.click(buttonByText("Train on 'Saved collection' instead"));

    await wait(() => expect(Backend.trainModel).toHaveBeenCalledTimes(1));
    expect(Backend.trainModel).toHaveBeenCalledWith(
      'tok',
      7,
      5,
      12,
      STUDIES,
      ALBUM,
      ['CT'],
      ['GTV']
    );
    expect(Backend.saveCollectionNew).not.toHaveBeenCalled();
  });

  it('"Train on \'All features\' instead" trains without a collection', async () => {
    renderTrain({
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    fireEvent.click(trainButton());
    await wait(() =>
      expect(buttonByText("Train on 'All features' instead")).toBeDefined()
    );
    fireEvent.click(buttonByText("Train on 'All features' instead"));

    await wait(() => expect(Backend.trainModel).toHaveBeenCalledTimes(1));
    expect(Backend.trainModel.mock.calls[0][2]).toBeNull();
    expect(Backend.trainModel.mock.calls[0][3]).toBe(12);
  });

  it('saving from the window creates the collection in the setup and does not train', async () => {
    const saved = { collection: { id: 51, name: 'New selection' } };
    Backend.saveCollectionNew.mockResolvedValue(saved);
    const { onCollectionSaved } = renderTrain({
      collectionInfos: COLLECTION_INFOS,
      hasPendingChanges: true,
      pendingFeatureIDs: PENDING_IDS,
    });

    fireEvent.click(trainButton());
    await wait(() => expect(buttonByText('Save Collection')).toBeDefined());

    const input = document.body.querySelector(
      'input[type="text"], input:not([type])'
    );
    expect(input).not.toBeNull();
    fireEvent.change(input, { target: { value: 'New selection' } });
    fireEvent.click(buttonByText('Save Collection'));

    await wait(() => expect(onCollectionSaved).toHaveBeenCalledTimes(1));
    expect(Backend.saveCollectionNew).toHaveBeenCalledWith(
      'tok',
      7,
      12,
      'New selection',
      PENDING_IDS
    );
    expect(onCollectionSaved).toHaveBeenCalledWith(saved);
    expect(Backend.trainModel).not.toHaveBeenCalled();
  });
});
