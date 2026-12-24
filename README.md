# QuantImage v2 - Frontend

## Changelog

These version numbers refer to frontend releases for this repository.

### 3.5

Requires backend **3.5.0** (analysis setups, with its migration run first); deploy both together.

- **Analysis setups** — An analysis setup (an outcome, its labels and a train/test or full-dataset split of the latest extraction) is now the top-level choice on the Features page, picked in a new selector above the collections list. URLs carry it: `/features/<album>/setup/<setup>/<tab>` (and `/collection/<collection>/<tab>`). Old bookmarks, the Dashboard's "Explore Features" and `/models/<album>` land on the most recently updated setup of the latest extraction (keeping a bookmarked collection in its own setup).
- **Outcome & Data Split tab** — Replaces the Outcomes and Data Splitting tabs, and is where setups are created ("New setup", "Copy setup…"). With no setup yet it explains why one is needed and its steps: outcome and labels (binary classification or survival), data split, lock. On a **draft** setup you pick or create the outcome, edit its labels and tune the split as before, all saved on the setup; saving labels resets only that draft's split. **Lock setup** freezes labels and split (patients without a complete label are dropped and the count is shown; validation errors from the backend are listed). A **locked** setup shows a read-only summary (outcome, label counts, split, patient IDs on demand, lock date) with "New setup from this one". Outcomes whose labels a locked setup uses can only be renamed. Setups can be deleted (with their collections and models), optionally with their outcome when no other setup uses it (ticked by default when it has no labels). The outcome lists (New setup and the draft's outcome editor) are grouped by use with each outcome's label status ("21/21 labelled", "no labels yet"), and outcome names must be unique in the album.
- **Gating** — Before any setup exists, Overview and Feature Table stay open (the extraction's own output) next to the Outcome & Data Split tab; the other tabs need a setup. On a draft, Feature Selection, Model Training and Model Evaluation are disabled ("Lock the setup first"). Data migrated from before setups appears as **Legacy** setups (with a warning when their models were trained on different splits) and an **Unassigned** setup (Overview, Feature Table and "Copy to setup…" only).
- **Copy setup / collection** — "Copy setup…" copies a setup from any extraction of the album (or duplicates one in place), optionally with its collections, and reports dropped patients, patients outside the split and dropped features. Each collection can be copied to another locked setup of the extraction.
- **Model Training** — A single view: training form (with the setup, outcome and split in its header), progress, and the models already trained in this setup + collection below, with a link to Model Evaluation. Once models exist the parameters / validation text is folded ("Show model parameters and validation") so they stand out. With unsaved feature-selection changes, a warning names the collection the model will be trained on, and clicking Train opens the save-collection window ("Save Collection", or "Train on '<collection>' instead"). Training sends only the setup; labels and split come from the server.
- **Training in progress** — A running training is kept while you move around the app: back on Model Training it still shows its progress and Train stays disabled until it finishes (or fails, with the error shown); a model finished meanwhile appears in the list. A full page reload still loses track of it.
- **CoxPH feature limit** — For survival outcomes, Model Training says that the Cox Proportional Hazards Model is only trained with **500 features or fewer**, and marks it "Not trained" when the saved collection (or All features, clinical ones included) has more. The count is approximate near the limit: the backend, which applies it, counts the columns left after encoding clinical features and dropping empty ones.
- **Feature Selection** — The correlation threshold now defaults to **0.8** (was 0.5, which dropped many non-redundant features). Until correlated features have been dropped, a warning next to "Select features with FDR" recommends doing it first: FDR tests each feature on its own, so redundant features are kept or rejected together. Undoing the drop brings the warning back. The FDR q-value slider always matches the selection: at a q-value where no feature passes, no feature is selected (with a note to move the slider higher or Undo). Moving the slider doesn't add Undo steps: one Undo goes back to the selection before FDR, which can then run again.
- **Model Evaluation** — Lists only the setup's models, so models of different setups can't be compared; selecting models trained on different splits (legacy setups) shows a warning naming them. Errors from compare / plots / delete are shown instead of being swallowed.
- **Dates** — All dates are shown in local time (backend 3.5.0 sends them with a UTC offset).

### 3.4

- **FDR feature selection** — The Feature Selection panel on the Visualisation page replaces F-value ranking with Benjamini-Hochberg FDR screening: each selected feature is tested on its own against the outcome, and a slider and chart show how many features are kept at each q-value (0.05 by default), along with the kept features and their adjusted p-values. Available once an outcome is selected, and requires the backend FDR endpoint (`POST /fdr/simpleFDR`).
- **Extraction overview** — The Overview tab shows three cards built from the new backend endpoint `GET /extractions/<id>/summary` (`src/components/ExtractionSummary.js`). Configuration: per modality, the resampling spacing, interpolation, normalization and discretization, plus padding and image types. Features: feature types by family, image filters, modalities and ROIs. Dataset: extraction or collection date, patients (studies only when the counts differ), outcome with class balance or events/censored, unlabelled patients, and the train/test split. In a collection, features and split come from the collection, and the dataset values follow outcome and split changes made in the session. The old Overview table, hidden since the Model Training refactor, was removed.
- **Clinical CSV uploads** — A CSV that matches none of the album's patients is rejected before anything is saved, and a failed upload no longer leaves an orphan file behind.
- **Advanced extraction config** — Opening "Edit Configuration (Advanced)" without editing it no longer makes the extraction fail with a misleading backend error; the selected preset is used instead.
- **Home page video** — The home page video loads again after SWITCHdrive changed how its public download links redirect.
- **Clearer request errors** — When the server answers with a non-JSON error page, the message now shows the HTTP status instead of "Unexpected token '<'".

### 3.3

- **Multi-file clinical features** — New clinical features structure allowing multiple CSV files per album. Clinical feature IDs are now namespaced as `<file_id>::<name>`, so columns with the same name from different files no longer collide.
- **New logo** — QuantImage v2 logo added to the home page hero and the in-app header (`public/logo/`), along with an updated favicon.

### 3.2

- **Backend compatibility update** — Compatible with the backend after its upgrade to Python 3.12.

### 3.1

- Previous stable frontend release.

## Context

This repository is part of the QuantImage v2 platform, which includes the following repositories:

- https://github.com/medgift/quantimage2-setup - Setup script for the platform
- https://github.com/medgift/quantimage2-frontend - Frontend in React
- https://github.com/medgift/quantimage2_backend - Backend in Python
- https://github.com/medgift/quantimage2-kheops - Custom configuration for the [Kheops](https://kheops.online) platform

## Project Structure

### Docker

The project uses Docker for easy build & deployment, using the following files :

- `Dockerfile` : Installs the project dependencies and starts the development server
- `Dockerfile.prod` : Builds the production version of the app and serves it using nginx
- `docker-compose.yml` : Base Docker Compose file
- `docker-compose.override.yml` : Override file for local development, exposing port 3000 & mapping the source directory to the container.
- `docker-compose.local.yml` : File for testing the production build locally without Traefik
- `docker-compose.vm.yml` : File for the [QuantImage v2 VM](https://medgift.github.io/quantimage-v2-info/#getting-started), restarting the container automatically on reboot or crash**
- `docker-compose.prod.yml` : Production file for use with Traefik

### Code Structure

```
│   App.js & all pages of the application
│
├───assets    : Images & Common options for charts
│
├───components : Reusable components that are part of pages
│
├───config     : Constants used for feature mapping, outcome fields etc.
│
├───context    : Global data for the app (User & Socket.IO)
│
├───dicom      : DICOM field mappings (name -> tag)
│
├───services   : Functions for making calls to the Kheops & Backend APIs
|
└───utils      : Utility functions (feature mapping, parsing files, etc.)
```

> NOTE : This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).
