import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createState, handleMessage, deleteById, sanitizeState } from '../logic.js';

// 文を順に送り、最後の状態と各返事を返す
function run(texts, state = createState()) {
  const all = [];
  for (const t of texts) {
    const r = handleMessage(state, t, 1000);
    state = r.state;
    all.push(r.replies);
  }
  return { state, all };
}

const texts = (state) => state.memos.map((m) => m.text);

test('スクショの会話の流れを再現できる', () => {
  let { state } = run([
    'A：スマホのaiに理解させたい',
    'B：ヨハクのSNS',
    'C：youtubemusic',
    'D：パソコンを繋いだら',
    'E：分類したい',
  ]);
  let r = handleMessage(state, '何壁打ちしてたっけ');
  assert.equal(r.replies[0].text, '溜まってるメモは5つだよ。');
  assert.equal(r.replies[0].list.length, 5);

  r = handleMessage(state, 'ああ、2は終わった');
  state = r.state;
  assert.equal(r.replies[0].text, '了解、「B：ヨハクのSNS」はメモから消したよ。');
  assert.deepEqual(texts(state), ['A：スマホのaiに理解させたい', 'C：youtubemusic', 'D：パソコンを繋いだら', 'E：分類したい']);

  ({ state } = run(['F', 'G', 'H', 'I：自己理解チャンネル'], state));
  r = handleMessage(state, '8は消して');
  state = r.state;
  assert.equal(r.replies[0].text, '了解、「I：自己理解チャンネル」はメモから消したよ。');

  r = handleMessage(state, '1から4全部消して');
  state = r.state;
  assert.equal(r.replies[0].text, '4つ消したよ。');
  assert.equal(r.replies[1].text, '残りは3つ。');
  assert.deepEqual(r.replies[1].list, ['F', 'G', 'H']);
});

test('ない番号を指定したら何も消さない', () => {
  const { state } = run(['a', 'b']);
  const r = handleMessage(state, '3は消して');
  assert.equal(r.replies[0].text, '3番はないよ。今のメモは2つだよ。何も消してないよ。');
  assert.deepEqual(texts(r.state), ['a', 'b']);
});

test('メモが空なら一覧も削除も空と答える', () => {
  assert.equal(handleMessage(createState(), 'メモは？').replies[0].text, 'メモは空だよ。');
  assert.match(handleMessage(createState(), '1は消して').replies[0].text, /メモは空/);
});

test('元に戻すと元の位置に戻る', () => {
  let { state } = run(['a', 'b', 'c', 'd']);
  state = handleMessage(state, '2と4消して').state;
  assert.deepEqual(texts(state), ['a', 'c']);
  const r = handleMessage(state, '元に戻して');
  assert.deepEqual(texts(r.state), ['a', 'b', 'c', 'd']);
  assert.equal(handleMessage(r.state, '元に戻して').replies[0].text, '戻せるメモはないよ。');
});

test('全部消すときは確認してから消す', () => {
  let { state } = run(['a', 'b']);
  let r = handleMessage(state, '全部消して');
  assert.equal(r.state.pending, 'deleteAll');
  assert.deepEqual(texts(r.state), ['a', 'b']);

  // いいえ → 消さない
  const no = handleMessage(r.state, 'いいえ');
  assert.deepEqual(texts(no.state), ['a', 'b']);
  assert.equal(no.state.pending, null);

  // はい → 全部消す → 元に戻せる
  const yes = handleMessage(r.state, 'はい');
  assert.deepEqual(texts(yes.state), []);
  assert.deepEqual(texts(handleMessage(yes.state, '元に戻して').state), ['a', 'b']);

  // はい・いいえ以外 → 確認を取り下げて、ふつうにメモする
  const other = handleMessage(r.state, '新しい思いつき');
  assert.deepEqual(texts(other.state), ['a', 'b', '新しい思いつき']);
  assert.equal(other.state.pending, null);
});

test('一覧の✓ボタンで消せて、元に戻せる', () => {
  const { state } = run(['a', 'b', 'c']);
  const r = deleteById(state, state.memos[1].id);
  assert.deepEqual(texts(r.state), ['a', 'c']);
  assert.deepEqual(texts(handleMessage(r.state, '元に戻して').state), ['a', 'b', 'c']);
});

test('壊れた保存データでも動く', () => {
  assert.deepEqual(sanitizeState(null), createState());
  const s = sanitizeState({ memos: [{ id: 7, text: 'x' }, null, { text: 1 }] });
  assert.deepEqual(texts(s), ['x']);
  assert.equal(s.nextId, 8);
});
