'use strict';
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const read = (file) => readFileSync(join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const dir = 'skills/geoclause/';
const parts = {
  STYLES: read('web/style.css'),
  CORE: read(dir + 'scripts/core.js'),
  REPORT: read(dir + 'scripts/report.js'),
  DEMO: JSON.stringify(JSON.parse(read(dir + 'assets/demo.json'))).replaceAll('<', '\\u003c'),
  APP: read('web/app.js'),
};
for (const k of ['CORE', 'REPORT', 'APP']) {
  if (/<\/script/i.test(parts[k])) throw Error('Unexpected closing script tag in ' + k);
}
const html = read('web/index.html').replace(
  /\/\* (STYLES|CORE|REPORT|DEMO|APP) \*\//g,
  (_, key) => parts[key],
);
module.exports = { html };
if (require.main === module) {
  mkdirSync(join(__dirname, 'dist'), { recursive: true });
  writeFileSync(join(__dirname, 'dist', 'GeoClause.html'), html);
  console.log('dist/GeoClause.html');
}
