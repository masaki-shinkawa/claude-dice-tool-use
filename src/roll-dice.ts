import type Anthropic from "@anthropic-ai/sdk";
import { randomInt } from "node:crypto";

// Claude にはツールの名前、用途、引数の形式を伝える。
export const rollDiceTool: Anthropic.Tool = {
  name: "roll_dice",
  description: "同じ面数のダイスを指定した個数だけ振り、各ダイスの出目と合計を返す。",
  input_schema: {
    type: "object",
    properties: {
      count: { type: "integer", minimum: 1, maximum: 100, description: "ダイスの個数" },
      sides: { type: "integer", minimum: 2, maximum: 1000, description: "ダイスの面数" },
    },
    required: ["count", "sides"],
    additionalProperties: false,
  },
};

export function rollDice(input: unknown): { rolls: number[]; total: number } {
  // API から届いた値は unknown として受け取り、実行前に形と範囲を確かめる。
  if (typeof input !== "object" || input === null || Array.isArray(input)
    || !Object.hasOwn(input, "count") || !Object.hasOwn(input, "sides")
    || Object.keys(input).length !== 2) {
    throw new Error("引数には count と sides の2項目を指定してください。");
  }

  const { count, sides } = input as Record<string, unknown>;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error("count は1〜100の整数を指定してください。");
  }
  if (typeof sides !== "number" || !Number.isInteger(sides) || sides < 2 || sides > 1000) {
    throw new Error("sides は2〜1000の整数を指定してください。");
  }

  // randomInt の上限は出目に含まれないので、sides + 1 を渡す。
  const rolls = Array.from({ length: count }, () => randomInt(1, sides + 1));
  const total = rolls.reduce((sum, roll) => sum + roll, 0);
  return { rolls, total };
}
