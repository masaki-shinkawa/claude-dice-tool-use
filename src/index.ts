import Anthropic from "@anthropic-ai/sdk";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { runAgent } from "./agent.ts";

async function main(): Promise<void> {
  // --trace を取り除き、残りの引数を Claude への依頼文にする。
  const args = process.argv.slice(2);
  const trace = args.includes("--trace");
  const prompt = args.filter((arg) => arg !== "--trace").join(" ").trim();

  if (!prompt) {
    console.error('使い方 pnpm start "3d6を振って" [--trace]');
    process.exitCode = 1;
    return;
  }

  // .env があれば Node.js の標準機能で読む。既存の環境変数が優先される。
  if (existsSync(".env")) loadEnvFile();
  // モデルの指定がなければ、料金の低い Claude Haiku 5.5 を使う。
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5";

  // SDK が環境変数や ant auth login の認証情報を探す。ログは無効にする。
  const client = new Anthropic({ logLevel: "off" });
  const redact = (text: string) => {
    // 環境変数のキーやトークンが表示内容に含まれていれば伏せる。
    for (const credential of [client.apiKey, client.authToken]) {
      if (credential) text = text.replaceAll(credential, "[REDACTED]");
    }
    return text;
  };

  try {
    const answer = await runAgent(
      client,
      model,
      prompt,
      trace ? (event) => console.error(redact(JSON.stringify(event))) : undefined,
    );
    console.log(redact(answer));
  } catch (error) {
    // API のエラー本文は伏せ、認証の案内か HTTP ステータスを表示する。
    let message = error instanceof Error ? error.message : "処理に失敗しました。";
    if (error instanceof Anthropic.AuthenticationError
      || (error instanceof Error && error.message.startsWith("Could not resolve authentication method."))) {
      message = "Claude API の認証に失敗しました。ant auth login または ANTHROPIC_API_KEY の設定を確認してください。";
    } else if (error instanceof Anthropic.APIError) {
      const status = error.status ? `HTTP ${error.status}` : "接続エラー";
      message = `Claude API の呼び出しに失敗しました（${status}）。`;
    }
    console.error(redact(message));
    process.exitCode = 1;
  }
}

await main();
