"use strict";

const readline = require("readline");
const fs = require("fs");
const path = require("path");

function createRl() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
}

function ask(rl, question, defaultValue = "") {
  const suffix =
    defaultValue !== undefined && defaultValue !== ""
      ? ` [${defaultValue}]`
      : "";
  return new Promise((resolve) => {
    rl.question(`${question}${suffix}: `, (answer) => {
      const trimmed = (answer || "").trim();
      resolve(trimmed === "" ? defaultValue : trimmed);
    });
  });
}

async function askYesNo(rl, question, defaultYes = true) {
  const hint = defaultYes ? "Y/n" : "y/N";
  const answer = await ask(rl, `${question} [${hint}]`, "");
  if (answer === "") return defaultYes;
  return /^(y|yes)$/i.test(answer);
}

async function askRequired(rl, question, defaultValue = "") {
  for (;;) {
    const value = await ask(rl, question, defaultValue);
    if (value) return value;
    console.log("  Required — enter a value.");
  }
}

async function askPath(rl, question, { required = true, defaultValue = "" } = {}) {
  for (;;) {
    const value = required
      ? await askRequired(rl, question, defaultValue)
      : await ask(rl, question, defaultValue);
    if (!value && !required) return "";
    const expanded = value.replace(/^~(?=$|\/|\\)/, process.env.HOME || "");
    const abs = path.resolve(expanded);
    if (fs.existsSync(abs)) return abs;
    console.log(`  File not found: ${abs}`);
    const retry = await askYesNo(rl, "  Try again?", true);
    if (!retry) {
      if (required) throw new Error(`Missing required file: ${question}`);
      return abs;
    }
  }
}

async function pick(rl, question, options) {
  console.log(`\n${question}`);
  options.forEach((opt, i) => console.log(`  ${i + 1}) ${opt}`));
  for (;;) {
    const raw = await ask(rl, `Choice [1-${options.length}]`, "1");
    const n = Number.parseInt(raw, 10);
    if (Number.isInteger(n) && n >= 1 && n <= options.length) {
      return options[n - 1];
    }
    console.log("  Invalid choice.");
  }
}

module.exports = {
  createRl,
  ask,
  askYesNo,
  askRequired,
  askPath,
  pick,
};
