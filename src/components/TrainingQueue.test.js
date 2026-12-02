import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import TrainingQueue from './TrainingQueue';

jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));

const PATIENTS = { training: ['P1', 'P2', 'P3'], test: ['P4'] };
const MODEL = {
  id: 100,
  name: 'Model 100',
  setup_id: 12,
  label_category: 'Recurrence',
  data_splitting_type: 'traintest',
  training_patient_ids: PATIENTS.training,
  test_patient_ids: PATIENTS.test,
};

function renderQueue(props = {}) {
  const callbacks = { onTrainModel: jest.fn(), onNavigateToModels: jest.fn() };
  const utils = render(
    <MemoryRouter>
      <TrainingQueue
        collections={[{ id: 7, name: 'Saved collection' }]}
        isTraining={false}
        trainingProgress={0}
        models={[MODEL]}
        featureExtractionID={7}
        selectedLabelCategory={{ id: 3, name: 'Recurrence' }}
        dataSplittingType="traintest"
        patients={PATIENTS}
        {...callbacks}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...utils, ...callbacks };
}

const TRAIN_BUTTON = /Train Again|Train Model|Retrain|Training\.\.\./;

function trainButtons(container) {
  return [...container.querySelectorAll('button')].filter((b) =>
    TRAIN_BUTTON.test(b.textContent)
  );
}

describe('TrainingQueue', () => {
  it('has no "Train Again" button when a model was already trained', () => {
    const { container, onTrainModel } = renderQueue();

    expect(container.textContent).not.toMatch(/Train Again/);
    expect(trainButtons(container)).toHaveLength(0);
    expect(onTrainModel).not.toHaveBeenCalled();
  });

  it('has no per-collection train button when nothing was trained yet', () => {
    const { container } = renderQueue({ models: [] });

    expect(trainButtons(container)).toHaveLength(0);
  });

  it('keeps the link to Model Evaluation', () => {
    const { container, onNavigateToModels } = renderQueue();

    const link = [...container.querySelectorAll('button, a')].find((el) =>
      /(See in|Go to) Model Evaluation/.test(el.textContent)
    );
    expect(link).toBeDefined();

    fireEvent.click(link);
    expect(onNavigateToModels).toHaveBeenCalledTimes(1);
  });
});
