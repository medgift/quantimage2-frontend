import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Button, Alert, Modal, ModalHeader, ModalBody } from 'reactstrap';
import Backend from './services/backend';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';
import ModelsTable from './components/ModelsTable';
import ROCCurveComponent from './components/ROCCurveComponent';
import BootstrapHistogram from './components/BootstrapHistogram';
import {
  CLASSIFICATION_COLUMNS,
  MODEL_TYPES,
  SURVIVAL_COLUMNS,
} from './config/constants';
import InteractivePredictionsPlot from './components/InteractivePredictionsPlot';
import { differentSplitModelIDs, splitKey } from './utils/setups';

// Label of the models trained without a collection (the setup's "All features")
const ALL_FEATURES_LABEL = 'All features';

const sameIDs = (ids1, ids2) =>
  ids1.length === ids2.length && ids1.every((id) => ids2.includes(id));

// Lists the models of one analysis setup (`initialModels`, fetched by Features
// with the setup's filter), so models of different setups can't be compared.
export default function ModelOverview({
  albums,
  showBackButton = true,
  initialModels = null,
  setup = null,
  onModelsDeleted = null,
}) {
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const toggleHelpModal = () => setHelpModalOpen((open) => !open);
  const navigate = useNavigate();

  // Place help button absolutely at the top right, as in Visualisation.js
  // Render help button and modal at the top of the returned JSX
  // ...existing code...

  const { keycloak } = useKeycloak();
  const alert = useAlert();
  // useAlert returns a new object whenever the alert provider re-renders:
  // effects read it through a ref instead of depending on it
  const alertRef = useRef(alert);
  alertRef.current = alert;
  const [models, setModels] = useState([]);
  const [collections, setCollections] = useState([]);
  const [selectedModels, setSelectedModels] = useState([]);
  const [plotType /*, setPlotType */] = useState('test'); // setPlotType commented out - only using test predictions
  const [plotError, setPlotError] = useState(null);
  const [isPlotting, setIsPlotting] = useState(false);
  const [plotHtml, setPlotHtml] = useState(null);
  const [threshold, setThreshold] = useState(0.5);
  const [predictionMetrics, setPredictionMetrics] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingModels, setIsDeletingModels] = useState(false);
  // Split warning of compare-data ({modelIDs, differentSplitModelIDs}), for
  // the models the bootstrap analysis compared
  const [serverSplitWarning, setServerSplitWarning] = useState(null);

  const setupID = setup ? setup.id : null;
  const setupExtractionID = setup ? setup.feature_extraction_id : null;

  const { albumID } = useParams();
  const collectionName = useCallback(
    (model) => {
      if (!model.feature_collection_id) return ALL_FEATURES_LABEL;

      const collection = collections.find(
        (c) => c.id === model.feature_collection_id
      );
      return collection
        ? collection.name
        : `Collection ${model.feature_collection_id}`;
    },
    [collections]
  );

  const collectionColumn = useMemo(
    () => ({
      Header: 'Collection',
      accessor: (r) => collectionName(r),
    }),
    [collectionName]
  );

  const modelIDColumn = useMemo(
    () => ({
      Header: 'Model ID',
      accessor: (r) => r.id,
    }),
    []
  );

  const modelLabels = useMemo(() => {
    const labels = {};
    for (const model of models) {
      labels[model.id] = `Model ${model.id} (${collectionName(model)})`;
    }
    return labels;
  }, [models, collectionName]);
  // Model table header
  const columnsClassification = React.useMemo(
    () => [modelIDColumn, collectionColumn, ...CLASSIFICATION_COLUMNS],
    [collectionColumn, modelIDColumn]
  );
  const columnsSurvival = React.useMemo(
    () => [modelIDColumn, collectionColumn, ...SURVIVAL_COLUMNS],
    [collectionColumn, modelIDColumn]
  );

  // The setup's models come from Features; drop selected models that are
  // no longer listed (deleted, or another setup was opened)
  useEffect(() => {
    const setupModels = initialModels || [];
    setModels(setupModels);
    setSelectedModels((selected) => {
      const kept = selected.filter((id) =>
        setupModels.some((m) => m.id === id)
      );
      return kept.length === selected.length ? selected : kept;
    });
  }, [initialModels]);

  // Clear the plots when another setup is opened
  useEffect(() => {
    setPlotHtml(null);
    setPredictionMetrics(null);
    setPlotError(null);
    setServerSplitWarning(null);
  }, [setupID]);

  // Collections of the setup (names of the "Collection" column and labels)
  useEffect(() => {
    if (setupID === null || !setupExtractionID) {
      setCollections([]);
      return;
    }

    let cancelled = false;
    async function getCollections() {
      try {
        const collections = await Backend.collectionsByExtraction(
          keycloak.token,
          setupExtractionID,
          setupID
        );
        if (!cancelled) setCollections(collections.map((c) => c.collection));
      } catch (err) {
        if (!cancelled)
          alertRef.current.error(`Failed to load collections: ${err.message}`);
      }
    }

    getCollections();
    return () => {
      cancelled = true;
    };
  }, [keycloak.token, setupID, setupExtractionID]);

  // Selected models trained on another split than the setup's (only possible
  // in legacy setups with mixed splits). The server's list from compare-data
  // is preferred when it covers the current selection.
  const splitWarningModelIDs = useMemo(() => {
    if (selectedModels.length < 2) return [];

    if (
      serverSplitWarning &&
      sameIDs(serverSplitWarning.modelIDs, selectedModels)
    )
      return serverSplitWarning.differentSplitModelIDs;

    const selectedModelObjects = models.filter((m) =>
      selectedModels.includes(m.id)
    );
    if (new Set(selectedModelObjects.map(splitKey)).size <= 1) return [];

    const differentIDs = differentSplitModelIDs(selectedModelObjects, setup);
    // Without the setup's split, name every selected model
    return differentIDs.length > 0
      ? differentIDs
      : selectedModelObjects.map((m) => m.id);
  }, [selectedModels, models, setup, serverSplitWarning]);

  const handleSplitWarning = useCallback((modelIDs, differentIDs) => {
    setServerSplitWarning({ modelIDs, differentSplitModelIDs: differentIDs });
  }, []);

  const album = albums.find((a) => a.album_id === albumID);
  const handleDeleteModelClick = async (id) => {
    try {
      await Backend.deleteModel(keycloak.token, id);
    } catch (error) {
      alert.error(`Failed to delete model ${id}: ${error.message}`);
      return;
    }
    setModels(models.filter((model) => model.id !== id));
    if (onModelsDeleted) onModelsDeleted([id]);
    // Remove from selection if it was selected
    setSelectedModels(selectedModels.filter((modelId) => modelId !== id));
  };

  const handleBulkDeleteModels = async () => {
    if (selectedModels.length === 0) return;

    setIsDeletingModels(true);
    try {
      // Delete all selected models
      await Promise.all(
        selectedModels.map((modelId) =>
          Backend.deleteModel(keycloak.token, modelId)
        )
      );

      // Update the models list by filtering out deleted models
      setModels(models.filter((model) => !selectedModels.includes(model.id)));
      if (onModelsDeleted) onModelsDeleted(selectedModels);

      // Clear selection and plot data
      setSelectedModels([]);
      setPlotHtml(null);
      setPredictionMetrics(null);
      setPlotError(null);

      // Close confirmation modal
      setShowDeleteConfirm(false);
    } catch (error) {
      alert.error(`Failed to delete some models: ${error.message}`);
    } finally {
      setIsDeletingModels(false);
    }
  };

  const handleModelSelectionChange = (newSelectedModels) => {
    setSelectedModels(newSelectedModels);
    setPlotError(null); // Clear any previous errors when selection changes
    setPlotHtml(null); // Clear plot data when selection changes
    setPredictionMetrics(null); // Clear metrics when selection changes
    // Multi-model metrics feature removed
  };

  const handlePlotModels = async () => {
    if (selectedModels.length === 0) {
      setPlotError('Please select at least one model to plot');
      return;
    }

    if (selectedModels.length > 5) {
      setPlotError(
        'Please select no more than 5 models for better visualization'
      );
      return;
    }
    setIsPlotting(true);
    setPlotError(null);

    try {
      let result;
      if (plotType === 'test') {
        result = await Backend.plotTestPredictions(
          keycloak.token,
          selectedModels
        );
      } else {
        result = await Backend.plotTrainPredictions(
          keycloak.token,
          selectedModels
        );
      }

      // Check if result is directly an array of models (new backend format)
      if (Array.isArray(result) && result.length > 0) {
        setPlotHtml(result); // Store the array of models directly
      } else if (result && result.data) {
        // Fallback for old format with data property
        setPlotHtml(result.data);
      } else {
        setPlotError('No plot data received from backend');
      }
    } catch (error) {
      // e.g. 400 "Models belong to different analysis setups", 404
      setPlotError(`Failed to generate plot: ${error.message}`);
      alert.error(`Failed to generate plot: ${error.message}`);
    } finally {
      setIsPlotting(false);
    }
  };

  return (
    albums.length > 0 && (
      <div className="position-relative">
        {/* Contextual Help Button (top right, absolute, as in Visualisation.js) */}
        <button
          type="button"
          className="btn btn-link position-absolute"
          style={{
            top: 10,
            right: 18,
            zIndex: 10,
            fontSize: 22,
            color: '#007bff',
          }}
          aria-label="Help"
          onClick={toggleHelpModal}
        >
          <FontAwesomeIcon icon="question-circle" />
        </button>
        <Modal isOpen={helpModalOpen} toggle={toggleHelpModal} size="lg">
          <ModalHeader toggle={toggleHelpModal}>
            Help & Documentation
          </ModalHeader>
          <ModalBody>
            <h5 className="mb-3">How to Use This Page</h5>
            <ul>
              <li>
                <strong>Model Selection:</strong> Use the checkboxes to select
                models for comparison and plotting (up to 5 models).
              </li>
              {/* <li><strong>Plot Generation:</strong> Choose plot type (Test or Training Predictions) and click <span className="badge badge-primary">Show Performance Plots</span>.</li> */}
              <li>
                <strong>Plot Generation:</strong> Plot test predictions on click{' '}
                <span className="badge badge-primary">
                  Show Performance Plots
                </span>
                .
              </li>
              <li>
                <strong>Interactive Analysis:</strong> Adjust the decision
                threshold slider to see real-time performance metrics updates.
              </li>
              <li>
                <strong>Visualizations:</strong> View predictions scatter plot,
                ROC curves, and bootstrap AUC analysis (test predictions only).
              </li>
            </ul>

            <h5 className="mt-4 mb-2">Analysis Tools Explained</h5>
            <ul>
              <li>
                <strong>Interactive Predictions Plot:</strong> Scatter plot
                showing patient predictions vs. actual outcomes. Points are
                color-coded by prediction correctness. Threshold changes update
                the plot and metrics in real-time.
              </li>
              <li>
                <strong>ROC Curve:</strong> Shows model discrimination ability
                across all thresholds. The curve displays True Positive Rate vs.
                False Positive Rate with AUC value. A diagonal line represents
                random classifier performance.
              </li>
              <li>
                <strong>Bootstrap Analysis:</strong> Statistical validation
                showing AUC distribution from multiple bootstrap samples.
                Provides confidence intervals for performance estimates
                (available only for test predictions).
              </li>
            </ul>

            <h5 className="mt-4 mb-2">External Resources</h5>
            <p>
              For comprehensive mathematical definitions and clinical
              interpretations of performance metrics, visit the{' '}
              <a
                href="https://metrics-reloaded.dkfz.de/metric-library"
                target="_blank"
                rel="noopener noreferrer"
              >
                Metrics Reloaded Library
              </a>
              .
            </p>

            <h5 className="mt-4 mb-2">Troubleshooting & Tips</h5>
            <ul>
              <li>
                If no models appear, ensure you have run feature extraction and
                model training for this album
              </li>
              <li>
                If a plot fails to load, try reducing the number of selected
                models or check for error messages
              </li>
              <li>
                Hover over{' '}
                <FontAwesomeIcon
                  icon="info-circle"
                  style={{ color: '#007bff' }}
                />{' '}
                icons for additional explanations and tooltips throughout the
                page
              </li>
              <li>
                Each chart includes a built-in screenshot tool (camera icon) for
                exporting visualizations
              </li>
              <li>
                Choose thresholds based on your clinical use case and acceptable
                false positive/negative rates
              </li>
            </ul>
          </ModalBody>
        </Modal>

        <div className="container-fluid">
          <div className="row">
            <div className="col-12">
              <h1 className="mb-4">
                Model Overview for <strong>{album.name}</strong> album
              </h1>
            </div>
          </div>

          {showBackButton && (
            <div className="row mb-3">
              <div className="col-12">
                <Button
                  color="link"
                  onClick={() => navigate(`/features/${albumID}/overview`)}
                  className="p-0"
                >
                  <FontAwesomeIcon icon="arrow-left" /> Go Back
                </Button>
              </div>
            </div>
          )}

          {models.length > 0 ? (
            <div className="row">
              <div className="col-12">
                <ModelsTable
                  title="Classification Models"
                  columns={columnsClassification}
                  data={models.filter(
                    (m) => m.type === MODEL_TYPES.CLASSIFICATION
                  )}
                  handleDeleteModelClick={handleDeleteModelClick}
                  showComparisonButtons={true}
                  selectedModels={selectedModels}
                  onModelSelectionChange={handleModelSelectionChange}
                  showSelection={true}
                />
                <ModelsTable
                  title="Survival Models"
                  columns={columnsSurvival}
                  data={models.filter((m) => m.type === MODEL_TYPES.SURVIVAL)}
                  handleDeleteModelClick={handleDeleteModelClick}
                  showComparisonButtons={true}
                  selectedModels={selectedModels}
                  onModelSelectionChange={handleModelSelectionChange}
                  showSelection={true}
                />

                {/* Unified Plotting Interface */}
                {selectedModels.length > 0 && (
                  <div
                    style={{
                      marginTop: '30px',
                      padding: '20px',
                      border: '1px solid #dee2e6',
                      borderRadius: '8px',
                      backgroundColor: '#f8f9fa',
                    }}
                  >
                    <h5 style={{ marginBottom: '15px', color: '#495057' }}>
                      Plot Selected Models ({selectedModels.length} selected)
                    </h5>

                    {/* Commented out - Training Predictions option hidden, keeping only Test Predictions */}
                    {/* 
                    <div style={{ marginBottom: '15px' }}>
                      <label style={{ marginRight: '15px', fontWeight: 'bold' }}>
                        Plot Type:
                      </label>
                      <label style={{ marginRight: '15px', cursor: 'pointer' }}>
                        <input
                          type="radio"
                          value="test"
                          checked={plotType === 'test'}
                          onChange={(e) => setPlotType(e.target.value)}
                          style={{ marginRight: '5px' }}
                        />
                        Test Predictions
                      </label>
                      <label style={{ cursor: 'pointer' }}>
                        <input
                          type="radio"
                          value="train"
                          checked={plotType === 'train'}
                          onChange={(e) => setPlotType(e.target.value)}
                          style={{ marginRight: '5px' }}
                        />
                        Training Predictions
                      </label>
                    </div>
                    */}

                    <div style={{ marginBottom: '15px' }}>
                      <Button
                        color="primary"
                        onClick={handlePlotModels}
                        disabled={isPlotting || selectedModels.length === 0}
                        style={{ marginRight: '10px' }}
                      >
                        {isPlotting ? (
                          <>
                            <FontAwesomeIcon
                              icon="spinner"
                              spin
                              className="me-2"
                            />
                            Generating Plot...
                          </>
                        ) : (
                          <>Show Performance Plots</>
                        )}
                      </Button>

                      <Button
                        color="secondary"
                        onClick={() => setSelectedModels([])}
                        disabled={isPlotting}
                      >
                        Clear Selection
                      </Button>
                    </div>

                    {splitWarningModelIDs.length > 0 && (
                      <Alert
                        color="warning"
                        style={{ marginBottom: '10px' }}
                        data-testid="split-warning"
                      >
                        <FontAwesomeIcon
                          icon="exclamation-triangle"
                          className="me-2"
                        />
                        The selected models were not all trained on the same
                        data split. Trained on a different split than this
                        setup's:{' '}
                        <strong>
                          {splitWarningModelIDs
                            .map((id) => modelLabels[id] || `Model ${id}`)
                            .join(', ')}
                        </strong>
                        . Their test metrics are not computed on the same
                        patients, so comparisons between them can be misleading.
                      </Alert>
                    )}

                    {plotError && (
                      <Alert color="danger" style={{ marginBottom: '10px' }}>
                        {plotError}
                      </Alert>
                    )}
                    <div style={{ fontSize: '0.875rem', color: '#6c757d' }}>
                      <FontAwesomeIcon icon="info-circle" className="me-1" />
                      Select up to 5 models using the checkboxes above, then
                      choose plot type and generate visualization.
                    </div>
                  </div>
                )}

                {/* Detect if this is a survival model */}
                {(() => {
                  const isSurvivalModel =
                    plotHtml &&
                    plotHtml.length > 0 &&
                    plotHtml[0].model_type === 'survival';

                  return (
                    <>
                      {/* Single Model Analysis */}
                      {selectedModels.length === 1 && plotHtml && (
                        <>
                          {/* Shared Threshold Control - Only for Classification */}
                          {!isSurvivalModel && (
                            <div className="card mt-4">
                              <div className="card-header">
                                <h5 className="mb-0">
                                  Model Analysis Controls
                                </h5>
                              </div>
                              <div className="card-body">
                                <div
                                  className="mb-3 p-3"
                                  style={{
                                    backgroundColor: '#f8f9fa',
                                    borderRadius: '8px',
                                    border: '2px solid #007bff',
                                  }}
                                >
                                  <label
                                    htmlFor="threshold-slider"
                                    className="form-label mb-2"
                                  >
                                    Decision Threshold: {threshold.toFixed(3)}
                                  </label>
                                  <input
                                    id="threshold-slider"
                                    type="range"
                                    className="form-range"
                                    min="0"
                                    max="1"
                                    step="0.001"
                                    value={threshold}
                                    onChange={(e) =>
                                      setThreshold(parseFloat(e.target.value))
                                    }
                                    style={{ width: '100%' }}
                                  />
                                  <div className="d-flex justify-content-between mt-1">
                                    <small className="text-muted">0.000</small>
                                    <small className="text-muted">1.000</small>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Performance Metrics - Only for Classification */}
                          {!isSurvivalModel && predictionMetrics && (
                            <div className="performance-section">
                              <div className="section-header">
                                <h5>
                                  Performance Metrics at Threshold{' '}
                                  {threshold.toFixed(3)}
                                </h5>
                              </div>
                              <div className="container-fluid">
                                <div className="row g-2 g-md-3">
                                  <div className="col-12 col-sm-6 col-lg-4 col-xl">
                                    <div className="card h-100 metric-card-bootstrap position-relative">
                                      <div className="card-body p-2 p-md-3">
                                        <div className="d-flex align-items-center justify-content-between mb-2">
                                          <span className="metric-name-bootstrap text-uppercase fw-bold text-muted small">
                                            Accuracy
                                          </span>
                                        </div>
                                        <div className="text-center">
                                          <div
                                            className="fw-semibold text-primary metric-value-bold"
                                            style={{
                                              fontSize: '1rem',
                                              lineHeight: '1.2',
                                            }}
                                          >
                                            {predictionMetrics.accuracy.toFixed(
                                              3
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="col-12 col-sm-6 col-lg-4 col-xl">
                                    <div className="card h-100 metric-card-bootstrap position-relative">
                                      <div className="card-body p-2 p-md-3">
                                        <div className="d-flex align-items-center justify-content-between mb-2">
                                          <span className="metric-name-bootstrap text-uppercase fw-bold text-muted small">
                                            Precision
                                          </span>
                                        </div>
                                        <div className="text-center">
                                          <div
                                            className="fw-semibold text-primary metric-value-bold"
                                            style={{
                                              fontSize: '1rem',
                                              lineHeight: '1.2',
                                            }}
                                          >
                                            {predictionMetrics.precision.toFixed(
                                              3
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="col-12 col-sm-6 col-lg-4 col-xl">
                                    <div className="card h-100 metric-card-bootstrap position-relative">
                                      <div className="card-body p-2 p-md-3">
                                        <div className="d-flex align-items-center justify-content-between mb-2">
                                          <span className="metric-name-bootstrap text-uppercase fw-bold text-muted small">
                                            Sensitivity
                                          </span>
                                        </div>
                                        <div className="text-center">
                                          <div
                                            className="fw-semibold text-primary metric-value-bold"
                                            style={{
                                              fontSize: '1rem',
                                              lineHeight: '1.2',
                                            }}
                                          >
                                            {predictionMetrics.recall.toFixed(
                                              3
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="col-12 col-sm-6 col-lg-4 col-xl">
                                    <div className="card h-100 metric-card-bootstrap position-relative">
                                      <div className="card-body p-2 p-md-3">
                                        <div className="d-flex align-items-center justify-content-between mb-2">
                                          <span className="metric-name-bootstrap text-uppercase fw-bold text-muted small">
                                            Specificity
                                          </span>
                                        </div>
                                        <div className="text-center">
                                          <div
                                            className="fw-semibold text-primary metric-value-bold"
                                            style={{
                                              fontSize: '1rem',
                                              lineHeight: '1.2',
                                            }}
                                          >
                                            {predictionMetrics.specificity.toFixed(
                                              3
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="col-12 col-sm-6 col-lg-4 col-xl">
                                    <div className="card h-100 metric-card-bootstrap position-relative">
                                      <div className="card-body p-2 p-md-3">
                                        <div className="d-flex align-items-center justify-content-between mb-2">
                                          <span className="metric-name-bootstrap text-uppercase fw-bold text-muted small">
                                            F1-Score
                                          </span>
                                        </div>
                                        <div className="text-center">
                                          <div
                                            className="fw-semibold text-primary metric-value-bold"
                                            style={{
                                              fontSize: '1rem',
                                              lineHeight: '1.2',
                                            }}
                                          >
                                            {predictionMetrics.f1.toFixed(3)}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Two-column layout for plots */}
                          <div className="row mt-3 g-3">
                            {/* Interactive Predictions Plot */}
                            <div className="col-md-6">
                              <div className="card h-100">
                                <div className="card-header">
                                  <h6 className="mb-0">
                                    Interactive Predictions -{' '}
                                    {models.find(
                                      (m) => m.id === selectedModels[0]
                                    )?.name || `Model ${selectedModels[0]}`}
                                  </h6>
                                </div>
                                <div className="card-body p-0">
                                  <InteractivePredictionsPlot
                                    modelsData={plotHtml}
                                    plotType={plotType}
                                    externalThreshold={threshold}
                                    hideThresholdControl={true}
                                    hideContainer={true}
                                    externalHeight={500}
                                    onClose={() => setPlotHtml(null)}
                                    onMetricsUpdate={setPredictionMetrics}
                                    modelLabels={modelLabels}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* ROC Curve Component - Only for Classification Models */}
                            {!isSurvivalModel && (
                              <div className="col-md-6">
                                <div className="card h-100">
                                  <div className="card-header">
                                    <h6 className="mb-0">
                                      ROC Curve -{' '}
                                      {models.find(
                                        (m) => m.id === selectedModels[0]
                                      )?.name || `Model ${selectedModels[0]}`}
                                    </h6>
                                  </div>
                                  <div className="card-body p-0">
                                    <ROCCurveComponent
                                      selectedModels={selectedModels}
                                      plotData={plotHtml}
                                      plotType={plotType}
                                      threshold={threshold}
                                      height={500}
                                      hideContainer={true}
                                      token={keycloak.token}
                                      modelLabels={modelLabels}
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Bootstrap Analysis - Only show for Test Predictions and Classification Models */}
                          {!isSurvivalModel && plotType === 'test' && (
                            <div className="card mt-3">
                              <div className="card-header">
                                <h5 className="mb-0">
                                  Bootstrap Analysis - AUC Distribution
                                </h5>
                              </div>
                              <div className="card-body">
                                <BootstrapHistogram
                                  modelsData={plotHtml}
                                  height={400}
                                  metric="auc"
                                  hideContainer={true}
                                  modelLabels={modelLabels}
                                  onSplitWarning={handleSplitWarning}
                                />
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* Multi-model comparison */}
                      {selectedModels.length > 1 && plotHtml && (
                        <>
                          {/* Shared Threshold Control for Multiple Models - Only for Classification */}
                          {!isSurvivalModel && (
                            <div className="card mt-3">
                              <div className="card-header">
                                <h5>Multi-Model Analysis Controls</h5>
                              </div>
                              <div className="card-body">
                                <div
                                  className="mb-3 p-3"
                                  style={{
                                    backgroundColor: '#f8f9fa',
                                    borderRadius: '8px',
                                    border: '2px solid #007bff',
                                  }}
                                >
                                  <label
                                    htmlFor="multi-threshold-slider"
                                    className="form-label mb-2"
                                  >
                                    Decision Threshold (Applied to All Models):{' '}
                                    {threshold.toFixed(3)}
                                  </label>
                                  <input
                                    id="multi-threshold-slider"
                                    type="range"
                                    className="form-range"
                                    min="0"
                                    max="1"
                                    step="0.001"
                                    value={threshold}
                                    onChange={(e) =>
                                      setThreshold(parseFloat(e.target.value))
                                    }
                                    style={{ width: '100%' }}
                                  />
                                  <div className="d-flex justify-content-between mt-1">
                                    <small className="text-muted">0.000</small>
                                    <small className="text-muted">1.000</small>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Two-column layout for multi-model plots */}
                          <div className="row mt-3 g-3">
                            {/* Interactive Predictions Plot */}
                            <div className="col-md-6">
                              <div className="card h-100">
                                <div className="card-header">
                                  <h6 className="mb-0">
                                    Interactive Predictions Comparison (
                                    {selectedModels.length} models)
                                  </h6>
                                </div>
                                <div className="card-body p-0">
                                  <InteractivePredictionsPlot
                                    modelsData={plotHtml}
                                    plotType={plotType}
                                    externalThreshold={threshold}
                                    onClose={() => setPlotHtml(null)}
                                    hideThresholdControl={true}
                                    hideContainer={true}
                                    externalHeight={500}
                                    modelLabels={modelLabels}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* ROC Curve Component for Multiple Models - Only for Classification */}
                            {!isSurvivalModel && (
                              <div className="col-md-6">
                                <div className="card h-100">
                                  <div className="card-header">
                                    <h6 className="mb-0">
                                      ROC Curves Comparison (
                                      {selectedModels.length} models)
                                    </h6>
                                  </div>
                                  <div className="card-body p-0">
                                    <ROCCurveComponent
                                      selectedModels={selectedModels}
                                      plotData={plotHtml}
                                      plotType={plotType}
                                      threshold={threshold}
                                      height={500}
                                      hideContainer={true}
                                      token={keycloak.token}
                                      modelLabels={modelLabels}
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Bootstrap Analysis for Multiple Models - Only show for Test Predictions and Classification */}
                          {!isSurvivalModel && plotType === 'test' && (
                            <div className="card mt-3">
                              <div className="card-header">
                                <h5 className="mb-0">
                                  Bootstrap Analysis - AUC Distribution
                                  (Multiple Models)
                                </h5>
                              </div>
                              <div className="card-body">
                                <BootstrapHistogram
                                  modelsData={plotHtml}
                                  height={400}
                                  metric="auc"
                                  hideContainer={true}
                                  modelLabels={modelLabels}
                                  onSplitWarning={handleSplitWarning}
                                />
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="row">
              <div className="col-12 text-center py-5">
                <h2>No Models Created Yet</h2>
                <p className="text-muted">
                  Train some models to see them here.
                </p>
              </div>
            </div>
          )}

          {/* Bulk Delete Button - Below Plot Interface */}
          {selectedModels.length > 0 && (
            <div className="mb-4">
              <Button
                color="danger"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isPlotting || isDeletingModels}
              >
                <FontAwesomeIcon icon="trash-alt" /> Delete Selected Models (
                {selectedModels.length})
                {isDeletingModels && (
                  <span className="ml-2">
                    <FontAwesomeIcon icon="spinner" spin />
                  </span>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* Bulk Delete Confirmation Modal */}
        <Modal
          isOpen={showDeleteConfirm}
          toggle={() => setShowDeleteConfirm(false)}
        >
          <ModalHeader toggle={() => setShowDeleteConfirm(false)}>
            Confirm Deletion
          </ModalHeader>
          <ModalBody>
            <p>
              Are you sure you want to delete{' '}
              <strong>{selectedModels.length}</strong> selected model
              {selectedModels.length > 1 ? 's' : ''}?
            </p>
            <p className="text-danger">
              <FontAwesomeIcon icon="exclamation-triangle" className="me-2" />
              This action cannot be undone.
            </p>
            {selectedModels.length > 0 && (
              <div className="mt-3">
                <strong>Models to be deleted:</strong>
                <ul className="mt-2">
                  {selectedModels.slice(0, 10).map((modelId) => {
                    const model = models.find((m) => m.id === modelId);
                    return (
                      <li key={modelId}>
                        Model {modelId}
                        {model && model.algorithm
                          ? ` - ${model.algorithm}`
                          : ''}
                        {model && model.normalization
                          ? ` (${model.normalization})`
                          : ''}
                      </li>
                    );
                  })}
                  {selectedModels.length > 10 && (
                    <li className="text-muted">
                      ... and {selectedModels.length - 10} more
                    </li>
                  )}
                </ul>
              </div>
            )}
          </ModalBody>
          <div className="modal-footer">
            <Button
              color="secondary"
              onClick={() => setShowDeleteConfirm(false)}
              disabled={isDeletingModels}
            >
              Cancel
            </Button>
            <Button
              color="danger"
              onClick={handleBulkDeleteModels}
              disabled={isDeletingModels}
            >
              {isDeletingModels ? (
                <>
                  <FontAwesomeIcon icon="spinner" spin className="me-2" />
                  Deleting...
                </>
              ) : (
                <>
                  <FontAwesomeIcon icon="trash-alt" className="me-2" />
                  Delete {selectedModels.length} Model
                  {selectedModels.length > 1 ? 's' : ''}
                </>
              )}
            </Button>
          </div>
        </Modal>
      </div>
    )
  );
}
