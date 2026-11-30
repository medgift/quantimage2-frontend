import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Form,
  FormGroup,
  Input,
  Label,
  Spinner,
} from 'reactstrap';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';

import Backend from '../services/backend';
import MyModal from './MyModal';
import { isUnassigned } from '../utils/setups';

// Copies a setup of any extraction of the album (older ones included) into
// the current extraction, or duplicates one in place. The copy is a draft.
export default function CopySetupModal({
  isOpen,
  toggle,
  albumID,
  extractionID,
  sourceSetup,
  onSetupCreated,
  onCopied,
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();
  const alertRef = useRef(alert);
  useEffect(() => {
    alertRef.current = alert;
  });

  const [setups, setSetups] = useState(null);
  const [sourceID, setSourceID] = useState('');
  const [name, setName] = useState('');
  const [includeCollections, setIncludeCollections] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [result, setResult] = useState(null);

  // Load the album's setups each time the window opens
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setSetups(null);
    setResult(null);
    setName('');
    setIncludeCollections(false);
    setSourceID(sourceSetup ? `${sourceSetup.id}` : '');

    Backend.setupsByAlbum(keycloak.token, albumID)
      .then((all) => {
        if (!cancelled) setSetups(all.filter((s) => !isUnassigned(s)));
      })
      .catch((err) => {
        if (!cancelled) {
          setSetups([]);
          alertRef.current.error(err.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, albumID, keycloak.token, sourceSetup]);

  const source = setups && setups.find((s) => s.id === +sourceID);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!source) return;

    setIsCopying(true);
    try {
      const copied = await Backend.copySetup(
        keycloak.token,
        source.id,
        extractionID,
        { name: name.trim(), includeCollections }
      );
      setResult(copied);
      // The copy exists now, even if the window is closed without opening it
      onSetupCreated(copied.setup);
    } catch (err) {
      alert.error(err.message);
    } finally {
      setIsCopying(false);
    }
  };

  const extractionLabel = (s) =>
    s.feature_extraction_id === extractionID
      ? 'current extraction'
      : `extraction #${s.feature_extraction_id}`;

  return (
    <MyModal isOpen={isOpen} toggle={toggle} title="Copy analysis setup">
      {result ? (
        <>
          <p>
            Created the draft <strong>{result.setup.name}</strong>
            {result.collections && result.collections.length > 0 && (
              <> with {result.collections.length} collections</>
            )}
            .
          </p>
          <ul className="text-left">
            <li>
              {result.dropped_patients} patients of the copied split are not in
              this extraction and were dropped
            </li>
            <li>
              {result.new_patients} patients of this extraction are outside the
              copied split
            </li>
            <li>
              {result.dropped_features} collection features don't exist in this
              extraction and were dropped
            </li>
          </ul>
          <Button color="primary" onClick={() => onCopied(result)}>
            Open the draft
          </Button>
        </>
      ) : setups === null ? (
        <Spinner />
      ) : setups.length === 0 ? (
        <Alert color="info">There is no setup to copy in this album.</Alert>
      ) : (
        <Form onSubmit={handleSubmit} className="text-left">
          <FormGroup>
            <Label for="copy-setup-source">Setup to copy</Label>
            <Input
              id="copy-setup-source"
              type="select"
              value={sourceID}
              onChange={(e) => setSourceID(e.target.value)}
            >
              <option value="">Select a setup…</option>
              {setups.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({extractionLabel(s)}
                  {s.locked_at ? '' : ', draft'})
                </option>
              ))}
            </Input>
          </FormGroup>
          <FormGroup>
            <Label for="copy-setup-name">Name of the copy (optional)</Label>
            <Input
              id="copy-setup-name"
              type="text"
              placeholder={source ? `${source.name} (copy)` : ''}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormGroup>
          <FormGroup check>
            <Label check>
              <Input
                type="checkbox"
                checked={includeCollections}
                onChange={(e) => setIncludeCollections(e.target.checked)}
              />{' '}
              Copy its collections too
            </Label>
          </FormGroup>
          <p className="text-muted mt-2">
            The copy goes into the current extraction as a draft: review its
            split and lock it before training.
          </p>
          <div className="text-center">
            <Button
              color="primary"
              type="submit"
              disabled={!source || isCopying}
            >
              {isCopying ? 'Copying...' : 'Copy setup'}
            </Button>
          </div>
        </Form>
      )}
    </MyModal>
  );
}
