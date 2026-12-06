// Run (needs exceljs in NODE_PATH): node tests/excel.test.js
const assert = require('assert');
const ExcelJS = require('exceljs');
globalThis.ExcelJS = ExcelJS;
const X = require('../src/excel.js');

(async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('الجرد', { views: [{ rightToLeft: true }] });
  ws.mergeCells('A1:F1'); ws.getCell('A1').value = 'كشف جرد المستودع';
  ws.getRow(3).values = ['م', 'رقم الصنف', 'اسم الصنف', 'الرصيد الدفتري', 'الجرد الفعلي', 'الصورة'];
  ws.getColumn(6).width = 20; ws.getColumn(3).width = 30;
  ws.getRow(4).values = [1, 'Q-1', 'صنف قديم', 10, 9];
  ws.getRow(4).getCell(3).font = { bold: true, color: { argb: 'FF0000FF' } };
  ws.getRow(4).getCell(3).border = { top: { style: 'thin' } };
  const orig = await wb.xlsx.writeBuffer();

  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(orig);
  const layout = X.detectLayout(wb2);
  console.log('layout', JSON.stringify(layout));
  assert.deepStrictEqual(layout.map, { serial: 1, code: 2, name: 3, count: 5, image: 6 });
  assert.strictEqual(layout.headerRow, 3);

  // tiny real PNG 2x3 (portrait) via canvas-free raw bytes
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4z8DAwMDAxMAAAAx6AQNuNDzVAAAAAElFTkSuQmCC';
  const entries = [
    { code: 'ab-9', name: 'مفك', count: 4, image: png, imgW: 200, imgH: 300 },
    { code: 'Q-1', name: 'صنف قديم', count: 11 },
    { code: '', name: 'بدون كود', count: null, image: png, imgW: 300, imgH: 200 },
  ];
  const { buffer, report } = await X.buildWorkbook(orig, layout, entries, { updateExisting: true });
  console.log('report', report);
  const out = new ExcelJS.Workbook(); await out.xlsx.load(buffer);
  const o = out.getWorksheet('الجرد');
  assert.strictEqual(o.getCell('E4').value, 11, 'update existing');
  assert.strictEqual(o.getCell('B5').value, 'ab-9');
  assert.strictEqual(o.getCell('A5').value, 2);
  assert.strictEqual(o.getCell('A6').value, 3);
  assert.strictEqual(o.getCell('C6').value, 'بدون كود');
  assert.ok(o.getCell('C5').font && o.getCell('C5').font.bold, 'style copied');
  assert.ok(o.views[0].rightToLeft, 'RTL kept');
  assert.strictEqual(o.getCell('A1').value, 'كشف جرد المستودع');
  const imgs = o.getImages();
  assert.strictEqual(imgs.length, 2);
  imgs.forEach((im) => console.log('img', JSON.stringify(im.range.tl.model || im.range.tl), JSON.stringify(im.range.ext)));
  // image must lie fully within column F (index 5) of its row
  for (const im of imgs) {
    const tl = im.range.tl;
    assert.strictEqual(tl.nativeCol, 5);
    const colPx = Math.trunc(20 * 7 + 0.5), rowPx = Math.round(80 * 96 / 72);
    assert.ok(tl.nativeColOff / 9525 + im.range.ext.width <= colPx, 'fits width');
    assert.ok(tl.nativeRowOff / 9525 + im.range.ext.height <= rowPx, 'fits height');
  }
  // no-entries export keeps the data identical
  const same = await X.buildWorkbook(orig, layout, [], {});
  const s = new ExcelJS.Workbook(); await s.xlsx.load(same.buffer);
  assert.strictEqual(s.getWorksheet('الجرد').rowCount, 4);
  console.log('all excel tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

// Template split into day sections with merged title rows ("أعمال اليوم ...")
(async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('ورقة1', { views: [{ rightToLeft: true }] });
  ws.getRow(2).values = ['م', 'الفرع', 'رقم الصنف', 'اسم الصنف', 'الرصيد', 'الجرد الفعلي', 'ملاحظات', 'الصورة'];
  let r = 3, n = 1;
  for (let day = 1; day <= 60; day++) {
    ws.mergeCells(`A${r}:H${r}`); ws.getCell(`A${r}`).value = 'أعمال اليوم ' + day; r++;
    for (let i = 0; i < 100; i++, r++) { ws.getCell(`A${r}`).value = n++; ws.getRow(r).height = 95; }
  }
  const orig = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(orig);
  const layout = X.detectLayout(wb2);
  assert.strictEqual(layout.headerRow, 2);
  assert.strictEqual(X.firstFreeRow(wb2.getWorksheet('ورقة1'), layout), 4, 'starts at first item row, under the day title');
  const entries = Array.from({ length: 102 }, (_, i) => ({ code: 'K-' + i, name: 'صنف ' + i, count: i }));
  const { buffer, report } = await X.buildWorkbook(orig, layout, entries, { updateExisting: true });
  const o = new ExcelJS.Workbook(); await o.xlsx.load(buffer);
  const s = o.getWorksheet('ورقة1');
  assert.strictEqual(report.firstNewRow, 4);
  assert.strictEqual(s.getCell('C4').value, 'K-0');
  assert.strictEqual(s.getCell('A4').value, 1, 'template serial kept');
  assert.strictEqual(s.getCell('C103').value, 'K-99');
  assert.strictEqual(s.getCell('A104').value, 'أعمال اليوم 2', 'day title untouched');
  assert.strictEqual(s.getCell('C105').value, 'K-100', 'continues after the title row');
  assert.ok(s.getCell('C4').font.bold && s.getCell('C4').alignment.horizontal === 'center');
  console.log('section template test passed');
})().catch((e) => { console.error(e); process.exit(1); });
