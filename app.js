(function () {
  'use strict';

  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var TYPE_NAMES = { study: 'Studies', work: 'Work', personal: 'Personal' };
  var BUFFER = 15;          // minutes to get from a commitment to the gym
  var SHORT_WORKOUT = 20;   // minutes for the tough-day version
  var STORE_KEY = 'make-time-v1';

  // ---------- State ----------
  var defaults = {
    commitments: [
      { id: 1, label: 'Classes', type: 'study', days: [0, 1, 2, 3], start: '09:00', end: '16:00' },
      { id: 2, label: 'Part-time job', type: 'work', days: [1, 3], start: '16:30', end: '19:00' },
      { id: 3, label: 'Family time', type: 'personal', days: [6], start: '12:00', end: '20:00' }
    ],
    goal: { perWeek: 3, duration: 45, wake: '07:00', cutoff: '20:00' },
    plan: [],
    view: 'week'
  };

  var state = load();

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (saved && saved.commitments && saved.goal) return saved;
    } catch (e) { /* storage unavailable */ }
    return JSON.parse(JSON.stringify(defaults));
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  // ---------- SEQ analytics ----------
  // Each answer: anonymous participant ID, task ID, score 1-5, time, prototype version.
  // Sent to the shared Google Sheet (config.js endpoint) and kept locally as a backup.
  var CONFIG = window.MAKE_TIME_CONFIG || {};
  var ENDPOINT = CONFIG.endpoint || '';
  var VERSION = CONFIG.version || 'v1';
  var EVENTS_KEY = 'make-time-seq-v2';
  var QUEUE_KEY = 'make-time-seq-queue-v2';
  var SEQS = {
    usefulness: { question: 'Overall, do you find this workout useful?', low: 'Not useful', high: 'Very useful' },
    ease: { question: 'Overall, how easy or difficult was it to complete this task?', low: 'Very difficult', high: 'Very easy' }
  };
  var TASKS = {
    add_commitment: 'Add a commitment',
    find_time: 'Find time for me',
    mark_done: 'Mark a workout as done',
    short_workout: 'Do the short one (tough day)',
    move_workout: 'Move it to a later day (tough day)',
    plan_next_week: 'Plan next week',
    workout_usefulness: 'Workout usefulness'
  };
  function newParticipantId() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', id = 'P-';
    var rnd = new Uint8Array(6);
    (window.crypto || window.msCrypto).getRandomValues(rnd);
    for (var i = 0; i < 6; i++) id += chars[rnd[i] % chars.length];
    return id;
  }
  if (!state.participantId) state.participantId = newParticipantId();
  if (!state.answered) state.answered = {};

  function readList(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; } }
  function writeList(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* ignore */ } }

  function rowKey(r) { return r.response_id || r.event_id; }
  var sending = false;
  function sendQueue(leaving) {
    var queue = readList(QUEUE_KEY);
    if (!ENDPOINT || !queue.length || !navigator.onLine || (sending && !leaving)) return;
    var batch = queue.slice(0, 100);
    sending = true;
    fetch(ENDPOINT, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: !!leaving,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(batch)
    }).then(function () {
      var sentIds = batch.map(rowKey);
      writeList(QUEUE_KEY, readList(QUEUE_KEY).filter(function (r) { return sentIds.indexOf(rowKey(r)) === -1; }));
      sending = false;
      if (readList(QUEUE_KEY).length) sendSoon();
    }).catch(function () { sending = false; /* stays queued; retried later */ });
  }
  var sendTimer = null;
  function sendSoon() { clearTimeout(sendTimer); sendTimer = setTimeout(sendQueue, 2500); }
  window.addEventListener('online', function () { sendQueue(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) sendQueue(true); });

  // ---------- Behavioral analytics ----------
  // What people do, not what they say: task starts and finishes (with time taken),
  // cancels, error messages, screens visited and features used. Anonymous: no text
  // that people type is ever recorded, only fixed event names.
  var BEHAVIOR_KEY = 'make-time-behavior-v1';
  var evCount = 0;
  function logEvent(event, taskId, detail, durationMs) {
    var row = {
      kind: 'event',
      event_id: state.participantId + ':' + Date.now().toString(36) + (++evCount).toString(36),
      participant_id: state.participantId,
      event: event,
      task_id: taskId || '',
      detail: detail || '',
      duration_ms: durationMs == null ? '' : Math.max(0, Math.round(durationMs)),
      time: new Date().toISOString(),
      prototype_version: VERSION
    };
    writeList(BEHAVIOR_KEY, readList(BEHAVIOR_KEY).concat([row]).slice(-3000));
    writeList(QUEUE_KEY, readList(QUEUE_KEY).concat([row]));
    sendSoon();
  }
  var startedAt = {};
  function startTask(t) {
    if (startedAt[t]) return;
    startedAt[t] = Date.now();
    logEvent('task_start', t);
  }
  function completeTask(t, since) {
    var from = since || startedAt[t];
    logEvent('task_complete', t, '', from ? Date.now() - from : null);
    delete startedAt[t];
  }
  function cancelTask(t) {
    if (!startedAt[t]) return;
    logEvent('task_cancel', t, '', Date.now() - startedAt[t]);
    delete startedAt[t];
  }

  // One answer per question per participant: answering again replaces it.
  function track(taskId, key, score) {
    var row = {
      response_id: state.participantId + ':' + key,
      participant_id: state.participantId,
      task_id: taskId,
      score: score,
      time: new Date().toISOString(),
      prototype_version: VERSION
    };
    var swap = function (list) {
      return list.filter(function (r) { return r.response_id !== row.response_id; }).concat([row]);
    };
    writeList(EVENTS_KEY, swap(readList(EVENTS_KEY)));
    writeList(QUEUE_KEY, swap(readList(QUEUE_KEY)));
    state.answered[key] = score;
    save();
    sendSoon();
  }

  // A row of 1-5 buttons. `small` is the compact in-card version.
  function seqWidget(type, taskId, key, small, onDone) {
    var def = SEQS[type];
    var box = make('div', 'seq' + (small ? ' seq-small' : ''));
    var qid = 'q-' + key.replace(/[^a-z0-9]/gi, '');
    var q = make('p', 'seq-q', def.question);
    q.id = qid;
    box.appendChild(q);
    var row = make('div', 'seq-scale');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-labelledby', qid);
    var current = state.answered[key];
    var thanks = make('p', 'seq-thanks');
    for (var i = 1; i <= 5; i++) {
      (function (n) {
        var b = make('button', 'seq-btn', String(n));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(current === n));
        b.setAttribute('aria-label', n + ' of 5' + (n === 1 ? ', ' + def.low : n === 5 ? ', ' + def.high : ''));
        b.addEventListener('click', function () {
          track(taskId, key, n);
          row.querySelectorAll('.seq-btn').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          thanks.textContent = 'Thanks, saved.';
          if (onDone) onDone(n);
        });
        row.appendChild(b);
      })(i);
    }
    box.appendChild(row);
    var ends = make('div', 'seq-ends');
    ends.appendChild(make('span', null, '1 = ' + def.low));
    ends.appendChild(make('span', null, '5 = ' + def.high));
    box.appendChild(ends);
    thanks.setAttribute('aria-live', 'polite');
    box.appendChild(thanks);
    return box;
  }

  // Which task just finished, so its ease question shows in the right place.
  var pendingEase = null; // { task: 'mark_done', workoutId: 123 } or { task: 'find_time' }
  var askSeq = 0; // makes each repeat of a page-level task its own answer

  // ---------- Time helpers ----------
  function toMin(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function toTime(m) {
    m = Math.round(m);
    var h = Math.floor(m / 60), mm = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function roundUp(m, step) { return Math.ceil(m / step) * step; }
  function todayIndex() { return (new Date().getDay() + 6) % 7; }
  function el(id) { return document.getElementById(id); }
  function make(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ---------- Scheduler ----------
  // For each day, find the best slot, then choose the best spread of days.
  function busyOn(day) {
    return state.commitments
      .filter(function (c) { return c.days.indexOf(day) !== -1; })
      .map(function (c) { return { s: toMin(c.start), e: toMin(c.end), c: c }; })
      .sort(function (a, b) { return a.s - b.s; });
  }

  function bestSlotFor(day, duration) {
    var wake = toMin(state.goal.wake);
    var cutoff = toMin(state.goal.cutoff);
    var busy = busyOn(day);
    var load = busy.reduce(function (sum, b) { return sum + (b.e - b.s); }, 0) / 60;
    var lastEnd = busy.length ? busy[busy.length - 1].e : 0;
    var hasWork = busy.some(function (b) { return b.c.type === 'work'; });

    // Free gaps between wake and cutoff, keeping a buffer around commitments.
    var gaps = [];
    var cursor = wake;
    busy.forEach(function (b) {
      var gapEnd = b.s - BUFFER;
      if (gapEnd - cursor >= duration) gaps.push({ s: cursor, e: gapEnd, after: null });
      cursor = Math.max(cursor, b.e + BUFFER);
    });
    if (cutoff - cursor >= duration) gaps.push({ s: cursor, e: cutoff, after: null });
    // Mark gaps that start right after a commitment.
    gaps.forEach(function (g) {
      busy.forEach(function (b) { if (Math.abs(b.e + BUFFER - g.s) < 1) g.after = b; });
    });

    var best = null;
    gaps.forEach(function (g) {
      var start = roundUp(g.s, 15);
      if (start + duration > g.e) start = g.s;
      // On a free morning, don't suggest the crack of dawn.
      if (!g.after && start < 10 * 60) {
        start = Math.max(start, Math.min(10 * 60, Math.floor((g.e - duration) / 15) * 15));
      }
      var score = 0, reason;
      if (g.after && g.after.c.type === 'study') {
        score += 3; reason = 'Right after ' + g.after.c.label.toLowerCase() + ', on your way home.';
      } else if (g.after) {
        score += 1; reason = 'Right after ' + g.after.c.label.toLowerCase() + '.';
      } else if (!busy.length) {
        score += 2; reason = 'A free day, so you start fresh.';
      } else if (start + duration <= busy[0].s) {
        score += 1; reason = 'Before your day gets busy.';
      } else {
        reason = 'A free window in your day.';
      }
      // Late starts are when energy runs out.
      if (start + duration > cutoff - 60) score -= 2;
      if (start < 9 * 60) score -= 0.5;
      if (!best || score > best.score) best = { start: start, score: score, reason: reason };
    });
    if (!best) return null;

    // Long or heavy days get a penalty: that's when workouts get skipped.
    if (hasWork && lastEnd >= cutoff - 90) { best.score -= 4; best.reason += ' It’s a long day, so keep it light.'; }
    best.score -= Math.max(0, load - 7) * 0.75;
    if (busy.some(function (b) { return b.c.type === 'personal'; })) best.score -= 1.5;
    best.day = day;
    best.duration = duration;
    return best;
  }

  function buildPlan() {
    var duration = +state.goal.duration;
    var want = +state.goal.perWeek;
    var options = [];
    for (var d = 0; d < 7; d++) {
      var slot = bestSlotFor(d, duration);
      if (slot) options.push(slot);
    }
    var chosen = [];
    while (chosen.length < want && options.length) {
      options.forEach(function (o) {
        o.final = o.score;
        chosen.forEach(function (c) {
          var gap = Math.abs(c.day - o.day);
          if (gap === 1 || gap === 6) o.final -= 2.5; // avoid back-to-back days
        });
      });
      options.sort(function (a, b) { return b.final - a.final || a.day - b.day; });
      chosen.push(options.shift());
    }
    chosen.sort(function (a, b) { return a.day - b.day; });
    return chosen.map(function (c, i) {
      return { id: Date.now() + i, day: c.day, start: c.start, duration: c.duration, reason: c.reason, status: 'planned' };
    });
  }

  function moveWorkout(w) {
    var used = state.plan.map(function (p) { return p.day; });
    var best = null;
    for (var d = w.day + 1; d <= 6; d++) {
      if (used.indexOf(d) !== -1) continue;
      var slot = bestSlotFor(d, w.duration);
      if (slot && (!best || slot.score > best.score)) best = slot;
    }
    if (!best) return false;
    w.reason = 'Moved from ' + DAYS[w.day] + '. ' + best.reason;
    w.day = best.day; w.start = best.start; w.status = 'planned';
    return true;
  }

  // ---------- Views ----------
  function show(view) {
    state.view = view;
    save();
    ['week', 'plan', 'progress', 'dashboard'].forEach(function (v) {
      el('view-' + v).hidden = v !== view;
    });
    // Tabs are never disabled: an empty screen explains what to do instead.
    document.querySelectorAll('.step').forEach(function (b) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (view !== 'dashboard') logEvent('view', '', view);
    if (view === 'week') { renderStrip(el('strip-week'), false); startTask('find_time'); }
    if (view === 'plan') renderPlan();
    if (view === 'progress') renderProgress();
    if (view === 'dashboard') renderDashboard();
    window.scrollTo(0, 0);
    var h = el('view-' + view).querySelector('h1');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }

  // ----- Toast: short feedback with an Undo -----
  var toastTimer = null, toastUndo = null;
  function toast(text, undo) {
    el('toast-text').textContent = text;
    toastUndo = undo || null;
    el('toast-undo').hidden = !undo;
    el('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el('toast').hidden = true; toastUndo = null; }, undo ? 6000 : 3500);
  }
  el('toast-undo').addEventListener('click', function () {
    if (toastUndo) toastUndo();
    toastUndo = null;
    el('toast').hidden = true;
  });

  // ----- Chips (radio / checkbox buttons that show every option) -----
  function chip(type, name, value, text, checked, label) {
    var l = make('label', 'chip');
    var i = document.createElement('input');
    i.type = type; i.name = name; i.value = value; i.checked = !!checked;
    if (label) i.setAttribute('aria-label', label);
    l.appendChild(i);
    l.appendChild(make('span', null, text));
    return l;
  }
  function checkedValue(name) {
    var c = document.querySelector('input[name="' + name + '"]:checked');
    return c ? c.value : null;
  }

  function renderDayPicker() {
    var box = el('c-days');
    SHORT.forEach(function (name, i) { box.appendChild(chip('checkbox', 'day', i, name, false, DAYS[i])); });
  }

  function describeDays(days) {
    var sorted = days.slice().sort();
    var run = sorted.every(function (d, i) { return i === 0 || d === sorted[i - 1] + 1; });
    if (sorted.length > 2 && run) return SHORT[sorted[0]] + '–' + SHORT[sorted[sorted.length - 1]];
    return sorted.map(function (d) { return SHORT[d]; }).join(', ');
  }

  // ----- Week strip: the whole week as a picture, 06:00 to 22:00 -----
  var STRIP_FROM = 6 * 60, STRIP_TO = 22 * 60;
  function renderStrip(box, withWorkouts) {
    box.textContent = '';
    var today = todayIndex();
    var grid = make('div', 'strip-grid');
    for (var d = 0; d < 7; d++) {
      var col = make('div', 'strip-day' + (d === today ? ' is-today' : ''));
      col.appendChild(make('span', 'strip-name', SHORT[d].charAt(0) + SHORT[d].slice(1, 2)));
      var lane = make('div', 'strip-lane');
      var add = function (s, e, cls) {
        s = Math.max(s, STRIP_FROM); e = Math.min(e, STRIP_TO);
        if (e <= s) return;
        var b = make('span', 'blk ' + cls);
        b.style.top = ((s - STRIP_FROM) / (STRIP_TO - STRIP_FROM) * 100) + '%';
        b.style.height = ((e - s) / (STRIP_TO - STRIP_FROM) * 100) + '%';
        lane.appendChild(b);
      };
      busyOn(d).forEach(function (b) { add(b.s, b.e, 'blk-' + b.c.type); });
      if (withWorkouts) {
        state.plan.forEach(function (w) {
          if (w.day === d) add(w.start, w.start + w.duration, 'blk-workout' + (w.status !== 'planned' ? ' is-done' : ''));
        });
      }
      col.appendChild(lane);
      grid.appendChild(col);
    }
    box.appendChild(grid);
    var legend = make('div', 'strip-legend');
    [['study', 'Studies'], ['work', 'Work'], ['personal', 'Personal']].concat(withWorkouts ? [['workout', 'Workout']] : [])
      .forEach(function (k) {
        var item = make('span');
        item.appendChild(make('i', 'sw sw-' + k[0]));
        item.appendChild(document.createTextNode(k[1]));
        legend.appendChild(item);
      });
    box.appendChild(legend);
  }

  function renderCommitments() {
    var list = el('commitment-list');
    list.textContent = '';
    state.commitments.forEach(function (c, index) {
      var li = make('li', 'type-' + c.type);
      var info = make('div');
      var tag = make('div', 'tag');
      tag.appendChild(make('i', 'sw sw-' + c.type));
      tag.appendChild(document.createTextNode(TYPE_NAMES[c.type]));
      info.appendChild(tag);
      info.appendChild(make('div', 'what', c.label));
      info.appendChild(make('div', 'when', describeDays(c.days) + ', ' + c.start + '–' + c.end));
      var del = make('button', 'link-btn', 'Remove');
      del.type = 'button';
      del.setAttribute('aria-label', 'Remove ' + c.label);
      del.addEventListener('click', function () {
        state.commitments = state.commitments.filter(function (x) { return x.id !== c.id; });
        save(); renderCommitments();
        logEvent('feature', '', 'remove_commitment');
        toast('Removed “' + c.label + '”.', function () {
          state.commitments.splice(index, 0, c);
          save(); renderCommitments();
          logEvent('undo', '', 'remove_commitment');
        });
      });
      li.appendChild(info); li.appendChild(del);
      list.appendChild(li);
    });
    el('no-commitments').hidden = state.commitments.length > 0;
    renderStrip(el('strip-week'), false);
  }

  function renderGoal() {
    var per = el('g-per-week'), dur = el('g-duration');
    per.textContent = ''; dur.textContent = '';
    [1, 2, 3, 4, 5].forEach(function (n) {
      per.appendChild(chip('radio', 'g-per-week', n, String(n), +state.goal.perWeek === n, n + (n === 1 ? ' time' : ' times') + ' a week'));
    });
    [30, 45, 60, 90].forEach(function (n) {
      dur.appendChild(chip('radio', 'g-duration', n, String(n), +state.goal.duration === n, n + ' minutes'));
    });
    el('g-wake').value = state.goal.wake;
    el('g-cutoff').value = state.goal.cutoff;
  }

  function doneCount() {
    return state.plan.filter(function (w) { return w.status === 'done' || w.status === 'short'; }).length;
  }
  function nextUp() {
    var today = todayIndex();
    var open = state.plan.filter(function (w) { return w.status === 'planned'; });
    return open.filter(function (w) { return w.day >= today; })[0] || null;
  }

  function renderPlan() {
    var list = el('plan-list');
    list.textContent = '';
    var want = +state.goal.perWeek;
    var n = state.plan.length;
    el('plan-body').hidden = !n;
    el('plan-empty').hidden = !!n;
    el('plan-summary').textContent = !state.planned
      ? 'Add your week first, then tap “Find time for me”.'
      : n === 0
        ? 'We couldn’t find a free window this week. Try a later “too tired” time, a shorter workout, or fewer commitments.'
        : (n < want
          ? 'We found ' + n + ' of the ' + want + ' workouts you wanted, without touching anything else. That still counts.'
          : n + ' workouts of ' + state.goal.duration + ' minutes, placed where you’ll still have energy.');

    // SEQ for "Find time for me" / "Plan next week", shown right after the plan is made.
    var top = el('plan-seq');
    top.textContent = '';
    if (pendingEase && !pendingEase.workoutId) {
      top.appendChild(seqWidget('ease', pendingEase.task, pendingEase.task + ':' + pendingEase.n, false, function () { pendingEase = null; }));
    }
    if (!n) return;

    var done = doneCount();
    el('plan-meter').querySelector('.meter-fill').style.width = (done / n * 100) + '%';
    el('plan-meter-text').textContent = done + ' of ' + n + ' done this week';
    renderStrip(el('strip-plan'), true);

    var today = todayIndex();
    var next = nextUp();
    state.plan.forEach(function (w) {
      var isNext = next && w.id === next.id;
      var card = make('article', 'card workout' + (isNext ? ' is-next' : '') + (w.status !== 'planned' ? ' is-done' : ''));
      var flag = w.day === today ? 'Today' : isNext ? 'Next up' : '';
      if (flag) card.appendChild(make('p', 'flag', flag));
      card.appendChild(make('h2', 'day', DAYS[w.day]));
      card.appendChild(make('p', 'time', toTime(w.start) + '–' + toTime(w.start + w.duration) + ' · ' + w.duration + ' min'));
      card.appendChild(make('p', 'reason', w.reason));

      if (w.status === 'done' || w.status === 'short') {
        var st = make('div', 'status-row');
        st.appendChild(make('p', 'status', w.status === 'short' ? '✓ Short one done' : '✓ Done'));
        var undo = make('button', 'link-btn', 'Undo');
        undo.type = 'button';
        undo.setAttribute('aria-label', 'Undo, mark ' + DAYS[w.day] + ' as not done');
        undo.addEventListener('click', function () { w.status = 'planned'; pendingEase = null; save(); renderPlan(); logEvent('undo', '', 'done_link'); });
        st.appendChild(undo);
        card.appendChild(st);
      } else {
        var actions = make('div', 'workout-actions');
        var doneBtn = make('button', 'btn primary small', 'Done');
        doneBtn.type = 'button';
        doneBtn.addEventListener('click', function () { finish(w, 'done', 'mark_done', null); });
        var tough = make('button', 'btn secondary small', 'Tough day?');
        tough.type = 'button';
        tough.setAttribute('aria-expanded', 'false');
        actions.appendChild(doneBtn); actions.appendChild(tough);
        card.appendChild(actions);

        var panel = make('div', 'tough');
        panel.hidden = true;
        panel.appendChild(make('p', null, 'Drained? Don’t skip it. A ' + SHORT_WORKOUT + '-minute workout still counts.'));
        var pa = make('div', 'workout-actions');
        var shortBtn = make('button', 'btn primary small', 'I did the short one');
        shortBtn.type = 'button';
        shortBtn.addEventListener('click', function () { finish(w, 'short', 'short_workout', toughAt[w.id]); });
        var moveBtn = make('button', 'btn secondary small', 'Move to a later day');
        moveBtn.type = 'button';
        moveBtn.addEventListener('click', function () {
          var before = { day: w.day, start: w.start, reason: w.reason };
          if (moveWorkout(w)) {
            completeTask('move_workout', toughAt[w.id]);
            pendingEase = { task: 'move_workout', workoutId: w.id };
            state.plan.sort(function (a, b) { return a.day - b.day; });
            save(); renderPlan();
            toast('Moved to ' + DAYS[w.day] + ' at ' + toTime(w.start) + '.', function () {
              w.day = before.day; w.start = before.start; w.reason = before.reason;
              state.plan.sort(function (a, b) { return a.day - b.day; });
              pendingEase = null; save(); renderPlan();
              logEvent('undo', '', 'move_workout');
            });
          } else {
            logEvent('error', 'move_workout', 'no_later_slot');
            panel.querySelector('p').textContent = 'There’s no free window later this week. The ' + SHORT_WORKOUT + '-minute version is your best option.';
          }
        });
        pa.appendChild(shortBtn); pa.appendChild(moveBtn);
        panel.appendChild(pa);
        card.appendChild(panel);
        tough.addEventListener('click', function () {
          if (panel.hidden) { toughAt[w.id] = Date.now(); logEvent('feature', '', 'tough_day_open'); }
          panel.hidden = !panel.hidden;
          tough.setAttribute('aria-expanded', String(!panel.hidden));
        });
      }
      // Ease question right under the task that just finished.
      if (pendingEase && pendingEase.workoutId === w.id) {
        var t = pendingEase.task;
        card.appendChild(seqWidget('ease', t, t + ':w' + w.id, true, function () { pendingEase = null; }));
      }
      // Small usefulness rating at the bottom of each workout.
      card.appendChild(seqWidget('usefulness', 'workout_usefulness', 'workout_usefulness:w' + w.id, true));
      list.appendChild(card);
    });
  }

  var toughAt = {};
  function finish(w, status, task, since) {
    completeTask(task, since);
    w.status = status;
    pendingEase = { task: task, workoutId: w.id };
    save(); renderPlan();
    var done = doneCount(), total = state.plan.length;
    var msg = done === total ? 'Week complete! All ' + total + ' workouts done.' : 'Nice! ' + done + ' of ' + total + ' done.';
    toast(msg, function () { w.status = 'planned'; pendingEase = null; save(); renderPlan(); logEvent('undo', '', task); });
  }

  function renderProgress() {
    var done = doneCount();
    var total = state.plan.length;
    el('score-ring').style.setProperty('--p', total ? Math.round(done / total * 100) : 0);
    el('ring-label').textContent = total ? done + '/' + total : '–';
    el('score-number').textContent = total ? done + ' of ' + total + ' workouts' : 'No plan yet';
    var msg;
    if (!total) msg = 'Plan your week first, on “My week”.';
    else if (done === total) msg = 'You did it! Every workout, and no class, shift or personal time missed.';
    else if (done === 0) msg = 'Your first workout is coming up. Get your things ready the night before.';
    else msg = (total - done === 1 ? 'Just one more' : (total - done) + ' more') + ' to reach your goal this week.';
    el('score-text').textContent = msg;
    el('view-progress').classList.toggle('all-done', total > 0 && done === total);

    var list = el('progress-list');
    list.textContent = '';
    state.plan.forEach(function (w) {
      var isDone = w.status !== 'planned';
      var li = make('li', isDone ? 'is-done' : '');
      li.appendChild(make('span', 'tick', isDone ? '✓' : ''));
      li.appendChild(make('span', 'grow', DAYS[w.day] + ', ' + toTime(w.start)));
      li.appendChild(make('span', 'state' + (isDone ? ' done' : ''), w.status === 'done' ? 'Done' : w.status === 'short' ? 'Short one done' : w.day < todayIndex() ? 'Still open' : 'Coming up'));
      list.appendChild(li);
    });
  }

  // ---------- Events ----------
  function readGoal() {
    state.goal.perWeek = +(checkedValue('g-per-week') || state.goal.perWeek);
    state.goal.duration = +(checkedValue('g-duration') || state.goal.duration);
    state.goal.wake = el('g-wake').value || '07:00';
    state.goal.cutoff = el('g-cutoff').value || '20:00';
    save();
  }

  // Add-commitment form: hidden until needed.
  var PRESETS = {
    classes: { label: 'Classes', type: 'study', days: [0, 1, 2, 3, 4], start: '09:00', end: '16:00' },
    shift: { label: 'Work shift', type: 'work', days: [], start: '17:00', end: '21:00' },
    family: { label: 'Family time', type: 'personal', days: [6], start: '12:00', end: '18:00' },
    study: { label: 'Study group', type: 'study', days: [], start: '18:00', end: '20:00' }
  };
  function openForm(open) {
    el('commitment-form').hidden = !open;
    el('add-open').hidden = open;
    el('add-open').setAttribute('aria-expanded', String(open));
    el('c-error').textContent = '';
    el('view-week').classList.toggle('form-open', open);
    if (open) el('c-label').focus(); else el('add-open').focus();
  }
  el('add-open').addEventListener('click', function () { el('commit-seq').textContent = ''; openForm(true); startTask('add_commitment'); });
  el('add-cancel').addEventListener('click', function () { openForm(false); cancelTask('add_commitment'); });
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = PRESETS[b.dataset.preset];
      logEvent('feature', '', 'preset_' + b.dataset.preset);
      el('c-label').value = p.label;
      document.querySelector('input[name="c-type"][value="' + p.type + '"]').checked = true;
      document.querySelectorAll('#c-days input').forEach(function (i) { i.checked = p.days.indexOf(+i.value) !== -1; });
      el('c-start').value = p.start; el('c-end').value = p.end;
      el('c-error').textContent = '';
    });
  });
  el('weekdays').addEventListener('click', function () {
    document.querySelectorAll('#c-days input').forEach(function (i) { i.checked = +i.value < 5; });
    logEvent('feature', '', 'weekdays_shortcut');
  });

  el('commitment-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var label = el('c-label').value.trim();
    var days = Array.prototype.map.call(document.querySelectorAll('#c-days input:checked'), function (i) { return +i.value; });
    var start = el('c-start').value, end = el('c-end').value;
    var err = '', focus = null;
    var code = '';
    if (!label) { err = 'Give it a name, like “Classes”.'; focus = el('c-label'); code = 'no_name'; }
    else if (!days.length) { err = 'Pick at least one day.'; focus = document.querySelector('#c-days input'); code = 'no_days'; }
    else if (!start || !end || toMin(end) <= toMin(start)) { err = '“Until” has to be after “From”.'; focus = el('c-end'); code = 'end_before_start'; }
    el('c-error').textContent = err;
    if (err) { logEvent('error', 'add_commitment', code); focus.focus(); return; }
    completeTask('add_commitment');
    state.commitments.push({ id: Date.now(), label: label, type: checkedValue('c-type') || 'study', days: days, start: start, end: end });
    save();
    el('c-label').value = '';
    document.querySelectorAll('#c-days input').forEach(function (i) { i.checked = false; });
    openForm(false);
    renderCommitments();
    toast('Added “' + label + '”.');
    var cs = el('commit-seq');
    cs.textContent = '';
    cs.appendChild(seqWidget('ease', 'add_commitment', 'add_commitment:' + (++askSeq), true, null));
  });

  el('goal-form').addEventListener('change', function (e) {
    el('g-error').textContent = ''; readGoal();
    logEvent('feature', '', 'goal_' + String(e.target.name || e.target.id || 'field').replace(/[^a-z_-]/gi, ''));
  });

  el('find-time').addEventListener('click', function () {
    readGoal();
    if (toMin(state.goal.cutoff) <= toMin(state.goal.wake)) {
      el('g-error').textContent = '“Too tired after” has to be later than when your day starts.';
      logEvent('error', 'find_time', 'cutoff_before_start');
      el('g-cutoff').focus();
      return;
    }
    state.plan = buildPlan();
    state.planned = true;
    completeTask('find_time');
    pendingEase = { task: 'find_time', n: ++askSeq };
    save();
    show('plan');
  });

  el('next-week').addEventListener('click', function () {
    state.plan = buildPlan();
    state.planned = true;
    completeTask('plan_next_week');
    pendingEase = { task: 'plan_next_week', n: ++askSeq };
    save();
    show('plan');
    toast('New week planned.');
  });

  document.querySelectorAll('.step').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.go); });
  });

  // ---------- Results ----------
  var lastRows = [];

  function statsBlock(title, def, rows) {
    var card = make('article', 'card stat');
    card.appendChild(make('h3', null, title));
    card.appendChild(make('p', 'muted small', '\u201c' + def.question + '\u201d'));
    var n = rows.length;
    var avg = n ? rows.reduce(function (s, r) { return s + Number(r.score); }, 0) / n : 0;
    var nums = make('div', 'stat-nums');
    nums.appendChild(make('p', 'stat-avg', n ? avg.toFixed(1) : '\u2013'));
    nums.appendChild(make('p', 'muted small', n ? 'average of 5, from ' + n + (n === 1 ? ' answer' : ' answers') : 'No answers yet'));
    card.appendChild(nums);
    var bars = make('div', 'bars');
    for (var s = 5; s >= 1; s--) {
      var count = rows.filter(function (r) { return Number(r.score) === s; }).length;
      var line = make('div', 'bar-row');
      line.appendChild(make('span', 'bar-label', s + (s === 5 ? ' ' + def.high : s === 1 ? ' ' + def.low : '')));
      var trackEl = make('span', 'bar-track');
      var fill = make('span', 'bar-fill');
      fill.style.width = (n ? (count / n) * 100 : 0) + '%';
      trackEl.appendChild(fill);
      line.appendChild(trackEl);
      line.appendChild(make('span', 'bar-count', String(count)));
      bars.appendChild(line);
    }
    card.appendChild(bars);
    return card;
  }

  var allRows = [], allEvents = [], lastEvents = [], lastSource = '';
  function drawResults(rows, source, events) {
    allRows = rows; allEvents = events || []; lastSource = source;
    var sel = el('dash-version'), keep = sel.value;
    var versions = {};
    rows.concat(allEvents).forEach(function (r) { versions[r.prototype_version] = 1; });
    sel.textContent = '';
    sel.appendChild(new Option('All versions', ''));
    Object.keys(versions).sort().forEach(function (v) { sel.appendChild(new Option(v, v)); });
    sel.value = versions[keep] ? keep : '';
    drawFiltered();
  }
  function drawFiltered() {
    var v = el('dash-version').value;
    var rows = allRows.filter(function (r) { return !v || r.prototype_version === v; });
    var source = lastSource + (v ? ' Showing ' + v + ' only.' : '');
    lastRows = rows;
    var people = {};
    rows.forEach(function (r) { people[r.participant_id] = 1; });
    var np = Object.keys(people).length;
    el('dash-summary').textContent = rows.length + (rows.length === 1 ? ' answer' : ' answers') + ' from ' + np +
      (np === 1 ? ' participant. ' : ' participants. ') + source + ' You are participant ' + state.participantId + '.';

    var body = el('dash-avg-rows');
    body.textContent = '';
    var grid = el('dash-ease');
    grid.textContent = '';
    Object.keys(TASKS).forEach(function (t) {
      var forTask = rows.filter(function (r) { return r.task_id === t; });
      var n = forTask.length;
      var avg = n ? forTask.reduce(function (s, r) { return s + Number(r.score); }, 0) / n : null;
      var tr = make('tr');
      tr.appendChild(make('td', null, TASKS[t]));
      tr.appendChild(make('td', 'mono', t));
      tr.appendChild(make('td', 'num', avg === null ? '\u2013' : avg.toFixed(2)));
      tr.appendChild(make('td', 'num', String(n)));
      body.appendChild(tr);
      grid.appendChild(statsBlock(TASKS[t], t === 'workout_usefulness' ? SEQS.usefulness : SEQS.ease, forTask));
    });
    drawBehavior(allEvents.filter(function (r) { return !v || r.prototype_version === v; }), rows);
  }

  // ----- Behavior: what people did -----
  var FEATURES = {
    tough_day_open: 'Opened “Tough day?”',
    preset_classes: 'Quick start: Classes', preset_shift: 'Quick start: Work shift',
    preset_family: 'Quick start: Family time', preset_study: 'Quick start: Study group',
    weekdays_shortcut: 'Mon–Fri shortcut', remove_commitment: 'Removed a commitment',
    prep_checklist_open: 'Opened “Get ready the night before”',
    'goal_g-per-week': 'Changed workouts a week', 'goal_g-duration': 'Changed minutes each',
    'goal_g-wake': 'Changed “My day starts”', 'goal_g-cutoff': 'Changed “Too tired after”'
  };
  function median(list) {
    if (!list.length) return null;
    var a = list.slice().sort(function (x, y) { return x - y; }), m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function secs(ms) {
    if (ms == null) return '\u2013';
    var t = Math.round(ms / 1000);
    return t < 60 ? t + ' s' : Math.floor(t / 60) + ' min ' + (t % 60) + ' s';
  }
  function cell(tr, text, cls) { tr.appendChild(make('td', cls || null, text)); }
  function drawBehavior(events, answers) {
    lastEvents = events;
    var who = function (list) { var o = {}; list.forEach(function (e) { o[e.participant_id] = 1; }); return o; };
    var people = Object.keys(who(events)).length;
    el('beh-summary').textContent = events.length
      ? events.length + ' recorded actions from ' + people + (people === 1 ? ' participant.' : ' participants.')
      : 'No behavior data yet. It starts with v2.4: people who open the app after this update are recorded.';

    // Funnel: how many people reached each step.
    var steps = [
      ['Opened the app', function (e) { return e.event === 'session_start'; }],
      ['Made a plan', function (e) { return e.event === 'task_complete' && (e.task_id === 'find_time' || e.task_id === 'plan_next_week'); }],
      ['Finished a workout', function (e) { return e.event === 'task_complete' && (e.task_id === 'mark_done' || e.task_id === 'short_workout'); }],
      ['Checked progress', function (e) { return e.event === 'view' && e.detail === 'progress'; }],
      ['Planned next week', function (e) { return e.event === 'task_complete' && e.task_id === 'plan_next_week'; }]
    ];
    var funnel = el('beh-funnel');
    funnel.textContent = '';
    var base = Object.keys(who(events.filter(steps[0][1]))).length;
    steps.forEach(function (st) {
      var n = Object.keys(who(events.filter(st[1]))).length;
      var pct = base ? Math.round(n / base * 100) : 0;
      var line = make('div', 'bar-row funnel-row');
      line.appendChild(make('span', 'bar-label', st[0]));
      var trackEl = make('span', 'bar-track');
      var fill = make('span', 'bar-fill');
      fill.style.width = pct + '%';
      trackEl.appendChild(fill);
      line.appendChild(trackEl);
      line.appendChild(make('span', 'bar-count', n + (base ? ' (' + pct + '%)' : '')));
      funnel.appendChild(line);
    });

    // Per task: started, completed, completion rate, median time, errors, SEQ.
    var body = el('beh-task-rows');
    body.textContent = '';
    Object.keys(TASKS).forEach(function (t) {
      if (t === 'workout_usefulness') return;
      var mine = events.filter(function (e) { return e.task_id === t; });
      var started = mine.filter(function (e) { return e.event === 'task_start'; }).length;
      var done = mine.filter(function (e) { return e.event === 'task_complete'; });
      var errors = mine.filter(function (e) { return e.event === 'error'; }).length;
      var times = done.map(function (e) { return e.duration_ms; }).filter(function (d) { return d !== '' && d != null; }).map(Number);
      var seq = answers.filter(function (r) { return r.task_id === t; });
      var avg = seq.length ? seq.reduce(function (a, r) { return a + Number(r.score); }, 0) / seq.length : null;
      var tr = make('tr');
      cell(tr, TASKS[t]);
      cell(tr, started ? String(started) : '\u2013', 'num');
      cell(tr, String(done.length), 'num');
      cell(tr, started ? Math.min(100, Math.round(done.length / started * 100)) + '%' : '\u2013', 'num');
      cell(tr, secs(median(times)), 'num');
      cell(tr, String(errors), 'num');
      cell(tr, avg === null ? '\u2013' : avg.toFixed(2), 'num');
      body.appendChild(tr);
    });

    // Features, undo and error messages.
    var counts = {};
    events.forEach(function (e) {
      var label = e.event === 'feature' ? (FEATURES[e.detail] || e.detail)
        : e.event === 'undo' ? 'Used Undo (' + e.detail.replace(/_/g, ' ') + ')'
        : e.event === 'error' ? 'Error: ' + e.detail.replace(/_/g, ' ')
        : e.event === 'task_cancel' ? 'Cancelled: ' + (TASKS[e.task_id] || e.task_id) : null;
      if (!label) return;
      counts[label] = counts[label] || { n: 0, who: {} };
      counts[label].n++; counts[label].who[e.participant_id] = 1;
    });
    var fb = el('beh-feature-rows');
    fb.textContent = '';
    Object.keys(counts).sort(function (a, b) { return counts[b].n - counts[a].n; }).forEach(function (k) {
      var tr = make('tr');
      cell(tr, k);
      cell(tr, String(counts[k].n), 'num');
      cell(tr, String(Object.keys(counts[k].who).length), 'num');
      fb.appendChild(tr);
    });
    if (!fb.children.length) {
      var tr = make('tr'); var td = make('td', 'muted', 'Nothing yet.'); td.colSpan = 3; tr.appendChild(td); fb.appendChild(tr);
    }
  }

  function renderDashboard() {
    var local = readList(EVENTS_KEY);
    var localB = readList(BEHAVIOR_KEY);
    if (!ENDPOINT) {
      drawResults(local, 'Shared storage isn\u2019t set up yet, so these are only the answers from this device.', localB);
      return;
    }
    el('dash-summary').textContent = 'Loading results from the shared sheet\u2026';
    sendQueue();
    fetch(ENDPOINT).then(function (r) { return r.json(); }).then(function (data) {
      drawResults(data.rows || [], 'From the shared sheet, all devices.', data.events || []);
    }).catch(function () {
      drawResults(local, 'Couldn\u2019t reach the shared sheet, so these are only the answers from this device.', localB);
    });
  }

  function exportCsv() { downloadCsv(['participant_id', 'task_id', 'score', 'time', 'prototype_version'], lastRows, 'make-time-seq-results.csv'); }
  function exportBehavior() {
    downloadCsv(['participant_id', 'event', 'task_id', 'detail', 'duration_ms', 'time', 'prototype_version'], lastEvents, 'make-time-behavior.csv');
  }
  function downloadCsv(cols, rowsOut, name) {
    var lines = [cols.join(',')].concat(rowsOut.map(function (r) {
      return cols.map(function (c) { return '"' + String(r[c]).replace(/"/g, '""') + '"'; }).join(',');
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  el('open-dashboard').addEventListener('click', function () { show('dashboard'); });
  el('dash-export').addEventListener('click', exportCsv);
  el('beh-export').addEventListener('click', exportBehavior);
  el('dash-refresh').addEventListener('click', renderDashboard);
  el('dash-version').addEventListener('change', drawFiltered);
  el('dash-next').addEventListener('click', function () {
    sendQueue();
    state = JSON.parse(JSON.stringify(defaults));
    state.participantId = newParticipantId();
    state.answered = {};
    startedAt = {};
    logEvent('session_start', '', 'next_participant');
    pendingEase = null;
    save();
    renderCommitments();
    renderGoal();
    el('commit-seq').textContent = '';
    openForm(false);
    show('week');
  });

  sendQueue();

  // ---------- Installable app ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var hadWorker = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(function () { /* app still works online */ });
    // When an update takes over, reload once so every file is the new version.
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (hadWorker && !window.__reloaded) { window.__reloaded = true; location.reload(); }
    });
  }
  var installPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
    el('install-btn').hidden = false;
  });
  el('install-btn').addEventListener('click', function () {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt = null;
    el('install-btn').hidden = true;
  });

  // ---------- Start ----------
  renderDayPicker();
  renderCommitments();
  renderGoal();
  if (state.plan.length) state.planned = true;
  logEvent('session_start', '', state.plan.length ? 'returning' : 'new');
  document.querySelector('.prep').addEventListener('toggle', function (e) {
    if (e.target.open) logEvent('feature', '', 'prep_checklist_open');
  });
  show(state.plan.length ? state.view : 'week');
})();
