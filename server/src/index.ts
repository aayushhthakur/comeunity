import { config } from '@comeunity/shared';
import { createApp } from './app';
import { openDb } from './db';
import { labelFromDocuments } from './lake/label';
import { catchUpEmbeddings } from './lake/reembed';
import { isSeeded } from './seed/seed';

const db = openDb();
if (!isSeeded(db)) console.warn('Database is empty. Run `npm run seed` to build the generic lake.');

const port = Number(process.env.API_PORT) || config.server.port;
createApp(db).listen(port, config.server.host, () => {
  console.log(`ComeUnity API listening on http://localhost:${port}`);
});
catchUpEmbeddings(db);
labelFromDocuments(db);
