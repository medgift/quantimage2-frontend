import {
  MODEL_TYPES,
  OUTCOME_CLASSIFICATION,
  OUTCOME_SURVIVAL_EVENT,
} from '../config/constants';

// Label counts of an outcome over some patients: per class for
// classification, Events / Censored for survival

export function outcomeCounts(labelCategory, patientIDs) {
  const included = new Set(patientIDs);
  const labels = labelCategory.labels.filter((l) => included.has(l.patient_id));

  if (labelCategory.label_type === MODEL_TYPES.SURVIVAL) {
    let events = 0;
    let censored = 0;
    for (const { label_content } of labels) {
      const event = String(label_content[OUTCOME_SURVIVAL_EVENT])
        .trim()
        .toLowerCase();
      // Numeric values may come as "1", "1.0", 1...
      const value = event === '' ? NaN : Number(event);
      if (event === 'true' || value === 1) events++;
      else if (event === 'false' || value === 0) censored++;
    }
    return { Events: events, Censored: censored };
  }

  const counts = {};
  for (const { label_content } of labels) {
    const outcome = label_content[OUTCOME_CLASSIFICATION];
    if (outcome === undefined || outcome === null || outcome === '') continue;
    counts[outcome] = (counts[outcome] || 0) + 1;
  }
  return counts;
}
