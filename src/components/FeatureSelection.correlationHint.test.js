import React from 'react';
import { render } from '@testing-library/react';

import FeatureSelection from './FeatureSelection';

jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('./FDRChart', () => () => null);
jest.mock('./FDRFeaturesListModal', () => () => null);
jest.mock('./FDRSurvivalWarning', () => () => null);
jest.mock('reactstrap', () => {
  const actual = jest.requireActual('reactstrap');
  return { ...actual, UncontrolledTooltip: () => null };
});

const HINT = /drop correlated features before running FDR/;

function renderSelection(props = {}) {
  return render(
    <FeatureSelection
      allFeatures={[]}
      modelType="Classification"
      leafItems={{}}
      featureIDs={[]}
      selected={[]}
      setSelected={jest.fn()}
      dropCorrelatedFeatures={jest.fn()}
      selectFeaturesWithFDR={jest.fn()}
      isFdrRunning={false}
      hasRunFdr={false}
      isFdrFinished={false}
      fdrError={null}
      fdrNotice={null}
      showAdvancedFdr={false}
      handleShowAdvancedFdr={jest.fn()}
      selectedFdrThreshold={null}
      FDR_THRESHOLDS_LIST={[]}
      fdrIndex={0}
      fdrResults={null}
      handleFdrIndexChange={jest.fn()}
      selectedFdrData={null}
      corrThreshold={0.8}
      setCorrThreshold={jest.fn()}
      setIsRecomputingChart={jest.fn()}
      isRecomputingChart={false}
      selectedFeaturesHistory={[{ selected: [], source: 'manual' }]}
      handleUndo={jest.fn()}
      {...props}
    />
  );
}

describe('FDR: recommend dropping correlated features first', () => {
  it('recommends it before correlated features were dropped', () => {
    const { container } = renderSelection();
    expect(container.textContent).toMatch(HINT);
  });

  it('no longer once correlated features were dropped', () => {
    const { container } = renderSelection({
      selectedFeaturesHistory: [
        { selected: ['a', 'b'], source: 'manual' },
        { selected: ['a'], source: 'correlation' },
      ],
    });
    expect(container.textContent).not.toMatch(HINT);
  });

  it('not after FDR ran, nor without an outcome', () => {
    expect(
      renderSelection({ hasRunFdr: true }).container.textContent
    ).not.toMatch(HINT);
    expect(
      renderSelection({ modelType: undefined }).container.textContent
    ).not.toMatch(HINT);
  });

  it('shows the threshold it is given (0.8 by default in Visualisation)', () => {
    const { container } = renderSelection();
    expect(container.querySelector('#corr-threshold').value).toBe('0.8');
  });
});
