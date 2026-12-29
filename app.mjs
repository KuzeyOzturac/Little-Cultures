import {playEffect} from './audio.mjs?v=6';

const board = document.querySelector('#board');
const search = document.querySelector('#search');
const searchToggle = document.querySelector('#search-toggle');
const searchPanel = document.querySelector('#search-panel');
const list = document.querySelector('#flags');
const cleanup = document.querySelector('#cleanup');
const results = document.querySelector('#results');
const status = document.querySelector('#status');
const flagName = document.querySelector('#flag-name');
const recipeDialog = document.querySelector('#flag-recipes');
const recipeTitle = document.querySelector('#recipe-country');
const recipeBody = recipeDialog.querySelector('.recipe-body');
const recipeTabs = [...recipeDialog.querySelectorAll('[role="tab"]')];
const draggedButtons = new WeakSet();

const discoveryNotice = document.querySelector('#discovery-notice');
let discoveryTimer;

const countries = new Map();
const tiles = new Map();
const recipes = new Map();
const aliases = new Map();
const available = new Set();
let dragging;
let namedFlag;
let nextId = 0;

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const recipeKey = (first, second) => JSON.stringify([first, second].sort());

function parseFlags(contents) {
  const entries = new Map();
  contents.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const fields = line.split('|').map(field => field.trim());
    const [name, image, rawTags = ''] = fields;
    const key = normalize(name);
    const url = image && URL.canParse(image, document.baseURI) ? new URL(image, document.baseURI) : null;
    if (fields.length > 3 || !key ||
        !['http:', 'https:'].includes(url?.protocol) || entries.has(key)) {
      console.warn(`flags.txt line ${index + 1}: invalid flag or duplicate country name`);
      return;
    }
    const tags = rawTags.split(',').map(tag => tag.trim().replaceAll('&comma;', ',')).filter(Boolean);
    const names = tags.filter(tag => /^alias:/i.test(tag)).map(tag => tag.slice(6).trim()).filter(Boolean);
    entries.set(key, {key, name, image: url.href, tags, names});
  });
  return [...entries.values()];
}

function parseRecipes(contents) {
  contents.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const parts = line.match(/^([^+=]+)\+([^+=]+)=([^=]+)$/);
    const names = parts && [parts[1], parts[2], ...parts[3].split('+')];
    const keys = names?.map(name => aliases.get(normalize(name)));
    if (!keys?.every(Boolean)) {
      console.warn(`recipes.txt line ${index + 1}: invalid recipe or unknown flag`);
      return;
    }
    const [first, second, ...results] = keys;
    recipes.set(recipeKey(first, second), results);
  });
}

function flagButton(country, className) {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  const flag = document.createElement('img');
  flag.src = country.image;
  flag.alt = '';
  flag.draggable = false;
  flag.loading = className === 'flag-row' ? 'lazy' : 'eager';
  button.append(flag);
  if (className === 'tile') button.setAttribute('aria-label', country.name);
  else button.append(document.createTextNode(country.name));
  return button;
}

function hideFlagName() {
  namedFlag = undefined;
  flagName.classList.remove('visible');
}

function showFlagName(button) {
  if (dragging || button.disabled) return;
  namedFlag = button;
  flagName.textContent = button.getAttribute('aria-label');
  const flag = button.getBoundingClientRect();
  const bounds = board.getBoundingClientRect();
  const gap = 8;
  const half = flagName.offsetWidth / 2;
  const x = Math.max(bounds.left + half + gap,
    Math.min(bounds.right - half - gap, (flag.left + flag.right) / 2));
  const above = flag.top - flagName.offsetHeight - gap;
  const y = above >= bounds.top + gap ? above : flag.bottom + gap;
  flagName.style.left = `${x}px`;
  flagName.style.top = `${y}px`;
  flagName.classList.add('visible');
}

function dragHandle(button, key, source) {
  button.addEventListener('pointerdown', event => {
    draggedButtons.delete(button);
    if (dragging || !event.isPrimary || event.button !== 0) return;
    // Leave the rest of the catalog row available for touch scrolling.
    if (!source && event.pointerType !== 'mouse' && event.target.tagName !== 'IMG') return;
    hideFlagName();
    button.getAnimations().forEach(animation => animation.cancel());
    const image = button.querySelector('img');
    const bounds = image.getBoundingClientRect();
    const anchor = (point, start, size) => Math.max(0, Math.min(1, (point - start) / size));
    dragging = {
      pointerId: event.pointerId, button, key, source, image,
      startX: event.clientX, startY: event.clientY,
      anchorX: anchor(event.clientX, bounds.left, bounds.width),
      anchorY: anchor(event.clientY, bounds.top, bounds.height)
    };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('lostpointercapture', event => {
    if (event.pointerId === dragging?.pointerId) cancelDrag();
  });
}

function renderCatalog() {
  const query = normalize(search.value);
  let count = 0;
  for (const row of list.children) {
    row.hidden = !available.has(row.dataset.key) || !row.dataset.search.includes(query);
    if (!row.hidden) count++;
  }
  results.hidden = count > 0;
  results.textContent = count ? '' : 'No matching flags';
}

function syncBoard() {
  cleanup.disabled = tiles.size === 0;
}

function place(tile, x, y) {
  const clamp = (point, size, half) => Math.max(half, Math.min(size - half, point * size)) / size;
  tile.x = clamp(x, board.clientWidth, tile.button.offsetWidth / 2);
  tile.y = clamp(y, board.clientHeight, tile.button.offsetHeight / 2);
  tile.button.style.left = `${tile.x * 100}%`;
  tile.button.style.top = `${tile.y * 100}%`;
}

function addTile(key, position) {
  const id = String(++nextId);
  const button = flagButton(countries.get(key), 'tile');
  const tile = {id, key, button};
  dragHandle(button, key, tile);
  button.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch' && event.buttons === 0) showFlagName(button);
  });
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) showFlagName(button);
  });
  for (const event of ['pointerleave', 'blur']) {
    button.addEventListener(event, () => {
      if (namedFlag === button) hideFlagName();
    });
  }
  button.addEventListener('dblclick', () => {
    const copy = addTile(key, landingNear(tile));
    settle(copy, {x: tile.x, y: tile.y, scale: 1}, true);
    playEffect('duplicate');
    status.textContent = `Duplicated ${countries.get(key).name}.`;
  });
  tiles.set(id, tile);
  board.append(button);
  place(tile, position.x, position.y);
  syncBoard();
  return tile;
}

function removeTile(tile) {
  if (!tile) return;
  if (namedFlag === tile.button) hideFlagName();
  tile.button.remove();
  tiles.delete(tile.id);
}

function landingNear(target, source) {
  const width = target.button.offsetWidth / board.clientWidth;
  const height = target.button.offsetHeight / board.clientHeight;
  const columns = Math.max(1, Math.floor(1 / width));
  const rows = Math.max(1, Math.floor(1 / height));
  const candidates = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = (column + .5) / columns;
      const y = (row + .5) / rows;
      candidates.push({x, y, distance: Math.hypot((x - target.x) / width, (y - target.y) / height)});
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const overlaps = (position, tile, gap = 0) =>
    Math.abs(position.x - tile.x) < width + gap / board.clientWidth &&
    Math.abs(position.y - tile.y) < height + gap / board.clientHeight;
  const occupied = [...tiles.values()].filter(tile => tile !== source);
  return candidates.find(position => occupied.every(tile => !overlaps(position, tile, 24)))
    ?? candidates.find(position => occupied.every(tile => !overlaps(position, tile)))
    ?? candidates.find(position => !overlaps(position, target))
    ?? candidates.at(-1);
}

function settle(tile, drop, bounced = false) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = (drop.x - tile.x) * board.clientWidth;
  const dy = (drop.y - tile.y) * board.clientHeight;
  tile.button.animate(
    [
      {transform: `translate(${dx}px, ${dy}px) scale(${drop.scale})`},
      {transform: 'translate(0, 0) scale(1)'}
    ],
    {duration: bounced ? 320 : 190, easing: 'cubic-bezier(.22, 1.12, .36, 1)'}
  );
}

function revealCombination(result, sourceKey, targetKey, drop) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = (drop.x - result.x) * board.clientWidth;
  const dy = (drop.y - result.y) * board.clientHeight;
  const mergeDuration = 150;
  for (const [key, x, y, scale] of [[targetKey, 0, 0, 1], [sourceKey, dx, dy, drop.scale]]) {
    const image = document.createElement('img');
    image.src = countries.get(key).image;
    image.alt = '';
    image.className = 'merge-flag';
    image.style.left = `${result.x * 100}%`;
    image.style.top = `${result.y * 100}%`;
    board.append(image);
    const motion = image.animate([
      {transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 1},
      {transform: 'translate(0, 0) scale(.65)', opacity: 0}
    ], {duration: mergeDuration, easing: 'ease-in', fill: 'forwards'});
    motion.finished.then(() => image.remove(), () => image.remove());
  }

  result.button.animate([
    {transform: 'scale(.6)', opacity: 0},
    {transform: 'scale(1.18)', opacity: 1, offset: .55},
    {transform: 'scale(1)', opacity: 1}
  ], {delay: 105, duration: 270, easing: 'ease-out', fill: 'backwards'});
}

function showDiscoveries(discovered) {
  const icons = document.createElement('span');
  icons.className = 'discovery-icons';
  for (const tile of discovered) icons.append(tile.button.querySelector('img').cloneNode());
  const names = discovered.map(tile => countries.get(tile.key).name);
  const caption = document.createElement('span');
  caption.textContent = `Discovered ${names.join(' · ')}`;
  discoveryNotice.replaceChildren(icons, caption);
  discoveryNotice.hidden = false;
  clearTimeout(discoveryTimer);
  for (const animation of discoveryNotice.getAnimations()) animation.cancel();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    discoveryTimer = setTimeout(() => { discoveryNotice.hidden = true; }, 2800);
    return;
  }

  const bounds = board.getBoundingClientRect();
  const delay = 220;
  const duration = 820;
  for (const [index, tile] of discovered.entries()) {
    const icon = icons.children[index];
    const destination = icon.getBoundingClientRect();
    const x = bounds.left + tile.x * board.clientWidth;
    const y = bounds.top + tile.y * board.clientHeight;
    const dx = destination.left + destination.width / 2 - x;
    const dy = destination.top + destination.height / 2 - y;
    const flag = icon.cloneNode();
    flag.className = 'discovery-flight';
    flag.setAttribute('aria-hidden', 'true');
    flag.style.left = `${x}px`;
    flag.style.top = `${y}px`;
    document.body.append(flag);
    const distance = Math.hypot(dx, dy) || 1;
    const bend = Math.min(112, distance * .38) * (dx < 0 ? -1 : 1);
    const frames = Array.from({length: 17}, (_, index) => {
      const progress = index / 16;
      const arc = 4 * progress * (1 - progress) * bend / distance;
      const left = dx * progress + dy * arc;
      const top = dy * progress - dx * arc;
      const scale = 1 - .65 * progress;
      const opacity = Math.min(1, progress / .12, (1 - progress) / .1);
      return {transform: `translate(${left}px, ${top}px) scale(${scale})`, opacity};
    });
    const flight = flag.animate(frames, {
      delay,
      duration,
      easing: 'cubic-bezier(.42, 0, .32, 1)',
      fill: 'backwards'
    });
    flight.finished.then(() => flag.remove(), () => flag.remove());
  }
  const notice = discoveryNotice.animate([
    {opacity: 0},
    {opacity: 1, offset: .06},
    {opacity: 1, offset: .92},
    {opacity: 0}
  ], {delay: delay + duration - 75, duration: 2600, fill: 'both'});
  notice.finished.then(() => { discoveryNotice.hidden = true; }, () => {});
}

function combine(source, target, sourceKey, drop) {
  const results = recipes.get(recipeKey(sourceKey, target.key));
  if (!results) {
    const landing = landingNear(target, source);
    const tile = source ?? addTile(sourceKey, landing);
    if (source) place(tile, landing.x, landing.y);
    settle(tile, drop, true);
    playEffect('drop');
    status.textContent = `No recipe for ${countries.get(sourceKey).name} + ${countries.get(target.key).name}.`;
    return;
  }
  removeTile(source);
  removeTile(target);
  const [first, ...extras] = results;
  const origin = addTile(first, target);
  const produced = [origin];
  revealCombination(origin, sourceKey, target.key, drop);
  for (const key of extras) {
    const tile = addTile(key, landingNear(origin));
    settle(tile, {x: origin.x, y: origin.y, scale: 1}, true);
    produced.push(tile);
  }
  const discovered = produced.filter(tile => {
    if (available.has(tile.key)) return false;
    available.add(tile.key);
    return true;
  });
  if (discovered.length) {
    renderCatalog();
    showDiscoveries(discovered);
  }
  playEffect(discovered.length ? 'discover' : 'combine');
  const resultNames = results.map(key => countries.get(key).name).join(' + ');
  const discoveryNames = discovered.map(tile => countries.get(tile.key).name).join(', ');
  status.textContent = discoveryNames
    ? `Discovered ${discoveryNames}.`
    : `${countries.get(sourceKey).name} + ${countries.get(target.key).name} = ${resultNames}`;
}

function updateDrag(event) {
  const drag = dragging;
  drag.lastX = event.clientX;
  drag.lastY = event.clientY;
  const bounds = board.getBoundingClientRect();
  const inside = event.clientX >= bounds.left && event.clientX < bounds.right &&
    event.clientY >= bounds.top && event.clientY < bounds.bottom;
  const width = drag.preview.offsetWidth;
  const height = drag.preview.offsetHeight;
  const left = event.clientX - width * drag.anchorX;
  const top = event.clientY - height * drag.anchorY;
  drag.preview.style.transform = `translate3d(${left}px, ${top}px, 0)`;

  let target;
  let largestOverlap = 0;
  if (inside) {
    for (const tile of tiles.values()) {
      if (tile === drag.source) continue;
      const rect = tile.button.getBoundingClientRect();
      const overlapWidth = Math.max(0, Math.min(left + width, rect.right) - Math.max(left, rect.left));
      const overlapHeight = Math.max(0, Math.min(top + height, rect.bottom) - Math.max(top, rect.top));
      const overlap = overlapWidth * overlapHeight;
      if (overlap >= width * height * .2 && overlap > largestOverlap) {
        target = tile;
        largestOverlap = overlap;
      }
    }
  }
  if (drag.target !== target) {
    drag.target?.button.classList.remove('target');
    target?.button.classList.add('target');
    drag.target = target;
  }
  return {
    inside,
    x: (left + width / 2 - bounds.left) / board.clientWidth,
    y: (top + height / 2 - bounds.top - board.clientTop) / board.clientHeight
  };
}

function flickAway(drag) {
  if (!drag.preview || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const {preview, lastX: x, lastY: y} = drag;
  const bounds = board.getBoundingClientRect();
  const edgeX = x - Math.max(bounds.left, Math.min(bounds.right, x));
  const edgeY = y - Math.max(bounds.top, Math.min(bounds.bottom, y));
  const dx = edgeX || edgeY ? edgeX : x - drag.startX;
  const dy = edgeX || edgeY ? edgeY : y - drag.startY;
  drag.preview = undefined;
  shrinkAway(preview, preview.style.transform, dx, dy);
}

function shrinkAway(element, start, dx, dy) {
  const distance = Math.hypot(dx, dy) || 1;
  const direction = `translate(${dx * 44 / distance}px, ${dy * 44 / distance}px)`;
  const motion = element.animate([
    {transform: start || 'none', opacity: getComputedStyle(element).opacity},
    {transform: `${start} ${direction} scale(.35)`, opacity: 0}
  ], {duration: 190, easing: 'ease-out', fill: 'forwards'});
  motion.finished.then(() => element.remove(), () => element.remove());
}

function endDrag() {
  const drag = dragging;
  if (!drag) return;
  dragging = undefined;
  drag.preview?.remove();
  drag.button.classList.remove('in-transit');
  drag.target?.button.classList.remove('target');
  if (drag.button.hasPointerCapture(drag.pointerId)) drag.button.releasePointerCapture(drag.pointerId);
}

function cancelDrag() {
  if (dragging?.preview && !dragging.source) {
    flickAway(dragging);
    playEffect('remove');
  }
  endDrag();
}

document.addEventListener('pointermove', event => {
  if (event.pointerId !== dragging?.pointerId) return;
  if (!dragging.preview) {
    if (Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) < 5) return;
    dragging.preview = document.createElement('div');
    const flag = dragging.image.cloneNode();
    flag.style.transformOrigin = `${dragging.anchorX * 100}% ${dragging.anchorY * 100}%`;
    dragging.preview.append(flag);
    dragging.preview.className = 'drag-preview';
    dragging.preview.setAttribute('aria-hidden', 'true');
    document.body.append(dragging.preview);
    if (!dragging.source) {
      flag.style.setProperty('--pickup-scale', dragging.image.offsetWidth / flag.offsetWidth);
    }
    dragging.button.classList.add('in-transit');
    draggedButtons.add(dragging.button);
    playEffect('grab');
  }
  updateDrag(event);
});

document.addEventListener('pointerup', event => {
  if (event.pointerId !== dragging?.pointerId) return;
  if (!dragging.preview) {
    endDrag();
    return;
  }
  const {inside, x, y} = updateDrag(event);
  const {source, key, target, preview, anchorX, anchorY} = dragging;
  const scale = Number.parseFloat(getComputedStyle(preview.firstElementChild).scale) || 1;
  const drop = {
    x: x + (.5 - anchorX) * preview.offsetWidth * (scale - 1) / board.clientWidth,
    y: y + (.5 - anchorY) * preview.offsetHeight * (scale - 1) / board.clientHeight,
    scale
  };
  if (!inside) {
    flickAway(dragging);
    playEffect('remove');
  }
  endDrag();
  if (!inside) {
    removeTile(source);
    if (source) status.textContent = `Removed ${countries.get(key).name}.`;
    syncBoard();
  } else if (target) {
    combine(source, target, key, drop);
  } else {
    const tile = source ?? addTile(key, {x, y});
    if (source) place(tile, x, y);
    settle(tile, drop);
    playEffect('drop');
    status.textContent = '';
  }
});

document.addEventListener('pointercancel', event => {
  if (event.pointerId === dragging?.pointerId) cancelDrag();
});
window.addEventListener('blur', () => {
  hideFlagName();
  cancelDrag();
});

new ResizeObserver(() => {
  hideFlagName();
  for (const tile of tiles.values()) place(tile, tile.x, tile.y);
}).observe(board);

cleanup.addEventListener('click', () => {
  playEffect('sweep');
  endDrag();
  hideFlagName();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reducedMotion) {
    cleanup.querySelector('svg').animate([
      {transform: 'rotate(0)'},
      {transform: 'translateX(-2px) rotate(-24deg)', offset: .24},
      {transform: 'translateX(4px) rotate(28deg)', offset: .66},
      {transform: 'rotate(0)'}
    ], {duration: 400, easing: 'ease-in-out'});
  }
  for (const tile of tiles.values()) {
    if (reducedMotion) {
      removeTile(tile);
      continue;
    }
    const {button, x, y} = tile;
    const transform = getComputedStyle(button).transform;
    button.disabled = true;
    button.style.pointerEvents = 'none';
    shrinkAway(button, transform === 'none' ? '' : transform,
      (x - .5) * board.clientWidth, (y - .5) * board.clientHeight);
    tiles.delete(tile.id);
  }
  board.querySelectorAll('.merge-flag').forEach(image => image.remove());
  status.textContent = 'Workbench cleared.';
  syncBoard();
  (searchPanel.inert ? searchToggle : search).focus();
});
function toggleSearch(open) {
  searchToggle.setAttribute('aria-expanded', String(open));
  const label = open ? 'Close search' : 'Search flags';
  searchToggle.setAttribute('aria-label', label);
  searchToggle.title = label;
  searchPanel.inert = !open;
  if (open) {
    search.focus();
  } else {
    search.value = '';
    renderCatalog();
    list.scrollTop = 0;
    searchToggle.focus();
  }
}

searchToggle.addEventListener('click', () => toggleSearch(searchPanel.inert));
search.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    toggleSearch(false);
  }
});
search.addEventListener('input', () => {
  renderCatalog();
  list.scrollTop = 0;
});

function recipeFlags(keys, selectedKey) {
  const group = document.createElement('div');
  group.className = 'recipe-flags';
  keys.forEach((key, index) => {
    const term = document.createElement('div');
    term.className = 'recipe-term';
    if (index > 0) {
      const plus = document.createElement('span');
      plus.className = 'recipe-operator';
      plus.textContent = '+';
      term.append(plus);
    }
    const button = flagButton(countries.get(key), 'recipe-chip');
    button.dataset.recipeFlag = key;
    if (key === selectedKey) button.setAttribute('aria-current', 'true');
    term.append(button);
    group.append(term);
  });
  return group;
}

function recipeRow(inputs, outputs, selectedKey) {
  const row = document.createElement('li');
  row.className = 'recipe-row';
  const arrow = document.createElement('span');
  arrow.className = 'recipe-operator recipe-arrow';
  arrow.textContent = '→';
  const resultGroup = recipeFlags(outputs, selectedKey);
  resultGroup.classList.add('recipe-outcomes');
  row.append(recipeFlags(inputs, selectedKey), arrow, resultGroup);
  return row;
}

function selectRecipeTab(selected) {
  for (const tab of recipeTabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  }
  recipeBody.scrollTop = 0;
}

for (const [index, tab] of recipeTabs.entries()) {
  tab.addEventListener('click', () => selectRecipeTab(tab));
  tab.addEventListener('keydown', event => {
    const next = {ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectRecipeTab(recipeTabs[next]);
    recipeTabs[next].focus();
  });
}

function showFlagRecipes(key) {
  const country = countries.get(key);
  recipeTitle.textContent = country.name;
  document.querySelector('#recipe-flag').src = country.image;
  const ingredientList = document.querySelector('#ingredient-recipes');
  const resultList = document.querySelector('#result-recipes');
  ingredientList.replaceChildren();
  resultList.replaceChildren();
  for (const [pair, outputs] of recipes) {
    const inputs = JSON.parse(pair);
    if (inputs.includes(key)) ingredientList.append(recipeRow(inputs, outputs, key));
    if (outputs.includes(key)) resultList.append(recipeRow(inputs, outputs, key));
  }
  selectRecipeTab(recipeTabs[!ingredientList.children.length && resultList.children.length ? 1 : 0]);
  for (const [list, message] of [[ingredientList, 'No recipes use this flag.'], [resultList, 'No recipes produce this flag.']]) {
    if (list.children.length) continue;
    const row = document.createElement('li');
    row.className = 'recipe-empty';
    row.textContent = message;
    list.append(row);
  }
  if (recipeDialog.open) recipeTitle.focus();
  else recipeDialog.showModal();
}

recipeDialog.addEventListener('click', event => {
  const flag = event.target.closest('[data-recipe-flag]');
  if (flag) showFlagRecipes(flag.dataset.recipeFlag);
});

async function load(path) {
  const response = await fetch(path, {cache: 'no-cache'});
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response;
}

async function initialize() {
  const entries = parseFlags(await (await load('flags.txt')).text());
  if (!entries.length) throw new Error('flags.txt contains no valid flags');
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const country of entries) {
    countries.set(country.key, country);
    if (country.tags.some(tag => normalize(tag) === 'start')) available.add(country.key);
    for (const alias of [country.name, ...country.names]) {
      aliases.set(normalize(alias), country.key);
    }
  }
  const fragment = document.createDocumentFragment();
  for (const country of entries) {
    const row = document.createElement('li');
    row.dataset.key = country.key;
    const searchableTags = country.tags.filter(tag => normalize(tag) !== 'start' && !/^alias:/i.test(tag));
    row.dataset.search = [country.name, ...country.names, ...searchableTags].map(normalize).join(' ');
    const button = flagButton(country, 'flag-row');
    dragHandle(button, country.key);
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', event => {
      if (event.detail && draggedButtons.has(button)) return;
      showFlagRecipes(country.key);
    });
    row.append(button);
    fragment.append(row);
  }
  list.append(fragment);
  list.classList.add('catalog-enter');
  search.disabled = false;
  searchToggle.disabled = false;
  renderCatalog();
  try {
    parseRecipes(await (await load('recipes.txt')).text());
  } catch (error) {
    status.textContent = 'Could not load recipes.';
    console.error(error);
  }
}

initialize().catch(error => {
  results.hidden = false;
  results.textContent = 'Could not load flags. Open the game through a local web server.';
  console.error(error);
});
