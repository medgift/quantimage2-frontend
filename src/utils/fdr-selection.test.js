import { fdrSelectionStep } from './fdr-selection';

const Q = [0.01, 0.05, 0.1, 0.2];
const list = (n) =>
  Array.from({ length: n }, (_, i) => ({ feature: `CT‑GTV‑f${i}` }));
// No feature at q 0.01 / 0.05, 18 at 0.1, 20 at 0.2
const RESULTS = [
  { features: [] },
  { features: [] },
  { features: list(18) },
  { features: list(20) },
];

describe('fdrSelectionStep', () => {
  it('applies the list of a q-value where features pass', () => {
    const step = fdrSelectionStep(RESULTS, 2, null, Q);
    expect(step.type).toBe('apply');
    expect(step.index).toBe(2);
    expect(step.featureIDs).toHaveLength(18);
  });

  it('first run with nothing at the default q: selection and slider stay, higher q suggested', () => {
    const step = fdrSelectionStep(RESULTS, 1, null, Q);
    expect(step).toMatchObject({ type: 'keep', index: 1, showAdvanced: true });
    expect(step.notice).toMatch('No feature passes at q = 0.05');
    expect(step.notice).toMatch('Try a higher q-value');
  });

  it('back to an empty q after applying one: the slider returns to the applied q', () => {
    const step = fdrSelectionStep(RESULTS, 0, 2, Q);
    expect(step).toMatchObject({ type: 'keep', index: 2 });
    expect(step.notice).toBe(
      'No feature passes at q = 0.01: the selection stays at q = 0.1.'
    );
  });

  it('nothing at any q-value: explains why, selection unchanged', () => {
    const empty = Q.map(() => ({ features: [] }));
    const step = fdrSelectionStep(empty, 1, null, Q);
    expect(step).toMatchObject({ type: 'keep', index: 1 });
    expect(step.notice).toMatch(
      'No feature passes FDR at any q-value up to 0.2'
    );
  });

  it('does nothing without results for that q-value', () => {
    expect(fdrSelectionStep([], 1, null, Q)).toEqual({ type: 'none' });
    expect(fdrSelectionStep(null, 1, null, Q)).toEqual({ type: 'none' });
  });
});
