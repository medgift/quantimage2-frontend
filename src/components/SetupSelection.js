import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Collapse, ListGroup, ListGroupItem } from 'reactstrap';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { groupSetups, isDraft, setupLandingPath } from '../utils/setups';

// Setups of the latest extraction: standard (newest first), then a collapsed
// Legacy group, then Unassigned. Selecting one changes the URL.
export default function SetupSelection({
  albumID,
  setups,
  currentSetupID,
  onNewSetup,
  onCopySetup,
}) {
  const [isLegacyOpen, setIsLegacyOpen] = useState(false);

  const { standard, legacy, unassigned } = groupSetups(setups);

  const selectedID =
    currentSetupID === null || currentSetupID === undefined
      ? null
      : +currentSetupID;

  // Keep the selected setup visible when it is a legacy one
  const currentIsLegacy = legacy.some((s) => s.id === selectedID);
  useEffect(() => {
    if (currentIsLegacy) setIsLegacyOpen(true);
  }, [currentIsLegacy]);

  const setupItem = (setup, label) => (
    <ListGroupItem
      key={setup.id}
      tag={Link}
      to={setupLandingPath(albumID, setup)}
      active={setup.id === selectedID ? true : null}
      className="d-flex justify-content-between align-items-center"
    >
      <span>{label || setup.name}</span>
      {isDraft(setup) ? (
        <Badge color="warning" pill>
          Draft
        </Badge>
      ) : setup.locked_at ? (
        <span title="Locked">
          <FontAwesomeIcon icon="lock" />
        </span>
      ) : null}
    </ListGroupItem>
  );

  return (
    <div style={{ margin: '0.5em' }}>
      <h5 style={{ marginTop: '16px' }}>Analysis setups</h5>
      <ListGroup>
        {standard.map((s) => setupItem(s))}
        {standard.length === 0 && legacy.length === 0 && !unassigned && (
          <ListGroupItem className="text-muted">
            <small>No setup yet</small>
          </ListGroupItem>
        )}
      </ListGroup>
      {legacy.length > 0 && (
        <>
          <Button
            color="link"
            size="sm"
            className="p-0 mt-1"
            onClick={() => setIsLegacyOpen((open) => !open)}
            aria-expanded={isLegacyOpen}
          >
            Legacy ({legacy.length})
          </Button>
          <Collapse isOpen={isLegacyOpen}>
            <ListGroup>{legacy.map((s) => setupItem(s))}</ListGroup>
          </Collapse>
        </>
      )}
      {unassigned && (
        <ListGroup className="mt-1">
          {setupItem(unassigned, 'Unassigned')}
        </ListGroup>
      )}
      {/* Optional: the Features page creates setups from its Setup tab */}
      {(onNewSetup || onCopySetup) && (
        <div className="d-flex justify-content-between mt-2">
          {onNewSetup && (
            <Button color="primary" size="sm" onClick={onNewSetup}>
              New setup
            </Button>
          )}
          {onCopySetup && (
            <Button color="secondary" size="sm" onClick={onCopySetup}>
              Copy setup…
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
