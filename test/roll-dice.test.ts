import assert from "node:assert/strict";
import { test } from "node:test";
import { rollDice } from "../src/roll-dice.ts";

test("目の個数・範囲と合計が依頼の条件を満たす", () => {
  // 出目はランダムなので、特定の値を期待せず、常に成り立つ条件を確認する。
  for (const [count, sides] of [[1, 100], [3, 6], [1, 2], [100, 1000]]) {
    const { rolls, total } = rollDice({ count, sides });
    assert.equal(rolls.length, count);
    assert.ok(rolls.every((roll) => Number.isInteger(roll) && roll >= 1 && roll <= sides));
    assert.equal(total, rolls.reduce((sum, roll) => sum + roll, 0));
  }
});

test("引数の形・型・範囲が不正なら例外を投げる", () => {
  for (const input of [null, [], {}, { count: 3 }, { count: 3, sides: 6, extra: true }]) {
    assert.throws(() => rollDice(input), /count と sides/);
  }
  for (const count of [0, 101, 1.5, "3", NaN]) {
    assert.throws(() => rollDice({ count, sides: 6 }), /count は/);
  }
  for (const sides of [1, 1001, 5.5, "6", Infinity]) {
    assert.throws(() => rollDice({ count: 3, sides }), /sides は/);
  }
});
