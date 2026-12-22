# SYSTEM BREAKER — v1.0 FIRST BOOT

仮想OS **BREAK OS** の内部で棒人間同士が戦う、2D物理演算対戦アクションゲームです。  
Phaser 3 + Matter.js + React + Node.js + Express + Socket.IO で構成されています。

## 主な機能

- **ウィンドウ物理演算**: 近づいて右クリックで掴み、`F` で投擲、積み重ね、耐久値0でガラス破砕＆クラッシュ再起動
- **ファイル武器システム**: `.txt` / `.zip` / `.png` / `.mp3` / `.exe` / `.gif` + File Explorer での決定的ファイル合成
- **8種の動作するアプリ**: Paint（描画図形を物理生成）、Notepad（文字弾）、Calculator（安全な四則演算パーサーで強化）、File Explorer、Terminal（仮想コマンド）、Task Manager（自プロセス管理）、Browser（架空ショップ）、Media Player（音波ループ）
- **6部位ラグドール物理演算** & 14種の棒人間アニメーション
- **4つのゲームモード** (+ Training): `DESKTOP BRAWL` / `LAST PROCESS` / `SYSTEM CAPTURE` / `VIRUS INVASION`
- **7つのシステムイベント**: 事前警告付き（巨大NPCカーソル侵入含む）
- **オンラインマルチプレイ**: Socket.IO サーバー権威型・ルームコード参加・最大8人・CPU補充・Ping表示・再接続対応

## ローカル実行

```bash
npm install
npm run dev
```

ブラウザで `http://localhost:3000` を開きます。

## GitHub → Render で公開する手順

1. このリポジトリを GitHub にプッシュします（AI Studio の **GitHub** ボタンからも連携できます）。
2. [Render](https://render.com/) にログインし、**New +** → **Blueprint**（または **Web Service**）を選択します。
3. GitHub リポジトリを接続します。
4. `render.yaml` により自動設定されます。手動作成する場合は以下を指定してください：
   - **Runtime**: `Node`
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/healthz`
   - **Environment Variable**: `NODE_ENV=production`
5. **Create Web Service** をクリックしてデプロイ完了です。Render は自動で `PORT` 環境変数を注入し、WebSocket（Socket.IO）も同一ポートで動作します。

> Note: Render 無料プランではスリープ後に初回アクセスで数秒の起動時間がかかる場合があります。またインメモリのルーム状態はサーバー再起動時にリセットされます。
