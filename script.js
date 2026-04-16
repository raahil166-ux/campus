const state = { user: null, assignments: [], events: [], role: 'student', registeredEvents: new Set(), timetable: [], announcements: [] };

let API_BASE = '';
if (window.location.protocol === 'file:') {
  API_BASE = 'http://localhost:3000';
} else if (window.location.port !== '3000' && window.location.port !== '') {
  API_BASE = `${window.location.protocol}//${window.location.hostname}:3000`;
}

// -- Socket IO setup --
const socket = (typeof io !== 'undefined') ? io(API_BASE || window.location.origin) : null;

if (socket) {
  socket.on('dataUpdated', () => {
    if (state.user) {
      refreshDashboard();
      showToast('Data synced in real-time.', 'info');
    }
  });
}

// -- Toast Notification System --
function showToast(msg, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return alert(msg);
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerText = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'fadeOut 0.3s ease-out forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// -- DOM Helpers --
function showSection(id) {
  document.querySelectorAll('main section').forEach((sec) => sec.classList.add('hidden'));
  const target = document.getElementById(id);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('.tab-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.target === id));
}

function setLoginState(loggedIn) {
  const isAdmin = loggedIn && state.role === 'admin';
  document.getElementById('logoutBtn').classList.toggle('hidden', !loggedIn);
  document.getElementById('mainNav').classList.toggle('hidden', !loggedIn);
  document.getElementById('bottomNav').classList.toggle('hidden', !loggedIn);
  document.getElementById('loginSection').classList.toggle('hidden', loggedIn);

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    if (btn.dataset.target === 'admin') {
      btn.style.display = isAdmin ? 'inline-flex' : 'none';
    }
  });

  if (loggedIn && !isAdmin) {
    const adminSection = document.getElementById('admin');
    if (adminSection) adminSection.classList.add('hidden');
  }

  showSection(loggedIn ? 'dashboard' : 'landingSection');
}

async function fetchData(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : API_BASE + endpoint;
  const fetchConfig = { ...options, cache: 'no-store' };
  const res = await fetch(url, fetchConfig);
  if (!res.ok) {
    const msg = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(msg.message || 'API error');
  }
  return res.json();
}

// -- Render Functions --
function renderTodaySchedule(schedule) {
  const list = document.getElementById('todaySchedule');
  const todayList = document.getElementById('todayEvents');
  if (list) list.innerHTML = '';
  if (todayList) todayList.innerHTML = '';

  const now = new Date();
  const dayName = now.toLocaleDateString('en-US', { weekday: 'long' }).substring(0,3);

  const todays = schedule.filter((item) => item.day.startsWith(dayName));

  todays.forEach((item) => {
    if (todayList) {
      const li = document.createElement('li');
      li.innerHTML = `🟦 ${item.subject} ${item.time}`;
      todayList.appendChild(li);
    }
    const liDash = document.createElement('li');
    liDash.classList.add('announcement-item');
    liDash.innerHTML = `<a href="#" class="announcement-link"><strong>${item.time}</strong> - ${item.subject} (${item.faculty})</a>`;
    liDash.addEventListener('click', (evt) => {
      evt.preventDefault();
      document.querySelector('.bottom-btn[data-target="timetable"]')?.click();
      window.scrollTo({top: 0, behavior: 'smooth'});
    });
    list.appendChild(liDash);
  });

  if (!todays.length) {
    if (todayList) todayList.innerHTML = '<li>No classes today.</li>';
    if (list) list.innerHTML = '<li>No classes today.</li>';
  }

  const nextClassCountdown = document.getElementById('nextClassCountdown');
  if (nextClassCountdown) {
    if (todays.length) {
      const future = todays
        .map((item) => {
          const [start] = item.time.split('-');
          const [h, m] = start.split(':').map(Number);
          const classDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
          return { ...item, classDate };
        })
        .filter((item) => item.classDate > now)
        .sort((a, b) => a.classDate - b.classDate);

      if (future.length) {
        const next = future[0];
        const diff = next.classDate - now;
        const minutes = Math.floor(diff / 60000);
        nextClassCountdown.textContent = `${next.subject} starts in ${minutes} min`;
      } else {
        nextClassCountdown.textContent = 'No more classes today';
      }
    } else {
      nextClassCountdown.textContent = 'No classes today';
    }
  }
}

function renderAnnouncements(items) {
  const list = document.getElementById('dashboardAnnouncements');
  if (!list) return;
  list.innerHTML = '';
  items.forEach((a) => {
    const li = document.createElement('li');
    li.classList.add('announcement-item');
    li.innerHTML = `<a href="#" class="announcement-link"><strong>${a.title}</strong> — ${a.notes}</a>`;
    li.addEventListener('click', (evt) => {
      evt.preventDefault();
      showAnnouncementDetails(a);
    });
    list.appendChild(li);
  });
}

function showAnnouncementDetails(a) {
  document.getElementById('announcementTitle').textContent = a.title;
  document.getElementById('announcementTime').textContent = a.time || '🕒 2 hours ago';
  document.getElementById('announcementBody').textContent = a.details || a.notes;
  const att = document.getElementById('announcementAttachment');
  if (att) {
    att.href = a.attachmentUrl || '#';
    att.textContent = a.attachmentText || 'View Notice';
  }
  showSection('announcementDetails');
}

function renderDeadlines(assignments) {
  const list = document.getElementById('deadlinesList');
  if (!list) return;
  list.innerHTML = '';
  assignments.filter((a) => !a.submitted).slice(0, 4).forEach((assign) => {
    const due = new Date(assign.dueDate);
    const isLate = due < new Date();
    const li = document.createElement('li');
    li.innerHTML = `${assign.title} - ${assign.dueDate}${isLate ? ' <strong style="color:#de4a4a">(Late warning)</strong>' : ''}`;
    list.appendChild(li);
  });
}

function setAttendance(percentage) {
  const bar = document.getElementById('attendanceBar');
  if (bar) {
    bar.style.setProperty('--fill', `${percentage}%`);
    bar.style.setProperty('width', `${percentage}%`);
  }
  const t = document.getElementById('attendanceText');
  if (t) t.textContent = `${percentage}% present`;
}

function renderAssignmentsTable(assignments) {
  const tbody = document.getElementById('assignmentsTable');
  if (!tbody) return;
  tbody.innerHTML = '';
  assignments.forEach((a) => {
    const due = new Date(a.dueDate);
    const late = due < new Date() && !a.submitted;

    const tr = document.createElement('tr');
    tr.dataset.assignmentId = a.id;
    tr.classList.toggle('late', late);
    const status = a.submitted ? '<span class="status-tag complete">🟢 Completed</span>' : late ? '<span class="status-tag pending">🔴 Pending</span>' : '<span class="status-tag progress">🟡 In Progress</span>';
    tr.innerHTML = `<td>${a.subject}</td><td>${a.title}</td><td>${a.dueDate}</td><td>${status}</td><td><button class='primary-btn upload-btn' data-id='${a.id}'>Upload</button></td>`;

    tr.addEventListener('click', (evt) => {
      populateAssignmentDetails(a);
      showSection('assignmentDetails');
    });

    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('.upload-btn').forEach((btn) => {
    btn.addEventListener('click', async (evt) => {
      evt.stopPropagation();
      const id = Number(btn.dataset.id);
      const a = assignments.find(x => x.id === id);
      if (a) {
        populateAssignmentDetails(a);
        showSection('assignmentDetails');
      }
    });
  });
}

function populateAssignmentDetails(assign) {
  document.getElementById('detailTitle').textContent = assign.title;
  document.getElementById('detailDue').textContent = assign.dueDate;
  document.getElementById('detailFaculty').textContent = assign.faculty || 'TBD';
  document.getElementById('detailDescription').textContent = assign.description || 'No description available.';
  
  const att = document.getElementById('detailAttachment');
  if (att) {
    att.href = assign.attachmentUrl || '#';
    att.textContent = assign.attachmentName || 'Download PDF';
  }

  const statusEl = document.getElementById('detailStatus');
  if (statusEl) {
    if (assign.submitted) {
      statusEl.textContent = '🟢 Submitted';
      statusEl.className = 'status-tag complete';
    } else if (new Date(assign.dueDate) < new Date()) {
      statusEl.textContent = '🔴 Not Submitted';
      statusEl.className = 'status-tag pending';
    } else {
      statusEl.textContent = '🟡 In Progress';
      statusEl.className = 'status-tag progress';
    }
  }

  const submitBtn = document.getElementById('submitAssignmentBtn');
  if (submitBtn) {
    submitBtn.onclick = async () => {
      const fileInput = document.getElementById('submissionFile');
      if (!fileInput.files.length) return showToast('Select a file or take a photo first.', 'warning');
      try {
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        if (state.user) {
          formData.append('userId', state.user.id);
          formData.append('userName', state.user.name);
        }
        
        await fetchData(`/api/assignments/${assign.id}/submit`, { 
          method: 'POST',
          body: formData
        });
        showToast('Submission saved successfully!', 'success');
        await refreshDashboard();
        showSection('assignments');
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  }
}

function renderTimetable(table) {
  const grid = document.getElementById('timetableGrid');
  if (!grid) return;
  grid.innerHTML = '';
  
  const dailyBtn = document.getElementById('toggleDaily');
  const isDaily = dailyBtn && dailyBtn.classList.contains('active');
  const now = new Date();
  const dayNameStr = now.toLocaleDateString('en-US', { weekday: 'long' });
  const todayName = dayNameStr.substring(0,3);
  
  const filteredTable = isDaily 
    ? table.filter(item => item.day && (item.day.startsWith(todayName) || item.day === dayNameStr))
    : table;

  filteredTable.forEach((item) => {
    const block = document.createElement('div');
    block.className = 'timetable-segment';
    block.innerHTML = `<div class='timetable-subject' style='background:${item.color}'>${item.subject}</div><small>${item.day} • ${item.time}</small><br>${item.faculty}`;
    grid.appendChild(block);
  });
  
  if (filteredTable.length === 0) {
    grid.innerHTML = `<p style="grid-column: 1 / -1; text-align: center; color: #64748b; padding: 2rem;">No classes scheduled${isDaily ? ' for today' : ''}.</p>`;
  }
}

function renderAnnouncementsList(all) {
  const el = document.getElementById('allAnnouncements');
  if (!el) return;
  el.innerHTML = '';
  all.forEach((a) => {
    const li = document.createElement('li');
    li.classList.add('announcement-item');
    li.innerHTML = `<a href="#" class="announcement-link"><strong>${a.title}</strong> (${a.type})<br>${a.notes}</a>`;
    li.addEventListener('click', (evt) => {
      evt.preventDefault();
      showAnnouncementDetails(a);
    });
    el.appendChild(li);
  });
}

function renderEvents(events) {
  const container = document.getElementById('eventsList');
  if (!container) return;
  container.innerHTML = '';
  events.forEach((e) => {
    const card = document.createElement('article');
    card.className = 'card events-card';
    
    const isRegistered = state.registeredEvents.has(e.id);
    const btnClass = isRegistered ? 'secondary-btn' : 'primary-btn';
    const btnText = isRegistered ? 'Registered ✅' : 'Register Now';
    const btnDisabled = isRegistered ? 'disabled style="opacity:0.7; cursor:default;"' : '';

    card.innerHTML = `<h3>${e.title}</h3><p>${e.date} • ${e.location}</p><p>👥 ${e.registered} Registered</p><p>🔥 Only ${e.remainingSeats} Seats Left</p><button class='${btnClass}' data-id='${e.id}' ${btnDisabled}>${btnText}</button>`;
    container.appendChild(card);

    const btn = card.querySelector('button');
    if (!isRegistered) {
      btn.addEventListener('click', async () => {
        try {
          // Add to local state immediately before fetching
          state.registeredEvents.add(e.id);
          await fetchData(`/api/events/${e.id}/register`, { method: 'POST' });
          showToast('Registered for event successfully!', 'success');
          await refreshDashboard();
        } catch (err) {
          state.registeredEvents.delete(e.id);
          showToast(err.message, 'error');
        }
      });
    }
  });
}

function renderProfile(profile) {
  const nameEl = document.getElementById('profileName');
  if (nameEl) nameEl.textContent = `Name: ${profile.name}`;
  
  const emailEl = document.getElementById('profileEmail');
  if (emailEl) emailEl.textContent = `Email: ${profile.email}`;
  
  document.getElementById('profileRole')?.remove();
  const pRole = document.createElement('p');
  pRole.id = 'profileRole';
  pRole.textContent = `Role: ${state.role.charAt(0).toUpperCase() + state.role.slice(1)}`;
  if (nameEl && nameEl.parentNode) {
    nameEl.parentNode.insertBefore(pRole, nameEl.nextSibling);
  }

  const att = document.getElementById('profileAttendance');
  if (att) att.textContent = `${profile.attendance}% attendance`;
  
  const gpaEl = document.getElementById('profileGpa');
  if (gpaEl) gpaEl.textContent = profile.gpa;
  
  const bar = document.getElementById('profileAttendanceBar');
  if (bar) bar.style.width = `${profile.attendance}%`;
  
  const gpabar = document.getElementById('gpaBar');
  if (gpabar) gpabar.style.width = `${(profile.gpa / 4.0) * 100}%`;
}

// -- Main Refresh Flow --
async function refreshDashboard() {
  try {
    const [schedule, announcements, assignments, timetable, attendance, events, profile, metrics, submissions] = await Promise.all([
      fetchData('/api/schedule'),
      fetchData('/api/announcements'),
      fetchData('/api/assignments'),
      fetchData('/api/timetable'),
      fetchData('/api/attendance'),
      fetchData('/api/events'),
      fetchData('/api/profile'),
      fetchData('/api/metrics'),
      state.role === 'admin' ? fetchData('/api/submissions') : Promise.resolve([])
    ]);

    state.assignments = assignments;
    state.events = events;
    state.announcements = announcements;
    state.timetable = timetable;
    
    // Update admin dashboard if applicable
    if (state.role === 'admin' && submissions) {
      const tableBody = document.getElementById('adminSubmissionsTable');
      if (tableBody) {
        tableBody.innerHTML = '';
        submissions.forEach(sub => {
          const dateStr = new Date(sub.submitted_at).toLocaleString();
          tableBody.innerHTML += `<tr>
            <td>${sub.user_name}</td>
            <td>${sub.assignment_title}</td>
            <td>${dateStr}</td>
            <td><a href="${sub.file_url}" target="_blank" class="secondary-btn" style="padding: 0.3rem 0.6rem;">Download</a></td>
          </tr>`;
        });
        if (submissions.length === 0) tableBody.innerHTML = '<tr><td colspan="4">No student submissions yet.</td></tr>';
      }
    }

    const adminStud = document.getElementById('adminStudents');
    if (adminStud) adminStud.textContent = metrics.totalStudents;
    const adminAssi = document.getElementById('adminAssignments');
    if (adminAssi) adminAssi.textContent = metrics.activeAssignments;

    renderTodaySchedule(schedule);
    renderAnnouncements(announcements.slice(0, 3));
    renderDeadlines(assignments);
    
    const dashAssignmentsList = document.getElementById('dashboardAssignmentsList');
    if (dashAssignmentsList) {
      dashAssignmentsList.innerHTML = '';
      const pending = assignments.filter(a => !a.submitted).slice(0, 5);
      pending.forEach(task => {
        const li = document.createElement('li');
        li.classList.add('announcement-item');
        li.innerHTML = `<a href="#" class="announcement-link"><strong>${task.subject}</strong>: ${task.title} (Due: ${task.dueDate})</a>`;
        li.addEventListener('click', (evt) => {
          evt.preventDefault();
          populateAssignmentDetails(task);
          showSection('assignmentDetails');
        });
        dashAssignmentsList.appendChild(li);
      });
      if (pending.length === 0) {
        dashAssignmentsList.innerHTML = '<li>No active assignments.</li>';
      }
    }

    setAttendance(attendance.percent);
    renderAssignmentsTable(assignments);
    renderTimetable(timetable);
    
    const activeFilterBtn = document.querySelector('.filter-controls .filter-btn.active');
    const activeFilter = activeFilterBtn ? activeFilterBtn.dataset.filter : 'all';
    const filteredAnnouncements = activeFilter === 'all' 
      ? announcements 
      : announcements.filter(a => a.type === activeFilter);
    renderAnnouncementsList(filteredAnnouncements);
    
    renderEvents(events);
    renderProfile(profile);

    const populateList = (listElement, filterType, emptyMsg) => {
      if (!listElement) return;
      listElement.innerHTML = '';
      const filtered = announcements.filter(a => a.type === filterType);
      if (filtered.length > 0) {
        filtered.forEach(a => {
          const li = document.createElement('li');
          li.classList.add('announcement-item');
          li.innerHTML = `<a href="#" class="announcement-link"><strong>${a.title}</strong> — ${a.notes}</a>`;
          li.addEventListener('click', (evt) => {
            evt.preventDefault();
            showAnnouncementDetails(a);
          });
          listElement.appendChild(li);
        });
      } else {
        listElement.innerHTML = `<li>${emptyMsg}</li>`;
      }
    };

    populateList(document.getElementById('eventAnnouncementsList'), 'events', 'No recent event announcements.');
    populateList(document.getElementById('assignmentAnnouncementsList'), 'assignments', 'No recent assignment announcements.');
    populateList(document.getElementById('academicAnnouncementsList'), 'academic', 'No recent academic announcements.');
    populateList(document.getElementById('urgentAnnouncementsList'), 'urgent', 'No urgent alerts right now.');

    const quickAtt = document.getElementById('quickAttendance');
    if (quickAtt) quickAtt.textContent = `${attendance.percent}%`;
    const pendingCount = assignments.filter((a) => !a.submitted).length;
    const quickTasks = document.getElementById('quickTasks');
    if (quickTasks) quickTasks.textContent = `${pendingCount} Pending`;
    const notifBadge = document.getElementById('notifBadge');
    if (notifBadge) notifBadge.textContent = announcements.length;

    // Notification system items
    const notificationItems = [];
    const soonDue = assignments.filter((a) => {
      const deadline = new Date(a.dueDate);
      const diff = deadline - new Date();
      return diff > 0 && diff < 2 * 60 * 60 * 1000 && !a.submitted;
    });

    if (soonDue.length) {
      notificationItems.push(`Assignment due in 2 hours: ${soonDue[0].title}`);
    }
    notificationItems.push(`New announcement posted: ${announcements[0]?.title || 'No new announcements'}`);
    const closingEvent = events.find((e) => e.remainingSeats && e.remainingSeats <= 5);
    if (closingEvent) {
      notificationItems.push(`Event registration closing soon: ${closingEvent.title}`);
    }

    const notifList = document.getElementById('notifList');
    if (notifList) {
      notifList.innerHTML = '';
      notificationItems.forEach((note) => {
        const li = document.createElement('li');
        li.textContent = note;
        notifList.appendChild(li);
      });
    }

    const urgentTasks = assignments.filter((a) => !a.submitted && new Date(a.dueDate) <= new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
    const urgentList = document.getElementById('urgentTasksList');
    if (urgentList) {
      urgentList.innerHTML = '';
      urgentTasks.forEach((task) => {
        const li = document.createElement('li');
        li.classList.add('announcement-item');
        const due = new Date(task.dueDate);
        const isTomorrow = (due - new Date()) <= 24 * 60 * 60 * 1000;
        
        li.innerHTML = `<a href="#" class="announcement-link"><strong>${isTomorrow ? '🔴' : '🟡'} ${task.title}</strong> – Due ${task.dueDate}</a>`;
        li.addEventListener('click', (evt) => {
          evt.preventDefault();
          populateAssignmentDetails(task);
          showSection('assignmentDetails');
        });
        
        urgentList.appendChild(li);
      });
      if (urgentTasks.length === 0) {
        urgentList.innerHTML = '<li>No urgent tasks.</li>';
      }
    }

    const recommendedText = document.getElementById('recommendedText');
    const recommendedCard = document.querySelector('.recommended-card');
    if (recommendedText && recommendedCard) {
      const recomEvent = events.find((e) => e.remainingSeats && e.remainingSeats > 0 && !state.registeredEvents.has(e.id));
      if (recomEvent) {
        recommendedCard.style.display = 'block';
        recommendedCard.style.cursor = 'pointer';
        recommendedText.innerHTML = `<strong>${recomEvent.title}</strong> – Only ${recomEvent.remainingSeats} seats left!`;
        recommendedCard.onclick = () => {
           document.querySelector('.bottom-btn[data-target="events"]')?.click();
           window.scrollTo({top: 0, behavior: 'smooth'});
        };
      } else {
        recommendedCard.style.display = 'none';
      }
    }
  } catch (err) {
    console.error(err);
  }
}

// -- Form Validation & Auth --
function showLoginForm() {
  document.getElementById('loginForm')?.classList.remove('hidden');
  document.getElementById('registerForm')?.classList.add('hidden');
  const msgL = document.getElementById('loginMessage');
  const msgR = document.getElementById('registerMessage');
  if (msgL) msgL.textContent = '';
  if (msgR) msgR.textContent = '';
}

function showRegisterForm() {
  document.getElementById('loginForm')?.classList.add('hidden');
  document.getElementById('registerForm')?.classList.remove('hidden');
  const msgL = document.getElementById('loginMessage');
  const msgR = document.getElementById('registerMessage');
  if (msgL) msgL.textContent = '';
  if (msgR) msgR.textContent = '';
}

async function loginHandler(e) {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const roleEl = document.querySelector('input[name="role"]:checked');
  const role = roleEl ? roleEl.value : 'student';
  const msg = document.getElementById('loginMessage');
  msg.textContent = '';

  try {
    const user = await fetchData('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, role })
    });
    state.user = user;
    state.role = role;
    setLoginState(true);
    showToast('Logged in successfully', 'success');
    await refreshDashboard();
  } catch (error) {
    msg.textContent = error.message;
    showToast(error.message, 'error');
  }
}

async function registerHandler(e) {
  e.preventDefault();
  const name = document.getElementById('registerName').value.trim();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const roleEl = document.querySelector('input[name="registerRole"]:checked');
  const role = roleEl ? roleEl.value : 'student';
  const msg = document.getElementById('registerMessage');
  msg.textContent = '';

  if (!name || !email || !password) {
    msg.textContent = 'Please fill in all fields.';
    return;
  }

  try {
    const user = await fetchData('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, role })
    });
    state.user = user;
    state.role = role;
    setLoginState(true);
    showToast('Registered successfully', 'success');
    await refreshDashboard();
  } catch (error) {
    msg.textContent = error.message;
    showToast(error.message, 'error');
  }
}

// -- Initialization --
function setUpNav() {
  document.querySelectorAll('.tab-btn, .bottom-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.bottom-btn').forEach((b) => b.classList.remove('active'));
      if (btn.classList.contains('bottom-btn')) {
        btn.classList.add('active');
      }
      showSection(btn.dataset.target);
      const targetEl = document.getElementById(btn.dataset.target);
      if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth' });
    });
  });
}

function setUpNotifications() {
  const bell = document.getElementById('bellIcon');
  const dropdown = document.getElementById('notifDropdown');
  if (!bell || !dropdown) return;
  bell.addEventListener('click', () => {
    dropdown.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!bell.contains(e.target) && !dropdown.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  });
}

function setUpAdminPanel() {
  const postBtn = document.getElementById('postAnnouncementBtn');
  const createBtn = document.getElementById('createAssignmentBtn');

  postBtn?.addEventListener('click', async () => {
    const title = document.getElementById('adminAnnouncementTitle').value.trim();
    const type = document.getElementById('adminAnnouncementType').value;
    const body = document.getElementById('adminAnnouncementBody').value.trim();
    if (!title || !body) return showToast('Title and description are required.', 'error');
    try {
      await fetchData('/api/announcements', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, notes: body, type: type, time: new Date().toLocaleTimeString('en-US', {hour: '2-digit', minute:'2-digit'}), details: body, attachmentUrl: '#', attachmentText: 'View Notice' })
      });
      showToast('Announcement posted successfully.', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });

  createBtn?.addEventListener('click', async () => {
    const subject = document.getElementById('adminAssignSubject').value.trim();
    const deadline = document.getElementById('adminAssignDeadline').value;
    if (!subject || !deadline) return showToast('Subject and deadline are required.', 'error');
    try {
      await fetchData('/api/assignments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, title: `${subject} assignment`, dueDate: deadline, submitted: false, faculty: state.user?.name || 'Admin', description: 'System assigned task.', attachmentName: 'Item.pdf', attachmentUrl: '#' })
      });
      showToast('Assignment created successfully.', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });

  const evtBtn = document.getElementById('createEventBtn');
  const timeBtn = document.getElementById('createTimetableBtn');

  evtBtn?.addEventListener('click', async () => {
    const title = document.getElementById('adminEventTitle').value.trim();
    const date = document.getElementById('adminEventDate').value;
    const location = document.getElementById('adminEventLocation').value.trim();
    const capacity = Number(document.getElementById('adminEventCapacity').value);
    const description = document.getElementById('adminEventDescription').value.trim();
    
    if (!title || !date || !location || !capacity) return showToast('Please fill all event fields', 'error');
    try {
      await fetchData('/api/events', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ title, date, location, capacity, description }) });
      showToast('Event created successfully.', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });

  timeBtn?.addEventListener('click', async () => {
    const subject = document.getElementById('adminTimeSubject').value.trim();
    const faculty = document.getElementById('adminTimeFaculty').value.trim();
    const day = document.getElementById('adminTimeDay').value;
    const time = document.getElementById('adminTimeSlot').value.trim();

    if (!subject || !faculty || !time) return showToast('Please fill all timetable fields', 'error');
    try {
      await fetchData('/api/timetable', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ subject, faculty, day, time }) });
      showToast('Class added to schedule.', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });
}

function setUpThemeToggle() {
  const btn = document.getElementById('darkModeToggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    document.body.classList.toggle('dark-mode');
    btn.textContent = document.body.classList.contains('dark-mode') ? '☀️' : '🌙';
  });
}

function setUpLogout() {
  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    state.user = null;
    document.getElementById('loginForm')?.reset();
    document.getElementById('registerForm')?.reset();
    setLoginState(false);
    showLoginForm();
    showToast('Logged out successfully', 'info');
  });
}

function setUpTimetableToggle() {
  document.getElementById('toggleWeekly')?.addEventListener('click', () => {
    document.getElementById('toggleWeekly').classList.add('active');
    document.getElementById('toggleDaily').classList.remove('active');
    if (state.timetable) renderTimetable(state.timetable);
  });
  document.getElementById('toggleDaily')?.addEventListener('click', () => {
    document.getElementById('toggleDaily').classList.add('active');
    document.getElementById('toggleWeekly').classList.remove('active');
    if (state.timetable) renderTimetable(state.timetable);
  });
}

function setUpBackButtons() {
  document.getElementById('backToAssignments')?.addEventListener('click', () => showSection('assignments'));
  document.getElementById('backFromTimetable')?.addEventListener('click', () => showSection('dashboard'));
  document.getElementById('backFromAnnouncement')?.addEventListener('click', () => showSection('announcements'));
  document.getElementById('backFromEvents')?.addEventListener('click', () => showSection('dashboard'));
}

function setUpAnnouncementFilters() {
  const filterBtns = document.querySelectorAll('.filter-controls .filter-btn');
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      const filter = btn.dataset.filter;
      const filteredAnnouncements = filter === 'all' 
        ? state.announcements 
        : state.announcements.filter(a => a.type === filter);
        
      renderAnnouncementsList(filteredAnnouncements);
    });
  });
}

document.querySelector('.logo')?.addEventListener('click', (e) => {
  e.preventDefault();
  if (state.user) {
    document.querySelector('.bottom-btn[data-target="dashboard"]')?.click();
  } else {
    showSection('landingSection');
  }
});

document.getElementById('loginForm')?.addEventListener('submit', loginHandler);
document.getElementById('registerForm')?.addEventListener('submit', registerHandler);
document.getElementById('registerLink')?.addEventListener('click', (e) => { e.preventDefault(); showRegisterForm(); });
document.getElementById('backToLoginLink')?.addEventListener('click', (e) => { e.preventDefault(); showLoginForm(); });
document.getElementById('getStartedBtn')?.addEventListener('click', () => { showSection('loginSection'); showLoginForm(); });

setUpNav();
setUpThemeToggle();
setUpLogout();
setUpNotifications();
setUpAdminPanel();
setUpTimetableToggle();
setUpBackButtons();
setUpAnnouncementFilters();

setLoginState(false);
showLoginForm();
