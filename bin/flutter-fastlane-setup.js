#!/usr/bin/env node
"use strict";

const { run } = require("../lib/index");

run(process.argv.slice(2)).catch((err) => {
  console.error(`\nError: ${err.message || err}`);
  process.exit(1);
});
