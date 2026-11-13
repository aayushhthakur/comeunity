import path from 'node:path';
import { config } from '@comeunity/shared';
import { readImage, visionConfigured } from '../llm';
import type { CaptureType } from './personal';

// A file that can't be turned into text. The message is shown to whoever uploaded it.
export class UploadError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Reads the text in a picture of a page. The live one is NVIDIA's image-reading model.
export type ImageReader = (image: Buffer, mime: string) => Promise<string>;
interface Picture { at: number; mime: string; load: () => Promise<Buffer> }

export interface ExtractedFile {
  title: string;
  type: CaptureType;
  text: string;
  // Page images and slide pictures the model read, and those it did not get to.
  imagesRead: number;
  imagesSkipped: number;
}

const tidy = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
const startsWith = (data: Buffer, magic: string) => data.subarray(0, magic.length).toString('latin1') === magic;

// Sends pictures to the reader a few at a time. Each is loaded only when its turn comes,
// and one that fails is skipped: the rest of the file is still worth keeping.
async function readPictures(pictures: Picture[], read: ImageReader | null) {
  const texts = new Map<number, string[]>();
  const todo = read ? pictures.slice(0, config.upload.visionMaxImages) : [];
  let done = 0;
  for (let i = 0; i < todo.length; i += config.upload.visionParallel) {
    const batch = todo.slice(i, i + config.upload.visionParallel);
    // Loading is one at a time (a PDF renders one page at a time); reading is not.
    const images: Buffer[] = [];
    for (const p of batch) images.push(await p.load());
    const found = await Promise.all(images.map((image, k) => read!(image, batch[k].mime).then(tidy).catch(() => '')));
    found.forEach((text, k) => {
      if (!text) return;
      done++;
      texts.set(batch[k].at, [...(texts.get(batch[k].at) ?? []), text]);
    });
  }
  return { texts, imagesRead: done, imagesSkipped: pictures.length - done };
}

async function readPdf(data: Buffer, read: ImageReader | null) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    const pictures: Picture[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
      // A page with no text of its own is a picture of a page: render it for the reader.
      if (tidy(pages[n - 1]).length >= config.upload.pageMinChars) continue;
      pictures.push({
        at: n - 1,
        mime: 'image/png',
        load: async () => {
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: config.upload.visionPagePixels / Math.max(base.width, base.height) });
          const { canvas, context } = (pdf as any).canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          return canvas.toBuffer('image/png') as Buffer;
        },
      });
    }
    const seen = await readPictures(pictures, read);
    seen.texts.forEach((found, at) => { pages[at] = found.join('\n'); });
    return { text: pages.join('\n\n'), imagesRead: seen.imagesRead, imagesSkipped: seen.imagesSkipped };
  } finally {
    await task.destroy();
  }
}

async function readDocx(data: Buffer) {
  const mammoth = await import('mammoth');
  return (await mammoth.extractRawText({ buffer: data })).value;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (text: string) => text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) =>
  code[0] !== '#' ? ENTITIES[code.toLowerCase()] ?? whole
    : String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)));

// The text of one slide or notes page: one line per paragraph. Slide-number fields are not content.
const slideText = (xml: string) => [...xml.replace(/<a:fld\b[\s\S]*?<\/a:fld>/g, '').matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)]
  .map(p => unescape([...p[0].replace(/<a:br\s*\/>/g, '<a:t> </a:t>').matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map(t => t[1]).join('')).trim())
  .filter(Boolean)
  .join('\n');

// What a part of the file points at: the relationship id, its kind and the path inside the zip.
function relations(xml: string | undefined, from: string) {
  return [...(xml ?? '').matchAll(/<Relationship\b[^>]*>/g)].map(tag => {
    const attr = (name: string) => tag[0].match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
    return { id: attr('Id'), kind: attr('Type').split('/').pop() ?? '', target: path.posix.join(path.posix.dirname(from), unescape(attr('Target'))) };
  });
}

const PICTURE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

// A .pptx is a zip of XML: one file per slide, its speaker notes and its pictures.
async function readPptx(data: Buffer, read: ImageReader | null) {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(data);
  const xml = (name: string) => zip.file(name)?.async('string');
  const rels = async (name: string) => relations(await xml(`${path.posix.dirname(name)}/_rels/${path.posix.basename(name)}.rels`), name);

  // The order slides are shown in is the presentation's list, not the file names.
  const deck = 'ppt/presentation.xml';
  const targets = new Map((await rels(deck)).map(r => [r.id, r.target]));
  let slides = [...((await xml(deck)) ?? '').matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)]
    .map(m => targets.get(m[1])).filter((name): name is string => Boolean(name && zip.file(name)));
  if (!slides.length) {
    const number = (name: string) => Number(name.match(/(\d+)\.xml$/)![1]);
    slides = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => number(a) - number(b));
  }
  if (!slides.length) throw new Error('no slides');
  slides = slides.slice(0, config.upload.maxSlides);

  const parts: string[] = [];
  const pictures: Picture[] = [];
  const used = new Set<string>();
  for (const [at, name] of slides.entries()) {
    const links = await rels(name);
    const notes = links.find(r => r.kind === 'notesSlide');
    const noteText = notes ? slideText((await xml(notes.target)) ?? '') : '';
    parts.push([slideText((await xml(name)) ?? ''), noteText && `Speaker notes: ${noteText}`].filter(Boolean).join('\n'));
    for (const link of links) {
      const mime = PICTURE_MIME[link.target.split('.').pop()!.toLowerCase()];
      const file = zip.file(link.target);
      // A picture repeated across slides (a logo, a background) is read once.
      if (link.kind !== 'image' || !mime || !file || used.has(link.target)) continue;
      used.add(link.target);
      const image = await file.async('nodebuffer');
      if (image.length >= config.upload.pictureMinBytes) pictures.push({ at, mime, load: async () => image });
    }
  }
  const seen = await readPictures(pictures, read);
  seen.texts.forEach((found, at) => { parts[at] = [parts[at], ...found.map(text => `Picture on the slide: ${text}`)].filter(Boolean).join('\n'); });
  return { text: parts.filter(Boolean).join('\n\n'), imagesRead: seen.imagesRead, imagesSkipped: seen.imagesSkipped };
}

const HINTS: Record<string, string> = {
  doc: ' Save an old .doc file as .docx or PDF first.',
  ppt: ' Save an old .ppt file as .pptx or PDF first.',
  key: ' Export a Keynote file as .pptx or PDF first.',
};

// Text from an uploaded file, read on the server and never run. The file itself is not kept.
// Pages and slide pictures that carry no text of their own go to `read`, when there is one.
export async function extractFile(name: string, data: Buffer, read: ImageReader | null = visionConfigured() ? readImage : null): Promise<ExtractedFile> {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const allowed = config.upload.extensions as readonly string[];
  if (!allowed.includes(ext)) {
    throw new UploadError(415, `That file type is not supported. Upload ${allowed.map(e => `.${e}`).join(', ')}.${HINTS[ext] ?? ''}`);
  }
  if (!data.length) throw new UploadError(400, 'That file is empty.');

  let found = { text: '', imagesRead: 0, imagesSkipped: 0 };
  try {
    if (ext === 'pdf') {
      if (!startsWith(data, '%PDF')) throw new Error('not a PDF');
      found = await readPdf(data, read);
    } else if (ext === 'pptx') {
      if (!startsWith(data, 'PK')) throw new Error('not a PowerPoint file');
      found = await readPptx(data, read);
    } else if (ext === 'docx') {
      if (!startsWith(data, 'PK')) throw new Error('not a Word file');
      found.text = await readDocx(data);
    } else {
      found.text = data.toString('utf8');
    }
  } catch {
    throw new UploadError(422, `${name} could not be read. It may be damaged or password-protected.`);
  }

  const text = tidy(found.text);
  if ((ext === 'pdf' || ext === 'pptx') && text.length < config.capture.minChars) {
    const why = found.imagesSkipped === 0 ? ''
      : read ? ' Its pages are pictures, and the image-reading model could not read them.'
        : ' Its pages are pictures, and reading those needs NVIDIA_API_KEY to be set.';
    throw new UploadError(422, `No text was found in ${name}.${why}`);
  }
  const type = ext === 'pdf' ? 'pdf' : ext === 'pptx' ? 'slides' : 'doc';
  return { title: name.slice(0, -(ext.length + 1)).trim() || name, type, text, imagesRead: found.imagesRead, imagesSkipped: found.imagesSkipped };
}
