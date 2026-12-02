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
  it('selects the list of a q-value where features pass', () => {
    const step = fdrSelectionStep(RESULTS, 2, Q);
    expect(step.type).toBe('apply');
    expect(step.featureIDs).toHaveLength(18);
    expect(step.notice).toBeNull();
  });

  it('selects nothing at a q-value where nothing passes, and says what to do', () => {
    const step = fdrSelectionStep(RESULTS, 1, Q);
    expect(step).toMatchObject({
      type: 'apply',
      featureIDs: [],
      showAdvanced: true,
    });
    expect(step.notice).toMatch('No feature passes at q = 0.05');
    expect(step.notice).toMatch('Undo');
  });

  it('nothing at any q-value: selection unchanged, explains why', () => {
    const empty = Q.map(() => ({ features: [] }));
    const step = fdrSelectionStep(empty, 1, Q);
    expect(step.type).toBe('keep');
    expect(step.notice).toMatch(
      'No feature passes FDR at any q-value up to 0.2'
    );
  });

  it('does nothing without results for that q-value', () => {
    expect(fdrSelectionStep([], 1, Q)).toEqual({ type: 'none' });
    expect(fdrSelectionStep(null, 1, Q)).toEqual({ type: 'none' });
  });
});
