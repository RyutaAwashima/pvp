# SKYBOUND DUEL

ブラウザーですぐ遊べる、HTML/CSS/JavaScript製の横スクロール対戦アクションです。AI対戦は静的ページだけで動作します。オンライン対戦にはCloudflare WorkersとDurable Objectsを使います。

## 遊び方

GitHub Pagesで公開するか、`index.html` をブラウザーで開いてください。開始画面で職業を選び、「AIと対戦する」を押すとゲームが始まります。

- **PC**：A / D または ← / → で移動、W / ↑ / Space でジャンプ（空中でもう一度可能）、J で攻撃、K で職業スキル
- **スマートフォン**：画面下のバーチャルパッドをタップ（ジャンプは空中でももう一度押せる）
- **勝利条件**：60秒以内に相手のHPを0にする。時間切れの場合はHPが多い方の勝利

## オンライン対戦

オンライン対戦は2人用のルームコード方式です。各プレイヤーが職業を選んで同じ部屋に接続すると試合が始まります。

### ローカルで試す

1. Node.js 22.12以降を用意して、リポジトリで `npm install` を実行します。
2. `npm run dev` でCloudflare Workerを起動します（通常は `http://localhost:8787`）。
3. ブラウザーで `index.html` を開きます。ローカルで開いた場合、対戦サーバーは自動的に `http://localhost:8787` に接続します。
4. 1つ目の画面で「部屋を作る」を押し、表示された8文字のコードを2つ目の画面に入力して「参加する」を押します。
5. 待機中にやめる場合は「接続を終了する」を押します。

回帰テストは `node --test tests/game.test.cjs` で実行できます。

## 開発の分担

ゲームのルール・AIは `game/engine.js`、オンライン接続は `online/client.js` と `worker/index.js`、画面・描画・両者の接続は `index.html` で扱います。境界の使い方や担当間で調整が必要な変更は [AGENTS.md](./AGENTS.md) を参照してください。

### Cloudflareへ公開する

1. Cloudflareアカウントで `npx wrangler login` を実行します。
2. `npm run deploy` でWorkerをデプロイします。
3. ゲーム画面はCloudflare Pagesに別途公開します。`index.html`、`game/engine.js`、`online/client.js` を同じ相対パスでデプロイしてください。Gitへのpushだけでは手動デプロイのPagesは更新されません。
4. 公開ページでは、ゲーム画面に設定済みのWorkerへ自動的に接続します。別のWorkerを使用する場合は、`online/client.js` の `serverUrl` を変更して画面を再公開してください。

`skybound-duel` Pagesプロジェクトに画面を手動公開する場合：

```sh
stage="$(mktemp -d)"
mkdir -p "$stage/game" "$stage/online"
cp index.html "$stage/index.html"
cp game/engine.js "$stage/game/engine.js"
cp online/client.js "$stage/online/client.js"
npx wrangler pages deploy "$stage" --project-name skybound-duel --branch main
```

Workerの変更がない場合、画面の再公開に `npm run deploy` は不要です。

Cloudflare Workerが部屋とWebSocket接続を管理し、参加者の操作を相手へ中継します。現在は各ブラウザーが戦闘シミュレーションを個別に実行する試作方式です。通信遅延による状態ずれや不正操作をサーバー側で防ぐ機能はなく、勝敗の最終判定もサーバー権威ではありません。サーバー権威の対戦にするには、戦闘ロジックを共有可能なモジュールへ分離し、サーバー上で実行する必要があります。部屋コードは作成から10分で期限切れになります。

## 職業

- **騎士**：耐久力が高く、近距離の剣攻撃と突進斬りが得意
- **魔法使い**：魔法弾と範囲攻撃を使う
- **狙撃手**：高速・長射程の弾と貫通弾を使う

AI対戦では選択した職業以外からランダムに選ばれます。オンライン対戦では各プレイヤーが選んだ職業になります。

## 今後の拡張

対戦相手はAIまたはオンラインのプレイヤーです。オンライン版は部屋管理と操作中継を追加しています。戦闘シミュレーションのサーバー権威化、切断後の再接続、オンライン再戦は今後の拡張項目です。
