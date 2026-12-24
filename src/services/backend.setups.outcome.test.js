import Backend from './backend';

const mockFetch = (status, body) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status < 400,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
};

describe('Backend.deleteSetup with deleteOutcome', () => {
  it('adds ?delete_outcome=true when asked', async () => {
    mockFetch(200, { deleted: { collections: 0, models: 0, outcome: true } });
    const result = await Backend.deleteSetup('tok', 12, {
      deleteOutcome: true,
    });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/analysis-setups\/12\?delete_outcome=true$/);
    expect(options.method).toBe('DELETE');
    expect(result.deleted.outcome).toBe(true);
  });

  it('sends no query otherwise', async () => {
    mockFetch(200, { deleted: { collections: 0, models: 0 } });
    await Backend.deleteSetup('tok', 12, { deleteOutcome: false });
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/analysis-setups\/12$/);
  });
});
