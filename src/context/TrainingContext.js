import React, { createContext, useCallback, useEffect, useState } from 'react';

import SocketContext from './SocketContext';
import { SOCKETIO_MESSAGES, TRAINING_PHASES } from '../config/constants';

// Trainings started in this browser session, kept above the routes so that
// leaving the Train tab (which unmounts it) doesn't lose a running training.
// Keyed by setup + collection: one training at a time for each.
export const trainingKey = (setupID, collectionID) =>
  `${setupID}:${collectionID ?? ''}`;

export const TRAINING_STATES = {
  STARTING: 'starting', // request sent, no training-id yet
  RUNNING: 'running',
  COMPLETE: 'complete',
  FAILED: 'failed',
};

export const isTrainingActive = (entry) =>
  !!entry &&
  (entry.state === TRAINING_STATES.STARTING ||
    entry.state === TRAINING_STATES.RUNNING);

// Same handling of `training-status` messages as before, per training
function applyStatus(entry, status) {
  if (status.complete)
    return { ...entry, state: TRAINING_STATES.COMPLETE, model: status.model };
  if (status.failed)
    return { ...entry, state: TRAINING_STATES.FAILED, error: status.error };

  switch (status.phase) {
    case TRAINING_PHASES.PENDING:
      return { ...entry, phase: TRAINING_PHASES.PENDING };
    case TRAINING_PHASES.TESTING:
      return {
        ...entry,
        phase: TRAINING_PHASES.TESTING,
        nSteps: status.total,
        step: status.current,
      };
    case TRAINING_PHASES.SAVING:
      return { ...entry, phase: TRAINING_PHASES.SAVING, nSteps: 0, step: 0 };
    case TRAINING_PHASES.TRAINING:
      return {
        ...entry,
        phase: TRAINING_PHASES.TRAINING,
        step: entry.step + 1,
      };
    default:
      return { ...entry, step: entry.step + 1 };
  }
}

// The registry itself; listens to the socket only while something trains
// (the backend broadcasts every user's training updates)
export function useTrainingRegistry(socket) {
  const [trainings, setTrainings] = useState({});

  const anyRunning = Object.values(trainings).some(
    (t) => t.state === TRAINING_STATES.RUNNING
  );

  useEffect(() => {
    if (!socket || !anyRunning) return;

    const handleStatus = (status) => {
      const trainingID = status['training-id'];
      setTrainings((all) => {
        const key = Object.keys(all).find(
          (k) =>
            all[k].trainingID === trainingID &&
            all[k].state === TRAINING_STATES.RUNNING
        );
        if (!key) return all;
        return { ...all, [key]: applyStatus(all[key], status) };
      });
    };

    socket.on(SOCKETIO_MESSAGES.TRAINING_STATUS, handleStatus);
    return () => {
      socket.off(SOCKETIO_MESSAGES.TRAINING_STATUS, handleStatus);
    };
  }, [socket, anyRunning]);

  const update = useCallback(
    (key, entry) => setTrainings((all) => ({ ...all, [key]: entry })),
    []
  );

  const begin = useCallback(
    (key) =>
      update(key, {
        state: TRAINING_STATES.STARTING,
        trainingID: null,
        phase: TRAINING_PHASES.TRAINING,
        nSteps: 0,
        step: 0,
        error: null,
        model: null,
      }),
    [update]
  );

  const started = useCallback(
    (key, trainingID, nSteps) =>
      setTrainings((all) => ({
        ...all,
        [key]: {
          ...all[key],
          state: TRAINING_STATES.RUNNING,
          trainingID,
          nSteps,
        },
      })),
    []
  );

  const failed = useCallback(
    (key, error) =>
      setTrainings((all) => ({
        ...all,
        [key]: { ...all[key], state: TRAINING_STATES.FAILED, error },
      })),
    []
  );

  return { trainings, begin, started, failed };
}

export const TrainingContext = createContext(null);

export function TrainingProvider({ children }) {
  const socket = React.useContext(SocketContext);
  const registry = useTrainingRegistry(socket);

  return (
    <TrainingContext.Provider value={registry}>
      {children}
    </TrainingContext.Provider>
  );
}
