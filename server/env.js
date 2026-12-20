'use strict';

// Loads settings from a .env file in the project folder, if there is one.
// Variables already set in the real environment win over the file.
const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
