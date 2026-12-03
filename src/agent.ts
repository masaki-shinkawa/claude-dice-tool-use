import type Anthropic from "@anthropic-ai/sdk";
import { rollDice, rollDiceTool } from "./roll-dice.ts";

const maxToolRounds = 5;

export async function runAgent(
  client: Anthropic,
  model: string,
  prompt: string,
  trace?: (event: object) => void,
): Promise<string> {
  // 初回の履歴には、CLI で受け取った依頼文だけを入れる。
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];

  for (let round = 0; ; round += 1) {
    // 2回目以降も、ツール定義とそれまでの履歴を丸ごと送る。
    const request: Anthropic.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: 1024,
      system: "日本語で簡潔に回答してください。ダイスを振る依頼には roll_dice を呼び出し、返された出目と合計を伝えてください。",
      tools: [rollDiceTool],
      messages,
    };

    // API の本文を送信の前後に記録し、同じ番号で対応づける。
    trace?.({ type: "api_request", round: round + 1, body: request });
    const response = await client.messages.create(request);
    trace?.({ type: "api_response", round: round + 1, body: response });

    if (response.stop_reason === "end_turn") {
      // 通常終了時は最後の応答からテキストブロックを取り出す。
      const answer = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
      if (!answer) throw new Error("Claude の最終応答にテキストがありません。");
      return answer;
    }
    if (response.stop_reason !== "tool_use") {
      throw new Error(`Claude の応答が途中で終了しました（${response.stop_reason}）。`);
    }

    // 5回目の結果まで返す。次の応答でもツールを要求されたら打ち切る。
    if (round === maxToolRounds) {
      throw new Error(`ツール実行が上限の ${maxToolRounds} ラウンドに達しました。`);
    }

    const calls = response.content.filter((block) => block.type === "tool_use");
    if (calls.length === 0) throw new Error("Claude の応答に tool_use ブロックがありません。");

    // ツール呼び出しと一緒に届いたテキストも含めて、Claude の応答を履歴に残す。
    messages.push({ role: "assistant", content: response.content });

    const results = calls.map((call): Anthropic.ToolResultBlockParam => {
      trace?.(call);

      // 呼び出しごとに結果を作る。ある呼び出しが失敗しても残りは実行する。
      const result: Anthropic.ToolResultBlockParam = {
        type: "tool_result",
        tool_use_id: call.id,
      };
      try {
        if (call.name !== rollDiceTool.name) throw new Error("未対応のツールです。");
        result.content = JSON.stringify(rollDice(call.input));
      } catch (error) {
        result.is_error = true;
        result.content = error instanceof Error ? error.message : "ツールの実行に失敗しました。";
      }

      trace?.(result);
      return result;
    });

    // tool_use_id で呼び出しと対応づけ、同じターンの結果を1つの user メッセージで返す。
    messages.push({ role: "user", content: results });
  }
}
