// Firebase（Google ログイン＋Firestore）でメモをスマホとパソコンで同期する。
// データは users/{ログインした人のID} の1つの文書に、JSON 文字列として丸ごと入れる。
// firebase-config.js が null のときは何もしない（同期なしで動く）。

import { firebaseConfig } from './firebase-config.js';

const FIREBASE_VERSION = '13.4.0';
const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

function parse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// handlers:
//   onUser(user | null)                       ログイン状態が変わったとき
//   onRemote({ data, fromCache }, user)       クラウドのデータが届いたとき（data は無ければ null）
//   onError(error)                            読み書きに失敗したとき
// 戻り値: { signIn, signOut, save } または null（設定なし・読み込み失敗）
export async function initSync({ onUser, onRemote, onError }) {
  if (!firebaseConfig) return null;

  let appMod, authMod, fs;
  try {
    [appMod, authMod, fs] = await Promise.all([
      import(`${CDN}/firebase-app.js`),
      import(`${CDN}/firebase-auth.js`),
      import(`${CDN}/firebase-firestore.js`),
    ]);
  } catch (e) {
    // オフラインで Firebase のプログラムを読めないときは、同期なしで動かす
    console.warn('Firebase を読み込めませんでした', e);
    onError?.(e);
    return null;
  }

  const app = appMod.initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  // オフラインでも読み書きでき、つながったら自動で送られるようにする
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });

  let ref = null;
  let unsubscribe = null;

  // ポップアップが使えずリダイレクトでログインしたときの結果を受け取る
  authMod.getRedirectResult(auth).catch((e) => onError?.(e));

  authMod.onAuthStateChanged(auth, (user) => {
    unsubscribe?.();
    unsubscribe = null;
    ref = null;
    onUser(user);
    if (!user) return;
    ref = fs.doc(db, 'users', user.uid);
    unsubscribe = fs.onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        // 自分の書き込みがまだ送信中のときは、自分の変更が反映済みなので無視する
        if (snap.metadata.hasPendingWrites) return;
        const data = snap.exists() ? parse(snap.data().data) : null;
        onRemote({ data, fromCache: snap.metadata.fromCache }, user);
      },
      (e) => onError?.(e),
    );
  });

  return {
    async signIn() {
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await authMod.signInWithPopup(auth, provider);
      } catch (e) {
        if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return;
        if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
          await authMod.signInWithRedirect(auth, provider);
          return;
        }
        throw e;
      }
    },
    signOut: () => authMod.signOut(auth),
    // 送信は待たない（オフラインでも端末に貯めて、つながったら送られる）
    save(payload) {
      if (!ref) return;
      fs.setDoc(ref, { data: JSON.stringify(payload), updatedAt: fs.serverTimestamp() }).catch((e) => onError?.(e));
    },
  };
}
