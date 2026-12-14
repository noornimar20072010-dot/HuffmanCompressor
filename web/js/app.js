import {
  base64ToUint8Array,
  checkHealth,
  compressPayload,
  decompressPayload,
  formatBytes,
  listSamples,
  loadSample,
  triggerBinaryDownload,
  triggerTextDownload,
} from './api.js';
import { AnalyticsManager } from './analytics.js';
import { TutorialController } from './tutorial.js';
import {
  HuffmanTreeViewer,
  renderCodeTable,
  renderFrequencyChart,
} from './visualizer.js';

const THEME_KEY = 'huffman_studio_theme';
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  compressInputMode: 'file', // 'file' | 'text'
  selectedCompressFile: null,
  lastCompressResult: null,
  lastCompressedBytes: null,
  selectedDecompressFile: null,
  selectedDecompressBytes: null,
  lastDecompressResult: null,
};

const dom = {
  // Header & Navigation
  engineBadge: document.getElementById('engine-status-badge'),
  engineBadgeText: document.querySelector('#engine-status-badge .engine-badge-text'),
  themeToggle: document.getElementById('theme-toggle'),
  mobileMenuBtn: document.getElementById('mobile-menu-btn'),
  mobileDrawer: document.getElementById('mobile-drawer'),
  navLinks: document.querySelectorAll('.nav-link'),
  mobileNavLinks: document.querySelectorAll('.mobile-nav-link'),

  // Hero visual
  heroTokens: document.querySelectorAll('#hero-token-stream .char-token'),
  heroBits: document.querySelectorAll('#hero-bitstream .bit-group'),

  // Samples
  sampleButtonsContainer: document.getElementById('samples-buttons'),

  // Compression Workspace
  tabFileMode: document.getElementById('tab-file-mode'),
  tabTextMode: document.getElementById('tab-text-mode'),
  panelFileMode: document.getElementById('panel-file-mode'),
  panelTextMode: document.getElementById('panel-text-mode'),
  compressDropzone: document.getElementById('compress-dropzone'),
  compressFileInput: document.getElementById('compress-file-input'),
  compressBrowseBtn: document.getElementById('compress-browse-btn'),
  compressFileCard: document.getElementById('compress-file-card'),
  compressFileName: document.getElementById('compress-file-name'),
  compressFileType: document.getElementById('compress-file-type'),
  compressFileSize: document.getElementById('compress-file-size'),
  compressFileInfo: document.getElementById('compress-file-info'),
  compressClearFileBtn: document.getElementById('compress-clear-file-btn'),
  compressTextInput: document.getElementById('compress-text-input'),
  compressTextFilename: document.getElementById('compress-text-filename'),
  textCharCount: document.getElementById('text-char-count'),
  textByteCount: document.getElementById('text-byte-count'),
  compressSubmitBtn: document.getElementById('compress-submit-btn'),
  compressResetBtn: document.getElementById('compress-reset-btn'),
  compressProgress: document.getElementById('compress-progress'),
  compressFeedback: document.getElementById('compress-feedback'),

  // Compression Results
  resultsDashboard: document.getElementById('results'),
  resModeBadge: document.getElementById('res-mode-badge'),
  resVerifiedBadge: document.getElementById('res-verified-badge'),
  resFilename: document.getElementById('res-filename'),
  resSummaryNote: document.getElementById('res-summary-note'),
  downloadHuffBtn: document.getElementById('download-huff-btn'),
  sendToDecompressBtn: document.getElementById('send-to-decompress-btn'),
  resOriginalSize: document.getElementById('res-original-size'),
  resCharCount: document.getElementById('res-char-count'),
  resCompressedSize: document.getElementById('res-compressed-size'),
  resBreakdownMeta: document.getElementById('res-breakdown-meta'),
  resSpaceSaved: document.getElementById('res-space-saved'),
  resBytesSaved: document.getElementById('res-bytes-saved'),
  resRatio: document.getElementById('res-ratio'),
  resTime: document.getElementById('res-time'),
  barOrigLabel: document.getElementById('bar-orig-label'),
  barCompLabel: document.getElementById('bar-comp-label'),
  barOrigFill: document.getElementById('bar-orig-fill'),
  barHdrFill: document.getElementById('bar-hdr-fill'),
  barPayFill: document.getElementById('bar-pay-fill'),
  inspectTabs: document.querySelectorAll('[data-inspect]'),
  inspectPanels: document.querySelectorAll('.inspect-panel'),
  resUniquePill: document.getElementById('res-unique-pill'),
  codeTableSearch: document.getElementById('code-table-search'),
  codeTableSort: document.getElementById('code-table-sort'),
  codeTableBody: document.getElementById('code-table-body'),
  treeViewport: document.getElementById('tree-viewport'),
  treeCanvasContainer: document.getElementById('tree-canvas-container'),
  treeZoomOut: document.getElementById('tree-zoom-out'),
  treeZoomIn: document.getElementById('tree-zoom-in'),
  treeZoomFit: document.getElementById('tree-zoom-fit'),
  treeZoomReset: document.getElementById('tree-zoom-reset'),
  treeZoomReadout: document.getElementById('tree-zoom-readout'),
  frequencyChartContainer: document.getElementById('frequency-chart-container'),
  bitstreamTotalLabel: document.getElementById('bitstream-total-label'),
  bitstreamPreviewBox: document.getElementById('bitstream-preview-box'),
  hexModeLabel: document.getElementById('hex-mode-label'),
  hexPreviewBox: document.getElementById('hex-preview-box'),

  // Decompression Workspace
  decompressDropzone: document.getElementById('decompress-dropzone'),
  decompressFileInput: document.getElementById('decompress-file-input'),
  decompressBrowseBtn: document.getElementById('decompress-browse-btn'),
  decompressLoadLastBtn: document.getElementById('decompress-load-last-btn'),
  decompressFileCard: document.getElementById('decompress-file-card'),
  decompressFileName: document.getElementById('decompress-file-name'),
  decompressFileFlag: document.getElementById('decompress-file-flag'),
  decompressFileSize: document.getElementById('decompress-file-size'),
  decompressFileInfo: document.getElementById('decompress-file-info'),
  decompressClearFileBtn: document.getElementById('decompress-clear-file-btn'),
  decompressSubmitBtn: document.getElementById('decompress-submit-btn'),
  decompressResetBtn: document.getElementById('decompress-reset-btn'),
  decompressProgress: document.getElementById('decompress-progress'),
  decompressFeedback: document.getElementById('decompress-feedback'),
  decompressResults: document.getElementById('decompress-results'),
  decompModeBadge: document.getElementById('decomp-mode-badge'),
  decompRestoredFilename: document.getElementById('decomp-restored-filename'),
  decompMetaLine: document.getElementById('decomp-meta-line'),
  copyRestoredBtn: document.getElementById('copy-restored-btn'),
  downloadRestoredBtn: document.getElementById('download-restored-btn'),
  decompArchiveSize: document.getElementById('decomp-archive-size'),
  decompHeaderMeta: document.getElementById('decomp-header-meta'),
  decompRestoredSize: document.getElementById('decomp-restored-size'),
  decompCharCount: document.getElementById('decomp-char-count'),
  decompUniqueChars: document.getElementById('decomp-unique-chars'),
  decompTime: document.getElementById('decomp-time'),
  decompPreviewNote: document.getElementById('decomp-preview-note'),
  decompOutputPreview: document.getElementById('decomp-output-preview'),

  // Analytics & Modal
  toastRegion: document.getElementById('toast-region'),
  analyticsClearBtn: document.getElementById('analytics-clear-btn'),
  clearHistoryModal: document.getElementById('clear-history-modal'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
  modalCancelBtn: document.getElementById('modal-cancel-btn'),
  modalConfirmClearBtn: document.getElementById('modal-confirm-clear-btn'),
};

const treeViewer = new HuffmanTreeViewer(
  dom.treeCanvasContainer,
  dom.treeViewport,
  dom.treeZoomReadout
);

const analytics = new AnalyticsManager({
  emptyState: document.getElementById('analytics-empty'),
  content: document.getElementById('analytics-content'),
  clearBtn: dom.analyticsClearBtn,
  totalRuns: document.getElementById('an-total-runs'),
  opsBreakdown: document.getElementById('an-ops-breakdown'),
  totalOrig: document.getElementById('an-total-orig'),
  totalComp: document.getElementById('an-total-comp'),
  netSaved: document.getElementById('an-net-saved'),
  avgSaved: document.getElementById('an-avg-saved'),
  bestSaved: document.getElementById('an-best-saved'),
  sizeChart: document.getElementById('analytics-size-chart'),
  savingsChart: document.getElementById('analytics-savings-chart'),
  historyCount: document.getElementById('an-history-count'),
  historyBody: document.getElementById('analytics-history-body'),
});

const tutorial = new TutorialController(
  {
    textInput: document.getElementById('tutorial-text-input'),
    analyzeBtn: document.getElementById('tutorial-analyze-btn'),
    presetBtns: document.querySelectorAll('[data-preset]'),
    stepPills: document.querySelectorAll('.step-pill'),
    stepBadge: document.getElementById('tut-step-badge'),
    stepTitle: document.getElementById('tut-step-title'),
    stepDesc: document.getElementById('tut-step-desc'),
    complexityBox: document.getElementById('tut-complexity-box'),
    prevBtn: document.getElementById('tut-prev-btn'),
    playBtn: document.getElementById('tut-play-btn'),
    nextBtn: document.getElementById('tut-next-btn'),
    visualStage: document.getElementById('tut-visual-stage'),
  },
  (msg) => showToast(msg, 'error')
);

// =========================================================================
// INITIALIZATION
// =========================================================================

function init() {
  initTheme();
  initNavigation();
  initHeroAnimation();
  initCompressionWorkspace();
  initInspectionTabs();
  initDecompressionWorkspace();
  initAnalyticsModal();

  analytics.render();
  tutorial.init();
  verifyBackendHealth();
  hydrateSampleButtons();
}

async function verifyBackendHealth() {
  try {
    const info = await checkHealth();
    dom.engineBadge.classList.add('online');
    dom.engineBadge.classList.remove('offline');
    dom.engineBadgeText.textContent = info.engine || 'Java Engine Ready';
  } catch {
    dom.engineBadge.classList.add('offline');
    dom.engineBadge.classList.remove('online');
    dom.engineBadgeText.textContent = 'Backend Offline';
    showToast('Unable to reach the Java HuffmanServer API. Start huffman.WebServer to run compression.', 'error');
  }
}

async function hydrateSampleButtons() {
  try {
    const samples = await listSamples();
    if (!samples.length) return;
    dom.sampleButtonsContainer.innerHTML = '';
    for (const s of samples) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sample-pill';
      btn.dataset.sample = s.name;
      btn.title = `${s.description} (${formatBytes(s.sizeBytes)})`;
      btn.textContent = s.name;
      btn.addEventListener('click', () => handleLoadSample(s.name, btn));
      dom.sampleButtonsContainer.appendChild(btn);
    }
  } catch {
    // Fallback buttons already exist in HTML
    dom.sampleButtonsContainer.querySelectorAll('[data-sample]').forEach((btn) => {
      btn.addEventListener('click', () => handleLoadSample(btn.dataset.sample, btn));
    });
  }
}

async function handleLoadSample(sampleName, clickedBtn) {
  try {
    const data = await loadSample(sampleName);
    setCompressInputMode('text');
    dom.compressTextInput.value = data.text || '';
    dom.compressTextFilename.value = data.name || sampleName;
    updateTextCounters();

    dom.sampleButtonsContainer.querySelectorAll('.sample-pill').forEach((b) => {
      b.classList.toggle('active', b === clickedBtn);
    });
    showBanner(dom.compressFeedback, `Loaded repository sample "${data.name}" (${formatBytes(data.sizeBytes)}). Click Compress to process.`, 'info');
    showToast(`Loaded sample ${data.name}`, 'info');
  } catch (err) {
    showBanner(dom.compressFeedback, err.message, 'error');
    showToast(err.message, 'error');
  }
}

// =========================================================================
// THEME & NAVIGATION
// =========================================================================

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const systemLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(saved || (systemLight ? 'light' : 'dark'));

  dom.themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem(THEME_KEY, next);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  dom.themeToggle.setAttribute(
    'aria-label',
    theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  );
}

function initNavigation() {
  dom.mobileMenuBtn.addEventListener('click', () => {
    const isOpen = !dom.mobileDrawer.hidden;
    dom.mobileDrawer.hidden = isOpen;
    dom.mobileMenuBtn.setAttribute('aria-expanded', String(!isOpen));
  });

  dom.mobileNavLinks.forEach((link) => {
    link.addEventListener('click', () => {
      dom.mobileDrawer.hidden = true;
      dom.mobileMenuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  const sections = ['home', 'compress', 'decompress', 'analytics', 'how-it-works']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const id = visible.target.id;
      dom.navLinks.forEach((l) => l.classList.toggle('active', l.dataset.section === id));
      dom.mobileNavLinks.forEach((l) => l.classList.toggle('active', l.dataset.section === id));
    },
    { rootMargin: '-35% 0px -50% 0px', threshold: [0.1, 0.25, 0.5] }
  );

  sections.forEach((sec) => observer.observe(sec));
}

function initHeroAnimation() {
  if (prefersReducedMotion()) return;
  let idx = 0;
  setInterval(() => {
    dom.heroTokens.forEach((t, i) => t.classList.toggle('pulse', i === idx));
    dom.heroBits.forEach((b, i) => b.classList.toggle('pulse', i === idx));
    idx = (idx + 1) % Math.max(dom.heroTokens.length, 1);
  }, 650);
}

// =========================================================================
// COMPRESSION WORKSPACE
// =========================================================================

function initCompressionWorkspace() {
  dom.tabFileMode.addEventListener('click', () => setCompressInputMode('file'));
  dom.tabTextMode.addEventListener('click', () => setCompressInputMode('text'));

  wireDropzone(dom.compressDropzone, dom.compressFileInput, handleCompressFileSelected);
  dom.compressBrowseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.compressFileInput.click();
  });

  dom.compressClearFileBtn.addEventListener('click', clearSelectedCompressFile);

  dom.compressTextInput.addEventListener('input', updateTextCounters);
  updateTextCounters();

  dom.compressSubmitBtn.addEventListener('click', handleCompressSubmit);
  dom.compressResetBtn.addEventListener('click', resetCompressionWorkspace);

  dom.downloadHuffBtn.addEventListener('click', () => {
    if (!state.lastCompressedBytes || !state.lastCompressResult) return;
    triggerBinaryDownload(
      state.lastCompressedBytes,
      state.lastCompressResult.compressedFilename
    );
    showToast(`Downloaded ${state.lastCompressResult.compressedFilename}`, 'success');
  });

  dom.sendToDecompressBtn.addEventListener('click', () => {
    loadLastCompressedIntoDecompress();
    document.getElementById('decompress').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

function setCompressInputMode(mode) {
  state.compressInputMode = mode;
  const isFile = mode === 'file';
  dom.tabFileMode.classList.toggle('active', isFile);
  dom.tabFileMode.setAttribute('aria-selected', String(isFile));
  dom.tabTextMode.classList.toggle('active', !isFile);
  dom.tabTextMode.setAttribute('aria-selected', String(!isFile));
  dom.panelFileMode.hidden = !isFile;
  dom.panelTextMode.hidden = isFile;
}

function handleCompressFileSelected(file) {
  if (!file) return;
  if (file.size > MAX_UPLOAD_BYTES) {
    const msg = `File "${file.name}" exceeds the 16 MB limit.`;
    showBanner(dom.compressFeedback, msg, 'error');
    showToast(msg, 'error');
    return;
  }
  if (file.name.toLowerCase().endsWith('.huff')) {
    const msg = `"${file.name}" is a .huff archive. Use the Decompress section below to restore it.`;
    showBanner(dom.compressFeedback, msg, 'error');
    showToast(msg, 'error');
    return;
  }

  state.selectedCompressFile = file;
  dom.compressFileName.textContent = file.name;
  dom.compressFileType.textContent = file.type || 'UTF-8 text';
  dom.compressFileSize.textContent = formatBytes(file.size);
  dom.compressFileInfo.textContent = file.size === 0
    ? 'Empty file (Stored Mode Flag 0 will be selected)'
    : 'Ready to compress';
  dom.compressFileCard.hidden = false;
  hideBanner(dom.compressFeedback);
}

function clearSelectedCompressFile() {
  state.selectedCompressFile = null;
  dom.compressFileInput.value = '';
  dom.compressFileCard.hidden = true;
}

function updateTextCounters() {
  const txt = dom.compressTextInput.value || '';
  const byteLen = new TextEncoder().encode(txt).length;
  dom.textCharCount.textContent = `${txt.length.toLocaleString()} chars`;
  dom.textByteCount.textContent = `${byteLen.toLocaleString()} bytes`;
}

async function handleCompressSubmit() {
  hideBanner(dom.compressFeedback);

  let payload;
  let filename;

  if (state.compressInputMode === 'file') {
    if (!state.selectedCompressFile) {
      const msg = 'Please select or drop a UTF-8 text file first (or switch to Direct Text Input).';
      showBanner(dom.compressFeedback, msg, 'error');
      showToast(msg, 'error');
      return;
    }
    payload = state.selectedCompressFile;
    filename = state.selectedCompressFile.name;
  } else {
    payload = dom.compressTextInput.value;
    filename = (dom.compressTextFilename.value || 'custom_text.txt').trim() || 'custom_text.txt';
    if (!payload.length) {
      const msg = 'Please enter some text to compress (or upload a file).';
      showBanner(dom.compressFeedback, msg, 'error');
      showToast(msg, 'error');
      return;
    }
  }

  setButtonLoading(dom.compressSubmitBtn, true);
  dom.compressProgress.hidden = false;

  try {
    const result = await compressPayload(payload, filename);
    const compressedBytes = base64ToUint8Array(result.compressedBase64);

    state.lastCompressResult = result;
    state.lastCompressedBytes = compressedBytes;
    dom.decompressLoadLastBtn.hidden = false;

    renderCompressionResults(result);
    analytics.addRecord({
      operation: 'compress',
      filename: result.filename,
      mode: result.mode,
      originalSize: result.originalSize,
      compressedSize: result.compressedSize,
      spaceSavedPercentage: result.spaceSavedPercentage,
      processingTimeMs: Number(result.processingTimeMs),
    });

    const msg = result.mode === 0
      ? `Processed "${result.filename}" in Stored Mode (Flag 0): no Huffman savings possible on tiny input, stored raw UTF-8 + 1-byte flag.`
      : `Successfully compressed "${result.filename}" (${result.spaceSavedPercentage.toFixed(2)}% saved) and verified round-trip!`;
    showBanner(dom.compressFeedback, msg, result.mode === 0 ? 'info' : 'success');
    showToast(msg, result.mode === 0 ? 'info' : 'success');
  } catch (err) {
    showBanner(dom.compressFeedback, err.message, 'error');
    showToast(err.message, 'error');
  } finally {
    setButtonLoading(dom.compressSubmitBtn, false);
    dom.compressProgress.hidden = true;
  }
}

function resetCompressionWorkspace() {
  clearSelectedCompressFile();
  dom.compressTextInput.value = '';
  dom.compressTextFilename.value = 'custom_text.txt';
  updateTextCounters();
  dom.sampleButtonsContainer.querySelectorAll('.sample-pill').forEach((b) => b.classList.remove('active'));
  hideBanner(dom.compressFeedback);
  dom.resultsDashboard.hidden = true;
  state.lastCompressResult = null;
}

function renderCompressionResults(result) {
  dom.resultsDashboard.hidden = false;

  const isHuffman = result.mode === 1;
  dom.resModeBadge.textContent = isHuffman ? 'Flag 1 · Huffman Mode' : 'Flag 0 · Stored Mode';
  dom.resModeBadge.classList.toggle('stored', !isHuffman);

  dom.resVerifiedBadge.textContent = result.roundTripVerified
    ? 'Round-Trip Verified'
    : 'Verification Failed';
  dom.resFilename.textContent = result.compressedFilename;

  dom.resSummaryNote.textContent = isHuffman
    ? `Huffman tree (${result.uniqueCharacters} symbols) encoded into ${result.payloadSize.toLocaleString()} payload bytes with ${result.headerSize.toLocaleString()} bytes of varint header.`
    : 'Stored uncompressed with 1-byte Flag 0 because Huffman header overhead would exceed or equal original UTF-8 bytes.';

  animateNumber(dom.resOriginalSize, result.originalSize, (n) => formatBytes(Math.round(n)));
  animateNumber(dom.resCompressedSize, result.compressedSize, (n) => formatBytes(Math.round(n)));
  animateNumber(dom.resSpaceSaved, result.spaceSavedPercentage, (n) => `${n.toFixed(2)}%`);
  animateNumber(dom.resRatio, result.compressionRatio, (n) => n.toFixed(4));

  dom.resCharCount.textContent = `${result.totalCharacters.toLocaleString()} characters`;
  dom.resBreakdownMeta.textContent = `Header ${result.headerSize.toLocaleString()} B + Payload ${result.payloadSize.toLocaleString()} B`;

  const savedBytes = result.originalSize - result.compressedSize;
  dom.resBytesSaved.textContent = savedBytes >= 0
    ? `${savedBytes.toLocaleString()} bytes saved`
    : `${Math.abs(savedBytes).toLocaleString()} byte mode flag overhead`;
  dom.resTime.textContent = `Processed in ${Number(result.processingTimeMs).toFixed(2)} ms`;

  // Visual Comparison Bars
  const maxBar = Math.max(result.originalSize, result.compressedSize, 1);
  const origPct = (result.originalSize / maxBar) * 100;
  const hdrPct = (result.headerSize / maxBar) * 100;
  const payPct = (result.payloadSize / maxBar) * 100;

  dom.barOrigLabel.textContent = `${formatBytes(result.originalSize)} (100%)`;
  dom.barCompLabel.textContent = `${formatBytes(result.compressedSize)} (${result.originalSize > 0 ? (result.compressionRatio * 100).toFixed(2) : '0.00'}%)`;
  dom.barOrigFill.style.width = `${origPct}%`;
  dom.barHdrFill.style.width = `${hdrPct}%`;
  dom.barPayFill.style.width = `${payPct}%`;

  // Deep Inspection Tabs
  dom.resUniquePill.textContent = `${result.uniqueCharacters.toLocaleString()} unique symbols`;
  dom.codeTableSearch.value = '';
  renderCodeTable(dom.codeTableBody, result.frequencies, '', dom.codeTableSort.value);
  renderFrequencyChart(dom.frequencyChartContainer, result.frequencies);
  treeViewer.render(result.tree, result.treeTruncated, result.treeNodeCount);

  dom.bitstreamTotalLabel.textContent = `${(result.totalEncodedBits || 0).toLocaleString()} total bits`;
  dom.bitstreamPreviewBox.textContent = result.bitPreview
    ? result.bitPreview + (result.bitPreviewTruncated ? ' ... (truncated preview)' : '')
    : '(empty bitstream)';

  dom.hexModeLabel.textContent = `Mode byte: 0x0${result.mode}`;
  dom.hexPreviewBox.textContent = result.hexPreview || '(no bytes)';
}

// =========================================================================
// INSPECTION TABS
// =========================================================================

function initInspectionTabs() {
  dom.inspectTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.inspect;
      dom.inspectTabs.forEach((t) => {
        const active = t.dataset.inspect === target;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      dom.inspectPanels.forEach((panel) => {
        const active = panel.id === `inspect-${target}`;
        panel.hidden = !active;
        panel.classList.toggle('active', active);
      });
      if (target === 'tree' && state.lastCompressResult) {
        treeViewer.fitToViewport();
      }
    });
  });

  const refreshCodeTable = () => {
    if (!state.lastCompressResult) return;
    renderCodeTable(
      dom.codeTableBody,
      state.lastCompressResult.frequencies,
      dom.codeTableSearch.value,
      dom.codeTableSort.value
    );
  };

  dom.codeTableSearch.addEventListener('input', refreshCodeTable);
  dom.codeTableSort.addEventListener('change', refreshCodeTable);

  dom.treeZoomIn.addEventListener('click', () => treeViewer.setZoom(treeViewer.zoom + 0.2));
  dom.treeZoomOut.addEventListener('click', () => treeViewer.setZoom(treeViewer.zoom - 0.2));
  dom.treeZoomFit.addEventListener('click', () => treeViewer.fitToViewport());
  dom.treeZoomReset.addEventListener('click', () => treeViewer.setZoom(1));
}

// =========================================================================
// DECOMPRESSION WORKSPACE
// =========================================================================

function initDecompressionWorkspace() {
  wireDropzone(dom.decompressDropzone, dom.decompressFileInput, handleDecompressFileSelected);

  dom.decompressBrowseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.decompressFileInput.click();
  });

  dom.decompressLoadLastBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    loadLastCompressedIntoDecompress();
  });

  dom.decompressClearFileBtn.addEventListener('click', clearSelectedDecompressFile);
  dom.decompressSubmitBtn.addEventListener('click', handleDecompressSubmit);
  dom.decompressResetBtn.addEventListener('click', resetDecompressionWorkspace);

  dom.copyRestoredBtn.addEventListener('click', async () => {
    if (!state.lastDecompressResult) return;
    try {
      await navigator.clipboard.writeText(state.lastDecompressResult.restoredText || '');
      showToast('Restored text copied to clipboard.', 'success');
    } catch {
      showToast('Clipboard permission denied; use Download Restored File instead.', 'info');
    }
  });

  dom.downloadRestoredBtn.addEventListener('click', () => {
    if (!state.lastDecompressResult) return;
    triggerTextDownload(
      state.lastDecompressResult.restoredText || '',
      state.lastDecompressResult.restoredFilename
    );
    showToast(`Downloaded ${state.lastDecompressResult.restoredFilename}`, 'success');
  });
}

function handleDecompressFileSelected(file) {
  if (!file) return;
  if (file.size > MAX_UPLOAD_BYTES) {
    const msg = `File "${file.name}" exceeds the 16 MB limit.`;
    showBanner(dom.decompressFeedback, msg, 'error');
    showToast(msg, 'error');
    return;
  }

  state.selectedDecompressFile = file;
  state.selectedDecompressBytes = null;
  dom.decompressFileName.textContent = file.name;
  dom.decompressFileFlag.textContent = file.name.toLowerCase().endsWith('.huff') ? '.huff archive' : 'Binary file';
  dom.decompressFileSize.textContent = formatBytes(file.size);
  dom.decompressFileInfo.textContent = 'Ready to decode';
  dom.decompressFileCard.hidden = false;
  hideBanner(dom.decompressFeedback);
}

function loadLastCompressedIntoDecompress() {
  if (!state.lastCompressedBytes || !state.lastCompressResult) return;
  state.selectedDecompressFile = null;
  state.selectedDecompressBytes = state.lastCompressedBytes;

  const fname = state.lastCompressResult.compressedFilename;
  dom.decompressFileName.textContent = fname;
  dom.decompressFileFlag.textContent = `Flag ${state.lastCompressResult.mode}`;
  dom.decompressFileSize.textContent = formatBytes(state.lastCompressedBytes.length);
  dom.decompressFileInfo.textContent = 'Loaded from Compression Workspace';
  dom.decompressFileCard.hidden = false;
  hideBanner(dom.decompressFeedback);
  showToast(`Loaded "${fname}" into Decompress workspace.`, 'info');
}

function clearSelectedDecompressFile() {
  state.selectedDecompressFile = null;
  state.selectedDecompressBytes = null;
  dom.decompressFileInput.value = '';
  dom.decompressFileCard.hidden = true;
}

async function handleDecompressSubmit() {
  hideBanner(dom.decompressFeedback);

  let bytes;
  let filename;

  if (state.selectedDecompressFile) {
    bytes = new Uint8Array(await state.selectedDecompressFile.arrayBuffer());
    filename = state.selectedDecompressFile.name;
  } else if (state.selectedDecompressBytes) {
    bytes = state.selectedDecompressBytes;
    filename = dom.decompressFileName.textContent || 'archive.huff';
  } else {
    const msg = 'Please select or drop a .huff compressed file first.';
    showBanner(dom.decompressFeedback, msg, 'error');
    showToast(msg, 'error');
    return;
  }

  setButtonLoading(dom.decompressSubmitBtn, true);
  dom.decompressProgress.hidden = false;

  try {
    const result = await decompressPayload(bytes, filename);
    state.lastDecompressResult = result;
    renderDecompressionResults(result);

    analytics.addRecord({
      operation: 'decompress',
      filename: result.filename,
      mode: result.mode,
      originalSize: result.restoredSize,
      compressedSize: result.compressedSize,
      spaceSavedPercentage: result.spaceSavedPercentage,
      processingTimeMs: Number(result.processingTimeMs),
    });

    const msg = `Successfully decompressed "${result.filename}" (${result.totalCharacters.toLocaleString()} characters restored).`;
    showBanner(dom.decompressFeedback, msg, 'success');
    showToast(msg, 'success');
  } catch (err) {
    dom.decompressResults.hidden = true;
    showBanner(dom.decompressFeedback, err.message, 'error');
    showToast(err.message, 'error');
  } finally {
    setButtonLoading(dom.decompressSubmitBtn, false);
    dom.decompressProgress.hidden = true;
  }
}

function resetDecompressionWorkspace() {
  clearSelectedDecompressFile();
  hideBanner(dom.decompressFeedback);
  dom.decompressResults.hidden = true;
  state.lastDecompressResult = null;
}

function renderDecompressionResults(result) {
  dom.decompressResults.hidden = false;
  const isHuffman = result.mode === 1;
  dom.decompModeBadge.textContent = isHuffman ? 'Flag 1 · Huffman Mode' : 'Flag 0 · Stored Mode';
  dom.decompModeBadge.classList.toggle('stored', !isHuffman);

  dom.decompRestoredFilename.textContent = result.restoredFilename;
  dom.decompMetaLine.textContent = `${formatBytes(result.compressedSize)} compressed → ${formatBytes(result.restoredSize)} restored`;
  dom.decompArchiveSize.textContent = formatBytes(result.compressedSize);
  dom.decompHeaderMeta.textContent = `Header ${result.headerSize.toLocaleString()} B + Payload ${result.payloadSize.toLocaleString()} B`;
  dom.decompRestoredSize.textContent = formatBytes(result.restoredSize);
  dom.decompCharCount.textContent = `${result.totalCharacters.toLocaleString()} characters`;
  dom.decompUniqueChars.textContent = result.uniqueCharacters.toLocaleString();
  dom.decompTime.textContent = `${Number(result.processingTimeMs).toFixed(2)} ms`;

  const text = result.restoredText || '';
  const PREVIEW_LIMIT = 40000;
  if (text.length > PREVIEW_LIMIT) {
    dom.decompPreviewNote.textContent = `Showing first ${PREVIEW_LIMIT.toLocaleString()} of ${text.length.toLocaleString()} characters (download file for complete output)`;
    dom.decompOutputPreview.textContent = text.slice(0, PREVIEW_LIMIT) + '\n\n... [Preview truncated; download file for complete output]';
  } else {
    dom.decompPreviewNote.textContent = text.length === 0
      ? 'Restored empty 0-byte UTF-8 text'
      : `Showing full restored output (${text.length.toLocaleString()} characters)`;
    dom.decompOutputPreview.textContent = text;
  }
}

// =========================================================================
// ANALYTICS MODAL
// =========================================================================

function initAnalyticsModal() {
  dom.analyticsClearBtn.addEventListener('click', () => {
    dom.clearHistoryModal.showModal();
  });
  dom.modalCloseBtn.addEventListener('click', () => dom.clearHistoryModal.close());
  dom.modalCancelBtn.addEventListener('click', () => dom.clearHistoryModal.close());
  dom.modalConfirmClearBtn.addEventListener('click', () => {
    analytics.clearAll();
    dom.clearHistoryModal.close();
    showToast('Processing history cleared.', 'info');
  });
  dom.clearHistoryModal.addEventListener('click', (e) => {
    if (e.target === dom.clearHistoryModal) {
      dom.clearHistoryModal.close();
    }
  });
}

// =========================================================================
// SHARED UI HELPERS
// =========================================================================

function wireDropzone(zoneEl, inputEl, onFile) {
  zoneEl.addEventListener('click', () => inputEl.click());
  zoneEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputEl.click();
    }
  });

  inputEl.addEventListener('change', () => {
    if (inputEl.files && inputEl.files[0]) {
      onFile(inputEl.files[0]);
    }
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    zoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoneEl.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    zoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoneEl.classList.remove('drag-over');
    });
  });

  zoneEl.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      onFile(file);
    }
  });
}

function setButtonLoading(btn, loading) {
  btn.disabled = loading;
  btn.classList.toggle('is-loading', loading);
}

function showBanner(el, message, type) {
  el.hidden = false;
  el.className = `feedback-banner ${type}`;
  el.textContent = message;
}

function hideBanner(el) {
  el.hidden = true;
  el.textContent = '';
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  dom.toastRegion.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 220);
  }, 4200);
}

function animateNumber(el, target, formatter) {
  if (prefersReducedMotion() || !Number.isFinite(target)) {
    el.textContent = formatter(target);
    return;
  }
  const duration = 420;
  const start = performance.now();

  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = formatter(target * eased);
    if (t < 1) {
      requestAnimationFrame(tick);
    } else {
      el.textContent = formatter(target);
    }
  }
  requestAnimationFrame(tick);
}

init();
