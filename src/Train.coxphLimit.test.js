// The backend trains the Cox Proportional Hazards Model only with 500 features
// or fewer (#44): the survival section of the training form has to say so, and
// mark the model when the features about to be trained are over the limit.
import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import SocketContext from './context/SocketContext';
import Train from './Train';

jest.mock('./services/backend', () => ({ __esModule: true, default: {} }));
jest.mock('./services/kheops', () => ({ __esModule: true, default: {} }));
jest.mock('react-alert', () => ({ useAlert: () => ({ error: jest.fn() }) }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('plotly.js-dist', () => ({ newPlot: jest.fn() }));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const PATIENT_IDS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
const PATIENTS = { training: PATIENT_IDS.slice(0, 4), test: ['P5', 'P6'] };
const SURVIVAL = {
  id: 3,
  name: 'Overall survival',
  label_type: 'Survival',
  labels: PATIENT_IDS.map((p, i) => ({
    patient_id: p,
    label_content: { Time: `${100 + i}`, Event: `${i % 2}` },
  })),
};
const CLASSIFICATION = {
  id: 4,
  name: 'Recurrence',
  label_type: 'Classification',
  labels: PATIENT_IDS.map((p, i) => ({
    patient_id: p,
    label_content: { Outcome: `${i % 2}` },
  })),
};

const COXPH = 'Cox Proportional Hazards Model';
const COXNET = 'Cox Proportional Hazards Model with Elastic Net Penalty';
const IPC =
  'Accelerated failure time model with inverse probability of censoring weights';
const LIMIT_NOTE = /only trained with 500 features or fewer/i;
const INTRO = 'The following survival analysis algorithms will be explored';

const featureIDs = (n) =>
  Array.from({ length: n }, (_, i) => `CT‑GTV‑feature_${i}`);
const savedCollection = (n) => ({
  collection: { id: 5, name: 'Saved', feature_ids: featureIDs(n) },
});

function renderTrain(props = {}, labelCategory = SURVIVAL) {
  return render(
    <MemoryRouter>
      <SocketContext.Provider value={{ on: jest.fn(), off: jest.fn() }}>
        <Train
          album={{ album_id: 'alb1', name: 'Album 1' }}
          albumExtraction={{ id: 7 }}
          collectionInfos={null}
          nAllFeatures={null}
          metadataColumns={{ Modality: ['CT'], ROI: ['GTV'] }}
          featureExtractionID={7}
          dataPoints={PATIENT_IDS}
          unlabelledPatients={[]}
          outcomes={labelCategory.labels}
          selectedLabelCategory={labelCategory}
          labelCategories={[labelCategory]}
          models={[]}
          setModels={jest.fn()}
          dataSplittingType="traintest"
          patients={PATIENTS}
          onNavigateToModels={jest.fn()}
          setup={{
            id: 12,
            name: 'Setup Alpha',
            label_category: labelCategory.name,
            data_splitting_type: 'traintest',
            training_patients: PATIENTS.training,
            test_patients: PATIENTS.test,
          }}
          hasPendingChanges={false}
          pendingFeatureIDs={null}
          onCollectionSaved={jest.fn()}
          {...props}
        />
      </SocketContext.Provider>
    </MemoryRouter>
  );
}

// List entry of the algorithm whose link has exactly this text
const entry = (utils, name) =>
  utils.getByText(name, { selector: 'a' }).closest('.list-group-item');

describe('Train – CoxPH feature limit', () => {
  it.each([
    ['saved collection just over the limit', savedCollection(501), 10, 501],
    ['All features over the limit', null, 2900, 2900],
  ])(
    'marks only CoxPH as not trained, with the count: %s',
    (_, collectionInfos, nAllFeatures, count) => {
      // The small unsaved selection isn't what is trained
      const utils = renderTrain({
        collectionInfos,
        nAllFeatures,
        hasPendingChanges: true,
        pendingFeatureIDs: featureIDs(3),
      });

      expect(entry(utils, COXPH).textContent).toMatch(
        new RegExp(`not trained: about ${count} features > 500`, 'i')
      );
      expect(entry(utils, COXNET).textContent).not.toMatch(/not trained/i);
      expect(entry(utils, IPC).textContent).not.toMatch(/not trained/i);
      expect(utils.container.textContent).not.toContain(INTRO);
      expect(utils.container.textContent).toMatch(LIMIT_NOTE);
    }
  );

  it.each([
    ['saved collection of exactly 500', savedCollection(500), 2900],
    ['All features, exactly 500', null, 500],
    ['All features, unknown count', null, null],
    [
      'saved collection without feature_ids (unknown)',
      { collection: { id: 5, name: 'Saved' } },
      2900,
    ],
  ])(
    'shows the limit but marks nothing as not trained: %s',
    (_, collectionInfos, nAllFeatures) => {
      // The large unsaved selection isn't what is trained
      const utils = renderTrain({
        collectionInfos,
        nAllFeatures,
        hasPendingChanges: true,
        pendingFeatureIDs: featureIDs(600),
      });

      expect(utils.container.textContent).toMatch(LIMIT_NOTE);
      expect(utils.container.textContent).toContain(INTRO);
      [COXPH, COXNET, IPC].forEach((name) =>
        expect(entry(utils, name).textContent).not.toMatch(/not trained/i)
      );
    }
  );

  it('still opens the CoxPH parameters when it is over the limit', async () => {
    const utils = renderTrain({ nAllFeatures: 2900 });
    const coxph = entry(utils, COXPH);
    expect(coxph.textContent).toMatch(/not trained/i);

    const button = [...coxph.querySelectorAll('button')].find((b) =>
      b.textContent.includes('+ Parameters')
    );
    expect(button.disabled).toBe(false);
    fireEvent.click(button);

    // Only the CoxPH details have this parameter
    await wait(() =>
      expect(document.body.textContent).toContain('Max Number of Iterations')
    );
  });

  it('says nothing about CoxPH for a classification outcome', () => {
    const utils = renderTrain({ nAllFeatures: 2900 }, CLASSIFICATION);

    expect(utils.container.textContent).toContain(
      'The following classification algorithms will be explored'
    );
    expect(utils.container.textContent).not.toMatch(
      /cox|500 features|not trained/i
    );
  });
});
