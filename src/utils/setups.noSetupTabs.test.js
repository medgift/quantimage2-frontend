import { buildFeaturesPath, NO_SETUP_TABS } from './setups';

describe('buildFeaturesPath without a setup', () => {
  it('keeps the Overview and Feature Table tabs', () => {
    expect(NO_SETUP_TABS).toEqual(['overview', 'table']);
    expect(buildFeaturesPath({ albumID: 'alb1', tab: 'overview' })).toBe(
      '/features/alb1/setups/overview'
    );
    expect(
      buildFeaturesPath({ albumID: 'alb1', setupID: null, tab: 'table' })
    ).toBe('/features/alb1/setups/table');
  });

  it('sends the other tabs to the Setup tab', () => {
    ['setup', 'visualize', 'train', 'models', undefined].forEach((tab) =>
      expect(buildFeaturesPath({ albumID: 'alb1', tab })).toBe(
        '/features/alb1/setups'
      )
    );
  });
});
