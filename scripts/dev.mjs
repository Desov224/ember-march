import { spawn } from 'node:child_process';

// Режим разработки: игровой сервер (перезапуск при правках) + Vite с горячей перезагрузкой.
const node = process.execPath;
const run = (args) => spawn(node, args, { stdio: 'inherit' });
const kids = [
  run(['node_modules/tsx/dist/cli.mjs', 'watch', 'server/index.ts']),
  run(['node_modules/vite/bin/vite.js']),
];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', stop);
