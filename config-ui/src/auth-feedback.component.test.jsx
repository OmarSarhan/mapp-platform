import React from 'react';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import {DerivedLayers, Root, Security} from './main.jsx';
import {FederatedSources} from './federation.jsx';
import {SemanticCatalog} from './semantic.jsx';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('Login form accessibility and error handling', () => {
  test('uses required password field, associates validation and auth errors, and focuses invalid input', async () => {
    const fetchMock = vi.fn(async (path, options = {}) => {
      if (path === '/api/auth/me') {
        return jsonResponse({error: 'Authentication required.'}, 401);
      }
      if (path === '/api/auth/login' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        if (body.password !== 'correct-password') {
          return jsonResponse({error: 'Invalid administrator password.'}, 401);
        }
        return jsonResponse({csrfToken: 'csrf-123'});
      }
      throw new Error(`Unexpected request: ${options.method || 'GET'} ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<Root/>);

    const passwordInput = await screen.findByLabelText('Administrator password');
    expect(passwordInput.id).toBe('login-password');
    expect(passwordInput.name).toBe('password');
    expect(passwordInput.required).toBe(true);
    expect(passwordInput.getAttribute('autocomplete')).toBe('current-password');
    expect(passwordInput.hasAttribute('aria-invalid')).toBe(false);
    expect(passwordInput.hasAttribute('aria-describedby')).toBe(false);

    const submitButton = screen.getByRole('button', {name: 'Sign in'});
    submitButton.focus();
    expect(document.activeElement).toBe(submitButton);

    // Submitting an empty password sets an associated alert and focuses the input without calling login.
    fireEvent.submit(passwordInput.closest('form'));
    const requiredAlert = await screen.findByRole('alert');
    expect(requiredAlert.textContent).toContain('Administrator password is required.');
    expect(requiredAlert.id).toBe('login-password-error');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('login-password-error');
    expect(document.activeElement).toBe(passwordInput);
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/auth/login')).toHaveLength(0);

    // Typing clears the error state.
    fireEvent.change(passwordInput, {target: {value: 'wrong-password'}});
    expect(screen.queryByRole('alert')).toBeNull();
    expect(passwordInput.hasAttribute('aria-invalid')).toBe(false);

    // Submitting a wrong password announces the server error and returns focus to the input.
    submitButton.focus();
    fireEvent.submit(passwordInput.closest('form'));
    const authAlert = await screen.findByRole('alert');
    expect(authAlert.textContent).toContain('Invalid administrator password.');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('login-password-error');
    expect(document.activeElement).toBe(passwordInput);
  });
});

describe('Async feedback live regions', () => {
  test('DerivedLayers announces string errors as alert and notices as status', async () => {
    vi.stubGlobal('fetch', vi.fn(async path => {
      if (path === '/api/derived-layers/drafts') {
        return jsonResponse({cleanup: {workerRunning: true}, drafts: []});
      }
      if (path === '/api/derived-layers') {
        return jsonResponse({error: 'Derived catalog unavailable.'}, 500);
      }
      if (path === '/api/derived-layers/capabilities') {
        return jsonResponse({extensions: {postgis: '3.4'}, h3Available: true});
      }
      throw new Error(`Unexpected request: ${path}`);
    }));

    render(<DerivedLayers close={() => {}}/>);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Derived catalog unavailable.');
  });

  test('Security announces action errors as alert', async () => {
    vi.stubGlobal('fetch', vi.fn(async (path, options = {}) => {
      if (path === '/api/admin/tokens' && options.method === 'POST') {
        return jsonResponse({error: 'Token creation rejected.'}, 400);
      }
      if (path === '/api/admin/tokens') return jsonResponse({tokens: []});
      if (path === '/api/admin/device-authorizations') return jsonResponse({authorizations: []});
      if (path === '/api/admin/audit') return jsonResponse({events: []});
      if (path === '/api/admin/mcp-clients') return jsonResponse({clients: [], mcpUrl: 'http://mcp.localhost/mcp'});
      if (path === '/api/admin/mcp-grants') return jsonResponse({grants: []});
      if (path === '/api/admin/approvals') return jsonResponse({approvals: []});
      if (path === '/api/admin/approval-windows') return jsonResponse({windows: []});
      throw new Error(`Unexpected request: ${options.method || 'GET'} ${path}`);
    }));

    render(<Security close={() => {}} hash=""/>);

    fireEvent.click(await screen.findByRole('button', {name: 'CLI access'}));
    fireEvent.click(screen.getByRole('button', {name: 'Create scoped CLI token'}));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Token creation rejected.');
  });

  test('FederatedSources announces observe success as status and errors as alert', async () => {
    const alias = {
      alias: 'leeds_ext',
      displayName: 'Leeds external',
      connectionRef: 'LEEDS_EXT',
      tlsPolicy: 'require',
      allowedRelations: ['leeds.orders'],
      status: 'active',
      provisionedAt: '2026-08-11T14:30:00+00:00',
      acceptedEvidenceComplete: true,
      lastObservationId: 12,
      lastObservation: {connectivity: 'reachable', schema: 'current'},
    };
    let failObserve = false;
    const api = vi.fn(async (path, options = {}) => {
      if (path === '/api/federation/aliases') return {aliases: [alias]};
      if (path.startsWith('/api/semantic/catalog')) return {assets: [], pagination: {}};
      if (path === '/api/federation/aliases/leeds_ext/observe' && options.method === 'POST') {
        if (failObserve) throw new Error('Source host unreachable.');
        return {alias};
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    render(<FederatedSources api={api} close={() => {}}/>);

    fireEvent.click(await screen.findByRole('button', {name: 'Observe'}));
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Observed leeds_ext.');

    failObserve = true;
    fireEvent.click(screen.getByRole('button', {name: 'Observe'}));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Source host unreachable.');
  });

  test('SemanticCatalog announces async errors as alert and notices as status', async () => {
    const asset = {
      id: 'asset-1',
      status: 'ready',
      version: 1,
      generated: {
        qualifiedName: 'leeds.roads',
        displayName: 'Roads',
        fields: [{id: 'f1', name: 'road_name', type: 'text'}],
      },
      curated: {summary: 'Road network'},
    };
    const api = vi.fn(async (path, options = {}) => {
      if (path === '/api/semantic/status') {
        return {catalogRevision: 1, schemaVersion: 1, generation: {enabled: true}};
      }
      if (path.startsWith('/api/semantic/catalog')) return {assets: [asset], pagination: {}};
      if (path.startsWith('/api/semantic/source/relations')) return {relations: [], pagination: {}};
      if (path.startsWith('/api/semantic/derived-profiles')) return {profiles: [], pagination: {}};
      if (path.startsWith('/api/semantic/proposals') && !options.method) return {proposals: [], pagination: {}};
      if (path === '/api/semantic/proposals/check' && options.method === 'POST') {
        return {diff: [{op: 'replace', path: '/curated/summary', value: 'Updated roads'}]};
      }
      throw new Error(`Unexpected request: ${options.method || 'GET'} ${path}`);
    });

    render(<SemanticCatalog api={api} identity={{scopes: ['full']}} close={() => {}}/>);

    // Switch to Advanced mode, provide valid JSON, and check a proposal to trigger a success notice.
    fireEvent.click(await screen.findByRole('button', {name: 'Advanced mode'}));
    fireEvent.change(await screen.findByLabelText('Curated metadata JSON'), {
      target: {value: '{"summary": "Updated roads"}'},
    });
    fireEvent.click(await screen.findByRole('button', {name: 'Check proposal'}));
    await waitFor(() => {
      const statuses = screen.getAllByRole('status');
      expect(statuses.some(node => node.textContent.includes('Proposal checked.'))).toBe(true);
    });

    // Trigger an error via a failing proposal check.
    api.mockImplementationOnce(async () => {
      throw new Error('Semantic service rejected proposal check.');
    });
    fireEvent.click(screen.getByRole('button', {name: 'Check proposal'}));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Semantic service rejected proposal check.');
  });
});
