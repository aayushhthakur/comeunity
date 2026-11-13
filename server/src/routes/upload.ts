import express, { type Request, type RequestHandler } from 'express';
import { config } from '@comeunity/shared';
import { UploadError } from '../lake/extract';

// An uploaded file arrives as the request body, with its name in a header.
export const fileBody: RequestHandler[] = [
  (req, res, next) => {
    if (Number(req.headers['content-length']) > config.upload.maxBytes) {
      return res.status(413).json({ error: `That file is too large. The limit is ${config.upload.maxBytes / 1024 / 1024} MB.` });
    }
    next();
  },
  express.raw({ type: () => true, limit: config.upload.maxBytes }),
];

export function uploadedFile(req: Request): { name: string; data: Buffer } {
  let name = '';
  try { name = decodeURIComponent(String(req.headers['x-file-name'] ?? '')).trim(); } catch { /* a badly encoded name is no name */ }
  if (!name) throw new UploadError(400, 'The file name is missing.');
  if (!Buffer.isBuffer(req.body)) throw new UploadError(400, 'Send the file itself as the request body.');
  return { name, data: req.body };
}
