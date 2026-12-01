## Model Training Flow

```
User navigates to /features/:albumID/setup/:setupID[/collection/:collectionID]/train
  (locked setups only)
  │
  ├─ Train.js component displays algorithm options (LR, SVM, RF, CoxPH, etc.)
  │
  ├─ User clicks "Train Model" button
  │     Calls trainModel() from utils/feature-utils.js
  │       POST /models/:albumID with:
  │         - extraction-id
  │         - collection-id (if feature subset)
  │         - setup-id (outcome, labels and split are read from the
  │           locked setup on the server, never sent by the browser)
  │         - studies, album, modalities, rois
  │
  │     Backend:
  │       - Fetches features from DB
  │       - Encodes labels
  │       - Splits train/test (if applicable)
  │       - Dispatches Celery task: quantimage2tasks.train
  │
  │     Backend returns: { training-id, n-steps }
  │
  ├─ Running trainings live in context/TrainingContext.js (provider in
  │   AppWrapper, keyed by setup + collection), so leaving the Train tab or
  │   the page doesn't lose them; Train reads its entry back on return
  │
  ├─ Frontend subscribes to Socket.IO training-status event
  │     Updates displayed as { phase, current, total }
  │       phase: 'pending' | 'training' | 'testing'
  │
  │     Training phase: GridSearchCV iterates through folds
  │       Backend emits update per fold completion
  │
  │     Testing phase: Bootstrap iterations for test metrics
  │       Backend emits progress updates
  │
  ├─ On completion:
  │     Backend emits training-status with `complete: true` + model object
  │     Frontend adds model to list
  │     User navigates to /features/:albumID/models tab to view results
  │
  └─ ModelOverview displays trained models with metrics, ROC curves, feature importances
```

---

