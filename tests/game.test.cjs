const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createGame() {
  const elements = new Map();
  const handlers = {};
  const frames = [];
  function element(id) {
    if (!elements.has(id)) {
      const listeners = {};
      const classes = new Set(id === 'resultScreen' ? ['hidden'] : []);
      elements.set(id, {
        value: '', textContent: '', disabled: false, style: {}, dataset: {},
        classList: {
          add: (...names) => names.forEach(name => classes.add(name)),
          remove: (...names) => names.forEach(name => classes.delete(name)),
          contains: name => classes.has(name),
          toggle: (name, force) => {
            if (force === undefined ? !classes.has(name) : force) classes.add(name);
            else classes.delete(name);
          },
        },
        addEventListener: (type, callback) => { listeners[type] = callback; },
        click: () => listeners.click?.(),
        getContext: () => new Proxy({}, {
          get: (_, property) => property === 'createLinearGradient'
            ? () => ({ addColorStop() {} })
            : () => {},
          set: () => true,
        }),
      });
    }
    return elements.get(id);
  }
  const document = {
    querySelector: selector => element(selector.slice(1)),
    querySelectorAll: selector => selector === '.class-choice'
      ? ['knight', 'mage', 'sniper'].map(id => {
        const choice = element(id);
        choice.dataset.class = id;
        return choice;
      })
      : [],
  };
  class FakeWebSocket {
    static OPEN = 1;
    constructor(url) {
      this.url = String(url);
      this.readyState = 1;
      this.listeners = {};
      this.sent = [];
      sockets.push(this);
    }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    send(message) { this.sent.push(JSON.parse(message)); }
    close() { this.readyState = 3; this.listeners.close?.(); }
    receive(message) { this.listeners.message?.({ data: JSON.stringify(message) }); }
  }
  const sockets = [];
  const context = {
    document, WebSocket: FakeWebSocket, URL, console,
    fetch: async () => ({ ok: true, json: async () => ({ code: 'ABCDEFGH' }) }),
    addEventListener: (type, callback) => { handlers[type] = callback; },
    requestAnimationFrame: callback => frames.push(callback),
    performance: { now: () => 0 },
    devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800,
  };
  const html = fs.readFileSync('index.html', 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace('  render();\n})();', '  globalThis.testGame={get player(){return player},get enemy(){return enemy},get online(){return online}};\n  render();\n})();');
  vm.runInNewContext(script, context);
  return { element, handlers, frames, sockets, state: context.testGame };
}

test('AI match runs and jumping twice is limited until landing', () => {
  const game = createGame();
  game.element('startBtn').click();
  game.frames.shift()(16);
  const key = type => game.handlers[type]({ key: 'w', preventDefault() {} });
  key('keydown'); key('keyup'); key('keydown'); key('keyup'); key('keydown');
  assert.equal(game.state.player.jumps, 2);
  assert.equal(game.element('time').textContent, 60);
});

test('online room restores input relay and reports peer disconnect', async () => {
  const game = createGame();
  game.element('serverUrl').value = 'http://localhost:8787';
  game.element('createRoomBtn').click();
  await new Promise(resolve => setImmediate(resolve));
  const socket = game.sockets[0];
  assert.equal(socket.url, 'ws://localhost:8787/ws/ABCDEFGH');
  socket.receive({ type: 'welcome', playerIndex: 0 });
  assert.equal(socket.sent[0].type, 'ready');
  socket.receive({ type: 'game_start', classes: ['knight', 'mage'] });
  assert.equal(game.element('pName').textContent, 'PLAYER 1');
  const key = type => game.handlers[type]({ key: 'w', preventDefault() {} });
  key('keydown'); key('keyup'); key('keydown');
  assert.deepEqual(socket.sent.filter(message => message.type === 'input').map(message => message.input.jump), [true, false, true]);
  socket.receive({ type: 'input', playerIndex: 1, input: { left: false, right: false, jump: true, attack: false, skill: false } });
  socket.receive({ type: 'input', playerIndex: 1, input: { left: false, right: false, jump: false, attack: false, skill: false } });
  socket.receive({ type: 'input', playerIndex: 1, input: { left: false, right: false, jump: true, attack: false, skill: false } });
  assert.equal(game.state.enemy.jumps, 2);
  socket.receive({ type: 'peer_left' });
  assert.equal(game.element('resultTitle').textContent, '接続が切れました');
});

test('online match waits for the server result', async () => {
  const game = createGame();
  game.element('serverUrl').value = 'http://localhost:8787';
  game.element('createRoomBtn').click();
  await new Promise(resolve => setImmediate(resolve));
  const socket = game.sockets[0];
  socket.receive({ type: 'welcome', playerIndex: 0 });
  socket.receive({ type: 'game_start', classes: ['knight', 'mage'] });
  game.state.enemy.hp = 0;
  game.frames.shift()(16);
  assert.equal(socket.sent.at(-1).type, 'finish');
  assert.equal(game.element('resultScreen').classList.contains('hidden'), true);
  socket.receive({ type: 'game_over', winner: 1 });
  assert.equal(game.element('resultTitle').textContent, '敗北…');
});
