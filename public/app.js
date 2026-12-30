'use strict';

// Icons are fixed markup, drawn in the style of SF Symbols. All data from the server or from a
// wallet is inserted as text, never as markup.
const svg = body =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const ICONS = {
  person: svg('<circle cx="12" cy="8" r="3.6"/><path d="M4.8 19.8c1.3-3.4 4-5.2 7.2-5.2s5.9 1.8 7.2 5.2"/>'),
  'clock-person': svg('<circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.2 2"/>'),
  'person-plus': svg(
    '<circle cx="10" cy="8" r="3.6"/><path d="M3.4 19.8c1.2-3.3 3.8-5.2 6.6-5.2 1.5 0 2.9.5 4 1.3"/><path d="M18.5 14v6.5M15.25 17.25h6.5"/>'
  ),
  key: svg('<circle cx="7.5" cy="12" r="3.8"/><path d="M11.3 12H21M18.2 12v3.2M15.4 12v2.2"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  signature: svg(
    '<path d="M3 16.5c2.8-.4 3.8-9 6.4-9 1.9 0-.4 9 2.6 9 2.1 0 2.4-3.8 4-3.8 1.5 0 1.2 3.3 3 3.3H21"/><path d="M3 20.5h18"/>'
  ),
  'person-text': svg(
    '<rect x="2.8" y="5" width="18.4" height="14" rx="2.6"/><circle cx="8.8" cy="10.8" r="2.2"/><path d="M5.6 16.2c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M14.6 10h4.2M14.6 13.6h3"/>'
  ),
  'doc-dollar': svg(
    '<path d="M6 3.2h8.2l4 4V20.8H6z"/><path d="M14 3.2v4.2h4.2"/><path d="M12.1 10.2v7.6M14.2 11.8c-.4-.6-1.2-1-2.1-1-1.2 0-2.1.6-2.1 1.5s.9 1.3 2.1 1.5 2.1.6 2.1 1.6-.9 1.5-2.1 1.5c-.9 0-1.7-.4-2.1-1"/>'
  ),
  gift: svg(
    '<rect x="3.4" y="8.6" width="17.2" height="4.2" rx="1"/><path d="M5 12.8v7.8h14v-7.8M12 8.6v12M12 8.6C10.6 5.4 7 5 7 7.3c0 1.3 2.3 1.3 5 1.3zm0 0c1.4-3.2 5-3.6 5-1.3 0 1.3-2.3 1.3-5 1.3z"/>'
  ),
  archive: svg(
    '<rect x="3" y="4" width="18" height="4.6" rx="1.2"/><path d="M5 8.6v10.2a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6V8.6M10 12.6h4"/>'
  ),
  activity: svg(
    '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1.1"/><circle cx="4.8" cy="12" r="1.1"/><circle cx="4.8" cy="17.5" r="1.1"/>'
  ),
  settings: svg('<path d="M4 7h9.5M18.5 7H20M4 17h2.5M11.5 17H20"/><circle cx="16" cy="7" r="2.4"/><circle cx="9" cy="17" r="2.4"/>'),
  copy: svg(
    '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>'
  ),
  open: svg(
    '<path d="M13.5 4.5h6v6M19.5 4.5l-9 9"/><path d="M17.5 14v4.3a1.7 1.7 0 0 1-1.7 1.7H6.2a1.7 1.7 0 0 1-1.7-1.7V8.7A1.7 1.7 0 0 1 6.2 7h4.3"/>'
  ),
  chevron: svg('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  refresh: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>'),
  pass: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7.6 12.4l3 2.9 5.8-6.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fail: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M10.3 3.9a2 2 0 0 1 3.4 0l8 13.6a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z" fill="currentColor"/><path d="M12 9v5" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.15" fill="#fff"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M12 11v6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.2" fill="#fff"/></svg>',
};

const VERDICTS = {pass: 'Passed', warn: 'Passed with warnings', fail: 'Failed'};
const RECORD_STATUS = {
  waiting: ['Waiting', 'waiting'],
  answered: ['Answered', 'pass'],
  failed: ['Reply failed checks', 'fail'],
  created: ['Created', ''],
};
const REPLY_LABELS = {
  redirect: 'Reply: redirect to this app',
  post: 'Reply: POST to the public URL',
  'redirect-public': 'Reply: redirect to the public URL',
  'post-and-redirect': 'Reply: POST, or redirect here',
  webhook: 'Reply: webhook on the public URL',
  none: 'No reply',
};
const VALUES_KEY = 'verus-request-tester.values.v1';

const state = {
  status: null,
  catalog: null,
  values: loadValues(),
  timer: null,
  recordId: null,
  dynamicKey: '',
  replyCount: 0,
};

function loadValues() {
  try {
    return JSON.parse(localStorage.getItem(VALUES_KEY)) || {};
  } catch {
    return {};
  }
}

function saveValues() {
  try {
    localStorage.setItem(VALUES_KEY, JSON.stringify(state.values));
  } catch {
    // Private browsing: values just aren't remembered.
  }
}

// ---------------------------------------------------------------------------------------------
// DOM helpers

function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function icon(name, className = '') {
  const span = document.createElement('span');
  span.className = `icon ${className}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = ICONS[name] || '';
  return span;
}

function statusIcon(status) {
  return icon(status === 'pass' ? 'pass' : status === 'fail' ? 'fail' : status === 'warn' ? 'warn' : 'info', `status-${status}`);
}

let toastTimer = null;
function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('visible'), 2200);
}

async function copy(text, what = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(what);
  } catch {
    toast('Copying is blocked in this browser.');
  }
}

async function api(path, {method = 'GET', body} = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? {'content-type': 'application/json'} : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) throw new Error(data.error || `The tester answered HTTP ${response.status}.`);
  return data;
}

const formatTime = ms =>
  new Date(ms).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'});

function group(title, list, footer) {
  return el(
    'section',
    {class: 'group'},
    title ? el('div', {class: 'group-header'}, typeof title === 'string' ? el('h2', {text: title}) : title) : null,
    list,
    footer ? el('p', {class: 'group-footer', text: footer}) : null
  );
}

function list(...rows) {
  return el('div', {class: 'list'}, ...rows);
}

function row(label, control, help) {
  return el(
    'div',
    {class: 'row'},
    el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: label}), help ? el('div', {class: 'row-help', text: help}) : null),
    control
  );
}

function valueRow(label, value, {mono = false, copyable = false} = {}) {
  return el(
    'div',
    {class: 'row'},
    el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: label})),
    el(
      'div',
      {class: 'row-control'},
      el('span', {class: `row-value ${mono ? 'mono' : ''}`, text: value == null || value === '' ? '—' : value}),
      copyable && value
        ? el('button', {class: 'button', type: 'button', title: `Copy ${label.toLowerCase()}`, 'aria-label': `Copy ${label.toLowerCase()}`, onclick: () => copy(value)}, icon('copy'))
        : null
    )
  );
}

function checkRow(check) {
  return el(
    'div',
    {class: 'row check'},
    statusIcon(check.status),
    el(
      'div',
      {class: 'row-label'},
      el('div', {class: 'row-title', text: check.title}),
      check.detail ? el('div', {class: 'row-help', text: check.detail}) : null
    )
  );
}

function badge(text, kind) {
  return el('span', {class: kind ? `badge tone-${kind}` : 'badge', text});
}

function banner(text, kind = 'warn', action) {
  return el('div', {class: `banner ${kind === 'error' ? 'error' : ''}`}, statusIcon(kind === 'error' ? 'fail' : 'warn'), el('div', {}, text, action ? el('div', {}, action) : null));
}

function page(...children) {
  return el('div', {class: 'page'}, ...children);
}

function setMain(node) {
  const main = document.getElementById('main');
  main.replaceChildren(node);
  main.scrollTop = 0;
}

// ---------------------------------------------------------------------------------------------
// Status and navigation

async function refreshStatus(force = false) {
  try {
    state.status = await api(`/api/status${force ? '?refresh=1' : ''}`);
  } catch (error) {
    state.status = {ok: false, error: error.message};
  }
  const node = document.getElementById('daemon-status');
  if (state.status.ok) {
    const chain = state.status.chain;
    node.textContent = `${chain.name} · block ${chain.height.toLocaleString()}${chain.synced ? '' : ' · syncing'}`;
    node.className = `daemon-status ${chain.synced ? 'ok' : ''}`;
  } else {
    node.textContent = 'Daemon unreachable';
    node.className = 'daemon-status bad';
  }
}

function currentRoute() {
  const [name, value] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'new' && value) return {name: 'new', type: value};
  if (name === 'r' && value) return {name: 'record', id: value};
  if (name === 'activity') return {name: 'activity'};
  if (name === 'settings') return {name: 'settings'};
  return {name: 'new', type: 'authentication'};
}

function renderNav(activeType = null) {
  const nav = document.getElementById('nav');
  const route = currentRoute();
  const selected = route.name === 'new' ? route.type : activeType;
  const groups = [];
  for (const type of state.catalog?.types || []) {
    let entry = groups.find(g => g.name === type.group);
    if (!entry) groups.push((entry = {name: type.group, types: []}));
    entry.types.push(type);
  }
  nav.replaceChildren(
    ...groups.flatMap(g => [
      el('div', {class: 'nav-group', text: g.name}),
      ...g.types.map(type =>
        el(
          'a',
          {class: 'nav-item', href: `#/new/${type.id}`, 'aria-current': type.id === selected ? 'page' : false},
          icon(type.icon),
          el('span', {text: type.title})
        )
      ),
    ])
  );
  const footer = document.getElementById('nav-footer');
  footer.replaceChildren(
    el('a', {class: 'nav-item', href: '#/activity', 'aria-current': route.name === 'activity' ? 'page' : false}, icon('activity'), el('span', {text: 'Activity'})),
    el('a', {class: 'nav-item', href: '#/settings', 'aria-current': route.name === 'settings' ? 'page' : false}, icon('settings'), el('span', {text: 'Settings'}))
  );
}

function findType(id) {
  return (state.catalog?.types || []).find(type => type.id === id) || null;
}

function stopTimer() {
  clearTimeout(state.timer);
  state.timer = null;
  state.recordId = null;
}

async function route() {
  stopTimer();
  const current = currentRoute();
  renderNav();
  if (!state.catalog) return renderUnavailable();
  if (current.name === 'new') return renderNew(current.type);
  if (current.name === 'record') return renderRecord(current.id);
  if (current.name === 'activity') return renderActivity();
  if (current.name === 'settings') return renderSettings();
}

function renderUnavailable() {
  setMain(
    page(
      el('h1', {text: 'Can’t reach the daemon'}),
      el('p', {class: 'lead', text: state.status?.error || 'The tester could not load its request types.'}),
      el('p', {class: 'meta', text: `Check that the daemon at ${state.status?.rpcUrl || 'the address in .env'} is running and that .env has its RPC user name and password.`}),
      el('div', {class: 'form-actions'}, el('button', {class: 'button primary', type: 'button', onclick: () => boot()}, 'Try Again'))
    )
  );
}

// ---------------------------------------------------------------------------------------------
// New request

function identities() {
  return state.status?.identities || [];
}

function identityLabel(identity, field) {
  const hints = [];
  if (identity.status !== 'active') hints.push(identity.status);
  if (field.key === 'target') {
    if (!identity.singleSig) hints.push('multisig');
    if (!identity.privateAddress) hints.push('no private address');
  }
  return hints.length ? `${identity.display} — ${hints.join(', ')}` : identity.display;
}

function defaultsFor(type) {
  return Object.fromEntries(type.fields.filter(f => f.type !== 'locked').map(f => [f.key, f.default]));
}

function valuesFor(type) {
  const saved = state.values[type.id] || {};
  const values = defaultsFor(type);
  for (const field of type.fields) {
    if (!(field.key in saved)) continue;
    const value = saved[field.key];
    if (field.type === 'identity' && value && !identities().some(id => id.address === value)) continue;
    if (field.type === 'select' && !field.options.some(o => o.value === value)) continue;
    values[field.key] = value;
  }
  return values;
}

function isVisible(field, values) {
  return !field.showIf || Object.entries(field.showIf).every(([key, expected]) => values[key] === expected);
}

function control(type, field, values, onChange) {
  const id = `field-${type.id}-${field.key}`;
  const set = value => {
    values[field.key] = value;
    onChange(field);
  };
  switch (field.type) {
    case 'toggle': {
      const button = el('button', {
        class: 'switch',
        type: 'button',
        role: 'switch',
        id,
        'aria-checked': String(values[field.key] === true),
        'aria-label': field.label,
        onclick: () => set(!(values[field.key] === true)),
      });
      return button;
    }
    case 'number':
      return el(
        'div',
        {class: 'row-control'},
        el('input', {
          type: 'number',
          id,
          value: values[field.key],
          min: field.min,
          max: field.max,
          step: 1,
          'aria-label': field.label,
          oninput: event => {
            values[field.key] = event.target.value === '' ? '' : Number(event.target.value);
            onChange(field, {quiet: true});
          },
        }),
        field.unit ? el('span', {class: 'unit', text: field.unit}) : null
      );
    case 'select':
    case 'identity': {
      const options =
        field.type === 'select'
          ? field.options.map(o => ({value: o.value, label: o.label}))
          : [
              ...(field.allowNone ? [{value: '', label: field.noneLabel || 'None'}] : []),
              ...identities().map(identity => ({
                value: identity.address,
                label: identityLabel(identity, field),
                disabled: !identity.canSign || identity.status !== 'active',
              })),
            ];
      return el(
        'div',
        {class: 'row-control'},
        el(
          'select',
          {id, 'aria-label': field.label, onchange: event => set(event.target.value)},
          ...options.map(o =>
            el('option', {value: o.value, selected: o.value === values[field.key], disabled: o.disabled === true}, o.label)
          )
        )
      );
    }
    case 'locked':
      return el('div', {class: 'row-control'}, el('span', {class: 'row-value', text: field.value}));
    case 'textarea':
      return el('textarea', {
        id,
        rows: field.rows || 3,
        class: field.key === 'customJson' ? 'mono' : '',
        placeholder: field.placeholder,
        'aria-label': field.label,
        spellcheck: 'false',
        oninput: event => {
          values[field.key] = event.target.value;
          onChange(field, {quiet: true});
        },
      }, values[field.key] || '');
    default:
      return el(
        'div',
        {class: 'row-control'},
        el('input', {
          type: 'text',
          id,
          value: values[field.key] === 'chain' ? state.status?.chain?.name || '' : values[field.key] ?? '',
          placeholder: field.placeholder,
          autocomplete: 'off',
          spellcheck: 'false',
          'aria-label': field.label,
          oninput: event => {
            values[field.key] = event.target.value;
            onChange(field, {quiet: true});
          },
        })
      );
  }
}

function fieldRow(type, field, values, onChange) {
  const input = control(type, field, values, onChange);
  if (field.type === 'textarea') {
    return el(
      'div',
      {class: 'row stacked'},
      el('div', {class: 'row-label'}, el('label', {class: 'row-title', for: `field-${type.id}-${field.key}`, text: field.label}), field.help ? el('div', {class: 'row-help', text: field.help}) : null),
      input
    );
  }
  return el(
    'div',
    {class: 'row'},
    el('div', {class: 'row-label'}, el('label', {class: 'row-title', for: `field-${type.id}-${field.key}`, text: field.label}), field.help ? el('div', {class: 'row-help', text: field.help}) : null),
    input
  );
}

function renderNew(typeId) {
  const type = findType(typeId);
  if (!type) {
    location.hash = '#/new/authentication';
    return;
  }
  const values = valuesFor(type);
  const controllers = new Set(type.fields.flatMap(f => Object.keys(f.showIf || {})));
  const form = el('div');
  const error = el('span', {class: 'form-error', role: 'alert'});

  const drawForm = () => {
    const envelopeKeys = new Set(type.envelopeKeys);
    const detailFields = type.fields.filter(f => !envelopeKeys.has(f.key) && isVisible(f, values));
    const envelopeFields = type.fields.filter(f => envelopeKeys.has(f.key) && isVisible(f, values));
    const onChange = (field, {quiet} = {}) => {
      state.values[type.id] = {...values};
      saveValues();
      error.textContent = '';
      if (!quiet && controllers.has(field.key)) drawForm();
      else if (!quiet) drawForm();
    };
    form.replaceChildren(
      detailFields.length ? group('Details', list(...detailFields.map(f => fieldRow(type, f, values, onChange)))) : null,
      envelopeFields.length
        ? group('Signing and reply', list(...envelopeFields.map(f => fieldRow(type, f, values, onChange))), type.format === 'v1' ? 'v1 logins are always signed by the requesting identity.' : null)
        : group('Signing and reply', list(row('Unsigned, no reply', null, 'Wallets accept this request unsigned. It asks for nothing back.')))
    );
  };
  drawForm();

  const create = el('button', {class: 'button primary large', type: 'button'}, 'Create Request');
  create.addEventListener('click', async () => {
    create.disabled = true;
    create.textContent = 'Creating…';
    error.textContent = '';
    try {
      const {request} = await api('/api/requests', {method: 'POST', body: {type: type.id, options: values}});
      location.hash = `#/r/${request.id}`;
    } catch (err) {
      error.textContent = err.message;
    } finally {
      create.disabled = false;
      create.textContent = 'Create Request';
    }
  });
  const reset = el('button', {class: 'button', type: 'button'}, 'Restore Defaults');
  reset.addEventListener('click', () => {
    delete state.values[type.id];
    saveValues();
    renderNew(type.id);
  });

  const recent = el('div');
  setMain(
    page(
      el('p', {class: 'eyebrow', text: type.group}),
      el('h1', {text: type.title}),
      el('p', {class: 'lead', text: type.about}),
      type.needsPublicUrl && !state.status?.publicUrl
        ? banner('Verus Desktop only calls public HTTPS webhooks. Without a public URL you can create this request, but provisioning cannot complete.', 'warn', el('a', {href: '#/settings', text: 'Set a public URL'}))
        : null,
      form,
      el('div', {class: 'form-actions'}, error, reset, create),
      recent
    )
  );
  drawRecent(type, recent);
}

async function drawRecent(type, container) {
  try {
    const {requests} = await api('/api/requests');
    const mine = requests.filter(r => r.type === type.id).slice(0, 5);
    if (mine.length === 0) return;
    container.replaceChildren(group('Recent', list(...mine.map(activityRow))));
  } catch {
    // The list is a convenience.
  }
}

// ---------------------------------------------------------------------------------------------
// A created request

function needsPolling(record) {
  return expectsReply(record) || (record.provisioning && (record.provisioning.decisions || []).some(d => d.state === 'Pending'));
}

async function renderRecord(id) {
  setMain(page(el('div', {class: 'waiting'}, el('div', {class: 'spinner'}), 'Loading…')));
  let record;
  try {
    record = (await api(`/api/requests/${encodeURIComponent(id)}`)).request;
  } catch (error) {
    setMain(page(el('h1', {text: 'Request not found'}), el('p', {class: 'lead', text: error.message})));
    return;
  }
  renderNav(record.type);
  state.recordId = record.id;
  drawRecord(record);
  schedulePoll(record);
}

function schedulePoll(record) {
  clearTimeout(state.timer);
  if (!needsPolling(record)) return;
  state.timer = setTimeout(async () => {
    if (state.recordId !== record.id) return;
    try {
      const fresh = (await api(`/api/requests/${record.id}`)).request;
      if (state.recordId !== record.id) return;
      updateDynamic(fresh);
      schedulePoll(fresh);
    } catch {
      schedulePoll(record);
    }
  }, document.visibilityState === 'visible' ? 2500 : 8000);
}

function dynamicKey(record) {
  return JSON.stringify([record.status, (record.responses || []).map(r => r.id), record.provisioning?.events?.length, record.provisioning?.decisions]);
}

function updateDynamic(record) {
  const key = dynamicKey(record);
  if (key === state.dynamicKey) return;
  const before = state.replyCount;
  state.dynamicKey = key;
  state.replyCount = (record.responses || []).length;
  const replies = document.getElementById('replies');
  if (replies) replies.replaceWith(repliesSection(record));
  const prov = document.getElementById('provisioning');
  if (prov && record.provisioning) prov.replaceWith(provisioningSection(record));
  if (state.replyCount > before) toast('Reply received');
}

function replyLabel(record) {
  if (record.format === 'v1') return REPLY_LABELS[record.options.v1Reply] || '';
  return REPLY_LABELS[record.envelope.responseMode] || '';
}

function qrNode(svgText) {
  if (!svgText) return null;
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svgNode = doc.documentElement;
  if (!svgNode || svgNode.nodeName.toLowerCase() !== 'svg') return null;
  svgNode.querySelectorAll('script, foreignObject').forEach(node => node.remove());
  svgNode.setAttribute('role', 'img');
  svgNode.setAttribute('aria-label', 'QR code of the request link');
  return document.importNode(svgNode, true);
}

function drawRecord(record) {
  const type = findType(record.type);
  state.dynamicKey = dynamicKey(record);
  state.replyCount = (record.responses || []).length;
  const link = record.request.link;
  const linkText = el('div', {class: 'link-text', title: 'Click to show the whole link', text: link});
  linkText.addEventListener('click', () => linkText.classList.toggle('expanded'));
  const qr = qrNode(record.qr);

  const linkCard = el(
    'div',
    {class: 'list'},
    el(
      'div',
      {class: 'link-card'},
      el(
        'div',
        {},
        el(
          'div',
          {class: 'actions'},
          el('a', {class: 'button primary', href: link}, icon('open'), 'Open in Verus Desktop'),
          el('button', {class: 'button', type: 'button', onclick: () => copy(link, 'Link copied')}, icon('copy'), 'Copy Link')
        ),
        linkText,
        el(
          'ul',
          {class: 'notes'},
          ...(record.notes || []).map(note => el('li', {}, icon('info', 'status-info'), el('span', {text: note})))
        )
      ),
      qr
        ? el(
            'div',
            {},
            el('div', {class: 'qr'}, qr),
            el('div', {class: 'qr-caption', text: expectsReply(record) ? 'Scan with Verus Mobile. Replies reach this tester only through the public URL.' : 'Scan with Verus Mobile.'})
          )
        : null
    )
  );

  const meta = [
    `Created ${formatTime(record.createdAt)}`,
    record.signerName ? `Signed by ${record.signerName}` : 'Unsigned',
    replyLabel(record),
    record.envelope?.encryptReply ? 'Encrypted reply' : null,
  ].filter(Boolean);

  setMain(
    page(
      el('a', {class: 'back', href: `#/new/${record.type}`}, icon('chevron'), `New ${type ? type.title : 'request'}`),
      el('h1', {text: record.title}),
      el('p', {class: 'meta', text: meta.join(' · ')}),
      group(null, linkCard),
      record.giftCard ? giftCardSection(record) : null,
      record.invoice ? invoiceSection(record) : null,
      record.provisioning ? provisioningSection(record) : null,
      group('Request checks', list(...(record.checks || []).map(checkRow))),
      expectsReply(record) || (record.responses || []).length ? repliesSection(record) : null,
      el('details', {class: 'disclosure'}, el('summary', {text: 'Request JSON'}), el('pre', {class: 'code', text: JSON.stringify(record.request.json, null, 2)}))
    )
  );
}

function expectsReply(record) {
  return record.format === 'v1' ? record.options.v1Reply !== 'none' : record.envelope.responseMode !== 'none';
}

function repliesSection(record) {
  const responses = record.responses || [];
  const body = [];
  if (responses.length === 0) {
    body.push(
      list(
        expectsReply(record)
          ? el(
              'div',
              {class: 'waiting'},
              el('div', {class: 'spinner'}),
              el('div', {}, el('div', {class: 'row-title', text: 'Waiting for the wallet’s reply'}), el('div', {class: 'row-help', text: 'Open the link in Verus Desktop. This page updates when the reply arrives.'}))
            )
          : el('div', {class: 'empty', text: 'This request asks for no reply.'})
      )
    );
  }
  body.push(...responses.map(responseCard));

  const pasteBox = el('textarea', {rows: 3, class: 'mono', placeholder: 'A callback link, base64url or hex bytes, or v1 JSON', 'aria-label': 'Reply to read'});
  const pasteButton = el('button', {class: 'button', type: 'button'}, 'Read Reply');
  pasteButton.addEventListener('click', async () => {
    pasteButton.disabled = true;
    try {
      await api(`/api/requests/${record.id}/responses`, {method: 'POST', body: {text: pasteBox.value}});
      const fresh = (await api(`/api/requests/${record.id}`)).request;
      state.dynamicKey = '';
      updateDynamic(fresh);
    } catch (error) {
      toast(error.message);
    } finally {
      pasteButton.disabled = false;
    }
  });
  body.push(
    el(
      'details',
      {class: 'disclosure'},
      el('summary', {text: 'Paste a reply'}),
      list(el('div', {class: 'row stacked'}, el('div', {class: 'row-help', text: 'For replies copied from a wallet, such as Verus Mobile’s “Copy response”.'}), pasteBox, el('div', {class: 'actions'}, pasteButton)))
    )
  );
  return el('section', {class: 'group', id: 'replies'}, el('div', {class: 'group-header'}, el('h2', {text: 'Replies'}), responses.length ? el('span', {text: `${responses.length} received`}) : null), ...body);
}

function responseCard(response) {
  const verdict = response.verdict || 'fail';
  const title = response.signer ? `Reply from ${response.signer.name}` : 'Unreadable reply';
  const rows = [
    el('div', {class: 'response-head'}, statusIcon(verdict), el('span', {class: 'title', text: title}), badge(VERDICTS[verdict], verdict), el('span', {class: 'meta', text: `${formatTime(response.receivedAt)} · ${response.via} · ${response.format}`})),
    ...(response.checks || []).map(checkRow),
  ];
  for (const detail of response.details || []) {
    rows.push(el('div', {class: 'detail-title', text: detail.title}));
    rows.push(...(detail.fields || []).map(([key, value]) => el('div', {class: 'field'}, el('span', {class: 'key', text: key}), el('span', {class: 'value', text: value}))));
    rows.push(...(detail.checks || []).map(checkRow));
    for (const item of detail.items || []) {
      rows.push(el('div', {class: 'detail-title', text: item.title}));
      rows.push(...item.fields.map(([key, value]) => el('div', {class: 'field'}, el('span', {class: 'key', text: key}), el('span', {class: 'value', text: value}))));
    }
  }
  return el(
    'div',
    {class: 'response'},
    list(...rows),
    el('details', {class: 'disclosure'}, el('summary', {text: 'Reply JSON'}), el('pre', {class: 'code', text: JSON.stringify(response.json ?? {raw: response.raw}, null, 2)}))
  );
}

function giftCardSection(record) {
  const card = record.giftCard;
  const chainName = record.chain.name;
  const balanceValue = el('span', {class: 'row-value', text: 'Not checked yet'});
  const refresh = el('button', {class: 'button', type: 'button'}, icon('refresh'), 'Refresh');
  const loadBalance = async () => {
    refresh.disabled = true;
    balanceValue.textContent = 'Checking…';
    try {
      const {balance} = await api(`/api/requests/${record.id}/card`);
      const parts = balance.balances.map(b => `${b.amount} ${b.name || (b.currency === record.chain.systemId ? chainName : b.currency)}`);
      balanceValue.textContent = parts.length
        ? `${parts.join(', ')}${balance.pending ? ` (${balance.pending} pending)` : ''}`
        : balance.pending
          ? `${balance.pending} transaction(s) pending`
          : card.fundings?.some(f => f.status === 'sent')
            ? 'Empty: claimed or spent'
            : 'Empty';
    } catch (error) {
      balanceValue.textContent = error.message;
    } finally {
      refresh.disabled = false;
    }
  };
  refresh.addEventListener('click', loadBalance);

  const words = el('div', {class: 'row stacked', hidden: true}, el('div', {class: 'secret', text: card.mnemonic}));
  const reveal = el('button', {class: 'button', type: 'button'}, 'Show');
  reveal.addEventListener('click', () => {
    words.hidden = !words.hidden;
    reveal.textContent = words.hidden ? 'Show' : 'Hide';
  });

  const amount = el('input', {type: 'text', value: card.fundAmount || '0.01', 'aria-label': 'Amount to fund', autocomplete: 'off'});
  const currency = el('input', {type: 'text', value: !card.fundCurrency || card.fundCurrency === 'chain' ? chainName : card.fundCurrency, 'aria-label': 'Currency', autocomplete: 'off'});
  const fund = el('button', {class: 'button primary', type: 'button'}, 'Fund Card');
  const fundings = el('div');
  const drawFundings = items => {
    fundings.replaceChildren(
      ...(items || []).map(f =>
        el(
          'div',
          {class: 'row'},
          statusIcon(f.status === 'sent' ? 'pass' : f.status === 'failed' ? 'fail' : 'info'),
          el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: `${f.amount} ${f.currencyName}`}), el('div', {class: 'row-help mono', text: f.txid || f.error || `Operation ${f.opid}`})),
          badge(f.status === 'sent' ? 'Sent' : f.status === 'failed' ? 'Failed' : 'Pending', f.status === 'sent' ? 'pass' : f.status === 'failed' ? 'fail' : 'waiting')
        )
      )
    );
  };
  drawFundings(card.fundings);
  fund.addEventListener('click', async () => {
    const what = `${amount.value.trim()} ${currency.value.trim()}`;
    if (!window.confirm(`Send ${what} from this wallet to the gift card?`)) return;
    fund.disabled = true;
    fund.textContent = 'Sending…';
    try {
      const {funding} = await api(`/api/requests/${record.id}/card`, {method: 'POST', body: {amount: amount.value.trim(), currency: currency.value.trim()}});
      card.fundings = [funding, ...(card.fundings || [])];
      drawFundings(card.fundings);
      toast(funding.status === 'failed' ? 'Funding failed' : 'Funds sent to the card');
      loadBalance();
    } catch (error) {
      toast(error.message);
    } finally {
      fund.disabled = false;
      fund.textContent = 'Fund Card';
    }
  });

  return el(
    'div',
    {},
    group(
      'Gift card',
      list(
        valueRow('Card address', card.address, {mono: true, copyable: true}),
        valueRow('Claim password', card.password || 'None', {copyable: !!card.password}),
        row('Recovery words', el('div', {class: 'row-control'}, reveal), 'The card’s 24 words, which also claim it in Verus Mobile.'),
        words,
        el('div', {class: 'row'}, el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: 'Balance'})), el('div', {class: 'row-control'}, balanceValue, refresh))
      )
    ),
    group(
      'Fund the card',
      list(
        row('Amount', el('div', {class: 'row-control'}, amount)),
        row('Currency', el('div', {class: 'row-control'}, currency)),
        el('div', {class: 'row'}, el('div', {class: 'row-label'}), fund),
        fundings
      ),
      `Sends from any transparent address in the daemon’s wallet. A card holding only ${chainName} must hold more than 0.0001 to be claimable; a token card also needs 0.0002 ${chainName} for the claim fee.`
    )
  );
}

function invoiceSection(record) {
  const invoice = record.invoice;
  const result = el('div');
  const check = el('button', {class: 'button', type: 'button'}, icon('refresh'), 'Check for Payment');
  check.addEventListener('click', async () => {
    check.disabled = true;
    try {
      const {payment} = await api(`/api/requests/${record.id}/payment`);
      const kind = payment.status === 'paid' ? 'pass' : payment.status === 'unpaid' ? '' : payment.status === 'unknown' ? '' : 'warn';
      result.replaceChildren(
        el('div', {class: 'row'}, el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: payment.total ? `${payment.total} ${payment.currency} received` : 'Payment'}), el('div', {class: 'row-help', text: payment.message})), badge(payment.status[0].toUpperCase() + payment.status.slice(1), kind)),
        ...payment.payments.map(p =>
          el(
            'div',
            {class: 'row'},
            statusIcon(p.matchesTag === false ? 'info' : 'pass'),
            el(
              'div',
              {class: 'row-label'},
              el('div', {class: 'row-title', text: `${p.amount} ${payment.currency} · ${p.height ? `block ${p.height.toLocaleString()}` : 'in mempool'}`}),
              el('div', {class: 'row-help mono', text: p.txid})
            ),
            p.matchesTag == null ? null : badge(p.matchesTag ? 'Tagged' : 'Not tagged', p.matchesTag ? 'pass' : '')
          )
        )
      );
    } catch (error) {
      toast(error.message);
    } finally {
      check.disabled = false;
    }
  });
  return group(
    'Invoice',
    list(
      valueRow('Amount', invoice.amount ? `${invoice.amount} ${invoice.currencyName}` : `Payer chooses (${invoice.currencyName})`),
      valueRow('Pay to', invoice.destination ? `${invoice.destinationName} (${invoice.destination})` : 'Payer chooses', {mono: !!invoice.destination}),
      invoice.tag ? valueRow('Tag', invoice.tag, {mono: true, copyable: true}) : null,
      valueRow('Expires', invoice.expiryHeight ? `At block ${invoice.expiryHeight.toLocaleString()}` : 'Never'),
      el('div', {class: 'row'}, el('div', {class: 'row-label'}, el('div', {class: 'row-help', text: 'Paying an invoice sends no reply. Check the destination for payments since the invoice was created.'})), check),
      result
    )
  );
}

function provisioningSection(record) {
  const prov = record.provisioning;
  const modes = {register: 'Register the identity on chain', pending: 'Reply “pending” and stop', fail: 'Reply “failed”'};
  const local = !/^https:/i.test(prov.webhook);
  return el(
    'div',
    {id: 'provisioning'},
    group(
      'Provisioning service',
      list(
        valueRow('Webhook', prov.webhook, {mono: true}),
        valueRow('This tester will', modes[prov.mode] || prov.mode),
        valueRow('New IDs go under', prov.parent ? `${prov.parent.fullyQualifiedName}` : '—'),
        ...(prov.decisions || []).map(d =>
          el(
            'div',
            {class: 'row'},
            statusIcon(d.state === 'Complete' ? 'pass' : d.state === 'Failed' ? 'fail' : 'info'),
            el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: d.name || 'Unnamed'}), el('div', {class: 'row-help mono', text: d.error || d.txids.join('  ') || d.decisionId})),
            badge(d.state, d.state === 'Complete' ? 'pass' : d.state === 'Failed' ? 'fail' : 'waiting')
          )
        ),
        ...(prov.events || []).map(e => el('div', {class: 'row'}, el('div', {class: 'row-label'}, el('div', {class: 'row-help', text: formatTime(e.at)}), el('div', {class: 'row-title', text: e.text}))))
      ),
      local
        ? 'This webhook is not public HTTPS, so Verus Desktop will not call it. Set a public URL in Settings and create the request again.'
        : 'Desktop checks the provisioning status every 10 minutes and the wallet every 5 seconds, so a registered ID shows up in Desktop shortly after its block.'
    )
  );
}

// ---------------------------------------------------------------------------------------------
// Activity and settings

function activityRow(item) {
  const type = findType(item.type);
  const [label, kind] = item.verdict === 'warn' ? ['Answered with warnings', 'warn'] : RECORD_STATUS[item.status] || [item.status, ''];
  return el(
    'div',
    {class: 'row activity-row', role: 'link', tabindex: '0', onclick: () => (location.hash = `#/r/${item.id}`), onkeydown: event => event.key === 'Enter' && (location.hash = `#/r/${item.id}`)},
    icon(type ? type.icon : 'activity', 'status-info'),
    el('div', {class: 'row-label'}, el('div', {class: 'row-title', text: item.title}), el('div', {class: 'row-help', text: [formatTime(item.createdAt), item.signerName].filter(Boolean).join(' · ')})),
    badge(label, kind)
  );
}

async function renderActivity() {
  setMain(page(el('h1', {text: 'Activity'}), el('div', {class: 'waiting'}, el('div', {class: 'spinner'}), 'Loading…')));
  let requests = [];
  try {
    requests = (await api('/api/requests')).requests;
  } catch (error) {
    setMain(page(el('h1', {text: 'Activity'}), banner(error.message, 'error')));
    return;
  }
  setMain(
    page(
      el('h1', {text: 'Activity'}),
      el('p', {class: 'lead', text: 'Every request this tester created, newest first, with what came back.'}),
      group(null, requests.length ? list(...requests.map(activityRow)) : list(el('div', {class: 'empty', text: 'No requests yet. Pick a request type in the sidebar to create one.'})))
    )
  );
}

async function renderSettings() {
  await refreshStatus();
  const status = state.status;
  const input = el('input', {type: 'url', value: status.publicUrl || '', placeholder: 'https://example.trycloudflare.com', 'aria-label': 'Public URL', autocomplete: 'off', spellcheck: 'false'});
  const save = el('button', {class: 'button primary', type: 'button'}, 'Save');
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await api('/api/settings', {method: 'POST', body: {publicUrl: input.value}});
      await refreshStatus();
      toast(input.value.trim() ? 'Public URL saved' : 'Public URL removed');
    } catch (error) {
      toast(error.message);
    } finally {
      save.disabled = false;
    }
  });
  const chain = status.chain || {};
  setMain(
    page(
      el('h1', {text: 'Settings'}),
      group(
        'Public URL',
        list(row('Public URL', el('div', {class: 'row-control'}, input, save), 'An HTTPS address that forwards to this tester.')),
        `Verus Desktop only posts replies and calls provisioning webhooks on public HTTPS addresses. Run a tunnel, for example “cloudflared tunnel --url ${status.localBase || 'http://127.0.0.1:4747'}”, and paste its address here. Redirect replies to this computer need no public URL.`
      ),
      group(
        'Daemon',
        list(
          valueRow('RPC address', status.rpcUrl, {mono: true}),
          status.ok
            ? [
                valueRow('Chain', `${chain.name} (${chain.systemId})`),
                valueRow('Block height', `${(chain.height || 0).toLocaleString()}${chain.synced ? '' : ', syncing'}`),
                valueRow('Daemon version', chain.version),
                valueRow('Wallet balance', status.balance == null ? '—' : `${status.balance} ${chain.name}`),
                valueRow('Wallet identities', String(identities().length)),
              ]
            : valueRow('Status', status.error)
        ),
        'Set in .env. Restart the tester after changing it.'
      ),
      group(
        'This tester',
        list(
          valueRow('Reply address', status.replyAddress, {mono: true, copyable: true}),
          valueRow('Verus Mobile library check', status.mobileCheck ? 'On' : 'Off')
        ),
        'Encrypted replies are sealed to the reply address, which the daemon derives from this tester’s private seed in data/state.json. The Verus Mobile check is turned on by VERUS_MOBILE_PATH in .env.'
      ),
      el('div', {class: 'form-actions'}, el('button', {class: 'button', type: 'button', onclick: async () => {await refreshStatus(true); renderSettings(); toast('Wallet identities reloaded');}}, icon('refresh'), 'Reload Identities'))
    )
  );
}

// ---------------------------------------------------------------------------------------------

async function boot() {
  await refreshStatus();
  try {
    state.catalog = state.status.ok ? await api('/api/catalog') : null;
  } catch (error) {
    state.catalog = null;
    state.status = {...state.status, ok: false, error: error.message};
  }
  route();
}

window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.recordId) {
    const id = state.recordId;
    api(`/api/requests/${id}`).then(({request}) => state.recordId === id && (updateDynamic(request), schedulePoll(request))).catch(() => {});
  }
});
setInterval(() => refreshStatus(), 30000);
boot();
