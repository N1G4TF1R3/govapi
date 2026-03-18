import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import {
  PAGE_SIZE_OPTIONS,
  PROCUREMENT_TYPE_OPTIONS,
  SAM_API_DOCS_URL,
  STATUS_OPTIONS,
  appendApiKeyToUrl,
  cleanValue,
  createDefaultFilters,
  exportResultsToCsv,
  fetchOpportunities,
  formatCurrency,
  formatDateTime,
  formatLocation,
  formatRelativeDeadline,
  formatShortDate,
  isAwardNotice,
  isDueSoon,
  summarizeSearch,
} from './opportunities';

const API_KEY_STORAGE_KEY = 'sam-dashboard-api-key';
const FILTER_STORAGE_KEY = 'sam-dashboard-filters';
const THEME_STORAGE_KEY = 'sam-dashboard-theme';
const EMPTY_RESULTS = {
  totalRecords: 0,
  limit: 25,
  offset: 0,
  opportunitiesData: [],
  links: [],
};

function readStoredFilters() {
  try {
    const raw = window.localStorage.getItem(FILTER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function readStoredApiKey() {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function readStoredTheme() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  } catch {
    return 'light';
  }
}

function differenceInDays(fromValue, toValue) {
  const from = new Date(`${fromValue}T00:00:00`);
  const to = new Date(`${toValue}T00:00:00`);
  return Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

function validateFilters(filters) {
  if (!cleanValue(filters.apiKey)) {
    return 'Enter a SAM.gov public API key before searching.';
  }

  if (!cleanValue(filters.postedFrom) || !cleanValue(filters.postedTo)) {
    return 'SAM.gov requires both posted date fields.';
  }

  if (filters.postedFrom > filters.postedTo) {
    return 'Posted date "from" must be on or before "to".';
  }

  if (differenceInDays(filters.postedFrom, filters.postedTo) > 366) {
    return 'Posted date range must be one year or less.';
  }

  const hasResponseFrom = Boolean(cleanValue(filters.responseDeadlineFrom));
  const hasResponseTo = Boolean(cleanValue(filters.responseDeadlineTo));

  if (hasResponseFrom !== hasResponseTo) {
    return 'Provide both response deadline dates or leave both blank.';
  }

  if (hasResponseFrom && filters.responseDeadlineFrom > filters.responseDeadlineTo) {
    return 'Response deadline "from" must be on or before "to".';
  }

  if (
    hasResponseFrom &&
    differenceInDays(filters.responseDeadlineFrom, filters.responseDeadlineTo) > 366
  ) {
    return 'Response deadline range must be one year or less.';
  }

  return '';
}

function toggleValue(values, nextValue) {
  return values.includes(nextValue)
    ? values.filter((value) => value !== nextValue)
    : [...values, nextValue];
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {hint ? <span className="field-hint">{hint}</span> : null}
      {children}
    </label>
  );
}

function MetricCard({ label, value, tone, detail }) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function OpportunityDetail({ opportunity, apiKey }) {
  if (!opportunity) {
    return (
      <section className="detail-panel panel empty-panel">
        <p className="eyebrow">Opportunity detail</p>
        <h2>Select a notice</h2>
        <p>
          Run a search and pick a result to inspect contract metadata, award details,
          deadlines, contacts, and SAM.gov links.
        </p>
      </section>
    );
  }

  const descriptionUrl = appendApiKeyToUrl(opportunity.description, apiKey);
  const awardee = opportunity.award?.awardee;

  return (
    <section className="detail-panel panel">
      <div className="detail-header">
        <div>
          <p className="eyebrow">Opportunity detail</p>
          <h2>{opportunity.title}</h2>
        </div>
        <div className="detail-actions">
          {opportunity.uiLink ? (
            <a href={opportunity.uiLink} target="_blank" rel="noreferrer" className="action-link">
              Open in SAM.gov
            </a>
          ) : null}
          {descriptionUrl ? (
            <a href={descriptionUrl} target="_blank" rel="noreferrer" className="action-link">
              Notice description
            </a>
          ) : null}
        </div>
      </div>

      <div className="badge-row">
        {opportunity.type ? <span className="badge badge--solid">{opportunity.type}</span> : null}
        {opportunity.active ? (
          <span className={`badge ${opportunity.active === 'Yes' ? 'badge--good' : 'badge--muted'}`}>
            {opportunity.active === 'Yes' ? 'Active' : opportunity.active}
          </span>
        ) : null}
        {opportunity.responseDeadline ? (
          <span
            className={`badge ${
              isDueSoon(opportunity.responseDeadline) ? 'badge--warn' : 'badge--muted'
            }`}
          >
            {formatRelativeDeadline(opportunity.responseDeadline)}
          </span>
        ) : null}
      </div>

      <dl className="detail-grid">
        <DetailRow label="Agency" value={opportunity.agencyPath || 'N/A'} />
        <DetailRow label="Solicitation" value={opportunity.solicitationNumber || 'N/A'} />
        <DetailRow label="Notice ID" value={opportunity.noticeId || 'N/A'} />
        <DetailRow label="Posted" value={formatDateTime(opportunity.postedDate)} />
        <DetailRow label="Response deadline" value={formatDateTime(opportunity.responseDeadline)} />
        <DetailRow label="NAICS" value={opportunity.naicsCode || 'N/A'} />
        <DetailRow label="Classification" value={opportunity.classificationCode || 'N/A'} />
        <DetailRow
          label="Set-aside"
          value={
            opportunity.typeOfSetAsideDescription
              ? `${opportunity.typeOfSetAsideDescription}${
                  opportunity.typeOfSetAside ? ` (${opportunity.typeOfSetAside})` : ''
                }`
              : opportunity.typeOfSetAside || 'N/A'
          }
        />
        <DetailRow
          label="Archive"
          value={
            opportunity.archiveType || opportunity.archiveDate
              ? `${opportunity.archiveType || 'Archive'}${
                  opportunity.archiveDate ? ` | ${formatShortDate(opportunity.archiveDate)}` : ''
                }`
              : 'N/A'
          }
        />
        <DetailRow label="Office address" value={formatLocation(opportunity.officeAddress)} />
        <DetailRow label="Place of performance" value={formatLocation(opportunity.placeOfPerformance)} />
      </dl>

      {opportunity.award ? (
        <section className="detail-section">
          <h3>Award</h3>
          <dl className="detail-grid">
            <DetailRow label="Award number" value={opportunity.award.number || 'N/A'} />
            <DetailRow label="Award amount" value={formatCurrency(opportunity.award.amount)} />
            <DetailRow label="Award date" value={formatShortDate(opportunity.award.date)} />
            <DetailRow label="Awardee" value={awardee?.name || 'N/A'} />
            <DetailRow label="Awardee UEI" value={awardee?.ueiSAM || 'N/A'} />
            <DetailRow label="Awardee location" value={formatLocation(awardee?.location)} />
          </dl>
        </section>
      ) : null}

      {opportunity.pointOfContact.length > 0 ? (
        <section className="detail-section">
          <h3>Points of contact</h3>
          <div className="contact-list">
            {opportunity.pointOfContact.map((contact, index) => (
              <article className="contact-card" key={`${contact.email || contact.fullName || index}`}>
                <strong>{contact.fullName || 'Contact'}</strong>
                <span>{contact.title || 'No title listed'}</span>
                <span>{contact.email || 'No email listed'}</span>
                <span>{contact.phone || 'No phone listed'}</span>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {opportunity.resourceLinks.length > 0 || opportunity.additionalInfoLink ? (
        <section className="detail-section">
          <h3>Resources</h3>
          <div className="resource-list">
            {opportunity.additionalInfoLink ? (
              <a
                href={opportunity.additionalInfoLink}
                target="_blank"
                rel="noreferrer"
                className="resource-link"
              >
                Additional information
              </a>
            ) : null}
            {opportunity.resourceLinks.map((link) => (
              <a key={link} href={link} target="_blank" rel="noreferrer" className="resource-link">
                Attachment
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}

function App() {
  const initialFiltersRef = useRef(null);
  const abortRef = useRef(null);
  const resultsRef = useRef(null);

  if (!initialFiltersRef.current) {
    initialFiltersRef.current = createDefaultFilters({
      ...readStoredFilters(),
      apiKey: readStoredApiKey(),
    });
  }

  const [filters, setFilters] = useState(initialFiltersRef.current);
  const [submittedFilters, setSubmittedFilters] = useState({
    ...initialFiltersRef.current,
    offset: 0,
  });
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [selectedNoticeId, setSelectedNoticeId] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState('');
  const [theme, setTheme] = useState(readStoredTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(API_KEY_STORAGE_KEY, filters.apiKey);
  }, [filters.apiKey]);

  useEffect(() => {
    const { apiKey, ...persistedFilters } = filters;
    window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(persistedFilters));
  }, [filters]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentOpportunity =
    results.opportunitiesData.find((opportunity) => opportunity.noticeId === selectedNoticeId) ||
    results.opportunitiesData[0] ||
    null;

  const totalPages = Math.max(1, Math.ceil((results.totalRecords || 0) / (results.limit || 1)));
  const currentPage = Number(results.offset || 0) + 1;
  const pageStart = results.totalRecords
    ? Number(results.offset || 0) * Number(results.limit || 0) + 1
    : 0;
  const pageEnd = results.totalRecords
    ? Math.min(results.totalRecords, pageStart + results.opportunitiesData.length - 1)
    : 0;
  const awardsOnPage = results.opportunitiesData.filter(isAwardNotice).length;
  const dueSoonOnPage = results.opportunitiesData.filter((opportunity) =>
    isDueSoon(opportunity.responseDeadline)
  ).length;
  const activeOnPage = results.opportunitiesData.filter(
    (opportunity) => opportunity.active === 'Yes'
  ).length;

  const runSearch = useCallback(async function runSearch(nextFilters) {
    const validationError = validateFilters(nextFilters);

    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setHasSearched(true);
    setErrorMessage('');

    try {
      const { data } = await fetchOpportunities(nextFilters, {
        signal: controller.signal,
      });

      setResults(data);
      setSelectedNoticeId(data.opportunitiesData[0]?.noticeId || null);
      setLastUpdatedAt(new Date().toISOString());

      // Scroll results into view after data loads
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (error) {
      if (error.name === 'AbortError') {
        return;
      }

      const message =
        error instanceof TypeError
          ? 'Network request failed. If the browser blocks direct SAM.gov calls, point REACT_APP_SAM_API_BASE_URL at a proxy you control.'
          : error.message;

      setResults(EMPTY_RESULTS);
      setSelectedNoticeId(null);
      setErrorMessage(message);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  function updateFilter(name, value) {
    setFilters((currentFilters) => ({
      ...currentFilters,
      [name]: value,
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();

    const nextFilters = {
      ...filters,
      offset: 0,
      state: filters.state.toUpperCase(),
      limit: Number(filters.limit),
    };

    setFilters(nextFilters);
    setSubmittedFilters(nextFilters);
    void runSearch(nextFilters);
  }

  function handleReset() {
    const nextFilters = createDefaultFilters({ apiKey: filters.apiKey });
    setFilters(nextFilters);
    setErrorMessage('');
  }

  function handlePageChange(nextOffset) {
    const nextFilters = {
      ...submittedFilters,
      offset: nextOffset,
    };

    setSubmittedFilters(nextFilters);
    void runSearch(nextFilters);
  }

  function handleRetry() {
    void runSearch(submittedFilters);
  }

  function handleExportCsv() {
    exportResultsToCsv(results.opportunitiesData);
  }

  // Ctrl+Enter keyboard shortcut to submit search
  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        const nextFilters = {
          ...filters,
          offset: 0,
          state: filters.state.toUpperCase(),
          limit: Number(filters.limit),
        };
        setFilters(nextFilters);
        setSubmittedFilters(nextFilters);
        void runSearch(nextFilters);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filters, runSearch]);

  return (
    <div className="app-shell">
      <aside className="control-panel panel">
        <div className="panel-header">
          <div className="panel-header-row">
            <div>
              <p className="eyebrow">SAM.gov v2</p>
              <h1>Get Opportunities Dashboard</h1>
            </div>
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? '\u2600\uFE0F' : '\uD83C\uDF19'}
            </button>
          </div>
          <p className="panel-copy">
            Search notices, awards, and archived procurement opportunities from the
            SAM.gov public API.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="search-form">
          <Field
            label="API key"
            hint="Stored only in this browser. SAM.gov requires a personal public API key."
          >
            <div className="api-key-row">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={filters.apiKey}
                onChange={(event) => updateFilter('apiKey', event.target.value)}
                placeholder="Enter your SAM.gov public API key"
              />
              <button
                type="button"
                className="ghost-button"
                onClick={() => setShowApiKey((visible) => !visible)}
              >
                {showApiKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </Field>

          <div className="field-grid">
            <Field label="Posted from">
              <input
                type="date"
                value={filters.postedFrom}
                onChange={(event) => updateFilter('postedFrom', event.target.value)}
              />
            </Field>
            <Field label="Posted to">
              <input
                type="date"
                value={filters.postedTo}
                onChange={(event) => updateFilter('postedTo', event.target.value)}
              />
            </Field>
          </div>

          <Field label="Title or keyword">
            <input
              type="text"
              value={filters.title}
              onChange={(event) => updateFilter('title', event.target.value)}
              placeholder="Cloud migration, janitorial, software..."
            />
          </Field>

          <Field label="Agency or organization">
            <input
              type="text"
              value={filters.organizationName}
              onChange={(event) => updateFilter('organizationName', event.target.value)}
              placeholder="Department of Veterans Affairs"
            />
          </Field>

          <div className="field-grid">
            <Field label="Solicitation number">
              <input
                type="text"
                value={filters.solicitationNumber}
                onChange={(event) => updateFilter('solicitationNumber', event.target.value)}
                placeholder="W9124J-24-R-0001"
              />
            </Field>
            <Field label="Notice ID">
              <input
                type="text"
                value={filters.noticeId}
                onChange={(event) => updateFilter('noticeId', event.target.value)}
                placeholder="Exact notice ID"
              />
            </Field>
          </div>

          <details className="advanced-filters">
            <summary>Advanced filters</summary>

            <div className="field-grid">
              <Field label="State">
                <input
                  type="text"
                  value={filters.state}
                  onChange={(event) =>
                    updateFilter('state', event.target.value.slice(0, 2).toUpperCase())
                  }
                  placeholder="CO"
                />
              </Field>
              <Field label="ZIP">
                <input
                  type="text"
                  value={filters.zip}
                  onChange={(event) => updateFilter('zip', event.target.value)}
                  placeholder="80202"
                />
              </Field>
            </div>

            <div className="field-grid">
              <Field label="NAICS">
                <input
                  type="text"
                  value={filters.naicsCode}
                  onChange={(event) => updateFilter('naicsCode', event.target.value)}
                  placeholder="541512"
                />
              </Field>
              <Field label="Classification">
                <input
                  type="text"
                  value={filters.classificationCode}
                  onChange={(event) => updateFilter('classificationCode', event.target.value)}
                  placeholder="D302"
                />
              </Field>
            </div>

            <div className="field-grid">
              <Field label="Set-aside code">
                <input
                  type="text"
                  value={filters.setAsideCode}
                  onChange={(event) => updateFilter('setAsideCode', event.target.value)}
                  placeholder="SDVOSBC"
                />
              </Field>
              <Field label="Organization code">
                <input
                  type="text"
                  value={filters.organizationCode}
                  onChange={(event) => updateFilter('organizationCode', event.target.value)}
                  placeholder="047.47QSWA"
                />
              </Field>
            </div>

            <Field label="Set-aside description">
              <input
                type="text"
                value={filters.setAsideDescription}
                onChange={(event) => updateFilter('setAsideDescription', event.target.value)}
                placeholder="Women-Owned Small Business"
              />
            </Field>

            <div className="field-grid">
              <Field label="Response deadline from">
                <input
                  type="date"
                  value={filters.responseDeadlineFrom}
                  onChange={(event) => updateFilter('responseDeadlineFrom', event.target.value)}
                />
              </Field>
              <Field label="Response deadline to">
                <input
                  type="date"
                  value={filters.responseDeadlineTo}
                  onChange={(event) => updateFilter('responseDeadlineTo', event.target.value)}
                />
              </Field>
            </div>

            <div className="field-grid">
              <Field label="Status">
                <select
                  value={filters.status}
                  onChange={(event) => updateFilter('status', event.target.value)}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value || 'all'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Results per page">
                <select
                  value={filters.limit}
                  onChange={(event) => updateFilter('limit', Number(event.target.value))}
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </details>

          <section className="type-filter">
            <div className="type-filter-header">
              <div>
                <span className="field-label">Notice types</span>
                <p className="field-hint">Leave blank to search across all SAM.gov notice types.</p>
              </div>
              {filters.procurementTypes.length > 0 ? (
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => updateFilter('procurementTypes', [])}
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div className="type-chip-grid">
              {PROCUREMENT_TYPE_OPTIONS.map((option) => {
                const isSelected = filters.procurementTypes.includes(option.value);

                return (
                  <button
                    type="button"
                    key={option.value}
                    className={`type-chip ${isSelected ? 'is-selected' : ''}`}
                    onClick={() =>
                      updateFilter(
                        'procurementTypes',
                        toggleValue(filters.procurementTypes, option.value)
                      )
                    }
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? 'Searching...' : 'Search opportunities'}
            </button>
            <button type="button" className="ghost-button" onClick={handleReset}>
              Reset filters
            </button>
            <span className="kbd-hint">Ctrl+Enter</span>
          </div>
        </form>
      </aside>

      <main className="dashboard">
        <section className="hero panel">
          <div>
            <p className="eyebrow">Public procurement search</p>
            <h2>Contracts, awards, and notice details in one view</h2>
            <p className="hero-copy">
              SAM.gov requires a public API key and a posted date window for every
              request. This dashboard keeps those constraints up front and makes the
              results easier to scan.
            </p>
          </div>
          <div className="hero-meta">
            <div>
              <span className="meta-label">Query</span>
              <strong>{summarizeSearch(submittedFilters)}</strong>
            </div>
            <div>
              <span className="meta-label">Updated</span>
              <strong>{lastUpdatedAt ? formatDateTime(lastUpdatedAt) : 'Not yet run'}</strong>
            </div>
            <div className="hero-links">
              <a href={SAM_API_DOCS_URL} target="_blank" rel="noreferrer" className="action-link">
                API documentation
              </a>
            </div>
          </div>
        </section>

        <section className="metric-grid">
          <MetricCard
            label="Total matches"
            value={hasSearched ? results.totalRecords.toLocaleString('en-US') : '--'}
            detail="Records returned by the current SAM.gov search"
            tone="ink"
          />
          <MetricCard
            label="Showing"
            value={hasSearched ? `${pageStart}-${pageEnd}` : '--'}
            detail={hasSearched ? `Page ${currentPage} of ${totalPages}` : 'Run a search to load results'}
            tone="sand"
          />
          <MetricCard
            label="Awards on page"
            value={hasSearched ? awardsOnPage : '--'}
            detail="Award notices in the current result page"
            tone="teal"
          />
          <MetricCard
            label="Due soon"
            value={hasSearched ? dueSoonOnPage : '--'}
            detail="Responses due within the next 14 days"
            tone="amber"
          />
          <MetricCard
            label="Active on page"
            value={hasSearched ? activeOnPage : '--'}
            detail="Records marked active in the loaded page"
            tone="clay"
          />
        </section>

        {errorMessage ? (
          <section className="status-banner status-banner--error" aria-live="polite">
            <span>{errorMessage}</span>
            <button type="button" className="retry-button" onClick={handleRetry}>
              Retry
            </button>
          </section>
        ) : null}

        <section className="workspace" ref={resultsRef}>
          <section className="results-panel panel">
            <div className="results-header">
              <div>
                <p className="eyebrow">Results</p>
                <h2>Opportunity feed</h2>
              </div>
              <div className="results-toolbar">
                {hasSearched && results.opportunitiesData.length > 0 ? (
                  <button type="button" className="export-button" onClick={handleExportCsv}>
                    Export CSV
                  </button>
                ) : null}
                {hasSearched ? (
                  <div className="pagination">
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => handlePageChange(Math.max(0, submittedFilters.offset - 1))}
                      disabled={loading || submittedFilters.offset <= 0}
                    >
                      Previous
                    </button>
                    <span>
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => handlePageChange(submittedFilters.offset + 1)}
                      disabled={loading || currentPage >= totalPages}
                    >
                      Next
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {!hasSearched ? (
              <div className="empty-state">
                <h3>Ready to search</h3>
                <p>
                  Enter your SAM.gov public API key, choose a posted date range, and
                  search by keyword, agency, notice ID, or procurement type.
                </p>
              </div>
            ) : null}

            {hasSearched && loading ? (
              <div className="loading-overlay" aria-live="polite">
                <div className="spinner" />
                <span>Querying SAM.gov...</span>
              </div>
            ) : null}

            {hasSearched && !loading && results.opportunitiesData.length === 0 && !errorMessage ? (
              <div className="empty-state">
                <h3>No opportunities matched this query</h3>
                <p>
                  Broaden the date range, remove one of the advanced filters, or leave
                  notice types blank to search the full feed.
                </p>
              </div>
            ) : null}

            {!loading ? (
              <div className="notice-list" aria-live="polite">
                {results.opportunitiesData.map((opportunity) => {
                  const isSelected = currentOpportunity?.noticeId === opportunity.noticeId;

                  return (
                    <button
                      type="button"
                      key={opportunity.noticeId || `${opportunity.title}-${opportunity.postedDate}`}
                      className={`notice-card ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedNoticeId(opportunity.noticeId)}
                    >
                      <div className="notice-card-top">
                        <div>
                          <p className="notice-title">{opportunity.title}</p>
                          <p className="notice-agency">{opportunity.agencyPath || 'Agency unavailable'}</p>
                        </div>
                        <span className="notice-date">{formatShortDate(opportunity.postedDate)}</span>
                      </div>

                      <div className="badge-row">
                        {opportunity.type ? (
                          <span className="badge badge--solid">{opportunity.type}</span>
                        ) : null}
                        {opportunity.active ? (
                          <span
                            className={`badge ${
                              opportunity.active === 'Yes' ? 'badge--good' : 'badge--muted'
                            }`}
                          >
                            {opportunity.active === 'Yes' ? 'Active' : opportunity.active}
                          </span>
                        ) : null}
                        {opportunity.responseDeadline ? (
                          <span
                            className={`badge ${
                              isDueSoon(opportunity.responseDeadline)
                                ? 'badge--warn'
                                : 'badge--muted'
                            }`}
                          >
                            {formatRelativeDeadline(opportunity.responseDeadline)}
                          </span>
                        ) : null}
                      </div>

                      <dl className="notice-meta">
                        <DetailRow
                          label="Solicitation"
                          value={opportunity.solicitationNumber || 'N/A'}
                        />
                        <DetailRow label="Notice ID" value={opportunity.noticeId || 'N/A'} />
                        <DetailRow
                          label="Location"
                          value={formatLocation(opportunity.placeOfPerformance)}
                        />
                        <DetailRow
                          label="Award"
                          value={
                            isAwardNotice(opportunity)
                              ? formatCurrency(opportunity.award?.amount)
                              : 'N/A'
                          }
                        />
                      </dl>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          <OpportunityDetail opportunity={currentOpportunity} apiKey={filters.apiKey} />
        </section>
      </main>
    </div>
  );
}

export default App;
