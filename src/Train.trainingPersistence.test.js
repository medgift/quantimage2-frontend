import React from 'react';
import { render, fireEvent, wait, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Backend from './services/backend';
import Kheops from './services/kheops';
import SocketContext from './context/SocketContext';
import Train from './Train';

import { TrainingProvider } from './context/TrainingContext';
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

// A socket that keeps its handlers so tests can emit training updates
function makeSocket() {
  const handlers = {};
  return {
    on: jest.fn((event, handler) => {
      handlers[event] = [...(handlers[event] || []), handler];
    }),
    off: jest.fn((event, handler) => {
      handlers[event] = (handlers[event] || []).filter((h) => h !== handler);
    }),
    emit(event, body) {
      act(() => {
        (handlers[event] || []).forEach((h) => h(body));
      });
    },
    listeners: (event) => (handlers[event] || []).length,
  };
}

// The Train tab inside the app-level provider; `showTrain` mimics leaving
// the tab (Train unmounts) and coming back
function Harness({ socket, showTrain, setModels, models = [] }) {
  return (
    <MemoryRouter>
      <SocketContext.Provider value={socket}>
        <TrainingProvider>
          {showTrain && (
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
              models={models}
              setModels={setModels}
              dataSplittingType="traintest"
              patients={PATIENTS}
              setup={SETUP}
              hasPendingChanges={false}
              pendingFeatureIDs={null}
              onNavigateToModels={jest.fn()}
              onCollectionSaved={jest.fn()}
            />
          )}
        </TrainingProvider>
      </SocketContext.Provider>
    </MemoryRouter>
  );
}

const STATUS = 'training-status';

// The Train button (its text changes while training)
function trainButton() {
  return [...document.body.querySelectorAll('button')].find(
    (b) =>
      b.closest('.modal') === null &&
      /^(Train & Test Model|Train Model|Training|Testing|Saving)/.test(
        b.textContent.trim()
      )
  );
}

async function startTraining() {
  fireEvent.click(trainButton());
  await wait(() => expect(Backend.trainModel).toHaveBeenCalledTimes(1));
  await wait(() => expect(trainButton().disabled).toBe(true));
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Kheops.studies.mockReset();
  Kheops.studies.mockResolvedValue(STUDIES);
  Backend.trainModel.mockReset();
  Backend.trainModel.mockResolvedValue({
    'training-id': 'train_7_s12',
    'n-steps': 10,
  });
});

afterEach(() => {
  console.log.mockRestore();
});

describe('a training survives leaving the Train tab', () => {
  it('shows the running training again and blocks a second one after coming back', async () => {
    const socket = makeSocket();
    const setModels = jest.fn();
    const utils = render(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );
    await startTraining();

    // Leave the tab, progress arrives meanwhile, come back
    utils.rerender(
      <Harness socket={socket} showTrain={false} setModels={setModels} />
    );
    socket.emit(STATUS, {
      'training-id': 'train_7_s12',
      phase: 'testing',
      current: 5,
      total: 10,
    });
    utils.rerender(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );

    const button = trainButton();
    expect(button.disabled).toBe(true);
    // The progress is shown once, below the button
    expect(button.textContent.trim()).toBe('Train & Test Model');
    expect(document.body.textContent).toMatch(/Testing model \(50%\)/);
    expect(document.body.textContent).not.toMatch(/Testing Model/);
    fireEvent.click(button);
    expect(Backend.trainModel).toHaveBeenCalledTimes(1);
  });

  it('adds the model finished while away and allows training again', async () => {
    const socket = makeSocket();
    const setModels = jest.fn();
    const utils = render(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );
    await startTraining();

    utils.rerender(
      <Harness socket={socket} showTrain={false} setModels={setModels} />
    );
    socket.emit(STATUS, {
      'training-id': 'train_7_s12',
      complete: true,
      model: MODEL,
    });
    utils.rerender(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );

    await wait(() => expect(setModels).toHaveBeenCalledWith([MODEL]));
    expect(trainButton().disabled).toBe(false);
    expect(trainButton().textContent.trim()).toBe('Train & Test Model');
  });

  it('shows a failure that happened while away', async () => {
    const socket = makeSocket();
    const setModels = jest.fn();
    const utils = render(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );
    await startTraining();

    utils.rerender(
      <Harness socket={socket} showTrain={false} setModels={setModels} />
    );
    socket.emit(STATUS, {
      'training-id': 'train_7_s12',
      failed: true,
      error: 'Not enough samples',
    });
    utils.rerender(
      <Harness socket={socket} showTrain={true} setModels={setModels} />
    );

    expect(document.body.textContent).toMatch('Not enough samples');
    expect(trainButton().disabled).toBe(false);
  });

  it('ignores updates of other trainings (the backend broadcasts them)', async () => {
    const socket = makeSocket();
    const setModels = jest.fn();
    render(<Harness socket={socket} showTrain={true} setModels={setModels} />);
    await startTraining();

    socket.emit(STATUS, {
      'training-id': 'train_9_s99',
      complete: true,
      model: { ...MODEL, id: 999, setup_id: 99 },
    });

    expect(trainButton().disabled).toBe(true);
    expect(setModels).not.toHaveBeenCalled();
  });

  it('stops listening to the socket once nothing is training', async () => {
    const socket = makeSocket();
    const setModels = jest.fn();
    render(<Harness socket={socket} showTrain={true} setModels={setModels} />);
    await startTraining();
    expect(socket.listeners(STATUS)).toBe(1);

    socket.emit(STATUS, {
      'training-id': 'train_7_s12',
      complete: true,
      model: MODEL,
    });

    await wait(() => expect(socket.listeners(STATUS)).toBe(0));
  });
});

describe('model parameters folded once models exist', () => {
  const parametersSection = () =>
    [...document.body.querySelectorAll('.collapse')].find((c) =>
      c.textContent.includes('Model Parameters')
    );

  it('shows the parameters when nothing was trained yet', () => {
    render(
      <Harness socket={makeSocket()} showTrain={true} setModels={jest.fn()} />
    );
    expect(parametersSection().classList.contains('show')).toBe(true);
    expect(document.body.textContent).not.toMatch(/Show model parameters/);
  });

  it('folds them with models, and unfolds them on demand', async () => {
    render(
      <Harness
        socket={makeSocket()}
        showTrain={true}
        setModels={jest.fn()}
        models={[MODEL]}
      />
    );
    expect(parametersSection().classList.contains('show')).toBe(false);
    // The Train button and the models list stay visible
    expect(trainButton()).toBeDefined();
    expect(document.body.textContent).toMatch('Model 100');

    fireEvent.click(
      [...document.body.querySelectorAll('button')].find((b) =>
        /Show model parameters/.test(b.textContent)
      )
    );
    await wait(() =>
      expect(document.body.textContent).toMatch(/Hide model parameters/)
    );
  });
});
