// Live check: real gateway proxy, real ordering emitter and the real admin socket client.
// Usage: node live-cut.cjs <built clone>
// Ordering runs in its own process so it can be killed like a real crash. Local ports only.
const { fork } = require('child_process');
const { createRequire } = require('module');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(process.argv[2]);
const SECRET = 'live-cut-check-secret-0123456789abcdef';
const ORDERING_PORT = 45904;
const GATEWAY_PORT = 45900;
Object.assign(process.env, {
  JWT_SECRET: SECRET,
  INTERNAL_SHARED_SECRET: SECRET + '-internal',
  ORDERING_WS_PORT: String(ORDERING_PORT),
  NEXT_PUBLIC_GATEWAY_URL: `http://127.0.0.1:${GATEWAY_PORT}`,
});

if (process.argv[3] === 'ordering') {
  const { SocketIoRealtimeEmitter } = require(path.join(root, 'services/ordering/dist/infrastructure/realtime/SocketIoRealtimeEmitter.js'));
  const server = http.createServer();
  const emitter = new SocketIoRealtimeEmitter(server, SECRET);
  let n = 0;
  server.listen(ORDERING_PORT, () => process.send('up'));
  setInterval(() => emitter.emitToTenant('t1', 'order:created', { n: ++n }), 200);
  return;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const startOrdering = () => new Promise((resolve) => {
  const child = fork(__filename, [root, 'ordering'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  child.once('message', () => resolve(child));
});

(async () => {
  const gwRequire = createRequire(path.join(root, 'services/gateway/package.json'));
  const jwt = gwRequire('jsonwebtoken');
  const sign = (ttl) => jwt.sign({ sub: 'u1', tenantId: 't1', role: 'ADMIN' }, SECRET, { expiresIn: ttl });
  const { attachSocketGateway } = require(path.join(root, 'services/gateway/dist/proxy/socketProxy.js'));

  let refreshes = 0;
  let refreshStatus = 200;
  const gateway = http.createServer((req, res) => {
    if (req.url !== '/v1/auth/refresh') return;
    refreshes++;
    res.writeHead(refreshStatus, { 'content-type': 'application/json' });
    res.end(refreshStatus === 200 ? JSON.stringify({ accessToken: sign(3600), refreshToken: 'r' + refreshes }) : '{}');
  });
  attachSocketGateway(gateway);
  await new Promise((r) => gateway.listen(GATEWAY_PORT, r));

  // Compile the real client next to its dependencies
  const admin = path.join(root, 'apps/admin-dashboard');
  const ts = createRequire(path.join(admin, 'package.json'))('typescript');
  const out = path.join(admin, '.live-check');
  fs.mkdirSync(out, { recursive: true });
  for (const f of ['realtime', 'api']) {
    const src = fs.readFileSync(path.join(admin, `src/lib/${f}.ts`), 'utf8');
    fs.writeFileSync(path.join(out, `${f}.js`), ts.transpileModule(src, { compilerOptions: { module: 'commonjs', target: 'es2020', esModuleInterop: true } }).outputText);
  }
  const { ApiClient } = require(path.join(out, 'api.js'));
  const { connectOrdersSocket } = require(path.join(out, 'realtime.js'));

  const results = [];
  const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? 'PASA ' : 'FALLA'} ${name} (${detail})`); };
  const open = (ttl) => {
    ApiClient.token = sign(ttl);
    ApiClient.refreshToken = 'r0';
    const log = { events: 0, connects: 0, drops: [] };
    const socket = connectOrdersSocket(ApiClient.token, process.env.NEXT_PUBLIC_GATEWAY_URL);
    socket.on('connect', () => log.connects++);
    socket.on('disconnect', (r) => log.drops.push(r));
    socket.on('order:created', () => log.events++);
    return { socket, log };
  };

  let ordering = await startOrdering();
  const a = open(3600);
  await sleep(2000);
  check('1 recibe pedidos', a.log.events > 0, `${a.log.events} eventos`);

  ordering.kill('SIGKILL');
  await sleep(3000);
  check('2 ordering caido: el panel deja de estar conectado', !a.socket.connected, `connected=${a.socket.connected}, motivos=${a.log.drops}`);

  ordering = await startOrdering();
  const before = a.log.events;
  await sleep(8000);
  check('3 ordering vuelve: se reconecta solo y recibe', a.socket.connected && a.log.events > before, `conexiones=${a.log.connects}, eventos nuevos=${a.log.events - before}`);

  a.socket.disconnect();
  const stopped = a.log.connects;
  await sleep(6000);
  check('4 la pantalla se cierra: no se reconecta', a.log.connects === stopped && !a.socket.connected, `conexiones=${a.log.connects}`);

  // The client may renew before connecting, so force a short token on the first connection only
  const realGet = ApiClient.getValidAccessToken;
  const short = sign(4);
  let first = true;
  ApiClient.getValidAccessToken = function (force) { if (first) { first = false; return Promise.resolve(short); } return realGet.call(ApiClient, force); };
  const b = open(4);
  await sleep(3000);
  const early = b.log.events;
  await sleep(9000);
  check('5 el token caduca: se corta, renueva y sigue recibiendo', b.log.drops.length > 0 && b.socket.connected && b.log.events > early && refreshes > 0, `cortes=${b.log.drops}, conexiones=${b.log.connects}, renovaciones=${refreshes}`);
  b.socket.disconnect();

  // Expired token and no way to renew: must receive nothing
  refreshStatus = 401;
  ApiClient.getValidAccessToken = realGet;
  first = true;
  ApiClient.getValidAccessToken = function (force) { if (first) { first = false; return Promise.resolve(short2); } return realGet.call(ApiClient, force); };
  const short2 = sign(3);
  const c = open(3);
  await sleep(5000);
  const atExpiry = c.log.events;
  await sleep(6000);
  check('6 empleado desactivado: deja de recibir al caducar', atExpiry > 0 && c.log.events === atExpiry && !c.socket.connected, `eventos=${atExpiry}, despues=${c.log.events - atExpiry}`);
  c.socket.disconnect();

  ordering.kill('SIGKILL');
  fs.rmSync(out, { recursive: true, force: true });
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
