import React, {useState} from 'react';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';

import {Root} from './main.jsx';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });
}

function baseWorkspace() {
  return {
    key: 'demo',
    dbs: 'MAPP',
    locale: {
      name: 'Demo',
      bounds: {north: 54, east: -1, south: 53, west: -2},
      view: {lat: 53.5, lng: -1.5, z: 10},
      layers: {},
    },
  };
}

function stubAuthenticatedFetch(extraHandler = null) {
  const fetchMock = vi.fn(async (path, options = {}) => {
    if (extraHandler) {
      const handled = await extraHandler(path, options);
      if (handled) return handled;
    }
    if (path === '/api/auth/me') {
      return jsonResponse({actor: 'admin', scopes: ['full'], csrfToken: 'csrf-1'});
    }
    if (path === '/api/workspace') {
      return jsonResponse({workspace: baseWorkspace(), revision: 'rev-1', csrfToken: 'csrf-1'});
    }
    if (path === '/api/catalog') {
      return jsonResponse({tables: [], databases: ['MAPP']});
    }
    if (path === '/api/icons') {
      return jsonResponse({icons: []});
    }
    if (path === '/api/plugins') {
      return jsonResponse({plugins: []});
    }
    if (path === '/api/semantic/status') {
      return jsonResponse({
        enabled: true,
        generation: {enabled: false},
        counts: {ready: 0, stale: 0, archived: 0, proposals: 0},
      });
    }
    if (path.startsWith('/api/semantic/assets')) {
      return jsonResponse({assets: []});
    }
    if (path.startsWith('/api/semantic/proposals')) {
      return jsonResponse({proposals: []});
    }
    if (path.startsWith('/api/semantic/sources')) {
      return jsonResponse({sources: []});
    }
    if (path === '/api/federation/aliases') {
      return jsonResponse({aliases: []});
    }
    if (path === '/api/federation/capabilities') {
      return jsonResponse({enabled: true});
    }
    throw new Error(`Unexpected request: ${options.method || 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('Lazy platform areas in Root', () => {
  test('defers loading until visited, shows accessible loading state, and preserves visited/inert state', async () => {
    stubAuthenticatedFetch();
    const pendingSemantic = deferred();
    const semanticLoader = vi.fn(() => pendingSemantic.promise);
    const federationLoader = vi.fn(() => new Promise(() => {}));

    function StubSemantic({identity, close}) {
      const [note, setNote] = useState('');
      return (
        <section aria-label="Stub semantic catalog">
          <h2>Semantic catalog</h2>
          <p>Actor: {identity?.actor}</p>
          <label>
            Draft note
            <input aria-label="Draft note" value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <button type="button" onClick={close}>Close semantic</button>
        </section>
      );
    }

    render(<Root loaders={{semantic: semanticLoader, federation: federationLoader}} />);

    const workspaceKey = await screen.findByDisplayValue('demo');
    expect(semanticLoader).not.toHaveBeenCalled();
    expect(federationLoader).not.toHaveBeenCalled();

    // Edit workspace before navigating to verify unsaved work is preserved.
    fireEvent.change(workspaceKey, {target: {value: 'unsaved_demo'}});

    fireEvent.click(screen.getByRole('button', {name: 'Semantic catalog'}));
    expect(semanticLoader).toHaveBeenCalledTimes(1);
    expect(federationLoader).not.toHaveBeenCalled();

    // Accessible loading state uses aria-busy and native <progress>, not live-region spam.
    const progress = await screen.findByRole('progressbar', {name: 'Loading Semantic catalog'});
    expect(progress.tagName).toBe('PROGRESS');
    const loadingSection = progress.closest('section');
    expect(loadingSection?.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('Loading semantic catalog…')).toBeTruthy();

    // Resolve lazy chunk.
    pendingSemantic.resolve({default: StubSemantic});
    const stubRegion = await screen.findByRole('region', {name: 'Stub semantic catalog'});
    expect(within(stubRegion).getByText('Actor: admin')).toBeTruthy();

    const semanticMain = stubRegion.closest('main.platform-area');
    expect(semanticMain.hidden).toBe(false);
    expect(semanticMain.hasAttribute('inert')).toBe(false);

    // Mutate state inside the lazy area, switch back to workspace, and verify visited/inert behavior.
    fireEvent.change(within(stubRegion).getByLabelText('Draft note'), {target: {value: 'keep me'}});
    fireEvent.click(screen.getByRole('button', {name: 'Workspace', exact: true}));

    expect(screen.getByDisplayValue('unsaved_demo')).toBeTruthy();
    expect(semanticMain.hidden).toBe(true);
    expect(semanticMain.hasAttribute('inert')).toBe(true);

    // Returning to Semantic catalog reuses the mounted instance without re-invoking the loader.
    fireEvent.click(screen.getByRole('button', {name: 'Semantic catalog'}));
    expect(semanticLoader).toHaveBeenCalledTimes(1);
    expect(semanticMain.hidden).toBe(false);
    expect(semanticMain.hasAttribute('inert')).toBe(false);
    expect(within(stubRegion).getByDisplayValue('keep me')).toBeTruthy();
  });

  test('chunk load failure shows actionable fallback, preserves unsaved workspace work, avoids alert in inert DOM, and retries cleanly', async () => {
    stubAuthenticatedFetch();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    let attempts = 0;
    function StubFederation({close}) {
      return (
        <section aria-label="Stub federated sources">
          <h2>Federated sources</h2>
          <p>Recovered federation view</p>
          <button type="button" onClick={close}>Close federation</button>
        </section>
      );
    }

    const federationLoader = vi.fn(() => {
      attempts += 1;
      if (attempts === 1) {
        return Promise.reject(new Error('Failed to fetch dynamically imported module'));
      }
      return Promise.resolve({default: StubFederation});
    });

    render(<Root loaders={{federation: federationLoader}} />);

    const workspaceKey = await screen.findByDisplayValue('demo');
    fireEvent.change(workspaceKey, {target: {value: 'unsaved_work'}});

    fireEvent.click(screen.getByRole('button', {name: 'Federated sources'}));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Failed to load federated sources.');
    expect(alert.textContent).toContain('Failed to fetch dynamically imported module');
    expect(alert.textContent).toContain('unsaved work');

    const federationMain = alert.closest('main.platform-area');
    expect(federationMain.hidden).toBe(false);
    expect(federationMain.hasAttribute('inert')).toBe(false);

    // Return to workspace: unsaved work is intact and inert area drops role="alert".
    fireEvent.click(screen.getByRole('button', {name: 'Return to workspace'}));
    expect(screen.getByDisplayValue('unsaved_work')).toBeTruthy();
    expect(federationMain.hidden).toBe(true);
    expect(federationMain.hasAttribute('inert')).toBe(true);
    expect(federationMain.querySelector('[role="alert"]')).toBeNull();

    // Navigate back and retry loading: fresh lazy import succeeds.
    fireEvent.click(screen.getByRole('button', {name: 'Federated sources'}));
    expect(federationMain.hidden).toBe(false);
    expect(federationMain.hasAttribute('inert')).toBe(false);
    expect(federationMain.querySelector('[role="alert"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', {name: 'Retry loading Federated sources'}));
    const recovered = await screen.findByRole('region', {name: 'Stub federated sources'});
    expect(within(recovered).getByText('Recovered federation view')).toBeTruthy();
    expect(federationLoader).toHaveBeenCalledTimes(2);

    // Workspace edits remain intact after recovery.
    fireEvent.click(screen.getByRole('button', {name: 'Workspace', exact: true}));
    expect(screen.getByDisplayValue('unsaved_work')).toBeTruthy();

    consoleError.mockRestore();
  });

  test('resolves real lazy SemanticCatalog and FederatedSources modules via Root defaults', async () => {
    stubAuthenticatedFetch();

    render(<Root />);
    await screen.findByDisplayValue('demo');

    fireEvent.click(screen.getByRole('button', {name: 'Semantic catalog'}));
    const semanticRegion = await screen.findByRole('region', {name: 'Semantic catalog', busy: false});
    expect(semanticRegion.querySelector('#semantic-title')).toBeTruthy();
    expect(semanticRegion.closest('main.platform-area').hidden).toBe(false);

    fireEvent.click(screen.getByRole('button', {name: 'Federated sources'}));
    const federationRegion = await screen.findByRole('region', {name: 'Federated sources', busy: false});
    expect(federationRegion.querySelector('#federation-title')).toBeTruthy();
    expect(federationRegion.closest('main.platform-area').hidden).toBe(false);
    expect(semanticRegion.closest('main.platform-area').hidden).toBe(true);
    expect(semanticRegion.closest('main.platform-area').hasAttribute('inert')).toBe(true);
  });
});
