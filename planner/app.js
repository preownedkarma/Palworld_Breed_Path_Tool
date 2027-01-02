const byId = id => document.getElementById(id);
const form = byId('search-form');
const target = byId('target');
const passiveSlots = [];
const selectedPassives = Array(4).fill('');
const passivePicker = byId('passive-picker');
const passiveSearch = byId('passive-search');
const passiveTooltip = byId('passive-tooltip');
const palSearch = byId('pal-search');
const saveSelect = byId('save-select');
const savePicker = byId('save-picker');
const guildBases = byId('guild-bases');
const allowSurgery = byId('allow-surgery');
const surgeryGold = byId('surgery-gold');
const surgeryImplants = byId('surgery-implants');
const showMissing = byId('show-missing');
const missingLimit = byId('missing-limit');
const parentPicker = byId('parent-picker');
const parentSearch = byId('parent-search');
const viewport = byId('viewport');
const scene = byId('scene');
const defaults = ['Demon’s Hand', 'Remarkable Craftsmanship', 'Artisan', 'Insomnia'];
const cardWidth = 244;
const cardHeight = 184;
const columnWidth = 282;
const rowHeight = 242;
let catalog;
let passiveDetails = new Map();
let tooltipPointer;
let tooltipFocus;
let tooltipAnchor;
let tooltipTimer;
let selectedPal;
let activeSlot;
let routeSize;
let transform = { x: 0, y: 0, scale: 1 };
let drag;
let sourceVersion = 0;
let loadingPlayers = true;
let players = [];
let selectedPlayerIds = new Set();
let solveController;
let displayedPath;
let pinnedParent;
let parentChoices;
let parentRequest;

const saveStorageKey = 'palworld-planner-saves';
let savedSources;
try { savedSources = JSON.parse(localStorage.getItem(saveStorageKey)); } catch { /* Storage is optional. */ }
const saves = [
  { path: '', name: 'Choose a save', playerIds: savedSources?.defaultPlayers, includeGuildBasePals: savedSources?.defaultGuildBasePals },
  ...(Array.isArray(savedSources?.saves) ? savedSources.saves.filter(save => save?.path && save?.name) : []),
];
let activeSave = saves.find(save => save.path === savedSources?.activePath) ?? saves[0];
const staffingView = byId('staffing-view');
const staffingSaveSelect = byId('staffing-save');
const staffingGuildSelect = byId('staffing-guild');
const staffingBaseSelect = byId('staffing-base');
const staffingRename = byId('staffing-rename-base');
const baseNameDialog = byId('base-name-dialog');
const baseNameInput = byId('base-name');
const baseNameStorageKey = 'palworld-planner-base-names';
const baseNames = new Map();
try {
  for (const [id, name] of Object.entries(JSON.parse(localStorage.getItem(baseNameStorageKey)) ?? {})) {
    if (typeof name === 'string' && name.trim()) baseNames.set(id, name.trim().slice(0, 60));
  }
} catch { /* Names can still be edited for this session. */ }
const staffingStorage = byId('staffing-storage');
const staffingPalboxOptions = byId('staffing-palbox-options');
const excludedStaffingPalboxes = new Set();
const baseMap = byId('base-map');
const baseMapAll = byId('base-map-all');
// Palworld's image bounds, published with the Pal Atlas terrain layers.
const baseTerrain = [
  { file: 'palpagos.webp', west: -724400, east: 724400, south: -1099400, north: 349400 },
  { file: 'worldtree.webp', west: -818197, east: -476400, south: 347351.5, north: 689148.5 },
];
const baseTerrainSource = 'https://raw.githubusercontent.com/Nifrendil/pal-atlas/91b51fed17254f9a3b160faae7b27bd0d0a9abb8/public/maps/';
let baseTerrainLayers;
const baseLandmarks = [
  [-545, -31, 'Forgotten Island'], [246, -511, 'Plateau of Beginnings'], [546, -103, 'Eastern Wild Island'],
  [-68, -270, 'Cinnamoth Forest'], [-497, -444, 'Mount Obsidian'], [-481, -744, 'Fisherman’s Point'],
  [233, -117, 'Mossanda Forest'], [-238, 493, 'Land of Absolute Zero'], [357, 346, 'Duneshelter'],
  [526, 525, 'Deep Sand Dunes'],
];
let baseMapCamera;
let baseMapSnapshot;
let baseMapScope;
let baseMapPins = [];
let baseMapDrag;
const baseMapLandmarks = baseLandmarks.map(([x, y, name]) => ({ x, y, node: element('span', 'base-map-landmark', name) }));
byId('base-map-landmarks').replaceChildren(...baseMapLandmarks.map(landmark => landmark.node));
const workRoles = {
  Kindling: 'Kindling', Watering: 'Watering', Planting: 'Planting', GenerateElectricity: 'Electricity',
  Handiwork: 'Handiwork', Gathering: 'Gathering', Lumbering: 'Lumbering', Mining: 'Mining',
  MedicineProduction: 'Medicine production', Cooling: 'Cooling', Transporting: 'Transporting', Farming: 'Farming',
};
let staffingData;
let staffingSource;
let staffingRequest;
let staffingRole = 'Handiwork';
let staffingWorkerId = '';
const staffingPageSize = 20;
let staffingLimit = staffingPageSize;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
}

function createPortrait(pal, lazy = false) {
  const name = pal.name ?? pal.species;
  const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const portrait = element('span', 'pal-portrait', initials);
  portrait.setAttribute('aria-hidden', 'true');
  if (pal.key) {
    const image = element('img');
    image.alt = '';
    image.decoding = 'async';
    if (lazy) image.loading = 'lazy';
    image.addEventListener('error', () => image.remove());
    image.addEventListener('load', () => portrait.classList.add('has-image'));
    image.src = `/portraits/${encodeURIComponent(pal.key.toLowerCase())}.png`;
    portrait.append(image);
  }
  return portrait;
}

function showPassiveRank(control, marker, name) {
  const key = normalize(name);
  const { rank, description } = passiveDetails.get(key) ?? {};
  control.dataset.rarity = rank < 0 ? 'negative' : rank >= 4 ? `rank-${rank}` : rank >= 2 ? 'gold' : rank === 1 ? 'common' : '';
  marker.hidden = !rank;
  marker.textContent = rank ? `R${rank < 0 ? `−${-rank}` : rank}` : '';
  const label = rank ? `${name}, rank ${rank}` : name;
  if (key) control.dataset.passiveHelp = key;
  else delete control.dataset.passiveHelp;
  control.title = description ? '' : label;
  if (description && control.tagName === 'BUTTON') control.setAttribute('aria-description', description);
  else control.removeAttribute('aria-description');
  return label;
}

function passiveHelpTarget(node) {
  return node instanceof Element ? node.closest('[data-passive-help]') : null;
}

function hidePassiveTooltip() {
  tooltipAnchor = undefined;
  passiveTooltip.hidden = true;
}

function updatePassiveTooltip() {
  clearTimeout(tooltipTimer);
  const anchor = [tooltipPointer, tooltipFocus].find(candidate => candidate?.isConnected && candidate.getClientRects().length);
  const skill = anchor && passiveDetails.get(anchor.dataset.passiveHelp);
  if (!skill?.description) { hidePassiveTooltip(); return; }
  tooltipAnchor = anchor;
  const host = anchor.closest('dialog[open]') ?? document.body;
  if (passiveTooltip.parentElement !== host) host.append(passiveTooltip);
  passiveTooltip.replaceChildren(element('strong', '', skill.name), element('p', '', skill.description));
  passiveTooltip.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = passiveTooltip;
  const gap = 8;
  const top = rect.bottom + gap + height <= window.innerHeight - gap ? rect.bottom + gap : rect.top - height - gap;
  passiveTooltip.style.left = `${Math.max(gap, Math.min(rect.left, window.innerWidth - width - gap))}px`;
  passiveTooltip.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - height - gap))}px`;
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  if (passiveTooltip.contains(event.target)) { clearTimeout(tooltipTimer); return; }
  const target = passiveHelpTarget(event.target);
  if (!target || target === tooltipPointer) return;
  tooltipPointer = target;
  updatePassiveTooltip();
});
document.addEventListener('pointerout', event => {
  if (event.pointerType === 'touch' || passiveTooltip.contains(event.relatedTarget)) return;
  const target = passiveHelpTarget(event.target);
  if (passiveTooltip.contains(event.target) || (target && target === tooltipPointer && target !== passiveHelpTarget(event.relatedTarget))) {
    tooltipPointer = null;
    tooltipTimer = setTimeout(updatePassiveTooltip, 125);
  }
});
document.addEventListener('focusin', event => {
  tooltipFocus = event.target.matches(':focus-visible') ? passiveHelpTarget(event.target) : null;
  if (tooltipFocus) tooltipPointer = null;
  updatePassiveTooltip();
});
document.addEventListener('focusout', event => {
  if (tooltipFocus === passiveHelpTarget(event.target)) {
    tooltipFocus = null;
    updatePassiveTooltip();
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !tooltipAnchor) return;
  clearTimeout(tooltipTimer);
  tooltipPointer = null;
  tooltipFocus = null;
  hidePassiveTooltip();
  event.preventDefault();
});
document.addEventListener('scroll', () => { if (tooltipAnchor) updatePassiveTooltip(); }, true);
document.addEventListener('close', () => { if (tooltipAnchor) updatePassiveTooltip(); }, true);
window.addEventListener('resize', () => { if (tooltipAnchor) updatePassiveTooltip(); });

function updatePassives() {
  byId('count').textContent = `${selectedPassives.filter(Boolean).length} / 4`;
  passiveSlots.forEach(({ control, label, marker, clear }, index) => {
    const value = selectedPassives[index];
    label.textContent = value || `Choose passive ${index + 1}`;
    const labelText = showPassiveRank(control, marker, value);
    control.setAttribute('aria-label', `Passive ${index + 1}, ${labelText || 'unselected'}`);
    control.disabled = !catalog;
    clear.disabled = !value;
  });
  if (tooltipAnchor) updatePassiveTooltip();
}

for (let index = 0; index < 4; index++) {
  const slot = element('div', 'passive-slot');
  const control = element('button', 'passive-control');
  control.type = 'button';
  control.setAttribute('aria-haspopup', 'dialog');
  control.setAttribute('aria-controls', 'passive-picker');
  const label = element('span', 'passive-label');
  const marker = element('span', 'rank-marker');
  const chevron = element('span', 'chevron', '⌄');
  chevron.setAttribute('aria-hidden', 'true');
  control.append(label, marker, chevron);
  control.addEventListener('click', () => {
    activeSlot = index;
    byId('passive-title').textContent = `Choose passive ${index + 1}`;
    passiveSearch.value = '';
    renderPassiveOptions();
    passivePicker.showModal();
    passiveSearch.focus();
  });
  const clear = element('button', 'clear-passive', '×');
  clear.type = 'button';
  clear.setAttribute('aria-label', `Clear passive ${index + 1}`);
  clear.addEventListener('click', () => { selectedPassives[index] = ''; updatePassives(); control.focus(); });
  slot.append(control, clear);
  byId('passives').append(slot);
  passiveSlots.push({ control, label, marker, clear });
}
updatePassives();

function normalize(value) {
  return value.trim().replaceAll('’', "'").toLowerCase();
}

function renderPassiveOptions() {
  const query = normalize(passiveSearch.value);
  const options = catalog.passives.filter(passive => normalize(passive).includes(query)).map(passive => {
    const option = element('button', 'passive-option');
    option.type = 'button';
    const marker = element('span', 'rank-marker');
    option.setAttribute('aria-label', showPassiveRank(option, marker, passive));
    option.append(element('span', '', passive), marker);
    option.setAttribute('aria-pressed', String(passive === selectedPassives[activeSlot]));
    const selectedElsewhere = selectedPassives.some((value, index) => index !== activeSlot && value === passive);
    option.setAttribute('aria-disabled', String(selectedElsewhere));
    option.addEventListener('click', () => {
      if (selectedElsewhere) return;
      selectedPassives[activeSlot] = passive;
      updatePassives();
      passivePicker.close();
    });
    return option;
  });
  byId('passive-list').replaceChildren(...(options.length ? options : [element('p', 'picker-empty', 'No matching passives')]));
  if (tooltipAnchor) updatePassiveTooltip();
}

byId('close-passives').addEventListener('click', () => passivePicker.close());
passiveSearch.addEventListener('input', renderPassiveOptions);

function matchesPal(pal, query) {
  const numberQuery = query.replace(/^(?:no\.?\s*|#\s*)/, '').replace(/^t\s*-?\s*/, 't-');
  const numbered = /^(t-)?0*(\d+)(b?)$/.exec(numberQuery);
  if (!numbered) return normalize(pal.name).includes(query);
  const [, prefix = '', digits, variant] = numbered;
  const number = `${prefix}${digits.padStart(prefix ? 2 : 3, '0')}${variant}`;
  const palNumber = pal.number.toLowerCase();
  return palNumber === number || (!prefix && !variant && palNumber === `${number}b`);
}

function selectPal(pal) {
  selectedPal = pal;
  target.replaceChildren(createPortrait(pal), element('strong', '', pal.name), element('span', 'dex-number', `#${pal.number}`));
  for (const option of byId('pal-list').querySelectorAll('button')) {
    option.setAttribute('aria-pressed', String(option.dataset.key === pal.key));
  }
}

function renderPalIndex() {
  const query = normalize(palSearch.value);
  const pals = catalog.palIndex.filter(pal => matchesPal(pal, query));
  const options = pals.map(pal => {
    const option = element('button', 'pal-option');
    option.type = 'button';
    option.dataset.key = pal.key;
    option.setAttribute('aria-pressed', String(pal.key === selectedPal?.key));
    option.append(createPortrait(pal, true), element('span', 'dex-number', `#${pal.number}`), element('span', 'pal-option-name', pal.name));
    option.addEventListener('click', () => selectPal(pal));
    return option;
  });
  byId('pal-count').textContent = `${pals.length} / ${catalog.palIndex.length}`;
  byId('pal-list').replaceChildren(...(options.length ? options : [element('p', 'picker-empty', 'No matching Pals')]));
  byId('pal-list').scrollTop = 0;
}

palSearch.addEventListener('input', () => { if (catalog) renderPalIndex(); });

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function post(url, data, signal) {
  return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal });
}

function showStatus(title, message) {
  byId('status').replaceChildren(element('strong', '', title), element('p', '', message));
  byId('status').hidden = false;
}

function rememberSaves() {
  try {
    localStorage.setItem(saveStorageKey, JSON.stringify({ saves: saves.slice(1), defaultPlayers: saves[0].playerIds, defaultGuildBasePals: saves[0].includeGuildBasePals, activePath: activeSave.path }));
  } catch { /* Keep the current session usable without persistent storage. */ }
}

function updateSolveButton() {
  byId('solve').disabled = !catalog || loadingPlayers || !selectedPlayerIds.size || Boolean(solveController);
  byId('solve-label').textContent = byId('breeding-pair').checked ? 'Find breeding pair' : 'Find breeding path';
  byId('pin-parent').disabled = loadingPlayers || !selectedPlayerIds.size;
}

function clearRoute() {
  displayedPath = undefined;
  byId('save-breeding-path').hidden = true;
  byId('saved-path-context').hidden = true;
  byId('surgery-legend').hidden = true;
  byId('missing-legend').hidden = true;
  byId('summary').hidden = true;
  byId('pal-details').hidden = true;
  scene.replaceChildren();
  if (tooltipAnchor) updatePassiveTooltip();
  routeSize = undefined;
}

function resetSearch(title, message) {
  solveController?.abort();
  solveController = undefined;
  clearRoute();
  byId('roster').textContent = '';
  showStatus(title, message);
  updateSolveButton();
}

function rosterSelection() {
  return { savePath: activeSave.path, playerIds: [...selectedPlayerIds], includeGuildBasePals: guildBases.checked };
}

allowSurgery.addEventListener('change', () => {
  byId('surgery-options').hidden = !allowSurgery.checked;
  surgeryGold.disabled = !allowSurgery.checked;
  surgeryImplants.disabled = !allowSurgery.checked;
});
showMissing.addEventListener('change', () => {
  byId('missing-options').hidden = !showMissing.checked;
  missingLimit.disabled = !showMissing.checked;
});

function parentName(parent) {
  return `${parent.species} ${genderLabel(parent.gender)} · Lv. ${parent.level}`;
}

function updateParentControl() {
  byId('pin-parent').textContent = pinnedParent ? `Pinned: ${parentName(pinnedParent)}` : 'Pin parent';
  byId('clear-parent').hidden = !pinnedParent;
}

function resetParentChoices() {
  parentRequest?.abort();
  parentRequest = undefined;
  parentChoices = undefined;
}

function clearPinnedParent() {
  pinnedParent = undefined;
  updateParentControl();
}

function createPassivePill(passive) {
  const label = element('span', 'saved-passive', passive);
  const marker = element('span', 'rank-marker');
  showPassiveRank(label, marker, passive);
  label.append(marker);
  return label;
}

function renderParentChoices() {
  const terms = normalize(parentSearch.value).split(/\s+/).filter(Boolean);
  const matching = parentChoices.filter(parent => {
    const text = normalize([parent.species, parent.nickname, parent.owner, parent.location, parent.guild, ...parent.passives].filter(Boolean).join(' '));
    return terms.every(term => {
      if (term === 'male' || term === 'female') return parent.gender.toLowerCase() === term;
      if (/^\d+$/.test(term)) return Number(term) === parent.level;
      return text.includes(term);
    });
  });
  const shown = matching.slice(0, 60);
  byId('parent-status').textContent = matching.length > shown.length ?
    `Showing the first ${shown.length} of ${matching.length.toLocaleString()} Pals. Search to narrow the list.` :
    matching.length ? `${matching.length} matching ${matching.length === 1 ? 'Pal' : 'Pals'}` : 'No matching parents.';
  const buttons = shown.map(parent => {
    const button = element('button', 'saved-path-row parent-option');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(parent.id === pinnedParent?.id));
    const info = element('span', 'parent-info');
    info.append(element('strong', '', parentName(parent)), element('span', 'saved-path-meta',
      [parent.nickname, parent.guild, parent.location, parent.owner].filter(Boolean).join(' · ')));
    button.append(createPortrait(parent, true), info);
    if (parent.passives.length) {
      const passives = element('span', 'saved-path-passives');
      passives.append(...parent.passives.map(createPassivePill));
      button.append(passives);
    }
    button.addEventListener('click', () => {
      pinnedParent = parent;
      updateParentControl();
      parentPicker.close();
      resetSearch('Parent pinned', `Find a path that uses ${parentName(parent)}.`);
    });
    return button;
  });
  byId('parent-list').replaceChildren(...buttons);
  byId('parent-list').scrollTop = 0;
  if (tooltipAnchor) updatePassiveTooltip();
}

byId('pin-parent').addEventListener('click', async () => {
  parentPicker.showModal();
  parentSearch.value = pinnedParent ? `${pinnedParent.species} ${pinnedParent.level}` : '';
  parentSearch.focus();
  if (parentChoices) { renderParentChoices(); return; }
  byId('parent-list').replaceChildren();
  byId('parent-status').textContent = 'Reading available parents…';
  const controller = new AbortController();
  parentRequest = controller;
  try {
    const data = await post('/api/parents', rosterSelection(), controller.signal);
    if (parentRequest !== controller) return;
    parentChoices = data.parents.sort((left, right) => left.species.localeCompare(right.species) || right.level - left.level || left.location.localeCompare(right.location));
    if (parentPicker.open) renderParentChoices();
  } catch (error) {
    if (parentRequest === controller) byId('parent-status').textContent = error.message;
  } finally {
    if (parentRequest === controller) parentRequest = undefined;
  }
});
parentSearch.addEventListener('input', () => { if (parentChoices) renderParentChoices(); });
byId('close-parent-picker').addEventListener('click', () => parentPicker.close());
parentPicker.addEventListener('close', () => {
  parentRequest?.abort();
  parentRequest = undefined;
});
byId('clear-parent').addEventListener('click', () => {
  clearPinnedParent();
  byId('pin-parent').focus();
  resetSearch('Choose a breeding target', 'Find a path using the selected roster.');
});
function renderSaveOptions() {
  const options = saves.map((save, index) => [String(index), save.name]);
  for (const select of [saveSelect, staffingSaveSelect]) {
    renderOptions(select, options);
    select.value = String(saves.indexOf(activeSave));
  }
}

function updatePlayerSummary() {
  const names = players.filter(player => selectedPlayerIds.has(player.id)).map(player => player.name);
  byId('player-count').textContent = `${names.length} selected`;
  byId('owner-name').textContent = names.length === 1 ? names[0] : names.length > 1 ? `${names.length} players` : 'Save roster';
  byId('owner-name').title = names.join(', ');
}

function renderPlayers() {
  const rows = players.map(player => {
    const row = element('label', 'player-option');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedPlayerIds.has(player.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selectedPlayerIds.add(player.id);
      else selectedPlayerIds.delete(player.id);
      activeSave.playerIds = [...selectedPlayerIds];
      clearPinnedParent();
      resetParentChoices();
      rememberSaves();
      updatePlayerSummary();
      resetSearch('Choose a breeding target', selectedPlayerIds.size ? 'Find a path using the selected roster.' : 'Select at least one player to search.');
    });
    row.append(checkbox, element('span', '', player.name), element('small', '', `Lv. ${player.level}`));
    return row;
  });
  byId('player-list').replaceChildren(...rows);
  updatePlayerSummary();
}

async function activateSave(save, availablePlayers) {
  const version = ++sourceVersion;
  activeSave = save;
  clearPinnedParent();
  resetParentChoices();
  players = [];
  selectedPlayerIds = new Set();
  loadingPlayers = true;
  guildBases.checked = save.includeGuildBasePals !== false;
  guildBases.disabled = true;
  renderSaveOptions();
  if (!staffingView.hidden) loadStaffing();
  renderPlayers();
  rememberSaves();
  const status = byId('save-status');
  if (!save.path && !catalog?.defaultSaveAvailable) {
    loadingPlayers = false;
    status.hidden = true;
    byId('add-save').closest('details').open = true;
    resetSearch('Add a Palworld save', 'Choose Add save under Save and players, then enter the folder containing Level.sav and Players.');
    return;
  }
  status.textContent = 'Reading players…';
  status.hidden = false;
  resetSearch('Loading players', `Reading the roster from ${save.name}.`);
  try {
    const loaded = availablePlayers ?? (await post('/api/players', { savePath: save.path })).players;
    if (version !== sourceVersion) return;
    players = loaded;
    const preferredName = normalize(catalog?.preferredPlayer ?? '');
    const defaultPlayer = players.find(player => preferredName && normalize(player.name ?? '') === preferredName) ?? (players.length === 1 ? players[0] : undefined);
    const availableIds = new Set(players.map(player => player.id));
    const savedIds = Array.isArray(save.playerIds) ? save.playerIds.filter(id => availableIds.has(id)) : null;
    const remembered = savedIds && (savedIds.length > 0 || save.playerIds.length === 0);
    selectedPlayerIds = new Set(remembered ? savedIds : defaultPlayer ? [defaultPlayer.id] : []);
    renderPlayers();
    status.textContent = 'No players found in this save.';
    status.hidden = players.length !== 0;
    if (!displayedPath) showStatus('Choose a breeding target', selectedPlayerIds.size ? 'Find a path using the selected roster.' : 'Select at least one player to search.');
  } catch (error) {
    if (version !== sourceVersion) return;
    status.textContent = error.message;
    if (!displayedPath) showStatus('Save could not load', error.message);
  } finally {
    if (version === sourceVersion) {
      loadingPlayers = false;
      guildBases.disabled = false;
      updateSolveButton();
    }
  }
}

saveSelect.addEventListener('change', () => activateSave(saves[Number(saveSelect.value)]));
staffingSaveSelect.addEventListener('change', () => activateSave(saves[Number(staffingSaveSelect.value)]));
guildBases.addEventListener('change', () => {
  activeSave.includeGuildBasePals = guildBases.checked;
  clearPinnedParent();
  resetParentChoices();
  rememberSaves();
  resetSearch('Choose a breeding target', selectedPlayerIds.size ? 'Find a path using the selected roster.' : 'Select at least one player to search.');
});
function openSavePicker() {
  byId('save-error').hidden = true;
  savePicker.showModal();
  byId('save-path').focus();
}
byId('add-save').addEventListener('click', openSavePicker);
byId('staffing-add-save').addEventListener('click', openSavePicker);
byId('close-save').addEventListener('click', () => savePicker.close());
byId('save-form').addEventListener('submit', async event => {
  event.preventDefault();
  const path = byId('save-path').value.trim().replace(/^"(.*)"$/, '$1');
  const name = byId('save-label').value.trim() || path.split(/[\\/]/).filter(Boolean).at(-1);
  const button = byId('register-save');
  const message = byId('save-error');
  if (button.disabled) return;
  if (!path) {
    message.textContent = 'Enter the full Windows path to the save folder.';
    message.hidden = false;
    return;
  }
  button.disabled = true;
  button.textContent = 'Reading save…';
  message.hidden = true;
  try {
    const result = await post('/api/players', { savePath: path });
    if (!result.players.length) throw new Error('No players found in this save.');
    let save = saves.find(entry => entry.path.toLowerCase() === path.toLowerCase());
    if (!save) { save = { path, name }; saves.push(save); }
    savePicker.close();
    byId('save-form').reset();
    await activateSave(save, result.players);
  } catch (error) {
    message.textContent = error.message;
    message.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = 'Add save';
  }
});

function renderOptions(select, entries) {
  select.replaceChildren(...entries.map(([value, label]) => {
    const option = element('option', '', label);
    option.value = value;
    return option;
  }));
  select.disabled = entries.length === 0;
}

function setStaffingStatus(message, error = false) {
  const status = byId('staffing-status');
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('error', error);
}

function staffingSelection() {
  const guild = staffingData?.guilds.find(entry => entry.id === staffingGuildSelect.value);
  const base = guild?.bases.find(entry => entry.id === staffingBaseSelect.value);
  return { guild, base };
}

async function loadStaffing(refresh = false) {
  const save = activeSave;
  const previousGuild = staffingSource === save ? staffingGuildSelect.value : '';
  const previousBase = staffingSource === save ? staffingBaseSelect.value : '';
  if (!refresh && staffingSource === save && (staffingData || staffingRequest)) return;
  if (staffingSource !== save) excludedStaffingPalboxes.clear();
  staffingRequest?.abort();
  staffingRequest = undefined;
  staffingSource = save;
  staffingData = undefined;
  staffingWorkerId = '';
  byId('staffing-results').hidden = true;
  byId('staffing-map-panel').hidden = true;
  byId('staffing-snapshot').hidden = true;
  renderOptions(staffingGuildSelect, []);
  renderOptions(staffingBaseSelect, []);
  staffingRename.disabled = true;
  const reload = byId('staffing-reload');
  reload.disabled = !save.path && !catalog?.defaultSaveAvailable;
  if (reload.disabled) {
    setStaffingStatus('Add a server backup to see its guilds and bases.');
    return;
  }
  const controller = new AbortController();
  staffingRequest = controller;
  setStaffingStatus(`Reading base staffing from ${save.name}…`);
  try {
    const data = await post('/api/base-staffing', { savePath: save.path }, controller.signal);
    if (staffingRequest !== controller) return;
    staffingData = data;
    renderOptions(staffingGuildSelect, data.guilds.map(guild => [guild.id, guild.name || 'Unnamed guild']));
    const hasBases = data.guilds.find(guild => guild.bases.length);
    if (data.guilds.some(guild => guild.id === previousGuild)) staffingGuildSelect.value = previousGuild;
    else if (hasBases) staffingGuildSelect.value = hasBases.id;
    if (data.savedAt) {
      const snapshot = byId('staffing-snapshot');
      snapshot.textContent = `Backup modified ${new Date(data.savedAt).toLocaleString()}`;
      snapshot.hidden = false;
    }
    renderStaffingGuild(previousBase);
  } catch (error) {
    if (staffingRequest === controller) setStaffingStatus(error.message || 'The staffing data could not be read.', true);
  } finally {
    if (staffingRequest === controller) staffingRequest = undefined;
  }
}

function displayBaseName(id, number) {
  return baseNames.get(id) ?? `Base ${number}`;
}

function renderStaffingBaseOptions(guild, previousBase) {
  renderOptions(staffingBaseSelect, (guild?.bases ?? []).map((base, index) => {
    const point = baseMapPoint(base);
    return [base.id, `${displayBaseName(base.id, index + 1)}${point ? ` · ${formatBasePoint(point)}` : ''}`];
  }));
  if (guild?.bases.some(base => base.id === previousBase)) staffingBaseSelect.value = previousBase;
}

function renderStaffingGuild(previousBase = '') {
  const { guild } = staffingSelection();
  renderStaffingBaseOptions(guild, previousBase);
  renderStaffingBase();
}

function saveBaseName(name) {
  const selection = staffingSelection();
  const { guild, base } = selection;
  if (!base) return;
  if (name) baseNames.set(base.id, name);
  else baseNames.delete(base.id);
  try { localStorage.setItem(baseNameStorageKey, JSON.stringify(Object.fromEntries(baseNames))); } catch { /* Keep the name for this session. */ }
  renderStaffingBaseOptions(guild, base.id);
  syncBaseMap(selection);
  baseNameDialog.close();
}

function staffingPalName(pal) {
  return pal.nickname && pal.nickname !== pal.species ? `${pal.nickname} (${pal.species})` : pal.species;
}

function staffingIdentity(pal, detail) {
  const row = element('div', 'staffing-pal-heading');
  const name = element('div');
  name.append(element('strong', '', staffingPalName(pal)), element('small', '', detail));
  row.append(createPortrait(pal, true), name);
  return row;
}

function appendStaffingPassives(card, passives) {
  if (!passives.length) return;
  const row = element('span', 'saved-path-passives');
  row.append(...passives.map(createPassivePill));
  card.append(row);
}

const suitability = (pal, role) => pal.work[role] ?? 0;
const isWorkDisabled = (pal, role) => pal.disabledWork.includes(role);
const enabledSuitability = (pal, role) => isWorkDisabled(pal, role) ? 0 : suitability(pal, role);

function createStaffingWork(pal) {
  const row = element('span', 'staffing-work');
  for (const [role, label] of Object.entries(workRoles)) {
    const level = suitability(pal, role);
    if (!level) continue;
    const disabled = isWorkDisabled(pal, role);
    const badge = element('span', 'staffing-skill', `${label} ${level}${disabled ? ' · off' : ''}`);
    badge.dataset.workRole = role;
    badge.classList.toggle('work-disabled', disabled);
    badge.classList.toggle('active', role === staffingRole);
    row.append(badge);
  }
  if (!row.childElementCount) row.append(element('span', 'form-hint', 'No work suitability listed'));
  return row;
}

function baseMapPoint(base) {
  if (![base.x, base.y].every(Number.isFinite)) return;
  // The save stores its world axes swapped relative to the in-game map.
  return { x: (base.y - 157935) / 459, y: (base.x + 123930) / 459 };
}

function formatBasePoint({ x, y }) {
  return `X ${Math.round(x).toLocaleString()}, Y ${Math.round(y).toLocaleString()}`;
}

function fitBaseMap(points = baseMapPins) {
  if (!points.length) points = baseMapLandmarks;
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  baseMapCamera = { x: (left + right) / 2, y: (bottom + top) / 2, span: Math.max(right - left, top - bottom, 160) * 1.24 };
  drawBaseMap();
}

function terrainCorners(region) {
  return [baseMapPoint({ x: region.south, y: region.west }), baseMapPoint({ x: region.north, y: region.east })];
}

function fitBaseWorld(regions = baseTerrain) {
  fitBaseMap([...baseMapPins, ...regions.flatMap(terrainCorners)]);
}

function prepareBaseTerrain() {
  if (baseTerrainLayers) return;
  const status = byId('base-map-terrain-status');
  status.textContent = 'Loading terrain…';
  baseTerrainLayers = baseTerrain.map(region => {
    const image = element('img');
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    image.referrerPolicy = 'no-referrer';
    image.hidden = true;
    const [southwest, northeast] = terrainCorners(region);
    const layer = { image, southwest, northeast, state: 'loading' };
    function finish(state) {
      layer.state = state;
      image.hidden = state !== 'ready';
      drawBaseMap();
      if (baseTerrainLayers.some(entry => entry.state === 'loading')) return;
      const failed = baseTerrainLayers.filter(entry => entry.state === 'error').length;
      status.textContent = !failed ? '' : failed === baseTerrainLayers.length ? 'Terrain unavailable. Showing the coordinate grid.' : 'Some terrain could not be loaded.';
    }
    image.addEventListener('load', () => finish('ready'), { once: true });
    image.addEventListener('error', () => finish('error'), { once: true });
    image.src = baseTerrainSource + region.file;
    return layer;
  });
  byId('base-map-terrain').replaceChildren(...baseTerrainLayers.map(layer => layer.image));
}

function baseMapFrame() {
  const { clientWidth: width, clientHeight: height } = baseMap;
  if (!baseMapCamera || !width || !height) return;
  const scale = Math.min(width, height) / baseMapCamera.span;
  return {
    width, height, scale,
    left: width / 2 - baseMapCamera.x * scale,
    top: height / 2 + baseMapCamera.y * scale,
  };
}

function drawBaseMap() {
  const frame = baseMapFrame();
  if (!frame) return;
  const { width, height, scale, left, top } = frame;
  for (const { image, southwest, northeast } of baseTerrainLayers ?? []) {
    image.style.left = `${left + southwest.x * scale}px`;
    image.style.top = `${top - northeast.y * scale}px`;
    image.style.width = `${(northeast.x - southwest.x) * scale}px`;
    image.style.height = `${(northeast.y - southwest.y) * scale}px`;
  }
  const desired = 78 / scale;
  const unit = 10 ** Math.floor(Math.log10(desired));
  const step = [1, 2, 5, 10].map(value => value * unit).find(value => value >= desired);
  baseMap.style.setProperty('--base-map-grid', `${step * scale}px`);
  baseMap.style.backgroundPosition = `${left}px ${top}px, ${left}px ${top}px, center`;

  const ticks = [];
  for (let value = Math.ceil(-left / scale / step) * step; value * scale + left < width - 24; value += step) {
    const x = value * scale + left;
    if (x < 50) continue;
    const label = element('span', 'base-map-tick east-west', value.toLocaleString());
    label.style.left = `${x}px`;
    ticks.push(label);
  }
  for (let value = Math.floor(top / scale / step) * step; top - value * scale < height - 29; value -= step) {
    const y = top - value * scale;
    if (y < 18) continue;
    const label = element('span', 'base-map-tick north-south', value.toLocaleString());
    label.style.top = `${y}px`;
    ticks.push(label);
  }
  byId('base-map-ticks').replaceChildren(...ticks);

  for (const { x, y, node } of [...baseMapLandmarks, ...baseMapPins]) {
    const px = left + x * scale;
    const py = top - y * scale;
    node.hidden = px < 17 || py < 16 || px > width - 17 || py > height - 18;
    node.style.left = `${px}px`;
    node.style.top = `${py}px`;
  }
}

function syncBaseMap({ guild, base }) {
  const scope = baseMapAll.checked ? '' : guild?.id ?? '';
  const rebuild = baseMapSnapshot !== staffingData || baseMapScope !== scope;
  byId('staffing-map-panel').hidden = !staffingData?.guilds.length;
  if (!staffingData?.guilds.length) return;
  prepareBaseTerrain();

  if (rebuild) {
    const newSave = baseMapSnapshot !== staffingData;
    baseMapSnapshot = staffingData;
    baseMapScope = scope;
    baseMapPins = staffingData.guilds.filter(entry => !scope || entry.id === scope).flatMap(entry => entry.bases.flatMap((location, index) => {
      const point = baseMapPoint(location);
      if (!point) return [];
      const node = element('button', 'base-map-pin', index + 1);
      node.type = 'button';
      node.addEventListener('click', () => {
        if (staffingGuildSelect.value === entry.id) {
          staffingBaseSelect.value = location.id;
          renderStaffingBase();
        } else {
          staffingGuildSelect.value = entry.id;
          renderStaffingGuild(location.id);
        }
      });
      return [{ ...point, node, guildId: entry.id, guildName: entry.name || 'Unnamed guild', baseId: location.id, number: index + 1 }];
    }));
    byId('base-map-pins').replaceChildren(...baseMapPins.map(pin => pin.node));
    if (newSave && !scope) fitBaseWorld([baseTerrain[0]]);
    else fitBaseMap();
  }

  const selected = baseMapPins.find(pin => pin.guildId === guild?.id && pin.baseId === base?.id);
  for (const pin of baseMapPins) {
    pin.node.title = `${pin.guildName} · ${displayBaseName(pin.baseId, pin.number)} · ${formatBasePoint(pin)}`;
    pin.node.setAttribute('aria-label', pin.node.title);
    pin.node.setAttribute('aria-pressed', String(pin === selected));
    pin.node.classList.toggle('other-guild', pin.guildId !== guild?.id);
  }
  byId('base-map-empty').hidden = baseMapPins.length > 0;
  byId('base-map-selection').textContent = selected?.node.title ?? `${baseMapPins.length} mapped ${baseMapPins.length === 1 ? 'base' : 'bases'}`;
  if (selected?.node.hidden && baseMapCamera) {
    baseMapCamera.x = selected.x;
    baseMapCamera.y = selected.y;
    drawBaseMap();
  }
}

function zoomBaseMap(factor, x, y) {
  const frame = baseMapFrame();
  if (!frame) return;
  const oldSpan = baseMapCamera.span;
  const span = Math.max(40, Math.min(8000, oldSpan / factor));
  const shift = (oldSpan - span) / Math.min(frame.width, frame.height);
  if (x != null && y != null) {
    baseMapCamera.x += (x - frame.width / 2) * shift;
    baseMapCamera.y -= (y - frame.height / 2) * shift;
  }
  baseMapCamera.span = span;
  drawBaseMap();
}

new ResizeObserver(drawBaseMap).observe(baseMap);
baseMapAll.addEventListener('change', () => syncBaseMap(staffingSelection()));
byId('base-map-fit').addEventListener('click', () => fitBaseMap());
byId('base-map-world').addEventListener('click', () => fitBaseWorld());
byId('base-map-zoom-out').addEventListener('click', () => zoomBaseMap(0.8));
byId('base-map-zoom-in').addEventListener('click', () => zoomBaseMap(1.25));
baseMap.addEventListener('wheel', event => {
  event.preventDefault();
  const rect = baseMap.getBoundingClientRect();
  zoomBaseMap(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });
baseMap.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('button') || baseMapDrag || !baseMapCamera) return;
  baseMapDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  baseMap.setPointerCapture(event.pointerId);
  baseMap.classList.add('is-dragging');
});
baseMap.addEventListener('pointermove', event => {
  if (baseMapDrag?.id !== event.pointerId) return;
  const frame = baseMapFrame();
  if (!frame) return;
  baseMapCamera.x -= (event.clientX - baseMapDrag.x) / frame.scale;
  baseMapCamera.y += (event.clientY - baseMapDrag.y) / frame.scale;
  Object.assign(baseMapDrag, { x: event.clientX, y: event.clientY });
  drawBaseMap();
});
baseMap.addEventListener('lostpointercapture', () => {
  baseMapDrag = undefined;
  baseMap.classList.remove('is-dragging');
});

function renderStaffingBase() {
  const { guild, base } = staffingSelection();
  staffingRename.disabled = !base;
  syncBaseMap({ guild, base });
  staffingWorkerId = '';
  byId('staffing-results').hidden = !base;
  setStaffingStatus(base ? '' : guild ? 'This guild has no bases in the backup.' : 'No guilds found in this backup.');
  if (!base) return;

  const { workers } = base;
  renderStaffingPalboxes(guild);
  byId('staffing-worker-count').textContent = `${workers.length} assigned`;
  byId('staffing-work-source').textContent = staffingData.savedWorkSettings
    ? 'Levels include saved upgrades. Jobs turned off in the backup are excluded from coverage.'
    : 'Saved upgrades could not be read. Showing catalog levels and max-rank bonuses.';
  byId('staffing-roles').replaceChildren(...Object.entries(workRoles).map(([role, label]) => {
    const levels = workers.map(pal => enabledSuitability(pal, role)).filter(Boolean);
    const button = element('button', `staffing-role${levels.length ? '' : ' uncovered'}`);
    button.type = 'button';
    button.dataset.role = role;
    button.append(element('strong', '', label), element('small', '', levels.length
      ? `Lv. ${Math.max(...levels)} · ${levels.length} ${levels.length === 1 ? 'Pal' : 'Pals'}` : 'Unstaffed'));
    button.addEventListener('click', () => { staffingRole = role; updateStaffingComparison(); });
    return button;
  }));
  byId('staffing-workers').replaceChildren(...(workers.length ? workers.map(pal => {
    const button = element('button', 'staffing-pal staffing-worker');
    button.type = 'button';
    button.dataset.worker = pal.id;
    button.append(staffingIdentity(pal, [`Lv. ${pal.level}`, Number.isInteger(pal.slot) && pal.slot >= 0 ? `Slot ${pal.slot + 1}` : '', pal.owner].filter(Boolean).join(' · ')));
    button.append(createStaffingWork(pal));
    appendStaffingPassives(button, pal.passives);
    button.addEventListener('click', () => {
      staffingWorkerId = staffingWorkerId === pal.id ? '' : pal.id;
      if (staffingWorkerId && !enabledSuitability(pal, staffingRole)) {
        staffingRole = Object.keys(workRoles).reduce((strongest, role) => enabledSuitability(pal, role) > enabledSuitability(pal, strongest) ? role : strongest, staffingRole);
      }
      updateStaffingComparison();
    });
    return button;
  }) : [element('p', 'picker-empty', 'No Pals assigned to this base.')]));
  updateStaffingComparison();
}

function updateStaffingComparison() {
  staffingLimit = staffingPageSize;
  for (const button of byId('staffing-roles').children) button.setAttribute('aria-pressed', String(button.dataset.role === staffingRole));
  for (const button of byId('staffing-workers').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.worker === staffingWorkerId));
    for (const badge of button.querySelectorAll('[data-work-role]')) badge.classList.toggle('active', badge.dataset.workRole === staffingRole);
  }
  byId('staffing-clear-worker').hidden = !staffingWorkerId;
  if (byId('staffing-builds-panel').hidden) renderStaffingReplacements();
  else renderStaffingBuilds();
}

function showStaffingBuilds(show) {
  byId('staffing-builds-panel').hidden = !show;
  byId('staffing-storage-panel').hidden = show;
  byId('staffing-show-builds').setAttribute('aria-pressed', String(show));
  byId('staffing-show-storage').setAttribute('aria-pressed', String(!show));
  updateStaffingComparison();
}

function planStaffingBuild(build, guild) {
  const pal = catalog.palIndex.find(entry => entry.key === build.key);
  if (!pal) return;
  if (!selectedPlayerIds.size) {
    const members = new Set(guild.memberIds);
    selectedPlayerIds = new Set(players.filter(player => members.has(player.id)).map(player => player.id));
    renderPlayers();
  }
  selectPal(pal);
  selectedPassives.fill('');
  const passives = build.passives.filter(passive => catalog.passives.includes(passive)).slice(0, 4);
  selectedPassives.splice(0, passives.length, ...passives);
  updatePassives();
  byId('breeding-pair').checked = false;
  byId('input-error').hidden = true;
  showStaffing(false);
  resetSearch(`${pal.name} worker build`, selectedPlayerIds.size ? 'Review the suggested passives, then find a breeding path.' : 'Select players to find a breeding path.');
  if (!selectedPlayerIds.size) byId('save-select').closest('details').open = true;
  (byId('solve').disabled ? byId('save-select') : byId('solve')).focus();
}

function renderStaffingBuilds() {
  const { guild, base } = staffingSelection();
  if (!base) return;
  const builds = staffingData.recommendations?.[staffingRole] ?? [];
  const profile = staffingRole === 'Transporting' ? 'Movement-speed build' : 'Work-speed build';
  const ranch = staffingRole === 'Farming' ? ' Choose a species for the item you want it to produce.' : '';
  byId('staffing-build-note').textContent = `${workRoles[staffingRole]} · ${profile} · Ranked by base suitability.${ranch}`;
  const cards = builds.map(build => {
    const card = element('article', 'staffing-pal');
    const head = element('div', 'staffing-heading');
    head.append(staffingIdentity({ ...build, species: build.name }, [`#${build.number}`, build.nocturnal ? 'Naturally nocturnal' : ''].filter(Boolean).join(' · ')),
      element('span', 'staffing-gain', `Base Lv. ${build.level}`));
    card.append(head);
    appendStaffingPassives(card, build.passives);
    const button = element('button', 'path-action staffing-build-action', 'Plan breeding');
    button.type = 'button';
    button.setAttribute('aria-label', `Plan breeding for ${build.name}`);
    button.disabled = !catalog?.palIndex.some(pal => pal.key === build.key);
    button.addEventListener('click', () => planStaffingBuild(build, guild));
    card.append(button);
    return card;
  });
  byId('staffing-builds').replaceChildren(...(cards.length ? cards : [element('p', 'picker-empty', 'No breedable workers were found for this job.')]));
}

function renderStaffingReplacements() {
  const { guild, base } = staffingSelection();
  if (!base) return;
  const worker = base.workers.find(pal => pal.id === staffingWorkerId);
  const levelForRole = pal => suitability(pal, staffingRole);
  const baseline = worker ? levelForRole(worker) : Math.max(0, ...base.workers.map(pal => enabledSuitability(pal, staffingRole)));
  const storage = staffingStorage.value;
  const candidates = guild.reserves.filter(pal => (storage === 'any' || pal.location === storage) &&
      !excludedStaffingPalboxes.has(pal.palboxOwnerId) && levelForRole(pal) > baseline)
    .sort((a, b) => levelForRole(b) - levelForRole(a) || Number(isWorkDisabled(a, staffingRole)) - Number(isWorkDisabled(b, staffingRole)) ||
      a.species.localeCompare(b.species) || a.slot - b.slot);
  const comparison = worker ? staffingPalName(worker) : 'best assigned level';
  const comparisonLevel = baseline ? `Lv. ${baseline}` : 'uncovered';
  byId('staffing-comparison').textContent = `${workRoles[staffingRole]} · ${comparison} ${comparisonLevel} · ${candidates.length} ${candidates.length === 1 ? 'upgrade' : 'upgrades'}`;
  const cards = candidates.slice(0, staffingLimit).map(pal => {
    const card = element('article', 'staffing-pal');
    const head = element('div', 'staffing-heading');
    const location = pal.location === 'Palbox' ? 'Palbox' : 'Dimensional storage';
    head.append(staffingIdentity(pal, [`Lv. ${pal.level}`, pal.owner, location, Number.isInteger(pal.slot) && pal.slot >= 0 ? `Slot ${pal.slot + 1}` : ''].filter(Boolean).join(' · ')),
      element('span', 'staffing-gain', `Lv. ${levelForRole(pal)} · +${levelForRole(pal) - baseline}`));
    card.append(head, createStaffingWork(pal));
    if (isWorkDisabled(pal, staffingRole)) card.append(element('p', 'form-hint', `Enable ${workRoles[staffingRole]} when assigning this Pal.`));
    appendStaffingPassives(card, pal.passives);
    return card;
  });
  byId('staffing-replacements').replaceChildren(...(cards.length ? cards : [element('p', 'picker-empty', 'No Pals with a higher suitability level in the selected storage.')]));
  byId('staffing-more').hidden = candidates.length <= staffingLimit;
}

function showStaffing(show) {
  staffingView.hidden = !show;
  byId('breeding-view').hidden = show;
  byId('open-staffing').setAttribute('aria-pressed', String(show));
  byId('open-breeding').setAttribute('aria-pressed', String(!show));
  if (show) { renderSaveOptions(); loadStaffing(); }
  else if (routeSize) fit();
}

function updateStaffingPalboxSummary() {
  const choices = [...staffingPalboxOptions.querySelectorAll('input')];
  const selected = choices.filter(choice => choice.checked).length;
  byId('staffing-palboxes').hidden = staffingStorage.value === 'DimensionalPalStorage' || choices.length === 0;
  byId('staffing-palbox-count').textContent = `${selected} of ${choices.length} selected`;
}

function renderStaffingPalboxes(guild) {
  const owners = new Map();
  for (const pal of guild.reserves) {
    if (pal.palboxOwnerId) owners.set(pal.palboxOwnerId, pal.owner || 'Unnamed player');
  }
  staffingPalboxOptions.replaceChildren(...[...owners].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => {
    const label = element('label', 'player-option');
    const choice = element('input');
    choice.type = 'checkbox';
    choice.value = id;
    choice.checked = !excludedStaffingPalboxes.has(id);
    choice.addEventListener('change', () => {
      if (choice.checked) excludedStaffingPalboxes.delete(id);
      else excludedStaffingPalboxes.add(id);
      updateStaffingPalboxSummary();
      updateStaffingComparison();
    });
    label.append(choice, element('span', '', name));
    return label;
  }));
  updateStaffingPalboxSummary();
}

function selectStaffingPalboxes(checked) {
  for (const choice of staffingPalboxOptions.querySelectorAll('input')) {
    choice.checked = checked;
    if (checked) excludedStaffingPalboxes.delete(choice.value);
    else excludedStaffingPalboxes.add(choice.value);
  }
  updateStaffingPalboxSummary();
  updateStaffingComparison();
}

byId('open-staffing').addEventListener('click', () => showStaffing(true));
byId('open-breeding').addEventListener('click', () => showStaffing(false));
byId('staffing-reload').addEventListener('click', () => loadStaffing(true));
byId('staffing-show-builds').addEventListener('click', () => showStaffingBuilds(true));
byId('staffing-show-storage').addEventListener('click', () => showStaffingBuilds(false));
staffingGuildSelect.addEventListener('change', () => renderStaffingGuild());
staffingBaseSelect.addEventListener('change', renderStaffingBase);
staffingRename.addEventListener('click', () => {
  const { base } = staffingSelection();
  if (!base) return;
  baseNameInput.setCustomValidity('');
  baseNameInput.value = baseNames.get(base.id) ?? '';
  baseNameInput.placeholder = `Base ${staffingBaseSelect.selectedIndex + 1}`;
  byId('reset-base-name').hidden = !baseNames.has(base.id);
  baseNameDialog.showModal();
  baseNameInput.focus();
  baseNameInput.select();
});
byId('close-base-name').addEventListener('click', () => baseNameDialog.close());
byId('reset-base-name').addEventListener('click', () => saveBaseName(''));
baseNameInput.addEventListener('input', () => baseNameInput.setCustomValidity(''));
byId('base-name-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = baseNameInput.value.trim().slice(0, 60);
  if (name) saveBaseName(name);
  else {
    baseNameInput.setCustomValidity('Enter a base name.');
    baseNameInput.reportValidity();
  }
});
staffingStorage.addEventListener('change', () => {
  updateStaffingPalboxSummary();
  updateStaffingComparison();
});
byId('staffing-palboxes-all').addEventListener('click', () => selectStaffingPalboxes(true));
byId('staffing-palboxes-none').addEventListener('click', () => selectStaffingPalboxes(false));
byId('staffing-clear-worker').addEventListener('click', () => {
  staffingWorkerId = '';
  updateStaffingComparison();
  [...byId('staffing-roles').children].find(button => button.dataset.role === staffingRole)?.focus();
});
byId('staffing-more').addEventListener('click', () => {
  staffingLimit += staffingPageSize;
  renderStaffingReplacements();
});

function applyTransform() {
  scene.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`;
  byId('zoom').textContent = `${Math.round(transform.scale * 100)}%`;
  if (tooltipAnchor) updatePassiveTooltip();
}

function fit() {
  if (!routeSize) return;
  const { clientWidth: width, clientHeight: height } = viewport;
  const scale = Math.max(.12, Math.min(1.08, (width - 40) / routeSize.width, (height - 40) / routeSize.height));
  transform = { scale, x: (width - routeSize.width * scale) / 2, y: (height - routeSize.height * scale) / 2 };
  applyTransform();
}

function zoomBy(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  if (!routeSize) return;
  const scale = Math.max(.12, Math.min(2.5, transform.scale * factor));
  const ratio = scale / transform.scale;
  transform = { scale, x: x - (x - transform.x) * ratio, y: y - (y - transform.y) * ratio };
  applyTransform();
}

byId('fit').addEventListener('click', fit);
byId('zoom-in').addEventListener('click', () => zoomBy(1.2));
byId('zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
viewport.addEventListener('wheel', event => {
  if (!routeSize) return;
  event.preventDefault();
  const bounds = viewport.getBoundingClientRect();
  zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12, event.clientX - bounds.left, event.clientY - bounds.top);
}, { passive: false });
viewport.addEventListener('pointerdown', event => {
  if (!routeSize || event.button !== 0 || event.target.closest('button')) return;
  viewport.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, x: event.clientX - transform.x, y: event.clientY - transform.y };
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  transform.x = event.clientX - drag.x;
  transform.y = event.clientY - drag.y;
  applyTransform();
});
viewport.addEventListener('lostpointercapture', () => { drag = undefined; viewport.classList.remove('dragging'); });
window.addEventListener('resize', fit);

function genderLabel(gender) {
  return ({ MALE: 'Male', FEMALE: 'Female', WILDCARD: 'Either sex', OPPOSITE_WILDCARD: 'Opposite sex to partner' })[gender] ?? gender;
}

function selectCard(button, pal) {
  scene.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-pressed', 'true');
  const details = byId('pal-details');
  const lines = [pal.owner && `Recorded owner · ${pal.owner}`, pal.guild && `Guild base · ${pal.guild}`, pal.nickname && `Nickname · ${pal.nickname}`, pal.location, pal.container && `Base container · ${pal.container}`,
    pal.eggs && `About ${pal.eggs} eggs for this pairing`, pal.type === 'choice' && 'Use either owned option, with the opposite sex from its paired parent.',
    pal.randomPassive && 'The solver allows an additional random passive at this step.'];
  details.replaceChildren(element('h2', '', pal.species), ...lines.filter(Boolean).map(line => element('p', '', line)));
  if (pal.type === 'missing') {
    details.append(element('p', '', 'Catch this parent and match its listed sex and passives.'));
    if (pal.captures > 1) details.append(element('p', '', `About ${pal.captures} captures to get the required sex.`));
  }
  for (const operation of pal.operations ?? []) {
    let change = operation.remove ? `Replace ${operation.remove} with ${operation.add}` : `Add ${operation.add}`;
    if (operation.remove === '(Random)') change = `Replace the extra passive with ${operation.add}`;
    const cost = [`${operation.gold.toLocaleString()} gold`];
    if (operation.item) cost.push(operation.item.consumable ? `Use ${operation.item.name}` : `Requires ${operation.item.name} unlock`);
    const line = element('p', 'passive-detail');
    line.append(element('strong', '', change), element('span', '', cost.join(' · ')));
    details.append(line);
  }
  for (const passive of pal.passives) {
    const skill = passiveDetails.get(normalize(passive));
    if (!skill?.description) continue;
    const effect = element('p', 'passive-detail');
    effect.append(element('strong', '', passive), element('span', '', skill.description));
    details.append(effect);
  }
  details.hidden = false;
}

function createCard(pal, required, root, combinedRoster, pinnedId) {
  const isPinned = Boolean(pinnedId && pal.id === pinnedId);
  const card = element('button', `card ${root ? 'target' : pal.type}${isPinned ? ' pinned' : ''}`);
  card.type = 'button';
  card.setAttribute('aria-pressed', 'false');
  const top = element('div', 'card-top');
  const portrait = createPortrait(pal);
  const text = element('div');
  const level = pal.level ? `Lv. ${pal.level}` : pal.minWildLevel ? `Wild Lv. ${pal.minWildLevel}–${pal.maxWildLevel ?? pal.minWildLevel}` : '';
  const meta = [pal.number && `#${pal.number}`, genderLabel(pal.gender), level].filter(Boolean).join(' · ');
  text.append(element('span', 'card-name', pal.species), element('span', 'card-meta', meta));
  top.append(portrait, text);
  const traits = element('div', 'traits');
  for (const trait of pal.passives) {
    const chip = element('span', `trait${required.includes(trait) ? ' required' : ''}`);
    const marker = element('span', 'rank-marker');
    showPassiveRank(chip, marker, trait);
    chip.append(element('span', 'trait-name', trait), marker);
    traits.append(chip);
  }
  const bottom = element('div', 'card-bottom');
  const badges = { breed: 'BREED FIRST', owned: 'OWNED', choice: 'CHOOSE ONE', surgery: 'PAL SURGERY', missing: 'CATCH FIRST' };
  const targetBadges = { owned: 'TARGET · OWNED', surgery: 'TARGET · SURGERY', missing: 'TARGET · CATCH' };
  const badge = isPinned ? 'PINNED PARENT' : root ? (targetBadges[pal.type] ?? 'TARGET') : badges[pal.type];
  let location = pal.eggs ? `~${pal.eggs} eggs` : pal.sharedBase ? `${pal.guild} base` :
    combinedRoster && pal.owner ? pal.owner : pal.location?.replace('DimensionalPalStorage', 'DPS');
  if (pal.operations?.length) {
    const gold = pal.operations.reduce((total, operation) => total + operation.gold, 0);
    location = gold ? `${gold.toLocaleString()} gold` : `${pal.operations.length} passive ${pal.operations.length === 1 ? 'change' : 'changes'}`;
  }
  const caption = element('span', 'card-location', location);
  if (pal.location) caption.title = pal.location;
  bottom.append(element('strong', '', badge), caption);
  card.append(top, traits, bottom);
  card.addEventListener('click', () => selectCard(card, pal));
  return card;
}

function drawRoute(route, passives, combinedRoster, pinnedId) {
  let leaf = 0;
  let maxDepth = 0;
  const cards = [];
  const links = [];
  function line(x, y, width, height) {
    const connector = element('div', 'connector');
    Object.assign(connector.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    links.push(connector);
  }
  function place(pal, depth) {
    maxDepth = Math.max(depth, maxDepth);
    const children = pal.children.map(child => place(child, depth + 1));
    const x = children.length ? (children[0] + children.at(-1)) / 2 : leaf++ * columnWidth + cardWidth / 2;
    const y = depth * rowHeight;
    const card = createCard(pal, passives, depth === 0, combinedRoster, pinnedId);
    card.style.left = `${x - cardWidth / 2}px`;
    card.style.top = `${y}px`;
    cards.push(card);
    if (children.length) {
      const gap = rowHeight - cardHeight;
      const bend = y + cardHeight + gap / 2;
      line(x, y + cardHeight, 2, gap / 2);
      line(children[0], bend, children.at(-1) - children[0] + 2, 2);
      for (const childX of children) line(childX, bend, 2, gap / 2);
    }
    return x;
  }
  if (route.type === 'pair') {
    place(route.children[0], 0);
    leaf += 0.35;
    place(route.children[1], 0);
  } else {
    place(route, 0);
  }
  routeSize = { width: (leaf - 1) * columnWidth + cardWidth, height: maxDepth * rowHeight + cardHeight };
  scene.replaceChildren(...links, ...cards);
  fit();
}

function showSavedContext(saved) {
  const context = byId('saved-path-context');
  context.textContent = `Saved path · ${saved.name} · ${saved.source.saveName}`;
  context.hidden = false;
  byId('save-breeding-path').hidden = true;
}

function displayPath(result, source, saved) {
  clearRoute();
  displayedPath = { result, source };
  const summary = byId('summary');
  const eggs = element('div');
  eggs.append(element('strong', '', result.eggs ? `~${result.eggs.toLocaleString()}` : '0'), element('span', '', 'Estimated eggs'));
  const steps = element('div');
  steps.append(element('strong', '', result.steps), element('span', '', 'Breeding steps'));
  summary.replaceChildren(eggs, steps);
  if (result.route.type === 'pair') {
    const pair = element('div', 'pair-summary');
    pair.append(element('strong', '', `${result.target} breeding pair`), element('span', '', 'Male + female'));
    summary.prepend(pair);
  }
  const surgery = result.surgery;
  if (surgery?.operations) {
    const costs = element('div', 'surgery-summary');
    costs.append(element('strong', '', `Pal Surgery · ${surgery.gold.toLocaleString()} gold`));
    for (const implant of surgery.consumables) costs.append(element('span', '', `Use ${implant.count} × ${implant.name}`));
    for (const implant of surgery.unlocks) costs.append(element('span', '', `Unlock: ${implant}`));
    summary.append(costs);
    byId('surgery-legend').hidden = false;
  }
  if (result.missingPals?.length) {
    const missing = element('div', 'surgery-summary missing-summary');
    missing.append(element('strong', '', `${result.missingPals.length} ${result.missingPals.length === 1 ? 'Pal' : 'Pals'} to catch`));
    for (const pal of result.missingPals) missing.append(element('span', '', `${pal.species} · ${genderLabel(pal.gender)}`));
    summary.append(missing);
    byId('missing-legend').hidden = false;
  }
  summary.hidden = false;
  byId('status').hidden = true;
  drawRoute(result.route, result.passives, source.playerCount > 1, result.pinnedParent?.id);
  if (saved) showSavedContext(saved);
  else byId('save-breeding-path').hidden = false;
}

const savePathPicker = byId('save-path-picker');
const savedPathsPicker = byId('saved-paths-picker');
const savedPathsStatus = byId('saved-paths-status');
const savedPathList = byId('saved-path-list');
let pathToSave;
let listRequest = 0;

byId('save-breeding-path').addEventListener('click', () => {
  pathToSave = displayedPath;
  if (!pathToSave) return;
  const { target, route } = pathToSave.result;
  byId('path-name').value = route.type === 'pair' ? `${target} breeding pair` : target;
  byId('path-save-error').hidden = true;
  savePathPicker.showModal();
  byId('path-name').select();
});
byId('close-save-path').addEventListener('click', () => savePathPicker.close());
byId('save-path-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = byId('confirm-save-path');
  if (!pathToSave || button.disabled) return;
  const captured = pathToSave;
  const name = byId('path-name').value.trim();
  const errorMessage = byId('path-save-error');
  errorMessage.hidden = true;
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const saved = await post('/api/saved-paths', { name, ...captured });
    if (displayedPath === captured) showSavedContext(saved);
    savePathPicker.close();
    byId('open-saved-paths').focus();
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = 'Save path';
  }
});

async function reopenPath(path, row) {
  const version = ++listRequest;
  const rows = [...savedPathList.querySelectorAll('button')];
  rows.forEach(button => { button.disabled = true; });
  savedPathsStatus.textContent = 'Opening saved path…';
  try {
    const saved = await request(`/api/saved-paths/${encodeURIComponent(path.id)}`);
    if (version !== listRequest || !savedPathsPicker.open) return;
    solveController?.abort();
    solveController = undefined;
    updateSolveButton();
    displayPath(saved.result, saved.source, saved);
    savedPathsPicker.close();
  } catch (error) {
    if (version === listRequest) {
      savedPathsStatus.textContent = error.message;
      rows.forEach(button => { button.disabled = false; });
      row.focus();
    }
  }
}

function createSavedPathRow(path) {
  const row = element('button', 'saved-path-row');
  row.type = 'button';
  const date = new Date(path.savedAt).toLocaleDateString();
  const eggs = path.eggs ? `~${path.eggs.toLocaleString()} eggs` : '0 eggs';
  const steps = `${path.steps} breeding ${path.steps === 1 ? 'step' : 'steps'}`;
  const details = [path.breedingPair ? 'Breeding pair' : null, path.target === path.name ? null : path.target, path.source.saveName, steps, eggs,
    path.surgery && `${path.surgery.gold.toLocaleString()} surgery gold`, path.missingCount > 0 && `${path.missingCount} to catch`, date].filter(Boolean);
  row.append(element('strong', '', path.name), element('span', 'saved-path-meta', details.join(' · ')));
  const passives = element('span', 'saved-path-passives');
  passives.append(...path.passives.map(createPassivePill));
  if (path.passives.length) row.append(passives);
  row.addEventListener('click', () => reopenPath(path, row));
  return row;
}

byId('open-saved-paths').addEventListener('click', async () => {
  const version = ++listRequest;
  savedPathList.replaceChildren();
  savedPathsStatus.textContent = 'Loading saved paths…';
  savedPathsPicker.showModal();
  try {
    const paths = await request('/api/saved-paths');
    if (version !== listRequest || !savedPathsPicker.open) return;
    savedPathList.replaceChildren(...paths.map(createSavedPathRow));
    savedPathsStatus.textContent = paths.length ? '' : 'No saved paths yet.';
  } catch (error) {
    if (version === listRequest) savedPathsStatus.textContent = error.message;
  }
});
byId('close-saved-paths').addEventListener('click', () => savedPathsPicker.close());

byId('breeding-pair').addEventListener('change', () => {
  resetSearch('Choose a breeding target', 'Find a path using the selected roster.');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!catalog || byId('solve').disabled) return;
  const selected = selectedPal;
  const passives = selectedPassives.filter(Boolean);
  const breedingPair = byId('breeding-pair').checked;
  const pin = pinnedParent;
  const surgery = allowSurgery.checked ? { goldBudget: surgeryGold.valueAsNumber, allowImplants: surgeryImplants.checked } : undefined;
  const maxMissingPals = showMissing.checked ? Number(missingLimit.value) : 0;
  const source = { saveName: activeSave.name, playerCount: selectedPlayerIds.size };
  const inputError = byId('input-error');
  if (!selected) {
    inputError.textContent = 'Choose a target Pal from the index.';
    inputError.hidden = false;
    return;
  }
  inputError.hidden = true;
  const controller = new AbortController();
  solveController = controller;
  updateSolveButton();
  clearRoute();
  const searchNotes = [pin ? `Requiring ${parentName(pin)} as a starting parent.` : 'Checking your current roster.',
    surgery && `Pal Surgery budget: ${surgery.goldBudget.toLocaleString()} gold.`,
    maxMissingPals > 0 && 'Will look for wild parents if needed.'];
  showStatus(breedingPair ? `Finding a ${selected.name} breeding pair` : `Finding a path to ${selected.name}`, searchNotes.filter(Boolean).join(' '));
  try {
    const result = await post('/api/solve', {
      targetKey: selected.key, passives, breedingPair, ...rosterSelection(), pinnedParentId: pin?.id, surgery, maxMissingPals,
    }, controller.signal);
    if (solveController !== controller) return;
    byId('roster').textContent = `· ${result.rosterSize.toLocaleString()} Pals`;
    byId('roster').title = result.sharedBasePalCount ? `${result.sharedBasePalCount} Pals from shared guild bases` : '';
    if (!result.route) {
      const absent = result.passives.filter(passive => result.ownedPassiveCounts[passive] === 0);
      const missing = absent.length ? ` Missing from the selected roster: ${absent.join(', ')}.` : '';
      const otherOwners = result.unselectedPassiveOwners ?? {};
      const foundElsewhere = absent.flatMap(passive => {
        const names = [...new Set((otherOwners[passive] ?? []).map(owner => owner.name))];
        return names.length ? [`${passive} is available from ${names.join(', ')} in this save.`] : [];
      });
      const elsewhere = foundElsewhere.length ? ` ${foundElsewhere.join(' ')}` : '';
      const scope = result.searchedMissingPals ? ` with the selected roster and up to ${maxMissingPals} wild ${maxMissingPals === 1 ? 'parent' : 'parents'}` : ' using the selected roster';
      const constraint = pin ? ` using ${parentName(pin)}` : '';
      const limit = result.searchTimedOut ? ' before the search time limit' : ` within ${result.maxSteps} breeding steps${breedingPair ? ' per branch' : ''}`;
      const destination = breedingPair ? `a male and female ${result.target}` : result.target;
      showStatus(pin ? 'No route found with pinned parent' : 'No route found', `No verified path reached ${destination}${constraint}${limit}${scope}.${missing}${elsewhere}`);
      if (absent.length) {
        const matchingOwners = (otherOwners[absent[0]] ?? []).filter(owner =>
          absent.every(passive => (otherOwners[passive] ?? []).some(candidate => candidate.id === owner.id)));
        for (const owner of matchingOwners) {
          const include = element('button', 'retry', `Include ${owner.name} and search again`);
          include.type = 'button';
          include.addEventListener('click', () => {
            selectedPlayerIds.add(owner.id);
            activeSave.playerIds = [...selectedPlayerIds];
            resetParentChoices();
            rememberSaves();
            renderPlayers();
            selectPal(selected);
            selectedPassives.fill('');
            selectedPassives.splice(0, result.passives.length, ...result.passives);
            updatePassives();
            form.requestSubmit();
          });
          byId('status').append(include);
        }
      }
      if (absent.length && absent.length < result.passives.length) {
        const retry = element('button', 'retry', 'Search with the remaining passives');
        retry.type = 'button';
        retry.addEventListener('click', () => {
          selectPal(selected);
          const remaining = result.passives.filter(passive => !absent.includes(passive));
          selectedPassives.fill('');
          selectedPassives.splice(0, remaining.length, ...remaining);
          updatePassives();
          form.requestSubmit();
        });
        byId('status').append(retry);
      }
      return;
    }
    displayPath(result, source);
  } catch (error) {
    if (solveController === controller) showStatus('Search could not finish', error.message);
  } finally {
    if (solveController === controller) {
      solveController = undefined;
      updateSolveButton();
    }
  }
});

async function initialize() {
  try {
    catalog = await request('/api/catalog');
    if (catalog.defaultSaveAvailable) saves[0].name = 'Downloaded server save';
    const loadPlayers = activateSave(activeSave);
    passiveDetails = new Map(catalog.passiveRanks.filter(passive => passive.name).map(passive => [normalize(passive.name), passive]));
    renderPalIndex();
    const initialPal = catalog.defaultSaveAvailable && catalog.preferredPlayer && catalog.palIndex.find(pal => pal.name === 'Prunelia');
    if (initialPal) {
      selectPal(initialPal);
      defaults.forEach((name, index) => {
        selectedPassives[index] = catalog.passives.find(passive => normalize(passive) === normalize(name)) ?? '';
      });
    }
    updatePassives();
    if (displayedPath) drawRoute(displayedPath.result.route, displayedPath.result.passives, displayedPath.source.playerCount > 1, displayedPath.result.pinnedParent?.id);
    await loadPlayers;
    updateSolveButton();
    if (!displayedPath && initialPal && activeSave === saves[0] && selectedPlayerIds.size === 1 &&
        normalize(players.find(player => selectedPlayerIds.has(player.id))?.name ?? '') === normalize(catalog.preferredPlayer)) {
      form.requestSubmit();
    }
  } catch (error) {
    if (!displayedPath) showStatus('Pal data could not load', error.message);
  }
}

initialize();
