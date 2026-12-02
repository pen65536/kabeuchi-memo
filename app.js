// 画面の動きと保存。メモの処理そのものは logic.js にある。

import {
  createState,
  sanitizeState,
  sanitizeMessages,
  mergeData,
  handleMessage,
  deleteById,
  GREETING,
  MAX_MESSAGES,
} from './logic.js';
import { initSync } from './sync.js';

const STORAGE_KEY = 'kabeuchi.v1';
// この端末のメモを、どのアカウントのクラウドに合流済みか（初回ログイン時の合流を1回だけにするため）
const MERGED_KEY = 'kabeuchi.mergedUid';
const TIME_GAP_MS = 30 * 60 * 1000; // 30分以上空いたら時刻の区切りを入れる

const chatEl = document.getElementById('chat');
const form = document.getElementById('composer');
const input = document.getElementById('input');
const sendBtn = document.getElementById('send');
const countEl = document.getElementById('count');
const panel = document.getElementById('panel');
const memoList = document.getElementById('memo-list');

// ---------- 保存・読み込み ----------
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return {
      state: sanitizeState(raw?.state),
      messages: sanitizeMessages(raw?.messages),
    };
  } catch {
    return { state: createState(), messages: [] };
  }
}

function payload() {
  return { state, messages: messages.slice(-MAX_MESSAGES) };
}

// この端末にだけ保存する
function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload()));
  } catch (e) {
    console.error('保存に失敗しました', e);
  }
}

// この端末に保存し、ログイン中ならクラウドにも送る
function save() {
  saveLocal();
  if (sync && currentUser && syncReady) sync.save(payload());
}

// 同期の状態
let sync = null; // initSync の戻り値（設定なしなら null）
let currentUser = null; // ログイン中の人（いなければ null）
let syncReady = false; // 初回の合流が済み、クラウドに送ってよい状態か
let lastSyncError = null;

let { state, messages } = load();

// ---------- 表示 ----------
function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (diffDays === 0) return `本日 ${hm}`;
  if (diffDays === 1) return `昨日 ${hm}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

function bubbleEl(msg) {
  const el = document.createElement('div');
  el.className = `bubble ${msg.from}`;
  el.textContent = msg.text; // textContent で入れるので、送った文に HTML が含まれても実行されない
  if (Array.isArray(msg.list) && msg.list.length > 0) {
    const ol = document.createElement('ol');
    for (const item of msg.list) {
      const li = document.createElement('li');
      li.textContent = item;
      ol.appendChild(li);
    }
    el.appendChild(ol);
  }
  return el;
}

function renderChat() {
  chatEl.replaceChildren();
  let prev = 0;
  for (const msg of messages) {
    const dayChanged = new Date(prev).toDateString() !== new Date(msg.at).toDateString();
    if (!prev || dayChanged || msg.at - prev >= TIME_GAP_MS) {
      const sep = document.createElement('div');
      sep.className = 'time-sep';
      sep.textContent = formatTime(msg.at);
      chatEl.appendChild(sep);
    }
    chatEl.appendChild(bubbleEl(msg));
    prev = msg.at;
  }
  chatEl.scrollTop = chatEl.scrollHeight;
}

function renderMemos() {
  countEl.textContent = state.memos.length > 0 ? String(state.memos.length) : '';
  memoList.replaceChildren();
  if (state.memos.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'メモはまだありません';
    memoList.appendChild(li);
    return;
  }
  state.memos.forEach((memo, i) => {
    const li = document.createElement('li');
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = `${i + 1}.`;
    const txt = document.createElement('span');
    txt.className = 'txt';
    txt.textContent = memo.text;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'done';
    btn.textContent = '✓';
    btn.setAttribute('aria-label', `「${memo.text}」を消す`);
    btn.addEventListener('click', () => {
      const r = deleteById(state, memo.id);
      state = r.state;
      pushReplies(r.replies, Date.now());
      commit();
    });
    li.append(num, txt, btn);
    memoList.appendChild(li);
  });
}

function commit() {
  save();
  renderChat();
  renderMemos();
}

function pushReplies(replies, at) {
  for (const r of replies) messages.push({ from: 'bot', text: r.text, list: r.list, at });
}

// ---------- 送信 ----------
function send() {
  const text = input.value.trim();
  if (!text) return;
  const at = Date.now();
  messages.push({ from: 'me', text, at });
  const r = handleMessage(state, text, at);
  state = r.state;
  pushReplies(r.replies, at);
  input.value = '';
  autoResize();
  sendBtn.disabled = true;
  commit();
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  send();
  input.focus();
});

// パソコンでは Enter で送信、Shift+Enter で改行。
// スマホ（指で操作する端末）では Enter は改行にして、送信ボタンで送る。
const isTouch = window.matchMedia('(pointer: coarse)').matches;
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || isTouch) return;
  if (e.isComposing || e.keyCode === 229) return; // 日本語入力の変換確定の Enter では送らない
  e.preventDefault();
  send();
});

function autoResize() {
  input.style.height = 'auto';
  // scrollHeight には枠線が入らないので足す（足さないと常にスクロールバーが出る）
  const border = input.offsetHeight - input.clientHeight;
  input.style.height = `${Math.min(input.scrollHeight + border, 140)}px`;
}
input.addEventListener('input', () => {
  sendBtn.disabled = input.value.trim() === '';
  autoResize();
});

// ---------- メモ一覧パネル ----------
document.getElementById('open-panel').addEventListener('click', () => {
  renderMemos();
  panel.classList.add('open');
});
document.getElementById('close-panel').addEventListener('click', () => panel.classList.remove('open'));
panel.addEventListener('click', (e) => {
  if (e.target === panel) panel.classList.remove('open'); // 暗い部分を押しても閉じる
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') panel.classList.remove('open');
});

// ほかのタブで変更されたら読み直す
window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY) return;
  ({ state, messages } = load());
  renderChat();
  renderMemos();
});

// ---------- 同期（Firebase） ----------
const syncBtn = document.getElementById('sync-btn');

function updateSyncButton() {
  if (!sync) {
    syncBtn.hidden = true;
    return;
  }
  syncBtn.hidden = false;
  if (lastSyncError) syncBtn.textContent = '⚠ 同期';
  else if (currentUser) syncBtn.textContent = syncReady ? '☁ 同期中' : '☁ 接続中…';
  else syncBtn.textContent = 'ログイン';
}

// クラウドから届いた内容でこの端末を置き換える
function applyRemote(data) {
  state = sanitizeState(data.state);
  messages = sanitizeMessages(data.messages);
  saveLocal();
  renderChat();
  renderMemos();
}

function handleRemote({ data, fromCache }, user) {
  if (user !== currentUser) return;
  lastSyncError = null;
  if (!syncReady) {
    // 初回ログイン：サーバーの最新を受け取ってから、この端末のメモを合流させる
    if (fromCache) return;
    const merged = mergeData(data, payload());
    state = merged.state;
    messages = merged.messages;
    const at = Date.now();
    const notes = ['ログインしたよ。これでスマホとパソコンのメモが同期されるよ。'];
    if (data && merged.added > 0) notes.push(`この端末だけにあったメモ${merged.added}つも、まとめておいたよ。`);
    pushReplies(notes.map((text) => ({ text })), at);
    localStorage.setItem(MERGED_KEY, user.uid);
    syncReady = true;
    updateSyncButton();
    commit(); // まとめた内容をクラウドに送る
    return;
  }
  if (!data) {
    // クラウドが空（初めて使う・消された）なら、今の内容を送る
    if (!fromCache) save();
    return;
  }
  applyRemote(data);
  updateSyncButton();
}

function handleSyncError(e) {
  console.error('同期エラー', e);
  lastSyncError = e;
  updateSyncButton();
}

syncBtn.addEventListener('click', async () => {
  if (!sync) return;
  if (!currentUser) {
    try {
      await sync.signIn();
    } catch (e) {
      alert(`ログインできませんでした。\n${e?.code ?? e?.message ?? e}`);
    }
    return;
  }
  const errorNote = lastSyncError ? `\n\n直近のエラー：${lastSyncError.code ?? lastSyncError.message}` : '';
  if (confirm(`${currentUser.email ?? ''} でログイン中です。${errorNote}\n\nログアウトしますか？（この端末のメモはそのまま残ります）`)) {
    await sync.signOut();
  }
});

async function startSync() {
  sync = await initSync({
    onUser(user) {
      const wasSignedIn = currentUser !== null;
      currentUser = user;
      lastSyncError = null;
      // この端末がすでにこのアカウントに合流済みなら、すぐ送ってよい（オフラインでも端末に貯まる）
      syncReady = !!user && localStorage.getItem(MERGED_KEY) === user.uid;
      if (!user && wasSignedIn) localStorage.removeItem(MERGED_KEY);
      updateSyncButton();
    },
    onRemote: handleRemote,
    onError: handleSyncError,
  });
  updateSyncButton();
}

// ---------- 起動 ----------
if (messages.length === 0) {
  messages.push({ from: 'bot', text: GREETING, at: Date.now() });
  saveLocal();
}
renderChat();
renderMemos();
startSync();

// オフラインでも開けるようにする（http/https で開いたときだけ動く）
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // 新しい版に入れ替わったら1回だけ読み直す（初回のインストール時は読み直さない）
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker の登録に失敗', e));
}
