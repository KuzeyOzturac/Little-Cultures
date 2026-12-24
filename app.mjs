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
let selected;
let dragging;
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
  button.draggable = true;
  const flag = document.createElement('img');
  flag.src = `flags/${country.code}.svg`;
  flag.alt = '';
  flag.draggable = false;
  flag.loading = className === 'flag-row' ? 'lazy' : 'eager';
  button.append(flag, document.createTextNode(country.name));
  return button;
}

function dragHandle(button, payload) {
  button.addEventListener('dragstart', event => {
    dragging = payload;
    event.dataTransfer.setData('text/plain', button.textContent);
    event.dataTransfer.effectAllowed = payload.id ? 'move' : 'copy';
  });
  button.addEventListener('dragend', () => {
    dragging = undefined;
    clearDropStyles();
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
  const columns = Math.max(1, Math.floor(board.clientWidth / 120));
  const rows = Math.max(1, Math.floor(board.clientHeight / 96));
  for (let i = 0; i < columns * rows; i++) {
    const x = (i % columns + .5) / columns;
    const y = (Math.floor(i / columns) + .5) / rows;
    if ([...tiles.values()].every(tile =>
      Math.abs(tile.x - x) * board.clientWidth >= 112 ||
      Math.abs(tile.y - y) * board.clientHeight >= 88
    )) return {x, y};
  }
  return {x: .5, y: .5};
}

function addTile(code, position = nextPosition()) {
  const id = String(++nextId);
  const button = flagButton(countries.get(code), 'tile');
  button.dataset.id = id;
  button.setAttribute('aria-pressed', 'false');
  const tile = {id, code, button};
  dragHandle(button, {id, code});
  button.addEventListener('click', () => {
    if (selected && selected !== tile) {
      combine(selected, tile, selected.code, true);
      return;
    }
    select(selected === tile ? undefined : tile);
    status.textContent = selected ? 'Choose a second flag.' : '';
  });
  tiles.set(id, tile);
  board.append(button);
  place(tile, position.x, position.y);
  syncBoard();
  return tile;
}

function select(tile) {
  selected?.button.setAttribute('aria-pressed', 'false');
  selected = tile;
  selected?.button.setAttribute('aria-pressed', 'true');
}

function removeTile(tile) {
  if (!tile) return;
  tile.button.remove();
  tiles.delete(tile.id);
}

function combine(source, target, sourceCode, focus = false) {
  select();
  const result = recipes.get(recipeKey(sourceCode, target.code));
  if (!result) {
    status.textContent = `No recipe for ${countries.get(sourceCode).name} + ${countries.get(target.code).name}.`;
    return;
  }
  removeTile(source);
  removeTile(target);
  const tile = addTile(result, target);
  if (focus) tile.button.focus();
  status.textContent = `${countries.get(sourceCode).name} + ${countries.get(target.code).name} = ${countries.get(result).name}`;
}

function clearDropStyles() {
  board.classList.remove('over');
  board.querySelector('.target')?.classList.remove('target');
}

board.addEventListener('dragover', event => {
  if (!dragging) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = dragging.id ? 'move' : 'copy';
  clearDropStyles();
  const target = event.target.closest('.tile');
  if (target && target.dataset.id !== dragging.id) target.classList.add('target');
  board.classList.add('over');
});
board.addEventListener('dragleave', event => {
  if (!board.contains(event.relatedTarget)) clearDropStyles();
});
board.addEventListener('drop', event => {
  if (!dragging) return;
  event.preventDefault();
  const source = tiles.get(dragging.id);
  const target = tiles.get(event.target.closest('.tile')?.dataset.id);
  if (target && target !== source) {
    combine(source, target, dragging.code);
  } else {
    const bounds = board.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top - board.clientTop) / board.clientHeight;
    select();
    status.textContent = '';
    if (source) place(source, x, y);
    else addTile(dragging.code, {x, y});
  }
  dragging = undefined;
  clearDropStyles();
});
new ResizeObserver(() => {
  for (const tile of tiles.values()) place(tile, tile.x, tile.y);
}).observe(board);

cleanup.addEventListener('click', () => {
  select();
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
    dragHandle(button, {code: country.code});
    button.addEventListener('click', () => {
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
  status.textContent = 'Drop one flag onto the other, or select both.';
  tiles.values().next().value.button.focus();
});

initialize().catch(error => {
  results.textContent = 'Could not load flags. Open the game through a local web server.';
  console.error(error);
});
