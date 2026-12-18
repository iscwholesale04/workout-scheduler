/**
 * Make Time: results receiver.
 *
 * Saves two kinds of anonymous data to this Google Sheet, and returns them as
 * JSON for the app's Survey results page:
 *  - "responses" tab: survey answers (SEQ scores), one row per answer.
 *  - "events" tab: what people did in the app (behavioral analytics), one row per event.
 * Only anonymous usage data is stored: no names, emails or other personal data.
 *
 * Setup (once):
 * 1. Create a Google Sheet. Open Extensions > Apps Script.
 * 2. Replace the code there with this file. Save.
 * 3. Deploy > New deployment > type "Web app".
 *    Execute as: Me. Who has access: Anyone. Deploy, and allow access.
 * 4. Copy the Web app URL (ends in /exec) into config.js on the site.
 * To update the code later: Deploy > Manage deployments > edit (pencil) >
 * Version: New version > Deploy. The URL stays the same.
 */

var SHEET_NAME = 'responses';
var HEADERS = ['response_id', 'participant_id', 'task_id', 'score', 'time', 'prototype_version'];
var EVENTS_NAME = 'events';
var EVENT_HEADERS = ['event_id', 'participant_id', 'event', 'task_id', 'detail', 'duration_ms', 'time', 'prototype_version'];
var EVENTS = ['session_start', 'view', 'task_start', 'task_complete', 'task_cancel', 'error', 'feature', 'undo'];

function tab_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) sh.appendRow(headers);
  return sh;
}

var ID = /^[A-Za-z0-9_:.\-]{1,80}$/;

// Accept only the expected fields, in the expected shape.
function clean_(r) {
  var score = Number(r.score);
  if (!ID.test(String(r.response_id)) || !ID.test(String(r.participant_id)) ||
      !ID.test(String(r.task_id)) || !ID.test(String(r.prototype_version)) ||
      !(score >= 1 && score <= 5 && Math.round(score) === score)) return null;
  return [String(r.response_id), String(r.participant_id), String(r.task_id), score,
          time_(r.time), String(r.prototype_version)];
}

function cleanEvent_(r) {
  var task = r.task_id == null ? '' : String(r.task_id);
  var detail = r.detail == null ? '' : String(r.detail);
  var dur = r.duration_ms == null || r.duration_ms === '' ? '' : Number(r.duration_ms);
  if (!ID.test(String(r.event_id)) || !ID.test(String(r.participant_id)) ||
      EVENTS.indexOf(String(r.event)) === -1 || !ID.test(String(r.prototype_version)) ||
      !(task === '' || ID.test(task)) || !/^[A-Za-z0-9_\-]{0,40}$/.test(detail) ||
      !(dur === '' || (dur >= 0 && dur <= 86400000 && Math.round(dur) === dur))) return null;
  return [String(r.event_id), String(r.participant_id), String(r.event), task, detail, dur,
          time_(r.time), String(r.prototype_version)];
}

function time_(t) {
  var d = new Date(t);
  return (isNaN(d.getTime()) ? new Date() : d).toISOString();
}

function ids_(sh) {
  var last = sh.getLastRow();
  return last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (v) { return String(v[0]); }) : [];
}

// POST: a list of survey answers and/or events.
// A changed survey answer replaces its row; an event is only added once.
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var data = JSON.parse(e.postData.contents);
    var rows = (Array.isArray(data) ? data : [data]).slice(0, 100);
    var answers = rows.filter(function (r) { return r && r.kind !== 'event'; });
    var events = rows.filter(function (r) { return r && r.kind === 'event'; });

    if (answers.length) {
      var sh = tab_(SHEET_NAME, HEADERS);
      var ids = ids_(sh);
      answers.forEach(function (r) {
        var row = clean_(r);
        if (!row) return;
        var at = ids.indexOf(row[0]);
        if (at === -1) { sh.appendRow(row); ids.push(row[0]); }
        else sh.getRange(at + 2, 1, 1, row.length).setValues([row]);
      });
    }
    if (events.length) {
      var es = tab_(EVENTS_NAME, EVENT_HEADERS);
      var seen = ids_(es);
      var add = [];
      events.forEach(function (r) {
        var row = cleanEvent_(r);
        if (!row || seen.indexOf(row[0]) !== -1) return;
        seen.push(row[0]); add.push(row);
      });
      if (add.length) es.getRange(es.getLastRow() + 1, 1, add.length, EVENT_HEADERS.length).setValues(add);
    }
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false });
  } finally {
    lock.releaseLock();
  }
}

function read_(sh, headers) {
  var last = sh.getLastRow();
  var values = last > 1 ? sh.getRange(2, 1, last - 1, headers.length).getValues() : [];
  return values.map(function (v) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = v[i] instanceof Date ? v[i].toISOString() : v[i]; });
    return o;
  });
}

// GET: all answers and events, for the results page.
function doGet() {
  return json_({
    ok: true,
    rows: read_(tab_(SHEET_NAME, HEADERS), HEADERS),
    events: read_(tab_(EVENTS_NAME, EVENT_HEADERS), EVENT_HEADERS)
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
