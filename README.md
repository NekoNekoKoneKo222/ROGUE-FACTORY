# MONO CHAOS — v1.0 COLOR AWAKENING

2～8人対応の2Dラグドール物理演算対戦ゲーム（TypeScript / React / Canvas 2D / Matter.js / Node.js / Express / Socket.IO）。

## ローカル起動

```bash
npm install
npm run dev
```

`http://localhost:3000` で開けます。

## 本番ビルド & 起動（Node 22+）

```bash
npm run build
npm start
```

## GitHub + Render へのデプロイ

リポジトリ直下に `render.yaml` と `.node-version` (`22.14.0`) を同梱しています。

1. このプロジェクトを GitHub リポジトリへプッシュします。
2. Render で **New + → Blueprint**（または **Web Service**）を選択してリポジトリを連携します。
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
   - **Environment Variable**: `NODE_ENV=production`, `NODE_VERSION=22.14.0`（必要に応じて `APP_URL` に公開URLを設定）
3. デプロイ完了後、公開URLを異なる端末で開いてルームコードでオンライン対戦できます。
