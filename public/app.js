import {
  ROLLOUT_STATES,
  createInitialRolloutState,
  isRolloutDone,
  markSourceCopied,
  toggleSourcePublished,
  toggleSourceReviewed,
  summarizeRollout,
  formatHandoffOneLiner,
  formatHandoffReport,
} from './rollout.js';

const MIN_SOURCES = 1;
const MAX_SOURCES = 6;
const MAX_ICS_FILE_BYTES = 90 * 1024;

const CHANNEL_TYPES = [
  { value: '', label: 'Optional channel type' },
  { value: 'email', label: 'Email' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'registration', label: 'Registration page' },
  { value: 'chat', label: 'Community chat' },
  { value: 'social', label: 'Social' },
];

const CHANNEL_LABELS = new Map(
  CHANNEL_TYPES.filter((item) => item.value !== '').map((item) => [item.value, item.label])
);

const SOURCE_PLACEHOLDERS = [
  'e.g., Flyer caption',
  'e.g., Calendar invite (.ics)',
  'e.g., Reminder email',
  'e.g., Registration page',
  'e.g., WhatsApp / Slack announcement',
  'e.g., Social post',
];

const SAMPLE_ICS_TEXT = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Notice Relay//Event Invite//EN',
  'BEGIN:VEVENT',
  'UID:spring-workshop-2026@noticerelay.example',
  'DTSTART:20261219T180000Z',
  'DTEND:20261219T200000Z',
  'SUMMARY:Spring Community Workshop',
  'LOCATION:Studio A',
  "DESCRIPTION:Bring a notebook. Last year's workshop in Studio A filled up early.",
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const SAMPLE_DATA = {
  currentVenue: 'Studio A',
  proposedVenue: 'Studio B',
  sources: [
    {
      name: 'Flyer caption',
      channelType: 'social',
      channelUrl: '',
      fileName: null,
      text: [
        'Spring Community Workshop — Saturday at 6:00 PM',
        'Venue: Studio A',
        "Bring a notebook. Last year's workshop in Studio A filled up early, so doors open at 5:30 PM.",
      ].join('\n'),
    },
    {
      name: 'Calendar invite (.ics)',
      channelType: 'calendar',
      channelUrl: 'https://calendar.google.com/',
      fileName: 'spring-workshop.ics',
      text: SAMPLE_ICS_TEXT,
    },
    {
      name: 'Reminder email',
      channelType: 'email',
      channelUrl: '',
      fileName: null,
      text: [
        'Hi everyone,',
        "Quick reminder for tomorrow's workshop.",
        'Location: Studio B',
        'Light snacks will be waiting in the lobby.',
      ].join('\n'),
    },
    {
      name: 'Registration page',
      channelType: 'registration',
      channelUrl: '',
      fileName: null,
      text: [
        'Spring Community Workshop Registration',
        'Same room as last week.',
        'Reserve your seat by Friday at noon.',
      ].join('\n'),
    },
  ],
};

const SAMPLE_CANCEL_ICS_TEXT = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Notice Relay//Event Invite//EN',
  'BEGIN:VEVENT',
  'UID:spring-workshop-2026@noticerelay.example',
  'DTSTART:20261219T180000Z',
  'DTEND:20261219T200000Z',
  'SUMMARY:Spring Community Workshop',
  'STATUS:CONFIRMED',
  'LOCATION:Studio A',
  "DESCRIPTION:Bring a notebook. Last year's workshop in Studio A filled up early.",
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const CANCEL_SAMPLE_DATA = {
  currentVenue: 'Studio A',
  proposedVenue: 'Cancelled',
  markIcsCancelled: true,
  sources: [
    {
      name: 'Flyer caption',
      channelType: 'social',
      channelUrl: '',
      fileName: null,
      text: [
        'Spring Community Workshop — Saturday at 6:00 PM',
        'Venue: Studio A',
        "Bring a notebook. Last year's workshop in Studio A filled up early, so doors open at 5:30 PM.",
      ].join('\n'),
    },
    {
      name: 'Calendar invite (.ics)',
      channelType: 'calendar',
      channelUrl: 'https://calendar.google.com/',
      fileName: 'spring-workshop.ics',
      text: SAMPLE_CANCEL_ICS_TEXT,
    },
    {
      name: 'Reminder email',
      channelType: 'email',
      channelUrl: '',
      fileName: null,
      text: [
        'Hi everyone,',
        "Update on tomorrow's workshop.",
        'Venue: Cancelled',
        'We will share the new date shortly.',
      ].join('\n'),
    },
    {
      name: 'Registration page',
      channelType: 'registration',
      channelUrl: '',
      fileName: null,
      text: [
        'Spring Community Workshop Registration',
        'Same room as last week.',
        'Reserve your seat by Friday at noon.',
      ].join('\n'),
    },
  ],
};

const CONFLICT_ICS_TEXT = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Notice Relay//Event Invite//EN',
  'BEGIN:VEVENT',
  'UID:workshop-part1@noticerelay.example',
  'SUMMARY:Morning Session',
  'LOCATION:Studio A',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:workshop-part2@noticerelay.example',
  'SUMMARY:Afternoon Session',
  'LOCATION:Hall C',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const SAMPLE_PRESETS = {
  move: {
    label: 'Studio A → B',
    mode: 'move',
    markIcsCancelled: false,
    promptNote:
      'Loaded "Studio A → B" (all 3 outcomes + .ics + untouched prose mention). Select Rehearse change to inspect.',
    ...SAMPLE_DATA,
  },
  conflicts: {
    label: 'Conflicting / duplicates',
    mode: 'move',
    markIcsCancelled: false,
    currentVenue: 'Studio A',
    proposedVenue: 'Studio B',
    promptNote:
      'Loaded "Conflicting / duplicates" (every mistake-prevention guardrail). Select Rehearse change to see why none are auto-edited.',
    sources: [
      {
        name: 'Conflicting flyer',
        channelType: 'social',
        channelUrl: '',
        fileName: null,
        text: [
          'Spring Community Workshop',
          'Venue: Studio A',
          'Location: Studio B',
          'Doors open at 5:30 PM.',
        ].join('\n'),
      },
      {
        name: 'Multi-event invite (.ics)',
        channelType: 'calendar',
        channelUrl: '',
        fileName: 'multi-session.ics',
        text: CONFLICT_ICS_TEXT,
      },
      {
        name: 'Community chat draft',
        channelType: 'chat',
        channelUrl: '',
        fileName: null,
        text: [
          'Quick update for Saturday!',
          'Where:   ',
          'Reminder: we used Studio A last month and parking fills up fast.',
        ].join('\n'),
      },
      {
        name: 'Partner newsletter',
        channelType: 'email',
        channelUrl: '',
        fileName: null,
        text: [
          'Featured Community Event',
          'Venue: Hall C',
          'Free snacks included.',
        ].join('\n'),
      },
    ],
  },
  cancel: {
    label: 'Venue cancelled (.ics)',
    mode: 'cancel',
    promptNote:
      'Loaded "Venue cancelled (.ics)" (Studio A → Cancelled + RFC 5545 STATUS:CANCELLED). Select Rehearse change to inspect.',
    ...CANCEL_SAMPLE_DATA,
  },
  online: {
    label: 'Moved online (Zoom)',
    mode: 'cancel',
    markIcsCancelled: false,
    currentVenue: 'Studio A',
    proposedVenue: 'Online (Zoom)',
    promptNote:
      'Loaded "Moved online (Zoom)" (updates Venue:/Location:/Where: & .ics LOCATION: while keeping STATUS:CONFIRMED active). Select Rehearse change.',
    sources: [
      {
        name: 'Luma registration copy',
        channelType: 'registration',
        channelUrl: '',
        fileName: null,
        text: [
          'Spring Community Workshop',
          'Location: Studio A',
          'Link will be emailed 30 minutes before kickoff.',
        ].join('\n'),
      },
      {
        name: 'Calendar invite (.ics)',
        channelType: 'calendar',
        channelUrl: 'https://calendar.google.com/',
        fileName: 'spring-workshop.ics',
        text: SAMPLE_CANCEL_ICS_TEXT,
      },
      {
        name: 'Community chat',
        channelType: 'chat',
        channelUrl: '',
        fileName: null,
        text: [
          'Heads up everyone!',
          'Where: Studio A',
          'Because Studio A had an AC outage, we are moving live.',
        ].join('\n'),
      },
      {
        name: 'Reminder email',
        channelType: 'email',
        channelUrl: '',
        fileName: null,
        text: [
          'Hi everyone,',
          'Venue: Online (Zoom)',
          'See you on the call!',
        ].join('\n'),
      },
    ],
  },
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
const samplePillBtns = Array.from(document.querySelectorAll('.sample-pill'));
const modeMoveBtn = document.getElementById('mode-move-btn');
const modeCancelBtn = document.getElementById('mode-cancel-btn');
const currentVenueLabel = document.getElementById('current-venue-label');
const proposedVenueLabel = document.getElementById('proposed-venue-label');
const currentVenueInput = document.getElementById('current-venue');
const proposedVenueInput = document.getElementById('proposed-venue');
const cancelOptionsEl = document.getElementById('cancel-options');
const markIcsCancelledCheckbox = document.getElementById('mark-ics-cancelled');
const presetChipBtns = Array.from(document.querySelectorAll('.preset-chip'));
const sourcesListEl = document.getElementById('sources-list');
const sourcesCountEl = document.getElementById('sources-count');
const addSourceBtn = document.getElementById('add-source-btn');
const rehearseBtn = document.getElementById('rehearse-btn');
const resetBtn = document.getElementById('reset-btn');
const formErrorEl = document.getElementById('form-error');
const resultsSummaryEl = document.getElementById('results-summary');
const resultsListEl = document.getElementById('results-list');
const emptyStateEl = document.getElementById('empty-state');
const emptyStateMessageEl = document.getElementById('empty-state-message');
const srStatusEl = document.getElementById('sr-status');

let currentMode = 'move';
let activeSampleKey = null;
let sourceIdCounter = 0;
let sourcesState = [];
let hasRenderedResults = false;
let isShowingStaleNotice = false;
let activeController = null;
let currentReport = null;
let rolloutStateMap = new Map();
let handoffCopyTimer = null;

function updateSamplePillHighlight(selectedKey) {
  activeSampleKey = selectedKey;
  samplePillBtns.forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.sample === selectedKey);
  });
}

function applyModeUI(mode) {
  currentMode = mode === 'cancel' ? 'cancel' : 'move';
  const isCancel = currentMode === 'cancel';

  modeMoveBtn.classList.toggle('is-active', !isCancel);
  modeMoveBtn.setAttribute('aria-pressed', String(!isCancel));
  modeCancelBtn.classList.toggle('is-active', isCancel);
  modeCancelBtn.setAttribute('aria-pressed', String(isCancel));

  currentVenueLabel.textContent = isCancel ? 'Cancelled venue' : 'Current venue';
  proposedVenueLabel.textContent = isCancel
    ? 'Replacement / online status (optional)'
    : 'Proposed venue';
  proposedVenueInput.placeholder = isCancel
    ? 'Cancelled (default) or e.g., Online (Zoom)'
    : 'e.g., Studio B';
  proposedVenueInput.required = !isCancel;
  cancelOptionsEl.hidden = !isCancel;
}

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

function clearResults(reason = 'default', customMessage = '') {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
  clearTimeout(handoffCopyTimer);

  const hadResults = hasRenderedResults;
  const keepStaleNotice = reason === 'input' && (hadResults || isShowingStaleNotice);
  hasRenderedResults = false;
  isShowingStaleNotice = keepStaleNotice;
  currentReport = null;
  rolloutStateMap = new Map();

  if (reason !== 'sample') {
    updateSamplePillHighlight(null);
  }

  resultsSummaryEl.hidden = true;
  resultsSummaryEl.replaceChildren();
  resultsListEl.hidden = true;
  resultsListEl.replaceChildren();
  emptyStateEl.hidden = false;
  setFormError('');

  emptyStateMessageEl.classList.remove('is-stale-notice');

  if (reason === 'sample') {
    emptyStateMessageEl.textContent =
      customMessage ||
      'Sample loaded. Select Rehearse change to inspect all outcomes.';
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
      'Pick a sample scenario above or enter up to 6 announcements, then select Rehearse change.';
  }
}

function createSourceEntry({
  name = '',
  text = '',
  channelType = '',
  channelUrl = '',
  fileName = null,
} = {}) {
  sourceIdCounter += 1;
  return {
    uid: sourceIdCounter,
    name,
    text,
    channelType,
    channelUrl,
    fileName,
  };
}

function buildUpdatedIcsFileName(result) {
  if (result.fileName) {
    const cleanBase = result.fileName.replace(/\.ics$/i, '');
    return `${cleanBase || 'event'}-updated.ics`;
  }
  const slug = result.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'calendar-invite'}-updated.ics`;
}

function triggerIcsDownload(content, filename) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createOpenChannelLink(url, sourceName) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = 'btn btn-open-channel';
  link.textContent = 'Open channel ↗';
  link.setAttribute('aria-label', `Open ${sourceName} channel in a new tab`);
  return link;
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
    nameInput.placeholder = SOURCE_PLACEHOLDERS[index] || `e.g., Channel ${position}`;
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

    const metaRow = document.createElement('div');
    metaRow.className = 'source-meta-row';

    const typeField = document.createElement('div');
    typeField.className = 'field';
    const typeId = `source-type-${source.uid}`;
    const typeLabel = document.createElement('label');
    typeLabel.setAttribute('for', typeId);
    typeLabel.textContent = 'Channel type';

    const typeSelect = document.createElement('select');
    typeSelect.id = typeId;
    typeSelect.name = `sourceType-${position}`;
    CHANNEL_TYPES.forEach((option) => {
      const optEl = document.createElement('option');
      optEl.value = option.value;
      optEl.textContent = option.label;
      typeSelect.append(optEl);
    });
    typeSelect.value = source.channelType || '';
    typeSelect.addEventListener('change', (event) => {
      source.channelType = event.target.value;
      clearResults('input');
    });
    typeField.append(typeLabel, typeSelect);

    const urlField = document.createElement('div');
    urlField.className = 'field';
    const urlId = `source-url-${source.uid}`;
    const urlLabel = document.createElement('label');
    urlLabel.setAttribute('for', urlId);
    urlLabel.textContent = 'Channel link (optional)';

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.id = urlId;
    urlInput.name = `sourceUrl-${position}`;
    urlInput.autocomplete = 'off';
    urlInput.placeholder = 'https://... or mailto:...';
    urlInput.value = source.channelUrl || '';
    urlInput.addEventListener('input', (event) => {
      source.channelUrl = event.target.value;
      clearResults('input');
    });
    urlField.append(urlLabel, urlInput);

    metaRow.append(typeField, urlField);

    const textField = document.createElement('div');
    textField.className = 'field';

    const textId = `source-text-${source.uid}`;
    const textHeader = document.createElement('div');
    textHeader.className = 'source-text-header';

    const textLabel = document.createElement('label');
    textLabel.setAttribute('for', textId);
    textLabel.textContent = 'Announcement text or .ics invite';

    const textTools = document.createElement('div');
    textTools.className = 'source-text-tools';

    if (source.fileName) {
      const filePill = document.createElement('span');
      filePill.className = 'ics-file-pill';
      filePill.textContent = source.fileName;
      textTools.append(filePill);
    }

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.ics,text/calendar';
    fileInput.className = 'sr-only';
    fileInput.id = `source-ics-${source.uid}`;
    fileInput.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }
      if (file.size > MAX_ICS_FILE_BYTES) {
        setFormError('Calendar file is too large (max 90 KB).');
        fileInput.value = '';
        return;
      }

      try {
        const content = await file.text();
        source.text = content;
        source.fileName = file.name;
        if (!source.name.trim()) {
          source.name = file.name.replace(/\.ics$/i, '') || 'Calendar invite';
        }
        if (!source.channelType) {
          source.channelType = 'calendar';
        }
        renderSources();
        clearResults('input');
        announceStatus(`Imported ${file.name} into source ${position}.`);
      } catch {
        setFormError('Could not read the selected .ics file.');
      }
    });

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'btn-import-ics';
    importBtn.textContent = 'Import .ics';
    importBtn.addEventListener('click', () => fileInput.click());

    textTools.append(importBtn, fileInput);
    textHeader.append(textLabel, textTools);

    const textArea = document.createElement('textarea');
    textArea.id = textId;
    textArea.name = `sourceText-${position}`;
    textArea.rows = 4;
    textArea.placeholder =
      'Venue:, Location:, or Where: Studio A\nPaste an announcement or import/paste a .ics calendar invite...';
    textArea.value = source.text;
    textArea.addEventListener('input', (event) => {
      source.text = event.target.value;
      clearResults('input');
    });

    textField.append(textHeader, textArea);
    item.append(topRow, metaRow, textField);
    sourcesListEl.append(item);
  });

  updateSourceControls();
}

function appendHighlightedMentionText(container, lineText, venue) {
  if (!venue) {
    container.textContent = lineText;
    return;
  }

  const trimmed = venue.trim();
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startBoundary = /^[a-z0-9]/i.test(trimmed) ? '(?<![a-z0-9])' : '';
  const endBoundary = /[a-z0-9]$/i.test(trimmed) ? '(?![a-z0-9])' : '';
  const regex = new RegExp(`${startBoundary}${escaped}${endBoundary}`, 'gi');

  let lastIndex = 0;
  let match;
  while ((match = regex.exec(lineText)) !== null) {
    if (match.index > lastIndex) {
      container.append(document.createTextNode(lineText.slice(lastIndex, match.index)));
    }
    const mark = document.createElement('mark');
    mark.className = 'mention-mark';
    mark.textContent = match[0];
    container.append(mark);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < lineText.length) {
    container.append(document.createTextNode(lineText.slice(lastIndex)));
  }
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

function createDiffPane(title, text, highlightedLineNumbers, kind) {
  const pane = document.createElement('div');
  pane.className = 'diff-pane';

  const label = document.createElement('div');
  label.className = 'diff-pane-label';
  label.textContent = title;

  const linesContainer = document.createElement('div');
  linesContainer.className = 'diff-lines';

  const highlightSet = new Set(highlightedLineNumbers);
  const lines = text.split(/\r\n|\n/);
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const isChanged = highlightSet.has(lineNum);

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

function updateRolloutSummaryUI() {
  if (!currentReport) {
    return;
  }

  const progress = summarizeRollout(currentReport.results, rolloutStateMap);
  const channelWord = progress.total === 1 ? 'channel' : 'channels';

  const countEl = document.getElementById('rollout-progress-count');
  const subEl = document.getElementById('rollout-progress-sub');
  const fillEl = document.getElementById('rollout-progress-fill');
  const previewEl = document.getElementById('handoff-preview-text');

  if (countEl) {
    countEl.textContent = `${progress.done} of ${progress.total} ${channelWord} done`;
  }

  if (subEl) {
    subEl.classList.toggle('is-all-done', progress.allDone);
    if (progress.allDone) {
      subEl.textContent = '· All channels complete';
    } else if (progress.copiedPending > 0) {
      subEl.textContent = `· ${progress.copiedPending} copied, waiting to publish`;
    } else {
      subEl.textContent = `· ${progress.remaining} remaining`;
    }
  }

  if (fillEl) {
    fillEl.style.width = `${progress.percent}%`;
  }

  if (previewEl) {
    previewEl.textContent = formatHandoffOneLiner(currentReport, rolloutStateMap);
  }
}

function renderSummary(report) {
  resultsSummaryEl.replaceChildren();

  const topRow = document.createElement('div');
  topRow.className = 'summary-top-row';

  const route = document.createElement('div');
  route.className = 'summary-route';

  if (report.mode === 'cancel') {
    const modeTag = document.createElement('span');
    modeTag.className = 'summary-mode-tag';
    modeTag.textContent = 'Venue cancelled';
    route.append(modeTag);
  }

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

  topRow.append(route, counts);

  const rolloutBlock = document.createElement('div');
  rolloutBlock.className = 'rollout-summary-block';

  const progressRow = document.createElement('div');
  progressRow.className = 'rollout-progress-row';

  const progressMeta = document.createElement('div');
  progressMeta.className = 'rollout-progress-meta';

  const heading = document.createElement('div');
  heading.className = 'rollout-progress-heading';

  const countSpan = document.createElement('span');
  countSpan.id = 'rollout-progress-count';

  const subSpan = document.createElement('span');
  subSpan.id = 'rollout-progress-sub';
  subSpan.className = 'rollout-progress-sub';

  heading.append(countSpan, subSpan);

  const track = document.createElement('div');
  track.className = 'rollout-track';
  track.setAttribute('aria-hidden', 'true');

  const fill = document.createElement('div');
  fill.id = 'rollout-progress-fill';
  fill.className = 'rollout-fill';
  track.append(fill);

  progressMeta.append(heading, track);

  const handoffBtn = document.createElement('button');
  handoffBtn.type = 'button';
  handoffBtn.id = 'copy-handoff-btn';
  handoffBtn.className = 'btn btn-handoff';
  handoffBtn.textContent = 'Copy handoff report';
  handoffBtn.addEventListener('click', async () => {
    if (!currentReport) {
      return;
    }
    const text = formatHandoffReport(currentReport, rolloutStateMap);
    const copied = await copyTextToClipboard(text);
    clearTimeout(handoffCopyTimer);

    if (copied) {
      handoffBtn.textContent = 'Copied handoff report';
      handoffBtn.classList.add('is-copied');
      announceStatus('Copied rollout handoff report to clipboard.');
    } else {
      handoffBtn.textContent = 'Copy unavailable';
      announceStatus('Could not access clipboard for handoff report.');
    }

    handoffCopyTimer = setTimeout(() => {
      handoffBtn.textContent = 'Copy handoff report';
      handoffBtn.classList.remove('is-copied');
    }, 2200);
  });

  progressRow.append(progressMeta, handoffBtn);

  const previewEl = document.createElement('p');
  previewEl.id = 'handoff-preview-text';
  previewEl.className = 'handoff-preview';

  rolloutBlock.append(progressRow, previewEl);

  resultsSummaryEl.append(topRow, rolloutBlock);
  resultsSummaryEl.hidden = false;

  updateRolloutSummaryUI();
}

function buildUpdateRolloutSteps(entry) {
  const list = document.createElement('ol');
  list.className = 'rollout-steps';
  list.setAttribute('aria-label', 'Rollout checklist progress');

  const steps = [
    { key: ROLLOUT_STATES.READY_TO_COPY, label: 'Ready to copy' },
    { key: ROLLOUT_STATES.COPIED, label: 'Copied' },
    { key: ROLLOUT_STATES.PUBLISHED, label: 'Marked published' },
  ];

  const stateOrder = {
    [ROLLOUT_STATES.READY_TO_COPY]: 0,
    [ROLLOUT_STATES.COPIED]: 1,
    [ROLLOUT_STATES.PUBLISHED]: 2,
  };
  const currentIdx = stateOrder[entry.state] ?? 0;

  steps.forEach((step, idx) => {
    const li = document.createElement('li');
    li.className = 'rollout-step';

    const isComplete =
      entry.state === ROLLOUT_STATES.PUBLISHED ? true : idx < currentIdx;
    const isActive =
      entry.state !== ROLLOUT_STATES.PUBLISHED && idx === currentIdx;

    if (isComplete) {
      li.classList.add('is-complete');
      li.textContent = `✓ ${step.label}`;
    } else if (isActive) {
      li.classList.add('is-active');
      li.textContent = step.label;
    } else {
      li.textContent = step.label;
    }

    list.append(li);

    if (idx < steps.length - 1) {
      const sep = document.createElement('li');
      sep.className = 'rollout-step-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '→';
      list.append(sep);
    }
  });

  return list;
}

function syncCardRolloutUI(card, result, copyBtn) {
  const entry = rolloutStateMap.get(result.id);
  const done = isRolloutDone(entry);

  card.dataset.rolloutState = entry.state;
  card.classList.toggle('is-rollout-done', done);

  const strip = card.querySelector('.rollout-strip');
  if (!strip) {
    return;
  }
  strip.replaceChildren();

  if (result.status === 'already-aligned') {
    const note = document.createElement('span');
    note.className = 'rollout-status-note is-done';
    note.textContent = '✓ Done — Already aligned (no edit needed)';
    strip.append(note);

    if (result.channelUrl) {
      strip.append(createOpenChannelLink(result.channelUrl, result.name));
    }
    return;
  }

  if (result.status === 'needs-update') {
    if (copyBtn) {
      const hasBeenCopied = entry.hasCopied || entry.state === ROLLOUT_STATES.COPIED;
      copyBtn.classList.toggle('is-copied', hasBeenCopied);
      if (!copyBtn.dataset.flashActive) {
        copyBtn.textContent = hasBeenCopied
          ? 'Copied · copy again'
          : 'Copy corrected text';
      }
    }

    const stepsEl = buildUpdateRolloutSteps(entry);
    const publishBtn = document.createElement('button');
    publishBtn.type = 'button';
    publishBtn.className = 'btn btn-rollout';
    const isPublished = entry.state === ROLLOUT_STATES.PUBLISHED;
    publishBtn.setAttribute('aria-pressed', String(isPublished));

    if (isPublished) {
      publishBtn.classList.add('is-done');
      publishBtn.textContent = 'Marked published ✓';
      publishBtn.title = 'Click to undo published status';
    } else {
      if (entry.state === ROLLOUT_STATES.COPIED) {
        publishBtn.classList.add('is-next-step');
      }
      publishBtn.textContent = 'Mark published';
    }

    publishBtn.addEventListener('click', () => {
      const next = toggleSourcePublished(rolloutStateMap.get(result.id));
      rolloutStateMap.set(result.id, next);
      syncCardRolloutUI(card, result, copyBtn);
      updateRolloutSummaryUI();
      announceStatus(
        next.state === ROLLOUT_STATES.PUBLISHED
          ? `${result.name} marked published.`
          : `${result.name} moved back to ${next.state === ROLLOUT_STATES.COPIED ? 'copied' : 'ready to copy'}.`
      );
    });

    strip.append(stepsEl, publishBtn);
    return;
  }

  // needs-review
  const isReviewed = entry.state === ROLLOUT_STATES.REVIEWED;
  const note = document.createElement('span');
  note.className = `rollout-status-note${isReviewed ? ' is-done' : ''}`;
  note.textContent = isReviewed
    ? '✓ Reviewed manually'
    : 'Manual review pending';

  const actions = document.createElement('div');
  actions.className = 'rollout-actions';

  if (result.channelUrl) {
    actions.append(createOpenChannelLink(result.channelUrl, result.name));
  }

  const reviewBtn = document.createElement('button');
  reviewBtn.type = 'button';
  reviewBtn.className = `btn btn-rollout${isReviewed ? ' is-done' : ''}`;
  reviewBtn.setAttribute('aria-pressed', String(isReviewed));
  reviewBtn.textContent = isReviewed ? 'Reviewed manually ✓' : 'Mark reviewed';
  reviewBtn.title = isReviewed
    ? 'Click to undo manual review'
    : 'Mark this channel reviewed manually';

  reviewBtn.addEventListener('click', () => {
    const next = toggleSourceReviewed(rolloutStateMap.get(result.id));
    rolloutStateMap.set(result.id, next);
    syncCardRolloutUI(card, result, null);
    updateRolloutSummaryUI();
    announceStatus(
      next.state === ROLLOUT_STATES.REVIEWED
        ? `${result.name} marked reviewed manually.`
        : `${result.name} marked as needing manual review.`
    );
  });

  actions.append(reviewBtn);
  strip.append(note, actions);
}

function renderResultCard(result) {
  const card = document.createElement('article');
  card.className = 'result-card';
  card.dataset.status = result.status;
  card.dataset.format = result.format || 'text';
  card.dataset.resultId = String(result.id);

  const header = document.createElement('div');
  header.className = 'result-card-header';

  const sourceGroup = document.createElement('div');
  sourceGroup.className = 'result-source-group';

  const title = document.createElement('h3');
  title.className = 'result-source-name';
  title.textContent = result.name;
  sourceGroup.append(title);

  if (result.channelType && CHANNEL_LABELS.has(result.channelType)) {
    const channelTag = document.createElement('span');
    channelTag.className = 'channel-tag';
    channelTag.textContent = CHANNEL_LABELS.get(result.channelType);
    sourceGroup.append(channelTag);
  }

  if (result.format === 'ics') {
    const formatTag = document.createElement('span');
    formatTag.className = 'format-tag';
    formatTag.textContent = '.ics';
    sourceGroup.append(formatTag);
  }

  header.append(sourceGroup, createStatusBadge(result.status));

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
    textSpan.textContent =
      result.format === 'ics'
        ? 'No recognized LOCATION: line found in .ics invite — file preserved as written.'
        : 'No recognized Venue:, Location:, or Where: line found — original text preserved as written.';
    note.append(textSpan);
    evidenceBlock.append(note);
  }

  body.append(evidenceBlock);

  if (Array.isArray(result.untouchedMentions) && result.untouchedMentions.length > 0) {
    const untouchedBlock = document.createElement('div');
    untouchedBlock.className = 'untouched-block';

    const untouchedHeading = document.createElement('h4');
    untouchedHeading.className = 'sub-heading';
    untouchedHeading.textContent = 'Other mentions (left untouched)';
    untouchedBlock.append(untouchedHeading);

    const untouchedList = document.createElement('ul');
    untouchedList.className = 'untouched-list';

    result.untouchedMentions.forEach((mention) => {
      const li = document.createElement('li');
      li.className = 'untouched-item';

      const noteEl = document.createElement('p');
      noteEl.className = 'untouched-note';
      noteEl.textContent = mention.note;

      const snippetEl = document.createElement('div');
      snippetEl.className = 'untouched-snippet';

      const numSpan = document.createElement('span');
      numSpan.className = 'evidence-line-num';
      numSpan.textContent = `Line ${mention.lineNumber}`;

      const textSpan = document.createElement('span');
      textSpan.className = 'evidence-line-text';
      appendHighlightedMentionText(textSpan, mention.line, mention.venue);

      snippetEl.append(numSpan, textSpan);
      li.append(noteEl, snippetEl);
      untouchedList.append(li);
    });

    untouchedBlock.append(untouchedList);
    body.append(untouchedBlock);
  }

  let copyBtn = null;

  if (result.status === 'needs-update') {
    const previewSection = document.createElement('div');
    previewSection.className = 'preview-section';

    const previewHeader = document.createElement('div');
    previewHeader.className = 'preview-header';

    const previewHeading = document.createElement('h4');
    previewHeading.className = 'sub-heading';
    previewHeading.textContent = 'Exact before / after preview';

    const previewActions = document.createElement('div');
    previewActions.className = 'preview-actions';

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-copy';
    copyBtn.textContent = 'Copy corrected text';

    let copyFlashTimer = null;
    copyBtn.addEventListener('click', async () => {
      const copied = await copyTextToClipboard(result.correctedAnnouncement);
      clearTimeout(copyFlashTimer);

      if (copied) {
        const next = markSourceCopied(rolloutStateMap.get(result.id));
        rolloutStateMap.set(result.id, next);
        copyBtn.dataset.flashActive = 'true';
        copyBtn.textContent = 'Copied corrected text';
        syncCardRolloutUI(card, result, copyBtn);
        updateRolloutSummaryUI();
        announceStatus(`Copied corrected text for ${result.name}. Ready to mark published.`);

        copyFlashTimer = setTimeout(() => {
          delete copyBtn.dataset.flashActive;
          syncCardRolloutUI(card, result, copyBtn);
        }, 1800);
      } else {
        copyBtn.dataset.flashActive = 'true';
        copyBtn.textContent = 'Copy unavailable';
        announceStatus(`Could not access clipboard for ${result.name}.`);

        copyFlashTimer = setTimeout(() => {
          delete copyBtn.dataset.flashActive;
          syncCardRolloutUI(card, result, copyBtn);
        }, 2200);
      }
    });

    previewActions.append(copyBtn);

    if (result.format === 'ics') {
      const downloadBtn = document.createElement('button');
      downloadBtn.type = 'button';
      downloadBtn.className = 'btn btn-download-ics';
      downloadBtn.textContent = 'Download updated .ics';
      downloadBtn.addEventListener('click', () => {
        const filename = buildUpdatedIcsFileName(result);
        triggerIcsDownload(result.correctedAnnouncement, filename);
        const next = markSourceCopied(rolloutStateMap.get(result.id));
        rolloutStateMap.set(result.id, next);
        syncCardRolloutUI(card, result, copyBtn);
        updateRolloutSummaryUI();
        announceStatus(`Downloaded ${filename}. Ready to mark published.`);
      });
      previewActions.append(downloadBtn);
    }

    if (result.channelUrl) {
      previewActions.append(createOpenChannelLink(result.channelUrl, result.name));
    }

    previewHeader.append(previewHeading, previewActions);

    const startLine = result.lineNumbers?.[0] ?? null;
    const beforeLineSpan = result.originalLine ? result.originalLine.split(/\r\n|\n/).length : 1;
    const fallbackBefore = startLine
      ? Array.from({ length: beforeLineSpan }, (_, idx) => startLine + idx)
      : [];
    const fallbackAfter = startLine ? [startLine] : [];

    const beforeHighlighted = Array.isArray(result.beforeHighlightLines)
      ? result.beforeHighlightLines
      : fallbackBefore;
    const afterHighlighted = Array.isArray(result.afterHighlightLines)
      ? result.afterHighlightLines
      : fallbackAfter;

    const diffGrid = document.createElement('div');
    diffGrid.className = 'diff-grid';
    diffGrid.append(
      createDiffPane('Before', result.originalAnnouncement, beforeHighlighted, 'before'),
      createDiffPane(
        result.format === 'ics' ? 'After (updated .ics)' : 'After (ready to copy)',
        result.correctedAnnouncement,
        afterHighlighted,
        'after'
      )
    );

    previewSection.append(previewHeader, diffGrid);
    body.append(previewSection);
  }

  const rolloutStrip = document.createElement('div');
  rolloutStrip.className = 'rollout-strip';

  card.append(header, body, rolloutStrip);
  syncCardRolloutUI(card, result, copyBtn);
  return card;
}

function renderReport(report) {
  currentReport = report;
  rolloutStateMap = createInitialRolloutState(report.results);

  renderSummary(report);
  resultsListEl.replaceChildren();
  report.results.forEach((result) => {
    resultsListEl.append(renderResultCard(result));
  });

  emptyStateEl.hidden = true;
  resultsListEl.hidden = false;
  hasRenderedResults = true;
  isShowingStaleNotice = false;

  const progress = summarizeRollout(report.results, rolloutStateMap);
  announceStatus(
    `Rehearsal complete: ${report.summary.needsUpdate} needs update, ${report.summary.alreadyAligned} already aligned, ${report.summary.needsReview} needs review. ${progress.done} of ${progress.total} channels done.`
  );
}

modeMoveBtn.addEventListener('click', () => {
  if (currentMode === 'move') {
    return;
  }
  applyModeUI('move');
  clearResults('input');
});

modeCancelBtn.addEventListener('click', () => {
  if (currentMode === 'cancel') {
    return;
  }
  applyModeUI('cancel');
  clearResults('input');
});

markIcsCancelledCheckbox.addEventListener('change', () => clearResults('input'));

presetChipBtns.forEach((chip) => {
  chip.addEventListener('click', () => {
    proposedVenueInput.value = chip.dataset.presetValue || '';
    markIcsCancelledCheckbox.checked = chip.dataset.presetIcsCancel === 'true';
    clearResults('input');
    proposedVenueInput.focus();
  });
});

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

samplePillBtns.forEach((pillBtn) => {
  pillBtn.addEventListener('click', () => {
    const key = pillBtn.dataset.sample;
    const preset = SAMPLE_PRESETS[key];
    if (!preset) {
      return;
    }

    applyModeUI(preset.mode || 'move');
    currentVenueInput.value = preset.currentVenue;
    proposedVenueInput.value = preset.proposedVenue;
    markIcsCancelledCheckbox.checked = Boolean(preset.markIcsCancelled);
    sourcesState = preset.sources.map((entry) => createSourceEntry(entry));
    renderSources();
    updateSamplePillHighlight(key);
    clearResults('sample', preset.promptNote);
    rehearseBtn.focus();
  });
});

resetBtn.addEventListener('click', () => {
  currentVenueInput.value = '';
  proposedVenueInput.value = '';
  markIcsCancelledCheckbox.checked = true;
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
    mode: currentMode,
    markIcsCancelled: currentMode === 'cancel' ? markIcsCancelledCheckbox.checked : false,
    currentVenue: currentVenueInput.value,
    proposedVenue: proposedVenueInput.value,
    sources: sourcesState.map((source) => ({
      name: source.name,
      text: source.text,
      channelType: source.channelType || undefined,
      channelUrl: source.channelUrl || undefined,
      fileName: source.fileName || undefined,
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

// Initialize with Move venue mode and one empty announcement block.
applyModeUI('move');
sourcesState = [createSourceEntry()];
renderSources();
clearResults('default');
