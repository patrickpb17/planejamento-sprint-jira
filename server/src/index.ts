import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { configRouter } from './routes/config.js';
import { sprintsRouter } from './routes/sprints.js';
import { backlogRouter } from './routes/backlog.js';
import { capacityRouter } from './routes/capacity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');
const CONFIG_PATH = resolve(REPO_ROOT, 'config.json');
const PRIORITY_STATE_PATH = resolve(REPO_ROOT, 'priority-order.json');
const PLANNING_STATE_PATH = resolve(REPO_ROOT, 'planning-state.json');
const CAPACITY_CONFIG_PATH = resolve(REPO_ROOT, 'team-capacity-config.json');
const CAPACITY_OVERRIDES_PATH = resolve(REPO_ROOT, 'team-capacity-overrides.json');
const ABSENCE_SNAPSHOT_PATH = resolve(REPO_ROOT, 'absence-events.json');

dotenv.config({ path: resolve(REPO_ROOT, '.env') });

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
app.use('/api', backlogRouter(CONFIG_PATH, PRIORITY_STATE_PATH, PLANNING_STATE_PATH));
app.use('/api', capacityRouter(CAPACITY_CONFIG_PATH, CAPACITY_OVERRIDES_PATH, ABSENCE_SNAPSHOT_PATH));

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
