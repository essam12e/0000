// Run: node whatsapp-inventory-extension/tests/parser.test.js
const assert = require('assert');
const { parseMessage } = require('../src/parser.js');

const cases = [
  ['AB-123 مسامير حديد = 15', { code: 'AB-123', name: 'مسامير حديد', count: 15 }],
  ['مسامير حديد ab-123 =15', { code: 'ab-123', name: 'مسامير حديد', count: 15 }],
  ['رقم الصنف: X12/7\nاسم الصنف: شريط لاصق\nالجرد الفعلي: 40', { code: 'X12/7', name: 'شريط لاصق', count: 40 }],
  ['شريط لاصق 40', { code: '', name: 'شريط لاصق', count: 40 }],
  ['شريط لاصق', { code: '', name: 'شريط لاصق', count: null }],
  ['١٢', { code: '', name: '', count: 12 }],
  ['كود: 55-A1 لمبة ليد العدد ٧', { code: '55-A1', name: 'لمبة ليد', count: 7 }],
  ['HX9921 فلتر زيت', { code: 'HX9921', name: 'فلتر زيت', count: null }],
  ['فلتر زيت HX9921 = 3', { code: 'HX9921', name: 'فلتر زيت', count: 3 }],
  ['#4471 مفك صليبة 12 حبة', { code: '#4471', name: 'مفك صليبة', count: 12 }],
  ['100245 كيبل كهرباء 6', { code: '100245', name: 'كيبل كهرباء', count: 6 }],
  ['كيبل كهرباء 100245', { code: '100245', name: 'كيبل كهرباء', count: null }],
  ['Qty: 9 Code: zz.10.4 Name: Hammer', { code: 'zz.10.4', name: 'Hammer', count: 9 }],
  ['A-12 = 0', { code: 'A-12', name: '', count: 0 }],
  ['‏AB_77‏  صمام  = ٢٫٥', { code: 'AB_77', name: 'صمام', count: 2.5 }],
  ['صنف 22907-1\nعدد=2', { code: '22907-1', name: '', count: 2 }],
  ['رقم الصنف 8300-7\nالعدد 2', { code: '8300-7', name: '', count: 2 }],
  ['صنف مسامير 5', { code: '', name: 'مسامير', count: 5 }],
];

let failed = 0;
for (const [input, expected] of cases) {
  const got = parseMessage(input);
  try {
    assert.deepStrictEqual(got, expected);
    console.log('ok   ', JSON.stringify(input));
  } catch (e) {
    failed++;
    console.log('FAIL ', JSON.stringify(input), '\n   got     ', JSON.stringify(got), '\n   expected', JSON.stringify(expected));
  }
}
assert.strictEqual(parseMessage('ab-1 x', { upperCode: true }).code, 'AB-1');
console.log(failed ? `\n${failed} failed` : '\nall parser tests passed');
process.exit(failed ? 1 : 0);
