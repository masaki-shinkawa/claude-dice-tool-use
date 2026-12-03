# claude-dice-tool-use

Claude Messages API の `tool_use` を学ぶための CLI です。Claude が `roll_dice` を指定し、CLI がダイスを振ります。出目を `tool_result` として返すと、Claude が日本語で回答します。

## セットアップ

pnpm 12.25.1 を使います。`pnpm install` がプロジェクト用の Node.js 26.14.0 LTS を取得します。TypeScript の実行と `.env` の読み込みには Node.js の標準機能を使います。[pnpm のインストール手順](https://pnpm.io/installation)、[Node.js 26.14.0 のリリースノート](https://nodejs.org/en/blog/release/v26.14.0)

pnpm 10 からの自動切り替えに失敗する場合は、pnpm 12 を直接インストールしてから実行してください。

```sh
pnpm install
```

`ant auth login` で Claude Console にログインすると、公式 SDK が認証情報を読み取ります。すでにログイン済みなら、そのまま実行例に進めます。[Anthropic の認証ガイド](https://platform.claude.com/docs/en/manage-claude/authentication#sign-in-with-the-cli)

API キーで認証する場合は `.env.example` を `.env` にコピーし、`ANTHROPIC_API_KEY` を設定します。SDK は設定された API キーを優先します。[API キーの取得手順](https://platform.claude.com/docs/en/get-api-key)

既定モデルは Claude Haiku 5.5（`claude-haiku-5-5`）です。別のモデルを使う場合は、シェルまたは `.env` で `ANTHROPIC_MODEL` を指定します。シェルと `.env` に同じ変数がある場合は、シェルの値が優先されます。[Claude API の料金表](https://platform.claude.com/docs/en/about-claude/pricing)

## 実行例

```sh
pnpm start "1d100を振って"
pnpm start "3d6を振って"
pnpm start "3d6を振って" --trace
```

`1d100` は100面ダイス1個、`3d6` は6面ダイス3個です。たとえば `3d6` の回答は「出目は 2、5、4 で、合計は 11 です。」のようになります。

### 複数のツール呼び出し

```sh
pnpm start "1d100と3d6をそれぞれ振って。両方の結果が出たら、2つの合計を足した値を面数にしてダイスを1個振って" --trace
```

最初の2種類は独立しているので、Claude は同じ応答に2つの `tool_use` を入れられます。追加のダイスの面数は、その2つの結果を受け取ってから決まります。実際の呼び出しのまとまり方はClaudeが決めるため、下の図は最初の2件が同じ応答に入った場合の例です。

```mermaid
sequenceDiagram
    participant App as CLI
    participant Claude as Claude Messages API
    App->>Claude: 依頼文とツール定義
    Claude-->>App: tool_use 2件 (toolu_a は 1d100、toolu_b は 3d6)
    App->>App: 2件とも roll_dice で実行
    App->>Claude: 履歴と1つの user メッセージ (tool_result 2件)
    Claude-->>App: tool_use 1件 (toolu_c は結果に応じた面数)
    App->>App: 追加の roll_dice を実行
    App->>Claude: 履歴と1つの user メッセージ (tool_result 1件)
    Claude-->>App: end_turn と最終テキスト
```

`tool_result.tool_use_id` には対応する `tool_use.id` が入ります。たとえば `toolu_a` と `toolu_b` の2件を、同じ `user` メッセージの `content` に並べて返します。

### トレースを読む

`--trace` を付けると、次のJSONが1件ずつ標準エラーに出ます。

| `type` | 表示内容 |
| --- | --- |
| `api_request` | `messages.create()` に渡すリクエスト本文。ツール定義と履歴を含みます。 |
| `api_response` | SDK が受け取った正常応答の本文。`stop_reason` と `content` を確認できます。 |
| `tool_use` / `tool_result` | 個々のツール呼び出しと、その実行結果。 |

`api_request` と `api_response` の `body` が本文で、`round` は1から始まるAPIの往復番号です。トレースには認証ヘッダーを含めず、環境変数から読み込んだAPIキーやトークンが出力に含まれる場合は伏せます。Claude の最終回答は標準出力に出ます。

## リクエストの流れ

```mermaid
flowchart TD
    Start["CLI で受け取った依頼文を user メッセージにする"] --> Send["履歴とツール定義を messages.create で送る"]
    Send --> Reason{"Claude の stop_reason"}
    Reason -->|end_turn| Answer["最終テキストを標準出力に表示"]
    Reason -->|tool_use| Limit{"ツール実行が5ラウンド済みか？"}
    Reason -->|その他| Error["エラーを表示して終了"]
    Limit -->|はい| Error
    Limit -->|いいえ| Tools["応答内の各 tool_use を処理"]
    Tools --> History["assistant 応答と tool_result をまとめた user メッセージを履歴に追加"]
    History --> Send
```

## コードを読む順番

1. [`src/index.ts`](src/index.ts) の `main()` で CLI 引数とモデルの設定を読みます。認証情報の検出を公式 SDK に任せ、クライアントと依頼文を `runAgent()` に渡します。
2. [`src/agent.ts`](src/agent.ts) の `runAgent()` で最初の `messages.create()` を読みます。依頼文を `user` メッセージに入れ、`tools` で `roll_dice` の定義を渡します。
3. [`src/roll-dice.ts`](src/roll-dice.ts) の `rollDiceTool` と `rollDice()` を読みます。Claude に渡す JSON Schema と CLI 側の入力チェックを見比べられます。`3d6` なら `count: 3` と `sides: 6` を受け取り、`randomInt()` で出目を生成します。
4. [`src/agent.ts`](src/agent.ts) に戻り、`stop_reason` の分岐を読みます。`tool_use` なら応答全体を `assistant` として履歴に追加し、すべての呼び出しを処理します。呼び出しの `id` を結果の `tool_use_id` に入れ、結果を1つの `user` メッセージにまとめて次の `messages.create()` で返します。未知のツールや不正な引数の結果には `is_error: true` を付けます。
5. 同じループで追加の呼び出しを処理します。ツールを実行する応答は最大5ラウンドです。5ラウンド目の結果を返した後は最終回答を受け取れます。`end_turn` になれば最終テキストを取り出し、CLI が表示します。

公式ドキュメントも次の順番で読むと、実装と照らし合わせられます。

1. Claude の応答を受け取り、ツールの結果を返す基本手順。[Handle tool calls](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)
2. 1つの応答に複数の呼び出しがあるときの結果のまとめ方。[Parallel tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use)
3. `messages.create()` の引数と応答の TypeScript の型。[Messages API リファレンス](https://platform.claude.com/docs/en/api/typescript/messages/create)

## API キーなしで検証

```sh
pnpm test
pnpm typecheck
```

[`test/roll-dice.test.ts`](test/roll-dice.test.ts) で、出目の件数・範囲・合計、不正な入力の拒否を確認します。型チェックには `tsc --noEmit` を使います。
