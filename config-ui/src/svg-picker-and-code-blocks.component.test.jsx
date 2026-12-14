import React, {useState} from 'react';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';

import {ReplacementReview, SvgPicker} from './main.jsx';

const ICONS = [
  {name: 'Park bench', filename: 'park-bench.svg', url: '/instance/svg/park-bench.svg'},
  {name: 'Canal lock', filename: 'canal-lock.svg', url: '/instance/svg/canal-lock.svg'},
  {name: 'Footpath sign', filename: 'footpath-sign.svg', url: '/instance/svg/footpath-sign.svg'},
];

function StatefulSvgPicker({icons = ICONS, initialValue = '', onChange}) {
  const [value, setValue] = useState(initialValue);
  return (
    <div>
      <SvgPicker
        icons={icons}
        value={value}
        onChange={next => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <button type="button">Outside control</button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SvgPicker accessibility and keyboard interaction', () => {
  test('uses sound combobox/listbox semantics with labeled search and no outer label wrapper', () => {
    render(<StatefulSvgPicker initialValue={ICONS[1].url}/>);

    const trigger = screen.getByRole('button', {name: /SVG icon.*Canal lock/i});
    expect(trigger.closest('label')).toBeNull();
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const combobox = screen.getByRole('combobox', {name: 'Search SVG icons'});
    expect(screen.getByLabelText('Search SVG icons')).toBe(combobox);
    expect(document.activeElement).toBe(combobox);
    expect(combobox.getAttribute('aria-autocomplete')).toBe('list');
    expect(combobox.getAttribute('aria-expanded')).toBe('true');

    const listbox = screen.getByRole('listbox', {name: 'SVG icons'});
    expect(combobox.getAttribute('aria-controls')).toBe(listbox.id);
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    for (const option of options) {
      expect(option.tagName).not.toBe('BUTTON');
    }
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[1].id);
  });

  test('navigates with arrow/Home/End keys, selects on Enter, and returns focus to trigger', () => {
    const onChange = vi.fn();
    render(<StatefulSvgPicker onChange={onChange}/>);

    const trigger = screen.getByRole('button', {name: /SVG icon.*Choose an SVG icon/i});
    trigger.focus();
    fireEvent.keyDown(trigger, {key: 'ArrowDown'});

    const combobox = screen.getByRole('combobox', {name: 'Search SVG icons'});
    expect(document.activeElement).toBe(combobox);

    const options = screen.getAllByRole('option');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[0].id);

    fireEvent.keyDown(combobox, {key: 'ArrowDown'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[1].id);

    fireEvent.keyDown(combobox, {key: 'End'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[2].id);

    fireEvent.keyDown(combobox, {key: 'ArrowDown'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[0].id);

    fireEvent.keyDown(combobox, {key: 'ArrowUp'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[2].id);

    fireEvent.keyDown(combobox, {key: 'Home'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[0].id);

    fireEvent.keyDown(combobox, {key: 'ArrowDown'});
    fireEvent.keyDown(combobox, {key: 'Enter'});

    expect(onChange).toHaveBeenCalledWith(ICONS[1].url);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  test('filters options, announces empty state outside listbox, and selects via click', () => {
    const onChange = vi.fn();
    render(<StatefulSvgPicker onChange={onChange}/>);

    const trigger = screen.getByRole('button', {name: /SVG icon/i});
    fireEvent.click(trigger);

    const combobox = screen.getByRole('combobox', {name: 'Search SVG icons'});
    fireEvent.change(combobox, {target: {value: 'footpath'}});

    const filtered = screen.getAllByRole('option');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].textContent).toContain('Footpath sign');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(filtered[0].id);

    fireEvent.change(combobox, {target: {value: 'nonexistent'}});
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(combobox.hasAttribute('aria-activedescendant')).toBe(false);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('No matching SVG icons.');
    expect(status.closest('[role="listbox"]')).toBeNull();

    fireEvent.change(combobox, {target: {value: 'park'}});
    const match = screen.getByRole('option');
    fireEvent.mouseDown(match);
    fireEvent.click(match);

    expect(onChange).toHaveBeenCalledWith(ICONS[0].url);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  test('dismisses on Escape with focus return, and on outside click or Tab without stealing focus', () => {
    const icons = Array.from({length: 23}, (_, i) => ({
      name: `Icon ${i}`, filename: `${i}.svg`, url: `/instance/svg/${i}.svg`,
    }));
    render(<StatefulSvgPicker icons={icons}/>);

    const trigger = screen.getByRole('button', {name: /SVG icon/i});
    const outside = screen.getByRole('button', {name: 'Outside control'});

    fireEvent.click(trigger);
    const combobox = screen.getByRole('combobox', {name: 'Search SVG icons'});
    fireEvent.keyDown(combobox, {key: 'Escape'});
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    act(() => outside.focus());
    fireEvent.mouseDown(outside);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(outside);

    fireEvent.click(trigger);
    const reopened = screen.getByRole('combobox', {name: 'Search SVG icons'});
    // Overflowing scroll containers can otherwise become a native Tab stop.
    expect(screen.getByRole('listbox').getAttribute('tabindex')).toBe('-1');
    fireEvent.keyDown(reopened, {key: 'Tab'});
    expect(document.activeElement).toBe(reopened);
    act(() => outside.focus());
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(outside);

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('combobox'), {key: 'Tab', shiftKey: true});
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  test('ignores Enter, Escape, and arrow keys while IME composition is active', () => {
    const onChange = vi.fn();
    render(<StatefulSvgPicker onChange={onChange}/>);

    const trigger = screen.getByRole('button', {name: /SVG icon/i});
    fireEvent.click(trigger);

    const combobox = screen.getByRole('combobox', {name: 'Search SVG icons'});
    const options = screen.getAllByRole('option');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[0].id);

    fireEvent.compositionStart(combobox);
    fireEvent.keyDown(combobox, {key: 'ArrowDown'});
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[0].id);

    fireEvent.keyDown(combobox, {key: 'Enter'});
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.keyDown(combobox, {key: 'Escape'});
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.compositionEnd(combobox);
    fireEvent.keyDown(combobox, {key: 'Enter', keyCode: 229});
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.keyDown(combobox, {key: 'Enter'});
    expect(onChange).toHaveBeenCalledWith(ICONS[0].url);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Scrollable named code blocks', () => {
  test('ReplacementReview exposes Previous SQL and Proposed SQL as keyboard-scrollable named regions with code elements', () => {
    render(
      <ReplacementReview
        busy={false}
        cancel={vi.fn()}
        confirm={vi.fn()}
        review={{
          current: {
            name: 'paths_view',
            kind: 'view',
            idColumn: 'id',
            geometryColumn: 'geom',
            sources: ['leeds.definitive_paths'],
            description: 'Old description',
            query: 'SELECT id, geom FROM leeds.definitive_paths',
          },
          proposed: {
            name: 'paths_view',
            kind: 'view',
            idColumn: 'id',
            geometryColumn: 'geom',
            sources: ['leeds.definitive_paths'],
            description: 'New description',
            query: 'SELECT id, name, geom FROM leeds.definitive_paths',
          },
          dependents: {workspaceLayers: [], derivedLayers: []},
        }}
      />,
    );

    const previousSql = screen.getByRole('region', {name: 'Previous SQL'});
    const proposedSql = screen.getByRole('region', {name: 'Proposed SQL'});

    expect(previousSql.tagName).toBe('PRE');
    expect(previousSql.getAttribute('tabindex')).toBe('0');
    expect(previousSql.querySelector('code')?.textContent).toBe(
      'SELECT id, geom FROM leeds.definitive_paths',
    );

    expect(proposedSql.tagName).toBe('PRE');
    expect(proposedSql.getAttribute('tabindex')).toBe('0');
    expect(proposedSql.querySelector('code')?.textContent).toBe(
      'SELECT id, name, geom FROM leeds.definitive_paths',
    );
  });

  test('advanced-configuration.html CLI example is keyboard-scrollable, named, and has focus-visible styling', () => {
    const htmlPath = resolve(process.cwd(), 'static/advanced-configuration.html');
    const html = readFileSync(htmlPath, 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');

    const heading = doc.getElementById('cli-equivalents');
    expect(heading?.tagName).toBe('H2');
    expect(heading?.textContent?.trim()).toBe('CLI equivalents');

    const pre = doc.querySelector('pre');
    expect(pre?.getAttribute('role')).toBe('region');
    expect(pre?.getAttribute('aria-labelledby')).toBe('cli-equivalents');
    expect(pre?.getAttribute('tabindex')).toBe('0');
    expect(pre?.querySelector('code')?.textContent).toContain('config-cli schema');
    expect(html).toContain('pre:focus-visible');
  });
});
