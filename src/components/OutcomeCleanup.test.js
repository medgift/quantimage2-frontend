// Outcome cleanup (#42): grouped outcome list and duplicate names in
// NewSetupModal, duplicate names in Outcomes, and deleting the outcome with
// its setup in SetupPanel. Only external boundaries are mocked.
import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';

import Backend from '../services/backend';
import NewSetupModal from './NewSetupModal';
import SetupPanel from './SetupPanel';
import Outcomes from '../Outcomes';

jest.mock('../services/backend', () => {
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
const mockAlert = { error: jest.fn(), success: jest.fn(), info: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: ({ title }) => (title ? <span title={title} /> : null),
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const CLAS = {
  id: 3,
  name: 'clas',
  label_type: 'Classification',
  labels: [
    { patient_id: 'P1', label_content: { Outcome: '1' } },
    { patient_id: 'P2', label_content: { Outcome: '0' } },
  ],
};
const CLA = {
  id: 5,
  name: 'cla',
  label_type: 'Classification',
  labels: [{ patient_id: 'P1', label_content: { Outcome: '' } }],
};
const SURVI = { id: 4, name: 'Survi', label_type: 'Survival', labels: [] };

const SETUP = {
  id: 12,
  name: 'Draft A',
  user_id: 'u1',
  feature_extraction_id: 7,
  label_category_id: 5,
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: [],
  test_patients: [],
  locked_at: null,
  n_collections: 0,
  n_models: 0,
};

const button = (text) =>
  [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === text
  );

beforeEach(() => jest.clearAllMocks());

describe('NewSetupModal outcome list', () => {
  const renderModal = (overrides = {}) =>
    render(
      <NewSetupModal
        isOpen
        toggle={jest.fn()}
        albumID="A1"
        extractionID={7}
        labelCategories={[CLAS, SURVI, CLA]}
        setLabelCategories={jest.fn()}
        setups={[
          { ...SETUP, id: 20, name: 'clas 80/20', label_category_id: 3 },
        ]}
        onCreated={jest.fn()}
        {...overrides}
      />
    );

  const groups = () =>
    [...document.body.querySelectorAll('#new-setup-outcome optgroup')].map(
      (g) => ({
        label: g.label,
        options: [...g.querySelectorAll('option')].map((o) => o.textContent),
      })
    );

  it('groups outcomes by use and shows their label status', () => {
    renderModal();
    expect(groups()).toEqual([
      {
        label: 'Used by setups of this extraction',
        options: ['clas (Classification) — 2/2 labelled · clas 80/20'],
      },
      {
        label: 'Other outcomes',
        options: [
          'Survi (Survival) — no labels yet',
          'cla (Classification) — no labels yet',
        ],
      },
    ]);
  });

  it('uses a single "Outcomes" group when no setup uses any', () => {
    renderModal({ setups: [] });
    expect(groups().map((g) => g.label)).toEqual(['Outcomes']);
  });

  it('refuses a new outcome named like an existing one', () => {
    const utils = renderModal();
    fireEvent.change(utils.getByLabelText('Setup name'), {
      target: { value: 'S' },
    });
    fireEvent.change(utils.getByLabelText('Outcome'), {
      target: { value: 'new' },
    });
    fireEvent.change(utils.getByLabelText('New outcome name'), {
      target: { value: ' CLAS ' },
    });

    expect(document.body.textContent).toMatch(
      'An outcome named "clas" already exists'
    );
    expect(button('Create setup').disabled).toBe(true);

    fireEvent.change(utils.getByLabelText('New outcome name'), {
      target: { value: 'clas3' },
    });
    expect(button('Create setup').disabled).toBe(false);
  });
});

describe('Outcomes duplicate names', () => {
  it('disables creating an outcome named like an existing one', async () => {
    const utils = render(
      <Outcomes
        albumID="A1"
        featureExtractionID={7}
        isSavingLabels={false}
        setIsSavingLabels={jest.fn()}
        dataPoints={['P1', 'P2']}
        outcomes={[]}
        selectedLabelCategory={CLAS}
        labelCategories={[CLAS, CLA]}
        setLabelCategories={jest.fn()}
        setFeaturesChart={jest.fn()}
        updateSetup={jest.fn()}
        labelsLocked={false}
      />
    );
    const openButton =
      button('Create New Outcome') ||
      [...document.body.querySelectorAll('button')].find((b) =>
        /new outcome/i.test(b.textContent)
      );
    fireEvent.click(openButton);
    await wait(() =>
      expect(utils.getByPlaceholderText('Outcome Name')).toBeTruthy()
    );
    fireEvent.change(utils.getByPlaceholderText('Outcome Name'), {
      target: { value: 'Cla' },
    });

    expect(document.body.textContent).toMatch(
      'An outcome named "cla" already exists'
    );
    const submit = [...document.body.querySelectorAll('button[type=submit]')];
    expect(submit[submit.length - 1].disabled).toBe(true);
    expect(Backend.saveLabelCategory).not.toHaveBeenCalled();
  });
});

describe('Outcomes (draft editor) outcome list', () => {
  const renderOutcomes = (otherSetups) =>
    render(
      <Outcomes
        albumID="A1"
        featureExtractionID={7}
        isSavingLabels={false}
        setIsSavingLabels={jest.fn()}
        dataPoints={['P1', 'P2']}
        outcomes={[]}
        selectedLabelCategory={CLA}
        labelCategories={[CLAS, SURVI, CLA]}
        setLabelCategories={jest.fn()}
        setFeaturesChart={jest.fn()}
        updateSetup={jest.fn()}
        labelsLocked={false}
        otherSetups={otherSetups}
      />
    );
  const groups = () =>
    [...document.body.querySelectorAll('#outcomeList optgroup')].map((g) => ({
      label: g.label,
      options: [...g.querySelectorAll('option')].map((o) => o.textContent),
    }));

  it('groups by use by the other setups, with the label status', () => {
    renderOutcomes([
      { ...SETUP, id: 20, name: 'clas 80/20', label_category_id: 3 },
    ]);
    expect(groups()).toEqual([
      {
        label: 'Used by other setups of this extraction',
        options: ['clas (Classification) — 2/2 labelled · clas 80/20'],
      },
      {
        label: 'Other outcomes',
        options: [
          'Survi (Survival) — no labels yet',
          'cla (Classification) — no labels yet',
        ],
      },
    ]);
    expect(document.body.querySelector('#outcomeList').value).toBe('5');
  });

  it('uses a single "Outcomes" group without other setups', () => {
    renderOutcomes(undefined);
    expect(groups().map((g) => g.label)).toEqual(['Outcomes']);
  });
});

describe('SetupPanel delete with the outcome', () => {
  const renderPanel = (props = {}) => {
    const onSetupDeleted = jest.fn();
    const utils = render(
      <SetupPanel
        setup={SETUP}
        labelCounts={null}
        draftContent={null}
        onSetupChange={jest.fn()}
        onSetupDeleted={onSetupDeleted}
        onCopyInPlace={jest.fn()}
        {...props}
      />
    );
    fireEvent.click(utils.getByText('Delete setup'));
    return { ...utils, onSetupDeleted };
  };
  const checkbox = () =>
    document.body.querySelector('.modal input[type=checkbox]');

  it('offers no checkbox without a deletable outcome', async () => {
    Backend.deleteSetup.mockResolvedValue({});
    const { onSetupDeleted } = renderPanel();
    await wait(() => expect(button('Delete')).toBeDefined());
    expect(checkbox()).toBeNull();
  });

  it('ticks it for an outcome without labels and deletes both', async () => {
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 0, models: 0, outcome: true },
    });
    const { onSetupDeleted } = renderPanel({
      deletableOutcome: { name: 'cla', hasLabels: false },
    });
    await wait(() => expect(checkbox()).not.toBeNull());
    expect(checkbox().checked).toBe(true);
    expect(document.body.textContent).toMatch(
      'Also delete the outcome "cla" (no other setup uses it)'
    );

    fireEvent.click(button('Delete'));

    await wait(() => expect(onSetupDeleted).toHaveBeenCalled());
    expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 12, {
      deleteOutcome: true,
    });
    expect(onSetupDeleted).toHaveBeenCalledWith(SETUP, {
      outcomeDeleted: true,
    });
  });

  it('leaves it unticked when the outcome has labels, and keeps it', async () => {
    Backend.deleteSetup.mockResolvedValue({});
    const { onSetupDeleted } = renderPanel({
      deletableOutcome: { name: 'clas', hasLabels: true },
    });
    await wait(() => expect(checkbox()).not.toBeNull());
    expect(checkbox().checked).toBe(false);
    expect(document.body.textContent).toMatch('with its labels');

    fireEvent.click(button('Delete'));

    await wait(() => expect(onSetupDeleted).toHaveBeenCalledWith(SETUP));
    expect(Backend.deleteSetup).toHaveBeenCalledWith('tok', 12);
  });

  it('reports when the backend kept the outcome', async () => {
    Backend.deleteSetup.mockResolvedValue({
      deleted: { collections: 0, models: 0, outcome: false },
    });
    const { onSetupDeleted } = renderPanel({
      deletableOutcome: { name: 'clas', hasLabels: true },
    });
    await wait(() => expect(checkbox()).not.toBeNull());
    fireEvent.click(checkbox());
    fireEvent.click(button('Delete'));

    await wait(() =>
      expect(onSetupDeleted).toHaveBeenCalledWith(SETUP, {
        outcomeDeleted: false,
      })
    );
  });
});
