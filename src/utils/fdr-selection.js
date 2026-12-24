// What choosing an FDR q-value does to the selection: it becomes the list of
// features passing at that q-value, empty included (the slider is free and
// always matches the selection; Undo goes back to before FDR).
//
// results: one entry per q-value, { features: [{ feature }, ...] }
export function fdrSelectionStep(results, index, thresholds) {
  const data = results && results[index];
  if (!data) return { type: 'none' };

  // The response only lists features that passed, so an empty list at every
  // q-value can also mean that no feature could be tested: nothing to apply,
  // the selection is unchanged and FDR doesn't count as run.
  if (results.every((result) => result.features.length === 0))
    return {
      type: 'keep',
      notice:
        `No feature passes FDR at any q-value up to ${
          thresholds[thresholds.length - 1]
        }, so the selection is unchanged. Either no feature is linked to the outcome, ` +
        `or none could be tested with it: for example fewer than 3 events, ` +
        `a class with fewer than 3 patients, or outcome values that are not numbers.`,
    };

  const featureIDs = data.features.map((f) => f.feature);
  if (featureIDs.length > 0) return { type: 'apply', featureIDs, notice: null };

  return {
    type: 'apply',
    featureIDs,
    showAdvanced: true,
    notice: `No feature passes at q = ${thresholds[index]}, so no feature is selected. Move the q-value slider higher, or use Undo to go back to the selection before FDR.`,
  };
}
