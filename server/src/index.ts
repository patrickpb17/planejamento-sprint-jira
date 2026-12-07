import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { configRouter } from './routes/config.js';
import { sprintsRouter } from './routes/sprints.js';
import { backlogRouter } from './routes/backlog.js';
import { capacityRouter } from './routes/capacity.js';
import { productBacklogRouter } from './routes/productBacklog.js';
import { planningRecordsRouter } from './routes/planningRecords.js';
import { createJsonFileStoreFromEnv } from './storage/createJsonFileStore.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');
const CONFIG_PATH = resolve(REPO_ROOT, 'config.json');

dotenv.config({ path: resolve(REPO_ROOT, '.env') });

// Estado compartilhado (prioridade, planejamento, capacidade do time): local por padrão, ou numa
// pasta do Google Drive quando GOOGLE_SERVICE_ACCOUNT_KEY_PATH/GOOGLE_DRIVE_FOLDER_ID estiverem no
// .env — assim todo mundo na rede Betha enxerga o mesmo planejamento, não só quem roda o servidor.
// `config.json` (credenciais do Jira) fica sempre local, nunca compartilhado.
const sharedStore = createJsonFileStoreFromEnv(REPO_ROOT);

// Rede de segurança: uma falha inesperada numa requisição (ex.: um erro de I/O num store local) não
// deve derrubar o painel inteiro pro resto da sessão — só loga e segue rodando.
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection] Uma promessa rejeitada escapou de uma rota — o servidor segue rodando:', err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException] Um erro síncrono escapou de uma rota — o servidor segue rodando:', err);
});

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', configRouter(CONFIG_PATH));
app.use('/api', sprintsRouter(CONFIG_PATH));
app.use('/api', backlogRouter(CONFIG_PATH, sharedStore));
app.use('/api', capacityRouter(sharedStore));
app.use('/api', productBacklogRouter(CONFIG_PATH));
app.use('/api', planningRecordsRouter(sharedStore));

const port = Number(process.env.PORT ?? 3002);
const server = app.listen(port, () => {
  console.log(`Servidor do painel de planejamento ouvindo em http://localhost:${port}`);
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\nA porta ${port} já está em uso — provavelmente o painel já está aberto em outra janela.\n` +
        'Feche a outra janela do painel (ou o programa usando essa porta) e tente novamente.\n',
    );
    process.exit(1);
  }
  throw err;
});
