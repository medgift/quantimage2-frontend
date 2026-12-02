// What choosing an FDR q-value does to the selection. The selection always
// matches the slider: a q-value where no feature passes changes nothing, so
// the slider goes back to the q-value the selection came from (if any).
//
// results: one entry per q-value, { features: [{ feature }, ...] }
// index: the q-value chosen; appliedIndex: the q-value currently applied, or
// null when FDR has not changed the selection yet
export function fdrSelectionStep(results, index, appliedIndex, thresholds) {
  const data = results && results[index];
  if (!data) return { type: 'none' };

  if (data.features.length > 0)
    return {
      type: 'apply',
      index,
      featureIDs: data.features.map((f) => f.feature),
    };

  // The response only lists features that passed, so an empty list at every
  // q-value can also mean that no feature could be tested.
  if (results.every((result) => result.features.length === 0))
    return {
      type: 'keep',
      index: appliedIndex ?? index,
      notice:
        `No feature passes FDR at any q-value up to ${
          thresholds[thresholds.length - 1]
        }, so the selection is unchanged. Either no feature is linked to the outcome, ` +
        `or none could be tested with it: for example fewer than 3 events, ` +
        `a class with fewer than 3 patients, or outcome values that are not numbers.`,
    };

  return {
    type: 'keep',
    index: appliedIndex ?? index,
    showAdvanced: true,
    notice:
      appliedIndex === null || appliedIndex === undefined
        ? `No feature passes at q = ${thresholds[index]}. Try a higher q-value in the advanced results.`
        : `No feature passes at q = ${thresholds[index]}: the selection stays at q = ${thresholds[appliedIndex]}.`,
  };
}
