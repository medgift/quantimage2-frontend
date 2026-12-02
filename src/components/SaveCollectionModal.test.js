import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Backend from '../services/backend';
import SaveCollectionModal from './SaveCollectionModal';

jest.mock('../services/backend', () => {
  const fns = {};
  return {
    __esModule: true,
    default: new Proxy(fns, {
      get: (target, key) => {
        if (typeof key !== 'string' || key === 'then' || key === '__esModule')
          return undefined;
        if (!(key in target)) target[key] = jest.fn();
        return target[key];
      },
    }),
  };
});
const mockAlert = { error: jest.fn(), success: jest.fn(), show: jest.fn() };
jest.mock('react-alert', () => ({ useAlert: () => mockAlert }));
jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: () => null,
}));
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });
jest.mock('@react-keycloak/web', () => ({
  useKeycloak: () => ({ keycloak: { token: 'tok' }, initialized: true }),
}));

const FEATURE_IDS = ['CT‑GTV‑original_firstorder_Mean', '3::Age'];

function renderModal(props = {}) {
  const callbacks = { toggle: jest.fn(), onSaved: jest.fn() };
  const utils = render(
    <MemoryRouter>
      <SaveCollectionModal
        isOpen={true}
        featureIDs={FEATURE_IDS}
        featureExtractionID={7}
        setupID={12}
        extraContent={<p>Extra explanation</p>}
        {...callbacks}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...utils, ...callbacks };
}

function saveButton() {
  return [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === 'Save Collection'
  );
}

function nameInput() {
  return document.body.querySelector('input[type="text"], input:not([type])');
}

beforeEach(() => {
  Object.values(mockAlert).forEach((fn) => fn.mockClear());
  Backend.saveCollectionNew.mockReset();
});

describe('SaveCollectionModal', () => {
  it('shows a name input, the Save Collection button and the extra content', async () => {
    const { getByText } = renderModal();

    await wait(() => expect(saveButton()).toBeDefined());
    expect(nameInput()).not.toBeNull();
    expect(getByText('Extra explanation')).toBeTruthy();
  });

  it('renders nothing when closed', () => {
    const { queryByText } = renderModal({ isOpen: false });

    expect(saveButton()).toBeUndefined();
    expect(queryByText('Extra explanation')).toBeNull();
  });

  it('saves the collection in the setup with the given features', async () => {
    const result = { collection: { id: 50, name: 'My collection' } };
    Backend.saveCollectionNew.mockResolvedValue(result);
    const { onSaved } = renderModal();

    await wait(() => expect(nameInput()).not.toBeNull());
    fireEvent.change(nameInput(), { target: { value: 'My collection' } });
    fireEvent.click(saveButton());

    await wait(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(Backend.saveCollectionNew).toHaveBeenCalledTimes(1);
    expect(Backend.saveCollectionNew).toHaveBeenCalledWith(
      'tok',
      7,
      12,
      'My collection',
      FEATURE_IDS
    );
    expect(onSaved).toHaveBeenCalledWith(result);
    expect(mockAlert.error).not.toHaveBeenCalled();
  });

  it('shows the backend error and does not report a save on failure', async () => {
    Backend.saveCollectionNew.mockRejectedValue(
      Object.assign(new Error('Analysis setup must be locked'), {
        status: 409,
      })
    );
    const { onSaved } = renderModal();

    await wait(() => expect(nameInput()).not.toBeNull());
    fireEvent.change(nameInput(), { target: { value: 'My collection' } });
    fireEvent.click(saveButton());

    await wait(() =>
      expect(mockAlert.error).toHaveBeenCalledWith(
        'Analysis setup must be locked'
      )
    );
    expect(onSaved).not.toHaveBeenCalled();
  });
});
