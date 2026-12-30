// Keeps requests, received responses and settings in data/state.json, so they survive restarts.
// The file also holds this tester's private seed, gift card keys and test passwords: it is created
// readable by the current user only and is ignored by git.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {DATA_DIR, PUBLIC_URL} = require('./config');

const STATE_FILE = path.join(DATA_DIR, 'state.json');
const MAX_RECORDS = 300;

let state = null;
let saveTimer = null;

const load = () => {
  if (state) return state;
  fs.mkdirSync(DATA_DIR, {recursive: true, mode: 0o700});
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      const backup = `${STATE_FILE}.unreadable-${Date.now()}`;
      fs.renameSync(STATE_FILE, backup);
      console.warn(`data/state.json could not be read; it was moved to ${path.basename(backup)}.`);
    }
    state = {};
  }
  state.version = 1;
  state.seed = state.seed || crypto.randomBytes(32).toString('hex');
  state.settings = {publicUrl: PUBLIC_URL || '', ...(state.settings || {})};
  state.records = state.records || {};
  save();
  return state;
};

const writeNow = () => {
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), {mode: 0o600});
  fs.renameSync(tmp, STATE_FILE);
};

const save = () => {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeNow();
  }, 150);
};

const flush = () => {
  if (!state) return;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  writeNow();
};

const prune = () => {
  const ids = Object.keys(state.records);
  if (ids.length <= MAX_RECORDS) return;
  ids
    .sort((a, b) => state.records[a].createdAt - state.records[b].createdAt)
    .slice(0, ids.length - MAX_RECORDS)
    .forEach(id => delete state.records[id]);
};

module.exports = {
  load,
  save,
  flush,
  seed: () => load().seed,
  settings: () => load().settings,
  updateSettings(patch) {
    Object.assign(load().settings, patch);
    save();
    return state.settings;
  },
  getRecord: id => (typeof id === 'string' ? load().records[id] || null : null),
  putRecord(record) {
    load().records[record.id] = record;
    prune();
    save();
    return record;
  },
  listRecords: () =>
    Object.values(load().records).sort((a, b) => b.createdAt - a.createdAt),
  findRecord: predicate => Object.values(load().records).find(predicate) || null,
};
