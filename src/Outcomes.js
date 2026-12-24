import {
  Alert,
  Button,
  Form,
  FormFeedback,
  FormGroup,
  FormText,
  Input,
  InputGroup,
  InputGroupAddon,
  Label,
} from 'reactstrap';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import DataLabels from './components/DataLabels';
import React, { useState } from 'react';
import {
  CLASSIFICATION_OUTCOMES,
  MODEL_TYPES,
  SURVIVAL_OUTCOMES,
} from './config/constants';
import Backend from './services/backend';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';
import MyModal from './components/MyModal';
import { validateLabelFile } from './utils/feature-utils.js';
import {
  groupOutcomesByUse,
  outcomeNamed,
  outcomeOptionLabel,
} from './utils/outcomes';

const areAllDefaultValues = (outcomes) => {
  if (!outcomes || outcomes.length === 0) return false;

  return outcomes.every((outcome) => {
    // Check if label_content exists
    if (outcome.label_content) {
      // Classification: check Outcome field
      if (outcome.label_content.Outcome) {
        return outcome.label_content.Outcome === 'Undefined';
      }
      // Survival: check both Event and Time fields
      if (outcome.label_content.Event && outcome.label_content.Time) {
        return (
          outcome.label_content.Event === 'Undefined' &&
          outcome.label_content.Time === 'Undefined'
        );
      }
    }
    return false;
  });
};

// Add new function to check for partial updates
const hasSomeDefaultValues = (outcomes) => {
  if (!outcomes || outcomes.length === 0) return false;

  const defaultCount = outcomes.filter((outcome) => {
    if (outcome.label_content) {
      // Classification: check Outcome field
      if (outcome.label_content.Outcome) {
        return outcome.label_content.Outcome === 'Undefined';
      }
      // Survival: check both Event and Time fields
      if (outcome.label_content.Event && outcome.label_content.Time) {
        return (
          outcome.label_content.Event === 'Undefined' &&
          outcome.label_content.Time === 'Undefined'
        );
      }
    }
    return false;
  }).length;

  // Return true if some (but not all) values are default
  return defaultCount > 0 && defaultCount < outcomes.length;
};

export default function Outcomes({
  albumID,
  featureExtractionID,
  isSavingLabels,
  setIsSavingLabels,
  dataPoints,
  outcomes,
  selectedLabelCategory,
  labelCategories,
  setLabelCategories,
  setFeaturesChart,
  updateSetup,
  labelsLocked = false,
  // The extraction's setups other than the one being edited
  otherSetups = [],
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();

  const [outcomeModalOpen, setOutcomeModalOpen] = useState(false);
  const [newOutcomeName, setNewOutcomeName] = useState('');
  const [newOutcomeType, setNewOutcomeType] = useState(
    MODEL_TYPES.CLASSIFICATION
  );
  const [isEditingOutcome, setIsEditingOutcome] = useState(false);

  // Handle outcome type change
  const handleOutcomeTypeChange = (e) => {
    setNewOutcomeType(e.target.value);
  };

  // Handle outcome name change
  const handleOutcomeNameChange = (e) => {
    setNewOutcomeName(e.target.value);
  };

  // Handle outcome creation
  const handleCreateOutcomeClick = (e) => {
    toggleOutcomeModal();
  };

  // Handle outcome selection (a setup always has an outcome)
  const handleOutcomeChange = async (e) => {
    let selectedOutcome = labelCategories.find((c) => c.id === +e.target.value);
    if (selectedOutcome) await selectOutcome(selectedOutcome);
  };

  // Toggle outcome creation modal
  const toggleOutcomeModal = () => {
    setOutcomeModalOpen((o) => {
      setNewOutcomeType(MODEL_TYPES.CLASSIFICATION);
      setNewOutcomeName('');
      setIsEditingOutcome(false);
      return !o;
    });
  };

  // Outcomes are shared by the album's extractions: one name, one outcome
  const duplicateOutcome = outcomeModalOpen
    ? outcomeNamed(
        labelCategories,
        newOutcomeName,
        isEditingOutcome && selectedLabelCategory
          ? selectedLabelCategory.id
          : null
      )
    : null;

  // Handle create outcome form submission
  const handleCreateOutcomeSubmit = async (e) => {
    e.preventDefault();
    if (duplicateOutcome) return;

    try {
      let newLabelCategory = await Backend.saveLabelCategory(
        keycloak.token,
        albumID,
        newOutcomeType,
        newOutcomeName
      );

      setLabelCategories((c) => [...c, newLabelCategory]);

      // Use the new outcome in the setup
      await selectOutcome(newLabelCategory);
    } catch (err) {
      alert.error(err.message);
    }

    toggleOutcomeModal();
  };

  const handleEditOutcomeSubmit = async (e) => {
    e.preventDefault();
    if (duplicateOutcome) return;

    let updatedLabelCategory;
    try {
      updatedLabelCategory = await Backend.editLabelCategory(
        keycloak.token,
        selectedLabelCategory.id,
        newOutcomeName
      );
    } catch (err) {
      alert.error(err.message);
      return;
    }

    // Update category name in the list of label categories
    let categoryToUpdateIndex = labelCategories.findIndex(
      (c) => c.id === updatedLabelCategory.id
    );
    let categories = [...labelCategories];
    categories[categoryToUpdateIndex] = updatedLabelCategory;
    setLabelCategories(categories);

    toggleOutcomeModal();
  };

  // Handle editing current outcome
  const handleEditOutcomeClick = async () => {
    toggleOutcomeModal();
    setIsEditingOutcome(true);
    setNewOutcomeName(selectedLabelCategory.name);
    setNewOutcomeType(selectedLabelCategory.label_type);
  };

  // Handle deleting an outcome
  // The backend refuses (409) while a setup uses the outcome or its labels
  // are locked; its message is shown as is
  const handleDeleteOutcomeClick = async () => {
    if (labelsLocked) return;

    let categoryToDelete = selectedLabelCategory;

    try {
      await Backend.deleteLabelCategory(keycloak.token, categoryToDelete.id);
    } catch (err) {
      alert.error(err.message);
      return;
    }

    let categoryToRemoveIndex = labelCategories.findIndex(
      (c) => c.id === categoryToDelete.id
    );
    let categories = [...labelCategories];
    categories.splice(categoryToRemoveIndex, 1);
    setLabelCategories(categories);
  };

  if (labelCategories === null) return <div>Loading...</div>;

  // Changing the outcome of a draft setup also resets its split
  const selectOutcome = async (outcome) => {
    try {
      await updateSetup({
        label_category_id: outcome.id,
        training_patients: null,
        test_patients: null,
      });
    } catch (err) {
      alert.error(err.message);
    }
  };

  // Same layout as the New setup list: outcomes used by the extraction's
  // other setups first, each with its label status
  const { used, other } = groupOutcomesByUse(labelCategories, otherSetups);

  return (
    <>
      <h3>Patient Outcomes</h3>

      {selectedLabelCategory && labelsLocked && (
        <Alert color="info" className="mb-3">
          <FontAwesomeIcon icon="lock" className="mr-2" />
          The labels of outcome <strong>
            {selectedLabelCategory.name}
          </strong>{' '}
          are locked: a locked setup uses them. They can't be edited and the
          outcome can't be deleted (it can still be renamed). Create a new
          outcome to use different labels.
        </Alert>
      )}

      {/* Alert for all default values */}
      {selectedLabelCategory && outcomes && areAllDefaultValues(outcomes) && (
        <Alert color="danger" className="mb-3">
          <FontAwesomeIcon icon="exclamation-triangle" className="mr-2" />
          <strong>
            Outcomes set as Undefined. Please upload a .csv file using the
            "Import Labels" button with{' '}
            {selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
              ? 'real outcome values'
              : 'real event and time values'}
            .
          </strong>
        </Alert>
      )}

      {/* Alert for partial default values */}
      {selectedLabelCategory && outcomes && hasSomeDefaultValues(outcomes) && (
        <Alert color="danger" className="mb-3">
          <FontAwesomeIcon icon="exclamation-triangle" className="mr-2" />
          <strong>Some patients still have Undefined values. </strong>
          Please update all patient{' '}
          {selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
            ? 'outcomes'
            : 'event and time values'}{' '}
          or remove incomplete entries before training the model.
        </Alert>
      )}

      {labelCategories.length === 0 && (
        <p>
          No outcomes have been created yet, click on the button below to get
          started.
        </p>
      )}
      <Button color="primary" onClick={handleCreateOutcomeClick}>
        Create New Outcome
      </Button>
      {labelCategories.length > 0 && (
        <FormGroup>
          <Label for="outcomeList">Select the current Outcome</Label>
          <InputGroup>
            <Input
              type="select"
              id="outcomeList"
              name="outcomeList"
              value={selectedLabelCategory ? selectedLabelCategory.id : ''}
              onChange={handleOutcomeChange}
            >
              {/* A setup always has an outcome: no "none" choice once set */}
              {!selectedLabelCategory && (
                <option key="EMPTY" value="">
                  No Outcome Selected
                </option>
              )}
              {used.length > 0 && (
                <optgroup label="Used by other setups of this extraction">
                  {used.map(({ category, setupNames }) => (
                    <option key={category.id} value={category.id}>
                      {outcomeOptionLabel(category, setupNames)}
                    </option>
                  ))}
                </optgroup>
              )}
              {other.length > 0 && (
                <optgroup
                  label={used.length > 0 ? 'Other outcomes' : 'Outcomes'}
                >
                  {other.map(({ category }) => (
                    <option key={category.id} value={category.id}>
                      {outcomeOptionLabel(category)}
                    </option>
                  ))}
                </optgroup>
              )}
            </Input>
            {selectedLabelCategory && (
              <>
                <InputGroupAddon addonType="append">
                  <Button color="success" onClick={handleEditOutcomeClick}>
                    <FontAwesomeIcon icon="pencil-alt" title="Edit Outcome" />
                  </Button>
                </InputGroupAddon>
                <InputGroupAddon addonType="append">
                  <Button
                    color="danger"
                    onClick={handleDeleteOutcomeClick}
                    disabled={labelsLocked}
                  >
                    <FontAwesomeIcon icon="trash-alt" title="Delete Outcome" />
                  </Button>
                </InputGroupAddon>
              </>
            )}
          </InputGroup>
        </FormGroup>
      )}
      {selectedLabelCategory && (
        <>
          <DataLabels
            albumID={albumID}
            dataPoints={dataPoints}
            isSavingLabels={isSavingLabels}
            setIsSavingLabels={setIsSavingLabels}
            selectedLabelCategory={selectedLabelCategory}
            setLabelCategories={setLabelCategories}
            outcomes={outcomes}
            setFeaturesChart={setFeaturesChart}
            featureExtractionID={featureExtractionID}
            outcomeColumns={
              selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
                ? CLASSIFICATION_OUTCOMES
                : SURVIVAL_OUTCOMES
            }
            validateLabelFile={(file, dataPoints) =>
              validateLabelFile(
                file,
                dataPoints,
                selectedLabelCategory.label_type === MODEL_TYPES.CLASSIFICATION
                  ? CLASSIFICATION_OUTCOMES
                  : SURVIVAL_OUTCOMES
              )
            }
            updateSetup={updateSetup}
            labelsLocked={labelsLocked}
          />
        </>
      )}
      <MyModal
        isOpen={outcomeModalOpen}
        toggle={toggleOutcomeModal}
        title={isEditingOutcome ? 'Edit outcome' : 'Create a new outcome'}
      >
        <Form
          onSubmit={
            isEditingOutcome
              ? handleEditOutcomeSubmit
              : handleCreateOutcomeSubmit
          }
        >
          <FormGroup>
            <Label for="newOutcomeName">Outcome Name</Label>
            <Input
              type="text"
              id="newOutcomeName"
              placeholder="Outcome Name"
              required
              value={newOutcomeName}
              invalid={!!duplicateOutcome}
              onChange={handleOutcomeNameChange}
            />
            <FormFeedback>
              An outcome named "{duplicateOutcome && duplicateOutcome.name}"
              already exists
              {isEditingOutcome ? '.' : ': select it in the list instead.'}
            </FormFeedback>
          </FormGroup>
          <FormGroup>
            <Label for="newOutcomeType">Outcome Type</Label>
            <Input
              type="select"
              id="outcome-type"
              name="outcome-type"
              value={newOutcomeType}
              onChange={handleOutcomeTypeChange}
              disabled={isEditingOutcome}
            >
              {Object.keys(MODEL_TYPES).map((key) => (
                <option key={key} value={MODEL_TYPES[key]}>
                  {MODEL_TYPES[key]}
                </option>
              ))}
            </Input>
            <FormText color="muted">
              Select whether this outcome will be used for classification or
              survival tasks.
            </FormText>
          </FormGroup>
          <Button color="primary" type="submit" disabled={!!duplicateOutcome}>
            {isEditingOutcome ? 'Save Outcome' : 'Create New Outcome'}
          </Button>
        </Form>
      </MyModal>
    </>
  );
}
