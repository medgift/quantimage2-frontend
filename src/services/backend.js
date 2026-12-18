import { pythonBackendBaseURL } from './config';

import { downloadFile, rawRequest, request } from './common';
import { parseFeatureDetailsResponse } from '../utils/multipart-parser';

const baseEndpoint = `${pythonBackendBaseURL}`;

const endpoints = {
  analyze: `${baseEndpoint}/analyze`,
  extract: `${baseEndpoint}/extract`,
  extractions: `${baseEndpoint}/extractions`,
  collections: `${baseEndpoint}/feature-collections`,
  presets: `${baseEndpoint}/feature-presets`,
  models: `${baseEndpoint}/models`,
  labelCategories: `${baseEndpoint}/label-categories`,
  labels: `${baseEndpoint}/labels`,
  tasks: `${baseEndpoint}/tasks`,
  charts: `${baseEndpoint}/charts`,
  navigation: `${baseEndpoint}/navigation`,
  albums: `${baseEndpoint}/albums`,
  clinicalFeatures: `${baseEndpoint}/clinical-features`,
  clinicalFeaturesDefinitions: `${baseEndpoint}/clinical-features-definitions`,
  clinicalFeaturesFiles: `${baseEndpoint}/clinical-features-files`,
  fdr: `${baseEndpoint}/fdr`,
  analysisSetups: `${baseEndpoint}/analysis-setups`,
};

// Optional `?setup_id=` filter of the setup-scoped GET endpoints
const withSetupID = (url, setupID) =>
  setupID === null || setupID === undefined
    ? url
    : `${url}?setup_id=${encodeURIComponent(setupID)}`;

class Backend {
  async extractions(token, albumID) {
    try {
      const url = albumID
        ? `${endpoints.extractions}/album/${albumID}`
        : endpoints.extractions;
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async extraction(token, extractionID) {
    try {
      const url = `${endpoints.extractions}/${extractionID}`;
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async extractionSummary(token, extractionID, setupID) {
    try {
      const url = withSetupID(
        `${endpoints.extractions}/${extractionID}/summary`,
        setupID
      );
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async updateExtraction(token, extractionID, fields) {
    try {
      const url = `${endpoints.extractions}/${extractionID}`;

      return await request(url, {
        method: 'PATCH',
        data: fields,
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async cancelExtraction(token, extractionID) {
    try {
      const url = `${endpoints.extractions}/${extractionID}/cancel`;

      return await request(url, {
        method: 'POST',
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async extractionFeatureDetails(token, extractionID, setupID) {
    try {
      const url = withSetupID(
        `${endpoints.extractions}/${extractionID}/feature-details`,
        setupID
      );

      let response = await rawRequest(url, {
        token: token,
        headers: new Headers({ Accept: 'multipart/form-data' }),
      });

      let { featuresTabular, featuresChart } =
        await parseFeatureDetailsResponse(response);

      return { featuresTabular, featuresChart };
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async saveLabelCategory(token, albumID, labelType, name) {
    try {
      const url = `${endpoints.labelCategories}/${albumID}`;

      const data = { label_type: labelType, name };

      return await request(url, {
        token: token,
        data: data,
        method: 'POST',
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async editLabelCategory(token, labelCategoryID, name) {
    try {
      const url = `${endpoints.labels}/${labelCategoryID}`;

      const data = { name };

      return await request(url, {
        token: token,
        data: data,
        method: 'PATCH',
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async deleteLabelCategory(token, labelCategoryID) {
    try {
      const url = `${endpoints.labels}/${labelCategoryID}`;

      return await request(url, {
        token: token,
        method: 'DELETE',
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async labelCategories(token, albumID) {
    try {
      const url = `${endpoints.labelCategories}/${albumID}`;

      return await request(url, {
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async saveLabels(token, labelCollectionID, labelMap, posLabel) {
    try {
      const url = `${endpoints.labels}/${labelCollectionID}`;

      console.log('labelMap', labelMap);
      let data = { label_map: labelMap };
      if (posLabel) data.pos_label = posLabel;

      return await request(url, { method: 'POST', data: data, token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async saveClinicalFeaturesValues(
    token,
    clinicalFeatureMap,
    album_id,
    clinicalFeatureFileId
  ) {
    try {
      let data = {
        clinical_feature_map: clinicalFeatureMap,
        album_id: album_id,
        clinical_feature_file_id: clinicalFeatureFileId,
      };
      let url = `${endpoints.clinicalFeatures}?album_id=${album_id}`;
      return await request(url, { method: 'POST', data: data, token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async loadClinicalFeatures(token, patient_ids, album_id) {
    try {
      let url = `${endpoints.clinicalFeatures}?album_id=${album_id}`;

      return await request(url, {
        method: 'POST',
        token: token,
        data: { patient_ids: patient_ids },
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async filterClinicalFeatures(token, clinicalFeatureMap) {
    const url = `${endpoints.clinicalFeatures}/filter`;
    let data = { clinical_feature_map: clinicalFeatureMap };

    return await request(url, { method: 'POST', data: data, token: token });
  }

  async clinicalFeaturesUniqueValues(
    token,
    clinicalFeatureMap,
    clinicalFeaturesDefinitionsMap
  ) {
    const url = `${endpoints.clinicalFeatures}/unique-values`;
    let data = {
      clinical_feature_map: clinicalFeatureMap,
      clinical_features_definitions: clinicalFeaturesDefinitionsMap,
    };

    return await request(url, { method: 'POST', data: data, token: token });
  }

  async saveClinicalFeaturesDefinitions(
    token,
    clinicalFeaturesDefinitions,
    albumID,
    clinicalFeatureFileId
  ) {
    let data = {
      clinical_feature_definitions: clinicalFeaturesDefinitions,
      album_id: albumID,
      clinical_feature_file_id: clinicalFeatureFileId,
    };
    let url = `${endpoints.clinicalFeaturesDefinitions}?album_id=${albumID}`;
    return await request(url, { method: 'POST', data: data, token: token });
  }

  async listClinicalFeatureFiles(token, albumID) {
    const url = `${endpoints.clinicalFeaturesFiles}?album_id=${albumID}`;
    return await request(url, { method: 'GET', token: token });
  }

  // Advisory on feature names duplicated across the album's clinical files:
  // training uses each name once (newest file wins), this describes the impact.
  async getClinicalFeatureDuplicates(token, albumID) {
    const url = `${endpoints.clinicalFeatures}/duplicates?album_id=${albumID}`;
    return await request(url, { method: 'GET', token: token });
  }

  async createClinicalFeatureFile(token, albumID, name) {
    const url = `${endpoints.clinicalFeaturesFiles}?album_id=${albumID}`;
    return await request(url, {
      method: 'POST',
      token: token,
      data: { name: name },
    });
  }

  async renameClinicalFeatureFile(token, fileID, newName) {
    const url = `${endpoints.clinicalFeaturesFiles}/${fileID}`;
    return await request(url, {
      method: 'PATCH',
      token: token,
      data: { name: newName },
    });
  }

  async deleteClinicalFeatureFile(token, fileID) {
    const url = `${endpoints.clinicalFeaturesFiles}/${fileID}`;
    return await request(url, { method: 'DELETE', token: token });
  }

  async updateClinicalFeaturesDefinitions(
    token,
    clinicalFeaturesDefinitions,
    albumID
  ) {
    let data = {
      clinical_feature_definitions: clinicalFeaturesDefinitions,
      album_id: albumID,
    };
    let url = `${endpoints.clinicalFeaturesDefinitions}?album_id=${albumID}`;
    return await request(url, { method: 'PATCH', data: data, token: token });
  }

  async loadClinicalFeatureDefinitions(token, albumID) {
    let url = `${endpoints.clinicalFeaturesDefinitions}?album_id=${albumID}`;
    return await request(url, { method: 'GET', token: token });
  }

  async guessClinicalFeatureDefinitions(token, clinicalFeatureMap) {
    const url = `${endpoints.clinicalFeaturesDefinitions}/guess`;
    let data = { clinical_feature_map: clinicalFeatureMap };

    return await request(url, { method: 'POST', data: data, token: token });
  }

  async deleteClinicalFeatureDefinitions(token, albumID) {
    try {
      let url = `${endpoints.clinicalFeaturesDefinitions}?album_id=${albumID}`;
      return await request(url, {
        method: 'DELETE',
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async saveTrainingTestPatients(
    token,
    extractionID,
    collectionID,
    trainingPatients,
    testPatients
  ) {
    try {
      let url = collectionID
        ? `${endpoints.collections}/${collectionID}`
        : `${endpoints.extractions}/${extractionID}`;

      return await request(url, {
        method: 'PATCH',
        data: {
          training_patients: trainingPatients,
          test_patients: testPatients,
        },
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async models(token, albumID, setupID) {
    try {
      let url;
      if (albumID) url = withSetupID(`${endpoints.models}/${albumID}`, setupID);
      else url = `${endpoints.models}`;

      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async deleteModel(token, modelID) {
    try {
      let url = `${endpoints.models}/${modelID}`;
      return await request(url, { method: 'DELETE', token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async downloadTestMetricsValues(token, modelID) {
    let url = `${endpoints.models}/${modelID}/download-test-bootstrap-values`;

    return downloadFile(url, token);
  }

  async downloadTestScoresValues(token, modelID) {
    let url = `${endpoints.models}/${modelID}/download-test-scores-values`;

    return downloadFile(url, token);
  }

  async downloadTestFeatureImportances(token, modelID) {
    let url = `${endpoints.models}/${modelID}/download-feature-importances`;

    return downloadFile(url, token);
  }

  async getTestScoresValues(token, modelID) {
    try {
      let url = `${endpoints.models}/${modelID}/test-scores-values`;

      return await request(url, {
        token: token,
        method: 'GET',
      });
    } catch (err) {
      throw err;
    }
  }

  async getFeatureImportances(token, modelID) {
    try {
      let url = `${endpoints.models}/${modelID}/feature-importances`;

      return await request(url, {
        token: token,
        method: 'GET',
      });
    } catch (err) {
      throw err;
    }
  }

  async downloadConfiguration(token, extractionID) {
    let url = `${endpoints.extractions}/${extractionID}/download-configuration`;

    return downloadFile(url, token);
  }

  async downloadExtraction(token, extractionID) {
    let url = `${endpoints.extractions}/${extractionID}/download`;

    return downloadFile(url, token);
  }

  async downloadCollection(token, collectionID) {
    let url = `${endpoints.collections}/${collectionID}/download`;

    return downloadFile(url, token);
  }

  downloadExtractionURL(extractionID, patientID, studyDate, userID) {
    try {
      let url = `${endpoints.extractions}/${extractionID}/download`;
      if (userID) url += `?userID=${userID}`;
      return url;
      //return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  downloadCollectionURL(collectionID, patientID, studyDate, userID) {
    try {
      let url = `${endpoints.collections}/${collectionID}/download`;
      if (userID) url += `?userID=${userID}`;
      return url;
      //return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async extract(token, album_id, featureExtractionConfig, rois) {
    try {
      const url = `${endpoints.extract}/album/${album_id}`;
      return await request(url, {
        method: 'POST',
        data: { config: featureExtractionConfig, rois: rois },
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async trainModel(
    token,
    extractionID,
    collectionID,
    setupID,
    studies,
    album,
    usedModalities,
    usedROIs
  ) {
    // Outcome, labels and split come from the (locked) setup on the server
    try {
      const url = `${endpoints.models}/${album.album_id}`;
      return await request(url, {
        method: 'POST',
        data: {
          'extraction-id': extractionID,
          'collection-id': collectionID,
          'setup-id': setupID,
          studies: studies,
          album: album,
          modalities: usedModalities,
          rois: usedROIs,
        },
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async compareModels(token, modelIds) {
    let url = `${endpoints.models}/compare`;
    let data = {
      model_ids: modelIds,
    };
    return downloadFile(url, token, data);
  }

  async compareModelsData(token, modelIds) {
    const url = `${endpoints.models}/compare-data`;
    const data = { model_ids: modelIds };
    return await request(url, {
      token: token,
      method: 'POST',
      data: data,
    });
  }

  async plotTestPredictions(token, modelIds) {
    // Use the first model ID in the URL and send all IDs in the body
    const primaryModelId = Array.isArray(modelIds) ? modelIds[0] : modelIds;
    let url = `${endpoints.models}/${primaryModelId}/plot-test-predictions`;

    let requestData = {
      model_ids: modelIds, // Send array of model IDs
    };

    return await request(url, {
      token: token,
      method: 'POST',
      data: requestData, //  Changed from 'body' to 'data'
    });
  }
  async plotTrainPredictions(token, modelIds) {
    // Use the first model ID in the URL and send all IDs in the body
    const primaryModelId = Array.isArray(modelIds) ? modelIds[0] : modelIds;
    let url = `${endpoints.models}/${primaryModelId}/plot-train-predictions`;

    let requestData = {
      model_ids: modelIds,
    };

    return await request(url, {
      token: token,
      method: 'POST',
      data: requestData, // Changed from 'body' to 'data'
    });
  }

  async getROCCurveTestData(token, modelIds) {
    try {
      if (Array.isArray(modelIds) && modelIds.length > 1) {
        // Multiple models - use POST
        const primaryModelId = modelIds[0];
        let url = `${endpoints.models}/${primaryModelId}/roc-curve-test-data`;

        return await request(url, {
          token: token,
          method: 'POST',
          data: { model_ids: modelIds },
        });
      } else {
        // Single model - use GET
        const modelId = Array.isArray(modelIds) ? modelIds[0] : modelIds;
        let url = `${endpoints.models}/${modelId}/roc-curve-test-data`;

        return await request(url, {
          token: token,
          method: 'GET',
        });
      }
    } catch (err) {
      throw err;
    }
  }

  async getROCCurveTrainData(token, modelIds) {
    try {
      if (Array.isArray(modelIds) && modelIds.length > 1) {
        // Multiple models - use POST
        const primaryModelId = modelIds[0];
        let url = `${endpoints.models}/${primaryModelId}/roc-curve-train-data`;

        return await request(url, {
          token: token,
          method: 'POST',
          data: { model_ids: modelIds },
        });
      } else {
        // Single model - use GET
        const modelId = Array.isArray(modelIds) ? modelIds[0] : modelIds;
        let url = `${endpoints.models}/${modelId}/roc-curve-train-data`;

        return await request(url, {
          token: token,
          method: 'GET',
        });
      }
    } catch (err) {
      throw err;
    }
  }

  async presets(token) {
    try {
      const url = endpoints.presets;
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async preset(token, featurePresetID) {
    try {
      const url = `${endpoints.presets}/${featurePresetID}`;
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async tasks(token, studyUID) {
    try {
      const url = studyUID ? `${endpoints.tasks}/${studyUID}` : endpoints.tasks;
      return await request(url, { token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async createPreset(token, formData) {
    try {
      const url = endpoints.presets;

      return await request(url, {
        method: 'POST',
        data: formData,
        token: token,
        multipart: true,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async updatePreset(token, featurePresetID, formData) {
    try {
      const url = `${endpoints.presets}/${featurePresetID}`;

      return await request(url, {
        method: 'PATCH',
        data: formData,
        token: token,
        multipart: true,
      });
    } catch (err) {
      throw err;
    }
  }

  async saveCollectionNew(
    token,
    featureExtractionID,
    setupID,
    name,
    featureIDs
  ) {
    // The split is the setup's: nothing about it is sent
    try {
      const url = `${endpoints.collections}/new`;

      return await request(url, {
        method: 'POST',
        data: { featureExtractionID, setupID, name, featureIDs },
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async updateCollection(token, featureCollectionID, fields) {
    try {
      const url = `${endpoints.collections}/${featureCollectionID}`;

      return await request(url, {
        method: 'PATCH',
        data: fields,
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async deleteCollection(token, featureCollectionID) {
    try {
      const url = `${endpoints.collections}/${featureCollectionID}`;
      return await request(url, { method: 'DELETE', token: token });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async collectionsByExtraction(token, featureExtractionID, setupID) {
    try {
      const url = withSetupID(
        `${endpoints.collections}/extraction/${featureExtractionID}`,
        setupID
      );

      return await request(url, {
        token: token,
      });
    } catch (err) {
      throw err; // Just throw it for now
    }
  }

  async collectionDetails(token, collectionID) {
    try {
      const url = `${endpoints.collections}/${collectionID}`;

      return await request(url, { token: token });
    } catch (err) {
      throw err;
    }
  }

  async saveNavigation(token, path) {
    try {
      const url = endpoints.navigation;

      return await request(url, {
        token: token,
        method: 'POST',
        data: { path: path },
      });
    } catch (err) {
      throw err;
    }
  }

  async albumROIs(token, albumID, force) {
    try {
      let url = !force
        ? `${endpoints.albums}/${albumID}`
        : `${endpoints.albums}/${albumID}/force`;

      return await request(url, { token: token, method: 'GET' });
    } catch (err) {
      throw err;
    }
  }

  async getCurrentOutcome(token, albumID) {
    try {
      let url = `${endpoints.albums}/${albumID}/current-outcome`;

      return await request(url, { token: token });
    } catch (err) {
      throw err;
    }
  }

  async saveCurrentOutcome(token, albumID, labelCategoryID) {
    try {
      let url = `${endpoints.albums}/${albumID}/current-outcome`;

      if (labelCategoryID) url += `/${labelCategoryID}`;

      return await request(url, { token: token, method: 'PATCH' });
    } catch (err) {
      throw err;
    }
  }

  async applySimpleFDR(
    token,
    extractionID,
    selectedFeatureIDs,
    collectionID,
    album,
    albumStudies,
    labelCategoryID,
    labels,
    trainingPatients,
    FDR_THRESHOLDS_LIST,
    setupID
  ) {
    try {
      const url = `${endpoints.fdr}/simpleFDR`;

      return await request(url, {
        token: token,
        method: 'POST',
        data: {
          extraction_id: extractionID,
          selected_feature_ids: [...selectedFeatureIDs],
          collection_id: collectionID,
          album: album,
          album_studies: albumStudies,
          label_category_id: labelCategoryID,
          labels: [...labels],
          training_patients: trainingPatients,
          fdr_threshold_list: FDR_THRESHOLDS_LIST,
          setup_id: setupID,
        },
      });
    } catch (err) {
      throw err;
    }
  }

  // Analysis setups (outcome + labels + split of one extraction)
  async setupsByAlbum(token, albumID) {
    return await request(`${endpoints.analysisSetups}/album/${albumID}`, {
      token,
    });
  }

  async setupsByExtraction(token, extractionID) {
    return await request(
      `${endpoints.analysisSetups}/extraction/${extractionID}`,
      { token }
    );
  }

  async createSetup(token, extractionID, name, labelCategoryID) {
    return await request(
      `${endpoints.analysisSetups}/extraction/${extractionID}`,
      {
        method: 'POST',
        data: { name, label_category_id: labelCategoryID },
        token,
      }
    );
  }

  async setup(token, setupID) {
    return await request(`${endpoints.analysisSetups}/${setupID}`, { token });
  }

  async updateSetup(token, setupID, fields) {
    return await request(`${endpoints.analysisSetups}/${setupID}`, {
      method: 'PATCH',
      data: fields,
      token,
    });
  }

  // Resolves to the locked setup + removed_unlabelled_patients; a 400 carries
  // the validation errors in error.details
  async lockSetup(token, setupID) {
    return await request(`${endpoints.analysisSetups}/${setupID}/lock`, {
      method: 'POST',
      token,
    });
  }

  async copySetup(
    token,
    setupID,
    targetExtractionID,
    { name, includeCollections } = {}
  ) {
    const data = {
      feature_extraction_id: targetExtractionID,
      include_collections: !!includeCollections,
    };
    if (typeof name === 'string' && name !== '') data.name = name;

    return await request(`${endpoints.analysisSetups}/${setupID}/copy`, {
      method: 'POST',
      data,
      token,
    });
  }

  // deleteOutcome: also delete the setup's outcome if nothing else uses it
  // (the response's deleted.outcome says whether it was deleted)
  async deleteSetup(token, setupID, { deleteOutcome = false } = {}) {
    const query = deleteOutcome ? '?delete_outcome=true' : '';
    return await request(`${endpoints.analysisSetups}/${setupID}${query}`, {
      method: 'DELETE',
      token,
    });
  }

  async copyCollection(token, collectionID, setupID) {
    return await request(`${endpoints.collections}/${collectionID}/copy`, {
      method: 'POST',
      data: { setup_id: setupID },
      token,
    });
  }
}
const backendInstance = new Backend();
export default backendInstance;
