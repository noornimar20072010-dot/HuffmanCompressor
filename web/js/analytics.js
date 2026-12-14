import { formatBytes, formatBytesShort } from './api.js';

const STORAGE_KEY = 'huffman_studio_history_v1';
const SVG_NS = 'http://www.w3.org/2000/svg';

export class AnalyticsManager {
  constructor(elements) {
    this.el = elements;
    this.records = loadRecords();
  }

  addRecord(record) {
    this.records.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...record,
    });
    if (this.records.length > 50) {
      this.records = this.records.slice(0, 50);
    }
    saveRecords(this.records);
    this.render();
  }

  clearAll() {
    this.records = [];
    saveRecords(this.records);
    this.render();
  }

  render() {
    const hasRecords = this.records.length > 0;
    this.el.emptyState.hidden = hasRecords;
    this.el.content.hidden = !hasRecords;
    this.el.clearBtn.hidden = !hasRecords;

    if (!hasRecords) {
      return;
    }

    const compRuns = this.records.filter((r) => r.operation === 'compress');
    const decompRuns = this.records.filter((r) => r.operation === 'decompress');

    const totalOrig = compRuns.reduce((sum, r) => sum + (r.originalSize || 0), 0);
    const totalComp = compRuns.reduce((sum, r) => sum + (r.compressedSize || 0), 0);
    const netSavedBytes = totalOrig - totalComp;

    const avgSavedPct = compRuns.length > 0
      ? compRuns.reduce((sum, r) => sum + (r.spaceSavedPercentage || 0), 0) / compRuns.length
      : 0;
    const bestRun = compRuns.reduce(
      (best, r) => (!best || r.spaceSavedPercentage > best.spaceSavedPercentage ? r : best),
      null
    );

    this.el.totalRuns.textContent = this.records.length.toLocaleString();
    this.el.opsBreakdown.textContent = `${compRuns.length} compress · ${decompRuns.length} decompress`;
    this.el.totalOrig.textContent = formatBytesShort(totalOrig);
    this.el.totalComp.textContent = formatBytesShort(totalComp);
    this.el.netSaved.textContent = netSavedBytes >= 0
      ? `${formatBytesShort(netSavedBytes)} saved overall`
      : `${formatBytesShort(Math.abs(netSavedBytes))} overhead (tiny inputs)`;
    this.el.avgSaved.textContent = `${avgSavedPct.toFixed(2)}%`;
    this.el.bestSaved.textContent = bestRun
      ? `Best: ${bestRun.spaceSavedPercentage.toFixed(2)}% (${bestRun.filename})`
      : 'Best: —';
    this.el.historyCount.textContent = `${this.records.length} ${this.records.length === 1 ? 'record' : 'records'}`;

    this.renderSizeComparisonChart(compRuns.slice(0, 8).reverse());
    this.renderSavingsChart(compRuns.slice(0, 8).reverse());
    this.renderHistoryTable();
  }

  renderSizeComparisonChart(runs) {
    const container = this.el.sizeChart;
    container.innerHTML = '';

    if (runs.length === 0) {
      container.innerHTML = '<div class="tree-empty-note">Run at least one compression to plot Original vs. Compressed sizes.</div>';
      return;
    }

    const width = 480;
    const height = 220;
    const pad = { top: 20, right: 16, bottom: 38, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(...runs.flatMap((r) => [r.originalSize, r.compressedSize]), 1);

    const svg = createSvg(width, height, 'Original versus compressed file sizes chart');
    const groupW = plotW / runs.length;
    const barW = Math.min(22, Math.max(8, (groupW - 14) / 2));

    // Horizontal grid lines
    for (let i = 0; i <= 3; i++) {
      const y = pad.top + (plotH * i) / 3;
      const val = Math.round(maxVal * (1 - i / 3));
      svg.appendChild(svgEl('line', {
        x1: pad.left, y1: y, x2: width - pad.right, y2: y,
        stroke: 'var(--border-subtle)', 'stroke-dasharray': '3 3',
      }));
      const lbl = svgEl('text', {
        x: pad.left - 8, y: y + 4, 'text-anchor': 'end',
        'font-size': '10', 'font-family': 'var(--font-mono)', fill: 'var(--text-faint)',
      });
      lbl.textContent = formatBytesShort(val);
      svg.appendChild(lbl);
    }

    runs.forEach((run, idx) => {
      const cx = pad.left + idx * groupW + groupW / 2;
      const origH = Math.max(2, (run.originalSize / maxVal) * plotH);
      const compH = Math.max(2, (run.compressedSize / maxVal) * plotH);

      const origRect = svgEl('rect', {
        x: cx - barW - 2,
        y: pad.top + plotH - origH,
        width: barW,
        height: origH,
        rx: 4,
        fill: '#64748b',
      });
      origRect.appendChild(svgTitle(`${run.filename}: Original ${formatBytes(run.originalSize)}`));

      const compRect = svgEl('rect', {
        x: cx + 2,
        y: pad.top + plotH - compH,
        width: barW,
        height: compH,
        rx: 4,
        fill: '#06b6d4',
      });
      compRect.appendChild(svgTitle(`${run.filename}: Compressed ${formatBytes(run.compressedSize)}`));

      const xLbl = svgEl('text', {
        x: cx,
        y: height - 12,
        'text-anchor': 'middle',
        'font-size': '10',
        'font-family': 'var(--font-mono)',
        fill: 'var(--text-muted)',
      });
      xLbl.textContent = shortenName(run.filename, 10);

      svg.append(origRect, compRect, xLbl);
    });

    container.appendChild(svg);
  }

  renderSavingsChart(runs) {
    const container = this.el.savingsChart;
    container.innerHTML = '';

    if (runs.length === 0) {
      container.innerHTML = '<div class="tree-empty-note">Run at least one compression to plot Space Saved %.</div>';
      return;
    }

    const width = 480;
    const height = 220;
    const pad = { top: 24, right: 16, bottom: 38, left: 46 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const svg = createSvg(width, height, 'Space saved percentage chart');
    const defs = svgEl('defs');
    const grad = svgEl('linearGradient', { id: 'anBarGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#8b5cf6' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#06b6d4' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    const maxPct = Math.max(60, ...runs.map((r) => Math.max(0, r.spaceSavedPercentage)));
    const groupW = plotW / runs.length;
    const barW = Math.min(34, Math.max(12, groupW - 18));

    [0, 50, 100].forEach((ratio) => {
      const y = pad.top + plotH * (1 - ratio / 100);
      const pctVal = Math.round((maxPct * ratio) / 100);
      svg.appendChild(svgEl('line', {
        x1: pad.left, y1: y, x2: width - pad.right, y2: y,
        stroke: 'var(--border-subtle)', 'stroke-dasharray': '3 3',
      }));
      const lbl = svgEl('text', {
        x: pad.left - 8, y: y + 4, 'text-anchor': 'end',
        'font-size': '10', 'font-family': 'var(--font-mono)', fill: 'var(--text-faint)',
      });
      lbl.textContent = `${pctVal}%`;
      svg.appendChild(lbl);
    });

    runs.forEach((run, idx) => {
      const cx = pad.left + idx * groupW + groupW / 2;
      const pct = Math.max(0, run.spaceSavedPercentage);
      const barH = Math.max(3, (pct / maxPct) * plotH);
      const barY = pad.top + plotH - barH;

      const rect = svgEl('rect', {
        x: cx - barW / 2,
        y: barY,
        width: barW,
        height: barH,
        rx: 5,
        fill: run.spaceSavedPercentage >= 0 ? 'url(#anBarGrad)' : '#f59e0b',
      });
      rect.appendChild(svgTitle(`${run.filename}: ${run.spaceSavedPercentage.toFixed(2)}% saved`));

      const topTxt = svgEl('text', {
        x: cx,
        y: Math.max(12, barY - 6),
        'text-anchor': 'middle',
        'font-size': '10',
        'font-family': 'var(--font-mono)',
        fill: 'var(--text-secondary)',
      });
      topTxt.textContent = `${run.spaceSavedPercentage.toFixed(1)}%`;

      const xLbl = svgEl('text', {
        x: cx,
        y: height - 12,
        'text-anchor': 'middle',
        'font-size': '10',
        'font-family': 'var(--font-mono)',
        fill: 'var(--text-muted)',
      });
      xLbl.textContent = shortenName(run.filename, 10);

      svg.append(rect, topTxt, xLbl);
    });

    container.appendChild(svg);
  }

  renderHistoryTable() {
    const tbody = this.el.historyBody;
    tbody.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (const run of this.records) {
      const tr = document.createElement('tr');

      const tdTime = document.createElement('td');
      tdTime.textContent = new Date(run.timestamp).toLocaleTimeString([], {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });

      const tdOp = document.createElement('td');
      const opBadge = document.createElement('span');
      opBadge.className = 'code-badge';
      opBadge.textContent = run.operation === 'compress' ? 'Compress' : 'Decompress';
      tdOp.appendChild(opBadge);

      const tdFile = document.createElement('td');
      tdFile.textContent = run.filename;

      const tdMode = document.createElement('td');
      tdMode.textContent = run.mode === 1 ? 'Flag 1 (Huffman)' : 'Flag 0 (Stored)';

      const tdOrig = document.createElement('td');
      tdOrig.textContent = formatBytesShort(run.originalSize);

      const tdComp = document.createElement('td');
      tdComp.textContent = formatBytesShort(run.compressedSize);

      const tdSaved = document.createElement('td');
      tdSaved.textContent = run.operation === 'compress'
        ? `${run.spaceSavedPercentage.toFixed(2)}%`
        : 'Restored';

      const tdDur = document.createElement('td');
      tdDur.textContent = `${Number(run.processingTimeMs).toFixed(2)} ms`;

      tr.append(tdTime, tdOp, tdFile, tdMode, tdOrig, tdComp, tdSaved, tdDur);
      fragment.appendChild(tr);
    }

    tbody.appendChild(fragment);
  }
}

function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function shortenName(name, maxLen) {
  if (!name || name.length <= maxLen) return name || '';
  return `${name.slice(0, maxLen - 1)}…`;
}

function createSvg(width, height, label) {
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': label,
  });
  svg.style.width = '100%';
  svg.style.height = 'auto';
  return svg;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function svgTitle(text) {
  const t = document.createElementNS(SVG_NS, 'title');
  t.textContent = text;
  return t;
}
