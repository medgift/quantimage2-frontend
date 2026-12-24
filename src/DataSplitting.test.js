import React from 'react';
import { render, act, wait } from '@testing-library/react';

import DataSplitting from './DataSplitting';

// Jest 27 cannot resolve csv-parse's package "exports" ("csv-parse/sync"),
// imported transitively through config/constants.
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });

const DATA_POINTS = ['P1', 'P2', 'P3', 'P4', 'P5'];
const OUTCOMES = DATA_POINTS.map((p, i) => ({
  patient_id: p,
  label_content: { Outcome: `${i % 2}` },
}));
const LABEL_CATEGORY = {
  id: 3,
  name: 'Recurrence',
  label_type: 'Classification',
  labels: [],
};

function makeProps(overrides = {}) {
  return {
    dataSplittingType: 'traintest',
    updateDataSplittingType: jest.fn(),
    trainTestSplitType: 'automatic',
    updateTrainTestSplitType: jest.fn(),
    nbTrainingPatients: 4,
    setNbTrainingPatients: jest.fn(),
    computePatients: jest.fn(() => ({
      training: ['P1', 'P2', 'P3', 'P4'],
      test: ['P5'],
    })),
    dataPoints: DATA_POINTS,
    selectedLabelCategory: LABEL_CATEGORY,
    outcomes: OUTCOMES,
    patients: { training: null, test: null },
    updateSetup: jest.fn(() => Promise.resolve()),
    // Old prop name (renamed to updateSetup): passed as a spy so that a write
    // through it is detected too.
    updateExtractionOrCollection: jest.fn(() => Promise.resolve()),
    transferPatients: jest.fn(),
    ...overrides,
  };
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  console.log.mockRestore();
});

describe('DataSplitting locked', () => {
  it('does not initialise the split on mount when locked', async () => {
    const props = makeProps({ locked: true });

    render(<DataSplitting {...props} />);
    await flush();

    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.updateExtractionOrCollection).not.toHaveBeenCalled();
    expect(props.updateDataSplittingType).not.toHaveBeenCalled();
    expect(props.transferPatients).not.toHaveBeenCalled();
  });

  it('does not reset patients on mount for a locked full-dataset split', async () => {
    const props = makeProps({
      locked: true,
      dataSplittingType: 'fulldataset',
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    render(<DataSplitting {...props} />);
    await flush();

    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.updateExtractionOrCollection).not.toHaveBeenCalled();
    expect(props.setNbTrainingPatients).not.toHaveBeenCalled();
  });

  it('does not recompute the split when outcomes change while locked', async () => {
    const props = makeProps({
      locked: true,
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    const { rerender } = render(<DataSplitting {...props} />);
    await flush();
    rerender(
      <DataSplitting
        {...props}
        outcomes={[
          ...OUTCOMES.slice(1),
          { patient_id: 'P1', label_content: { Outcome: '1' } },
        ]}
      />
    );
    await flush();

    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.updateExtractionOrCollection).not.toHaveBeenCalled();
  });

  it('disables the split type radios and the training size input', async () => {
    const props = makeProps({
      locked: true,
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    const { container } = render(<DataSplitting {...props} />);
    await flush();

    const radios = container.querySelectorAll('input[type="radio"]');
    expect(radios.length).toBeGreaterThanOrEqual(4);
    radios.forEach((r) => expect(r.disabled).toBe(true));

    const sizeInputs = container.querySelectorAll(
      'input[type="range"], input[type="number"]'
    );
    expect(sizeInputs.length).toBeGreaterThan(0);
    sizeInputs.forEach((i) => expect(i.disabled).toBe(true));
  });

  it('disables the manual transfer buttons', async () => {
    const props = makeProps({
      locked: true,
      trainTestSplitType: 'manual',
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    const { container } = render(<DataSplitting {...props} />);
    await flush();

    const transferButtons = [...container.querySelectorAll('button')].filter(
      (b) => /Transfer/.test(b.textContent)
    );
    expect(transferButtons).toHaveLength(2);
    transferButtons.forEach((b) => expect(b.disabled).toBe(true));
    container
      .querySelectorAll('input[type="radio"]')
      .forEach((r) => expect(r.disabled).toBe(true));
  });
});

describe('DataSplitting draft (regression)', () => {
  it('initialises the split on the setup through updateSetup', async () => {
    const props = makeProps({ locked: false });

    render(<DataSplitting {...props} />);

    await wait(() => expect(props.updateSetup).toHaveBeenCalled());
    expect(props.updateSetup).toHaveBeenCalledWith({
      training_patients: ['P1', 'P2', 'P3', 'P4'],
      test_patients: ['P5'],
    });
  });

  it('recomputes the split when outcomes change', async () => {
    const props = makeProps({
      locked: false,
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    const { rerender } = render(<DataSplitting {...props} />);
    await flush();
    expect(props.updateSetup).not.toHaveBeenCalled();
    expect(props.updateExtractionOrCollection).not.toHaveBeenCalled();

    rerender(
      <DataSplitting
        {...props}
        outcomes={[
          ...OUTCOMES.slice(1),
          { patient_id: 'P1', label_content: { Outcome: '1' } },
        ]}
      />
    );

    await wait(() => expect(props.updateSetup).toHaveBeenCalledTimes(1));
  });

  it('keeps the split inputs enabled', async () => {
    const props = makeProps({
      locked: false,
      patients: { training: ['P1', 'P2', 'P3', 'P4'], test: ['P5'] },
    });

    const { container } = render(<DataSplitting {...props} />);
    await flush();

    container
      .querySelectorAll('input[type="radio"]')
      .forEach((r) => expect(r.disabled).toBe(false));
    container
      .querySelectorAll('input[type="range"], input[type="number"]')
      .forEach((i) => expect(i.disabled).toBe(false));
  });
});
