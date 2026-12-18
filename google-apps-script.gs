/**
 * Make Time: SEQ results receiver.
 *
 * Saves each survey answer as one row in this Google Sheet, and returns all
 * rows as JSON for the site's Survey results page.
 * Only anonymous usage data is stored: no names, emails or other personal data.
 *
 * Setup (once):
 * 1. Create a Google Sheet. Open Extensions > Apps Script.
 * 2. Replace the code there with this file. Save.
 * 3. Deploy > New deployment > type "Web app".
 *    Execute as: Me. Who has access: Anyone. Deploy, and allow access.
 * 4. Copy the Web app URL (ends in /exec) into config.js on the site.
 */

var SHEET_NAME = 'responses';
var HEADERS = ['response_id', 'participant_id', 'task_id', 'score', 'time', 'prototype_version'];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  return sh;
}

// Accept only the expected fields, in the expected shape.
function clean_(r) {
  var id = /^[A-Za-z0-9_:.\-]{1,80}$/;
  var score = Number(r.score);
  if (!id.test(String(r.response_id)) || !id.test(String(r.participant_id)) ||
      !id.test(String(r.task_id)) || !id.test(String(r.prototype_version)) ||
      !(score >= 1 && score <= 5 && Math.round(score) === score)) return null;
  var time = new Date(r.time);
  if (isNaN(time.getTime())) time = new Date();
  return [String(r.response_id), String(r.participant_id), String(r.task_id), score,
          time.toISOString(), String(r.prototype_version)];
}

// POST: one answer or a list of answers. A changed answer replaces its row.
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var data = JSON.parse(e.postData.contents);
    var rows = Array.isArray(data) ? data : [data];
    var sh = sheet_();
    var last = sh.getLastRow();
    var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (v) { return String(v[0]); }) : [];
    rows.slice(0, 50).forEach(function (r) {
      var row = clean_(r);
      if (!row) return;
      var at = ids.indexOf(row[0]);
      if (at === -1) { sh.appendRow(row); ids.push(row[0]); }
      else sh.getRange(at + 2, 1, 1, row.length).setValues([row]);
    });
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false });
  } finally {
    lock.releaseLock();
  }
}

// GET: all answers, for the results page.
function doGet() {
  var sh = sheet_();
  var last = sh.getLastRow();
  var values = last > 1 ? sh.getRange(2, 1, last - 1, HEADERS.length).getValues() : [];
  var rows = values.map(function (v) {
    var o = {};
    HEADERS.forEach(function (h, i) { o[h] = v[i] instanceof Date ? v[i].toISOString() : v[i]; });
    return o;
  });
  return json_({ ok: true, rows: rows });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
