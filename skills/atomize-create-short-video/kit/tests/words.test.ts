import { describe, expect, it } from "vitest";
import { lintPost, postScaffold } from "../post";
import { fixToken, isCostOrLoss, numbersIn, spokenNumbers, unsaidNumbers } from "../words";
import { clipFixture } from "./fixture";

describe("numbers", () => {
  it("reads digits, percents, money and number words", () => {
    expect(numbersIn("2.3% of visitors")).toEqual([2.3]);
    expect(numbersIn("$25k lost")).toEqual([25000]);
    expect(numbersIn("twenty five thousand bikes")).toEqual([25000]);
    expect(numbersIn("25 thousand")).toEqual([25000]);
    expect(numbersIn("1 in 5")).toEqual([1, 5]);
    expect(numbersIn("ten percent")).toEqual([10]);
  });
  it("treats a spoken number and its on-screen form as the same", () => {
    const said = spokenNumbers([{ w: "about" }, { w: "ten" }, { w: "percent." }]);
    expect(unsaidNumbers("10%", said)).toEqual([]);
    expect(unsaidNumbers("12%", said)).toEqual([12]);
  });
});

describe("cost or loss", () => {
  it("spots money and loss words", () => {
    expect(isCostOrLoss("300 dollars")).toBe(true);
    expect(isCostOrLoss("missed trains")).toBe(true);
    expect(isCostOrLoss("every guest")).toBe(false);
    expect(isCostOrLoss("5 minutes")).toBe(false);
  });
});

describe("spelling fixes", () => {
  it("keep punctuation", () => {
    expect(fixToken("Acme's.", { Acme: "ACME" })).toBe("ACME.");
    expect(fixToken("colour,", { colour: "color" })).toBe("color,");
  });
});

describe("post texts", () => {
  const clip = clipFixture();
  const platforms = ["youtube-shorts", "linkedin"];
  it("refuses an unfilled scaffold", () => {
    expect(lintPost(postScaffold(clip, platforms, []), clip, platforms).join(" ")).toMatch(/unfilled/);
  });
  it("passes filled texts and fails a number never said", () => {
    const good = `## YouTube Shorts\n### Title\nTaste every dish within 5 minutes\n### Description\nKeep every guest.\n\n## LinkedIn\n### Post\nMost cooks salt only 2 in 10 dishes.\n### First comment\n`;
    expect(lintPost(good, clip, platforms)).toEqual([]);
    expect(lintPost(good.replace("5 minutes", "7 minutes"), clip, platforms).join(" ")).toMatch(/never said/);
  });
});
