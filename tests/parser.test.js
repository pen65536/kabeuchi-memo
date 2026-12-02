import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMessage, parseYesNo, normalize } from '../parser.js';

test('全角数字・全角記号を半角に直す', () => {
  assert.equal(normalize('１〜４'), '1~4');
});

test('ふつうの文はメモとして追加', () => {
  for (const t of [
    'claudecodeのプロジェクトをスマホのaiでも理解させたいな',
    'ヨハク、の公式snsで、ほかのアカウントをフォローすべきなんだろうか',
    'youtubemusicに投稿したいな',
    '経済産業省は仕事で必要な考えを言っているかも',
    '文部科学省、キャリアパスポート',
    '自己理解チャンネルとか作ろうかな',
    'ああ、これも今は解決するつもりないからメモで',
    'いや、これもメモで',
    '10時に会議が終わったら連絡',
    '2026年は終わった気がする',
    '何を作ろうかな',
    'なんだっけあの曲の名前、思い出したい',
  ]) {
    assert.deepEqual(parseMessage(t), { type: 'add', text: t }, t);
  }
});

test('一覧を出す言い方', () => {
  for (const t of [
    '何壁打ちしてたっけ',
    '何があったっけメモは',
    '何があったっけ',
    '何か溜まってる？',
    '何が溜まってる',
    'メモは？',
    'メモ見せて',
    'メモ一覧',
    '一覧',
    'なにがある？',
  ]) {
    assert.deepEqual(parseMessage(t), { type: 'list' }, t);
  }
});

test('番号を1つ消す言い方', () => {
  assert.deepEqual(parseMessage('ああ、2は終わった'), { type: 'delete', numbers: [2] });
  assert.deepEqual(parseMessage('8は消して'), { type: 'delete', numbers: [8] });
  assert.deepEqual(parseMessage('３番目は解決した'), { type: 'delete', numbers: [3] });
  assert.deepEqual(parseMessage('3つ目終わった'), { type: 'delete', numbers: [3] });
  assert.deepEqual(parseMessage('5削除'), { type: 'delete', numbers: [5] });
  assert.deepEqual(parseMessage('2済み'), { type: 'delete', numbers: [2] });
});

test('範囲・複数の番号を消す言い方', () => {
  assert.deepEqual(parseMessage('1から4全部消して'), { type: 'delete', numbers: [1, 2, 3, 4] });
  assert.deepEqual(parseMessage('1〜3消して'), { type: 'delete', numbers: [1, 2, 3] });
  assert.deepEqual(parseMessage('１～３は終わった'), { type: 'delete', numbers: [1, 2, 3] });
  assert.deepEqual(parseMessage('2-4消して'), { type: 'delete', numbers: [2, 3, 4] });
  assert.deepEqual(parseMessage('4から2消して'), { type: 'delete', numbers: [2, 3, 4] });
  assert.deepEqual(parseMessage('2と5消して'), { type: 'delete', numbers: [2, 5] });
  assert.deepEqual(parseMessage('1、3、5は終わった'), { type: 'delete', numbers: [1, 3, 5] });
  assert.deepEqual(parseMessage('2と5はどっちも消して'), { type: 'delete', numbers: [2, 5] });
  assert.deepEqual(parseMessage('1から3まで消して'), { type: 'delete', numbers: [1, 2, 3] });
});

test('全部消す言い方', () => {
  for (const t of ['全部消して', 'ぜんぶ終わった', 'メモ全部削除', '全部のメモを消して']) {
    assert.deepEqual(parseMessage(t), { type: 'deleteAll' }, t);
  }
});

test('元に戻す・使い方', () => {
  assert.deepEqual(parseMessage('元に戻して'), { type: 'undo' });
  assert.deepEqual(parseMessage('やっぱ取り消し'), { type: 'undo' });
  assert.deepEqual(parseMessage('使い方'), { type: 'help' });
});

test('空の文', () => {
  assert.deepEqual(parseMessage('   '), { type: 'empty' });
});

test('はい・いいえの見分け', () => {
  for (const t of ['はい', 'うん', 'いいよ', 'OK', 'お願い']) assert.equal(parseYesNo(t), 'yes', t);
  for (const t of ['いいえ', 'いや', 'やめて', 'キャンセル']) assert.equal(parseYesNo(t), 'no', t);
  assert.equal(parseYesNo('youtubeに投稿したい'), null);
});
