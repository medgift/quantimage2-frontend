import React from 'react';
import { Button, ListGroup, ListGroupItem } from 'reactstrap';

import { useParams, Link } from 'react-router-dom';
import { buildFeaturesPath } from '../utils/setups';

// Collections of the selected setup; "All features" is the setup's
// no-collection entry
export default function CollectionSelection({
  setupName,
  collections,
  onCopyCollection,
}) {
  const { albumID, setupID, collectionID, tab } = useParams();

  const tabToShow = tab ? tab : 'overview';

  return collections ? (
    <div style={{ margin: '0.5em' }}>
      <h5 style={{ marginTop: '16px' }}>
        Collections of <strong>{setupName}</strong>
      </h5>
      <ListGroup>
        <ListGroupItem
          key="all-features"
          tag={Link}
          to={buildFeaturesPath({ albumID, setupID, tab: tabToShow })}
          active={!collectionID ? true : null}
        >
          All features
        </ListGroupItem>
        {collections.map((c) => (
          <ListGroupItem
            id={c.collection.id}
            key={c.collection.id}
            className="d-flex justify-content-between align-items-center"
            active={+collectionID === c.collection.id ? true : null}
          >
            <Link
              to={buildFeaturesPath({
                albumID,
                setupID,
                collectionID: c.collection.id,
                tab: tabToShow,
              })}
              className="flex-grow-1 text-left"
              style={{ color: 'inherit' }}
            >
              {c.collection.name}
            </Link>
            {onCopyCollection && (
              <Button
                color="link"
                size="sm"
                className="p-0 ml-2"
                style={{ color: 'inherit' }}
                onClick={() => onCopyCollection(c)}
              >
                <small>Copy to setup…</small>
              </Button>
            )}
          </ListGroupItem>
        ))}
      </ListGroup>
    </div>
  ) : null;
}
