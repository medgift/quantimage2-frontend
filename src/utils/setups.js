// Helpers for analysis setups (outcome + labels + data split of one
// extraction). The setup lives in the URL: /features/:albumID/setup/:setupID

// Same values as DATA_SPLITTING_TYPES in config/constants (not imported:
// constants pulls in feature-utils and csv-parse, keep this module pure)
const FULL_DATASET = 'fulldataset';
const TRAIN_TEST_SPLIT = 'traintest';

export const SETUP_KINDS = {
  STANDARD: 'standard',
  LEGACY: 'legacy',
  UNASSIGNED: 'unassigned',
};

const LEGACY_TABS = { outcome: 'setup', split: 'setup' };

const isMissing = (value) => value === null || value === undefined;

// Tabs that show the extraction itself, open even without a setup
export const NO_SETUP_TABS = ['overview', 'table'];

export function buildFeaturesPath({ albumID, setupID, collectionID, tab }) {
  if (isMissing(setupID))
    return NO_SETUP_TABS.includes(tab)
      ? `/features/${albumID}/setups/${tab}`
      : `/features/${albumID}/setups`;

  const collection = isMissing(collectionID)
    ? ''
    : `/collection/${collectionID}`;

  return `/features/${albumID}/setup/${setupID}${collection}/${
    tab || 'overview'
  }`;
}

// Where a setup opens: drafts on their Setup tab, others on the Overview;
// no setup → the "no setup yet" page
export function setupLandingPath(albumID, setup) {
  if (!setup) return buildFeaturesPath({ albumID, setupID: null });
  return buildFeaturesPath({
    albumID,
    setupID: setup.id,
    tab: isDraft(setup) ? 'setup' : 'overview',
  });
}

// Tabs of the URLs from before setups (Outcomes and Data Splitting were merged)
export function mapLegacyTab(tab) {
  if (!tab) return 'overview';
  return LEGACY_TABS[tab] || tab;
}

const newestFirst = (s1, s2) =>
  new Date(s2.created_at) - new Date(s1.created_at);

export function groupSetups(setups) {
  const all = setups || [];

  return {
    standard: all
      .filter((s) => s.kind === SETUP_KINDS.STANDARD)
      .sort(newestFirst),
    legacy: all.filter((s) => s.kind === SETUP_KINDS.LEGACY).sort(newestFirst),
    unassigned: all.find((s) => s.kind === SETUP_KINDS.UNASSIGNED) || null,
  };
}

// Setup opened by default for an extraction: the most recently updated one,
// the Unassigned setup only when there is nothing else
export function defaultSetup(setups, extractionID) {
  const ofExtraction = (setups || []).filter(
    (s) => s.feature_extraction_id === extractionID
  );
  const candidates = ofExtraction.filter(
    (s) => s.kind !== SETUP_KINDS.UNASSIGNED
  );

  if (candidates.length === 0)
    return ofExtraction.find((s) => s.kind === SETUP_KINDS.UNASSIGNED) || null;

  return candidates.reduce((latest, s) =>
    new Date(s.updated_at) > new Date(latest.updated_at) ? s : latest
  );
}

export function isDraft(setup) {
  return !!setup && setup.kind === SETUP_KINDS.STANDARD && !setup.locked_at;
}

export function isUnassigned(setup) {
  return !!setup && setup.kind === SETUP_KINDS.UNASSIGNED;
}

// Same rule as the backend's AnalysisSetup.split_key: every full-dataset
// split is equal; train/test splits compare their sorted patient lists.
// Accepts a model (training_patient_ids) or a setup (training_patients).
export function splitKey(obj) {
  if (obj.data_splitting_type === FULL_DATASET) return FULL_DATASET;

  const training = obj.training_patient_ids ?? obj.training_patients ?? [];
  const test = obj.test_patient_ids ?? obj.test_patients ?? [];

  return JSON.stringify([
    TRAIN_TEST_SPLIT,
    [...training].sort(),
    [...test].sort(),
  ]);
}

// Models trained on another split than their setup's (legacy mixed splits)
export function differentSplitModelIDs(models, setup) {
  if (!setup || !models) return [];

  const setupKey = splitKey(setup);
  return models.filter((m) => splitKey(m) !== setupKey).map((m) => m.id);
}
