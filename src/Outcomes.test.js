import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';

import Backend from './services/backend';
import Outcomes from './Outcomes';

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
  FontAwesomeIcon: ({ title }) => (title ? <span title={title} /> : null),
}));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));

const LABEL_CATEGORY = {
  id: 3,
  name: 'Recurrence',
  label_type: 'Classification',
  pos_label: null,
  labels: [
    { patient_id: 'P1', label_content: { Outcome: '1' } },
    { patient_id: 'P2', label_content: { Outcome: '0' } },
  ],
};

function makeProps(overrides = {}) {
  return {
    albumID: 'alb1',
    featureExtractionID: 7,
    isSavingLabels: false,
    setIsSavingLabels: jest.fn(),
    dataPoints: ['P1', 'P2'],
    outcomes: LABEL_CATEGORY.labels,
    selectedLabelCategory: LABEL_CATEGORY,
    setSelectedLabelCategory: jest.fn(),
    labelCategories: [LABEL_CATEGORY],
    setLabelCategories: jest.fn(),
    setFeaturesChart: jest.fn(),
    updateSetup: jest.fn(() => Promise.resolve()),
    ...overrides,
  };
}

function buttonWithTitle(container, title) {
  const icon = container.querySelector(`[title="${title}"]`);
  return icon ? icon.closest('button') : null;
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Backend.saveLabels.mockReset();
  Backend.saveLabels.mockResolvedValue({});
  Backend.labelCategories.mockReset();
  Backend.labelCategories.mockResolvedValue([LABEL_CATEGORY]);
  Backend.updateExtraction.mockReset();
  Backend.saveTrainingTestPatients.mockReset();
  Backend.updateCollection.mockReset();
});

afterEach(() => {
  console.log.mockRestore();
});

describe('Outcomes with locked labels', () => {
  it('disables label inputs and saving, with an explanation', () => {
    const { container, getAllByText } = render(
      <Outcomes {...makeProps({ labelsLocked: true })} />
    );

    const labelInputs = container.querySelectorAll(
      'input[placeholder="Outcome"]'
    );
    expect(labelInputs).toHaveLength(2);
    labelInputs.forEach((i) => expect(i.disabled).toBe(true));

    getAllByText('Save Labels').forEach((el) =>
      expect(el.closest('button').disabled).toBe(true)
    );

    expect(container.textContent).toMatch(/locked/i);
  });

  it('disables deleting the outcome but still allows renaming it', () => {
    const { container } = render(
      <Outcomes {...makeProps({ labelsLocked: true })} />
    );

    const deleteButton = buttonWithTitle(container, 'Delete Outcome');
    const editButton = buttonWithTitle(container, 'Edit Outcome');

    expect(deleteButton).not.toBeNull();
    expect(deleteButton.disabled).toBe(true);
    expect(editButton).not.toBeNull();
    expect(editButton.disabled).toBe(false);

    fireEvent.click(deleteButton);
    expect(Backend.deleteLabelCategory).not.toHaveBeenCalled();
  });
});

describe('Outcomes on a draft setup', () => {
  it('keeps label inputs, save and delete enabled', () => {
    const { container, getAllByText } = render(
      <Outcomes {...makeProps({ labelsLocked: false })} />
    );

    container
      .querySelectorAll('input[placeholder="Outcome"]')
      .forEach((i) => expect(i.disabled).toBe(false));
    expect(getAllByText('Save Labels')[0].closest('button').disabled).toBe(
      false
    );
    expect(buttonWithTitle(container, 'Delete Outcome').disabled).toBe(false);
  });

  it('saving labels resets only the setup patient lists', async () => {
    const props = makeProps({ labelsLocked: false });
    const { getAllByText } = render(<Outcomes {...props} />);

    fireEvent.click(getAllByText('Save Labels')[0].closest('button'));

    await wait(() => expect(Backend.saveLabels).toHaveBeenCalled());
    expect(props.updateSetup).toHaveBeenCalledTimes(1);
    expect(props.updateSetup).toHaveBeenCalledWith({
      training_patients: null,
      test_patients: null,
    });
    expect(Backend.saveLabels).toHaveBeenCalledWith(
      'tok',
      3,
      { P1: { Outcome: '1' }, P2: { Outcome: '0' } },
      null
    );
    // Nothing is reset on the extraction or a collection any more
    expect(Backend.updateExtraction).not.toHaveBeenCalled();
    expect(Backend.updateCollection).not.toHaveBeenCalled();
    expect(Backend.saveTrainingTestPatients).not.toHaveBeenCalled();
  });
});
