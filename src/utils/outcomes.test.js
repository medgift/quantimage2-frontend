import {
  groupOutcomesByUse,
  isCompleteLabel,
  labelledCount,
  labelStatus,
  outcomeNamed,
  outcomeOptionLabel,
} from './outcomes';

// constants.js pulls in feature-utils, which needs csv-parse
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });

const label = (patient_id, label_content) => ({ patient_id, label_content });

describe('isCompleteLabel', () => {
  it.each([
    [{ Outcome: '1' }, 'Classification', true],
    [{ Outcome: 0 }, 'Classification', true],
    [{ Outcome: '' }, 'Classification', false],
    [{ Outcome: ' Undefined ' }, 'Classification', false],
    [{}, 'Classification', false],
    [null, 'Classification', false],
    [{ Time: '12', Event: '1' }, 'Survival', true],
    [{ Time: '12', Event: '' }, 'Survival', false],
    [{ Time: '', Event: '0' }, 'Survival', false],
  ])('%j as %s → %s', (content, type, expected) => {
    expect(isCompleteLabel(content, type)).toBe(expected);
  });
});

describe('labelledCount / labelStatus', () => {
  it('counts complete labels out of all patients', () => {
    const category = {
      label_type: 'Classification',
      labels: [
        label('P1', { Outcome: '1' }),
        label('P2', { Outcome: '' }),
        label('P3', { Outcome: '0' }),
      ],
    };
    expect(labelledCount(category)).toEqual({ labelled: 2, total: 3 });
    expect(labelStatus(category)).toBe('2/3 labelled');
  });

  it('says "no labels yet" when nothing is labelled', () => {
    expect(
      labelStatus({
        label_type: 'Survival',
        labels: [label('P1', { Time: '', Event: '' })],
      })
    ).toBe('no labels yet');
    expect(labelStatus({ label_type: 'Classification', labels: [] })).toBe(
      'no labels yet'
    );
  });
});

describe('groupOutcomesByUse', () => {
  it('puts the outcomes used by setups first, with the setup names', () => {
    const a = { id: 1, name: 'a' };
    const b = { id: 2, name: 'b' };
    const c = { id: 3, name: 'c' };
    const setups = [
      { id: 10, name: 'S1', label_category_id: 2 },
      { id: 11, name: 'S2', label_category_id: 2 },
      { id: 12, name: 'U', label_category_id: null },
    ];
    expect(groupOutcomesByUse([a, b, c], setups)).toEqual({
      used: [{ category: b, setupNames: ['S1', 'S2'] }],
      other: [
        { category: a, setupNames: [] },
        { category: c, setupNames: [] },
      ],
    });
  });

  it('handles missing lists', () => {
    expect(groupOutcomesByUse(null, null)).toEqual({ used: [], other: [] });
  });
});

describe('outcomeNamed', () => {
  const categories = [
    { id: 1, name: 'clas' },
    { id: 2, name: 'HPV' },
  ];

  it('finds a name ignoring case and spaces', () => {
    expect(outcomeNamed(categories, '  hpv ')).toBe(categories[1]);
  });

  it('ignores the excepted outcome (renaming to its own name)', () => {
    expect(outcomeNamed(categories, 'clas', 1)).toBeNull();
  });

  it('returns null for an empty or a new name', () => {
    expect(outcomeNamed(categories, '  ')).toBeNull();
    expect(outcomeNamed(categories, 'survival')).toBeNull();
  });
});

describe('outcomeOptionLabel', () => {
  const category = {
    name: 'hpv',
    label_type: 'Classification',
    labels: [{ patient_id: 'P1', label_content: { Outcome: '1' } }],
  };

  it('shows the name, type and label status', () => {
    expect(outcomeOptionLabel(category)).toBe(
      'hpv (Classification) — 1/1 labelled'
    );
  });

  it('adds the setups that use it', () => {
    expect(outcomeOptionLabel(category, ['A', 'B'])).toBe(
      'hpv (Classification) — 1/1 labelled · A, B'
    );
  });
});
