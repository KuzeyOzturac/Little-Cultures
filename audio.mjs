const toggle = document.querySelector('#audio-toggle');
const music = new Audio('audio/background.mp3');
music.loop = true;
music.volume = .2;

const effects = new Map(
  ['grab', 'drop', 'remove', 'sweep', 'combine', 'duplicate', 'discover'].map(name => {
    const sound = new Audio(`audio/${name === 'duplicate' ? 'duplicate-mellow' : name}.mp3`);
    sound.preload = 'auto';
    sound.volume = name === 'duplicate' ? .3 : name === 'discover' ? .45 : .55;
    return [name, sound];
  })
);

let enabled = true;
try {
  enabled = localStorage.getItem('little-cultures-audio') !== 'off';
} catch {
  // Audio remains available when storage is disabled.
}

function syncToggle() {
  toggle.setAttribute('aria-pressed', String(!enabled));
  toggle.title = enabled ? 'Mute game audio' : 'Unmute game audio';
}

function startMusic() {
  if (enabled && music.paused) music.play().catch(() => {});
}

export function playEffect(name) {
  if (!enabled) return;
  const sound = effects.get(name);
  sound.currentTime = 0;
  sound.play().catch(() => {});
}

syncToggle();
for (const eventName of ['pointerdown', 'pointerup', 'keydown']) {
  document.addEventListener(eventName, event => {
    if (!toggle.contains(event.target)) startMusic();
  });
}

toggle.addEventListener('click', () => {
  enabled = !enabled;
  syncToggle();
  try {
    localStorage.setItem('little-cultures-audio', enabled ? 'on' : 'off');
  } catch {
    // The current session still honors the setting.
  }
  if (enabled) {
    startMusic();
  } else {
    music.pause();
    for (const sound of effects.values()) sound.pause();
  }
});
