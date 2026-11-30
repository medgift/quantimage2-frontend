import {
  buildFeaturesPath,
  mapLegacyTab,
  groupSetups,
  defaultSetup,
  isDraft,
  splitKey,
  differentSplitModelIDs,
} from './setups';

const setup = (overrides) => ({
  id: 1,
  created_at: '2026-01-01T10:00:00',
  updated_at: '2026-01-01T10:00:00',
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  name: 'Setup',
  kind: 'standard',
  mixed_splits: false,
  data_splitting_type: 'traintest',
  train_test_split_type: 'automatic',
  training_patients: ['P1', 'P2'],
  test_patients: ['P3'],
  locked_at: '2026-01-02T10:00:00',
  n_collections: 0,
  n_models: 0,
  ...overrides,
});

describe('buildFeaturesPath', () => {
  it('builds the setup path with the given tab', () => {
    expect(
      buildFeaturesPath({ albumID: 'alb1', setupID: 5, tab: 'train' })
    ).toBe('/features/alb1/setup/5/train');
  });

  it('defaults the tab to overview', () => {
    expect(buildFeaturesPath({ albumID: 'alb1', setupID: 5 })).toBe(
      '/features/alb1/setup/5/overview'
    );
  });

  it('adds the collection segment when a collection is given', () => {
    expect(
      buildFeaturesPath({
        albumID: 'alb1',
        setupID: 5,
        collectionID: 9,
        tab: 'visualize',
      })
    ).toBe('/features/alb1/setup/5/collection/9/visualize');
  });

  it('omits the collection segment when collectionID is null or undefined', () => {
    expect(
      buildFeaturesPath({
        albumID: 'alb1',
        setupID: 5,
        collectionID: null,
        tab: 'table',
      })
    ).toBe('/features/alb1/setup/5/table');
    expect(
      buildFeaturesPath({
        albumID: 'alb1',
        setupID: 5,
        collectionID: undefined,
        tab: 'table',
      })
    ).toBe('/features/alb1/setup/5/table');
  });

  it('accepts string IDs (as read from URL params)', () => {
    expect(
      buildFeaturesPath({
        albumID: 'alb1',
        setupID: '5',
        collectionID: '9',
        tab: 'train',
      })
    ).toBe('/features/alb1/setup/5/collection/9/train');
  });

  it('goes to the "no setup" page when setupID is null or undefined, ignoring tab and collection', () => {
    expect(buildFeaturesPath({ albumID: 'alb1', setupID: null })).toBe(
      '/features/alb1/setups'
    );
    expect(
      buildFeaturesPath({
        albumID: 'alb1',
        setupID: undefined,
        collectionID: 9,
        tab: 'train',
      })
    ).toBe('/features/alb1/setups');
  });
});

describe('mapLegacyTab', () => {
  it('maps the old outcome and split tabs to the setup tab', () => {
    expect(mapLegacyTab('outcome')).toBe('setup');
    expect(mapLegacyTab('split')).toBe('setup');
  });

  it('maps a missing tab to overview', () => {
    expect(mapLegacyTab(undefined)).toBe('overview');
    expect(mapLegacyTab(null)).toBe('overview');
    expect(mapLegacyTab('')).toBe('overview');
  });

  it('leaves other tabs unchanged', () => {
    for (const tab of [
      'overview',
      'table',
      'setup',
      'visualize',
      'train',
      'clinical-features',
      'models',
    ]) {
      expect(mapLegacyTab(tab)).toBe(tab);
    }
  });
});

describe('groupSetups', () => {
  const s1 = setup({ id: 1, created_at: '2026-01-01T10:00:00' });
  const s2 = setup({ id: 2, created_at: '2026-03-01T10:00:00' });
  const s3 = setup({
    id: 3,
    created_at: '2026-02-01T10:00:00',
    locked_at: null,
  });
  const l1 = setup({ id: 10, kind: 'legacy', created_at: '2025-01-01' });
  const l2 = setup({ id: 11, kind: 'legacy', created_at: '2025-06-01' });
  const u = setup({
    id: 20,
    kind: 'unassigned',
    name: 'Unassigned',
    locked_at: null,
  });

  it('splits setups by kind with standard and legacy newest first', () => {
    const grouped = groupSetups([l1, s1, u, s2, l2, s3]);

    expect(grouped.standard.map((s) => s.id)).toEqual([2, 3, 1]);
    expect(grouped.legacy.map((s) => s.id)).toEqual([11, 10]);
    expect(grouped.unassigned).toBe(u);
  });

  it('returns unassigned null when there is no unassigned setup', () => {
    expect(groupSetups([s1, l1]).unassigned).toBeNull();
  });

  it('does not mutate the input array', () => {
    const input = [s1, s2, s3, l1, l2, u];
    const copy = [...input];

    groupSetups(input);

    expect(input).toEqual(copy);
    expect(input.map((s) => s.id)).toEqual([1, 2, 3, 10, 11, 20]);
  });

  it('returns empty groups for empty or missing input', () => {
    const empty = { standard: [], legacy: [], unassigned: null };
    expect(groupSetups([])).toEqual(empty);
    expect(groupSetups(undefined)).toEqual(empty);
  });
});

describe('defaultSetup', () => {
  it('picks the most recently updated non-unassigned setup of the extraction', () => {
    const setups = [
      setup({ id: 1, updated_at: '2026-01-05T10:00:00' }),
      setup({ id: 2, updated_at: '2026-03-05T10:00:00' }),
      setup({
        id: 3,
        kind: 'legacy',
        updated_at: '2026-02-05T10:00:00',
      }),
      setup({
        id: 4,
        kind: 'unassigned',
        updated_at: '2026-12-01T10:00:00',
        locked_at: null,
      }),
      // Newer, but from another extraction
      setup({
        id: 5,
        feature_extraction_id: 6,
        updated_at: '2026-11-01T10:00:00',
      }),
    ];

    expect(defaultSetup(setups, 7).id).toBe(2);
  });

  it('considers legacy setups as candidates', () => {
    const setups = [
      setup({ id: 3, kind: 'legacy', updated_at: '2026-02-05T10:00:00' }),
      setup({
        id: 4,
        kind: 'unassigned',
        updated_at: '2026-12-01T10:00:00',
        locked_at: null,
      }),
    ];

    expect(defaultSetup(setups, 7).id).toBe(3);
  });

  it('falls back to the unassigned setup when there is no other', () => {
    const setups = [
      setup({ id: 4, kind: 'unassigned', locked_at: null }),
      setup({ id: 5, feature_extraction_id: 6 }),
    ];

    expect(defaultSetup(setups, 7).id).toBe(4);
  });

  it('returns null when the extraction has no setup', () => {
    expect(defaultSetup([setup({ id: 5, feature_extraction_id: 6 })], 7)).toBe(
      null
    );
    expect(defaultSetup([], 7)).toBe(null);
  });
});

describe('isDraft', () => {
  it('is true only for unlocked standard setups', () => {
    expect(isDraft(setup({ locked_at: null }))).toBe(true);
    expect(isDraft(setup({ locked_at: '2026-01-02T10:00:00' }))).toBe(false);
    expect(isDraft(setup({ kind: 'legacy' }))).toBe(false);
    expect(isDraft(setup({ kind: 'unassigned', locked_at: null }))).toBe(false);
  });
});

describe('splitKey', () => {
  const model = (overrides) => ({
    id: 1,
    data_splitting_type: 'traintest',
    training_patient_ids: ['P1', 'P2'],
    test_patient_ids: ['P3'],
    ...overrides,
  });

  it('gives every full-dataset object the same key, whatever the patient lists', () => {
    const a = model({
      data_splitting_type: 'fulldataset',
      training_patient_ids: ['P1', 'P2', 'P3'],
      test_patient_ids: null,
    });
    const b = setup({
      data_splitting_type: 'fulldataset',
      training_patients: null,
      test_patients: null,
    });
    const c = model({
      data_splitting_type: 'fulldataset',
      training_patient_ids: ['X9'],
      test_patient_ids: ['X8'],
    });

    expect(splitKey(a)).toBe(splitKey(b));
    expect(splitKey(a)).toBe(splitKey(c));
  });

  it('matches a model and a setup with the same train/test lists in different order', () => {
    const m = model({
      training_patient_ids: ['P3', 'P1', 'P2'],
      test_patient_ids: ['P5', 'P4'],
    });
    const s = setup({
      training_patients: ['P1', 'P2', 'P3'],
      test_patients: ['P4', 'P5'],
    });

    expect(splitKey(m)).toBe(splitKey(s));
  });

  it('differs when one test patient differs', () => {
    const a = model({
      training_patient_ids: ['P1', 'P2'],
      test_patient_ids: ['P3'],
    });
    const b = model({
      training_patient_ids: ['P1', 'P2'],
      test_patient_ids: ['P4'],
    });

    expect(splitKey(a)).not.toBe(splitKey(b));
  });

  it('does not treat training and test as interchangeable', () => {
    const a = model({ training_patient_ids: ['A'], test_patient_ids: ['B'] });
    const b = model({ training_patient_ids: ['B'], test_patient_ids: ['A'] });

    expect(splitKey(a)).not.toBe(splitKey(b));
  });

  it('distinguishes where the boundary between training and test lies', () => {
    const a = model({
      training_patient_ids: ['a', 'b'],
      test_patient_ids: ['c'],
    });
    const b = model({
      training_patient_ids: ['a'],
      test_patient_ids: ['b', 'c'],
    });

    expect(splitKey(a)).not.toBe(splitKey(b));
  });

  it('treats null patient lists as empty lists', () => {
    const a = model({ training_patient_ids: null, test_patient_ids: null });
    const b = model({ training_patient_ids: [], test_patient_ids: [] });
    const s = setup({ training_patients: null, test_patients: [] });

    expect(splitKey(a)).toBe(splitKey(b));
    expect(splitKey(a)).toBe(splitKey(s));
  });

  it('does not match full dataset with an empty train/test split', () => {
    const full = model({
      data_splitting_type: 'fulldataset',
      training_patient_ids: [],
      test_patient_ids: [],
    });
    const traintest = model({
      data_splitting_type: 'traintest',
      training_patient_ids: [],
      test_patient_ids: [],
    });

    expect(splitKey(full)).not.toBe(splitKey(traintest));
  });

  it('returns a string', () => {
    expect(typeof splitKey(model({}))).toBe('string');
  });
});

describe('differentSplitModelIDs', () => {
  const s = setup({
    data_splitting_type: 'traintest',
    training_patients: ['P1', 'P2', 'P3'],
    test_patients: ['P4'],
  });

  it('returns the IDs of the models trained on another split, in input order', () => {
    const models = [
      {
        id: 4,
        data_splitting_type: 'traintest',
        training_patient_ids: ['P1', 'P3', 'P2'],
        test_patient_ids: ['P4'],
      },
      {
        id: 2,
        data_splitting_type: 'traintest',
        training_patient_ids: ['P1', 'P2'],
        test_patient_ids: ['P3', 'P4'],
      },
      {
        id: 9,
        data_splitting_type: 'fulldataset',
        training_patient_ids: ['P1', 'P2', 'P3', 'P4'],
        test_patient_ids: null,
      },
      {
        id: 1,
        data_splitting_type: 'traintest',
        training_patient_ids: ['P2', 'P1', 'P3'],
        test_patient_ids: ['P4'],
      },
    ];

    expect(differentSplitModelIDs(models, s)).toEqual([2, 9]);
  });

  it('returns an empty array when every model matches', () => {
    const models = [
      {
        id: 4,
        data_splitting_type: 'traintest',
        training_patient_ids: ['P3', 'P2', 'P1'],
        test_patient_ids: ['P4'],
      },
    ];

    expect(differentSplitModelIDs(models, s)).toEqual([]);
  });

  it('returns an empty array for no models or no setup', () => {
    const models = [
      {
        id: 4,
        data_splitting_type: 'fulldataset',
        training_patient_ids: null,
        test_patient_ids: null,
      },
    ];
    expect(differentSplitModelIDs([], s)).toEqual([]);
    expect(differentSplitModelIDs(models, null)).toEqual([]);
    expect(differentSplitModelIDs(models, undefined)).toEqual([]);
  });
});
