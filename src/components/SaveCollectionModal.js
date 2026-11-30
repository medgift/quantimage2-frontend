import React, { useEffect, useState } from 'react';
import { Button, Form, FormGroup, Input, Label } from 'reactstrap';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';

import Backend from '../services/backend';
import MyModal from './MyModal';

// Window to save a feature selection as a new collection of the setup.
// Shared by Feature Selection (Visualisation) and Model Training (Train).
export default function SaveCollectionModal({
  isOpen,
  toggle,
  featureIDs,
  featureExtractionID,
  setupID,
  onSaved,
  extraContent,
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();

  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Start with an empty name every time the window opens
  useEffect(() => {
    if (isOpen) setName('');
  }, [isOpen]);

  const handleSave = async () => {
    if (name === '' || isSaving) return;

    setIsSaving(true);
    let newCollection;
    try {
      newCollection = await Backend.saveCollectionNew(
        keycloak.token,
        featureExtractionID,
        setupID,
        name,
        featureIDs ? [...featureIDs] : []
      );
    } catch (err) {
      setIsSaving(false);
      alert.error(err.message);
      return;
    }
    setIsSaving(false);
    onSaved(newCollection);
  };

  return (
    <MyModal
      isOpen={isOpen}
      toggle={toggle}
      title={<span>Create new collection</span>}
    >
      {extraContent}
      <p>
        The collection contains{' '}
        <strong>{featureIDs ? featureIDs.length : '?'}</strong> different
        features (combining modalities, ROIs & feature types)
      </p>
      <Form
        onSubmit={async (e) => {
          e.preventDefault();
          await handleSave();
        }}
      >
        <FormGroup>
          <Label for="collectionName">New Collection Name</Label>
          <Input
            type="text"
            name="collectionName"
            id="collectionName"
            placeholder="New collection name..."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </FormGroup>
        <Button
          color="primary"
          onClick={handleSave}
          disabled={name === '' || isSaving}
        >
          {isSaving ? 'Saving Collection...' : 'Save Collection'}
        </Button>
      </Form>
    </MyModal>
  );
}
