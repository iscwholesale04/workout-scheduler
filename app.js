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

  function sendQueue() {
    var queue = readList(QUEUE_KEY);
    if (!ENDPOINT || !queue.length || !navigator.onLine) return;
    fetch(ENDPOINT, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(queue.slice(0, 50))
    }).then(function () {
      var sentIds = queue.slice(0, 50).map(function (r) { return r.response_id; });
      writeList(QUEUE_KEY, readList(QUEUE_KEY).filter(function (r) { return sentIds.indexOf(r.response_id) === -1; }));
    }).catch(function () { /* stays queued; retried later */ });
  }
  window.addEventListener('online', sendQueue);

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
    sendQueue();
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
    document.querySelectorAll('.step').forEach(function (b) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      if (b.dataset.view !== 'week') b.disabled = !state.plan.length;
    });
    if (view === 'plan') renderPlan();
    if (view === 'progress') renderProgress();
    if (view === 'dashboard') renderDashboard();
    window.scrollTo(0, 0);
    var h = el('view-' + view).querySelector('h1');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }

  function renderDayPicker() {
    var box = el('c-days');
    SHORT.forEach(function (name, i) {
      var label = make('label', 'day-toggle');
      var input = document.createElement('input');
      input.type = 'checkbox'; input.value = i; input.name = 'day';
      input.setAttribute('aria-label', DAYS[i]);
      label.appendChild(input);
      label.appendChild(make('span', null, name));
      box.appendChild(label);
    });
  }

  function describeDays(days) {
    var sorted = days.slice().sort();
    var run = sorted.every(function (d, i) { return i === 0 || d === sorted[i - 1] + 1; });
    if (sorted.length > 2 && run) return SHORT[sorted[0]] + '–' + SHORT[sorted[sorted.length - 1]];
    return sorted.map(function (d) { return SHORT[d]; }).join(', ');
  }

  function renderCommitments() {
    var list = el('commitment-list');
    list.textContent = '';
    state.commitments.forEach(function (c) {
      var li = make('li');
      var info = make('div');
      info.appendChild(make('div', 'tag', TYPE_NAMES[c.type]));
      info.appendChild(make('div', 'what', c.label));
      info.appendChild(make('div', 'when', describeDays(c.days) + ', ' + c.start + '–' + c.end));
      var del = make('button', 'link-btn', 'Remove');
      del.type = 'button';
      del.setAttribute('aria-label', 'Remove ' + c.label);
      del.addEventListener('click', function () {
        state.commitments = state.commitments.filter(function (x) { return x.id !== c.id; });
        save(); renderCommitments();
      });
      li.appendChild(info); li.appendChild(del);
      list.appendChild(li);
    });
    el('no-commitments').hidden = state.commitments.length > 0;
  }

  function renderGoal() {
    el('g-per-week').value = state.goal.perWeek;
    el('g-duration').value = state.goal.duration;
    el('g-wake').value = state.goal.wake;
    el('g-cutoff').value = state.goal.cutoff;
  }

  function renderPlan() {
    var list = el('plan-list');
    list.textContent = '';
    var want = +state.goal.perWeek;
    var n = state.plan.length;
    el('plan-summary').textContent = n === 0
      ? 'We couldn’t find a free window this week. Try a longer day, a shorter workout, or fewer commitments.'
      : (n < want
        ? 'We found ' + n + ' of the ' + want + ' workouts you wanted, without touching anything else. That still counts.'
        : n + ' workouts of ' + state.goal.duration + ' minutes, placed where you’ll still have energy. Nothing else is moved.');

    // SEQ 2 for "Find time for me", shown right after the plan is made.
    var top = el('plan-seq');
    top.textContent = '';
    if (pendingEase && !pendingEase.workoutId) {
      top.appendChild(seqWidget('ease', pendingEase.task, pendingEase.task + ':' + pendingEase.n, false, function () { pendingEase = null; }));
    }

    var today = todayIndex();
    state.plan.forEach(function (w) {
      var card = make('article', 'card workout' + (w.day === today ? ' is-today' : ''));
      if (w.day === today) card.appendChild(make('p', 'today', 'Today'));
      card.appendChild(make('h2', 'day', DAYS[w.day]));
      card.appendChild(make('p', 'time', toTime(w.start) + ', ' + w.duration + ' min'));
      card.appendChild(make('p', 'reason', w.reason));
      // SEQ 1: small usefulness rating under each workout's details.
      card.appendChild(seqWidget('usefulness', 'workout_usefulness', 'workout_usefulness:w' + w.id, true));

      if (w.status === 'done' || w.status === 'short') {
        card.appendChild(make('p', 'status', w.status === 'short' ? 'Short one done ✓' : 'Done ✓'));
        var undo = make('button', 'link-btn', 'Undo');
        undo.type = 'button';
        undo.addEventListener('click', function () { w.status = 'planned'; pendingEase = null; save(); renderPlan(); });
        card.appendChild(undo);
      } else {
        var actions = make('div', 'workout-actions');
        var done = make('button', 'btn primary small', 'Done');
        done.type = 'button';
        done.addEventListener('click', function () {
          w.status = 'done'; pendingEase = { task: 'mark_done', workoutId: w.id }; save(); renderPlan();
        });
        var tough = make('button', 'btn secondary small', 'Tough day?');
        tough.type = 'button';
        tough.setAttribute('aria-expanded', 'false');
        actions.appendChild(done); actions.appendChild(tough);
        card.appendChild(actions);

        var panel = make('div', 'tough');
        panel.hidden = true;
        panel.appendChild(make('p', null, 'Feeling drained or overwhelmed? Don’t skip it. Do a ' + SHORT_WORKOUT + '-minute workout instead. It still counts toward your goal, and helps you focus.'));
        var pa = make('div', 'workout-actions');
        var shortBtn = make('button', 'btn primary small', 'I did the short one');
        shortBtn.type = 'button';
        shortBtn.addEventListener('click', function () {
          w.status = 'short'; pendingEase = { task: 'short_workout', workoutId: w.id }; save(); renderPlan();
        });
        var moveBtn = make('button', 'btn secondary small', 'Move it to a later day');
        moveBtn.type = 'button';
        moveBtn.addEventListener('click', function () {
          if (moveWorkout(w)) {
            pendingEase = { task: 'move_workout', workoutId: w.id };
            state.plan.sort(function (a, b) { return a.day - b.day; });
            save(); renderPlan();
          } else {
            panel.querySelector('p').textContent = 'There’s no free window later this week. The ' + SHORT_WORKOUT + '-minute version is your best option.';
          }
        });
        pa.appendChild(shortBtn); pa.appendChild(moveBtn);
        panel.appendChild(pa);
        card.appendChild(panel);
        tough.addEventListener('click', function () {
          panel.hidden = !panel.hidden;
          tough.setAttribute('aria-expanded', String(!panel.hidden));
        });
      }
      // SEQ 2: one-line ease question under the buttons, right after a task.
      if (pendingEase && pendingEase.workoutId === w.id) {
        var t = pendingEase.task;
        card.appendChild(seqWidget('ease', t, t + ':w' + w.id, true, function () { pendingEase = null; }));
      }
      list.appendChild(card);
    });
    if (!n) list.appendChild(make('p', 'empty', 'No workouts planned yet.'));
  }

  function renderProgress() {
    var done = state.plan.filter(function (w) { return w.status === 'done' || w.status === 'short'; }).length;
    var total = state.plan.length;
    el('score-number').textContent = done + ' of ' + total + ' workouts';
    var msg;
    if (!total) msg = 'Plan your week first.';
    else if (done === total) msg = 'You’re on track! No class, shift or personal time missed. You made time for yourself.';
    else if (done === 0) msg = 'Your first workout is coming up. Get your things ready the night before.';
    else msg = (total - done === 1 ? 'One more workout' : (total - done) + ' more workouts') + ' to reach your goal this week.';
    el('score-text').textContent = msg;

    var list = el('progress-list');
    list.textContent = '';
    state.plan.forEach(function (w) {
      var li = make('li');
      li.appendChild(make('span', null, DAYS[w.day] + ', ' + toTime(w.start)));
      var label = w.status === 'done' ? 'Done ✓' : w.status === 'short' ? 'Short one done ✓' : 'Coming up';
      li.appendChild(make('span', 'state' + (w.status === 'planned' ? '' : ' done'), label));
      list.appendChild(li);
    });
  }

  // ---------- Events ----------
  function readGoal() {
    state.goal.perWeek = +el('g-per-week').value;
    state.goal.duration = +el('g-duration').value;
    state.goal.wake = el('g-wake').value || '07:00';
    state.goal.cutoff = el('g-cutoff').value || '20:00';
    save();
  }

  el('commitment-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var label = el('c-label').value.trim();
    var days = Array.prototype.map.call(document.querySelectorAll('#c-days input:checked'), function (i) { return +i.value; });
    var start = el('c-start').value, end = el('c-end').value;
    var err = '';
    if (!label) err = 'Give it a name, like “Classes”.';
    else if (!days.length) err = 'Pick at least one day.';
    else if (!start || !end || toMin(end) <= toMin(start)) err = '“Until” has to be after “From”.';
    el('c-error').textContent = err;
    if (err) return;
    state.commitments.push({ id: Date.now(), label: label, type: el('c-type').value, days: days, start: start, end: end });
    save();
    renderCommitments();
    var cs = el('commit-seq');
    cs.textContent = '';
    cs.appendChild(seqWidget('ease', 'add_commitment', 'add_commitment:' + (++askSeq), true, null));
    el('c-label').value = '';
    document.querySelectorAll('#c-days input').forEach(function (i) { i.checked = false; });
    el('c-label').focus();
  });

  ['g-per-week', 'g-duration', 'g-wake', 'g-cutoff'].forEach(function (id) {
    el(id).addEventListener('change', readGoal);
  });

  el('find-time').addEventListener('click', function () {
    readGoal();
    if (toMin(state.goal.cutoff) <= toMin(state.goal.wake)) {
      alert('“Too tired after” has to be later than when your day starts.');
      return;
    }
    state.plan = buildPlan();
    pendingEase = { task: 'find_time', n: ++askSeq };
    save();
    show('plan');
  });

  el('next-week').addEventListener('click', function () {
    state.plan = buildPlan();
    pendingEase = { task: 'plan_next_week', n: ++askSeq };
    save();
    show('plan');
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

  function drawResults(rows, source) {
    lastRows = rows;
    var people = {};
    rows.forEach(function (r) { people[r.participant_id] = 1; });
    el('dash-summary').textContent = rows.length + ' answers from ' + Object.keys(people).length +
      ' participant(s). ' + source + ' You are participant ' + state.participantId + '.';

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
  }

  function renderDashboard() {
    var local = readList(EVENTS_KEY);
    if (!ENDPOINT) {
      drawResults(local, 'Shared storage isn\u2019t set up yet, so these are only the answers from this device.');
      return;
    }
    el('dash-summary').textContent = 'Loading results from the shared sheet\u2026';
    sendQueue();
    fetch(ENDPOINT).then(function (r) { return r.json(); }).then(function (data) {
      drawResults(data.rows || [], 'From the shared sheet, all devices.');
    }).catch(function () {
      drawResults(local, 'Couldn\u2019t reach the shared sheet, so these are only the answers from this device.');
    });
  }

  function exportCsv() {
    var cols = ['participant_id', 'task_id', 'score', 'time', 'prototype_version'];
    var lines = [cols.join(',')].concat(lastRows.map(function (r) {
      return cols.map(function (c) { return '"' + String(r[c]).replace(/"/g, '""') + '"'; }).join(',');
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'make-time-seq-results.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  el('open-dashboard').addEventListener('click', function () { show('dashboard'); });
  el('dash-export').addEventListener('click', exportCsv);
  el('dash-refresh').addEventListener('click', renderDashboard);
  el('dash-next').addEventListener('click', function () {
    sendQueue();
    state = JSON.parse(JSON.stringify(defaults));
    state.participantId = newParticipantId();
    state.answered = {};
    pendingEase = null;
    save();
    renderCommitments();
    renderGoal();
    el('commit-seq').textContent = '';
    show('week');
  });

  sendQueue();

  // ---------- Installable app ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* app still works online */ });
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
  show(state.plan.length ? state.view : 'week');
})();
