import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Alert, Button, ListGroup, ListGroupItem } from 'reactstrap';

import './Train.css';
import { useKeycloak } from '@react-keycloak/web';

import Kheops from './services/kheops';
import { trainModel, transformLabelsToTabular } from './utils/feature-utils';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import MyModal from './components/MyModal';
import {
  MODEL_TYPES,
  DATA_SPLITTING_TYPES,
  TRAINING_PHASES,
  SOCKETIO_MESSAGES,
  CV_SPLITS,
} from './config/constants';
import TrainingQueue from './components/TrainingQueue';
import SaveCollectionModal from './components/SaveCollectionModal';
import SocketContext from './context/SocketContext';

export const PATIENT_ID_FIELD = 'PatientID';
export const ROI_FIELD = 'ROI';
export const MODALITY_FIELD = 'Modality';
export const NON_FEATURE_FIELDS = [PATIENT_ID_FIELD, MODALITY_FIELD, ROI_FIELD];

const CLASSIFICATION_ALGORITHMS = {
  LOGISTIC_REGRESSION: 'logistic_regression',
  RANDOM_FOREST: 'random_forest',
  SVM: 'svm',
};

const SURVIVAL_ALGORITHMS = {
  COX_MODEL: 'cox',
  COX_MODEL_ELASTIC: 'cox_elastic',
  IPC: 'ipc',
};

export default function Train({
  album,
  albumExtraction,
  collectionInfos,
  metadataColumns,
  featureExtractionID,
  dataPoints,
  unlabelledPatients,
  outcomes,
  selectedLabelCategory,
  labelCategories,
  models,
  setModels,
  dataSplittingType,
  trainTestSplitType,
  patients,
  onNavigateToModels,
  setup,
  hasPendingChanges,
  pendingFeatureIDs,
  onCollectionSaved,
}) {
  let { keycloak } = useKeycloak();

  let [currentAlgorithm, setCurrentAlgorithm] = useState(null);
  let [algorithmDetailsOpen, setAlgorithmDetailsOpen] = useState(false);

  let [isTraining, setIsTraining] = useState(false);
  let [currentTrainingID, setCurrentTrainingID] = useState(null);
  let [nSteps, setNSteps] = useState(0);
  let [currentPhase, setCurrentPhase] = useState(TRAINING_PHASES.TRAINING);
  let [currentStep, setCurrentStep] = useState(0);

  let [trainingError, setTrainingError] = useState(null);

  // Save-collection window: null (closed), 'save' (from the unsaved-selection
  // warning) or 'intercept' (Train clicked with an unsaved selection)
  let [saveCollectionMode, setSaveCollectionMode] = useState(null);

  let socket = useContext(SocketContext);

  const reinitTraining = () => {
    setIsTraining(false);
    setCurrentTrainingID(null);
    setNSteps(0);
    setCurrentPhase(TRAINING_PHASES.TRAINING);
    setCurrentStep(0);
  };

  const handleTrainingStatus = useCallback(
    (trainingStatus) => {
      const trainingID = trainingStatus['training-id'];
      console.log(`STATUS for Training ${trainingID} !!!`, trainingStatus);

      if (trainingID === currentTrainingID) {
        if (trainingStatus.complete) {
          reinitTraining();
          setModels([trainingStatus.model, ...models]);
        } else {
          if (trainingStatus.failed) {
            reinitTraining();
            setTrainingError(trainingStatus.error);
          } else if (trainingStatus.phase === TRAINING_PHASES.PENDING) {
            setCurrentPhase(TRAINING_PHASES.PENDING);
          } else if (trainingStatus.phase === TRAINING_PHASES.TESTING) {
            setCurrentPhase(TRAINING_PHASES.TESTING);
            setNSteps(trainingStatus.total);
            setCurrentStep(trainingStatus.current);
          } else if (trainingStatus.phase === TRAINING_PHASES.SAVING) {
            setCurrentPhase(TRAINING_PHASES.SAVING);
            setNSteps(0);
            setCurrentStep(0);
          } else if (trainingStatus.phase === TRAINING_PHASES.TRAINING) {
            setCurrentPhase(TRAINING_PHASES.TRAINING);
            setCurrentStep((s) => s + 1);
          } else {
            setCurrentStep((s) => s + 1);
          }
        }
      }
    },
    [models, setModels, currentTrainingID]
  );

  // Subscribe to Socket messages
  useEffect(() => {
    if (!currentTrainingID) return;

    socket.on(SOCKETIO_MESSAGES.TRAINING_STATUS, handleTrainingStatus);

    return () => {
      socket.off(SOCKETIO_MESSAGES.TRAINING_STATUS, handleTrainingStatus);
    };
  }, [socket, handleTrainingStatus, currentTrainingID]);

  const toggleAlgorithmDetails = (algorithm) => {
    setAlgorithmDetailsOpen((o) => !o);
    if (!algorithm) setCurrentAlgorithm(null);
    else setCurrentAlgorithm(algorithm);
  };

  // Train on the saved collection (or All features) of the setup: the
  // outcome, labels and split are the setup's, resolved by the backend
  const startTraining = async () => {
    setIsTraining(true);
    setTrainingError(null);

    try {
      let albumStudies = await Kheops.studies(keycloak.token, album.album_id);

      let { trainingID, nSteps } = await trainModel(
        featureExtractionID,
        collectionInfos ? collectionInfos.collection.id : null,
        setup.id,
        albumStudies,
        album,
        metadataColumns[MODALITY_FIELD],
        metadataColumns[ROI_FIELD],
        keycloak.token
      );

      setCurrentTrainingID(trainingID);
      setNSteps(nSteps);
    } catch (e) {
      reinitTraining();
      setTrainingError(e.message);
    }
  };

  // Handle model train click: an unsaved feature selection is not trained on,
  // offer to save it first
  const handleTrainModelClick = async () => {
    if (hasPendingChanges) {
      setSaveCollectionMode('intercept');
      return;
    }

    await startTraining();
  };

  const handleTrainSavedInsteadClick = async () => {
    setSaveCollectionMode(null);
    await startTraining();
  };

  const toggleSaveCollectionModal = () => {
    setSaveCollectionMode(null);
  };

  const handleCollectionSaved = (newCollection) => {
    setSaveCollectionMode(null);
    onCollectionSaved(newCollection);
  };

  const savedCollectionName =
    collectionInfos?.collection?.name || 'All features';

  const computeElementsPerClass = (patients) => {
    if (!outcomes) return {};

    let transformedLabels = transformLabelsToTabular(
      dataSplittingType === DATA_SPLITTING_TYPES.TRAIN_TEST_SPLIT && patients
        ? outcomes.filter((o) => patients.includes(o.patient_id))
        : outcomes,
      selectedLabelCategory.label_type
    );

    // Filter out empty/incomplete labels
    let filteredLabels = transformedLabels.filter((o) =>
      o.every((c) => c !== '')
    );

    // Keep only label value (Outcome for Classification, Event for Survival)
    let labelsOnly = filteredLabels.map((o) => [...o].pop());

    // Compute elements per class
    let elementsPerClass = labelsOnly.reduce((acc, curr) => {
      const count = acc[curr] || 0;
      acc[curr] = count + 1;
      return acc;
    }, {});

    return elementsPerClass;
  };

  const elementsPerClassTraining = computeElementsPerClass(patients?.training);
  const elementsPerClassTest = computeElementsPerClass(patients?.test);

  const nbClassesTraining = Object.keys(elementsPerClassTraining).filter(
    (c) => c
  ).length;
  const nbClassesTest = Object.keys(elementsPerClassTest).filter(
    (c) => c
  ).length;

  const minElementPerClassTraining = Math.min(
    ...Object.values(elementsPerClassTraining)
  );

  if (!album) return <span>Loading...</span>;

  let impossibleToTrain =
    selectedLabelCategory?.label_type === MODEL_TYPES.CLASSIFICATION &&
    (nbClassesTest <= 1 ||
      nbClassesTraining <= 1 ||
      nbClassesTraining > 2 ||
      minElementPerClassTraining === 1);

  let trainingWarning = () => {
    if (
      selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION &&
      (nbClassesTraining <= 1 || nbClassesTest <= 1)
    ) {
      let isTraining = nbClassesTraining <= 1;

      return (
        <Alert color="danger" fade={false}>
          <strong>WARNING :</strong> The outcomes of the{' '}
          {isTraining ? 'training' : 'test'} set contain only a single class, it
          is not possible to train a model. Increase the number of{' '}
          {isTraining ? 'training' : 'test'} patients or define outcomes with 2
          different classes.
        </Alert>
      );
    }

    if (nbClassesTraining > 2 || nbClassesTest > 2) {
      let isTraining = nbClassesTraining > 2;

      return (
        <Alert color="danger" fade={false}>
          <strong>WARNING :</strong> The outcomes of the{' '}
          {isTraining ? 'training' : 'test'} set contain more than 2 classes.
          QuantImage v2 is currently restricted to binary classification
          (Outcome for Classification, Event for Survival).
        </Alert>
      );
    }

    if (
      minElementPerClassTraining < CV_SPLITS &&
      minElementPerClassTraining > 1
    )
      return (
        <Alert color="warning" fade={false}>
          <strong>WARNING :</strong> The training set contains a class with only{' '}
          {minElementPerClassTraining} samples. Instead of doing the standard{' '}
          <strong>{CV_SPLITS}-fold</strong> Cross-Validation, it will be
          restricted to a <strong>{minElementPerClassTraining}-fold</strong>{' '}
          Cross-Validation.
        </Alert>
      );

    if (minElementPerClassTraining === 1)
      return (
        <Alert color="danger" fade={false}>
          <strong>WARNING :</strong> The training set contains a class with only{' '}
          {minElementPerClassTraining} sample, it is therefore not possible to
          perform a Cross-Validation. Increase the number of training patients
          present in each class.
        </Alert>
      );
  };

  let trainingButton = () => {
    let buttonText = isTraining
      ? currentPhase === TRAINING_PHASES.PENDING
        ? 'Training Pending'
        : currentPhase === TRAINING_PHASES.TRAINING
        ? 'Training Model'
        : currentPhase === TRAINING_PHASES.SAVING
        ? 'Saving Model'
        : 'Testing Model'
      : dataSplittingType === DATA_SPLITTING_TYPES.FULL_DATASET
      ? 'Train Model'
      : 'Train & Test Model';

    if (
      nSteps > 0 &&
      currentStep > 0 &&
      currentPhase !== TRAINING_PHASES.PENDING &&
      currentPhase !== TRAINING_PHASES.SAVING
    ) {
      buttonText += ` (${Math.min(
        Math.floor((currentStep / nSteps) * 100),
        100
      )}%)`;
    }

    if (isTraining) buttonText += '...';

    return (
      <Button
        color="info"
        onClick={handleTrainModelClick}
        disabled={
          isTraining ||
          impossibleToTrain ||
          unlabelledPatients?.length === dataPoints.length
        }
      >
        <>
          {isTraining && (
            <>
              <FontAwesomeIcon icon="spinner" spin />{' '}
            </>
          )}
          <span>{buttonText}</span>
        </>
      </Button>
    );
  };

  const splitSummary =
    setup?.data_splitting_type === DATA_SPLITTING_TYPES.TRAIN_TEST_SPLIT
      ? `Train/test split: ${setup.training_patients?.length ?? 0} training / ${
          setup.test_patients?.length ?? 0
        } test patients`
      : 'Full dataset';

  let header = () => (
    <div className="mb-3">
      <h2>
        Train a <strong>{selectedLabelCategory.label_type}</strong> model in
        setup <strong>"{setup?.name}"</strong>
      </h2>
      <div>
        Outcome <strong>"{setup?.label_category}"</strong> &middot;{' '}
        {splitSummary} &middot; Features{' '}
        <strong>
          {collectionInfos ? `"${savedCollectionName}"` : savedCollectionName}
        </strong>
      </div>
    </div>
  );

  let pendingChangesWarning = () => (
    <Alert color="warning" fade={false}>
      <FontAwesomeIcon icon="exclamation-triangle" /> Your feature selection has
      unsaved changes. The model will be trained on the saved{' '}
      {collectionInfos ? 'collection' : 'features'}{' '}
      <strong>"{savedCollectionName}"</strong>, not on the current selection.
      <div className="mt-2">
        <Button
          color="primary"
          size="sm"
          onClick={() => setSaveCollectionMode('save')}
        >
          Save selection as new collection
        </Button>
      </div>
    </Alert>
  );

  let newModelForm = () => (
    <div>
      <h4>Model Parameters</h4>
      {selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION && (
        <>
          <h5>Classification Algorithms</h5>
          <div>The following classification algorithms will be explored</div>
          <ListGroup horizontal={true} className="justify-content-center">
            <ListGroupItem>
              <a
                href="https://en.wikipedia.org/wiki/Logistic_regression"
                target="_blank"
                rel="noopener noreferrer"
              >
                Logistic Regression
              </a>
              <br />
              <div>
                <Button
                  color="link"
                  onClick={() =>
                    toggleAlgorithmDetails(
                      CLASSIFICATION_ALGORITHMS.LOGISTIC_REGRESSION
                    )
                  }
                >
                  <small>+ Parameters</small>
                </Button>
              </div>
            </ListGroupItem>
            <ListGroupItem>
              <a
                href="https://en.wikipedia.org/wiki/Support-vector_machine"
                target="_blank"
                rel="noopener noreferrer"
              >
                Support-Vector Machines
              </a>
              <br />
              <div>
                <Button
                  color="link"
                  onClick={() =>
                    toggleAlgorithmDetails(CLASSIFICATION_ALGORITHMS.SVM)
                  }
                >
                  <small>+ Parameters</small>
                </Button>
              </div>
            </ListGroupItem>
            <ListGroupItem>
              <a
                href="https://en.wikipedia.org/wiki/Random_forest"
                target="_blank"
                rel="noopener noreferrer"
              >
                Random Forest
              </a>
              <br />
              <div>
                <Button
                  color="link"
                  onClick={() =>
                    toggleAlgorithmDetails(
                      CLASSIFICATION_ALGORITHMS.RANDOM_FOREST
                    )
                  }
                >
                  <small>+ Parameters</small>
                </Button>
              </div>
            </ListGroupItem>
          </ListGroup>
        </>
      )}
      {selectedLabelCategory.label_type === MODEL_TYPES.SURVIVAL && (
        <>
          <h5>Survival Analysis Algorithms</h5>
          <div>The following survival analysis algorithms will be explored</div>
          <ListGroup horizontal={true} className="justify-content-center">
            <ListGroupItem>
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.CoxPHSurvivalAnalysis.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cox Proportional Hazards Model
              </a>
              <br />
              <Button
                color="link"
                onClick={() =>
                  toggleAlgorithmDetails(SURVIVAL_ALGORITHMS.COX_MODEL)
                }
              >
                <small>+ Parameters</small>
              </Button>
            </ListGroupItem>
            <ListGroupItem>
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.CoxnetSurvivalAnalysis.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cox Proportional Hazards Model with Elastic Net Penalty
              </a>
              <br />
              <Button
                color="link"
                onClick={() =>
                  toggleAlgorithmDetails(SURVIVAL_ALGORITHMS.COX_MODEL_ELASTIC)
                }
              >
                <small>+ Parameters</small>
              </Button>
            </ListGroupItem>
            <ListGroupItem>
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.IPCRidge.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                Accelerated failure time model with inverse probability of
                censoring weights
              </a>
              <br />
              <Button
                color="link"
                onClick={() => toggleAlgorithmDetails(SURVIVAL_ALGORITHMS.IPC)}
              >
                <small>+ Parameters</small>
              </Button>
            </ListGroupItem>
          </ListGroup>
        </>
      )}
      <h5 className="mt-3">Data Normalization Algorithms</h5>
      <div>The following data standardization techniques will be explored</div>
      <ListGroup horizontal={true} className="justify-content-center">
        <ListGroupItem>
          <a
            href="https://en.wikipedia.org/wiki/Standard_score"
            target="_blank"
            rel="noopener noreferrer"
          >
            Standardization
          </a>
        </ListGroupItem>
        <ListGroupItem>
          <a
            href="https://en.wikipedia.org/wiki/Feature_scaling#Rescaling_(min-max_normalization)"
            target="_blank"
            rel="noopener noreferrer"
          >
            Min-Max Scaling
          </a>
        </ListGroupItem>
      </ListGroup>
      <hr />
      <div>
        <h4>Model Validation</h4>
        <div>
          {dataSplittingType === DATA_SPLITTING_TYPES.FULL_DATASET ? (
            <p>
              All the available features & patients will be used to train the
              model. A stratified K-fold cross-validation is used to estimate
              the generalization performance.
            </p>
          ) : (
            <p>
              Only the training data will be used for the creation of the model,
              which uses a stratified K-fold cross-validation method to select
              the model with the best AUC metric. Subsequently, this model is
              then applied on the test data, using the Bootstrap method to give
              a range of performance metrics.
            </p>
          )}
        </div>
      </div>
      <MyModal
        isOpen={algorithmDetailsOpen}
        toggle={toggleAlgorithmDetails}
        title={<span>Algorithm Parameters explored</span>}
      >
        {generateDetails(currentAlgorithm)}
      </MyModal>

      {albumExtraction && (
        <>
          <h3>Train Model</h3>
          {hasPendingChanges && pendingChangesWarning()}
          {trainingWarning()}
          {trainingButton()}
          {trainingError && (
            <Alert color="danger" className="mt-3">
              Model Training failed. Error message returned is :{' '}
              <strong>
                <code>{trainingError}</code>
              </strong>
            </Alert>
          )}
        </>
      )}
    </div>
  );

  const generateDetails = (algorithm) => {
    switch (algorithm) {
      case CLASSIFICATION_ALGORITHMS.LOGISTIC_REGRESSION:
        return (
          <div className="algorithm-details">
            <h5>Solver</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>lbgfs</ListGroupItem>
              <ListGroupItem>saga</ListGroupItem>
            </ListGroup>
            <h5 className="mt-3">Penalty</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>L1 (saga solver only)</ListGroupItem>
              <ListGroupItem>L2</ListGroupItem>
              <ListGroupItem>ElasticNet (saga solver only)</ListGroupItem>
            </ListGroup>
            <h5 className="mt-3">L1 Ratio (for ElasticNet penalty)</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>0.5</ListGroupItem>
            </ListGroup>
            <h5 className="mt-3">Maximum Iterations</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>1000</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LogisticRegression.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      case CLASSIFICATION_ALGORITHMS.SVM:
        return (
          <div className="algorithm-details">
            <h5>C</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>0.01</ListGroupItem>
              <ListGroupItem>0.1</ListGroupItem>
              <ListGroupItem>1</ListGroupItem>
              <ListGroupItem>10</ListGroupItem>
              <ListGroupItem>100</ListGroupItem>
            </ListGroup>
            <h5 className="mt-3">Gamma</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>scale</ListGroupItem>
              <ListGroupItem>auto</ListGroupItem>
              <ListGroupItem>1</ListGroupItem>
              <ListGroupItem>0.1</ListGroupItem>
              <ListGroupItem>0.01</ListGroupItem>
              <ListGroupItem>0.001</ListGroupItem>
            </ListGroup>
            <h5 className="mt-3">Kernel</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>Linear</ListGroupItem>
              <ListGroupItem>RBF</ListGroupItem>
              <ListGroupItem>Poly</ListGroupItem>
              <ListGroupItem>Sigmoid</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-learn.org/stable/modules/generated/sklearn.svm.SVC.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      case CLASSIFICATION_ALGORITHMS.RANDOM_FOREST:
        return (
          <div className="algorithm-details">
            <h5>Maximum Tree Depth</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>10</ListGroupItem>
              <ListGroupItem>100</ListGroupItem>
              <ListGroupItem>∞</ListGroupItem>
            </ListGroup>
            <h5>Number of Estimators</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>10</ListGroupItem>
              <ListGroupItem>100</ListGroupItem>
              <ListGroupItem>1000</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.RandomForestClassifier.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      case SURVIVAL_ALGORITHMS.COX_MODEL:
        return (
          <div className="algorithm-details">
            <h5>Alpha</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>0.1</ListGroupItem>
            </ListGroup>
            <h5>Max Number of Iterations</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>100</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.CoxPHSurvivalAnalysis.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      case SURVIVAL_ALGORITHMS.COX_MODEL_ELASTIC:
        return (
          <div className="algorithm-details">
            <h5>Number of Alphas</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>100</ListGroupItem>
            </ListGroup>
            <h5>L1 Ratio</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>0.5</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.CoxnetSurvivalAnalysis.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      case SURVIVAL_ALGORITHMS.IPC:
        return (
          <div className="algorithm-details">
            <h5>Alpha</h5>
            <ListGroup horizontal={true} className="justify-content-center">
              <ListGroupItem>1</ListGroupItem>
            </ListGroup>
            <hr />
            <p>
              More information{' '}
              <a
                href="https://scikit-survival.readthedocs.io/en/stable/api/generated/sksurv.linear_model.IPCRidge.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                here
              </a>
            </p>
          </div>
        );
      default:
        return 'Unsupported Algorithm';
    }
  };

  const modelsList = (
    <>
      {albumExtraction && (
        <>
          <h3 className="mt-4">Model Training Queue</h3>
          <TrainingQueue
            isTraining={isTraining}
            trainingProgress={nSteps > 0 ? currentStep / nSteps : 0}
            models={models}
            onNavigateToModels={onNavigateToModels}
          />
        </>
      )}
    </>
  );

  if (labelCategories.length === 0) {
    return (
      <Alert color="info">
        You have not created any outcomes yet.
        <ol>
          <li>Go to the "Setup" tab and create a new outcome for this setup</li>
          <li>Input or upload the patient labels for that outcome</li>
          <li>Lock the setup</li>
        </ol>
      </Alert>
    );
  }

  if (!selectedLabelCategory || dataPoints.length === 0) {
    return (
      <Alert color="info">
        This setup has no outcome or no patient has an outcome assigned. Go to
        the "Setup" tab to choose the setup's outcome and assign outcomes to the
        patients.
      </Alert>
    );
  }

  return (
    <>
      {header()}
      {newModelForm()}
      {modelsList}
      <SaveCollectionModal
        isOpen={saveCollectionMode !== null}
        toggle={toggleSaveCollectionModal}
        featureIDs={pendingFeatureIDs}
        featureExtractionID={featureExtractionID}
        setupID={setup?.id}
        onSaved={handleCollectionSaved}
        extraContent={
          saveCollectionMode === 'intercept' && (
            <>
              <p>
                Your feature selection is not saved. Save it as a new collection
                to train on it.
              </p>
              <p>
                <Button
                  color="secondary"
                  outline
                  onClick={handleTrainSavedInsteadClick}
                >
                  Train on '{savedCollectionName}' instead
                </Button>
              </p>
              <hr />
            </>
          )
        }
      />
    </>
  );
}
