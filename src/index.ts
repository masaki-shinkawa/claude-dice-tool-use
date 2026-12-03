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
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const model = process.env.ANTHROPIC_MODEL?.trim();
  if (!apiKey || !model) {
    const missing = [];
    if (!apiKey) missing.push("ANTHROPIC_API_KEY");
    if (!model) missing.push("ANTHROPIC_MODEL");
    console.error(`設定が必要な環境変数 ${missing.join(", ")}`);
    process.exitCode = 1;
    return;
  }

  // SDK のログを切り、CLI に出す文字列にキーがあれば伏せる。
  const client = new Anthropic({ apiKey, logLevel: "off" });
  const redact = (text: string) => text.replaceAll(apiKey, "[REDACTED]");

  try {
    const answer = await runAgent(
      client,
      model,
      prompt,
      trace ? (json) => console.error(redact(json)) : undefined,
    );
    console.log(redact(answer));
  } catch (error) {
    // API のエラー本文にはリクエストの情報が含まれ得るので、HTTP ステータスだけを表示する。
    let message = error instanceof Error ? error.message : "処理に失敗しました。";
    if (error instanceof Anthropic.APIError) {
      const status = error.status ? `HTTP ${error.status}` : "接続エラー";
      message = `Claude API の呼び出しに失敗しました（${status}）。`;
    }
    console.error(redact(message));
    process.exitCode = 1;
  }
}

await main();
