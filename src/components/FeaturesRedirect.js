import React, { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useKeycloak } from '@react-keycloak/web';
import { useAlert } from 'react-alert';
import { Spinner } from 'reactstrap';

import Backend from '../services/backend';
import { buildFeaturesPath, defaultSetup, mapLegacyTab } from '../utils/setups';

// Old /features and /models URLs (from before setups) land on the latest
// extraction's default setup, keeping the collection if it belongs to it.
export default function FeaturesRedirect({ tab: forcedTab }) {
  const { keycloak } = useKeycloak();
  const navigate = useNavigate();
  // useAlert returns a new object on every provider render: read it via a ref
  const alert = useAlert();
  const alertRef = useRef(alert);
  useEffect(() => {
    alertRef.current = alert;
  });
  const { albumID, collectionID, tab } = useParams();

  const token = keycloak.token;
  const targetTab = mapLegacyTab(forcedTab || tab);

  useEffect(() => {
    let cancelled = false;

    async function redirect() {
      try {
        const extraction = await Backend.extractions(token, albumID);
        const setups = await Backend.setupsByExtraction(token, extraction.id);
        const setup = defaultSetup(setups, extraction.id);

        let keptCollectionID = null;
        if (setup && collectionID) {
          const collections = await Backend.collectionsByExtraction(
            token,
            extraction.id,
            setup.id
          );
          if (collections.some((c) => c.collection.id === +collectionID))
            keptCollectionID = collectionID;
        }

        if (cancelled) return;

        navigate(
          buildFeaturesPath({
            albumID,
            setupID: setup ? setup.id : null,
            collectionID: keptCollectionID,
            tab: targetTab,
          }),
          { replace: true }
        );
      } catch (err) {
        if (cancelled) return;
        alertRef.current.error(
          `Could not open the album's features: ${err.message}`
        );
        navigate('/dashboard', { replace: true });
      }
    }

    redirect();

    return () => {
      cancelled = true;
    };
  }, [token, albumID, collectionID, targetTab, navigate]);

  return (
    <div className="Container-fill">
      <Spinner />
    </div>
  );
}
