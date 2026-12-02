import Backend from './backend';
import { request } from './common';

// Jest 27 cannot resolve csv-parse's package "exports" ("csv-parse/sync"),
// imported transitively. It is not used by the code under test here.
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'ERROR',
    json: () => Promise.resolve(body),
  };
}

const SETUP = {
  id: 12,
  feature_extraction_id: 7,
  label_category_id: 3,
  label_category: 'Recurrence',
  name: 'Setup A',
  kind: 'standard',
  locked_at: null,
};

const originalFetch = global.fetch;

function mockFetchOnce(status, body) {
  global.fetch = jest.fn(() => Promise.resolve(jsonResponse(status, body)));
}

function lastCall() {
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url, options = {}] = global.fetch.mock.calls[0];
  return {
    url,
    method: (options.method || 'GET').toUpperCase(),
    body: options.body !== undefined ? JSON.parse(options.body) : undefined,
    auth: options.headers ? options.headers.get('Authorization') : null,
  };
}

afterEach(() => {
  global.fetch = originalFetch;
});

describe('common.request errors', () => {
  it('keeps the backend error message and adds status and details', async () => {
    mockFetchOnce(400, {
      error: 'Setup cannot be locked',
      details: ['Patient P5 has no label', 'Test set has a single class'],
    });

    let error;
    try {
      await request('http://backend/analysis-setups/12/lock', {
        method: 'POST',
        token: 'tok',
      });
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Setup cannot be locked');
    expect(error.status).toBe(400);
    expect(error.details).toEqual([
      'Patient P5 has no label',
      'Test set has a single class',
    ]);
  });

  it('uses body.message when there is no body.error, details undefined', async () => {
    mockFetchOnce(409, { message: 'Setup is locked' });

    let error;
    try {
      await request('http://backend/x', { token: 'tok' });
    } catch (e) {
      error = e;
    }

    expect(error.message).toBe('Setup is locked');
    expect(error.status).toBe(409);
    expect(error.details).toBeUndefined();
  });

  it('falls back to a generic message with the status when the body is not JSON', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: () => Promise.reject(new SyntaxError('Unexpected token <')),
      })
    );

    let error;
    try {
      await request('http://backend/x', { token: 'tok' });
    } catch (e) {
      error = e;
    }

    expect(error.message).toBe('Request failed (502 Bad Gateway)');
    expect(error.status).toBe(502);
    expect(error.details).toBeUndefined();
  });
});

describe('Backend analysis setup methods', () => {
  it('setupsByAlbum GETs /analysis-setups/album/<albumID>', async () => {
    mockFetchOnce(200, [SETUP]);

    const result = await Backend.setupsByAlbum('tok', 'alb1');

    expect(result).toEqual([SETUP]);
    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/album\/alb1$/);
    expect(method).toBe('GET');
    expect(auth).toBe('Bearer tok');
  });

  it('setupsByExtraction GETs /analysis-setups/extraction/<extractionID>', async () => {
    mockFetchOnce(200, [SETUP]);

    const result = await Backend.setupsByExtraction('tok', 7);

    expect(result).toEqual([SETUP]);
    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/extraction\/7$/);
    expect(method).toBe('GET');
    expect(auth).toBe('Bearer tok');
  });

  it('createSetup POSTs name and label_category_id to the extraction', async () => {
    mockFetchOnce(200, SETUP);

    const result = await Backend.createSetup('tok', 7, 'Setup A', 3);

    expect(result).toEqual(SETUP);
    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/extraction\/7$/);
    expect(method).toBe('POST');
    expect(body).toEqual({ name: 'Setup A', label_category_id: 3 });
    expect(auth).toBe('Bearer tok');
  });

  it('setup GETs /analysis-setups/<setupID>', async () => {
    mockFetchOnce(200, SETUP);

    const result = await Backend.setup('tok', 12);

    expect(result).toEqual(SETUP);
    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/12$/);
    expect(method).toBe('GET');
    expect(auth).toBe('Bearer tok');
  });

  it('updateSetup PATCHes exactly the given fields', async () => {
    mockFetchOnce(200, SETUP);
    const fields = { training_patients: null, test_patients: null };

    await Backend.updateSetup('tok', 12, fields);

    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/12$/);
    expect(method).toBe('PATCH');
    expect(body).toEqual({ training_patients: null, test_patients: null });
    expect(auth).toBe('Bearer tok');
  });

  it('lockSetup POSTs to /analysis-setups/<setupID>/lock and returns the result', async () => {
    const locked = {
      ...SETUP,
      locked_at: '2026-03-01T10:00:00',
      removed_unlabelled_patients: 2,
    };
    mockFetchOnce(200, locked);

    const result = await Backend.lockSetup('tok', 12);

    expect(result).toEqual(locked);
    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/12\/lock$/);
    expect(method).toBe('POST');
    expect(auth).toBe('Bearer tok');
  });

  it('lockSetup rejects with the validation details of a 400', async () => {
    mockFetchOnce(400, {
      error: 'Setup cannot be locked',
      details: ['Patient P5 has no label'],
    });

    let error;
    try {
      await Backend.lockSetup('tok', 12);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Setup cannot be locked');
    expect(error.status).toBe(400);
    expect(error.details).toEqual(['Patient P5 has no label']);
  });

  it('copySetup POSTs the target extraction, include_collections and name', async () => {
    mockFetchOnce(200, { ...SETUP, id: 13 });

    await Backend.copySetup('tok', 12, 9, {
      name: 'Copy of A',
      includeCollections: true,
    });

    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/12\/copy$/);
    expect(method).toBe('POST');
    expect(body).toEqual({
      feature_extraction_id: 9,
      include_collections: true,
      name: 'Copy of A',
    });
    expect(auth).toBe('Bearer tok');
  });

  it('copySetup without options sends include_collections false and no name', async () => {
    mockFetchOnce(200, { ...SETUP, id: 13 });

    await Backend.copySetup('tok', 12, 9);

    const { body } = lastCall();
    expect(body).toEqual({
      feature_extraction_id: 9,
      include_collections: false,
    });
    expect(body).not.toHaveProperty('name');
  });

  it('copySetup does not send an empty name', async () => {
    mockFetchOnce(200, { ...SETUP, id: 13 });

    await Backend.copySetup('tok', 12, 7, { name: '', includeCollections: 0 });

    const { body } = lastCall();
    expect(body).toEqual({
      feature_extraction_id: 7,
      include_collections: false,
    });
  });

  it('deleteSetup DELETEs /analysis-setups/<setupID>', async () => {
    mockFetchOnce(200, {});

    await Backend.deleteSetup('tok', 12);

    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/analysis-setups\/12$/);
    expect(method).toBe('DELETE');
    expect(auth).toBe('Bearer tok');
  });

  it('deleteSetup rejects with the backend message and status on 404', async () => {
    mockFetchOnce(404, { error: 'Analysis setup not found' });

    let error;
    try {
      await Backend.deleteSetup('tok', 999);
    } catch (e) {
      error = e;
    }

    expect(error.message).toBe('Analysis setup not found');
    expect(error.status).toBe(404);
  });

  it('copyCollection POSTs setup_id to /feature-collections/<id>/copy', async () => {
    mockFetchOnce(200, { collection: { id: 50 } });

    const result = await Backend.copyCollection('tok', 5, 12);

    expect(result).toEqual({ collection: { id: 50 } });
    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/feature-collections\/5\/copy$/);
    expect(method).toBe('POST');
    expect(body).toEqual({ setup_id: 12 });
    expect(auth).toBe('Bearer tok');
  });

  it('copyCollection rejects with the backend message and status on 409', async () => {
    mockFetchOnce(409, { error: 'Target setup is not locked' });

    let error;
    try {
      await Backend.copyCollection('tok', 5, 12);
    } catch (e) {
      error = e;
    }

    expect(error.message).toBe('Target setup is not locked');
    expect(error.status).toBe(409);
  });
});

describe('Backend methods changed for setups', () => {
  it('saveCollectionNew sends the setup and no split fields', async () => {
    mockFetchOnce(200, { collection: { id: 5 } });
    const featureIDs = ['CT‑GTV‑original_firstorder_Mean', '3::Age'];

    await Backend.saveCollectionNew('tok', 7, 12, 'My collection', featureIDs);

    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/feature-collections\/new$/);
    expect(method).toBe('POST');
    expect(body).toEqual({
      featureExtractionID: 7,
      setupID: 12,
      name: 'My collection',
      featureIDs: featureIDs,
    });
    for (const key of [
      'dataSplittingType',
      'trainTestSplitType',
      'trainingPatients',
      'testPatients',
    ]) {
      expect(body).not.toHaveProperty(key);
    }
    expect(auth).toBe('Bearer tok');
  });

  it('saveCollectionNew rejects with the backend message on 400', async () => {
    mockFetchOnce(400, { error: 'Setup must be locked' });

    await expect(
      Backend.saveCollectionNew('tok', 7, 12, 'C', ['a'])
    ).rejects.toThrow('Setup must be locked');
  });

  it('collectionsByExtraction filters by setup_id when a setup is given', async () => {
    mockFetchOnce(200, []);

    await Backend.collectionsByExtraction('tok', 7, 12);

    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/feature-collections\/extraction\/7\?setup_id=12$/);
    expect(method).toBe('GET');
    expect(auth).toBe('Bearer tok');
  });

  it('collectionsByExtraction sends no query string without a setup', async () => {
    mockFetchOnce(200, []);
    await Backend.collectionsByExtraction('tok', 7, null);
    expect(lastCall().url).toMatch(/\/feature-collections\/extraction\/7$/);

    mockFetchOnce(200, []);
    await Backend.collectionsByExtraction('tok', 7);
    expect(lastCall().url).toMatch(/\/feature-collections\/extraction\/7$/);
  });

  it('models filters by setup_id when a setup is given', async () => {
    mockFetchOnce(200, []);

    await Backend.models('tok', 'alb1', 12);

    const { url, method, auth } = lastCall();
    expect(url).toMatch(/\/models\/alb1\?setup_id=12$/);
    expect(method).toBe('GET');
    expect(auth).toBe('Bearer tok');
  });

  it('models keeps the old URLs without a setup', async () => {
    mockFetchOnce(200, []);
    await Backend.models('tok', 'alb1');
    expect(lastCall().url).toMatch(/\/models\/alb1$/);

    mockFetchOnce(200, []);
    await Backend.models('tok');
    expect(lastCall().url).toMatch(/\/models$/);
  });

  it('trainModel sends the setup-id and nothing about labels or split', async () => {
    mockFetchOnce(200, { 'training-id': 'tr1', 'n-steps': 10 });
    const studies = [{ id: 'study1' }];
    const album = { album_id: 'alb1', name: 'Album 1' };

    const result = await Backend.trainModel(
      'tok',
      7,
      5,
      12,
      studies,
      album,
      ['CT'],
      ['GTV']
    );

    expect(result).toEqual({ 'training-id': 'tr1', 'n-steps': 10 });
    const { url, method, body, auth } = lastCall();
    expect(url).toMatch(/\/models\/alb1$/);
    expect(method).toBe('POST');
    expect(body).toEqual({
      'extraction-id': 7,
      'collection-id': 5,
      'setup-id': 12,
      studies: studies,
      album: album,
      modalities: ['CT'],
      rois: ['GTV'],
    });
    expect(auth).toBe('Bearer tok');
  });

  it('trainModel sends a null collection-id for All features', async () => {
    mockFetchOnce(200, { 'training-id': 'tr1', 'n-steps': 10 });
    const album = { album_id: 'alb1' };

    await Backend.trainModel('tok', 7, null, 12, [], album, ['CT'], ['GTV']);

    const { body } = lastCall();
    expect(body['collection-id']).toBeNull();
    expect(body['setup-id']).toBe(12);
    for (const key of [
      'labels',
      'label-category-id',
      'data-splitting-type',
      'train-test-split-type',
      'training-patients',
      'test-patients',
    ]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it('trainModel rejects with the backend message on 409', async () => {
    mockFetchOnce(409, { error: 'Setup is not locked' });

    await expect(
      Backend.trainModel('tok', 7, null, 12, [], { album_id: 'a' }, [], [])
    ).rejects.toThrow('Setup is not locked');
  });

  it('extractionSummary appends setup_id when given', async () => {
    mockFetchOnce(200, {});

    await Backend.extractionSummary('tok', 42, 12);

    expect(lastCall().url).toMatch(/\/extractions\/42\/summary\?setup_id=12$/);
  });

  it('extractionSummary is unchanged without a setup', async () => {
    mockFetchOnce(200, {});

    await Backend.extractionSummary('tok', 42);

    expect(lastCall().url).toMatch(/\/extractions\/42\/summary$/);
  });

  it('extractionFeatureDetails appends setup_id when given', async () => {
    // The multipart body parsing is out of scope: only the URL matters here.
    global.fetch = jest.fn(() => Promise.reject(new Error('stop')));

    await expect(
      Backend.extractionFeatureDetails('tok', 42, 12)
    ).rejects.toThrow('stop');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toMatch(
      /\/extractions\/42\/feature-details\?setup_id=12$/
    );
  });

  it('extractionFeatureDetails is unchanged without a setup', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('stop')));

    await expect(Backend.extractionFeatureDetails('tok', 42)).rejects.toThrow(
      'stop'
    );

    expect(global.fetch.mock.calls[0][0]).toMatch(
      /\/extractions\/42\/feature-details$/
    );
  });

  it('applySimpleFDR sends setup_id (new last argument)', async () => {
    mockFetchOnce(200, {});

    await Backend.applySimpleFDR(
      'tok',
      7,
      new Set(['f1', 'f2']),
      5,
      { album_id: 'alb1' },
      [],
      3,
      [['P1', '1']],
      ['P1'],
      [0.05, 0.1],
      12
    );

    const { url, method, body } = lastCall();
    expect(url).toMatch(/\/fdr\/simpleFDR$/);
    expect(method).toBe('POST');
    expect(body.setup_id).toBe(12);
    expect(body.extraction_id).toBe(7);
    expect(body.collection_id).toBe(5);
    expect(body.selected_feature_ids).toEqual(['f1', 'f2']);
    expect(body.fdr_threshold_list).toEqual([0.05, 0.1]);
  });
});
