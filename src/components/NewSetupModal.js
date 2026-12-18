import React, { useState } from 'react';
import {
  Button,
  Form,
  FormFeedback,
  FormGroup,
  Input,
  Label,
} from 'reactstrap';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';

import Backend from '../services/backend';
import MyModal from './MyModal';
import { MODEL_TYPES } from '../config/constants';
import {
  groupOutcomesByUse,
  labelStatus,
  outcomeNamed,
} from '../utils/outcomes';

const NEW_OUTCOME = 'new';

// e.g. "clas (Classification) — 21/21 labelled"
const outcomeOption = (category) =>
  `${category.name} (${category.label_type}) — ${labelStatus(category)}`;

// Creates a draft setup on the extraction, with an existing or a new outcome
export default function NewSetupModal({
  isOpen,
  toggle,
  albumID,
  extractionID,
  labelCategories,
  setLabelCategories,
  setups,
  onCreated,
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();

  const [name, setName] = useState('');
  const [outcomeID, setOutcomeID] = useState('');
  const [newOutcomeName, setNewOutcomeName] = useState('');
  const [newOutcomeType, setNewOutcomeType] = useState(
    MODEL_TYPES.CLASSIFICATION
  );
  const [isSaving, setIsSaving] = useState(false);

  const categories = labelCategories || [];
  const creatingOutcome = outcomeID === NEW_OUTCOME || categories.length === 0;
  // Outcomes are shared by the album's extractions: one name, one outcome
  const duplicateOutcome = creatingOutcome
    ? outcomeNamed(categories, newOutcomeName)
    : null;
  const { used, other } = groupOutcomesByUse(categories, setups);

  const reset = () => {
    setName('');
    setOutcomeID('');
    setNewOutcomeName('');
    setNewOutcomeType(MODEL_TYPES.CLASSIFICATION);
  };

  const handleToggle = () => {
    reset();
    toggle();
  };

  const canSave =
    name.trim() !== '' &&
    (creatingOutcome
      ? newOutcomeName.trim() !== '' && !duplicateOutcome
      : outcomeID !== '') &&
    !isSaving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;

    setIsSaving(true);
    try {
      let labelCategoryID = +outcomeID;
      if (creatingOutcome) {
        const outcome = await Backend.saveLabelCategory(
          keycloak.token,
          albumID,
          newOutcomeType,
          newOutcomeName.trim()
        );
        setLabelCategories((c) => [...(c || []), outcome]);
        // Select it, so a retry after a failed setup creation reuses it
        setOutcomeID(`${outcome.id}`);
        labelCategoryID = outcome.id;
      }

      const setup = await Backend.createSetup(
        keycloak.token,
        extractionID,
        name.trim(),
        labelCategoryID
      );
      reset();
      onCreated(setup);
    } catch (err) {
      alert.error(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <MyModal isOpen={isOpen} toggle={handleToggle} title="New analysis setup">
      <Form onSubmit={handleSubmit} className="text-left">
        <FormGroup>
          <Label for="new-setup-name">Setup name</Label>
          <Input
            id="new-setup-name"
            type="text"
            placeholder="e.g. Recurrence 80/20"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </FormGroup>
        {categories.length > 0 && (
          <FormGroup>
            <Label for="new-setup-outcome">Outcome</Label>
            <Input
              id="new-setup-outcome"
              type="select"
              value={outcomeID}
              onChange={(e) => setOutcomeID(e.target.value)}
            >
              <option value="">Select an outcome…</option>
              {used.length > 0 && (
                <optgroup label="Used by setups of this extraction">
                  {used.map(({ category, setupNames }) => (
                    <option key={category.id} value={category.id}>
                      {`${outcomeOption(category)} · ${setupNames.join(', ')}`}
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
                      {outcomeOption(category)}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value={NEW_OUTCOME}>+ Create a new outcome</option>
            </Input>
          </FormGroup>
        )}
        {creatingOutcome && (
          <>
            <FormGroup>
              <Label for="new-setup-outcome-name">New outcome name</Label>
              <Input
                id="new-setup-outcome-name"
                type="text"
                placeholder="Outcome name"
                value={newOutcomeName}
                invalid={!!duplicateOutcome}
                onChange={(e) => setNewOutcomeName(e.target.value)}
              />
              <FormFeedback>
                An outcome named "{duplicateOutcome && duplicateOutcome.name}"
                already exists: pick it from the list above.
              </FormFeedback>
            </FormGroup>
            <FormGroup>
              <Label for="new-setup-outcome-type">Outcome type</Label>
              <Input
                id="new-setup-outcome-type"
                type="select"
                value={newOutcomeType}
                onChange={(e) => setNewOutcomeType(e.target.value)}
              >
                {Object.values(MODEL_TYPES).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Input>
            </FormGroup>
          </>
        )}
        <div className="text-center">
          <Button color="primary" type="submit" disabled={!canSave}>
            {isSaving ? 'Creating setup...' : 'Create setup'}
          </Button>
        </div>
      </Form>
    </MyModal>
  );
}
