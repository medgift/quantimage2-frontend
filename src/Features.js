import React, {
  useContext,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import fileDownload from 'js-file-download';
import { useNavigate, useParams } from 'react-router-dom';
import { useAlert } from 'react-alert';

import Backend from './services/backend';
import {
  Button,
  Form,
  FormGroup,
  Input,
  InputGroup,
  InputGroupAddon,
  Label,
  Nav,
  NavItem,
  NavLink,
  Spinner,
  TabContent,
  TabPane,
} from 'reactstrap';

import _ from 'lodash';

import { useKeycloak } from '@react-keycloak/web';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import Train, {
  MODALITY_FIELD,
  NON_FEATURE_FIELDS,
  PATIENT_ID_FIELD,
  ROI_FIELD,
} from './Train';
import RadiomicsFeatureTable from './components/FeatureTable';
import classnames from 'classnames';

import './Features.css';
import CollectionSelection from './components/CollectionSelection';
import Kheops from './services/kheops';
import Visualisation, { FEATURE_ID_SEPARATOR } from './Visualisation';
import { makeClinicalFeatureId } from './utils/clinical-feature-id';
import Outcomes from './Outcomes';
import ClinicalFeatures from './ClinicalFeatures';
import ModelOverview from './ModelOverview';
import {
  CLASSIFICATION_OUTCOMES,
  DATA_SPLITTING_DEFAULT_TRAINING_SPLIT,
  MODEL_TYPES,
  PATIENT_FIELDS,
  SURVIVAL_OUTCOMES,
  TRAIN_TEST_SPLIT_TYPES,
} from './config/constants';
import DataSplitting from './DataSplitting';
import ExtractionSummary from './components/ExtractionSummary';
import { outcomeCounts } from './utils/outcome-counts';
import { UnlabelledPatientsTitle } from './components/UnlabelledPatientsTitle';
import useExitPrompt from './utils/useExitPrompt';
import { TrainingContext, TRAINING_STATES } from './context/TrainingContext';
import SetupSelection from './components/SetupSelection';
import SetupPanel, { SetupGuide } from './components/SetupPanel';
import { labelledCount } from './utils/outcomes';
import NewSetupModal from './components/NewSetupModal';
import CopySetupModal from './components/CopySetupModal';
import CopyCollectionModal from './components/CopyCollectionModal';
import {
  buildFeaturesPath,
  defaultSetup,
  isDraft,
  isUnassigned,
  setupLandingPath,
  NO_SETUP_TABS,
} from './utils/setups';

// Tabs available before a setup is locked / in the Unassigned setup
const DRAFT_TABS = ['overview', 'table', 'setup', 'clinical-features'];
const UNASSIGNED_TABS = ['overview', 'table'];

function Features() {
  const { keycloak } = useKeycloak();
  const navigate = useNavigate();

  // useAlert returns a new object whenever the alert provider re-renders, so
  // effects read it through a ref instead of re-running because of it.
  const alert = useAlert();
  const alertRef = useRef(alert);
  useEffect(() => {
    alertRef.current = alert;
  });

  // Check if the user is an "alternative" user, i.e. with no visualization features
  const isAlternativeUser = useMemo(
    () => checkIsAlternativeUser(keycloak.idTokenParsed),
    [keycloak.idTokenParsed]
  );

  // Get params from the URL (no setupID: the "no setup yet" page)
  const { albumID, setupID, collectionID, tab: tabParam } = useParams();
  const tab = setupID ? tabParam : tabParam || 'setup';
  // Read where only the current tab is needed, without re-running effects
  const tabRef = useRef(tab);
  tabRef.current = tab;
  // `navigate` changes identity with every URL change (React Router 6.8):
  // effects that only navigate on error read it from here, so a tab switch
  // doesn't re-run them (re-fetching the collection would hand Visualisation
  // a new collection object and reset an unsaved selection)
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  // Setup / collection currently in the URL: responses to requests made for
  // another one (switched in the meantime) are dropped
  const urlRef = useRef({ setupID, collectionID });
  urlRef.current = { setupID, collectionID };
  const isStale = useCallback(
    (requestedSetupID, requestedCollectionID) =>
      urlRef.current.setupID !== requestedSetupID ||
      (requestedCollectionID !== undefined &&
        urlRef.current.collectionID !== requestedCollectionID),
    []
  );

  // Album & extraction
  const [album, setAlbum] = useState(null);
  const [featureExtractionID, setFeatureExtractionID] = useState(null);
  const [featureExtraction, setFeatureExtraction] = useState(null);
  const [featuresTabular, setFeaturesTabular] = useState(null);
  const [featuresChart, setFeaturesChart] = useState(null);

  // Collection management
  const [collections, setCollections] = useState(null);
  const [activeCollectionName, setActiveCollectionName] = useState('');

  // Analysis setups of the latest extraction (the selected one is in the URL)
  const [setups, setSetups] = useState(null);
  const [isNewSetupOpen, setIsNewSetupOpen] = useState(false);
  const [copySetupState, setCopySetupState] = useState({
    isOpen: false,
    source: null,
  });
  const [collectionToCopy, setCollectionToCopy] = useState(null);

  // Outcomes management
  const [labelCategories, setLabelCategories] = useState(null);

  // Models management
  const [allModels, setAllModels] = useState([]); // For ModelOverview tab
  // Collection / model counts first loaded for the setup, to keep the setup
  // JSON's n_collections / n_models up to date with what is created since
  const [loadedCounts, setLoadedCounts] = useState({});

  // Training/Test split
  const [nbTrainingPatients, setNbTrainingPatients] = useState(null);
  const [patients, setPatients] = useState(null); // { training: [...], test: [...] }

  // Loading / Saving state
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingLabels, setIsSavingLabels] = useState(false);
  const [isSavingCollectionName, setIsSavingCollectionName] = useState(false);
  const [isDeletingCollection, setIsDeletingCollection] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Pending Changes (unsaved feature selection of the Visualisation tab)
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  // The selection itself is kept in a ref: Visualisation updates it on every
  // click, and only the Train tab reads it. Train is rendered only while
  // tab === 'train' (Visualisation can't change the selection then), and a
  // tab switch re-renders this page, so Train always gets the latest one.
  const pendingFeatureIDsRef = useRef(null);
  const setPendingFeatureIDs = useCallback((featureIDs) => {
    pendingFeatureIDsRef.current = featureIDs;
  }, []);

  // Clinical Features
  let [clinicalFeatureFiles, setClinicalFeatureFiles] = useState(null);
  let [clinicalFeaturesDefinitions, setClinicalFeaturesDefinitions] =
    useState(null);
  let [clinicalFeaturesValues, setClinicalFeaturesValues] = useState(null);
  let [clinicalFeaturesUniqueValues, setClinicalFeaturesUniqueValues] =
    useState(null);
  const [clinicalFeaturesError, setClinicalFeaturesError] = useState(null);

  // Keyed by canonical clinical feature id `<file_id>::<name>` so two CSVs
  // with the same column name don't collide.
  const formattedClinicalFeaturesDefinitions = useMemo(() => {
    if (
      !clinicalFeaturesDefinitions ||
      clinicalFeaturesDefinitions.length === 0
    )
      return {};

    return clinicalFeaturesDefinitions.reduce((acc, curr) => {
      const key = makeClinicalFeatureId(
        curr.clinical_feature_file_id,
        curr.name
      );
      acc[key] = curr;
      return acc;
    }, {});
  }, [clinicalFeaturesDefinitions]);

  // Deal with refreshing page when there are pending changes
  const [, setShowExitPrompt] = useExitPrompt(false);

  //NOTE: this similar to componentWillUnmount()
  useEffect(() => {
    return () => {
      setShowExitPrompt(false);
    };
  }, [setShowExitPrompt]);

  useEffect(() => {
    setShowExitPrompt(hasPendingChanges);
  }, [setShowExitPrompt, hasPendingChanges]);

  const currentSetup = useMemo(
    () =>
      setups && setupID ? setups.find((s) => s.id === +setupID) || null : null,
    [setups, setupID]
  );

  // The outcome is the setup's
  const selectedLabelCategory = useMemo(
    () =>
      currentSetup && labelCategories
        ? labelCategories.find(
            (c) => c.id === currentSetup.label_category_id
          ) || null
        : null,
    [currentSetup, labelCategories]
  );

  const setupIsDraft = isDraft(currentSetup);
  const setupIsUnassigned = isUnassigned(currentSetup);

  // Why a tab is not available (null when it is)
  const tabBlockedReason = (targetTab) => {
    if (!setupID)
      return targetTab === 'setup' || NO_SETUP_TABS.includes(targetTab)
        ? null
        : 'Create or copy a setup first';
    if (!currentSetup) return null; // still loading
    if (setupIsUnassigned && !UNASSIGNED_TABS.includes(targetTab))
      return 'Not available in the Unassigned setup: copy its collections to a locked setup';
    if (setupIsDraft && !DRAFT_TABS.includes(targetTab))
      return 'Lock the setup first';
    return null;
  };

  // Get current collection
  const currentCollection = useMemo(() => {
    return collections && collectionID
      ? collections.find((c) => c.collection.id === +collectionID)
      : null;
  }, [collections, collectionID]);

  // Filter tabular features by collection features
  let filteredFeaturesTabular = useMemo(() => {
    if (!featuresTabular) return null;

    if (!currentCollection) return featuresTabular;

    const filteredFeatures = featuresTabular
      .filter((f) => {
        let featureModality = f[MODALITY_FIELD];
        let featureROI = f[ROI_FIELD];

        for (let featureName in _.omit(f, [MODALITY_FIELD, ROI_FIELD])) {
          if (
            currentCollection.collection.feature_ids.includes(
              `${featureModality}${FEATURE_ID_SEPARATOR}${featureROI}${FEATURE_ID_SEPARATOR}${featureName}`
            )
          )
            return true;
        }

        return false;
      })
      .map((f) =>
        _.pickBy(f, (value, key) => {
          if (NON_FEATURE_FIELDS.includes(key)) return true;

          let featureModality = f[MODALITY_FIELD];
          let featureROI = f[ROI_FIELD];

          if (
            currentCollection.collection.feature_ids.includes(
              `${featureModality}${FEATURE_ID_SEPARATOR}${featureROI}${FEATURE_ID_SEPARATOR}${key}`
            )
          )
            return true;

          return false;
        })
      );

    return filteredFeatures;
  }, [currentCollection, featuresTabular]);

  // Get all patient IDs from the features
  let allPatients = useMemo(() => {
    if (!featuresTabular) return null;

    return Array.from(new Set(featuresTabular.map((f) => f.PatientID)));
  }, [featuresTabular]);

  // Compute unlabelled patients
  const unlabelledPatients = useMemo(() => {
    if (!selectedLabelCategory || !allPatients) return null;

    let unlabelled = [];
    let dataLabels = selectedLabelCategory.labels;

    let outcomeColumns =
      selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
        ? CLASSIFICATION_OUTCOMES
        : SURVIVAL_OUTCOMES;

    for (let patientID of allPatients) {
      let patientLabel = dataLabels.find((l) => l.patient_id === patientID);

      // No label exists for the patient OR
      // one of the outcome columns is an empty string OR
      // one of the outcome columns is missing
      if (
        !patientLabel ||
        Object.keys(patientLabel.label_content).some(
          (column) => patientLabel.label_content[column] === ''
        ) ||
        outcomeColumns.some(
          (column) => !Object.keys(patientLabel.label_content).includes(column)
        )
      )
        unlabelled.push(patientID);
    }

    return unlabelled;
  }, [selectedLabelCategory, allPatients]);

  // Compute data points based on features
  let dataPoints = useMemo(() => {
    if (!featuresTabular) return null;

    if (!selectedLabelCategory) return allPatients;

    // Remove unlabelled patients from the data points
    if (unlabelledPatients && unlabelledPatients.length > 0) {
      return allPatients.filter(
        (patientID) => !unlabelledPatients.includes(patientID)
      );
    }

    return allPatients;
  }, [allPatients, selectedLabelCategory, featuresTabular, unlabelledPatients]);

  // Get outcomes based on the current label category & filter by data points
  let outcomes = useMemo(() => {
    if (selectedLabelCategory && dataPoints) {
      return selectedLabelCategory.labels.filter((l) =>
        dataPoints.includes(l.patient_id)
      );
    }

    return null;
  }, [selectedLabelCategory, dataPoints]);

  // Compute patients (stratified)
  const computePatients = useCallback(() => {
    let trainingPatients;

    if (nbTrainingPatients === 0 || !outcomes || outcomes.length === 0) {
      return { training: null, test: null };
    }

    let filteredOutcomes = outcomes.filter((o) =>
      dataPoints.includes(o.patient_id)
    );

    // Stratify selection of patients (by Outcome for Classification, Event for Survival)
    let groupByCriteria =
      selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
        ? 'label_content.Outcome'
        : 'label_content.Event';

    trainingPatients = _(filteredOutcomes)
      .groupBy(groupByCriteria)
      .map((v) =>
        _.sampleSize(
          v,
          Math.floor(v.length * (nbTrainingPatients / dataPoints.length))
        )
      )
      .flatten()
      .map((v) => v.patient_id)
      .value();

    let nbMaxTrainingPatients = Math.min(nbTrainingPatients, dataPoints.length);

    // Fill up with another patient if split does not produce exact number of requested patients
    if (trainingPatients.length < nbMaxTrainingPatients) {
      trainingPatients.push(
        _.sample(_.difference(dataPoints, trainingPatients))
      );
    }

    let testPatients = _.difference(dataPoints, trainingPatients);

    return { training: trainingPatients, test: testPatients };
  }, [dataPoints, nbTrainingPatients, outcomes, selectedLabelCategory]);

  // Get album
  useEffect(() => {
    async function getAlbum() {
      try {
        let album = await Kheops.album(keycloak.token, albumID);
        setAlbum(album);
      } catch (err) {
        //setKheopsError(true);
        console.error(err);
      }
    }

    getAlbum();
  }, [albumID, keycloak.token]);

  // Collections known locally for the setup (e.g. just saved, not yet listed
  // by a refetch), read by the effect below without re-running it
  const localCollectionsRef = useRef({ setupID: null, collections: [] });
  useEffect(() => {
    localCollectionsRef.current = { setupID, collections: collections || [] };
  });

  // Get the setup's collections
  useEffect(() => {
    async function getCollections() {
      const collections = await Backend.collectionsByExtraction(
        keycloak.token,
        featureExtractionID,
        setupID
      );
      if (isStale(setupID, collectionID)) return;

      // Get more details for current collection
      let finalCollections = [...collections];
      if (collectionID) {
        const index = finalCollections.findIndex(
          (c) => c.collection.id === +collectionID
        );
        const local = localCollectionsRef.current;
        const localCollection =
          local.setupID === setupID
            ? local.collections.find((c) => c.collection.id === +collectionID)
            : undefined;
        let belongsToSetup = index !== -1 || localCollection !== undefined;
        try {
          const collectionDetails = await Backend.collectionDetails(
            keycloak.token,
            collectionID
          );
          const detailsSetupID = collectionDetails?.collection?.setup_id;
          if (detailsSetupID !== undefined && detailsSetupID !== +setupID)
            belongsToSetup = false;

          if (!belongsToSetup)
            alertRef.current.error(
              `Collection ${collectionID} is not part of this setup`
            );
          else if (collectionDetails && index !== -1)
            finalCollections.splice(index, 1, collectionDetails);
          else if (index === -1)
            finalCollections.push(collectionDetails || localCollection);
        } catch (err) {
          belongsToSetup = false;
          alertRef.current.error(err.message);
        }

        // Deleted or from another setup: show the setup's "All features"
        if (!belongsToSetup)
          navigateRef.current(
            buildFeaturesPath({ albumID, setupID, tab: tabRef.current }),
            { replace: true }
          );
      }

      if (isStale(setupID, collectionID)) return;
      setCollections(finalCollections);
      setLoadedCounts((counts) =>
        counts.collectionsSetupID === setupID
          ? counts
          : {
              ...counts,
              collectionsSetupID: setupID,
              collections: finalCollections.length,
            }
      );
    }
    if (featureExtractionID && setupID)
      getCollections().catch((err) => alertRef.current.error(err.message));
    else if (featureExtractionID) setCollections([]);
  }, [
    isStale,
    featureExtractionID,
    setupID,
    collectionID,
    keycloak.token,
    albumID,
  ]);

  // Fetch label categories
  useEffect(() => {
    async function fetchLabelCategories() {
      let labelCategories = await Backend.labelCategories(
        keycloak.token,
        albumID
      );
      setLabelCategories(labelCategories);
    }

    if (albumID) fetchLabelCategories();
  }, [albumID, keycloak.token]);

  // Set active collection name
  useEffect(() => {
    if (collections && collectionID && currentCollection) {
      setActiveCollectionName(currentCollection.collection.name);
    }
  }, [collectionID, collections, currentCollection, keycloak.token]);

  // Get feature extraction
  useEffect(() => {
    async function getExtraction() {
      setIsLoading(true);

      const latestExtraction = await Backend.extractions(
        keycloak.token,
        albumID
      );

      setFeatureExtractionID(latestExtraction.id);
      setFeatureExtraction(latestExtraction);
    }

    getExtraction();
  }, [albumID, keycloak.token]);

  // Get the extraction's setups
  useEffect(() => {
    if (!featureExtractionID) return;

    Backend.setupsByExtraction(keycloak.token, featureExtractionID)
      .then(setSetups)
      .catch((err) => {
        setSetups([]);
        alertRef.current.error(err.message);
      });
  }, [featureExtractionID, keycloak.token]);

  // Refresh the opened setup: its counts of collections and models
  // (n_collections / n_models, computed by the backend) may have changed
  useEffect(() => {
    if (!setupID) return;

    let cancelled = false;
    (async () => {
      try {
        const fresh = await Backend.setup(keycloak.token, setupID);
        if (cancelled || !fresh || fresh.id !== +setupID) return;
        setSetups((all) =>
          all ? all.map((s) => (s.id === fresh.id ? fresh : s)) : all
        );
      } catch (err) {
        // Not found etc. is handled with the setups list
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [setupID, keycloak.token]);

  // A setup that isn't one of this extraction's (deleted, other user, older
  // extraction): go to the default setup instead
  useEffect(() => {
    if (setups && setupID && !currentSetup) {
      alertRef.current.error(`Analysis setup ${setupID} not found`);
      const fallback = defaultSetup(setups, featureExtractionID);
      navigate(setupLandingPath(albumID, fallback), { replace: true });
    }
  }, [setups, setupID, currentSetup, featureExtractionID, albumID, navigate]);

  // The "no setup yet" page (e.g. reached with Back) once setups exist
  useEffect(() => {
    if (setupID || !setups || setups.length === 0) return;

    const fallback = defaultSetup(setups, featureExtractionID);
    if (!fallback) return;
    // Overview / Feature Table stay where they are, in the setup
    navigate(
      NO_SETUP_TABS.includes(tab)
        ? buildFeaturesPath({ albumID, setupID: fallback.id, tab })
        : setupLandingPath(albumID, fallback),
      { replace: true }
    );
  }, [setupID, setups, featureExtractionID, albumID, tab, navigate]);

  // A tab the setup doesn't offer (e.g. Train on a draft): show an allowed one
  const currentTabBlocked = !!tab && tabBlockedReason(tab) !== null;
  useEffect(() => {
    if (!currentTabBlocked) return;

    navigate(
      buildFeaturesPath({
        albumID,
        setupID,
        collectionID,
        tab: setupIsUnassigned ? 'overview' : 'setup',
      }),
      { replace: true }
    );
  }, [
    currentTabBlocked,
    setupIsUnassigned,
    albumID,
    setupID,
    collectionID,
    navigate,
  ]);

  // The unsaved selection belongs to the setup it was made in
  useEffect(() => {
    setHasPendingChanges(false);
    setPendingFeatureIDs(null);
  }, [setupID, setPendingFeatureIDs]);

  // Get features
  useEffect(() => {
    async function getFeatures() {
      setIsLoading(true);

      let { featuresChart, featuresTabular } =
        await Backend.extractionFeatureDetails(
          keycloak.token,
          featureExtractionID,
          setupID
        );
      if (isStale(setupID)) return;

      setFeaturesTabular(featuresTabular);
      setFeaturesChart(featuresChart);
    }

    if (featureExtractionID)
      getFeatures().catch((err) => {
        // Don't leave the page on its spinner
        setIsLoading(false);
        alertRef.current.error(err.message);
      });
  }, [featureExtractionID, setupID, keycloak.token, isStale]);

  // Get clinical features
  useEffect(() => {
    async function fetchClinicalFeatures() {
      try {
        let [files, clinicalFeatures, clinicalFeaturesDefinitions] =
          await Promise.all([
            Backend.listClinicalFeatureFiles(keycloak.token, albumID),
            Backend.loadClinicalFeatures(keycloak.token, dataPoints, albumID),
            Backend.loadClinicalFeatureDefinitions(keycloak.token, albumID),
          ]);

        setClinicalFeatureFiles(files);
        setClinicalFeaturesDefinitions(clinicalFeaturesDefinitions);
        setClinicalFeaturesValues(clinicalFeatures);
        setClinicalFeaturesError(null);
      } catch (err) {
        // Without definitions the Visualisation and Clinical Features tabs
        // would wait forever, so they show this error instead.
        console.error('Could not load clinical features', err);
        const message = err?.message || String(err);
        setClinicalFeaturesError(message);
        alertRef.current.error(`Could not load clinical features: ${message}`);
      } finally {
        setIsLoading(false);
      }
    }

    if (dataPoints) fetchClinicalFeatures();
  }, [keycloak.token, albumID, dataPoints]);

  // Get unique values from clinical features
  useEffect(() => {
    async function fetchUniqueValues() {
      let clinicalFeaturesUniqueValues =
        await Backend.clinicalFeaturesUniqueValues(
          keycloak.token,
          clinicalFeaturesValues,
          formattedClinicalFeaturesDefinitions
        );

      setClinicalFeaturesUniqueValues(clinicalFeaturesUniqueValues);
    }
    if (
      clinicalFeaturesValues &&
      formattedClinicalFeaturesDefinitions &&
      Object.keys(formattedClinicalFeaturesDefinitions).length > 0
    ) {
      fetchUniqueValues();
    }
  }, [
    keycloak.token,
    clinicalFeaturesValues,
    formattedClinicalFeaturesDefinitions,
    albumID,
  ]);

  // Get models
  // Define getModels outside so it can be called from multiple places
  const getModels = React.useCallback(async () => {
    if (!setupID) {
      setAllModels([]);
      return;
    }

    // Models of the setup (all its collections), newest first
    const setupModels = await Backend.models(keycloak.token, albumID, setupID);
    if (isStale(setupID)) return;

    setupModels.sort(
      (m1, m2) => new Date(m2.created_at) - new Date(m1.created_at)
    );
    setAllModels(setupModels);
    setLoadedCounts((counts) =>
      counts.modelsSetupID === setupID
        ? counts
        : { ...counts, modelsSetupID: setupID, models: setupModels.length }
    );
  }, [keycloak.token, albumID, setupID, isStale]);

  // Models of the current collection / "All features"
  const models = useMemo(
    () =>
      allModels.filter((m) =>
        collectionID
          ? m.feature_collection_id === +collectionID
          : m.feature_collection_id === null
      ),
    [allModels, collectionID]
  );

  // Fetch models on mount and when dependencies change
  useEffect(() => {
    if (albumID && featureExtractionID)
      getModels().catch((err) => alertRef.current.error(err.message));
  }, [getModels, albumID, featureExtractionID]);

  // Refresh models when switching to the "All Models" tab
  useEffect(() => {
    if (tab === 'models' && albumID && featureExtractionID) {
      getModels().catch((err) => alertRef.current.error(err.message));
    }
  }, [tab, albumID, featureExtractionID, getModels]);

  // Get classes of a tab
  const getTabClassName = (targetTab) => {
    return classnames({
      active: tab === targetTab,
      disabled: tabBlockedReason(targetTab) !== null,
      'text-danger': unlabelledPatients?.length > 0 && dataPoints.length === 0,
      'text-warning': unlabelledPatients?.length > 0 && dataPoints.length > 0,
    });
  };

  // Get symbol of a tab
  const getTabSymbol = () => {
    return unlabelledPatients?.length > 0 ? (
      unlabelledPatients.length === dataPoints.length ? (
        <>
          <FontAwesomeIcon icon="exclamation-circle" />{' '}
        </>
      ) : (
        <>
          <FontAwesomeIcon icon="exclamation-triangle" />{' '}
        </>
      )
    ) : null;
  };

  // Toggle active
  const toggle = (newTab) => {
    if (newTab !== tab && tabBlockedReason(newTab) === null) {
      navigate(
        buildFeaturesPath({ albumID, setupID, collectionID, tab: newTab })
      );
    }
  };

  // Determine available Modalities, ROIs & Patients (for filtering)
  let metadataColumns = useMemo(() => {
    if (featuresTabular)
      return featuresTabular.reduce(
        (acc, currentRow) => {
          if (!acc[MODALITY_FIELD].includes(currentRow[MODALITY_FIELD]))
            acc[MODALITY_FIELD].push(currentRow[MODALITY_FIELD]);

          if (!acc[ROI_FIELD].includes(currentRow[ROI_FIELD]))
            acc[ROI_FIELD].push(currentRow[ROI_FIELD]);

          if (!acc[PATIENT_ID_FIELD].includes(currentRow[PATIENT_ID_FIELD]))
            acc[PATIENT_ID_FIELD].push(currentRow[PATIENT_ID_FIELD]);

          acc[MODALITY_FIELD].sort();
          acc[ROI_FIELD].sort();
          acc[PATIENT_ID_FIELD].sort();

          return acc;
        },
        { [MODALITY_FIELD]: [], [ROI_FIELD]: [], [PATIENT_ID_FIELD]: [] }
      );
  }, [featuresTabular]);

  // Set training & test patients
  useEffect(() => {
    let trainingPatients;
    let testPatients;

    if (!dataPoints) {
      setPatients(null);
      return;
    }

    // The split is the setup's (collections share it)
    if (currentSetup) {
      trainingPatients = currentSetup.training_patients;
      testPatients = currentSetup.test_patients;
    }

    if (trainingPatients === null || trainingPatients === undefined) {
      setNbTrainingPatients(
        Math.round(dataPoints.length * DATA_SPLITTING_DEFAULT_TRAINING_SPLIT)
      );
      setPatients({ training: null, test: null });
    } else {
      setPatients({ training: trainingPatients, test: testPatients });
      setNbTrainingPatients(trainingPatients.length);
    }
  }, [currentSetup, dataPoints]);

  // Handle download features click
  const handleDownloadFeaturesClick = async (e) => {
    e.preventDefault();
    setIsDownloading(true);

    let { filename, content } = collectionID
      ? await Backend.downloadCollection(keycloak.token, collectionID)
      : await Backend.downloadExtraction(keycloak.token, featureExtractionID);

    fileDownload(content, filename);

    setIsDownloading(false);
  };

  // Handle download configuration click
  const handleDownloadConfigurationClick = async () => {
    let { filename, content } = await Backend.downloadConfiguration(
      keycloak.token,
      featureExtractionID
    );

    fileDownload(content, filename);
  };

  // Handle change of active collection name
  const handleActiveCollectionNameChange = (e) => {
    setActiveCollectionName(e.target.value);
  };

  // Handle renaming of existing collection
  const handleSaveCollectionNameClick = async (e) => {
    e.preventDefault();
    setIsSavingCollectionName(true);

    await updateCollection({ name: activeCollectionName });

    setIsSavingCollectionName(false);
  };

  // Handle deleting collection
  const handleDeleteCollectionClick = async (e) => {
    e.preventDefault();
    setIsDeletingCollection(true);
    try {
      await Backend.deleteCollection(keycloak.token, collectionID);
    } catch (err) {
      alert.error(err.message);
      return;
    } finally {
      setIsDeletingCollection(false);
    }

    // Remove deleted collection and redirect to original feature set
    setCollections((c) => {
      let collections = [...c];

      let collectionToDeleteIndex = collections.findIndex(
        (c) => c.collection.id === +collectionID
      );
      collections.splice(collectionToDeleteIndex, 1);

      return collections;
    });

    navigate(buildFeaturesPath({ albumID, setupID, tab: 'overview' }));
  };

  // Feature IDs (modality‑ROI‑feature) shown in the Overview, as in the
  // Feature Selection tree
  const overviewFeatureIDs = useMemo(() => {
    if (collectionID && currentCollection)
      return currentCollection.collection.feature_ids;
    if (!featuresChart) return null;

    return Array.from(new Set(featuresChart.map((f) => f.FeatureID)));
  }, [collectionID, currentCollection, featuresChart]);

  // Number of features an "All features" training uses: the radiomics ones and
  // the album's clinical ones (the backend keeps one per name across CSVs).
  // While the clinical ones are unknown (loading or failed) it is the radiomics
  // count, a minimum. null while the radiomics ones are unknown.
  const nAllFeatures = useMemo(() => {
    if (collectionID || !overviewFeatureIDs) return null;

    return (
      overviewFeatureIDs.length +
      new Set((clinicalFeaturesDefinitions || []).map((d) => d.name)).size
    );
  }, [collectionID, overviewFeatureIDs, clinicalFeaturesDefinitions]);

  // Data splitting of the setup
  const dataSplittingType = currentSetup
    ? currentSetup.data_splitting_type
    : null;

  const updateDataSplittingType = async (newDataSplittingType) => {
    await updateSetupFields({
      data_splitting_type: newDataSplittingType,
      train_test_split_type: TRAIN_TEST_SPLIT_TYPES.AUTO,
    });
  };

  const trainTestSplitType = currentSetup
    ? currentSetup.train_test_split_type
    : null;

  const updateTrainTestSplitType = async (newTrainTestSplitType) => {
    await updateSetupFields({
      train_test_split_type: newTrainTestSplitType,
    });
  };

  // Transfer patients manually between training <-> test
  const transferPatients = async (patientsToTransfer, source, destination) => {
    console.log(
      `transferring`,
      patientsToTransfer,
      'from',
      source,
      'to',
      destination
    );

    let newTrainingPatients;
    let newTestPatients;

    if (source === PATIENT_FIELDS.TRAINING) {
      newTrainingPatients = _.difference(patients.training, patientsToTransfer);
      newTestPatients = [...patients.test, ...patientsToTransfer];
    } else if (source === PATIENT_FIELDS.TEST) {
      newTestPatients = _.difference(patients.test, patientsToTransfer);
      newTrainingPatients = [...patients.training, ...patientsToTransfer];
    } else {
      console.log('Invalid source for patient transfer');
    }

    await updateSetupFields({
      [PATIENT_FIELDS.TRAINING]: newTrainingPatients,
      [PATIENT_FIELDS.TEST]: newTestPatients,
    });
  };

  // A model trained from the Train tab also belongs to the setup's models
  // (models deleted since stay out: the registry still holds them)
  const deletedModelIDsRef = useRef(new Set());
  const setTrainModels = useCallback((trainModels) => {
    setAllModels((all) => {
      const known = new Set(all.map((m) => m.id));
      const added = trainModels.filter(
        (m) => !known.has(m.id) && !deletedModelIDsRef.current.has(m.id)
      );
      return added.length > 0 ? [...added, ...all] : all;
    });
  }, []);

  // Models finished while the Train tab wasn't shown (the training registry
  // outlives it) join the setup's list too
  const trainingRegistry = useContext(TrainingContext);
  const finishedSetupModels = useMemo(
    () =>
      Object.values(trainingRegistry ? trainingRegistry.trainings : {})
        .map((t) => (t.state === TRAINING_STATES.COMPLETE ? t.model : null))
        .filter((m) => m && m.setup_id === +setupID),
    [trainingRegistry, setupID]
  );
  useEffect(() => {
    if (finishedSetupModels.length > 0) setTrainModels(finishedSetupModels);
  }, [finishedSetupModels, setTrainModels]);

  const handleModelsDeleted = useCallback((ids) => {
    ids.forEach((id) => deletedModelIDsRef.current.add(id));
    const deleted = new Set(ids);
    setAllModels((all) => all.filter((m) => !deleted.has(m.id)));
  }, []);

  // Replace a setup in the list (after an update / lock)
  const replaceSetup = useCallback((updated) => {
    setSetups((all) => all.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  // Update the draft setup (outcome, split); errors are shown, not thrown
  const updateSetupFields = useCallback(
    async (fields) => {
      if (!currentSetup) return;

      try {
        replaceSetup(
          await Backend.updateSetup(keycloak.token, currentSetup.id, fields)
        );
      } catch (err) {
        alertRef.current.error(err.message);
      }
    },
    [currentSetup, keycloak.token, replaceSetup]
  );

  // Update the current collection (name, features)
  const updateCollection = async (fields) => {
    if (!collectionID || !currentCollection) return;
    try {
      let updatedCollection = await Backend.updateCollection(
        keycloak.token,
        collectionID,
        fields
      );

      setCollections((c) => {
        let collections = [...c];

        let collectionToUpdateIndex = collections.findIndex(
          (col) => col.collection.id === currentCollection.collection.id
        );
        collections[collectionToUpdateIndex] = updatedCollection;

        return collections;
      });
    } catch (err) {
      alert.error(err.message);
    }
  };

  // A locked setup also locks its outcome's labels: refresh them
  const handleSetupChange = async (updated) => {
    replaceSetup(updated);
    try {
      setLabelCategories(
        await Backend.labelCategories(keycloak.token, albumID)
      );
    } catch (err) {
      alert.error(err.message);
    }
  };

  const openSetup = (setup) => navigate(setupLandingPath(albumID, setup));

  const addSetup = (setup) => setSetups((all) => [...(all || []), setup]);

  const handleSetupCreated = (setup) => {
    setIsNewSetupOpen(false);
    addSetup(setup);
    openSetup(setup);
  };

  const handleSetupCopied = ({ setup }) => {
    setCopySetupState({ isOpen: false, source: null });
    openSetup(setup);
  };

  // outcome: { outcomeDeleted } when deleting the outcome too was asked for
  const handleSetupDeleted = (deleted, outcome) => {
    const remaining = setups.filter((s) => s.id !== deleted.id);
    setSetups(remaining);
    const outcomeDeleted = outcome ? outcome.outcomeDeleted : undefined;
    if (outcomeDeleted)
      setLabelCategories((categories) =>
        (categories || []).filter((c) => c.id !== deleted.label_category_id)
      );
    else if (outcomeDeleted === false)
      // Asked for, but a setup of another extraction or a model still uses it
      alert.info('The outcome was kept: another setup or model still uses it.');
    openSetup(defaultSetup(remaining, featureExtractionID));
  };

  // The current setup's outcome, if no other setup of the extraction uses it:
  // deleting the setup can delete it too (the backend checks every extraction)
  const deletableOutcome = useMemo(() => {
    if (!currentSetup || !currentSetup.label_category_id || !setups)
      return null;
    const category = (labelCategories || []).find(
      (c) => c.id === currentSetup.label_category_id
    );
    if (!category) return null;
    const usedElsewhere = setups.some(
      (s) =>
        s.id !== currentSetup.id &&
        s.label_category_id === currentSetup.label_category_id
    );
    if (usedElsewhere) return null;
    return {
      name: category.name,
      hasLabels: labelledCount(category).labelled > 0,
    };
  }, [currentSetup, setups, labelCategories]);

  // Saved from the Train tab: train on it from its own Train tab
  const handleCollectionSavedFromTrain = (newCollection) => {
    setCollections((c) => [...c, newCollection]);
    setHasPendingChanges(false);
    setPendingFeatureIDs(null);
    navigate(
      buildFeaturesPath({
        albumID,
        setupID,
        collectionID: newCollection.collection.id,
        tab: 'train',
      })
    );
  };

  // The setup JSON's collection / model counts, plus those created or deleted
  // since they were first loaded
  const panelSetup = useMemo(() => {
    if (!currentSetup) return null;

    const delta = (loadedSetupID, loaded, current) =>
      loadedSetupID === setupID && current !== null ? current - loaded : 0;

    return {
      ...currentSetup,
      n_collections:
        currentSetup.n_collections +
        delta(
          loadedCounts.collectionsSetupID,
          loadedCounts.collections,
          collections ? collections.length : null
        ),
      n_models:
        currentSetup.n_models +
        delta(
          loadedCounts.modelsSetupID,
          loadedCounts.models,
          allModels.length
        ),
    };
  }, [currentSetup, collections, allModels, loadedCounts, setupID]);

  // Label counts over the setup's split (as in the Overview's dataset card)
  const labelCounts = useMemo(() => {
    if (!currentSetup || !selectedLabelCategory) return {};

    return outcomeCounts(selectedLabelCategory, [
      ...(currentSetup.training_patients || []),
      ...(currentSetup.test_patients || []),
    ]);
  }, [currentSetup, selectedLabelCategory]);

  return (
    <>
      <h2>Feature Explorer</h2>
      {!isLoading && album && collections !== null && setups !== null ? (
        <div style={{ textAlign: 'center' }}>
          {/*featuresTabular.length > 0 && (*/}
          <div className="features-wrapper">
            <div className="collections-list">
              <SetupSelection
                albumID={albumID}
                setups={setups}
                currentSetupID={setupID}
              />
              {currentSetup && (
                <CollectionSelection
                  setupName={
                    setupIsUnassigned ? 'Unassigned' : currentSetup.name
                  }
                  collections={collections}
                  onCopyCollection={setCollectionToCopy}
                />
              )}
            </div>
            <div className="feature-tabs">
              {/* First Row of Tabs */}
              <Nav tabs className="tabs-row-first">
                <NavItem title={tabBlockedReason('overview') || undefined}>
                  <NavLink
                    className={classnames({
                      active: tab === 'overview',
                      disabled: tabBlockedReason('overview') !== null,
                    })}
                    onClick={() => {
                      toggle('overview');
                    }}
                  >
                    Overview
                  </NavLink>
                </NavItem>
                <NavItem title={tabBlockedReason('table') || undefined}>
                  <NavLink
                    className={classnames({
                      active: tab === 'table',
                      disabled: tabBlockedReason('table') !== null,
                    })}
                    onClick={() => {
                      toggle('table');
                    }}
                  >
                    Feature Table
                  </NavLink>
                </NavItem>
                <NavItem title={tabBlockedReason('setup') || undefined}>
                  <NavLink
                    className={getTabClassName('setup')}
                    onClick={() => {
                      toggle('setup');
                    }}
                  >
                    {getTabSymbol()}
                    Outcome & Data Split
                    {currentSetup &&
                      !setupIsUnassigned &&
                      ` (${currentSetup.name}${
                        setupIsDraft ? ' - Draft' : ''
                      })`}
                  </NavLink>
                </NavItem>
                <NavItem
                  title={tabBlockedReason('clinical-features') || undefined}
                >
                  <NavLink
                    className={getTabClassName('clinical-features')}
                    onClick={() => {
                      toggle('clinical-features');
                    }}
                  >
                    {getTabSymbol()}
                    Clinical Features
                  </NavLink>
                </NavItem>
              </Nav>

              {/* Second Row of Tabs - Highlighted */}
              <Nav tabs className="tabs-row-second">
                <NavItem title={tabBlockedReason('visualize') || undefined}>
                  <NavLink
                    className={getTabClassName('visualize')}
                    onClick={() => {
                      toggle('visualize');
                    }}
                  >
                    {getTabSymbol()}
                    {isAlternativeUser ? (
                      'Collections'
                    ) : !hasPendingChanges ? (
                      'Feature Selection / Visualization'
                    ) : (
                      <strong>Feature Selection / Visualization*</strong>
                    )}
                  </NavLink>
                </NavItem>
                <NavItem title={tabBlockedReason('train') || undefined}>
                  <NavLink
                    className={getTabClassName('train')}
                    onClick={() => {
                      toggle('train');
                    }}
                  >
                    {getTabSymbol()}
                    Model Training{' '}
                  </NavLink>
                </NavItem>
                <NavItem title={tabBlockedReason('models') || undefined}>
                  <NavLink
                    className={getTabClassName('models')}
                    onClick={() => {
                      toggle('models');
                    }}
                  >
                    {getTabSymbol()}
                    Model Evaluation / Comparison{' '}
                  </NavLink>
                </NavItem>
              </Nav>

              <TabContent activeTab={tab} className="p-3">
                <TabPane tabId="overview">
                  <div className="collection-overview">
                    <h3>Overview</h3>
                    <div className="d-flex flex-row align-items-center justify-content-center">
                      <FormGroup className="mr-5">
                        <Label for="selected-collection-name">
                          <strong>
                            <FontAwesomeIcon icon="download" /> Features
                          </strong>
                        </Label>
                        <br />
                        <Button
                          color="success"
                          onClick={handleDownloadFeaturesClick}
                        >
                          {isDownloading
                            ? 'Downloading features...'
                            : 'Download features'}
                        </Button>
                      </FormGroup>
                      <FormGroup>
                        <Label for="selected-collection-name">
                          <strong>
                            <FontAwesomeIcon icon="download" /> Extraction
                            Configuration
                          </strong>
                        </Label>
                        <br />
                        <Button
                          color="primary"
                          onClick={handleDownloadConfigurationClick}
                        >
                          Download Configuration
                        </Button>
                      </FormGroup>
                    </div>
                    {tab === 'overview' && featureExtractionID && (
                      <ExtractionSummary
                        extractionID={featureExtractionID}
                        patients={patients}
                        allPatients={allPatients}
                        unlabelledPatients={unlabelledPatients}
                        selectedLabelCategory={selectedLabelCategory}
                        featureNames={
                          collectionID && currentCollection
                            ? currentCollection.features
                            : null
                        }
                        modalities={
                          collectionID && currentCollection
                            ? currentCollection.modalities
                            : featureExtraction.modalities
                        }
                        rois={
                          collectionID && currentCollection
                            ? currentCollection.rois
                            : featureExtraction.rois
                        }
                        createdAt={
                          collectionID && currentCollection
                            ? currentCollection.collection.created_at
                            : featureExtraction.created_at
                        }
                        isCollection={!!collectionID}
                        featureIDs={overviewFeatureIDs}
                        setupID={currentSetup ? currentSetup.id : undefined}
                        dataSplittingType={dataSplittingType}
                        trainTestSplitType={trainTestSplitType}
                      />
                    )}
                    {collectionID && (
                      <Form onSubmit={handleSaveCollectionNameClick}>
                        <FormGroup>
                          <Label for="selected-collection-name">
                            <strong>
                              <FontAwesomeIcon icon="edit" /> Edit Collection
                              Name
                            </strong>
                          </Label>
                          <InputGroup>
                            <Input
                              id="selected-collection-name"
                              type="text"
                              placeholder="Collection Name"
                              value={activeCollectionName}
                              onChange={handleActiveCollectionNameChange}
                            />
                            <InputGroupAddon addonType="append">
                              <Button
                                color="primary"
                                onClick={handleSaveCollectionNameClick}
                              >
                                {isSavingCollectionName ? 'Saving...' : 'Save'}
                              </Button>
                            </InputGroupAddon>
                          </InputGroup>
                        </FormGroup>
                        <FormGroup>
                          <Label for="selected-collection-name">
                            <strong>
                              <FontAwesomeIcon icon="trash-alt" /> Delete
                              Collection (WARNING: Cannot be undone!)
                            </strong>
                          </Label>
                          <br />
                          <Button
                            color="danger"
                            onClick={handleDeleteCollectionClick}
                          >
                            {isDeletingCollection
                              ? 'Deleting Collection & All associated models...'
                              : 'Delete Collection & All associated models'}
                          </Button>
                        </FormGroup>
                      </Form>
                    )}
                  </div>
                </TabPane>
                <TabPane tabId="table">
                  {tab === 'table' && (
                    <div className="features-table">
                      <RadiomicsFeatureTable
                        featuresTabular={filteredFeaturesTabular}
                      />
                    </div>
                  )}
                </TabPane>
                <TabPane tabId="setup">
                  {/* No setup yet: why a setup is needed, above the buttons */}
                  {tab === 'setup' && !setupID && <SetupGuide />}
                  {tab === 'setup' && (
                    <div className="d-flex justify-content-center mb-4">
                      <Button
                        color="primary"
                        className="mr-2"
                        onClick={() => setIsNewSetupOpen(true)}
                      >
                        New setup
                      </Button>
                      <Button
                        color="secondary"
                        onClick={() =>
                          setCopySetupState({ isOpen: true, source: null })
                        }
                      >
                        Copy setup…
                      </Button>
                    </div>
                  )}
                  {tab === 'setup' && panelSetup && (
                    <SetupPanel
                      setup={panelSetup}
                      labelCounts={labelCounts}
                      draftContent={
                        dataPoints && labelCategories ? (
                          <>
                            <UnlabelledPatientsTitle
                              dataPoints={dataPoints}
                              unlabelledPatients={unlabelledPatients}
                            />
                            <Outcomes
                              albumID={albumID}
                              featureExtractionID={featureExtractionID}
                              isSavingLabels={isSavingLabels}
                              setIsSavingLabels={setIsSavingLabels}
                              dataPoints={allPatients}
                              outcomes={outcomes}
                              selectedLabelCategory={selectedLabelCategory}
                              labelCategories={labelCategories}
                              setLabelCategories={setLabelCategories}
                              setFeaturesChart={setFeaturesChart}
                              updateSetup={updateSetupFields}
                              labelsLocked={!!selectedLabelCategory?.locked_at}
                              otherSetups={(setups || []).filter(
                                (s) => String(s.id) !== setupID
                              )}
                            />
                            <hr />
                            <DataSplitting
                              dataSplittingType={dataSplittingType}
                              updateDataSplittingType={updateDataSplittingType}
                              trainTestSplitType={trainTestSplitType}
                              updateTrainTestSplitType={
                                updateTrainTestSplitType
                              }
                              nbTrainingPatients={nbTrainingPatients}
                              setNbTrainingPatients={setNbTrainingPatients}
                              patients={patients}
                              computePatients={computePatients}
                              transferPatients={transferPatients}
                              dataPoints={dataPoints}
                              selectedLabelCategory={selectedLabelCategory}
                              outcomes={outcomes}
                              updateSetup={updateSetupFields}
                              locked={!setupIsDraft}
                            />
                          </>
                        ) : (
                          <span>Loading...</span>
                        )
                      }
                      onSetupChange={handleSetupChange}
                      onSetupDeleted={handleSetupDeleted}
                      deletableOutcome={deletableOutcome}
                      onCopyInPlace={(setup) =>
                        setCopySetupState({ isOpen: true, source: setup })
                      }
                    />
                  )}
                </TabPane>
                <TabPane tabId="visualize">
                  {currentSetup &&
                  tabBlockedReason('visualize') ? null : dataPoints ? (
                    !isSavingLabels ? (
                      <>
                        <UnlabelledPatientsTitle
                          dataPoints={dataPoints}
                          unlabelledPatients={unlabelledPatients}
                        />
                        <Visualisation
                          key={setupID}
                          setup={currentSetup}
                          setPendingFeatureIDs={setPendingFeatureIDs}
                          isAlternativeUser={isAlternativeUser}
                          clinicalFeaturesError={clinicalFeaturesError}
                          active={tab === 'visualize'}
                          selectedLabelCategory={selectedLabelCategory}
                          collectionInfos={
                            collectionID && currentCollection
                              ? currentCollection
                              : null
                          }
                          featuresChart={featuresChart}
                          outcomes={outcomes}
                          dataPoints={dataPoints}
                          models={models}
                          patients={patients}
                          featureExtractionID={featureExtractionID}
                          setCollections={setCollections}
                          updateCollection={updateCollection}
                          unlabelledPatients={unlabelledPatients}
                          hasPendingChanges={hasPendingChanges}
                          setHasPendingChanges={setHasPendingChanges}
                          clinicalFeaturesDefinitions={
                            clinicalFeaturesDefinitions
                          }
                          clinicalFeatureFiles={clinicalFeatureFiles}
                        />
                      </>
                    ) : (
                      <p className="p-5">
                        Labels are being saved on the server, please wait for a
                        moment...
                      </p>
                    )
                  ) : (
                    <span>Loading...</span>
                  )}
                </TabPane>
                <TabPane tabId="train">
                  {tab === 'train' && dataPoints && currentSetup ? (
                    !isSavingLabels ? (
                      <>
                        <UnlabelledPatientsTitle
                          dataPoints={dataPoints}
                          unlabelledPatients={unlabelledPatients}
                        />
                        <Train
                          album={album}
                          albumExtraction={featureExtraction}
                          models={models}
                          setModels={setTrainModels}
                          collectionInfos={
                            collectionID && currentCollection
                              ? currentCollection
                              : null
                          }
                          nAllFeatures={nAllFeatures}
                          labelCategories={labelCategories}
                          selectedLabelCategory={selectedLabelCategory}
                          metadataColumns={metadataColumns}
                          outcomes={outcomes}
                          featureExtractionID={featureExtractionID}
                          dataPoints={dataPoints}
                          unlabelledPatients={unlabelledPatients}
                          dataSplittingType={dataSplittingType}
                          patients={patients}
                          onNavigateToModels={() => toggle('models')}
                          setup={currentSetup}
                          hasPendingChanges={hasPendingChanges}
                          pendingFeatureIDs={pendingFeatureIDsRef.current}
                          onCollectionSaved={handleCollectionSavedFromTrain}
                        />
                      </>
                    ) : (
                      <p className="p-5">
                        Labels are being saved on the server, please wait for a
                        moment...
                      </p>
                    )
                  ) : (
                    <span>Loading...</span>
                  )}
                </TabPane>
                <TabPane tabId="clinical-features">
                  {tab === 'clinical-features' ? (
                    <>
                      {' '}
                      <UnlabelledPatientsTitle
                        dataPoints={dataPoints}
                        unlabelledPatients={unlabelledPatients}
                      />
                      <ClinicalFeatures
                        dataPoints={allPatients}
                        clinicalFeaturesError={clinicalFeaturesError}
                        albumID={albumID}
                        clinicalFeatureFiles={clinicalFeatureFiles}
                        setClinicalFeatureFiles={setClinicalFeatureFiles}
                        clinicalFeaturesDefinitions={
                          clinicalFeaturesDefinitions
                        }
                        setClinicalFeaturesDefinitions={
                          setClinicalFeaturesDefinitions
                        }
                        clinicalFeaturesValues={clinicalFeaturesValues}
                        setClinicalFeaturesValues={setClinicalFeaturesValues}
                        clinicalFeaturesUniqueValues={
                          clinicalFeaturesUniqueValues
                        }
                      />
                    </>
                  ) : (
                    <span>Loading...</span>
                  )}
                </TabPane>
                <TabPane tabId="models">
                  {tab === 'models' && currentSetup ? (
                    <ModelOverview
                      albums={[album]}
                      showBackButton={false}
                      initialModels={allModels}
                      setup={currentSetup}
                      onModelsDeleted={handleModelsDeleted}
                    />
                  ) : (
                    <span>Loading...</span>
                  )}
                </TabPane>
              </TabContent>
            </div>
          </div>
          {/*)*/}
        </div>
      ) : (
        <div className="Container-fill">
          <Spinner />
        </div>
      )}
      <NewSetupModal
        isOpen={isNewSetupOpen}
        toggle={() => setIsNewSetupOpen((open) => !open)}
        albumID={albumID}
        extractionID={featureExtractionID}
        labelCategories={labelCategories}
        setLabelCategories={setLabelCategories}
        setups={setups}
        onCreated={handleSetupCreated}
      />
      <CopySetupModal
        isOpen={copySetupState.isOpen}
        toggle={() => setCopySetupState({ isOpen: false, source: null })}
        albumID={albumID}
        albumName={album ? album.name : null}
        extractionID={featureExtractionID}
        sourceSetup={copySetupState.source}
        onSetupCreated={addSetup}
        onCopied={handleSetupCopied}
      />
      <CopyCollectionModal
        isOpen={collectionToCopy !== null}
        toggle={() => setCollectionToCopy(null)}
        albumID={albumID}
        collection={collectionToCopy}
        setups={setups}
        currentSetupID={setupID}
      />
    </>
  );
}

export default Features;

function checkIsAlternativeUser(token) {
  if (token) {
    let matches = token.email.match(/user(?<user>\d+)@chuv\.ch/);
    if (matches && matches.groups.user && +matches.groups.user % 2 === 1) {
      return true;
    } else {
      return false;
    }
  }

  return null;
}
