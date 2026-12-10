# 開発者・エージェント向けガイド

## 分担と依存関係

- `game/engine.js`：ゲーム担当。職業、AI、移動、攻撃、HP、試合の終了条件と描画用状態を管理する。DOM、Canvas、WebSocket、Cloudflareには依存させない。
- `online/client.js` と `worker/index.js`：オンライン担当。接続先、部屋、通信、切断を管理する。攻撃やHPを計算しない。
- `index.html`：共通の画面・描画・キーボード/タッチ入力と、ゲーム・オンラインをつなぐ部分。共有ファイルの変更や境界の変更は両担当で調整する。
- `tests/game.test.cjs`：境界を含む回帰テスト。`README.md`：利用・公開手順。

ゲーム画面はビルド不要の通常のスクリプトを、`game/engine.js`、`online/client.js`、インラインの画面処理の順に読み込む。`file://` で開く使い方も維持する。ファイル分割・追加時はHTMLの読み込み順とPagesへの公開対象を確認する。

## ゲーム側の契約

`SkyboundGame.createMatch(playerKind, enemyKind, playerIndex, ai)` は `{state, setInput, update}` を返す。

- 職業IDは `knight` / `mage` / `sniper`。`playerIndex` はオンライン上の自分の席（0または1）、`ai` は相手をAIにする場合に `true`。
- `setInput('player' | 'enemy', input)` に `{left, right, jump, attack, skill}` の真偽値をすべて渡す。押下の立ち上がりは即時に処理され、押し続けている攻撃・スキルは更新時にも処理される。入力イベントをフレーム単位でまとめると短い押下や二段ジャンプが消えるので、到着順に渡す。
- `update(dt, viewportHeight)` は秒単位で試合を進め、HPまたは制限時間によって試合が終了した場合に `true` を返す。呼び出し側は従来どおり `dt` を最大0.033秒に制限する。`viewportHeight` は既存の画面外復帰判定を維持するために必要。
- `state` は描画・HUD・勝敗判定のための現在状態（`player`, `enemy`, `projectiles`, `particles`, `elapsed`, `screenShake`）。画面側は読み取り専用として扱い、ゲーム状態はエンジンの入力・更新を通じて変更する。弾の `owner` はファイターへの参照であり、状態全体をそのままJSON化する契約ではない。
- `SkyboundGame.classes`, `platforms`, `W`, `FLOOR`, `emptyInput()` は画面側でも使う。共有する値や職業IDの変更は画面・Worker・テストも確認する。

## オンライン側の契約

`SkyboundOnline.serverUrl(location)` はローカル接続または公開WorkerのURLを返す。`createClient(baseUrl, callbacks)` は `{connect, send, close}` を返す。

- `connect(create, code)` は部屋作成または既存コードへの接続を開始する。`callbacks` は `onCode`, `onStatus`, `onMessage`, `onClose`, `onFailure` を受け取る。
- `send(message)` は接続中ならJSONを送って `true`、送信できない状態なら `false` を返す。`close()` 後は保留中の部屋作成結果や接続イベントを無視する。
- 既存Workerの通信形式を維持する。受信は `welcome`、`lobby`、`game_start`、`input`、`game_over`、`peer_left`、`error`。送信は `ready`、`input`、`finish`。入力は上記の5個の真偽値、席と勝者は0または1、引き分けの勝者は `null`。
- 職業IDの検証はWorkerにもある。職業を追加・削除する際は `worker/index.js` の `VALID_CLASSES` と画面・エンジンを一緒に更新する。
- 結果はクライアントの申告をWorkerが中継する方式で、サーバー権威ではない。現状の別々のシミュレーションには通信遅延によるずれや不正操作のリスクがある。分離だけで決定論やずれの解消は保証されない。

## 検証・公開

変更に応じて `node --test tests/game.test.cjs` を実行する。オンライン関連の変更は `npm run dev` でローカルWorkerを起動し、2画面で部屋作成・参加・入力・切断・勝敗も確認する。公開後の挙動を変更するときはWorkerとPagesのどちらを更新する必要があるか明確にする。

PagesはGitへのpushだけでは更新されない。手動公開時は `index.html` だけでなく `game/engine.js` と `online/client.js` も同じ相対パスで配置する。Workerのデプロイとゲーム画面のデプロイは別である。詳細は `README.md` を参照する。
