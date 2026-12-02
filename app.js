// 画面の動きと保存。メモの処理そのものは logic.js にある。

import { createState, sanitizeState, handleMessage, deleteById, GREETING } from './logic.js';

const STORAGE_KEY = 'kabeuchi.v1';
const MAX_MESSAGES = 300; // チャット履歴は最新300件だけ残す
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
      messages: Array.isArray(raw?.messages) ? raw.messages : [],
    };
  } catch {
    return { state: createState(), messages: [] };
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, messages: messages.slice(-MAX_MESSAGES) }));
  } catch (e) {
    console.error('保存に失敗しました', e);
  }
}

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

// ---------- 起動 ----------
if (messages.length === 0) {
  messages.push({ from: 'bot', text: GREETING, at: Date.now() });
  save();
}
renderChat();
renderMemos();

// オフラインでも開けるようにする（http/https で開いたときだけ動く）
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker の登録に失敗', e));
}
