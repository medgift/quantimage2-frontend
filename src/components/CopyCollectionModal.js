import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, ListGroup, ListGroupItem } from 'reactstrap';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';

import Backend from '../services/backend';
import MyModal from './MyModal';
import { buildFeaturesPath, isUnassigned } from '../utils/setups';

// Copies a collection into another locked setup of the same extraction
export default function CopyCollectionModal({
  isOpen,
  toggle,
  albumID,
  collection,
  setups,
  currentSetupID,
}) {
  const { keycloak } = useKeycloak();
  const alert = useAlert();

  const [copyingTo, setCopyingTo] = useState(null);
  const [copy, setCopy] = useState(null);

  const targets = (setups || []).filter(
    (s) => s.id !== +currentSetupID && s.locked_at && !isUnassigned(s)
  );

  const handleToggle = () => {
    setCopy(null);
    toggle();
  };

  const handleCopy = async (setup) => {
    setCopyingTo(setup.id);
    try {
      const copied = await Backend.copyCollection(
        keycloak.token,
        collection.collection.id,
        setup.id
      );
      setCopy({ setup, collection: copied });
    } catch (err) {
      alert.error(err.message);
    } finally {
      setCopyingTo(null);
    }
  };

  if (!collection) return null;

  return (
    <MyModal
      isOpen={isOpen}
      toggle={handleToggle}
      title={<span>Copy collection "{collection.collection.name}"</span>}
    >
      {copy ? (
        <>
          <p>
            Copied to setup <strong>{copy.setup.name}</strong> as{' '}
            <strong>{copy.collection.collection.name}</strong>.
          </p>
          <Button
            color="primary"
            tag={Link}
            to={buildFeaturesPath({
              albumID,
              setupID: copy.setup.id,
              collectionID: copy.collection.collection.id,
              tab: 'overview',
            })}
            onClick={handleToggle}
          >
            Open the copy
          </Button>
        </>
      ) : targets.length === 0 ? (
        <Alert color="info">
          There is no other locked setup in this extraction to copy the
          collection to.
        </Alert>
      ) : (
        <>
          <p>Copy the collection's features into a locked setup:</p>
          <ListGroup>
            {targets.map((s) => (
              <ListGroupItem
                key={s.id}
                className="d-flex justify-content-between align-items-center"
              >
                <span>
                  {s.name}{' '}
                  <small className="text-muted">({s.label_category})</small>
                </span>
                <Button
                  color="primary"
                  size="sm"
                  onClick={() => handleCopy(s)}
                  disabled={copyingTo !== null}
                >
                  {copyingTo === s.id ? 'Copying...' : 'Copy here'}
                </Button>
              </ListGroupItem>
            ))}
          </ListGroup>
        </>
      )}
    </MyModal>
  );
}
