import {
  MODEL_TYPES,
  OUTCOME_CLASSIFICATION,
  OUTCOME_SURVIVAL_EVENT,
  OUTCOME_SURVIVAL_TIME,
} from '../config/constants';

// Outcome (label category) helpers: label status, use by setups, names

const outcomeColumns = (labelType) =>
  labelType === MODEL_TYPES.SURVIVAL
    ? [OUTCOME_SURVIVAL_TIME, OUTCOME_SURVIVAL_EVENT]
    : [OUTCOME_CLASSIFICATION];

// Same rule as the backend's is_complete_label: every outcome column has a
// value that is not empty nor "Undefined"
export function isCompleteLabel(labelContent, labelType) {
  if (!labelContent || typeof labelContent !== 'object') return false;
  return outcomeColumns(labelType).every((column) => {
    const value = labelContent[column];
    if (value === undefined || value === null) return false;
    return !['', 'Undefined'].includes(String(value).trim());
  });
}

// Patients with a complete label, out of the outcome's patients
export function labelledCount(category) {
  const labels = (category && category.labels) || [];
  return {
    labelled: labels.filter((l) =>
      isCompleteLabel(l.label_content, category.label_type)
    ).length,
    total: labels.length,
  };
}

export function labelStatus(category) {
  const { labelled, total } = labelledCount(category);
  return labelled === 0 ? 'no labels yet' : `${labelled}/${total} labelled`;
}

// e.g. "clas (Classification) — 21/21 labelled · clas 80/20"
export function outcomeOptionLabel(category, setupNames = []) {
  const label = `${category.name} (${category.label_type}) — ${labelStatus(
    category
  )}`;
  return setupNames.length > 0 ? `${label} · ${setupNames.join(', ')}` : label;
}

// Outcomes used by the given setups first (with their setup names), then
// the others; each group keeps the outcomes' order
export function groupOutcomesByUse(categories, setups) {
  const used = [];
  const other = [];
  for (const category of categories || []) {
    const setupNames = (setups || [])
      .filter((s) => s.label_category_id === category.id)
      .map((s) => s.name);
    if (setupNames.length > 0) used.push({ category, setupNames });
    else other.push({ category, setupNames });
  }
  return { used, other };
}

// The outcome already named `name` (trimmed, case ignored), except exceptID
export function outcomeNamed(categories, name, exceptID = null) {
  const wanted = (name || '').trim().toLowerCase();
  if (!wanted) return null;
  return (
    (categories || []).find(
      (c) => c.id !== exceptID && c.name.trim().toLowerCase() === wanted
    ) || null
  );
}
