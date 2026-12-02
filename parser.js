// 送られた文が「メモ追加／一覧／削除／全部削除／元に戻す／使い方」のどれかを見分ける。
// 画面に依存しない関数だけを置き、node --test でテストできるようにしている。

// 全角数字・全角英字・全角記号を半角に直し、前後の空白を取る
export function normalize(text) {
  return String(text ?? '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[～〜]/g, '~')
    .replace(/[，]/g, ',')
    .replace(/[　]/g, ' ')
    .trim();
}

// 文頭の「ああ、」「じゃあ」などの合いの手を取り除く
const FILLER = /^(?:ああ|あー|あっ|あ|えっと|えーと|じゃあ|じゃ|それじゃ|うん|よし|おっけー|ok|オッケー)[、,!！\s]*/i;
function stripFillers(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(FILLER, '');
  } while (s !== prev && s.length > 0);
  return s;
}

// 番号1つ分：「3」「3番」「3番目」「3つ目」
const NUM = String.raw`\d{1,4}(?:番目?|つ目)?`;
// 範囲：「1から4」「1~4」「1-4」「1ー4」（「まで」付きも可）
const RANGE_SEP = String.raw`\s*(?:から|~|-|ー|−|‐|–)\s*`;
const ITEM = String.raw`${NUM}(?:${RANGE_SEP}${NUM}(?:まで)?)?`;
// 複数：「2と5」「2,5」「2、5」「2・5」「2 5」
const LIST_SEP = String.raw`\s*(?:と|,|、|・|\s)\s*`;
const NUMSPEC = String.raw`${ITEM}(?:${LIST_SEP}${ITEM})*`;
// 「消して」「削除」「終わった」「済み」「解決」「完了」「done」など
const DELETE_VERB = String.raw`(?:消|けし|けす|削除|終わ|おわ|済|すん|解決|完了|done|ok|オッケー|クリア)`;
// 番号のあとに付いてよい言葉（「は」「を」「も」「全部」など）
const AFTER_NUM = String.raw`(?:番目?)?\s*(?:は|を|も|って|の)?\s*(?:全部|ぜんぶ|すべて|全て|両方|どっちも|とも)?\s*(?:の)?\s*(?:メモ)?\s*(?:は|を|も)?\s*(?:もう)?\s*`;

const DELETE_RE = new RegExp(String.raw`^(${NUMSPEC})${AFTER_NUM}${DELETE_VERB}`, 'i');
const DELETE_ALL_RE = new RegExp(
  String.raw`^(?:メモ\s*(?:を|は)?\s*)?(?:全部|ぜんぶ|すべて|全て)\s*(?:の)?\s*(?:メモ)?\s*(?:を|は)?\s*(?:もう)?\s*${DELETE_VERB}`,
  'i',
);

const MAX_RANGE = 200; // 「1から99999」のような極端な範囲で固まらないための上限

// 番号の指定文字列（例「1から4」「2と5」）を番号の配列にする
function parseNumberSpec(spec) {
  const numbers = new Set();
  const items = spec.split(new RegExp(LIST_SEP)).filter(Boolean);
  for (const item of items) {
    const found = item.match(/\d+/g) ?? [];
    if (found.length >= 2 && new RegExp(RANGE_SEP).test(item)) {
      let a = Number(found[0]);
      let b = Number(found[1]);
      if (a > b) [a, b] = [b, a];
      if (b - a > MAX_RANGE) b = a + MAX_RANGE;
      for (let n = a; n <= b; n++) numbers.add(n);
    } else {
      for (const f of found) numbers.add(Number(f));
    }
  }
  return [...numbers].sort((x, y) => x - y);
}

function isList(s) {
  if (s.length > 20) return false;
  return (
    /(?:何|なに|なん).*っけ[?？]?$/.test(s) ||
    /(?:何|なに).*(?:溜ま|たま|残って|のこって)/.test(s) ||
    /^(?:何|なに)(?:が|か)?\s*(?:ある|あった)[?？]?$/.test(s) ||
    /^(?:メモ|めも)\s*(?:は|を)?\s*[?？]?$/.test(s) ||
    /メモ\s*は\s*[?？]?$/.test(s) ||
    /(?:メモ|めも)\s*(?:の)?\s*(?:一覧|リスト|見せ|みせ|出し|だし|教え|おしえ|ある|残って|のこって)/.test(s) ||
    /^(?:一覧|いちらん|リスト|list|ls)\s*(?:見せて|出して)?[?？]?$/i.test(s)
  );
}

function isUndo(s) {
  return s.length <= 15 && /(?:元に戻|もとに戻|もとにもど|戻して|もどして|取り消|取消|とりけし|undo)/i.test(s);
}

function isHelp(s) {
  return /^(?:使い方|つかいかた|ヘルプ|help|\?|？)[?？]?$/i.test(s);
}

// 送った文を解釈する。
// 戻り値: { type: 'add', text } | { type: 'list' } | { type: 'delete', numbers } |
//         { type: 'deleteAll' } | { type: 'undo' } | { type: 'help' } | { type: 'empty' }
export function parseMessage(raw) {
  const original = String(raw ?? '').trim();
  if (!original) return { type: 'empty' };

  const s = stripFillers(normalize(original));
  if (!s) return { type: 'add', text: original };

  if (isHelp(s)) return { type: 'help' };
  if (isUndo(s)) return { type: 'undo' };

  const del = s.match(DELETE_RE);
  if (del) {
    const numbers = parseNumberSpec(del[1]);
    if (numbers.length > 0) return { type: 'delete', numbers };
  }
  if (s.length <= 20 && DELETE_ALL_RE.test(s)) return { type: 'deleteAll' };

  if (isList(s)) return { type: 'list' };

  return { type: 'add', text: original };
}

// 「本当に全部消す？」への返事を見分ける。はい→'yes'、いいえ→'no'、どちらでもない→null
export function parseYesNo(raw) {
  const s = normalize(raw).replace(/[。！!、,\s]/g, '');
  // 「いいえ」は「いい」と同じ始まりなので、「いいえ」側を先に調べる
  if (/^(?:いいえ|いや|やめ|だめ|ダメ|no|キャンセル|ストップ|待って|まって)/i.test(s) || /^n$/i.test(s)) return 'no';
  if (/^(?:はい|うん|いいよ|いい|ok|おけ|オッケー|おっけー|yes|消して|けして|お願い|おねがい|どうぞ)/i.test(s) || /^y$/i.test(s)) return 'yes';
  return null;
}
