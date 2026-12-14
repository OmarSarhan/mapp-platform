import {useState, useEffect} from 'react';

// Provision and retire change what the platform serves deliberately, so each
// is confirmed separately rather than by a single "are you sure" for the
// panel. Observe is not merely a probe: _persist_observation() re-applies
// consumer access from the evidence it just gathered, so a drifted or failed
// observation revokes the map reader and derived owner, and a good one
// restores them. It stays unconfirmed because that is the correcting action,
// but the panel says so rather than presenting it as read-only.
const CONFIRMABLE = new Set(['provision', 'retire']);

const ACKNOWLEDGEMENTS = [
  {
    property: 'physicalRebindAcknowledged',
    label: 'Different physical database',
    help: 'A restored backup or swapped host keeps every name and column identical. This is the only signal that the source is not the one previously approved.',
  },
  {
    property: 'schemaChangeAcknowledged',
    label: 'Schema fingerprint moved',
    help: 'The relation shapes changed since the accepted observation.',
  },
  {
    property: 'rowLevelSecurityAcknowledged',
    label: 'Row-level security in force',
    help: 'What MAPP sees depends on the reading role, so the exposed rows may be a subset.',
  },
];

// A provisioned alias whose relations have no semantic profile is a normal,
// deliberate state rather than a fault: registering exposes the relations,
// SEMANTIC_SOURCE_ALLOWLIST separately permits their column metadata to be
// profiled. It is invisible until something refuses, which is what made it
// feel like a bug, so the panel states it.
// Twenty pages of 100. Large enough for any catalogue this panel is used
// against, small enough that a runaway cursor cannot spin the dashboard.
const CATALOG_PAGE_BUDGET = 20;

export function semanticCoverage(alias, assets) {
  if (!alias) return null;
  const wanted = (alias.allowedRelations || []).map(relation => {
    const bare = String(relation).split('.').slice(-1)[0];
    return `source_${alias.alias}.${bare}`;
  });
  if (!wanted.length) return null;
  // A catalog that could not be read is unknown, not uncovered. Returning
  // nothing here made the whole row vanish, which reads as "no coverage
  // problem" -- the opposite of what a failed read means.
  if (!Array.isArray(assets)) {
    return {total: wanted.length, unknown: true, missing: [], profiled: 0};
  }
  const byName = new Map(
    assets
      .filter(asset => asset && (asset.generated || {}).qualifiedName)
      .map(asset => [asset.generated.qualifiedName, asset]),
  );
  // sourceState is what require_semantic_derived_sources checks: a ready
  // profile whose source is not currently usable is refused at planning time,
  // so counting it as covered here promises something the platform declines.
  const usable = name => {
    const asset = byName.get(name);
    return !!asset && asset.status === 'ready' && !asset.sourceState;
  };
  const missing = wanted.filter(name => !usable(name));
  return {
    total: wanted.length,
    profiled: wanted.length - missing.length,
    missing,
    selector: `MAPP:source_${alias.alias}.*`,
    // The remedy differs by reason, and guessing one remedy for all of them
    // sends an operator to edit an allowlist that already names the relation.
    reasons: missing.map(name => {
      const asset = byName.get(name);
      if (!asset) return {name, reason: 'unprofiled'};
      if (asset.sourceState) return {name, reason: 'source-unavailable'};
      return {name, reason: 'not-ready', status: asset.status};
    }),
  };
}

export function semanticRemedy(coverage) {
  const reasons = coverage.reasons || [];
  if (reasons.some(item => item.reason === 'source-unavailable')) {
    return 'At least one profile exists but its source is not currently '
      + 'reachable, so planning refuses it. Nothing to configure: it returns '
      + 'when the source does.';
  }
  if (reasons.some(item => item.reason === 'not-ready')) {
    return 'At least one profile exists but is not ready. Sync the source '
      + 'again and check the semantic panel for its state.';
  }
  return 'Registering exposes a relation; profiling its columns is a separate '
    + `permission. If ${coverage.selector} is not already in `
    + 'SEMANTIC_SOURCE_ALLOWLIST, add it and recreate the configuration '
    + 'service -- an environment change needs a new container, not a restart '
    + '-- then sync the source.';
}

export function evidenceState(alias) {
  if (!alias || alias.status === 'retired') return 'archived';
  if (!alias.provisionedAt) return 'registered';
  return alias.acceptedEvidenceComplete ? 'verified' : 'incomplete';
}

// The status a successful action must leave behind. Anything else means the
// response did not establish what committed, so it is not reported as success.
export function expectedStatus(action) {
  return action === 'retire' ? 'retired' : 'active';
}

export function actionOutcome(action, alias, requested) {
  if (!alias || typeof alias !== 'object') return 'indeterminate';
  if (alias.alias !== requested) return 'indeterminate';
  if (action === 'observe') return 'observed';
  return alias.status === expectedStatus(action) ? 'committed' : 'indeterminate';
}

function StatusBadge({status}) {
  return <span className={`federation-status federation-status-${status}`}>{status}</span>;
}

function Evidence({alias, coverage}) {
  const state = evidenceState(alias);
  const observation = alias.lastObservation || {};
  return <dl className="federation-evidence">
    <dt>Evidence</dt>
    <dd>{{
      verified: 'Accepted fingerprint, physical identity, and connection identity all recorded.',
      incomplete: 'Provisioned before the full evidence set was recorded. Observe again before relying on it.',
      registered: 'Registered only. Nothing is exposed until it is provisioned.',
      archived: 'Archived. Objects were renamed out of the way, not dropped.',
    }[state]}</dd>
    <dt>Connection</dt>
    <dd>{alias.connectionRef} · TLS {alias.tlsPolicy}</dd>
    <dt>Relations</dt>
    <dd>{(alias.allowedRelations || []).join(', ') || 'none'}</dd>
    <dt>Groups</dt>
    {/* Labels only. Membership records which sources are meant to be used
        together; it grants nothing and restricts nothing, and every
        provisioned source can already be joined to every other. The || []
        guard matters: a server that has not yet run the groups migration
        sends no such key, and .join on undefined takes the whole panel
        down. */}
    <dd>{(alias.groups || []).join(', ') || 'none'}</dd>
    <dt>Last observation</dt>
    <dd>
      {observation.connectivity
        ? `${observation.connectivity} · schema ${observation.schema || 'unknown'}`
        : 'never observed'}
      {alias.lastObservationId ? ` · id ${alias.lastObservationId}` : ''}
    </dd>
    {observation.schemaFingerprint && <>
      <dt>Schema vs accepted</dt>
      <dd>
        {/* acceptedSchemaCurrent is true when nothing has been accepted yet,
            so a never-provisioned alias would otherwise read as approved. */}
        {!alias.provisionedAt
          ? 'No fingerprint has been accepted yet. Provisioning would make this observation the baseline.'
          : observation.acceptedSchemaCurrent === false
            ? 'Differs from the accepted fingerprint. Provisioning needs the schema-change acknowledgement.'
            : 'Matches the accepted fingerprint.'}
        <br/><small>{observation.schemaFingerprint.slice(0, 24)}…</small>
      </dd>
    </>}
    <dt>Physical identity</dt>
    <dd>
      {alias.acceptedPhysicalIdentityCurrent === false
        ? 'Differs from the approved database. This is a different physical source behind the same names, and provisioning needs the rebind acknowledgement.'
        : alias.acceptedPhysicalIdentityCurrent === true
          ? 'Same physical database as the one approved.'
          : 'Nothing accepted to compare against yet.'}
    </dd>
    {observation.rowLevelSecurityDetected !== undefined && <>
      <dt>Row-level security</dt>
      <dd>
        {observation.rowLevelSecurityDetected
          ? 'Detected on the source. What MAPP sees depends on the reading role.'
          : 'Not detected on the source.'}
      </dd>
    </>}
    {alias.provisionedAt && <>
      <dt>Approved</dt>
      <dd>{alias.approvedBy || 'unknown'} at {alias.approvedAt || alias.provisionedAt}</dd>
    </>}
    {alias.retiredAt && <>
      <dt>Retired</dt>
      <dd>
        {alias.retiredBy || 'unknown'} at {alias.retiredAt}
        {alias.archivedSchema ? ` · schema ${alias.archivedSchema}` : ''}
        {alias.archivedServer ? ` · server ${alias.archivedServer}` : ''}
      </dd>
    </>}
    <dt>Handling</dt>
    <dd>{alias.dataHandlingClassification || 'not classified'}</dd>
    {coverage && <>
      <dt>Semantics</dt>
      <dd>
        {coverage.unknown
          ? 'Coverage unknown: the semantic catalog could not be read.'
          : coverage.profiled === coverage.total
            ? `All ${coverage.total} exposed relation(s) profiled.`
            : `${coverage.profiled} of ${coverage.total} exposed relation(s) `
              + 'usable as derived-layer sources. '
              + semanticRemedy(coverage)}
      </dd>
    </>}
  </dl>;
}

export function FederatedSources({api, close}) {
  const [aliases, setAliases] = useState([]);
  const [selectedAlias, setSelectedAlias] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(null);
  const [acknowledged, setAcknowledged] = useState([]);
  // Distinct from 'a request finished': a failed list leaves the registry
  // unknown, which must not render as a confirmed empty one.
  const [listed, setListed] = useState(false);
  const [assets, setAssets] = useState(null);

  const load = async keepSelection => {
    try {
      const result = await api('/api/federation/aliases');
      const items = result.aliases || [];
      setAliases(items);
      if (!keepSelection || !items.some(item => item.alias === keepSelection)) {
        setSelectedAlias(items.length ? items[0].alias : '');
      }
      setListed(true);
    } catch (err) {
      setError(err.message);
      setListed(false);
    }
  };

  useEffect(() => {
    load('');
    // Best effort: an operator without semantic:inspect, or a semantic service
    // that is down, still gets the federation panel.
    // Paginated, because the semantic service refuses an unpaginated
    // collection over 100 items. Asking for the whole catalog meant that on
    // any deployment past that size the request failed and coverage silently
    // became unknown -- exactly where an operator most needs it.
    (async () => {
      const collected = [];
      let cursor = '';
      for (let page = 0; page < CATALOG_PAGE_BUDGET; page += 1) {
        const query = cursor
          ? `?limit=100&cursor=${encodeURIComponent(cursor)}`
          : '?limit=100';
        // eslint-disable-next-line no-await-in-loop
        const result = await api(`/api/semantic/catalog${query}`);
        collected.push(...(result.assets || []));
        cursor = (result.pagination || {}).nextCursor || '';
        if (!cursor) return collected;
      }
      // A catalog past the budget is not an answer about coverage, so say so
      // rather than reporting the prefix as if it were the whole thing.
      throw new Error('semantic catalog exceeds this panel\u2019s page budget');
    })()
      .then(setAssets)
      // Best effort: an operator without semantic:inspect, or a semantic
      // service that is down, still gets the federation panel.
      .catch(() => setAssets(null));
  }, []);

  const selected = aliases.find(item => item.alias === selectedAlias) || null;

  const start = action => {
    setError('');
    setNotice('');
    setAcknowledged([]);
    if (CONFIRMABLE.has(action)) setPending(action);
    else run(action, []);
  };

  const toggleAcknowledgement = (property, checked) => {
    setAcknowledged(current => checked
      ? [...current, property]
      : current.filter(item => item !== property));
  };

  const run = async (action, acknowledgements) => {
    if (!selected) return;
    const alias = selected.alias;
    setBusy(true);
    setError('');
    setNotice('');
    setPending(null);
    const body = {};
    if (action === 'provision') {
      // Bound to the observation actually read, so provisioning cannot
      // approve a state nobody looked at.
      body.expectedObservationId = selected.lastObservationId;
      acknowledgements.forEach(property => {
        body[property] = true;
      });
    }
    try {
      const result = await api(`/api/federation/aliases/${encodeURIComponent(alias)}/${action}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
      const outcome = actionOutcome(action, result.alias, alias);
      window.dispatchEvent(new Event('mapp-discovery-changed'));
      if (outcome === 'indeterminate') {
        setError(
          `The ${action} response did not establish what committed for ${alias}. `
          + 'Do not repeat it; reload and check the alias state.',
        );
      } else if (outcome === 'observed') {
        setNotice(`Observed ${alias}.`);
      } else {
        setNotice(`${alias} is now ${expectedStatus(action)}.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setAcknowledged([]);
      await load(alias);
    }
  };

  const canProvision = selected
    && selected.status !== 'retired'
    && selected.lastObservationId !== null
    && selected.lastObservationId !== undefined;

  return <div className="management-page">
    <section className="panel security-panel federation-panel" role="region" aria-labelledby="federation-title">
      <div className="form-head">
        <div>
          <h2 id="federation-title">Federated sources</h2>
          <p>
            Register records intent, observe probes the source live, and provision is
            the only step that deliberately serves its data.
          </p>
          <p className="muted">
            Observe is not read-only: it re-applies consumer access from what it
            finds, so an observation that shows drift revokes the map reader and
            derived owner, and a clean one restores them.
          </p>
        </div>
        <button autoFocus disabled={busy} onClick={close}>Close</button>
      </div>
      {error && <div className="expression-result error" role="alert">{error}</div>}
      {notice && <div className="expression-result success" role="status">{notice}</div>}

      {listed && !aliases.length && <div className="panel empty">
        No active sources. Retired aliases are deliberately omitted here, and
        their names stay reserved, so this is not proof the registry is empty —
        {' '}<code>config-cli federation show &lt;alias&gt;</code> still returns a
        retired one by exact name. To attach a source, use
        {' '}<code>config-cli federation register</code>, which needs a
        {' '}<code>FEDERATION_DBS_&lt;REF&gt;</code> credential already present in the
        environment.
      </div>}

      {!!aliases.length && <div className="federation-body">
        <nav className="federation-list">
          {aliases.map(alias => <button
            key={alias.alias}
            className={alias.alias === selectedAlias ? 'active' : ''}
            onClick={() => {
              setSelectedAlias(alias.alias);
              setPending(null);
              setError('');
              setNotice('');
            }}
          >
            <span>{alias.displayName || alias.alias}</span>
            <StatusBadge status={alias.status}/>
          </button>)}
        </nav>

        {selected && <div className="federation-detail">
          <h3>{selected.alias}</h3>
          <Evidence alias={selected} coverage={semanticCoverage(selected, assets)}/>

          {pending === 'provision' && <div className="federation-confirm">
            <p>
              Provisioning exposes {(selected.allowedRelations || []).length} relation(s)
              to the map reader and the derived-layer owner, bound to observation
              {' '}{selected.lastObservationId}.
            </p>
            <p className="muted">
              Tick only what an operator has actually decided. The server refuses
              rather than assuming.
            </p>
            {ACKNOWLEDGEMENTS.map(item => <label className="federation-ack" key={item.property}>
              <input
                type="checkbox"
                checked={acknowledged.includes(item.property)}
                onChange={event => toggleAcknowledgement(item.property, event.target.checked)}
              />
              <span><strong>{item.label}</strong><small>{item.help}</small></span>
            </label>)}
            <div className="federation-buttons">
              <button disabled={busy} onClick={() => run('provision', acknowledged)}>
                Provision and expose
              </button>
              <button disabled={busy} className="secondary" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>}

          {pending === 'retire' && <div className="federation-confirm">
            <p>
              Retiring revokes access, then renames the schema, server and
              foreign tables out of the way. The registry row and its
              observation history are kept as the audit trail.
            </p>
            <p>
              <strong>The user mappings are dropped.</strong> Those hold the
              remote credential in the PostgreSQL catalogue, so the archived
              server cannot reach the source again. Re-attaching this data means
              registering a new alias with a fresh credential.
            </p>
            <p className="muted">
              This is terminal: the alias leaves this list, and the same name
              cannot be registered again. It is refused while a derived or
              workspace layer still reads the source.
            </p>
            <div className="federation-buttons">
              <button disabled={busy} className="danger" onClick={() => run('retire', [])}>
                Retire and archive
              </button>
              <button disabled={busy} className="secondary" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>}

          {!pending && <div className="federation-buttons">
            <button disabled={busy} onClick={() => start('observe')}>
              {busy ? 'Working…' : 'Observe'}
            </button>
            <button
              disabled={busy || !canProvision}
              title={canProvision ? undefined : 'Observe the source first.'}
              onClick={() => start('provision')}
            >
              Provision
            </button>
            <button
              disabled={busy || selected.status === 'retired'}
              className="danger"
              onClick={() => start('retire')}
            >
              Retire
            </button>
          </div>}
        </div>}
      </div>}
    </section>
  </div>;
}
