import { config } from '@comeunity/shared';
import type { CaptureType } from './personal';

// A file that can't be turned into text. The message is shown to the student.
export class UploadError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const tidy = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
const startsWith = (data: Buffer, magic: string) => data.subarray(0, magic.length).toString('latin1') === magic;

async function readPdf(data: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

async function readDocx(data: Buffer) {
  const mammoth = await import('mammoth');
  return (await mammoth.extractRawText({ buffer: data })).value;
}

// Text from an uploaded file, read on the server and never run. The file itself is not kept.
export async function extractFile(name: string, data: Buffer): Promise<{ title: string; type: CaptureType; text: string }> {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const allowed = config.upload.extensions as readonly string[];
  if (!allowed.includes(ext)) {
    const hint = ext === 'doc' ? ' Save an old .doc file as .docx or PDF first.' : '';
    throw new UploadError(415, `That file type is not supported. Upload ${allowed.map(e => `.${e}`).join(', ')}.${hint}`);
  }
  if (!data.length) throw new UploadError(400, 'That file is empty.');

  let text: string;
  try {
    if (ext === 'pdf') {
      if (!startsWith(data, '%PDF')) throw new Error('not a PDF');
      text = await readPdf(data);
    } else if (ext === 'docx') {
      if (!startsWith(data, 'PK')) throw new Error('not a Word file');
      text = await readDocx(data);
    } else {
      text = data.toString('utf8');
    }
  } catch {
    throw new UploadError(422, `${name} could not be read. It may be damaged or password-protected.`);
  }

  text = tidy(text);
  if (ext === 'pdf' && text.length < config.capture.minChars) {
    throw new UploadError(422, `No text was found in ${name}. A scanned PDF is a set of images: it has no text to read.`);
  }
  return { title: name.slice(0, -(ext.length + 1)).trim() || name, type: ext === 'pdf' ? 'pdf' : 'doc', text };
}
