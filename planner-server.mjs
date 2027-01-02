import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { win32 } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const port = Number(process.argv[2] ?? 8765);
const powershell = process.argv[3] ?? 'pwsh.exe';
const script = fileURLToPath(new URL('./Find-BreedingPath.ps1', import.meta.url));
const savedDirectory = new URL('./saved-paths/', import.meta.url);
const savedId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const address = `http://127.0.0.1:${port}`;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);

async function runPlanner(args, signal) {
  const { stdout } = await run(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', script, ...args], {
    signal, timeout: 300_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
  });
  // The upstream save reader can print diagnostic lines before the JSON result.
  const data = stdout.split(/\r?\n/).findLast(line => line.startsWith('{'));
  if (!data) throw new Error('The breeding engine did not return a result.');
  return JSON.parse(data);
}

let catalog;
function getCatalog() {
  if (!catalog) catalog = runPlanner(['-Catalog']).catch(error => { catalog = undefined; throw error; });
  return catalog;
}

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

class RequestError extends Error {}

async function readSelection(request, maxLength = 24_000) {
  if (request.headers['content-type'] !== 'application/json') throw new RequestError('Expected a JSON selection.');
  request.setEncoding('utf8');
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > maxLength) throw new RequestError('The request is too large.');
  }
  try {
    const selection = JSON.parse(body);
    if (!selection || typeof selection !== 'object' || Array.isArray(selection)) throw new Error();
    return selection;
  } catch {
    throw new RequestError('The save selection could not be read.');
  }
}

async function readSavedPath(id) {
  try {
    return JSON.parse(await readFile(new URL(`${id}.json`, savedDirectory), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function savedSummary({ id, name, savedAt, source, result }) {
  const { target, passives, eggs, steps, route, surgery, missingPals } = result;
  return { id, name, savedAt, source, target, passives, eggs, steps, breedingPair: route?.type === 'pair', surgery: surgery?.operations ? surgery : undefined, missingCount: missingPals?.length ?? 0 };
}

async function listSavedPaths() {
  const files = await readdir(savedDirectory).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const paths = await Promise.all(files.filter(file => file.endsWith('.json') && savedId.test(file.slice(0, -5))).map(async file => {
    try {
      const path = await readSavedPath(file.slice(0, -5));
      return path ? savedSummary(path) : null;
    } catch (error) {
      console.error(`Could not read saved path ${file}: ${error.message}`);
      return null;
    }
  }));
  return paths.filter(Boolean).sort((left, right) => right.savedAt.localeCompare(left.savedAt));
}

async function savePath({ name, source, result }) {
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || !result?.route ||
      typeof result.target !== 'string' || !Array.isArray(result.passives) || !Number.isInteger(result.steps) ||
      !Number.isInteger(result.eggs) || typeof source?.saveName !== 'string' || !Number.isInteger(source.playerCount)) {
    throw new RequestError('Choose a completed breeding path and enter a name up to 80 characters.');
  }
  const id = randomUUID();
  const saved = { id, name: name.trim(), savedAt: new Date().toISOString(), source, result };
  const pending = new URL(`${id}.tmp`, savedDirectory);
  await mkdir(savedDirectory, { recursive: true });
  await writeFile(pending, JSON.stringify(saved), { flag: 'wx' });
  await rename(pending, new URL(`${id}.json`, savedDirectory));
  return savedSummary(saved);
}

async function saveArgs(savePath) {
  if (savePath == null || savePath === '') return [];
  if (typeof savePath !== 'string' || !/^[a-z]:[\\/]/i.test(savePath) || savePath.includes('\0')) {
    throw new RequestError('Enter the full Windows path to the save folder.');
  }
  const folder = win32.normalize(savePath);
  const [level, players] = await Promise.all([
    stat(win32.join(folder, 'Level.sav')).catch(() => null),
    stat(win32.join(folder, 'Players')).catch(() => null),
  ]);
  if (!level?.isFile() || !players?.isDirectory()) throw new RequestError('The folder must contain Level.sav and a Players folder.');
  return ['-SavePath', folder];
}

async function rosterArgs({ savePath, playerIds, includeGuildBasePals }) {
  if (!Array.isArray(playerIds) || !playerIds.length || playerIds.some(id => typeof id !== 'string' || !savedId.test(id))) {
    throw new RequestError('Select at least one player from this save.');
  }
  const args = [...await saveArgs(savePath), '-PlayerIdsJson', JSON.stringify(playerIds)];
  if (includeGuildBasePals === false) args.push('-ExcludeGuildBasePals');
  return args;
}

const server = createServer(async (request, response) => {
  try {
    const posted = request.method === 'POST';
    if (request.headers.host !== `127.0.0.1:${port}` ||
        (!posted && request.method !== 'GET') || (posted && request.headers.origin !== address)) {
      json(response, 403, { error: 'Open the planner at its local address.' });
      return;
    }
    const url = new URL(request.url, address);
    if (url.pathname === '/api/saved-paths') {
      if (posted) json(response, 201, await savePath(await readSelection(request, 256_000)));
      else json(response, 200, await listSavedPaths());
      return;
    }
    if (!posted && url.pathname.startsWith('/api/saved-paths/')) {
      const id = url.pathname.slice('/api/saved-paths/'.length);
      const saved = savedId.test(id) ? await readSavedPath(id) : null;
      json(response, saved ? 200 : 404, saved ?? { error: 'This saved path could not be found.' });
      return;
    }
    if (posted && url.pathname === '/api/players') {
      const { savePath } = await readSelection(request);
      const args = await saveArgs(savePath);
      try {
        json(response, 200, await runPlanner(['-ListPlayers', '-Json', ...args]));
      } catch (error) {
        console.error(error.stderr || error.message);
        json(response, 422, { error: 'PalCalc could not read the players in this save. Check that the world and player files came from the same backup.' });
      }
      return;
    }
    if (url.pathname === '/api/catalog') {
      json(response, 200, await getCatalog());
      return;
    }
    if (posted && url.pathname === '/api/base-staffing') {
      const { savePath } = await readSelection(request);
      const args = await saveArgs(savePath);
      const controller = new AbortController();
      response.on('close', () => { if (!response.writableEnded) controller.abort(); });
      json(response, 200, await runPlanner(['-BaseStaffing', ...args], controller.signal));
      return;
    }
    if (posted && url.pathname === '/api/parents') {
      const args = await rosterArgs(await readSelection(request));
      const controller = new AbortController();
      response.on('close', () => { if (!response.writableEnded) controller.abort(); });
      json(response, 200, await runPlanner(['-ListParents', ...args], controller.signal));
      return;
    }
    if (url.pathname === '/api/solve') {
      const selection = posted ? await readSelection(request) : {
        target: url.searchParams.get('target'), targetKey: url.searchParams.get('targetKey'), passives: url.searchParams.getAll('passive'),
        breedingPair: url.searchParams.get('breedingPair') === 'true',
      };
      const { target, targetKey, passives, pinnedParentId, surgery, maxMissingPals, breedingPair } = selection;
      const choices = await getCatalog();
      const validTarget = targetKey ? choices.palIndex.some(pal => pal.key === targetKey) : choices.species.includes(target);
      if (!validTarget || !Array.isArray(passives) || passives.length > 4 || new Set(passives).size !== passives.length ||
          passives.some(passive => !choices.passives.includes(passive))) {
        json(response, 400, { error: 'Choose a Pal and up to four distinct passives from the lists.' });
        return;
      }
      const args = posted ? await rosterArgs(selection) : [];
      if (breedingPair != null && typeof breedingPair !== 'boolean') throw new RequestError('Choose a single target or a breeding pair.');
      if (breedingPair) args.push('-BreedingPair');
      if (pinnedParentId != null) {
        if (typeof pinnedParentId !== 'string' || pinnedParentId.split(':').length !== 2 || !pinnedParentId.split(':').every(id => savedId.test(id))) {
          throw new RequestError('Choose a pinned parent from the current roster.');
        }
        args.push('-PinnedParentId', pinnedParentId);
      }
      if (surgery != null) {
        if (!Number.isInteger(surgery.goldBudget) || surgery.goldBudget < 0 || surgery.goldBudget > 10_000_000 ||
            typeof surgery.allowImplants !== 'boolean') {
          throw new RequestError('Enter a Pal Surgery gold budget between 0 and 10,000,000.');
        }
        args.push('-AllowSurgery', '-SurgeryGold', String(surgery.goldBudget));
        if (surgery.allowImplants) args.push('-AllowSurgeryImplants');
      }
      if (maxMissingPals != null) {
        if (!Number.isInteger(maxMissingPals) || maxMissingPals < 0 || maxMissingPals > 3) {
          throw new RequestError('Choose between 0 and 3 missing Pals.');
        }
        args.push('-MaxMissingPals', String(maxMissingPals));
      }
      const controller = new AbortController();
      response.on('close', () => { if (!response.writableEnded) controller.abort(); });
      const result = await runPlanner(['-Json', '-Target', targetKey || target, '-PassivesJson', JSON.stringify(passives), ...args], controller.signal);
      json(response, result.error ? 422 : 200, result);
      return;
    }
    const portrait = /^\/portraits\/([a-z0-9_-]+\.png)$/.exec(url.pathname);
    if (portrait) {
      const content = await readFile(new URL(`./PalCalc/portraits/${portrait[1]}`, import.meta.url)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (!content) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' });
      response.end(content);
      return;
    }
    const file = files.get(url.pathname);
    if (!file) { json(response, 404, { error: 'Page not found.' }); return; }
    const [name, contentType] = file;
    const content = await readFile(new URL(`./planner/${name}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https://raw.githubusercontent.com/Nifrendil/pal-atlas/91b51fed17254f9a3b160faae7b27bd0d0a9abb8/public/maps/; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    });
    response.end(content);
  } catch (error) {
    if (response.destroyed) return;
    if (error instanceof RequestError) { json(response, 400, { error: error.message }); return; }
    console.error(error.stderr || error.message);
    json(response, 500, { error: error.killed ? 'The search timed out. Try a different target or fewer passives.' : 'The local breeding engine could not complete this request. Check the planner terminal for details.' });
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Run Start-Planner.ps1 with a different -Port.` : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Palworld Breeding Planner is running at ${address}`);
  if (!process.argv.includes('--no-browser')) {
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', `Start-Process '${address}'`], { windowsHide: true }, error => {
      if (error) console.error(`Open ${address} in your browser.`);
    });
  }
});
