// Firebase の設定。
// ここに入る apiKey などは、ブラウザに渡すことが前提の「公開してよい値」。
// メモを他人から守るのは Firestore のルール（firestore.rules）で、この値を隠す必要はない。
// null にすると同期なし（この端末の中だけに保存）で動く。
export const firebaseConfig = {
  apiKey: 'AIzaSyCOT9HNRjMlcQoFCtNWOQRHu4LgPwCHCaU',
  authDomain: 'kabeuchi-memo.firebaseapp.com',
  projectId: 'kabeuchi-memo',
  storageBucket: 'kabeuchi-memo.firebasestorage.app',
  messagingSenderId: '367462919315',
  appId: '1:367462919315:web:2fed68c902f6d82df4f166',
};
