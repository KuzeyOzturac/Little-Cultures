const board = document.querySelector('#board');
const search = document.querySelector('#search');
const list = document.querySelector('#flags');
const cleanup = document.querySelector('#cleanup');
const starter = document.querySelector('#starter');
const welcome = document.querySelector('#welcome');
const results = document.querySelector('#results');
const status = document.querySelector('#status');

const countries = new Map();
const tiles = new Map();
const recipes = new Map();
const aliases = new Map();
let dragging;
let suppressClick = false;
let nextId = 0;

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const recipeKey = (first, second) => [first, second].sort().join('+');

function parseRecipes(contents) {
  contents.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const parts = line.match(/^([^+=]+)\+([^+=]+)=([^+=]+)$/);
    const codes = parts?.slice(1).map(name => aliases.get(normalize(name)));
    if (!codes?.every(Boolean)) {
      console.warn(`recipes.txt line ${index + 1}: invalid recipe or unknown flag`);
      return;
    }
    const [first, second, result] = codes;
    recipes.set(recipeKey(first, second), result);
  });
}

function flagButton(country, className) {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  const flag = document.createElement('img');
  flag.src = `flags/${country.code}.svg`;
  flag.alt = '';
  flag.draggable = false;
  flag.loading = className === 'flag-row' ? 'lazy' : 'eager';
  button.append(flag);
  if (className === 'tile') button.setAttribute('aria-label', country.name);
  else button.append(document.createTextNode(country.name));
  return button;
}

function dragHandle(button, code, source) {
  button.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (dragging || !event.isPrimary || event.button !== 0) return;
    // Leave the rest of the catalog row available for touch scrolling.
    if (!source && event.pointerType !== 'mouse' && event.target.tagName !== 'IMG') return;
    const image = button.querySelector('img');
    const bounds = image.getBoundingClientRect();
    const anchor = (point, start, size) => Math.max(0, Math.min(1, (point - start) / size));
    dragging = {
      pointerId: event.pointerId, button, code, source, image,
      startX: event.clientX, startY: event.clientY,
      anchorX: anchor(event.clientX, bounds.left, bounds.width),
      anchorY: anchor(event.clientY, bounds.top, bounds.height)
    };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('lostpointercapture', event => {
    if (event.pointerId === dragging?.pointerId) endDrag();
  });
}

function renderCatalog() {
  const query = normalize(search.value);
  let count = 0;
  for (const row of list.children) {
    row.hidden = !row.dataset.search.includes(query);
    if (!row.hidden) count++;
  }
  list.scrollTop = 0;
  results.textContent = count === 0 ? 'No matching flags' : `${count} ${count === 1 ? 'flag' : 'flags'}`;
}

function syncBoard() {
  welcome.hidden = tiles.size > 0;
  cleanup.disabled = tiles.size === 0;
  document.querySelector('#count').textContent = `${tiles.size} on board`;
}

function place(tile, x, y) {
  const clamp = (point, size, half) => Math.max(half, Math.min(size - half, point * size)) / size;
  tile.x = clamp(x, board.clientWidth, tile.button.offsetWidth / 2);
  tile.y = clamp(y, board.clientHeight, tile.button.offsetHeight / 2);
  tile.button.style.left = `${tile.x * 100}%`;
  tile.button.style.top = `${tile.y * 100}%`;
}

function nextPosition() {
  const columns = Math.max(1, Math.floor(board.clientWidth / 88));
  const rows = Math.max(1, Math.floor(board.clientHeight / 72));
  for (let i = 0; i < columns * rows; i++) {
    const x = (i % columns + .5) / columns;
    const y = (Math.floor(i / columns) + .5) / rows;
    if ([...tiles.values()].every(tile =>
      Math.abs(tile.x - x) * board.clientWidth >= 80 ||
      Math.abs(tile.y - y) * board.clientHeight >= 60
    )) return {x, y};
  }
  return {x: .5, y: .5};
}

function addTile(code, position = nextPosition()) {
  const id = String(++nextId);
  const button = flagButton(countries.get(code), 'tile');
  const tile = {id, code, button};
  dragHandle(button, code, tile);
  tiles.set(id, tile);
  board.append(button);
  place(tile, position.x, position.y);
  syncBoard();
  return tile;
}

function removeTile(tile) {
  if (!tile) return;
  tile.button.remove();
  tiles.delete(tile.id);
}

function combine(source, target, sourceCode) {
  const result = recipes.get(recipeKey(sourceCode, target.code));
  if (!result) {
    status.textContent = `No recipe for ${countries.get(sourceCode).name} + ${countries.get(target.code).name}.`;
    return;
  }
  removeTile(source);
  removeTile(target);
  addTile(result, target);
  status.textContent = `${countries.get(sourceCode).name} + ${countries.get(target.code).name} = ${countries.get(result).name}`;
}

function updateDrag(event) {
  const drag = dragging;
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

function endDrag() {
  const drag = dragging;
  if (!drag) return;
  dragging = undefined;
  drag.preview?.remove();
  drag.source?.button.classList.remove('in-transit');
  drag.target?.button.classList.remove('target');
  if (drag.button.hasPointerCapture(drag.pointerId)) drag.button.releasePointerCapture(drag.pointerId);
}

document.addEventListener('pointermove', event => {
  if (event.pointerId !== dragging?.pointerId) return;
  if (!dragging.preview) {
    if (Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) < 5) return;
    dragging.preview = dragging.image.cloneNode();
    dragging.preview.className = 'drag-preview';
    dragging.preview.setAttribute('aria-hidden', 'true');
    document.body.append(dragging.preview);
    dragging.source?.button.classList.add('in-transit');
    suppressClick = true;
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
  const {source, code, target} = dragging;
  endDrag();
  if (!inside) {
    removeTile(source);
    if (source) status.textContent = `Removed ${countries.get(code).name}.`;
    syncBoard();
  } else if (target) {
    combine(source, target, code);
  } else {
    if (source) place(source, x, y);
    else addTile(code, {x, y});
    status.textContent = '';
  }
});

document.addEventListener('pointercancel', event => {
  if (event.pointerId === dragging?.pointerId) endDrag();
});
window.addEventListener('blur', endDrag);

new ResizeObserver(() => {
  for (const tile of tiles.values()) place(tile, tile.x, tile.y);
}).observe(board);

cleanup.addEventListener('click', () => {
  endDrag();
  for (const tile of tiles.values()) removeTile(tile);
  status.textContent = 'Workbench cleared.';
  syncBoard();
  search.focus();
});
search.addEventListener('input', renderCatalog);

async function load(path) {
  const response = await fetch(path, {cache: 'no-cache'});
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response;
}

async function initialize() {
  const entries = await (await load('countries.json')).json();
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const country of entries) {
    countries.set(country.code, country);
    for (const alias of [country.code, country.name, country.alternate]) {
      aliases.set(normalize(alias), country.code);
    }
  }
  aliases.set(normalize('Türkiye'), 'tr');
  aliases.set('usa', 'us');
  aliases.set('uk', 'gb');
  const fragment = document.createDocumentFragment();
  for (const country of entries) {
    const row = document.createElement('li');
    row.dataset.search = [...aliases].filter(([, code]) => code === country.code).map(([name]) => name).join(' ');
    const button = flagButton(country, 'flag-row');
    dragHandle(button, country.code);
    button.addEventListener('click', event => {
      if (event.detail && suppressClick) return;
      addTile(country.code);
      status.textContent = `Added ${country.name}.`;
    });
    row.append(button);
    fragment.append(row);
  }
  list.append(fragment);
  search.disabled = false;
  renderCatalog();
  try {
    parseRecipes(await (await load('recipes.txt')).text());
    starter.hidden = !recipes.has(recipeKey('gr', 'mn'));
    starter.disabled = false;
  } catch (error) {
    starter.hidden = true;
    status.textContent = 'Could not load recipes.';
    console.error(error);
  }
}

starter.addEventListener('click', () => {
  addTile('gr', {x: .28, y: .5});
  addTile('mn', {x: .72, y: .5});
  status.textContent = 'Drag one flag onto the other.';
  tiles.values().next().value.button.focus();
});

initialize().catch(error => {
  results.textContent = 'Could not load flags. Open the game through a local web server.';
  console.error(error);
});
