import { analyzeText } from './api.js';
import { HuffmanTreeViewer } from './visualizer.js';

const STEPS = [
  {
    title: 'Frequency Calculation',
    desc: 'Scan the input text once in O(n) time and count how many times each character appears. Frequent symbols earn the right to shorter binary codes.',
    complexity: 'Time: O(n) · FrequencyCounter.countFrequencies(text)',
  },
  {
    title: 'Building the Huffman Tree',
    desc: 'Place every character into a min-priority queue (min-heap) ordered by frequency. Repeatedly pop the two lowest-frequency nodes, merge them into a parent node with their combined frequency, and push the parent back until one root remains.',
    complexity: 'Time: O(k log k) for k unique characters · HuffmanTree.buildTree()',
  },
  {
    title: 'Assigning Binary Codes',
    desc: 'Traverse from the root to every leaf: taking a left branch appends "0" and taking a right branch appends "1". No code is ever a prefix of another code (prefix-free property).',
    complexity: 'Time: O(k) · CodeGenerator.generateCodes(tree)',
  },
  {
    title: 'Encoding the Original Data',
    desc: 'Replace each character in the original string with its variable-length binary prefix code and pack consecutive bits into 8-bit bytes. Compare total size (header + payload) against raw UTF-8 to choose Flag 1 (Huffman) or Flag 0 (Stored).',
    complexity: 'Time: O(n) · Compressor.compress(text, codeMap)',
  },
  {
    title: 'Decoding and Reconstruction',
    desc: 'Rebuild the identical Huffman tree from the varint frequency header, then walk the tree bit-by-bit from the root: 0 goes left, 1 goes right. Every time a leaf is reached, emit its character and reset to the root.',
    complexity: 'Time: O(n) · Decompressor.decompressOrThrow(fileData)',
  },
];

export class TutorialController {
  constructor(elements, notifyError) {
    this.el = elements;
    this.notifyError = notifyError;
    this.currentStep = 0;
    this.currentText = 'ABRACADABRA';
    this.analysis = null;
    this.autoTimer = null;
  }

  init() {
    this.el.stepPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        this.stopAutoPlay();
        this.setStep(Number(pill.dataset.step));
      });
    });

    this.el.prevBtn.addEventListener('click', () => {
      this.stopAutoPlay();
      this.setStep(Math.max(0, this.currentStep - 1));
    });

    this.el.nextBtn.addEventListener('click', () => {
      this.stopAutoPlay();
      this.setStep(Math.min(STEPS.length - 1, this.currentStep + 1));
    });

    this.el.playBtn.addEventListener('click', () => {
      if (this.autoTimer) {
        this.stopAutoPlay();
      } else {
        this.startAutoPlay();
      }
    });

    this.el.analyzeBtn.addEventListener('click', () => {
      this.loadText(this.el.textInput.value);
    });

    this.el.textInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.loadText(this.el.textInput.value);
      }
    });

    this.el.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset;
        this.el.textInput.value = preset;
        this.el.presetBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this.loadText(preset);
      });
    });

    this.loadText(this.currentText);
  }

  async loadText(rawText) {
    const cleaned = (rawText || '').trim() || 'ABRACADABRA';
    this.el.textInput.value = cleaned;
    this.currentText = cleaned;

    try {
      this.analysis = await analyzeText(cleaned);
      this.renderStep();
    } catch (err) {
      this.notifyError(err.message);
    }
  }

  setStep(stepIndex) {
    this.currentStep = stepIndex;
    this.el.stepPills.forEach((pill, i) => {
      const active = i === stepIndex;
      pill.classList.toggle('active', active);
      pill.setAttribute('aria-selected', String(active));
    });
    this.renderStep();
  }

  startAutoPlay() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.setStep((this.currentStep + 1) % STEPS.length);
      return;
    }
    this.el.playBtn.textContent = 'Pause';
    this.autoTimer = setInterval(() => {
      const next = (this.currentStep + 1) % STEPS.length;
      this.setStep(next);
    }, 2800);
  }

  stopAutoPlay() {
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    this.el.playBtn.textContent = 'Auto-Play';
  }

  renderStep() {
    const info = STEPS[this.currentStep];
    this.el.stepBadge.textContent = `Step ${this.currentStep + 1} of ${STEPS.length}`;
    this.el.stepTitle.textContent = info.title;
    this.el.stepDesc.textContent = info.desc;
    this.el.complexityBox.textContent = info.complexity;

    this.el.prevBtn.disabled = this.currentStep === 0;
    this.el.nextBtn.disabled = this.currentStep === STEPS.length - 1;

    const stage = this.el.visualStage;
    stage.innerHTML = '';

    if (!this.analysis) {
      stage.innerHTML = '<div class="tree-empty-note">Loading live analysis from Java engine...</div>';
      return;
    }

    if (this.currentStep === 0) {
      this.renderFrequencyStep(stage);
    } else if (this.currentStep === 1) {
      this.renderBuildTreeStep(stage);
    } else if (this.currentStep === 2) {
      this.renderAssignCodesStep(stage);
    } else if (this.currentStep === 3) {
      this.renderEncodeStep(stage);
    } else {
      this.renderDecodeStep(stage);
    }
  }

  renderFrequencyStep(stage) {
    const caption = document.createElement('div');
    caption.className = 'panel-caption';
    caption.textContent = `Input "${this.currentText}" (${this.analysis.totalCharacters} characters, ${this.analysis.uniqueCharacters} unique):`;

    const grid = document.createElement('div');
    grid.className = 'tut-chip-grid';

    for (const item of this.analysis.frequencies) {
      const card = document.createElement('div');
      card.className = 'tut-freq-card';
      card.innerHTML = `<span class="glyph">${escapeHtml(item.displayChar)}</span><span class="cnt">${item.count} &times; (${item.percentage}%)</span>`;
      grid.appendChild(card);
    }

    stage.append(caption, grid);
  }

  renderBuildTreeStep(stage) {
    const caption = document.createElement('div');
    caption.className = 'panel-caption';
    caption.textContent = 'Min-heap bottom-up merge sequence (lowest two frequencies combine at each step):';

    const list = document.createElement('div');
    list.className = 'tut-merge-list';

    const merges = collectMergeOrder(this.analysis.tree);
    if (merges.length === 0) {
      list.innerHTML = '<div class="tut-merge-step">Single unique character wrapped under a root node (left branch = 0).</div>';
    } else {
      merges.forEach((m, idx) => {
        const row = document.createElement('div');
        row.className = `tut-merge-step${idx === merges.length - 1 ? ' highlight' : ''}`;
        row.innerHTML = `<span>Merge #${idx + 1}: <strong>${escapeHtml(m.left)}</strong> + <strong>${escapeHtml(m.right)}</strong></span><span>&rarr; Parent (${m.sum})</span>`;
        list.appendChild(row);
      });
    }

    stage.append(caption, list);
  }

  renderAssignCodesStep(stage) {
    const caption = document.createElement('div');
    caption.className = 'panel-caption';
    caption.textContent = 'Live Huffman Tree built by Java (0 = Left branch, 1 = Right branch):';

    const treeWrap = document.createElement('div');
    treeWrap.style.width = '100%';
    treeWrap.style.overflow = 'auto';
    stage.append(caption, treeWrap);

    const viewer = new HuffmanTreeViewer(treeWrap, stage, null);
    viewer.render(this.analysis.tree, this.analysis.treeTruncated, this.analysis.treeNodeCount);
  }

  renderEncodeStep(stage) {
    const codeByChar = new Map(this.analysis.frequencies.map((f) => [f.rawChar, f.code]));
    const rawBits = this.analysis.originalSize * 8;
    const huffBits = this.analysis.totalEncodedBits;

    const summary = document.createElement('div');
    summary.className = 'panel-caption';
    summary.innerHTML = `Fixed 8-bit UTF-8: <strong>${rawBits} bits</strong> &rarr; Huffman Payload: <strong>${huffBits} bits</strong> (${rawBits > 0 ? ((1 - huffBits / rawBits) * 100).toFixed(1) : '0.0'}% bitstream reduction)`;

    const row = document.createElement('div');
    row.className = 'tut-encode-row';

    for (const ch of [...this.currentText].slice(0, 32)) {
      const cell = document.createElement('div');
      cell.className = 'tut-encode-cell';
      const display = ch === ' ' ? '␠' : ch;
      cell.innerHTML = `<span class="c">${escapeHtml(display)}</span><span class="b">${escapeHtml(codeByChar.get(ch) || '')}</span>`;
      row.appendChild(cell);
    }

    const fullBits = document.createElement('pre');
    fullBits.className = 'mono-preview';
    fullBits.style.padding = '10px';
    fullBits.style.borderRadius = '8px';
    fullBits.style.background = 'var(--bg-subtle)';
    fullBits.textContent = `Packed Bitstream (${huffBits} bits):\n${this.analysis.bitPreview}`;

    stage.append(summary, row, fullBits);
  }

  renderDecodeStep(stage) {
    const codeByChar = new Map(this.analysis.frequencies.map((f) => [f.rawChar, f.code]));
    const caption = document.createElement('div');
    caption.className = 'panel-caption';
    caption.textContent = 'Prefix-free decoding walks the tree from root to leaf for each bit with zero ambiguity:';

    const trace = document.createElement('div');
    trace.className = 'tut-merge-list';

    const chars = [...this.currentText].slice(0, 6);
    chars.forEach((ch, idx) => {
      const code = codeByChar.get(ch) || '0';
      const path = [...code].map((b) => (b === '0' ? 'Left(0)' : 'Right(1)')).join(' → ');
      const row = document.createElement('div');
      row.className = 'tut-merge-step';
      const display = ch === ' ' ? "' ' (space)" : `'${ch}'`;
      row.innerHTML = `<span>Bits <code>${escapeHtml(code)}</code> &rarr; ${escapeHtml(path)}</span><span>Emit <strong>${escapeHtml(display)}</strong> (#${idx + 1})</span>`;
      trace.appendChild(row);
    });

    const footer = document.createElement('div');
    footer.className = 'tut-merge-step highlight';
    footer.innerHTML = `<span>Reconstructed Output</span><strong>"${escapeHtml(this.currentText)}" (100% lossless)</strong>`;
    trace.appendChild(footer);

    stage.append(caption, trace);
  }
}

function collectMergeOrder(root) {
  if (!root || (!root.left && !root.right)) return [];
  const merges = [];

  function describe(node) {
    if (!node) return '';
    if (!node.left && !node.right) {
      return `${node.displayChar}(${node.freq})`;
    }
    return `Node(${node.freq})`;
  }

  function postOrder(node) {
    if (!node || (!node.left && !node.right)) return;
    postOrder(node.left);
    postOrder(node.right);
    if (node.left && node.right) {
      merges.push({
        left: describe(node.left),
        right: describe(node.right),
        sum: node.freq,
      });
    }
  }

  postOrder(root);
  return merges;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
