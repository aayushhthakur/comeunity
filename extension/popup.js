// Nothing is read from the page until the student clicks "Send". There is no
// content script and no background worker, so capture can't happen on its own.
import { pageContentType, readArticle, readGoogleDoc, readSelection, readYouTube } from './extract.js';

const API = 'http://localhost:4100';
const LIBRARY = 'http://localhost:5173/library';
const LABEL = { youtube: 'Video', article: 'Article', pdf: 'PDF', doc: 'Document' };

const el = id => document.getElementById(id);
let tab;
let type;
let pasting = false;
// Set once the student chooses to send only their selection.
let excerpt = false;

function detectType(url) {
  if (/youtube\.com\/watch|youtu\.be\//.test(url)) return 'youtube';
  if (/docs\.google\.com\/document\/d\//.test(url)) return 'doc';
  if (/\.pdf($|[?#])/i.test(url)) return 'pdf';
  return 'article';
}

async function inject(options) {
  const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, ...options });
  return result?.result;
}

async function readPdf(url) {
  const pdfjs = await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('vendor/pdf.worker.min.mjs');
  const data = await fetch(url).then(r => r.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(content.items.map(item => item.str).join(' '));
  }
  return pages.join('\n\n').trim();
}

async function readPage() {
  if (type === 'youtube') return inject({ func: readYouTube, world: 'MAIN' });
  if (type === 'pdf') return readPdf(tab.url);
  if (type === 'doc') return inject({ func: readGoogleDoc });
  await inject({ files: ['vendor/Readability.js'] });
  return inject({ func: readArticle });
}

function showPasteBox(message) {
  pasting = true;
  el('status').textContent = message;
  el('paste').hidden = false;
  el('paste').focus();
}

// A selection is saved under a link that opens the page at that passage, so it is
// kept apart from the whole page and from other selections.
function passageUrl(text) {
  const opening = encodeURIComponent(text.split(/\s+/).slice(0, 6).join(' ')).replace(/-/g, '%2D');
  const page = tab.url.split(':~:')[0];
  return `${page}${page.includes('#') ? '' : '#'}:~:text=${opening}`;
}

// What the student sees while a long capture is tagged. Tagging is most of the wait,
// so it fills the bar up to 90%; the embedding and the write take the rest.
const STEP = {
  tagging: ({ done, total }) => [5 + 85 * (total ? done / total : 1), `Sorting it into topics: ${done} of ${total} parts done…`],
  embedding: () => [92, 'Preparing it for search…'],
  saving: () => [97, 'Saving…'],
};

function showProgress(step) {
  el('progress').hidden = false;
  if (!step) {
    // No value yet: the bar moves without claiming a share.
    el('bar').removeAttribute('value');
    return;
  }
  const [value, message] = STEP[step.stage](step);
  el('bar').value = value;
  el('status').textContent = message;
}

// The server sends one JSON line per step while it works, then the result.
async function send(text) {
  showProgress(null);
  el('status').textContent = 'Sending to ComeUnity…';
  try {
    const res = await fetch(`${API}/api/capture`, {
      method: 'POST',
      // Sends the ComeUnity session cookie, so the capture lands in the signed-in student's lake.
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ url: excerpt ? passageUrl(text) : tab.url, title: el('title').value.trim() || tab.title, type, text, excerpt }),
    }).catch(() => { throw new Error('ComeUnity is not running. Start it with npm run dev.'); });
    if (!(res.headers.get('content-type') ?? '').includes('application/x-ndjson')) {
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'The capture was not saved.');
      return body;
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (pending + value).split('\n');
      pending = lines.pop();
      for (const line of lines.filter(l => l.trim())) {
        const message = JSON.parse(line);
        if (message.error) throw new Error(message.error);
        if (message.result) return message.result;
        if (message.progress) showProgress(message.progress);
      }
    }
    throw new Error('The capture was not saved.');
  } finally {
    el('progress').hidden = true;
  }
}

function showSaved({ source, duplicate, skills, cards = [] }) {
  const name = id => skills.find(s => s.id === id)?.name ?? id;
  const top = source.tags.slice(0, 3).map(t => `${name(t.skillId)} ${t.relevance.toFixed(2)}`).join(', ');
  // The sprint board is hidden in the first version (features.practice in shared/src/config.ts).
  const practice = false;
  const moved = cards.filter(c => practice && c.moved).map(c => c.title);
  el('status').textContent = duplicate
    ? 'Already in your Library.'
    : `${source.aligned ? 'Aligned' : 'Not aligned to a skill yet'}${top ? `: ${top}` : ''}.${moved.length ? ` Ready to verify: ${moved.join(', ')}.` : ''}`;
  el('paste').hidden = true;
  el('open').hidden = false;
}

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  type = detectType(tab.url);
  // Shown so a reloaded extension can be told from the old one.
  el('version').textContent = `v${chrome.runtime.getManifest().version}`;
  el('meta').textContent = `${LABEL[type]} · ${new URL(tab.url).hostname}`;
  el('title').value = tab.title.replace(/ - (YouTube|Google Docs)$/, '');

  // Says whose lake this goes to. Nothing on the page is read for this.
  try {
    const res = await fetch(`${API}/api/auth/me`, { credentials: 'include' });
    const user = res.ok ? (await res.json()).user : null;
    el('who').textContent = user?.role === 'student'
      ? `Saving to ${user.name}'s personal lake`
      : 'Not signed in as a student: this goes to the demo student.';
  } catch {
    el('who').textContent = 'ComeUnity is not running. Start it with npm run dev.';
  }
})();

el('open').addEventListener('click', () => chrome.tabs.create({ url: LIBRARY }));

async function run(button, work) {
  button.disabled = true;
  try {
    await work();
  } catch (err) {
    el('status').textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

el('send').addEventListener('click', () => run(el('send'), async () => {
  excerpt = false;
  el('title').value = el('title').value.replace(/ \(selection\)$/, '');
  if (pasting) {
    showSaved(await send(el('paste').value));
    return;
  }

  el('status').textContent = 'Reading this page…';
  let text = null;
  try {
    if (type === 'article' && await inject({ func: pageContentType }) === 'application/pdf') type = 'pdf';
    text = await readPage();
  } catch {
    // A restricted page or a blocked PDF download. The paste box still works.
  }
  if (!text?.trim()) {
    const reason = type === 'youtube' ? 'No captions found for this video.' : 'Could not read this page.';
    showPasteBox(`${reason} Paste the text here, then click Send.`);
    return;
  }
  showSaved(await send(text));
}));

// Sends the highlighted text and nothing else. Different selections from one page
// are stored separately.
el('selection').addEventListener('click', () => run(el('selection'), async () => {
  let text = '';
  try {
    text = await inject({ func: readSelection });
  } catch {
    // A restricted page, or a PDF, where the selection can't be read.
  }
  if (!text) {
    el('status').textContent = 'Nothing is selected. Highlight some text on the page first.';
    return;
  }
  excerpt = true;
  if (!/\(selection\)$/.test(el('title').value)) el('title').value = `${el('title').value.trim()} (selection)`;
  showSaved(await send(text));
}));
