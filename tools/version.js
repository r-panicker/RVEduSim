// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Release versions use Singapore time: YYYY.MMDD.HHmm, without leading
// zeroes in the three numeric fields required by desktop package formats.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG = path.join(ROOT, 'desktop/app/tauri.conf.json');

function dateVersion(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(p => [p.type, p.value]));
  return `${Number(parts.year)}.${Number(parts.month + parts.day)}.${Number(parts.hour + parts.minute)}`;
}

function readVersion() {
  return JSON.parse(fs.readFileSync(CONFIG, 'utf8')).version;
}

function stampVersion(date = new Date()) {
  const version = dateVersion(date);
  const config = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  config.version = version;
  const manifestPath = path.join(ROOT, 'desktop/Cargo.toml');
  const lockPath = path.join(ROOT, 'desktop/Cargo.lock');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const lock = fs.readFileSync(lockPath, 'utf8');
  const workspaceVersion = /(\[workspace\.package\]\s*\nversion = ")[^"]+(")/;
  const packageVersions = /(\[\[package\]\]\r?\nname = "(?:rvedusim|rvnative)"\r?\nversion = ")[^"]+(")/g;
  if (!workspaceVersion.test(manifest) || [...lock.matchAll(packageVersions)].length !== 2) {
    throw new Error('Could not find the desktop workspace and application package versions');
  }
  fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2) + '\n');
  fs.writeFileSync(manifestPath, manifest.replace(workspaceVersion, (_, before, after) => before + version + after));
  fs.writeFileSync(lockPath, lock.replace(packageVersions, (_, before, after) => before + version + after));
  return version;
}

if (require.main === module) console.log('RVEduSim ' + stampVersion() + ' (SGT)');
module.exports = { dateVersion, readVersion, stampVersion };
