import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {Dashboard} from './main.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function createMatchMediaController(initialMatches) {
  let matches = initialMatches;
  const listeners = new Set();
  const mql = {
    media: '(max-width: 760px)',
    get matches() {
      return matches;
    },
    addEventListener: vi.fn((type, listener) => {
      if (type === 'change') listeners.add(listener);
    }),
    removeEventListener: vi.fn((type, listener) => {
      if (type === 'change') listeners.delete(listener);
    }),
    addListener: vi.fn((listener) => listeners.add(listener)),
    removeListener: vi.fn((listener) => listeners.delete(listener)),
  };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    setMatches(next) {
      matches = next;
      const event = {matches: next, media: mql.media};
      for (const listener of [...listeners]) listener(event);
    },
  };
}

function stubWorkspaceApi() {
  const workspace = {
    key: 'fixture',
    dbs: 'MAPP',
    locale: {
      name: 'Default',
      layers: {
        roads: {name: 'Roads', format: 'geojson', infoj: [{field: 'name', type: 'text'}], style: {default: {}}},
        parks: {name: 'Parks', format: 'geojson', infoj: []},
      },
    },
  };
  const fetchMock = vi.fn(async (path) => {
    let data = {layers: {}};
    if (path === '/api/workspace') data = {workspace, revision: 'r1'};
    else if (path === '/api/catalog') data = {tables: [], databases: ['MAPP']};
    else if (path === '/api/icons') data = {icons: []};
    else if (path === '/api/plugins') data = {plugins: {external: []}};
    return {ok: true, status: 200, json: async () => data};
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
}

async function renderDashboard() {
  stubWorkspaceApi();
  const view = render(<Dashboard />);
  await screen.findByRole('heading', {level: 1, name: 'Workspace settings'});
  return view;
}

describe('mobile workspace navigator accessibility', () => {
  test('keeps closed mobile sidebar inert and hidden from AT, and makes skip link target focusable', async () => {
    createMatchMediaController(true);
    const {container} = await renderDashboard();

    const trigger = screen.getByRole('button', {name: 'Workspace navigator'});
    const sidebar = container.querySelector('#workspace-navigator');
    const scrim = container.querySelector('.sidebar-scrim');
    const skipLink = container.querySelector('.skip-link');
    const header = container.querySelector('.app-header');
    const editor = container.querySelector('#editor');

    expect(trigger.getAttribute('aria-controls')).toBe('workspace-navigator');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar.getAttribute('role')).toBe('dialog');
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(sidebar.getAttribute('aria-hidden')).toBe('true');
    expect(sidebar.hasAttribute('aria-modal')).toBe(false);
    expect(sidebar.classList.contains('open')).toBe(false);

    expect(scrim.getAttribute('aria-hidden')).toBe('true');
    expect(scrim.classList.contains('visible')).toBe(false);

    expect(skipLink.getAttribute('href')).toBe('#editor');
    expect(skipLink.hasAttribute('inert')).toBe(false);
    expect(header.hasAttribute('inert')).toBe(false);
    expect(editor.getAttribute('tabindex')).toBe('-1');
    expect(editor.hasAttribute('inert')).toBe(false);
  });

  test('opening communicates expanded state, moves focus into drawer, inerts background safely, and restores focus on dismissal', async () => {
    createMatchMediaController(true);
    const {container} = await renderDashboard();

    const trigger = screen.getByRole('button', {name: 'Workspace navigator'});
    const sidebar = container.querySelector('#workspace-navigator');
    const main = container.querySelector('main');
    const skipLink = container.querySelector('.skip-link');
    const header = container.querySelector('.app-header');
    const statusRegion = container.querySelector('.dashboard-status');
    const editor = container.querySelector('#editor');
    const scrim = container.querySelector('.sidebar-scrim');

    fireEvent.click(trigger);

    const closeButton = screen.getByRole('button', {name: 'Close workspace navigator'});
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(sidebar.getAttribute('role')).toBe('dialog');
    expect(sidebar.getAttribute('aria-modal')).toBe('true');
    expect(sidebar.hasAttribute('inert')).toBe(false);
    expect(sidebar.hasAttribute('aria-hidden')).toBe(false);
    expect(sidebar.classList.contains('open')).toBe(true);
    expect(scrim.classList.contains('visible')).toBe(true);

    // Background is inert, but <main> and the drawer itself remain interactive.
    expect(main.hasAttribute('inert')).toBe(false);
    expect(skipLink.hasAttribute('inert')).toBe(true);
    expect(header.hasAttribute('inert')).toBe(true);
    expect(statusRegion.hasAttribute('inert')).toBe(true);
    expect(editor.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(closeButton);

    // Dismiss via Escape restores focus to trigger and clears background inert.
    fireEvent.keyDown(document, {key: 'Escape'});
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(sidebar.getAttribute('aria-hidden')).toBe('true');
    expect(skipLink.hasAttribute('inert')).toBe(false);
    expect(header.hasAttribute('inert')).toBe(false);
    expect(statusRegion.hasAttribute('inert')).toBe(false);
    expect(editor.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger);

    // Dismiss via Close button restores focus to trigger.
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Close workspace navigator'}));
    fireEvent.click(screen.getByRole('button', {name: 'Close workspace navigator'}));
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(trigger);

    // Dismiss via scrim restores focus to trigger.
    fireEvent.click(trigger);
    fireEvent.click(scrim);
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(trigger);
  });

  test('restores focus to trigger when selecting a layer or workspace settings on mobile', async () => {
    createMatchMediaController(true);
    const {container} = await renderDashboard();

    const trigger = screen.getByRole('button', {name: 'Workspace navigator'});
    const sidebar = container.querySelector('#workspace-navigator');

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', {name: 'Roads'}));

    await waitFor(() => expect(screen.getByRole('heading', {level: 1, name: 'Roads'})).toBeTruthy());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', {name: /Workspace settings/}));

    await waitFor(() => expect(screen.getByRole('heading', {level: 1, name: 'Workspace settings'})).toBeTruthy());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  test('clears modal drawer state cleanly when resizing from mobile to desktop and back', async () => {
    const media = createMatchMediaController(true);
    const {container} = await renderDashboard();

    const trigger = screen.getByRole('button', {name: 'Workspace navigator'});
    const sidebar = container.querySelector('#workspace-navigator');
    const skipLink = container.querySelector('.skip-link');
    const header = container.querySelector('.app-header');
    const editor = container.querySelector('#editor');

    fireEvent.click(trigger);
    expect(sidebar.getAttribute('aria-modal')).toBe('true');
    expect(editor.hasAttribute('inert')).toBe(true);

    // Resize to desktop while drawer is open.
    act(() => media.setMatches(false));

    expect(sidebar.hasAttribute('role')).toBe(false);
    expect(sidebar.hasAttribute('aria-modal')).toBe(false);
    expect(sidebar.hasAttribute('inert')).toBe(false);
    expect(sidebar.hasAttribute('aria-hidden')).toBe(false);
    expect(sidebar.classList.contains('open')).toBe(false);
    expect(screen.queryByRole('button', {name: 'Close workspace navigator'})).toBeNull();
    expect(skipLink.hasAttribute('inert')).toBe(false);
    expect(header.hasAttribute('inert')).toBe(false);
    expect(editor.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).not.toBe(trigger);
    expect(document.activeElement).toBe(sidebar);

    // Resize back to mobile: drawer stays closed and inert.
    act(() => media.setMatches(true));
    expect(sidebar.getAttribute('role')).toBe('dialog');
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(sidebar.classList.contains('open')).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  test('preserves desktop sidebar semantics and selection focus behavior', async () => {
    createMatchMediaController(false);
    const {container} = await renderDashboard();

    const sidebar = container.querySelector('#workspace-navigator');
    const editor = container.querySelector('#editor');
    const trigger = container.querySelector('.rail-trigger');

    expect(sidebar.hasAttribute('role')).toBe(false);
    expect(sidebar.hasAttribute('aria-modal')).toBe(false);
    expect(sidebar.hasAttribute('inert')).toBe(false);
    expect(sidebar.hasAttribute('aria-hidden')).toBe(false);
    expect(editor.hasAttribute('inert')).toBe(false);
    expect(screen.queryByRole('button', {name: 'Close workspace navigator'})).toBeNull();

    const roadsButton = screen.getByRole('button', {name: 'Roads'});
    roadsButton.focus();
    fireEvent.click(roadsButton);

    await waitFor(() => expect(screen.getByRole('heading', {level: 1, name: 'Roads'})).toBeTruthy());
    expect(document.activeElement).toBe(roadsButton);
    expect(document.activeElement).not.toBe(trigger);
  });
});
