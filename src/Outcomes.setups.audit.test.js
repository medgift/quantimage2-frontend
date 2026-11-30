// Audit tests of Outcomes / DataLabels on a draft setup (#42): outcome
// selection writes to the setup, labels are saved before the split reset,
// and backend rejections are shown, not swallowed.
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

const RECURRENCE = {
  id: 3,
  name: 'Recurrence',
  label_type: 'Classification',
  pos_label: null,
  locked_at: null,
  labels: [
    { patient_id: 'P1', label_content: { Outcome: '1' } },
    { patient_id: 'P2', label_content: { Outcome: '0' } },
  ],
};
const DEATH = {
  id: 4,
  name: 'Death',
  label_type: 'Classification',
  pos_label: null,
  locked_at: null,
  labels: [],
};

function makeProps(overrides = {}) {
  return {
    albumID: 'alb1',
    featureExtractionID: 7,
    isSavingLabels: false,
    setIsSavingLabels: jest.fn(),
    dataPoints: ['P1', 'P2'],
    outcomes: RECURRENCE.labels,
    selectedLabelCategory: RECURRENCE,
    labelCategories: [RECURRENCE, DEATH],
    setLabelCategories: jest.fn(),
    setFeaturesChart: jest.fn(),
    updateSetup: jest.fn(() => Promise.resolve()),
    labelsLocked: false,
    ...overrides,
  };
}

const deleteButton = (container) =>
  container.querySelector('[title="Delete Outcome"]').closest('button');

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Backend.saveLabels.mockResolvedValue({});
  Backend.labelCategories.mockResolvedValue([RECURRENCE, DEATH]);
});

afterEach(() => {
  console.log.mockRestore();
});

describe('Outcomes on a draft setup', () => {
  it('choosing another outcome PATCHes the setup outcome and resets its split', async () => {
    const props = makeProps();
    const { container } = render(<Outcomes {...props} />);

    fireEvent.change(container.querySelector('#outcomeList'), {
      target: { value: '4' },
    });

    await wait(() => expect(props.updateSetup).toHaveBeenCalledTimes(1));
    expect(props.updateSetup).toHaveBeenCalledWith({
      label_category_id: 4,
      training_patients: null,
      test_patients: null,
    });
    // The album-wide "current outcome" is not used any more
    expect(Backend.saveCurrentOutcome).not.toHaveBeenCalled();
  });

  it('choosing "No Outcome Selected" does not try to null the setup outcome', async () => {
    const props = makeProps();
    const { container } = render(<Outcomes {...props} />);
    fireEvent.change(container.querySelector('#outcomeList'), {
      target: { value: '' },
    });
    await wait(() => {});
    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(Backend.saveCurrentOutcome).not.toHaveBeenCalled();
  });

  it('a refused outcome deletion (409) is alerted and the outcome kept', async () => {
    Backend.deleteLabelCategory.mockRejectedValue(
      Object.assign(new Error('Outcome is used by an analysis setup'), {
        status: 409,
      })
    );
    const props = makeProps();
    const { container } = render(<Outcomes {...props} />);

    fireEvent.click(deleteButton(container));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Outcome is used by an analysis setup'
      )
    );
    expect(Backend.deleteLabelCategory).toHaveBeenCalledWith('tok', 3);
    expect(props.setLabelCategories).not.toHaveBeenCalled();
  });

  it('locked labels: clicking delete never reaches the backend', () => {
    const props = makeProps({
      labelsLocked: true,
      selectedLabelCategory: { ...RECURRENCE, locked_at: '2026-03-01' },
    });
    const { container } = render(<Outcomes {...props} />);
    const del = deleteButton(container);
    expect(del.disabled).toBe(true);
    fireEvent.click(del);
    expect(Backend.deleteLabelCategory).not.toHaveBeenCalled();
  });

  it('locked labels: label import is disabled too', () => {
    const props = makeProps({ labelsLocked: true });
    const { getByText } = render(<Outcomes {...props} />);
    expect(getByText('Import Labels').closest('button').disabled).toBe(true);
  });

  it('saves the labels before resetting the draft split', async () => {
    const order = [];
    Backend.saveLabels.mockImplementation(async () => {
      order.push('saveLabels');
      return {};
    });
    const props = makeProps({
      updateSetup: jest.fn(async () => {
        order.push('updateSetup');
      }),
    });
    const { getAllByText } = render(<Outcomes {...props} />);

    fireEvent.click(getAllByText('Save Labels')[0].closest('button'));

    await wait(() => expect(order).toEqual(['saveLabels', 'updateSetup']));
    await wait(() =>
      expect(Backend.labelCategories).toHaveBeenCalledWith('tok', 'alb1')
    );
    expect(props.setIsSavingLabels).toHaveBeenLastCalledWith(false);
  });

  it('a rejected label save is alerted and the split is not reset', async () => {
    Backend.saveLabels.mockRejectedValue(
      Object.assign(new Error('The labels of this outcome are locked'), {
        status: 409,
      })
    );
    const props = makeProps();
    const { getAllByText } = render(<Outcomes {...props} />);

    fireEvent.click(getAllByText('Save Labels')[0].closest('button'));

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'The labels of this outcome are locked'
      )
    );
    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.setIsSavingLabels).toHaveBeenLastCalledWith(false);
    expect(Backend.labelCategories).not.toHaveBeenCalled();
  });

  it('a rejected outcome creation is alerted and the setup untouched', async () => {
    Backend.saveLabelCategory.mockRejectedValue(new Error('Name taken'));
    const props = makeProps();
    const { getByText, container } = render(<Outcomes {...props} />);

    fireEvent.click(getByText('Create New Outcome'));
    await wait(() =>
      expect(document.body.querySelector('.modal form')).toBeTruthy()
    );
    const form = document.body.querySelector('.modal form');
    const nameInput = form.querySelector('input[type="text"]');
    fireEvent.change(nameInput, { target: { value: 'New outcome' } });
    fireEvent.submit(form);

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith('Name taken')
    );
    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.setLabelCategories).not.toHaveBeenCalled();
    expect(container).toBeTruthy();
  });
});
