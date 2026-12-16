(() => {
  'use strict';

  const dom = {
    form: document.getElementById('search-form'),
    queryInput: document.getElementById('query-input'),
    submitBtn: document.getElementById('submit-btn'),
    statusMessage: document.getElementById('status-message'),
    resultsSection: document.getElementById('results-section'),
    resultsMeta: document.getElementById('results-meta'),
    resultsList: document.getElementById('results-list'),
    jsonPreview: document.getElementById('json-preview'),
    downloadJsonBtn: document.getElementById('download-json-btn'),
    downloadCsvBtn: document.getElementById('download-csv-btn'),
  };

  let lastSearchData = null;
  let activeSearchController = null;

  function setStatus(message, type) {
    dom.statusMessage.textContent = message;
    dom.statusMessage.className = `status-message ${type === 'error' ? 'is-error' : 'is-loading'}`;
    dom.statusMessage.hidden = false;
  }

  function clearStatus() {
    dom.statusMessage.hidden = true;
    dom.statusMessage.textContent = '';
  }

  function setDownloadButtonsDisabled(disabled) {
    dom.downloadJsonBtn.disabled = disabled;
    dom.downloadCsvBtn.disabled = disabled;
  }

  function formatTimestamp(isoString) {
    const parsed = new Date(isoString);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString('en-US');
  }

  function isSafeHttpUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function createEmptyItem() {
    const empty = document.createElement('li');
    empty.className = 'result-item';
    empty.textContent = 'No organic results found for this query.';
    return empty;
  }

  function createResultItem(item) {
    const li = document.createElement('li');
    li.className = 'result-item';

    const header = document.createElement('div');
    header.className = 'result-header';

    const rank = document.createElement('span');
    rank.className = 'result-rank';
    rank.textContent = String(item.position);

    const link = document.createElement('a');
    link.className = 'result-title';
    link.href = isSafeHttpUrl(item.url) ? item.url : '#';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = item.title;

    header.append(rank, link);

    const urlLine = document.createElement('p');
    urlLine.className = 'result-url';
    urlLine.textContent = item.url;

    const snippet = document.createElement('p');
    snippet.className = 'result-snippet';
    snippet.textContent = item.snippet || 'No description available.';

    li.append(header, urlLine, snippet);
    return li;
  }

  function renderResults(data) {
    lastSearchData = data;

    const formattedTime = formatTimestamp(data.fetchedAt);
    const metaParts = [
      `Query: "${data.query}"`,
      `Organic results: ${data.totalResults}`,
      ...(formattedTime ? [formattedTime] : []),
    ];
    dom.resultsMeta.textContent = metaParts.join(' • ');

    if (data.results.length === 0) {
      dom.resultsList.replaceChildren(createEmptyItem());
    } else {
      const fragment = document.createDocumentFragment();
      for (const item of data.results) {
        fragment.appendChild(createResultItem(item));
      }
      dom.resultsList.replaceChildren(fragment);
    }

    dom.jsonPreview.textContent = JSON.stringify(data, null, 2);
    dom.resultsSection.hidden = false;
  }

  function extractDownloadFilename(disposition, fallbackFormat) {
    const match = disposition.match(/filename="?([^";]+)"?/i);
    return match ? match[1] : `google-results.${fallbackFormat}`;
  }

  function downloadBlob(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    try {
      const tempLink = document.createElement('a');
      tempLink.href = blobUrl;
      tempLink.download = filename;
      document.body.appendChild(tempLink);
      tempLink.click();
      tempLink.remove();
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  async function triggerDownload(format) {
    if (!lastSearchData) return;

    setDownloadButtonsDisabled(true);
    try {
      const response = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: lastSearchData, format }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to prepare the file for download.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = extractDownloadFilename(disposition, format);
      downloadBlob(blob, filename);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Error while downloading the file.', 'error');
    } finally {
      setDownloadButtonsDisabled(false);
    }
  }

  async function handleSearchSubmit(event) {
    event.preventDefault();
    const query = dom.queryInput.value.trim();
    if (!query) {
      setStatus('Please enter a keyword phrase.', 'error');
      dom.queryInput.focus();
      return;
    }

    if (activeSearchController) {
      activeSearchController.abort();
    }
    const controller = new AbortController();
    activeSearchController = controller;

    lastSearchData = null;
    dom.submitBtn.disabled = true;
    dom.resultsSection.hidden = true;
    setStatus('Fetching organic results from Google Page 1…', 'loading');

    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}&format=json`, {
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || `Request failed (${response.status}).`);
      }

      clearStatus();
      renderResults(payload);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setStatus(error instanceof Error ? error.message : 'Failed to fetch search results.', 'error');
    } finally {
      if (activeSearchController === controller) {
        activeSearchController = null;
        dom.submitBtn.disabled = false;
      }
    }
  }

  dom.form.addEventListener('submit', (event) => void handleSearchSubmit(event));
  dom.downloadJsonBtn.addEventListener('click', () => void triggerDownload('json'));
  dom.downloadCsvBtn.addEventListener('click', () => void triggerDownload('csv'));
})();
