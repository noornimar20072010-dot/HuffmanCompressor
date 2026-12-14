/**
 * Visualization Module
 * Renders the Prefix Code Table, Top-20 Character Frequency Chart,
 * and interactive zoomable SVG Huffman Tree from Java HuffmanResult payloads.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export function renderCodeTable(tbody, frequencies, searchTerm = '', sortBy = 'freq-desc') {
  tbody.innerHTML = '';
  const query = searchTerm.trim().toLowerCase();

  let rows = [...(frequencies || [])];
  if (query) {
    rows = rows.filter(
      (item) =>
        item.displayChar.toLowerCase().includes(query) ||
        item.code.includes(query)
    );
  }

  rows.sort((a, b) => {
    if (sortBy === 'len-asc') {
      return a.codeLength - b.codeLength || b.count - a.count;
    }
    if (sortBy === 'char-asc') {
      return a.charCode - b.charCode;
    }
    return b.count - a.count || a.charCode - b.charCode;
  });

  if (rows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.textContent = query
      ? 'No symbols match your filter.'
      : 'No symbol table available for empty input.';
    td.style.textAlign = 'center';
    td.style.color = 'var(--text-muted)';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of rows) {
    const tr = document.createElement('tr');

    const tdChar = document.createElement('td');
    const charCode = document.createElement('code');
    charCode.textContent = item.displayChar;
    tdChar.appendChild(charCode);

    const tdFreq = document.createElement('td');
    tdFreq.textContent = item.count.toLocaleString();

    const tdPct = document.createElement('td');
    tdPct.textContent = `${Number(item.percentage).toFixed(2)}%`;

    const tdCode = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = 'code-badge';
    badge.textContent = item.code || '—';
    tdCode.appendChild(badge);

    const tdLen = document.createElement('td');
    tdLen.textContent = `${item.codeLength} ${item.codeLength === 1 ? 'bit' : 'bits'}`;

    tr.append(tdChar, tdFreq, tdPct, tdCode, tdLen);
    fragment.appendChild(tr);
  }
  tbody.appendChild(fragment);
}

export function renderFrequencyChart(container, frequencies) {
  container.innerHTML = '';
  if (!frequencies || frequencies.length === 0) {
    container.innerHTML = '<div class="tree-empty-note">No frequency data available for empty input.</div>';
    return;
  }

  const top = frequencies.slice(0, 20);
  const maxCount = Math.max(...top.map((item) => item.count), 1);

  const fragment = document.createDocumentFragment();
  for (const item of top) {
    const row = document.createElement('div');
    row.className = 'freq-row';

    const label = document.createElement('span');
    label.className = 'freq-char';
    label.title = item.displayChar;
    label.textContent = item.displayChar;

    const track = document.createElement('div');
    track.className = 'freq-bar-track';

    const fill = document.createElement('div');
    fill.className = 'freq-bar-fill';
    const pctWidth = Math.max(2, (item.count / maxCount) * 100);
    fill.style.width = `${pctWidth}%`;
    track.appendChild(fill);

    const val = document.createElement('span');
    val.className = 'freq-val';
    val.textContent = `${item.count.toLocaleString()} (${Number(item.percentage).toFixed(1)}%)`;

    row.append(label, track, val);
    fragment.appendChild(row);
  }
  container.appendChild(fragment);
}

export class HuffmanTreeViewer {
  constructor(container, viewport, readoutEl) {
    this.container = container;
    this.viewport = viewport;
    this.readoutEl = readoutEl;
    this.zoom = 1;
    this.baseWidth = 640;
    this.baseHeight = 360;
    this.svg = null;
  }

  render(treeRoot, truncated = false, nodeCount = 0) {
    this.container.innerHTML = '';
    this.svg = null;

    if (truncated) {
      this.container.innerHTML = `<div class="tree-empty-note">Huffman tree has ${nodeCount.toLocaleString()} nodes. Large-tree SVG rendering is skipped for browser responsiveness; inspect full codes in the Prefix Code Table tab.</div>`;
      return;
    }

    if (!treeRoot) {
      this.container.innerHTML = '<div class="tree-empty-note">Empty input has no Huffman tree.</div>';
      return;
    }

    const layout = computeTreeLayout(treeRoot);
    this.baseWidth = layout.width;
    this.baseHeight = layout.height;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Huffman binary tree diagram');

    // Draw edges first so nodes sit cleanly on top
    for (const edge of layout.edges) {
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', edge.x1);
      line.setAttribute('y1', edge.y1);
      line.setAttribute('x2', edge.x2);
      line.setAttribute('y2', edge.y2);
      line.setAttribute('stroke', 'var(--tree-edge)');
      line.setAttribute('stroke-width', '2');
      svg.appendChild(line);

      const mx = (edge.x1 + edge.x2) / 2 + (edge.bit === '0' ? -10 : 10);
      const my = (edge.y1 + edge.y2) / 2 - 4;
      const bitText = document.createElementNS(SVG_NS, 'text');
      bitText.setAttribute('x', mx);
      bitText.setAttribute('y', my);
      bitText.setAttribute('text-anchor', 'middle');
      bitText.setAttribute('font-family', 'var(--font-mono)');
      bitText.setAttribute('font-size', '11');
      bitText.setAttribute('font-weight', '700');
      bitText.setAttribute('fill', edge.bit === '0' ? '#8b5cf6' : '#06b6d4');
      bitText.textContent = edge.bit;
      svg.appendChild(bitText);
    }

    // Draw nodes
    for (const node of layout.nodes) {
      const g = document.createElementNS(SVG_NS, 'g');
      const title = document.createElementNS(SVG_NS, 'title');
      title.textContent = node.isLeaf
        ? `Leaf ${node.displayChar} · Frequency: ${node.freq}`
        : `Internal Node · Combined Frequency: ${node.freq}`;
      g.appendChild(title);

      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', node.x);
      circle.setAttribute('cy', node.y);
      circle.setAttribute('r', node.isLeaf ? 22 : 19);
      circle.setAttribute('fill', node.isLeaf ? 'var(--tree-leaf-bg)' : 'var(--tree-internal-bg)');
      circle.setAttribute('stroke', node.isLeaf ? 'var(--tree-leaf-stroke)' : 'var(--tree-internal-stroke)');
      circle.setAttribute('stroke-width', '2.2');
      g.appendChild(circle);

      if (node.isLeaf) {
        const label = document.createElementNS(SVG_NS, 'text');
        label.setAttribute('x', node.x);
        label.setAttribute('y', node.y - 2);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('font-family', 'var(--font-mono)');
        label.setAttribute('font-size', '10');
        label.setAttribute('font-weight', '700');
        label.setAttribute('fill', 'var(--tree-text)');
        label.textContent = compactLeafLabel(node.displayChar);

        const freq = document.createElementNS(SVG_NS, 'text');
        freq.setAttribute('x', node.x);
        freq.setAttribute('y', node.y + 11);
        freq.setAttribute('text-anchor', 'middle');
        freq.setAttribute('font-family', 'var(--font-mono)');
        freq.setAttribute('font-size', '9');
        freq.setAttribute('fill', 'var(--text-muted)');
        freq.textContent = node.freq;

        g.append(label, freq);
      } else {
        const freq = document.createElementNS(SVG_NS, 'text');
        freq.setAttribute('x', node.x);
        freq.setAttribute('y', node.y + 4);
        freq.setAttribute('text-anchor', 'middle');
        freq.setAttribute('font-family', 'var(--font-mono)');
        freq.setAttribute('font-size', '11');
        freq.setAttribute('font-weight', '700');
        freq.setAttribute('fill', 'var(--tree-text)');
        freq.textContent = node.freq;
        g.appendChild(freq);
      }

      svg.appendChild(g);
    }

    this.svg = svg;
    this.container.appendChild(svg);
    this.fitToViewport();
  }

  setZoom(nextZoom) {
    this.zoom = Math.min(2.6, Math.max(0.25, nextZoom));
    if (this.svg) {
      this.svg.setAttribute('width', Math.round(this.baseWidth * this.zoom));
      this.svg.setAttribute('height', Math.round(this.baseHeight * this.zoom));
    }
    if (this.readoutEl) {
      this.readoutEl.textContent = `${Math.round(this.zoom * 100)}%`;
    }
  }

  fitToViewport() {
    if (!this.viewport) {
      this.setZoom(1);
      return;
    }
    const availW = Math.max(320, this.viewport.clientWidth - 28);
    const scale = Math.min(1, availW / this.baseWidth);
    this.setZoom(scale);
  }
}

function compactLeafLabel(displayChar) {
  if (!displayChar) return '?';
  if (displayChar.includes('space')) return "' '";
  if (displayChar.includes('newline')) return '\\n';
  if (displayChar.includes('carriage')) return '\\r';
  if (displayChar.includes('tab')) return '\\t';
  return displayChar.length > 5 ? `${displayChar.slice(0, 4)}…` : displayChar;
}

function computeTreeLayout(root) {
  const leafSpacing = 58;
  const levelGap = 76;
  const padX = 44;
  const padY = 44;

  let nextLeafX = padX;
  const nodes = [];
  const edges = [];

  function assignPositions(node, depth) {
    const y = padY + depth * levelGap;
    if (!node.left && !node.right) {
      const x = nextLeafX;
      nextLeafX += leafSpacing;
      const positioned = { ...node, x, y };
      nodes.push(positioned);
      return positioned;
    }

    const leftPos = node.left ? assignPositions(node.left, depth + 1) : null;
    const rightPos = node.right ? assignPositions(node.right, depth + 1) : null;

    let x;
    if (leftPos && rightPos) {
      x = (leftPos.x + rightPos.x) / 2;
    } else if (leftPos) {
      x = leftPos.x;
    } else {
      x = rightPos.x;
    }

    const positioned = { ...node, x, y };
    nodes.push(positioned);

    if (leftPos) {
      edges.push({ x1: x, y1: y, x2: leftPos.x, y2: leftPos.y, bit: '0' });
    }
    if (rightPos) {
      edges.push({ x1: x, y1: y, x2: rightPos.x, y2: rightPos.y, bit: '1' });
    }

    return positioned;
  }

  assignPositions(root, 0);

  const maxX = Math.max(...nodes.map((n) => n.x), 300) + padX;
  const maxY = Math.max(...nodes.map((n) => n.y), 200) + padY;
  return { nodes, edges, width: maxX, height: maxY };
}
