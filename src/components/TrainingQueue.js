import React from 'react';
import { Button, Progress, Table } from 'reactstrap';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

// No import of utils/feature-utils or config/constants here: they pull in
// csv-parse, keep this component light. Same values as MODEL_TYPES.SURVIVAL
// and same display as formatMetric (3 decimals, mean (inf - sup)).
const SURVIVAL = 'Survival';

const formatValue = (value) =>
  typeof value === 'number'
    ? Math.min(Math.max(value, 0), 1).toFixed(3)
    : value ?? '-';

const formatMainMetric = (metric) =>
  metric.mean !== undefined
    ? `${formatValue(metric.mean)} (${formatValue(
        metric.inf_value
      )} - ${formatValue(metric.sup_value)})`
    : formatValue(metric.value);

// Main metric of a model: AUC for classification, c-index for survival.
// Test metrics (bootstrap) when the model has a test set, else training (CV).
const mainMetric = (model) => {
  const metricName = model.type === SURVIVAL ? 'c-index' : 'auc';
  const label = model.type === SURVIVAL ? 'c-index' : 'AUC';

  const testMetric = model.test_metrics?.[metricName];
  if (testMetric) return { label: `Test ${label}`, metric: testMetric };

  const trainingMetric = model.training_metrics?.[metricName];
  if (trainingMetric)
    return { label: `Training ${label} (CV)`, metric: trainingMetric };

  return null;
};

// Training progress and models already trained in this setup + collection
// (`models` is already filtered by the parent, newest first)
const TrainingQueue = ({
  isTraining,
  trainingProgress,
  trainingStatus = 'A model is being trained',
  models = [],
  onNavigateToModels,
}) => {
  const progressPercent =
    Number.isFinite(trainingProgress) && trainingProgress > 0
      ? Math.min(Math.floor(trainingProgress * 100), 100)
      : null;

  return (
    <div>
      {isTraining && (
        <div className="my-3 mx-auto" style={{ maxWidth: 400 }}>
          <div className="mb-1">
            <FontAwesomeIcon icon="spinner" spin /> {trainingStatus}
            {progressPercent !== null && ` (${progressPercent}%)`}
          </div>
          <Progress
            animated
            style={{ height: '0.5rem' }}
            value={progressPercent !== null ? progressPercent : 100}
          />
        </div>
      )}
      {models && models.length > 0 ? (
        <>
          <Table striped responsive size="sm">
            <thead>
              <tr>
                <th>Model</th>
                <th>Created</th>
                <th>Algorithm</th>
                <th>Main metric</th>
              </tr>
            </thead>
            <tbody>
              {models.map((model) => {
                const metric = mainMetric(model);
                return (
                  <tr key={model.id}>
                    <td>
                      {model.name || model.model_name || `Model ${model.id}`}
                    </td>
                    <td>
                      {model.created_at
                        ? new Date(model.created_at).toLocaleString()
                        : '-'}
                    </td>
                    <td>{model.best_algorithm || '-'}</td>
                    <td>
                      {metric ? (
                        <>
                          <small className="text-muted">{metric.label}</small>{' '}
                          {formatMainMetric(metric.metric)}
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {onNavigateToModels && (
            <Button color="primary" size="sm" onClick={onNavigateToModels}>
              See in Model Evaluation
            </Button>
          )}
        </>
      ) : (
        <p className="text-muted">
          No model has been trained yet in this setup and collection.
        </p>
      )}
    </div>
  );
};

export default TrainingQueue;
