// メモの追加・一覧・削除・元に戻すの処理と、返事の文を作る。
// 画面（DOM）や保存には触らず、「今の状態」と「送った文」から「次の状態」と「返事」を返す。

import { parseMessage, parseYesNo } from './parser.js';

export const GREETING =
  'こんにちは。思いついたことを送ってくれたらメモしておくね。「何があったっけ」で一覧、「2は終わった」「1から4消して」で消せるよ。';

export const HELP_TEXT = [
  '使い方はこんな感じだよ。',
  '・思いついたことをそのまま送る → メモする',
  '・「何があったっけ」「メモは？」→ 番号つきで一覧を出す',
  '・「2は終わった」「8は消して」「1から4全部消して」「2と5消して」→ その番号を消す',
  '・「全部消して」→ 確認してから全部消す',
  '・「元に戻して」→ 直前に消したメモを戻す',
  '・右上のボタンからも一覧を見て消せるよ',
].join('\n');

export function createState() {
  return { memos: [], lastDeleted: null, pending: null, nextId: 1 };
}

// 古い保存データや壊れたデータでも動くように形を整える
export function sanitizeState(raw) {
  const base = createState();
  if (!raw || typeof raw !== 'object') return base;
  const memos = Array.isArray(raw.memos)
    ? raw.memos.filter((m) => m && typeof m.text === 'string' && m.id != null)
    : [];
  const maxId = memos.reduce((mx, m) => Math.max(mx, Number(m.id) || 0), 0);
  return {
    memos,
    lastDeleted: Array.isArray(raw.lastDeleted) ? raw.lastDeleted : null,
    pending: raw.pending === 'deleteAll' ? 'deleteAll' : null,
    nextId: Math.max(Number(raw.nextId) || 1, maxId + 1),
  };
}

export const MAX_MESSAGES = 300; // チャット履歴は最新300件だけ残す

// チャット履歴の形を整える（壊れたものを除き、時刻順にして最新300件に絞る）
export function sanitizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m.text === 'string' && Number.isFinite(m.at) && (m.from === 'me' || m.from === 'bot'))
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_MESSAGES);
}

// 初めてログインしたとき、この端末のメモ（local）をクラウドのメモ（remote）に合流させる。
// 同じ文のメモは1つにまとめる。チャット履歴は時刻順に混ぜ、あいさつの重複は1つにする。
// 戻り値: { state, messages, added }（added = クラウドに足したメモの数）
export function mergeData(remote, local) {
  const r = sanitizeState(remote?.state);
  const l = sanitizeState(local?.state);
  const have = new Set(r.memos.map((m) => m.text));
  let nextId = r.nextId;
  const added = [];
  for (const m of l.memos) {
    if (have.has(m.text)) continue;
    added.push({ ...m, id: nextId++ });
    have.add(m.text);
  }
  const state = { ...r, memos: [...r.memos, ...added], nextId, pending: null };

  const seen = new Set();
  let greeted = false;
  const messages = sanitizeMessages([...(remote?.messages ?? []), ...(local?.messages ?? [])])
    .filter((m) => {
      if (m.from === 'bot' && m.text === GREETING) {
        if (greeted) return false;
        greeted = true;
        return true;
      }
      const key = `${m.at}|${m.from}|${m.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return { state, messages, added: added.length };
}

// 返事1つ分: { text, list? }（list があれば番号つきで表示する）
function reply(text, list) {
  return list ? { text, list } : { text };
}

function listReply(memos, head) {
  if (memos.length === 0) return reply('メモは空だよ。');
  return reply(head ?? `溜まってるメモは${memos.length}つだよ。`, memos.map((m) => m.text));
}

function remainingReply(memos) {
  if (memos.length === 0) return reply('これでメモは空になったよ。');
  return reply(`残りは${memos.length}つ。`, memos.map((m) => m.text));
}

function addMemo(state, text, now) {
  const memo = { id: state.nextId, text, createdAt: now };
  return {
    state: { ...state, memos: [...state.memos, memo], nextId: state.nextId + 1, pending: null },
    replies: [reply(`メモしたよ：「${text}」`)],
  };
}

// 指定した位置（0始まり）のメモを消し、元に戻せるよう記録する
function removeAt(state, indexes) {
  const set = new Set(indexes);
  const removed = state.memos
    .map((memo, index) => ({ memo, index }))
    .filter(({ index }) => set.has(index));
  const memos = state.memos.filter((_, i) => !set.has(i));
  return { state: { ...state, memos, lastDeleted: removed, pending: null }, removed };
}

function deletedText(removed) {
  if (removed.length === 1) return `了解、「${removed[0].memo.text}」はメモから消したよ。`;
  return `${removed.length}つ消したよ。`;
}

function handleDelete(state, numbers) {
  const count = state.memos.length;
  if (count === 0) return { state, replies: [reply('メモは空だよ。消すものがないみたい。')] };
  const missing = numbers.filter((n) => n < 1 || n > count);
  if (missing.length > 0) {
    const shown = missing.length > 5 ? `${missing.slice(0, 5).join('、')}…` : missing.join('、');
    return {
      state: { ...state, pending: null },
      replies: [listReply(state.memos, `${shown}番はないよ。今のメモは${count}つだよ。何も消してないよ。`)],
    };
  }
  const result = removeAt(state, numbers.map((n) => n - 1));
  const replies = [reply(deletedText(result.removed))];
  // 1つだけ消したときは短く、複数消したときは Duet のように残りも見せる
  if (result.removed.length > 1 || result.state.memos.length === 0) {
    replies.push(remainingReply(result.state.memos));
  }
  return { state: result.state, replies };
}

function handleUndo(state) {
  const removed = state.lastDeleted;
  if (!removed || removed.length === 0) {
    return { state: { ...state, pending: null }, replies: [reply('戻せるメモはないよ。')] };
  }
  // 元の位置に、前から順に差し込む
  const memos = [...state.memos];
  for (const { memo, index } of [...removed].sort((a, b) => a.index - b.index)) {
    memos.splice(Math.min(index, memos.length), 0, memo);
  }
  const text =
    removed.length === 1 ? `「${removed[0].memo.text}」を戻したよ。` : `${removed.length}つ戻したよ。`;
  return {
    state: { ...state, memos, lastDeleted: null, pending: null },
    replies: [reply(text), listReply(memos)],
  };
}

// 送った文1つを処理する
export function handleMessage(state, text, now = Date.now()) {
  // 「全部消していい？」の返事を待っているとき
  if (state.pending === 'deleteAll') {
    const yn = parseYesNo(text);
    if (yn === 'yes') {
      const result = removeAt(state, state.memos.map((_, i) => i));
      return {
        state: result.state,
        replies: [reply(`${result.removed.length}つ全部消したよ。間違えたら「元に戻して」で戻せるよ。`)],
      };
    }
    if (yn === 'no') {
      return { state: { ...state, pending: null }, replies: [reply('了解、消すのはやめておいたよ。')] };
    }
    // はい・いいえ以外が来たら確認は取り下げて、普通に処理する
    state = { ...state, pending: null };
  }

  const cmd = parseMessage(text);
  switch (cmd.type) {
    case 'empty':
      return { state, replies: [] };
    case 'add':
      return addMemo(state, cmd.text, now);
    case 'list':
      return { state, replies: [listReply(state.memos)] };
    case 'delete':
      return handleDelete(state, cmd.numbers);
    case 'deleteAll':
      if (state.memos.length === 0) return { state, replies: [reply('メモは空だよ。')] };
      return {
        state: { ...state, pending: 'deleteAll' },
        replies: [reply(`メモ${state.memos.length}つを全部消していい？「はい」か「いいえ」で答えてね。`)],
      };
    case 'undo':
      return handleUndo(state);
    case 'help':
      return { state, replies: [reply(HELP_TEXT)] };
    default:
      return addMemo(state, String(text).trim(), now);
  }
}

// 一覧画面の ✓ ボタンから1つ消す
export function deleteById(state, id) {
  const index = state.memos.findIndex((m) => m.id === id);
  if (index < 0) return { state, replies: [] };
  const result = removeAt(state, [index]);
  return { state: result.state, replies: [reply(`「${result.removed[0].memo.text}」を消したよ（一覧から）。`)] };
}
