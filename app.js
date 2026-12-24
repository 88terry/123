'use strict';
const LS_KEY = 'timetable-friend-data-v1';
const LS_ATT = 'timetable-friend-attendance-v1';
const LS_ATT_META = 'timetable-friend-attendance-meta-v1';
const SEM1_START = '2026-09-14';
let data = null, attendance = {}, attendanceMeta = null;
let viewSem = null, shuttleView = 'next', schedType = null;

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const fmtMin = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const dateStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const DAY_NAMES = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const COLORS = ['#E0CFBA', '#F9DFCA', '#E5E2E3', '#D9B98A', '#CDBFA8', '#B5B3B6', '#EAD9C2', '#C7A372'];

function currentSemester(now) { return dateStr(now) >= data.semester2Start ? '2' : '1'; }
function semesterStart(sem) { return sem === '2' ? data.semester2Start : SEM1_START; }
function weekNumber(now, sem) {
  const start = parseDate(semesterStart(sem));
  const diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 86400000);
  const w = Math.floor(diff / 7) + 1;
  return (w >= 1 && w <= 18) ? w : null;
}
function isHoliday(d) { return d.getDay() === 0 || d.getDay() === 6 || data.holidays.includes(dateStr(d)); }
function courses(sem) { return data.semesters[sem] || []; }
function save() { localStorage.setItem(LS_KEY, JSON.stringify(data)); }
function saveAtt() {
  localStorage.setItem(LS_ATT, JSON.stringify(attendance));
  localStorage.setItem(LS_ATT_META, JSON.stringify(attendanceMeta));
}

async function loadData() {
  const saved = localStorage.getItem(LS_KEY);
  if (saved) { try { data = JSON.parse(saved); } catch (e) { data = null; } }
  if (!data) {
    const res = await fetch('default-data.json');
    data = await res.json();
    save();
  }
  try { attendance = JSON.parse(localStorage.getItem(LS_ATT) || '{}'); } catch (e) { attendance = {}; }
  try { attendanceMeta = JSON.parse(localStorage.getItem(LS_ATT_META) || 'null'); } catch (e) { attendanceMeta = null; }
}

function nextClassInfo(now) {
  const sem = currentSemester(now);
  for (let offset = 0; offset < 8; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const dow = d.getDay(); // 0 Sun
    if (dow === 0 || dow === 6 || data.holidays.includes(dateStr(d))) continue;
    const dayCourses = courses(sem).filter(c => c.day === dow)
      .sort((a, b) => a.from - b.from);
    for (const c of dayCourses) {
      const startMin = data.periods[c.from - 1][0], endMin = data.periods[c.to - 1][1];
      const start = new Date(d); start.setHours(0, startMin, 0, 0);
      const end = new Date(d); end.setHours(0, endMin, 0, 0);
      if (now < start) return { course: c, when: start, end, inClass: false, offset };
      if (now >= start && now < end) return { course: c, when: start, end, inClass: true, offset };
    }
  }
  return null;
}

function renderHero(now) {
  const sem = currentSemester(now);
  const wk = weekNumber(now, sem);
  $('hero-date').textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + DAY_NAMES[now.getDay()] + (wk ? ' · 第' + wk + '週' : '');
  const info = nextClassInfo(now);
  const pill = $('hero-pill');
  if (!info) {
    $('hero-label').textContent = '課表💦';
    $('hero-course').textContent = (courses('1').length + courses('2').length) ? '近期沒有課' : '尚未建立課表';
    $('hero-detail').textContent = '';
    pill.textContent = (courses('1').length + courses('2').length) ? '放假中' : '看下方說明';
    pill.className = 'pill';
  } else {
    const c = info.course;
    $('hero-label').textContent = info.inClass ? '上課中' : (info.offset === 0 ? '下一節課' : info.offset === 1 ? '明天第一節' : DAY_NAMES[info.when.getDay()] + '的課');
    $('hero-course').textContent = c.name;
    $('hero-detail').textContent = [fmtMin(data.periods[c.from - 1][0]) + '–' + fmtMin(data.periods[c.to - 1][1]),
      c.room, c.teacher].filter(Boolean).join(' · ');
    const mins = Math.max(0, Math.round(((info.inClass ? info.end : info.when) - now) / 60000));
    pill.textContent = mins + ' 分鐘後' + (info.inClass ? '下課' : '上課');
    pill.className = 'pill' + (!info.inClass && mins <= 10 ? ' warn' : '');
  }
  const evs = data.events.filter(e => dateStr(now) >= e.start && dateStr(now) <= e.end);
  $('today-events').textContent = evs.length ? '今日行事曆：' + evs.map(e => e.title).join('、') : '';
}

function shuttleList(type, stop) { return data.shuttle[type][stop]; }
function nextShuttles(now, stop) {
  for (let offset = 0; offset < 3; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const type = isHoliday(d) ? 'holiday' : 'weekday';
    const upcoming = shuttleList(type, stop).map(t => {
      const [h, m] = t.split(':').map(Number);
      const dt = new Date(d); dt.setHours(h, m, 0, 0);
      return { t, dt, offset };
    }).filter(x => x.dt > now);
    if (upcoming.length) return upcoming.slice(0, 2);
  }
  return [];
}

function renderShuttle(now) {
  const holiday = isHoliday(now);
  $('shuttle-badge').textContent = holiday ? '今日假日版' : '今日平日版';
  $('tab-next').classList.toggle('active', shuttleView === 'next');
  $('tab-sched').classList.toggle('active', shuttleView === 'sched');
  $('shuttle-next').hidden = shuttleView !== 'next';
  $('shuttle-sched').hidden = shuttleView !== 'sched';
  if (shuttleView === 'next') {
    $('shuttle-next').innerHTML = ['二宿', '第二停車場'].map(stop => {
      const [n1, n2] = nextShuttles(now, stop);
      if (!n1) return '<div class="shuttle-stop">' + stop + ' · 近期無班次</div>';
      const mins = Math.round((n1.dt - now) / 60000);
      return '<div class="shuttle-stop"><div class="muted">' + stop + ' · 下一班' + (n1.offset ? '（明天）' : '') + '</div>' +
        '<div class="row"><span class="shuttle-time">' + n1.t + '</span><span class="pill">' + mins + ' 分鐘後</span></div>' +
        (n2 ? '<div class="muted">下下班 ' + n2.t + (n2.offset ? '（明天）' : '') + '</div>' : '') + '</div>';
    }).join('');
  } else {
    if (!schedType) schedType = holiday ? 'holiday' : 'weekday';
    $('sched-weekday').classList.toggle('active', schedType === 'weekday');
    $('sched-holiday').classList.toggle('active', schedType === 'holiday');
    const nowMin = now.getHours() * 60 + now.getMinutes();
    $('shuttle-grid').innerHTML = ['二宿', '第二停車場'].map(stop => {
      const list = shuttleList(schedType, stop);
      const isTodayType = (schedType === 'holiday') === holiday;
      let nextIdx = -1;
      if (isTodayType) nextIdx = list.findIndex(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m > nowMin; });
      return '<h3>' + stop + '</h3><div class="chips">' + list.map((t, i) => {
        const [h, m] = t.split(':').map(Number);
        const cls = isTodayType && h * 60 + m <= nowMin ? 'past' : i === nextIdx ? 'next' : i === nextIdx + 1 ? 'next2' : '';
        return '<span class="chip ' + cls + '">' + t + '</span>';
      }).join('') + '</div>';
    }).join('');
  }
}

function renderTimetable(now) {
  const sem = viewSem;
  $('sem-1').classList.toggle('active', sem === '1');
  $('sem-2').classList.toggle('active', sem === '2');
  $('tab-cal').classList.toggle('active', sem === 'cal');
  $('timetable-wrap').hidden = sem === 'cal';
  $('calendar').hidden = sem !== 'cal';
  if (sem === 'cal') { renderCalendar(now); return; }
  const list = courses(sem);
  const credits = list.reduce((s, c) => s + (c.to - c.from + 1), 0);
  $('sem-summary').textContent = '115-' + sem + ' 第' + (sem === '1' ? '一' : '二') + '學期 · 共 ' + list.length + ' 門課 · 每週 ' + credits + ' 節';
  $('edit-sem').textContent = sem === '1' ? '第一學期' : '第二學期';
  const info = currentSemester(now) === sem ? nextClassInfo(now) : null;
  const todayDow = now.getDay();
  let html = '<tr><th class="period">節</th>' + [1, 2, 3, 4, 5].map(d =>
    '<th class="' + (d === todayDow ? 'today' : '') + '">' + DAY_NAMES[d] + (d === todayDow ? '<br>今天' : '') + '</th>').join('') + '</tr>';
  const covered = {};
  for (let p = 1; p <= 10; p++) {
    html += '<tr><td class="period">' + p + '<br>' + fmtMin(data.periods[p - 1][0]) + '</td>';
    for (let d = 1; d <= 5; d++) {
      if (covered[d + '-' + p]) continue;
      const c = list.find(x => x.day === d && x.from === p);
      if (!c) { html += '<td class="empty"></td>'; continue; }
      for (let q = c.from; q <= c.to; q++) covered[d + '-' + q] = true;
      const idx = list.indexOf(c);
      const isNext = info && info.course === c && info.offset === 0;
      html += '<td class="course' + (isNext ? ' next' : '') + '" rowspan="' + (c.to - c.from + 1) +
        '" style="background:' + COLORS[idx % COLORS.length] + '">' + c.name +
        (c.elective ? ' ✓' : '') + '<small>' + [c.room, c.teacher].filter(Boolean).join(' · ') + '</small></td>';
    }
    html += '</tr>';
  }
  $('timetable').innerHTML = html;
}

function renderCalendar(now) {
  const input = $('cal-date');
  if (!input.value) input.value = dateStr(now);
  const d = parseDate(input.value);
  const evs = data.events.filter(e => input.value >= e.start && input.value <= e.end);
  $('cal-result').textContent = input.value + ' ' + DAY_NAMES[d.getDay()] +
    (data.holidays.includes(input.value) ? ' · 放假' : '') +
    (evs.length ? '：' + evs.map(e => e.title).join('、') : '：無行事曆事項');
  $('cal-list').innerHTML = data.events.map(e =>
    '<li>' + e.start + (e.end !== e.start ? ' ～ ' + e.end : '') + ' ' + e.title + '</li>').join('');
}

function totalPeriods(c, sem) {
  // weekly periods x 18 weeks minus holidays falling on that weekday in semester
  let total = (c.to - c.from + 1) * 18;
  const start = parseDate(semesterStart(sem));
  for (const h of data.holidays) {
    const hd = parseDate(h);
    if (hd >= start && hd < new Date(start.getTime() + 18 * 7 * 86400000) && hd.getDay() === c.day) {
      total -= (c.to - c.from + 1);
    }
  }
  return total;
}

// --- Bookmarklet capture -------------------------------------------------
// Standalone: serialized into a javascript: bookmarklet, runs on the
// Chaoyang 缺曠紀錄查詢 page in the user's own logged-in session.
// No external references allowed inside this function.
function captureAttendance(pwaUrl) {
  var text = (document.body && document.body.innerText) || '';
  var lines = text.split(/\n+/).map(function (s) { return s.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  var courses = [], cur = null;
  var headerRe = /\(\d+\)\s*(.+?)\s*[—\-–]\s*.+?老師/;
  var detailRe = /(\d{4}-\d{2}-\d{2}).*?(曠課|病假|事假|公假|喪假|產假|生理假|其他假)\D*(\d+)\s*$/;
  var subtotalRe = /小計\D*(\d+)\s*$/;
  function flush() {
    if (!cur) return;
    if (cur.totalAbsent == null) cur.totalAbsent = cur.leave + cur.absent;
    courses.push(cur); cur = null;
  }
  lines.forEach(function (line) {
    var h = line.match(headerRe);
    if (h) { flush(); cur = { name: h[1].trim(), totalAbsent: null, leave: 0, absent: 0 }; return; }
    if (!cur) return;
    var s = line.match(subtotalRe);
    if (s) { cur.totalAbsent = parseInt(s[1], 10); return; }
    var d = line.match(detailRe);
    if (d) {
      var n = parseInt(d[3], 10);
      if (d[2] === '曠課') cur.absent += n; else cur.leave += n;
    }
  });
  flush();
  if (!courses.length) { alert('抓不到缺曠資料：請先登入朝陽學生專區，進「缺曠紀錄查詢」頁再點書籤。'); return; }
  var payload = { courses: courses, capturedAt: new Date().toISOString() };
  var json = JSON.stringify(payload);
  var summary = courses.map(function (c) { return c.name + ' 已缺 ' + c.totalAbsent + ' 節'; }).join('\n');
  if (pwaUrl && confirm('抓到 ' + courses.length + ' 門課：\n' + summary + '\n\n按「確定」回課表匯入；按「取消」複製資料手動貼上。')) {
    location.href = pwaUrl + '#import-attendance=' + encodeURIComponent(json);
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(json).then(function () {
      alert('已複製缺曠資料，回到課表「貼上匯入」即可。');
    }, function () { prompt('複製以下資料，回到課表貼上匯入：', json); });
  } else {
    prompt('複製以下資料，回到課表貼上匯入：', json);
  }
}


// Standalone bookmarklet: runs on Chaoyang personal timetable page.
function captureTimetable(pwaUrl) {
  var dayMap = {'一':1,'二':2,'三':3,'四':4,'五':5};
  var found = [], seen = {};
  function add(name, day, from, to, room, teacher) {
    name = String(name||'').replace(/\s+/g,' ').trim();
    if (!name || name.length < 2 || name.length > 40) return;
    if (/課表|星期|節次|學期|學年|教室|教師|老師|課程名稱|時間/.test(name) && name.length < 8) return;
    day=+day; from=+from; to=+to;
    if (!(day>=1&&day<=5&&from>=1&&to>=from&&to<=10)) return;
    var key=[name,day,from,to].join('|'); if (seen[key]) return; seen[key]=1;
    found.push({day:day,from:from,to:to,name:name,room:String(room||'').trim().slice(0,20),teacher:String(teacher||'').replace(/老師$/,'').trim().slice(0,20),elective:false});
  }
  // Strategy A: table grid. Header row maps columns to weekdays; row label = period.
  var tables = document.querySelectorAll('table');
  tables.forEach(function(tb){
    var rows = tb.querySelectorAll('tr'); if (rows.length < 3) return;
    var colDay = {};
    rows.forEach(function(tr){
      var cells = tr.querySelectorAll('th,td');
      cells.forEach(function(td,i){
        var m = td.innerText && td.innerText.match(/星期([一二三四五])|週([一二三四五])/);
        if (m) colDay[i] = dayMap[m[1]||m[2]];
      });
    });
    if (Object.keys(colDay).length < 3) return;
    rows.forEach(function(tr){
      var cells = tr.querySelectorAll('th,td'); if (!cells.length) return;
      var pm = (cells[0].innerText||'').match(/(?:第\s*)?(\d{1,2})\s*(?:節)?/);
      if (!pm) return; var period = +pm[1]; if (period<1||period>10) return;
      cells.forEach(function(td,i){
        var day = colDay[i]; if (!day) return;
        var txt = (td.innerText||'').trim(); if (!txt) return;
        var lines = txt.split(/\n+/).map(function(x){return x.trim();}).filter(Boolean);
        if (!lines.length) return;
        var room='', teacher='';
        lines.slice(1).forEach(function(l){
          if (/^[A-Za-z][A-Za-z0-9]{0,3}-?\d{2,4}$/.test(l) || /教室|樓/.test(l)) room=l;
          else if (l.length<=10) teacher=l;
        });
        add(lines[0], day, period, period, room, teacher);
      });
    });
  });
  // Strategy B: list rows containing 星期X 第A-B節 / A-B
  if (!found.length) {
    var text=(document.body&&document.body.innerText)||'';
    text.split(/\n+/).forEach(function(line){
      var m=line.match(/星期([一二三四五])\D*?(\d{1,2})\s*[-~～]\s*(\d{1,2})\s*節?/);
      if(!m) return;
      var rest=line.replace(m[0],' ').replace(/\(\d+\)/g,' ').trim();
      var parts=rest.split(/\s{2,}|\t|\|/).map(function(x){return x.trim();}).filter(Boolean);
      if(parts.length) add(parts[0], dayMap[m[1]], m[2], m[3], parts[1]||'', parts[2]||'');
    });
  }
  // Merge consecutive same course/day cells into spans.
  found.sort(function(a,b){return a.day-b.day||a.from-b.from;});
  var merged=[];
  found.forEach(function(c){
    var last=merged[merged.length-1];
    if(last&&last.name===c.name&&last.day===c.day&&c.from===last.to+1){last.to=c.to; if(!last.room)last.room=c.room; if(!last.teacher)last.teacher=c.teacher;}
    else merged.push(c);
  });
  if(!merged.length){alert('抓不到課表：請先登入朝陽學生專區，進「個人課表／課表查詢」頁，確認畫面上有課程再點書籤。');return;}
  var payload={courses:merged,capturedAt:new Date().toISOString()};
  var json=JSON.stringify(payload);
  var summary=merged.map(function(c){return '週'+'一二三四五'[c.day-1]+' 第'+c.from+'-'+c.to+'節 '+c.name;}).join('\n');
  if(pwaUrl&&confirm('抓到 '+merged.length+' 門課：\n'+summary+'\n\n按「確定」回課表💦預覽儲存；「取消」複製資料手動貼上。')){
    location.href=pwaUrl+'#import-timetable='+encodeURIComponent(json);
  } else if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(json).then(function(){alert('已複製課表資料，回到課表💦貼上匯入即可。');},function(){prompt('複製以下資料：',json);});
  } else prompt('複製以下資料：',json);
}
function timetableBookmarkletCode() {
  return 'javascript:' + encodeURIComponent('(' + captureTimetable.toString() + ')(' + JSON.stringify(pwaBaseUrl()) + ')');
}
function applyTimetableImport(payload) {
  if (!payload || !Array.isArray(payload.courses) || !payload.courses.length) throw new Error('format');
  const clean = payload.courses.filter(c => c && typeof c.name === 'string' && c.name.trim() && c.name.length <= 40 &&
    c.day >= 1 && c.day <= 5 && c.from >= 1 && c.to >= c.from && c.to <= 10)
    .map(c => ({ day:+c.day, from:+c.from, to:+c.to, name:c.name.trim(), room:String(c.room||'').slice(0,20), teacher:String(c.teacher||'').slice(0,20), elective:!!c.elective }));
  if (!clean.length) throw new Error('format');
  const sem = currentSemester(new Date());
  const list = clean.map(c => '週' + '一二三四五'[c.day-1] + ' 第' + c.from + '-' + c.to + '節 ' + c.name + (c.room ? ' · ' + c.room : '')).join('\n');
  if (!confirm('預覽抓到的 ' + clean.length + ' 門課（存入第' + sem + '學期，取代該學期現有課程）：\n\n' + list + '\n\n確定儲存？')) {
    $('tt-msg').textContent = '已取消，未儲存。'; return;
  }
  data.semesters[sem] = clean; save(); viewSem = sem; renderAll();
  $('tt-msg').textContent = '✅ 已儲存 ' + clean.length + ' 門課到第' + sem + '學期。教室/老師若有誤，可在編輯課程修正。';
}

function pwaBaseUrl() {
  return location.href.split('#')[0].split('?')[0];
}
function bookmarkletCode() {
  return 'javascript:' + encodeURIComponent('(' + captureAttendance.toString() + ')(' + JSON.stringify(pwaBaseUrl()) + ')');
}

function applyAttendanceImport(payload) {
  if (!payload || !Array.isArray(payload.courses) || !payload.courses.length) throw new Error('format');
  const sem = currentSemester(new Date());
  const known = new Set([...courses('1'), ...courses('2')].map(c => c.name.replace(/\s/g, '')));
  const breakdown = {}, unmatched = [];
  let applied = 0;
  for (const c of payload.courses) {
    const name = String(c.name || '').trim();
    const total = Number(c.totalAbsent);
    if (!name || name.length > 40 || !Number.isFinite(total) || total < 0 || total > 200) continue;
    attendance[name] = Math.round(total);
    breakdown[name] = {
      leave: Math.max(0, Math.round(Number(c.leave) || 0)),
      absent: Math.max(0, Math.round(Number(c.absent) || 0))
    };
    applied++;
    if (!known.has(name.replace(/\s/g, ''))) unmatched.push(name);
  }
  if (!applied) throw new Error('format');
  attendanceMeta = { capturedAt: payload.capturedAt || new Date().toISOString(), breakdown };
  saveAtt();
  const when = new Date(attendanceMeta.capturedAt).toLocaleString('zh-TW');
  $('att-msg').textContent = '✅ 已匯入 ' + applied + ' 門課缺曠（抓取時間 ' + when + '），已自動計算還能缺幾節。' +
    (unmatched.length ? '未對應到課表的課程：' + unmatched.join('、') + '（數字已存，課名一致時會顯示）' : '');
  renderAttendance();
  void sem;
}

function checkHashImport() {
  const mt = location.hash.match(/#import-timetable=(.+)$/);
  if (mt) {
    try { applyTimetableImport(JSON.parse(decodeURIComponent(mt[1]))); }
    catch (e) { $('tt-msg').textContent = '課表匯入失敗：資料格式不正確，請重新抓一次或用貼上匯入。'; }
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  const m = location.hash.match(/#import-attendance=(.+)$/);
  if (!m) return;
  try {
    applyAttendanceImport(JSON.parse(decodeURIComponent(m[1])));
  } catch (e) {
    $('att-msg').textContent = '匯入失敗：資料格式不正確，請重新抓一次或用貼上匯入。';
  }
  history.replaceState(null, '', location.pathname + location.search);
}

function renderAttendance() {
  const sem = currentSemester(new Date());
  if (!courses(sem).length) { $('attendance').innerHTML = '<p class="muted">先建立課表後，這裡會依課程計算還能缺幾節。</p>'; return; }
  $('attendance').innerHTML = courses(sem).map(c => {
    const total = totalPeriods(c, sem);
    const limit = Math.floor((total - 1) / 3);
    const absent = attendance[c.name] || 0;
    const remain = limit - absent;
    const cls = remain < 0 ? 'bad' : remain <= 3 ? 'warn-t' : 'ok';
    const label = remain < 0 ? '已達 1/3！' : remain === 0 ? '再缺就達 1/3' : '還能缺 ' + remain + ' 節';
    const bd = attendanceMeta && attendanceMeta.breakdown && attendanceMeta.breakdown[c.name];
    const bdText = bd ? '（請假 ' + bd.leave + ' · 曠課 ' + bd.absent + '）' : '';
    return '<div class="att-row"><div><strong>' + c.name + '</strong><div class="muted">已缺 ' + absent + ' 節' + bdText + ' / 總節數 ' + total + ' · 上限 ' + limit + '</div>' +
      '<div class="' + cls + '">' + label + '</div></div>' +
      '<label class="muted">已缺 <input type="number" min="0" inputmode="numeric" data-att="' + c.name + '" value="' + absent + '"></label></div>';
  }).join('');
  document.querySelectorAll('[data-att]').forEach(inp => {
    inp.addEventListener('change', () => {
      attendance[inp.dataset.att] = Math.max(0, parseInt(inp.value || '0', 10));
      if (attendanceMeta && attendanceMeta.breakdown) delete attendanceMeta.breakdown[inp.dataset.att];
      saveAtt(); renderAttendance();
    });
  });
}

function renderEdit() {
  const sem = viewSem === 'cal' ? currentSemester(new Date()) : viewSem;
  $('edit-list').innerHTML = courses(sem).map((c, i) =>
    '<div class="edit-row"><span>' + DAY_NAMES[c.day] + ' 第' + c.from + '-' + c.to + '節 ' + c.name +
    (c.room ? ' · ' + c.room : '') + '</span><span>' +
    '<button data-edit="' + i + '">編輯</button> <button data-del="' + i + '">刪除</button></span></div>').join('') ||
    '<p class="muted">尚無課程</p>';
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (confirm('刪除這門課？')) { courses(sem).splice(+b.dataset.del, 1); save(); renderAll(); }
  });
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editCourse(sem, +b.dataset.edit));
}

function editCourse(sem, idx) {
  const c = idx >= 0 ? courses(sem)[idx] : { day: 1, from: 1, to: 1, name: '', room: '', teacher: '', elective: false };
  const name = prompt('課程名稱', c.name); if (name === null) return;
  const day = parseInt(prompt('星期（1=週一 … 5=週五）', c.day), 10);
  const from = parseInt(prompt('起始節次（1-10）', c.from), 10);
  const to = parseInt(prompt('結束節次（1-10）', c.to), 10);
  const room = prompt('教室', c.room || ''); if (room === null) return;
  const teacher = prompt('老師', c.teacher || ''); if (teacher === null) return;
  if (!name || !(day >= 1 && day <= 5) || !(from >= 1 && to >= from && to <= 10)) { alert('輸入不正確，未儲存'); return; }
  const updated = { day, from, to, name, room, teacher, elective: !!c.elective };
  if (idx >= 0) courses(sem)[idx] = updated; else courses(sem).push(updated);
  save(); renderAll();
}

function renderAll() {
  const now = new Date();
  if (!viewSem) viewSem = currentSemester(now);
  $('empty-state').hidden = (courses('1').length + courses('2').length) > 0;
  renderHero(now); renderShuttle(now); renderTimetable(now); renderAttendance(); renderEdit();
}

function bind() {
  const code = bookmarkletCode();
  $('bookmarklet').href = code;
  $('bookmarklet-code').value = code;
  $('bookmarklet').onclick = (e) => {
    e.preventDefault();
    $('att-msg').textContent = '這顆按鈕要存成書籤，在朝陽缺曠紀錄頁點它才會抓。在這裡點不會有作用。';
  };
  $('copy-bookmarklet').onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      $('att-msg').textContent = '已複製書籤程式碼：新增一個書籤，把網址貼上取代即可。';
    } catch (e) {
      $('bookmarklet-code').select();
      $('att-msg').textContent = '複製失敗，請長按下方程式碼手動複製。';
    }
  };
  const ttCode = timetableBookmarkletCode();
  $('bookmarklet-tt').href = ttCode;
  $('bookmarklet-tt-code').value = ttCode;
  $('bookmarklet-tt').onclick = (e) => { e.preventDefault(); $('tt-msg').textContent = '這顆按鈕要存成書籤，在朝陽個人課表頁點它才會抓。'; };
  $('copy-bookmarklet-tt').onclick = async () => {
    try { await navigator.clipboard.writeText(ttCode); $('tt-msg').textContent = '已複製抓課表書籤程式碼。'; }
    catch (e) { $('bookmarklet-tt-code').select(); $('tt-msg').textContent = '複製失敗，請長按程式碼手動複製。'; }
  };
  $('paste-import-tt').onclick = () => {
    try {
      let raw = $('paste-timetable').value.trim(); if (!raw) throw new Error('empty');
      if (!raw.startsWith('{')) raw = decodeURIComponent(raw);
      applyTimetableImport(JSON.parse(raw)); $('paste-timetable').value = '';
    } catch (e) { $('tt-msg').textContent = '貼上匯入失敗：請確認貼的是書籤複製的完整資料。'; }
  };
  $('paste-import').onclick = () => {
    try {
      let raw = $('paste-attendance').value.trim();
      if (!raw) throw new Error('empty');
      if (!raw.startsWith('{')) raw = decodeURIComponent(raw);
      applyAttendanceImport(JSON.parse(raw));
      $('paste-attendance').value = '';
    } catch (e) {
      $('att-msg').textContent = '貼上匯入失敗：請確認貼的是書籤複製的完整資料。';
    }
  };
  if (attendanceMeta && attendanceMeta.capturedAt) {
    $('att-msg').textContent = '上次抓取：' + new Date(attendanceMeta.capturedAt).toLocaleString('zh-TW');
  }
  $('refresh').onclick = renderAll;
  $('tab-next').onclick = () => { shuttleView = 'next'; renderAll(); };
  $('tab-sched').onclick = () => { shuttleView = 'sched'; renderAll(); };
  $('sched-weekday').onclick = () => { schedType = 'weekday'; renderAll(); };
  $('sched-holiday').onclick = () => { schedType = 'holiday'; renderAll(); };
  $('sem-1').onclick = () => { viewSem = '1'; renderAll(); };
  $('sem-2').onclick = () => { viewSem = '2'; renderAll(); };
  $('tab-cal').onclick = () => { viewSem = 'cal'; renderAll(); };
  $('cal-date').onchange = () => renderCalendar(new Date());
  $('edit-toggle').onclick = () => {
    const body = $('edit-body');
    body.hidden = !body.hidden;
    $('edit-toggle').firstChild.textContent = '編輯課程（';
    $('edit-toggle').lastChild.textContent = '）' + (body.hidden ? '展開 ▾' : '收合 ▴');
  };
  $('add-course').onclick = () => editCourse(viewSem === 'cal' ? currentSemester(new Date()) : viewSem, -1);
  $('export').onclick = () => {
    const blob = new Blob([JSON.stringify({ data, attendance, attendanceMeta }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '課表💦備份.json';
    a.click();
    URL.revokeObjectURL(a.href);
    $('backup-msg').textContent = '已匯出備份';
  };
  $('import').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.data && parsed.data.semesters) { data = parsed.data; attendance = parsed.attendance || {}; attendanceMeta = parsed.attendanceMeta || null; }
      else if (parsed.semesters) { data = parsed; }
      else throw new Error('format');
      save(); saveAtt(); viewSem = null; renderAll();
      $('backup-msg').textContent = '匯入成功';
    } catch (err) { $('backup-msg').textContent = '匯入失敗：檔案格式不正確'; }
  };
  $('reset').onclick = async () => {
    if (!confirm('還原成預設課表？你的編輯會消失（建議先匯出備份）')) return;
    localStorage.removeItem(LS_KEY);
    const res = await fetch('default-data.json');
    data = await res.json(); save(); viewSem = null; renderAll();
  };
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
}

loadData().then(() => {
  bind(); renderAll(); checkHashImport();
  window.addEventListener('hashchange', checkHashImport);
  setInterval(renderAll, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });
});
