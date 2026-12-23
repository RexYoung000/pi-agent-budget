import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG as config } from "../src/config.js";
import { bill, changeRule } from "../src/core/billing.js";
import { lookupModelPrice } from "../src/core/pricing.js";
import { priceRows } from "../src/commands/prices.js";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { migrate } from "../src/db/migrations.js";

const usage = { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6,
  cost: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, total: 10 } };
const half = changeRule(config, "a", "m", "multiplier", ["0.5"])!;
const flat = changeRule(half, "a", "m", "price", ["2", "10", "0.2", "2"])!;

test("精确匹配版本，不猜价，不误用继承属性", () => {
  assert.equal(lookupModelPrice("gpt-5.4-mini")?.input, 0.75);
  assert.equal(lookupModelPrice("gemini-2.5-flash")?.output, 1.5);
  for (const id of ["constructor", "gpt-new", "group/rex-auto", "glm-next"]) {
    assert.equal(bill(config,"a",id,{input: 1e6}).billing.rule, "unknown");
  }
});
test("模型单价优先、不叠加；倍率不跨服务商；重置不改变旧记录", () => {
  const result = bill(flat, "a", "m", usage);
  assert.equal(result.cost.total, 14.2);
  assert.equal(result.billing.referenceUsd, 10);
  assert.equal(bill(flat, "a", "other", usage).cost.total, 5);
  assert.equal(bill(flat, "b", "m", usage).cost.total, 10);
  const reset = changeRule(flat,"a","m","price",["reset"])!;
  assert.equal(bill(reset,"a","m",usage).cost.total, 5);
  assert.equal(bill(changeRule(reset,"a","m","multiplier",["reset"])!,"a","m",usage).cost.total, 10);
  assert.equal(bill(flat,"a","m",{input: 1e6}).cost.total, 2);
  assert.equal(result.cost.total, 14.2);
});
test("Pi 零金额不会被兜底价覆盖；允许显式免费；拒绝无效输入", () => {
  assert.equal(bill(config,"a","gpt-5.5",{input: 1e6,cost:{total:0}}).billing.source,"zero");
  assert.equal(bill(changeRule(config,"a","m","multiplier",["0"])!,"a","m",usage).cost.total,0);
  for (const args of [["-1"],["NaN"],["Infinity"],["1","2"],["reset","1"]]) {
    assert.equal(changeRule(flat,"a","m","multiplier",args),undefined);
  }
  assert.equal(changeRule(flat,"a","m","price",["1","2"]),undefined);
});
test("Pi 阶梯包含缓存，严格超过才切档，取最高匹配档；展示与计算一致", () => {
  const base = { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 };
  const catalog = { ...base, tiers: [{ ...base, inputTokensAbove: 272000, output: 60 }, { ...base, inputTokensAbove: 1000, output: 50 }] };
  assert.equal(bill(config,"a","m",{input: 200000, cacheRead: 72000,output: 1e6},catalog).cost.output,50);
  assert.equal(bill(config,"a","m",{input: 200000, cacheRead: 72001,output: 1e6},catalog).cost.output,60);
  assert.ok(priceRows(config,"a","m",catalog).some(r=>r.label.includes("272000") && r.currentValue.includes("60")));
});
test("v1 升级不改历史金额，重复打开安全", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(new URL("../src/db/schema.sql",import.meta.url),"utf8"));
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at INTEGER);
      INSERT INTO schema_migrations VALUES(1,0);
      INSERT INTO costs(id,session_id,project_id,timestamp,model,cost_total) VALUES('1','s','p',0,'m',7)`);
    migrate(db); migrate(db);
    assert.equal(db.prepare("SELECT cost_total FROM costs WHERE billing IS NULL").get()?.cost_total,7);
  } finally { db.close(); }
});
