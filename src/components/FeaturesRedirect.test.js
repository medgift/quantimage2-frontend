import React from 'react';
import { render, wait } from '@testing-library/react';
import {
  MemoryRouter,
  Routes,
  Route,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import Backend from '../services/backend';
import FeaturesRedirect from './FeaturesRedirect';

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
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const setup = (overrides) => ({
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['P1'],
  test_patients: ['P2'],
  created_at: '2026-01-01T10:00:00',
  locked_at: '2026-01-02T10:00:00',
  n_collections: 0,
  n_models: 0,
  ...overrides,
});

const SETUPS = [
  setup({ id: 1, name: 'Old', updated_at: '2026-01-01T10:00:00' }),
  setup({ id: 3, name: 'Latest', updated_at: '2026-03-01T10:00:00' }),
  setup({
    id: 20,
    name: 'Unassigned',
    kind: 'unassigned',
    locked_at: null,
    updated_at: '2026-12-01T10:00:00',
  }),
];

function Landing() {
  const location = useLocation();
  const navigationType = useNavigationType();
  return (
    <div data-testid="landing">
      {`${location.pathname}${location.search}|${navigationType}`}
    </div>
  );
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/features/:albumID/setup/:setupID/:tab"
          element={<Landing />}
        />
        <Route
          path="/features/:albumID/setup/:setupID/collection/:collectionID/:tab"
          element={<Landing />}
        />
        <Route path="/features/:albumID/setups" element={<Landing />} />
        <Route path="/features/:albumID/:tab" element={<FeaturesRedirect />} />
        <Route
          path="/features/:albumID/collection/:collectionID/:tab"
          element={<FeaturesRedirect />}
        />
        <Route
          path="/models/:albumID"
          element={<FeaturesRedirect tab="models" />}
        />
      </Routes>
    </MemoryRouter>
  );
}

async function landedOn(utils) {
  let text;
  await wait(() => {
    text = utils.getByTestId('landing').textContent;
  });
  return text;
}

beforeEach(() => {
  Backend.extractions.mockReset();
  Backend.extractions.mockResolvedValue({ id: 7, album_id: 'alb1' });
  Backend.setupsByExtraction.mockReset();
  Backend.setupsByExtraction.mockResolvedValue(SETUPS);
  Backend.collectionsByExtraction.mockReset();
  Backend.collectionsByExtraction.mockResolvedValue([]);
});

describe('FeaturesRedirect', () => {
  it('sends an old tab URL to the default setup of the latest extraction', async () => {
    const utils = renderAt('/features/alb1/visualize');

    expect(await landedOn(utils)).toBe(
      '/features/alb1/setup/3/visualize|REPLACE'
    );
    expect(Backend.extractions).toHaveBeenCalledWith('tok', 'alb1');
    expect(Backend.setupsByExtraction).toHaveBeenCalledWith('tok', 7);
  });

  it('maps the old outcome tab to the setup tab', async () => {
    const utils = renderAt('/features/alb1/outcome');

    expect(await landedOn(utils)).toBe('/features/alb1/setup/3/setup|REPLACE');
  });

  it('maps the old split tab to the setup tab', async () => {
    const utils = renderAt('/features/alb1/split');

    expect(await landedOn(utils)).toBe('/features/alb1/setup/3/setup|REPLACE');
  });

  it('keeps the collection when it belongs to the default setup', async () => {
    Backend.collectionsByExtraction.mockResolvedValue([
      { collection: { id: 4, name: 'Other' } },
      { collection: { id: 5, name: 'Mine' } },
    ]);
    const utils = renderAt('/features/alb1/collection/5/train');

    expect(await landedOn(utils)).toBe(
      '/features/alb1/setup/3/collection/5/train|REPLACE'
    );
    expect(Backend.collectionsByExtraction).toHaveBeenCalledWith('tok', 7, 3);
  });

  it('drops the collection when it does not belong to the default setup', async () => {
    Backend.collectionsByExtraction.mockResolvedValue([
      { collection: { id: 4, name: 'Other' } },
    ]);
    const utils = renderAt('/features/alb1/collection/5/train');

    expect(await landedOn(utils)).toBe('/features/alb1/setup/3/train|REPLACE');
  });

  it('maps legacy tabs on collection URLs too', async () => {
    Backend.collectionsByExtraction.mockResolvedValue([
      { collection: { id: 5, name: 'Mine' } },
    ]);
    const utils = renderAt('/features/alb1/collection/5/split');

    expect(await landedOn(utils)).toBe(
      '/features/alb1/setup/3/collection/5/setup|REPLACE'
    );
  });

  it('falls back to the Unassigned setup when it is the only one', async () => {
    Backend.setupsByExtraction.mockResolvedValue([SETUPS[2]]);
    const utils = renderAt('/features/alb1/overview');

    expect(await landedOn(utils)).toBe(
      '/features/alb1/setup/20/overview|REPLACE'
    );
  });

  it('goes to the setup empty state when the extraction has no setup', async () => {
    Backend.setupsByExtraction.mockResolvedValue([]);
    const utils = renderAt('/features/alb1/visualize');

    expect(await landedOn(utils)).toBe('/features/alb1/setups|REPLACE');
  });

  it('sends /models/:albumID to the default setup Model Evaluation tab', async () => {
    const utils = renderAt('/models/alb1');

    expect(await landedOn(utils)).toBe('/features/alb1/setup/3/models|REPLACE');
    expect(Backend.extractions).toHaveBeenCalledWith('tok', 'alb1');
  });
});
