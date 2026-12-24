import React, { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Collapse,
  FormGroup,
  Input,
  Label,
  Table,
} from 'reactstrap';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';

import Backend from '../services/backend';
import MyModal from './MyModal';
import { isDraft, isUnassigned, SETUP_KINDS } from '../utils/setups';
import { DATA_SPLITTING_TYPES } from '../config/constants';

// The Setup tab: draft editors (outcome, labels, split) + Lock, or the
// read-only summary of a locked/legacy setup
export default function SetupPanel({
  setup,
  labelCounts,
  draftContent,
  onSetupChange,
  onSetupDeleted,
  onCopyInPlace,
  deletableOutcome,
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();

  const [isLockModalOpen, setIsLockModalOpen] = useState(false);
  const [isLocking, setIsLocking] = useState(false);
  const [lockErrors, setLockErrors] = useState(null);
  const [lockMessage, setLockMessage] = useState(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteOutcome, setDeleteOutcome] = useState(false);

  if (!setup) return <SetupGuide />;

  const draft = isDraft(setup);
  const unassigned = isUnassigned(setup);

  const toggleLockModal = () => {
    setIsLockModalOpen((open) => !open);
    setLockErrors(null);
  };

  const handleLockConfirm = async () => {
    setIsLocking(true);
    setLockErrors(null);
    try {
      const locked = await Backend.lockSetup(keycloak.token, setup.id);
      setIsLockModalOpen(false);
      setLockMessage(
        locked.removed_unlabelled_patients > 0
          ? {
              setupID: setup.id,
              text: `${locked.removed_unlabelled_patients} patients without a complete label were removed from the split`,
            }
          : null
      );
      onSetupChange(locked);
    } catch (err) {
      if (err.details && err.details.length > 0) setLockErrors(err.details);
      else alert.error(err.message);
    } finally {
      setIsLocking(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setIsDeleting(true);
    try {
      const withOutcome = !!deletableOutcome && deleteOutcome;
      if (withOutcome) {
        const result = await Backend.deleteSetup(keycloak.token, setup.id, {
          deleteOutcome: true,
        });
        setIsDeleteModalOpen(false);
        // deleted.outcome: false when something else still uses the outcome
        onSetupDeleted(setup, {
          outcomeDeleted: !!(
            result &&
            result.deleted &&
            result.deleted.outcome
          ),
        });
      } else {
        await Backend.deleteSetup(keycloak.token, setup.id);
        setIsDeleteModalOpen(false);
        onSetupDeleted(setup);
      }
    } catch (err) {
      alert.error(err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  // A locked / legacy setup is a compact card; a draft keeps the full width
  // of its editors
  return (
    <Card
      className="setup-panel mx-auto"
      style={draft || unassigned ? undefined : { maxWidth: 560 }}
    >
      <CardBody>
        <div className="text-muted small text-uppercase">Current setup</div>
        <h4 className="mb-3">
          {setup.name} {draft && <small className="text-muted">(draft)</small>}
        </h4>

        {setup.kind === SETUP_KINDS.LEGACY && (
          <Alert color="secondary">
            Created from data before setups existed.
            {setup.mixed_splits && (
              <>
                {' '}
                Models in it were trained on different splits: comparing them
                mixes different test sets.
              </>
            )}
          </Alert>
        )}

        {/* Only for the setup that was locked (the panel is reused across setups) */}
        {lockMessage && lockMessage.setupID === setup.id && (
          <Alert color="warning">{lockMessage.text}</Alert>
        )}

        {unassigned && (
          <Alert color="info">
            Collections and models from before setups that couldn't be matched
            to an outcome and split. Copy collections from here to a locked
            setup to train on them.
          </Alert>
        )}

        {draft && (
          <>
            <Alert color="info">
              This setup is a <strong>draft</strong>: choose its outcome and
              labels, then its data split. Lock it when they are final: Feature
              Selection, Model Training and Model Evaluation open once the setup
              is locked.
            </Alert>
            {draftContent}
          </>
        )}

        {!draft && !unassigned && (
          <SetupSummary
            setup={setup}
            labelCounts={labelCounts}
            onCopyInPlace={onCopyInPlace}
          />
        )}

        {!unassigned && (
          <div className="d-flex justify-content-center mt-3">
            {draft && (
              <Button
                color="success"
                className="mr-2"
                onClick={toggleLockModal}
              >
                Lock setup
              </Button>
            )}
            <Button
              color="danger"
              outline
              size={draft ? undefined : 'sm'}
              onClick={() => {
                // Ticked by default only when no label would be lost
                setDeleteOutcome(
                  !!deletableOutcome && !deletableOutcome.hasLabels
                );
                setIsDeleteModalOpen(true);
              }}
            >
              Delete setup
            </Button>
          </div>
        )}
      </CardBody>

      <MyModal
        isOpen={isLockModalOpen}
        toggle={toggleLockModal}
        title={<span>Lock setup "{setup.name}"</span>}
      >
        <p>
          Once locked, the outcome's labels and the data split of this setup
          become <strong>final</strong>: they can't be edited any more (the
          outcome's labels stay locked as long as a locked setup uses them).
          Patients whose label is incomplete are dropped from the split.
          Collections and models are created inside the locked setup.
        </p>
        {lockErrors && (
          <Alert color="danger" className="text-left">
            The setup can't be locked:
            <ul className="mb-0">
              {lockErrors.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </Alert>
        )}
        <Button color="secondary" className="mr-2" onClick={toggleLockModal}>
          Cancel
        </Button>
        <Button
          color="success"
          onClick={handleLockConfirm}
          disabled={isLocking}
        >
          {isLocking ? 'Locking...' : 'Lock'}
        </Button>
      </MyModal>

      <MyModal
        isOpen={isDeleteModalOpen}
        toggle={() => setIsDeleteModalOpen((open) => !open)}
        title={<span>Delete setup "{setup.name}"</span>}
      >
        <p>
          This deletes the setup with its {setup.n_collections} collections and{' '}
          {setup.n_models} models. It can't be undone.
        </p>
        {deletableOutcome && (
          <FormGroup check className="text-left mb-3">
            <Label check>
              <Input
                type="checkbox"
                checked={deleteOutcome}
                onChange={(e) => setDeleteOutcome(e.target.checked)}
              />{' '}
              Also delete the outcome "{deletableOutcome.name}" (no other setup
              uses it)
              {deletableOutcome.hasLabels && ', with its labels'}
            </Label>
          </FormGroup>
        )}
        <Button
          color="secondary"
          className="mr-2"
          onClick={() => setIsDeleteModalOpen(false)}
        >
          Cancel
        </Button>
        <Button
          color="danger"
          onClick={handleDeleteConfirm}
          disabled={isDeleting}
        >
          {isDeleting ? 'Deleting...' : 'Delete'}
        </Button>
      </MyModal>
    </Card>
  );
}

// Read-only summary of a locked (or legacy) setup
// Empty state of the Outcome & Data Split tab: why a setup is needed and
// the steps to make one (the New setup / Copy setup… buttons follow it)
export function SetupGuide() {
  return (
    <Card className="setup-guide mx-auto mb-4" style={{ maxWidth: 720 }}>
      <CardBody className="text-left">
        <h5 className="text-center">No analysis setup yet.</h5>
        <p>
          Your features describe the patients' images. To build models,
          QuantImage also needs to know <strong>what to predict</strong> and{' '}
          <strong>how to test the models fairly</strong>. An analysis setup
          holds both, in three steps:
        </p>
        <ol>
          <li className="mb-2">
            <strong>Outcome and labels</strong>: what the model predicts, with
            one label per patient. Either a binary classification (two classes)
            or a survival analysis (time + event).
          </li>
          <li className="mb-2">
            <strong>Data split</strong>: which patients train the model and
            which are kept aside to test it. Test patients are never seen during
            training, so their score shows how the model does on new patients.
            You can also use all patients with cross-validation.
          </li>
          <li className="mb-2">
            <strong>Lock the setup</strong>: this freezes the labels and the
            split. Every collection and model you make afterwards uses this same
            outcome and split, so their results can be compared. Feature
            Selection, Model Training and Model Evaluation open once the setup
            is locked.
          </li>
        </ol>
        <p className="mb-2">
          <strong>New setup</strong> starts from scratch.{' '}
          <strong>Copy setup…</strong> reuses an outcome, labels and split you
          already made for another extraction of this album.
        </p>
        <p className="text-muted small text-center mb-0">
          Need a different outcome or split later? Create another setup. Each
          one keeps its own collections and models.
        </p>
      </CardBody>
    </Card>
  );
}

export function SetupSummary({ setup, labelCounts, onCopyInPlace }) {
  const [showPatients, setShowPatients] = useState(false);

  const fullDataset =
    setup.data_splitting_type === DATA_SPLITTING_TYPES.FULL_DATASET;
  const training = setup.training_patients || [];
  const test = setup.test_patients || [];

  return (
    <div className="setup-summary">
      <Table size="sm" className="mb-2">
        <tbody>
          <tr>
            <th>Outcome</th>
            <td>
              {setup.label_category || 'None'}
              {setup.label_type && (
                <small className="text-muted"> ({setup.label_type})</small>
              )}
            </td>
          </tr>
          <tr>
            <th>Labels</th>
            <td>
              {labelCounts && Object.keys(labelCounts).length > 0
                ? Object.entries(labelCounts).map(([label, count]) => (
                    <div key={label}>{`${label}: ${count}`}</div>
                  ))
                : '-'}
            </td>
          </tr>
          <tr>
            <th>Data split</th>
            <td>
              <div>{fullDataset ? 'Full dataset' : 'Train/test split'}</div>
              <div>{`Training patients: ${training.length}`}</div>
              {!fullDataset && <div>{`Test patients: ${test.length}`}</div>}
            </td>
          </tr>
          {setup.locked_at && (
            <tr>
              <th>
                <FontAwesomeIcon icon="lock" /> Locked
              </th>
              <td>{new Date(setup.locked_at).toLocaleString()}</td>
            </tr>
          )}
        </tbody>
      </Table>

      <Button
        color="link"
        size="sm"
        onClick={() => setShowPatients((show) => !show)}
        aria-expanded={showPatients}
      >
        {showPatients ? 'Hide patient IDs' : 'Show patient IDs'}
      </Button>
      <Collapse isOpen={showPatients}>
        {showPatients && (
          <div className="d-flex justify-content-center">
            <div className="mr-5">
              <strong>Training</strong>
              <div>{training.join(', ')}</div>
            </div>
            {!fullDataset && (
              <div>
                <strong>Test</strong>
                <div>{test.join(', ')}</div>
              </div>
            )}
          </div>
        )}
      </Collapse>

      <div className="mt-2">
        <Button
          color="primary"
          outline
          size="sm"
          onClick={() => onCopyInPlace(setup)}
        >
          New setup from this one
        </Button>
      </div>
    </div>
  );
}
