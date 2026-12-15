const MIN_SOURCES = 1;
const MAX_SOURCES = 3;

const SAMPLE_DATA = {
  currentVenue: 'Studio A',
  proposedVenue: 'Studio B',
  sources: [
    {
      name: 'Flyer caption',
      text: [
        'Spring Community Workshop — Saturday at 6:00 PM',
        'Venue: Studio A',
        "Bring a notebook. Last year's workshop in Studio A filled up early, so doors open at 5:30 PM.",
      ].join('\n'),
    },
    {
      name: 'Reminder email',
      text: [
        'Hi everyone,',
        "Quick reminder for tomorrow's workshop.",
        'Venue: Studio B',
        'Light snacks will be waiting in the lobby.',
      ].join('\n'),
    },
    {
      name: 'Registration page',
      text: [
        'Spring Community Workshop Registration',
        'Same room as last week.',
        'Reserve your seat by Friday at noon.',
      ].join('\n'),
    },
  ],
};

const STATUS_META = {
  'needs-update': {
    label: 'Needs update',
    badgeClass: 'status-needs-update',
  },
  'already-aligned': {
    label: 'Already aligned',
    badgeClass: 'status-already-aligned',
  },
  'needs-review': {
    label: 'Needs review',
    badgeClass: 'status-needs-review',
  },
};

const form = document.getElementById('rehearse-form');
const currentVenueInput = document.getElementById('current-venue');
const proposedVenueInput = document.getElementById('proposed-venue');
const sourcesListEl = document.getElementById('sources-list');
const sourcesCountEl = document.getElementById('sources-count');
const addSourceBtn = document.getElementById('add-source-btn');
const trySampleBtn = document.getElementById('try-sample-btn');
const rehearseBtn = document.getElementById('rehearse-btn');
const resetBtn = document.getElementById('reset-btn');
const formErrorEl = document.getElementById('form-error');
const resultsSummaryEl = document.getElementById('results-summary');
const resultsListEl = document.getElementById('results-list');
const emptyStateEl = document.getElementById('empty-state');
const emptyStateMessageEl = document.getElementById('empty-state-message');
const srStatusEl = document.getElementById('sr-status');

let sourceIdCounter = 0;
let sourcesState = [];
let hasRenderedResults = false;
let isShowingStaleNotice = false;
let activeController = null;

function announceStatus(message) {
  srStatusEl.textContent = '';
  requestAnimationFrame(() => {
    srStatusEl.textContent = message;
  });
}

function setFormError(message) {
  if (!message) {
    formErrorEl.hidden = true;
    formErrorEl.textContent = '';
    return;
  }
  formErrorEl.textContent = message;
  formErrorEl.hidden = false;
}

function clearResults(reason = 'default') {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }

  const hadResults = hasRenderedResults;
  const keepStaleNotice = reason === 'input' && (hadResults || isShowingStaleNotice);
  hasRenderedResults = false;
  isShowingStaleNotice = keepStaleNotice;

  resultsSummaryEl.hidden = true;
  resultsSummaryEl.replaceChildren();
  resultsListEl.hidden = true;
  resultsListEl.replaceChildren();
  emptyStateEl.hidden = false;
  setFormError('');

  emptyStateMessageEl.classList.remove('is-stale-notice');

  if (reason === 'sample') {
    emptyStateMessageEl.textContent =
      'Sample loaded (Studio A → Studio B). Select Rehearse change to inspect all three outcomes.';
    announceStatus('Sample loaded. Select Rehearse change to inspect results.');
  } else if (keepStaleNotice) {
    emptyStateMessageEl.textContent =
      'Inputs changed — previous results cleared. Select Rehearse change to check again.';
    emptyStateMessageEl.classList.add('is-stale-notice');
    if (hadResults) {
      announceStatus('Previous results cleared because inputs changed.');
    }
  } else {
    emptyStateMessageEl.textContent =
      'Load the 3-source sample or enter your own venue change, then select Rehearse change.';
  }
}

function createSourceEntry(name = '', text = '') {
  sourceIdCounter += 1;
  return {
    uid: sourceIdCounter,
    name,
    text,
  };
}

function updateSourceControls() {
  const count = sourcesState.length;
  sourcesCountEl.textContent = `${count} of ${MAX_SOURCES}`;
  addSourceBtn.disabled = count >= MAX_SOURCES;
}

function renderSources() {
  sourcesListEl.replaceChildren();

  sourcesState.forEach((source, index) => {
    const position = index + 1;
    const item = document.createElement('div');
    item.className = 'source-item';
    item.dataset.sourceUid = String(source.uid);

    const topRow = document.createElement('div');
    topRow.className = 'source-item-top';

    const nameField = document.createElement('div');
    nameField.className = 'field';

    const nameId = `source-name-${source.uid}`;
    const nameLabel = document.createElement('label');
    nameLabel.setAttribute('for', nameId);
    nameLabel.textContent = `Source ${position} name`;

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.id = nameId;
    nameInput.name = `sourceName-${position}`;
    nameInput.autocomplete = 'off';
    nameInput.placeholder =
      position === 1
        ? 'e.g., Flyer caption'
        : position === 2
          ? 'e.g., Reminder email'
          : 'e.g., Registration page';
    nameInput.value = source.name;
    nameInput.required = true;
    nameInput.addEventListener('input', (event) => {
      source.name = event.target.value;
      clearResults('input');
    });

    nameField.append(nameLabel, nameInput);
    topRow.append(nameField);

    if (sourcesState.length > MIN_SOURCES) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove announcement ${position}`);
      removeBtn.addEventListener('click', () => {
        sourcesState = sourcesState.filter((entry) => entry.uid !== source.uid);
        renderSources();
        clearResults('input');
      });
      topRow.append(removeBtn);
    }

    const textField = document.createElement('div');
    textField.className = 'field';

    const textId = `source-text-${source.uid}`;
    const textLabel = document.createElement('label');
    textLabel.setAttribute('for', textId);
    textLabel.textContent = 'Announcement text';

    const textArea = document.createElement('textarea');
    textArea.id = textId;
    textArea.name = `sourceText-${position}`;
    textArea.rows = 4;
    textArea.placeholder = 'Venue: Studio A\nPaste the announcement text here...';
    textArea.value = source.text;
    textArea.addEventListener('input', (event) => {
      source.text = event.target.value;
      clearResults('input');
    });

    textField.append(textLabel, textArea);
    item.append(topRow, textField);
    sourcesListEl.append(item);
  });

  updateSourceControls();
}

function createStatusBadge(status) {
  const meta = STATUS_META[status] || STATUS_META['needs-review'];
  const badge = document.createElement('span');
  badge.className = `status-badge ${meta.badgeClass}`;

  const dot = document.createElement('span');
  dot.className = 'status-dot';
  dot.setAttribute('aria-hidden', 'true');

  badge.append(dot, document.createTextNode(meta.label));
  return badge;
}

function createDiffPane(title, text, highlightedLineNumber, kind) {
  const pane = document.createElement('div');
  pane.className = 'diff-pane';

  const label = document.createElement('div');
  label.className = 'diff-pane-label';
  label.textContent = title;

  const linesContainer = document.createElement('div');
  linesContainer.className = 'diff-lines';

  const lines = text.split(/\r\n|\n/);
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const isChanged = lineNum === highlightedLineNumber;

    const row = document.createElement('div');
    row.className = 'diff-row';
    if (isChanged) {
      row.classList.add(kind === 'before' ? 'diff-row-removed' : 'diff-row-added');
    }

    const numEl = document.createElement('span');
    numEl.className = 'diff-row-num';
    numEl.textContent = String(lineNum);

    const signEl = document.createElement('span');
    signEl.className = 'diff-row-sign';
    signEl.textContent = isChanged ? (kind === 'before' ? '−' : '+') : ' ';

    const textEl = document.createElement('span');
    textEl.className = 'diff-row-text';
    textEl.textContent = line === '' ? ' ' : line;

    row.append(numEl, signEl, textEl);
    linesContainer.append(row);
  });

  pane.append(label, linesContainer);
  return pane;
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand when clipboard API is blocked in non-HTTPS contexts.
    }
  }

  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-9999px';
  document.body.append(helper);
  helper.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  helper.remove();
  return copied;
}

function renderSummary(report) {
  resultsSummaryEl.replaceChildren();

  const route = document.createElement('div');
  route.className = 'summary-route';

  const fromEl = document.createElement('span');
  fromEl.textContent = report.currentVenue;

  const arrowEl = document.createElement('span');
  arrowEl.className = 'summary-route-arrow';
  arrowEl.textContent = '→';
  arrowEl.setAttribute('aria-hidden', 'true');

  const toEl = document.createElement('span');
  toEl.textContent = report.proposedVenue;

  route.append(fromEl, arrowEl, toEl);

  const counts = document.createElement('div');
  counts.className = 'summary-counts';

  const pills = [
    {
      label: `${report.summary.needsUpdate} Needs update`,
      cls: 'summary-pill-update',
    },
    {
      label: `${report.summary.alreadyAligned} Already aligned`,
      cls: 'summary-pill-aligned',
    },
    {
      label: `${report.summary.needsReview} Needs review`,
      cls: 'summary-pill-review',
    },
  ];

  pills.forEach(({ label, cls }) => {
    const pill = document.createElement('span');
    pill.className = `summary-pill ${cls}`;
    pill.textContent = label;
    counts.append(pill);
  });

  resultsSummaryEl.append(route, counts);
  resultsSummaryEl.hidden = false;
}

function renderResultCard(result) {
  const card = document.createElement('article');
  card.className = 'result-card';
  card.dataset.status = result.status;

  const header = document.createElement('div');
  header.className = 'result-card-header';

  const title = document.createElement('h3');
  title.className = 'result-source-name';
  title.textContent = result.name;

  header.append(title, createStatusBadge(result.status));

  const body = document.createElement('div');
  body.className = 'result-card-body';

  const reason = document.createElement('p');
  reason.className = 'result-reason';
  reason.textContent = result.reason;
  body.append(reason);

  const evidenceBlock = document.createElement('div');
  evidenceBlock.className = 'evidence-block';

  const evidenceHeading = document.createElement('h4');
  evidenceHeading.className = 'sub-heading';
  evidenceHeading.textContent = 'Evidence';
  evidenceBlock.append(evidenceHeading);

  if (Array.isArray(result.matchedLines) && result.matchedLines.length > 0) {
    const list = document.createElement('ul');
    list.className = 'evidence-list';

    result.matchedLines.forEach((line, idx) => {
      const li = document.createElement('li');
      li.className = 'evidence-line';

      const lineNum = result.lineNumbers?.[idx];
      const numSpan = document.createElement('span');
      numSpan.className = 'evidence-line-num';
      numSpan.textContent = lineNum ? `Line ${lineNum}` : 'Match';

      const textSpan = document.createElement('span');
      textSpan.className = 'evidence-line-text';
      textSpan.textContent = line;

      li.append(numSpan, textSpan);
      list.append(li);
    });

    evidenceBlock.append(list);
  } else {
    const note = document.createElement('div');
    note.className = 'evidence-line';
    const textSpan = document.createElement('span');
    textSpan.className = 'evidence-line-text';
    textSpan.textContent = 'No recognized Venue: line found — original text preserved as written.';
    note.append(textSpan);
    evidenceBlock.append(note);
  }

  body.append(evidenceBlock);

  if (result.status === 'needs-update') {
    const previewSection = document.createElement('div');
    previewSection.className = 'preview-section';

    const previewHeader = document.createElement('div');
    previewHeader.className = 'preview-header';

    const previewHeading = document.createElement('h4');
    previewHeading.className = 'sub-heading';
    previewHeading.textContent = 'Exact before / after preview';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-copy';
    copyBtn.textContent = 'Copy corrected text';

    let copyResetTimer = null;
    copyBtn.addEventListener('click', async () => {
      const copied = await copyTextToClipboard(result.correctedAnnouncement);
      clearTimeout(copyResetTimer);

      if (copied) {
        copyBtn.textContent = 'Copied corrected text';
        copyBtn.classList.add('is-copied');
        announceStatus(`Copied corrected text for ${result.name}.`);
      } else {
        copyBtn.textContent = 'Copy unavailable';
        announceStatus(`Could not access clipboard for ${result.name}.`);
      }

      copyResetTimer = setTimeout(() => {
        copyBtn.textContent = 'Copy corrected text';
        copyBtn.classList.remove('is-copied');
      }, 2200);
    });

    previewHeader.append(previewHeading, copyBtn);

    const changedLineNum = result.lineNumbers?.[0] ?? null;
    const diffGrid = document.createElement('div');
    diffGrid.className = 'diff-grid';
    diffGrid.append(
      createDiffPane('Before', result.originalAnnouncement, changedLineNum, 'before'),
      createDiffPane('After (ready to copy)', result.correctedAnnouncement, changedLineNum, 'after')
    );

    previewSection.append(previewHeader, diffGrid);
    body.append(previewSection);
  }

  card.append(header, body);
  return card;
}

function renderReport(report) {
  renderSummary(report);
  resultsListEl.replaceChildren();
  report.results.forEach((result) => {
    resultsListEl.append(renderResultCard(result));
  });

  emptyStateEl.hidden = true;
  resultsListEl.hidden = false;
  hasRenderedResults = true;
  isShowingStaleNotice = false;

  announceStatus(
    `Rehearsal complete: ${report.summary.needsUpdate} needs update, ${report.summary.alreadyAligned} already aligned, ${report.summary.needsReview} needs review.`
  );
}

currentVenueInput.addEventListener('input', () => clearResults('input'));
proposedVenueInput.addEventListener('input', () => clearResults('input'));

addSourceBtn.addEventListener('click', () => {
  if (sourcesState.length >= MAX_SOURCES) {
    return;
  }
  sourcesState.push(createSourceEntry());
  renderSources();
  clearResults('input');
});

trySampleBtn.addEventListener('click', () => {
  currentVenueInput.value = SAMPLE_DATA.currentVenue;
  proposedVenueInput.value = SAMPLE_DATA.proposedVenue;
  sourcesState = SAMPLE_DATA.sources.map((entry) => createSourceEntry(entry.name, entry.text));
  renderSources();
  clearResults('sample');
  rehearseBtn.focus();
});

resetBtn.addEventListener('click', () => {
  currentVenueInput.value = '';
  proposedVenueInput.value = '';
  sourcesState = [createSourceEntry()];
  renderSources();
  clearResults('default');
  currentVenueInput.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setFormError('');

  if (activeController) {
    activeController.abort();
  }
  const controller = new AbortController();
  activeController = controller;

  const payload = {
    currentVenue: currentVenueInput.value,
    proposedVenue: proposedVenueInput.value,
    sources: sourcesState.map((source) => ({
      name: source.name,
      text: source.text,
    })),
  };

  rehearseBtn.disabled = true;
  rehearseBtn.textContent = 'Checking…';

  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (controller.signal.aborted) {
      return;
    }

    if (!response.ok) {
      clearResults('default');
      setFormError(data.error || 'Could not rehearse venue change. Check your inputs and try again.');
      return;
    }

    renderReport(data);
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return;
    }
    clearResults('default');
    setFormError('Could not reach the Notice Relay server. Make sure the server is running.');
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
    rehearseBtn.disabled = false;
    rehearseBtn.textContent = 'Rehearse change';
  }
});

// Initialize with one empty announcement block.
sourcesState = [createSourceEntry()];
renderSources();
clearResults('default');
