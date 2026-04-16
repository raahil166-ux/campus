require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const fs = require('fs');

if (!fs.existsSync('./uploads')) {
  fs.mkdirSync('./uploads');
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads/');
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
  }
});
const upload = multer({ storage: storage });

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static('.'));
app.use('/uploads', express.static('uploads'));

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/campusflow';

const pool = new Pool({
  connectionString,
  ssl: connectionString.includes('dpg-') || connectionString.startsWith('postgresql://') ? { rejectUnauthorized: false } : false
});

// Setup socket io connections setup
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const broadcastUpdate = () => {
  io.emit('dataUpdated'); // Notify all clients to refresh their dashboard
};

// --- DATA INITIALIZATION ---
async function createTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student');
    CREATE TABLE IF NOT EXISTS schedule (id SERIAL PRIMARY KEY, subject TEXT, faculty TEXT, time TEXT, day TEXT);
    CREATE TABLE IF NOT EXISTS assignments (id SERIAL PRIMARY KEY, subject TEXT, title TEXT, dueDate DATE, submitted BOOLEAN DEFAULT false, faculty TEXT, description TEXT, attachmentName TEXT, attachmentUrl TEXT);
    CREATE TABLE IF NOT EXISTS announcements (id SERIAL PRIMARY KEY, title TEXT, notes TEXT, type TEXT, time TEXT, details TEXT, attachmentUrl TEXT, attachmentText TEXT);
    CREATE TABLE IF NOT EXISTS timetable (id SERIAL PRIMARY KEY, day TEXT, time TEXT, subject TEXT, faculty TEXT, color TEXT);
    CREATE TABLE IF NOT EXISTS attendance (id SERIAL PRIMARY KEY, percent INTEGER);
    CREATE TABLE IF NOT EXISTS profile (id SERIAL PRIMARY KEY, name TEXT, email TEXT, attendance INTEGER, gpa NUMERIC);
    CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, title TEXT, date DATE, location TEXT, registered INTEGER, capacity INTEGER, remainingSeats INTEGER, description TEXT);
    CREATE TABLE IF NOT EXISTS submissions (id SERIAL PRIMARY KEY, assignment_id INTEGER, user_id INTEGER, user_name TEXT, file_url TEXT, submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
  `);
}

async function seedTable(table, insertsFn) {
  const result = await pool.query(`SELECT COUNT(*) FROM ${table}`);
  if (parseInt(result.rows[0].count, 10) === 0) await insertsFn();
}

async function seedData() {
  await seedTable('users', async () => {
    await pool.query(`INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)`, ['Student User', 'student@university.edu', '123456', 'student']);
    await pool.query(`INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)`, ['Admin User', 'admin@university.edu', 'admin123', 'admin']);
  });

  await seedTable('schedule', async () => {
    const rows = [['Mathematics', 'Dr. Kumar', '09:00-10:00', 'Monday'], ['Physics', 'Prof. Iyer', '10:15-11:15', 'Monday'], ['Software Engineering', 'Ms. Sharma', '11:30-12:30', 'Monday']];
    for (const row of rows) await pool.query(`INSERT INTO schedule (subject, faculty, time, day) VALUES ($1, $2, $3, $4)`, row);
  });

  await seedTable('assignments', async () => {
    const rows = [
      ['Marketing', 'Marketing Case Study', '2026-04-05', false, 'Mr. X', 'Analyze market trends.', 'CaseStudy.pdf', '#'],
      ['Mathematics', 'Integration exercises', '2026-04-06', false, 'Dr. Kumar', 'Solve integrals.', 'Integration.pdf', '#'],
      ['Physics', 'Lab report', '2026-04-08', false, 'Prof. Iyer', 'Complete pendulum motion experiment report.', 'LabReport.pdf', '#']
    ];
    for (const row of rows) await pool.query(`INSERT INTO assignments (subject, title, dueDate, submitted, faculty, description, attachmentName, attachmentUrl) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, row);
  });

  await seedTable('announcements', async () => {
    const rows = [['Lecture canceled', 'No class on Friday.', 'academic', 'Today', 'Maintenance.', '#', 'View Notice'], ['Club fair', 'Today 4 pm.', 'events', 'Today', 'Join us.', '#', 'View Details']];
    for (const row of rows) await pool.query(`INSERT INTO announcements (title, notes, type, time, details, attachmentUrl, attachmentText) VALUES ($1,$2,$3,$4,$5,$6,$7)`, row);
  });

  await seedTable('timetable', async () => {
    const rows = [['Mon', '09:00-10:00', 'Math', 'Dr. Kumar', '#4e73df'], ['Tue', '09:00-10:00', 'Database', 'Mr. Rao', '#36b9cc']];
    for (const row of rows) await pool.query(`INSERT INTO timetable (day, time, subject, faculty, color) VALUES ($1,$2,$3,$4,$5)`, row);
  });

  await seedTable('attendance', async () => pool.query(`INSERT INTO attendance (percent) VALUES (92)`));
  
  await seedTable('profile', async () => pool.query(`INSERT INTO profile (name, email, attendance, gpa) VALUES ($1,$2,$3,$4)`, ['Student User', 'student@university.edu', 92, 3.8]));

  await seedTable('events', async () => {
    const rows = [['Tech Fest 2026', '2026-04-10', 'Main Hall', 45, 50, 5, 'Annual tech fest.'], ['AI Workshop', '2026-04-15', 'Lab 3', 28, 40, 12, 'Deep learning.']];
    for (const row of rows) await pool.query(`INSERT INTO events (title, date, location, registered, capacity, remainingSeats, description) VALUES ($1,$2,$3,$4,$5,$6,$7)`, row);
  });
}

async function init() {
  try {
    await createTables();
    await seedData();
    console.log('Database initialized and seeded.');
  } catch (error) {
    console.error('Database init failed:', error.message);
  }
}

// --- API ENDPOINTS ---

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const { rows } = await pool.query('SELECT id, name, email, role FROM users WHERE email=$1 AND password=$2', [email, password]);
    if (!rows.length) return res.status(401).json({ message: 'Invalid credentials' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    const result = await pool.query(`INSERT INTO users (name, email, password, role) VALUES ($1,$2,$3,$4) RETURNING id, name, email, role`, [name, email, password, role || 'student']);
    broadcastUpdate();
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.message.includes('unique')) return res.status(400).json({ message: 'Email already registered' });
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

app.get('/api/schedule', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM schedule ORDER BY id');
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/assignments', async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT id, subject, title, duedate AS "dueDate", submitted, faculty, description, attachmentname AS "attachmentName", attachmenturl AS "attachmentUrl" FROM assignments ORDER BY duedate`);
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.post('/api/assignments', async (req, res) => {
  try {
    const { subject, title, dueDate, submitted, faculty, description, attachmentName, attachmentUrl } = req.body;
    const result = await pool.query(
      `INSERT INTO assignments (subject, title, duedate, submitted, faculty, description, attachmentname, attachmenturl) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [subject, title, dueDate, submitted || false, faculty || 'Staff', description || '', attachmentName || 'Attachment.pdf', attachmentUrl || '#']
    );
    broadcastUpdate();
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.post('/api/assignments/:id/submit', upload.single('file'), async (req, res) => {
  try {
    const userId = req.body.userId;
    const userName = req.body.userName;
    const fileUrl = req.file ? '/uploads/' + req.file.filename : null;
    
    if (userId && fileUrl) {
      await pool.query('INSERT INTO submissions (assignment_id, user_id, user_name, file_url) VALUES ($1, $2, $3, $4)', [Number(req.params.id), userId, userName, fileUrl]);
    }

    const { rows } = await pool.query('UPDATE assignments SET submitted = true WHERE id = $1 RETURNING *', [Number(req.params.id)]);
    if (!rows.length) return res.status(404).json({ message: 'Assignment not found' });
    broadcastUpdate();
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/submissions', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.id, s.user_name, s.file_url, s.submitted_at, a.title AS assignment_title 
      FROM submissions s 
      JOIN assignments a ON s.assignment_id = a.id 
      ORDER BY s.submitted_at DESC
    `);
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/timetable', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM timetable ORDER BY id');
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.post('/api/timetable', async (req, res) => {
  try {
    const { subject, faculty, day, time, color } = req.body;
    const result = await pool.query(`INSERT INTO timetable (day, time, subject, faculty, color) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [day, time, subject, faculty, color || '#4e73df']);
    broadcastUpdate();
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/attendance', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM attendance LIMIT 1');
    res.json(rows[0] || { percent: 0 });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/profile', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM profile LIMIT 1');
    res.json(rows[0] || {});
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/announcements', async (req, res) => {
  try {
    const { type } = req.query;
    const aliasQuery = 'SELECT id, title, notes, type, time, details, attachmenturl AS "attachmentUrl", attachmenttext AS "attachmentText" FROM announcements';
    const { rows } = (!type || type === 'all') 
      ? await pool.query(aliasQuery + ' ORDER BY id DESC')
      : await pool.query(aliasQuery + ' WHERE type = $1 ORDER BY id DESC', [type]);
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.post('/api/announcements', async (req, res) => {
  try {
    const { title, notes, type, time, details, attachmentUrl, attachmentText } = req.body;
    const result = await pool.query(
      `INSERT INTO announcements (title, notes, type, time, details, attachmenturl, attachmenttext) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [title, notes, type || 'academic', time || 'just now', details || notes, attachmentUrl || '#', attachmentText || 'View Notice']
    );
    broadcastUpdate();
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/events', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, title, date, location, registered, capacity, remainingseats AS "remainingSeats", description FROM events ORDER BY date');
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

app.post('/api/events', async (req, res) => {
  try {
    const { title, date, location, capacity, description } = req.body;
    const remainingSeats = Number(capacity);
    const result = await pool.query(
      `INSERT INTO events (title, date, location, registered, capacity, remainingseats, description) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [title, date, location, 0, capacity, remainingSeats, description]
    );
    broadcastUpdate();
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});


app.post('/api/events/:id/register', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: eventRows } = await client.query('SELECT * FROM events WHERE id = $1 FOR UPDATE', [Number(req.params.id)]);
    if (!eventRows.length) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'Event not found' }); }
    if (eventRows[0].remainingseats <= 0) { await client.query('ROLLBACK'); return res.status(400).json({ message: 'No seats left' }); }
    
    const { rows } = await client.query('UPDATE events SET remainingseats = remainingseats - 1, registered = registered + 1 WHERE id = $1 RETURNING *', [Number(req.params.id)]);
    await client.query('COMMIT');
    broadcastUpdate();
    res.json(rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
});

app.get('/api/metrics', async (req, res) => {
  try {
    const totalStudents = await pool.query('SELECT COUNT(*) FROM users');
    const activeAssignments = await pool.query('SELECT COUNT(*) FROM assignments WHERE submitted = false');
    res.json({
      totalStudents: parseInt(totalStudents.rows[0].count, 10),
      activeAssignments: parseInt(activeAssignments.rows[0].count, 10)
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`CampusFlow backend with Socket.io running at http://localhost:${PORT}`);
  init();
});
