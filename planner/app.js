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
  saveSelect.replaceChildren(...saves.map((save, index) => {
    const option = element('option', '', save.name);
    option.value = String(index);
    return option;
  }));
  saveSelect.value = String(saves.indexOf(activeSave));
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
guildBases.addEventListener('change', () => {
  activeSave.includeGuildBasePals = guildBases.checked;
  clearPinnedParent();
  resetParentChoices();
  rememberSaves();
  resetSearch('Choose a breeding target', selectedPlayerIds.size ? 'Find a path using the selected roster.' : 'Select at least one player to search.');
});
byId('add-save').addEventListener('click', () => {
  byId('save-error').hidden = true;
  savePicker.showModal();
  byId('save-path').focus();
});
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
