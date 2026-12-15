const express = require('express');
const Database = require('better-sqlite3');

const session = require('express-session');
const bcrypt = require('bcryptjs');

const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();

// DB_FILE and PORT can be changed (for testing, or by the hosting website).
// Default: spotgo.db on port 3000.
const DB_FILE = process.env.DB_FILE || 'spotgo.db';
const PORT = process.env.PORT || 3000;

// On a new server there is no database yet, so we create it with the sample data
// by running setup-db.js once. (On the laptop the database already exists, so this is skipped.)
if (!fs.existsSync(DB_FILE)) {
  console.log('No database found. Creating it with setup-db.js...');
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'setup-db.js')], {
    stdio: 'inherit',
    env: Object.assign({}, process.env, { DB_FILE: DB_FILE })
  });
}

const db = new Database(DB_FILE);

// ---------- Updating an old database (migration) ----------
// New tables are created with "IF NOT EXISTS" and new columns are added only if
// they are missing, so the existing data is NOT deleted.
db.exec(`
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id INTEGER NOT NULL,
    reporter_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (review_id) REFERENCES reviews(id),
    FOREIGN KEY (reporter_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    workspace_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, workspace_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    title_ar TEXT,
    description TEXT,
    event_date TEXT NOT NULL,
    start_hour INTEGER NOT NULL,
    duration_hours INTEGER NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    capacity INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
  );

  CREATE TABLE IF NOT EXISTS event_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS addons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    name_ar TEXT,
    price REAL NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    message_ar TEXT,
    link TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS booking_addons (
    booking_id INTEGER NOT NULL,
    addon_id INTEGER NOT NULL,
    price REAL NOT NULL,
    FOREIGN KEY (booking_id) REFERENCES bookings(id),
    FOREIGN KEY (addon_id) REFERENCES addons(id)
  );
`);

function addColumnIfMissing(table, column, type) {
  const columns = db.prepare('PRAGMA table_info(' + table + ')').all();
  const exists = columns.some(function (c) {
    return c.name === column;
  });
  if (!exists) {
    db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + type);
  }
}

addColumnIfMissing('workspaces', 'name_ar', 'TEXT');
addColumnIfMissing('workspaces', 'address_ar', 'TEXT');
addColumnIfMissing('workspaces', 'description_ar', 'TEXT');
addColumnIfMissing('workspaces', 'views', 'INTEGER DEFAULT 0');
addColumnIfMissing('reviews', 'comment_ar', 'TEXT');
addColumnIfMissing('events', 'description_ar', 'TEXT');
addColumnIfMissing('events', 'category', "TEXT DEFAULT 'Other'");

// "Interested" in one event, and "follow" a whole category (to get notified about new events)
db.exec(`
  CREATE TABLE IF NOT EXISTS event_interests (
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS category_follows (
    user_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, category),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);
addColumnIfMissing('bookings', 'refund_percent', 'INTEGER');
addColumnIfMissing('bookings', 'refund_amount', 'REAL');
addColumnIfMissing('bookings', 'refund_status', "TEXT DEFAULT 'none'");
addColumnIfMissing('bookings', 'cancelled_at', 'TEXT');

// Arabic names of the sample data (workspaces, areas, room types, event categories)
const arabicData = require('./arabic-data');

// ---------- Room photos, social media, payment methods, and cancellation rules ----------
addColumnIfMissing('rooms', 'image', 'TEXT');
addColumnIfMissing('workspaces', 'instagram', 'TEXT');
addColumnIfMissing('workspaces', 'facebook', 'TEXT');
addColumnIfMissing('workspaces', 'tiktok', 'TEXT');
addColumnIfMissing('workspaces', 'website', 'TEXT');
addColumnIfMissing('workspaces', 'whatsapp', 'TEXT');
// The payment methods a workspace accepts, as a list like "cash,instapay,vodafone_cash"
addColumnIfMissing('workspaces', 'payment_methods', "TEXT DEFAULT 'cash,instapay,vodafone_cash'");
addColumnIfMissing('workspaces', 'instapay_address', 'TEXT');
addColumnIfMissing('workspaces', 'vodafone_number', 'TEXT');
addColumnIfMissing('workspaces', 'bank_account', 'TEXT');
addColumnIfMissing('bookings', 'payment_method', "TEXT DEFAULT 'instapay'");
// 1 = this customer cancelled too often, so the admin made online payment in advance required
addColumnIfMissing('users', 'must_prepay', 'INTEGER DEFAULT 0');

db.exec(`
  CREATE TABLE IF NOT EXISTS search_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    query TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS user_warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (sender_id) REFERENCES users(id)
  );
`);

// ---------- Photo gallery, "New" badge, review reminders ----------
addColumnIfMissing('workspaces', 'approved_at', 'TEXT');          // when the admin approved it ("New" badge)
addColumnIfMissing('bookings', 'review_reminded', 'INTEGER DEFAULT 0');
db.exec(`
  CREATE TABLE IF NOT EXISTS workspace_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    path TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
  );
`);
const GALLERY_LIMIT = 8;

// The rating of a place = the average of its reviews (places without reviews keep their sample rating)
db.prepare(`
  UPDATE workspaces
  SET rating = (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE reviews.workspace_id = workspaces.id)
  WHERE EXISTS (SELECT 1 FROM reviews WHERE reviews.workspace_id = workspaces.id)
`).run();

// The 5 payment methods. "online" ones are paid before the visit and need a payment proof;
// the others are paid at the workspace on arrival.
const PAYMENT_METHODS = {
  cash: { online: false },
  card_on_site: { online: false },
  instapay: { online: true },
  vodafone_cash: { online: true },
  bank_transfer: { online: true }
};
// A customer with this many cancellations in 30 days is reported to the owner and the admin
const CANCEL_LIMIT = 3;

function isOnlineMethod(method) {
  return !PAYMENT_METHODS[method] || PAYMENT_METHODS[method].online;
}

function methodsOf(workspace) {
  return String(workspace.payment_methods || 'cash,instapay,vodafone_cash').split(',').filter(function (m) {
    return PAYMENT_METHODS[m];
  });
}

// Sample data for the demo workspaces only.
// Room photos: free photos from Unsplash (public/images/photos, sources in credits.json), one
// different photo for every room, chosen by its type. Managers can upload their own photos instead.
const PHOTO_POOLS = {
  'Private Room': { name: 'private', count: 8 },
  'Meeting Room': { name: 'meeting', count: 11 },
  'Shared Space': { name: 'shared', count: 22 },
  'Co-working Desk': { name: 'desk', count: 7 },
  'Quiet Desk Area': { name: 'quiet', count: 8 },
  'Workshop Room': { name: 'workshop', count: 6 }
};
const sampleRooms = db.prepare(`
  SELECT rooms.id, rooms.type, rooms.image, workspaces.name AS ws_name
  FROM rooms JOIN workspaces ON rooms.workspace_id = workspaces.id
  ORDER BY rooms.id
`).all();
const usedPerType = {};
for (let i = 0; i < sampleRooms.length; i++) {
  const r = sampleRooms[i];
  const pool = PHOTO_POOLS[r.type];
  if (!pool || !arabicData.workspacesAr[r.ws_name]) continue;          // demo workspaces only
  usedPerType[r.type] = (usedPerType[r.type] || 0) + 1;
  // Only rooms with no photo, or with an old sample photo (never a photo a manager uploaded)
  const oldSample = !r.image || (r.image.startsWith('images/') && !r.image.startsWith('images/photos/'));
  if (oldSample) {
    const n = ((usedPerType[r.type] - 1) % pool.count) + 1;
    db.prepare('UPDATE rooms SET image = ? WHERE id = ?').run('images/photos/' + pool.name + '-' + n + '.jpg', r.id);
  }
}

// Gallery: 2 more photos of every demo workspace (added once; the owner may delete them later).
// They come from the photos NOT used by any room, so no photo appears in two places.
addColumnIfMissing('workspaces', 'demo_gallery_done', 'INTEGER DEFAULT 0');
const usedPhotos = new Set(db.prepare('SELECT image FROM rooms WHERE image IS NOT NULL').all().map(function (r) { return r.image; }));
const sparePhotos = [];
for (const type of ['Shared Space', 'Meeting Room', 'Quiet Desk Area', 'Co-working Desk', 'Workshop Room', 'Private Room']) {
  for (let n = 1; n <= PHOTO_POOLS[type].count; n++) {
    const p = 'images/photos/' + PHOTO_POOLS[type].name + '-' + n + '.jpg';
    if (!usedPhotos.has(p)) sparePhotos.push(p);
  }
}
const galleryTodo = db.prepare('SELECT id, name FROM workspaces WHERE demo_gallery_done = 0 ORDER BY id').all();
let spareIndex = 0;
for (let i = 0; i < galleryTodo.length; i++) {
  const w = galleryTodo[i];
  if (arabicData.workspacesAr[w.name]) {
    for (let k = 0; k < 2 && spareIndex < sparePhotos.length; k++) {
      db.prepare('INSERT INTO workspace_photos (workspace_id, path) VALUES (?, ?)').run(w.id, sparePhotos[spareIndex++]);
    }
  }
  db.prepare('UPDATE workspaces SET demo_gallery_done = 1 WHERE id = ?').run(w.id);
}
const sampleSocial = db.prepare(`
  SELECT id, name, phone FROM workspaces
  WHERE instagram IS NULL AND facebook IS NULL AND whatsapp IS NULL AND instapay_address IS NULL
`).all();
for (let i = 0; i < sampleSocial.length; i++) {
  const w = sampleSocial[i];
  if (!arabicData.workspacesAr[w.name]) continue;     // only the demo workspaces
  // Clearly fictional demo handles (they do not belong to any real business)
  const slug = 'spotgo_demo_' + w.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const methods = ['cash,instapay,vodafone_cash', 'cash,card_on_site,instapay,vodafone_cash,bank_transfer', 'cash,instapay,bank_transfer'][w.id % 3];
  db.prepare(`
    UPDATE workspaces SET instagram = ?, facebook = ?, tiktok = ?, whatsapp = ?, payment_methods = ?,
      instapay_address = ?, vodafone_number = ?, bank_account = ?
    WHERE id = ?
  `).run('https://www.instagram.com/' + slug, 'https://www.facebook.com/' + slug,
    w.id % 2 === 0 ? 'https://www.tiktok.com/@' + slug : null, w.phone, methods,
    slug.replace('spotgo_demo_', '') + '@instapay', w.phone,
    methods.includes('bank_transfer') ? 'Demo Bank - Account 1000' + String(w.id).padStart(4, '0') : null, w.id);
}

// Fill the Arabic text of the sample workspaces and reviews (only where it is empty)
const oldWorkspaces = db.prepare('SELECT id, name, area, address FROM workspaces WHERE name_ar IS NULL').all();
for (let i = 0; i < oldWorkspaces.length; i++) {
  const w = oldWorkspaces[i];
  const ar = arabicData.workspacesAr[w.name];
  if (ar) {
    db.prepare('UPDATE workspaces SET name_ar = ?, description_ar = ?, address_ar = ? WHERE id = ?')
      .run(ar.name, ar.description, arabicData.addressAr(w.address, w.area), w.id);
  }
}
const oldReviews = db.prepare('SELECT id, comment FROM reviews WHERE comment_ar IS NULL').all();
for (let i = 0; i < oldReviews.length; i++) {
  const ar = arabicData.reviewsAr[oldReviews[i].comment];
  if (ar) {
    db.prepare('UPDATE reviews SET comment_ar = ? WHERE id = ?').run(ar, oldReviews[i].id);
  }
}

app.use(express.json());

// Online, the site runs behind the hosting website's HTTPS proxy
app.set('trust proxy', 1);

// The cookie session is only used for the visitor counter (it is shared by all tabs).
// The secret comes from the hosting settings online (SESSION_SECRET).
app.use(session({
  secret: process.env.SESSION_SECRET || 'spotgo-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' }
}));

// ---------- Login tokens (one login per browser tab) ----------
// When someone logs in, the server makes a long random token and saves it here.
// The page keeps it in sessionStorage, which is different for every tab, and sends it
// in the "X-Auth-Token" header. So one tab can be the student and another the manager.
db.exec(`
  CREATE TABLE IF NOT EXISTS auth_tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

function createToken(userId) {
  // 32 random bytes = 64 hex letters: impossible to guess
  const token = require('crypto').randomBytes(32).toString('hex');
  db.prepare('INSERT INTO auth_tokens (token, user_id) VALUES (?, ?)').run(token, userId);
  return token;
}

// Runs before every request: finds the user of the token (if any) and puts it in req.user.
// The token can also come in the address (?token=...) for links that open in a new tab,
// like the payment-proof image.
app.use(function (req, res, next) {
  const token = req.get('X-Auth-Token') || req.query.token;
  req.user = null;

  if (token) {
    const row = db.prepare(`
      SELECT users.id, users.full_name, users.role, users.is_blocked
      FROM auth_tokens
      JOIN users ON auth_tokens.user_id = users.id
      WHERE auth_tokens.token = ?
    `).get(token);

    // A blocked user is treated as logged out
    if (row && row.is_blocked !== 1) {
      req.user = { id: row.id, name: row.full_name, role: row.role };
    }
  }

  next();
});

if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

const upload = multer({
  storage: multer.diskStorage({
    destination: 'uploads/',
    filename: function (req, file, cb) {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, 'proof-' + req.params.id + '-' + Date.now() + ext);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    const allowed = ['image/jpeg', 'image/png'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// Room and workspace photos are public (everyone sees them), so they are saved inside public/room-photos.
// (Payment proofs are private and stay in the uploads folder.)
const ROOM_PHOTO_DIR = path.join('public', 'room-photos');
if (!fs.existsSync(ROOM_PHOTO_DIR)) {
  fs.mkdirSync(ROOM_PHOTO_DIR, { recursive: true });
}
// prefix: "room", "ws" (main photo), or "gallery"
function photoUpload(prefix) {
  return multer({
    storage: multer.diskStorage({
      destination: ROOM_PHOTO_DIR,
      filename: function (req, file, cb) {
        const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
        cb(null, prefix + '-' + req.params.id + '-' + Date.now() + ext);
      }
    }),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: function (req, file, cb) {
      cb(null, ['image/jpeg', 'image/png'].includes(file.mimetype));
    }
  });
}
const roomPhotoUpload = photoUpload('room');
const workspacePhotoUpload = photoUpload('ws');
const galleryPhotoUpload = photoUpload('gallery');

// Deletes an uploaded photo file (the sample photos in images/ are never deleted)
function deleteUploadedPhoto(photoPath) {
  if (photoPath && photoPath.startsWith('room-photos/')) {
    fs.unlink(path.join('public', photoPath), function () {});
  }
}

app.use(express.static('public'));

// ---------- Helpers for dates and times ----------
function dateText(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function todayText() {
  return dateText(new Date());
}

function formatHour(hour) {
  let h = hour % 12;
  if (h === 0) {
    h = 12;
  }
  return h + ':00';
}

// Creates the 8 daily time slots (10:00 to 6:00) for a room, for a number of days.
// A slot that already exists is skipped, so this is safe to run twice.
function addSlotsForDays(roomId, firstDate, days) {
  const exists = db.prepare('SELECT id FROM slots WHERE room_id = ? AND slot_date = ? AND start_hour = ?');
  const insert = db.prepare(
    'INSERT INTO slots (room_id, slot_date, start_hour, time_label, is_booked) VALUES (?, ?, ?, ?, 0)'
  );

  for (let day = 0; day < days; day++) {
    const date = new Date(firstDate + 'T00:00:00');
    date.setDate(date.getDate() + day);
    const slotDate = dateText(date);

    for (let hour = 10; hour < 18; hour++) {
      if (!exists.get(roomId, slotDate, hour)) {
        insert.run(roomId, slotDate, hour, formatHour(hour) + ' - ' + formatHour(hour + 1));
      }
    }
  }
}

// Recalculates a workspace's rating from its reviews (null if no reviews are left)
function updateRating(workspaceId) {
  const avg = db
    .prepare('SELECT ROUND(AVG(rating), 1) AS a FROM reviews WHERE workspace_id = ?')
    .get(workspaceId).a;

  db.prepare('UPDATE workspaces SET rating = ? WHERE id = ?').run(avg, workspaceId);
}

// Saves a notification for a user (in English and Arabic). The user sees it under the bell.
function notify(userId, message, messageAr, link) {
  db.prepare('INSERT INTO notifications (user_id, message, message_ar, link) VALUES (?, ?, ?, ?)')
    .run(userId, message, messageAr, link);
}

// True if a slot belongs to a booking that is still pending or confirmed
function slotHasActiveBooking(slotId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS n
    FROM booking_slots
    JOIN bookings ON booking_slots.booking_id = bookings.id
    WHERE booking_slots.slot_id = ? AND bookings.status IN ('pending', 'confirmed')
  `).get(slotId);

  return row.n > 0;
}

function slotStart(slotDate, startHour) {
  return new Date(slotDate + 'T' + String(startHour).padStart(2, '0') + ':00:00');
}

function getBookingTimes(bookingId) {
  const rows = db.prepare(`
    SELECT slots.slot_date, slots.time_label
    FROM booking_slots
    JOIN slots ON booking_slots.slot_id = slots.id
    WHERE booking_slots.booking_id = ?
    ORDER BY slots.slot_date, slots.start_hour
  `).all(bookingId);

  return rows.map(function (t) {
    return t.slot_date + ' · ' + t.time_label;
  });
}

// A booking is "past" when its LAST time slot has already ended
function isBookingPast(bookingId) {
  const last = db.prepare(`
    SELECT slots.slot_date, slots.start_hour
    FROM booking_slots
    JOIN slots ON booking_slots.slot_id = slots.id
    WHERE booking_slots.booking_id = ?
    ORDER BY slots.slot_date DESC, slots.start_hour DESC
    LIMIT 1
  `).get(bookingId);

  if (!last) return false;

  const endTime = slotStart(last.slot_date, last.start_hour + 1);
  return endTime < new Date();
}

// ---------- Workspaces ----------
app.get('/api/workspaces', function (req, res) {
  const workspaces = db.prepare(`
    SELECT workspaces.*, MIN(rooms.price_per_hour) AS min_price,
           GROUP_CONCAT(rooms.type || ':' || rooms.price_per_hour, '|') AS rooms_info
    FROM workspaces
    LEFT JOIN rooms ON rooms.workspace_id = workspaces.id
    WHERE workspaces.is_approved = 1
    GROUP BY workspaces.id
  `).all();
  res.json(workspaces);
});

app.get('/api/workspaces/:id', function (req, res) {
  const workspace = db
    .prepare('SELECT * FROM workspaces WHERE id = ? AND is_approved = 1')
    .get(req.params.id);

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  // Visitor counter: count each visitor once per session (refreshing does not count again)
  if (!req.session.viewed) {
    req.session.viewed = [];
  }
  if (!req.session.viewed.includes(workspace.id)) {
    req.session.viewed.push(workspace.id);
    db.prepare('UPDATE workspaces SET views = views + 1 WHERE id = ?').run(workspace.id);
    workspace.views = workspace.views + 1;
  }

  // The gallery: extra photos of the place
  workspace.photos = db.prepare('SELECT id, path FROM workspace_photos WHERE workspace_id = ? ORDER BY id').all(workspace.id);
  res.json(workspace);
});

app.get('/api/workspaces/:id/rooms', function (req, res) {
  const rooms = db
    .prepare('SELECT * FROM rooms WHERE workspace_id = ?')
    .all(req.params.id);

  res.json(rooms);
});

// The open days of a room, each with how many time slots are still free.
// A slot is free if nobody booked it AND its time has not passed yet.
// Example: [{ date: "2026-11-14", free: 6 }, { date: "2026-11-15", free: 0 }]
app.get('/api/rooms/:id/dates', function (req, res) {
  const slots = db
    .prepare('SELECT slot_date, start_hour, is_booked FROM slots WHERE room_id = ? AND slot_date >= ? ORDER BY slot_date, start_hour')
    .all(req.params.id, todayText());

  const now = new Date();
  const days = [];

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];

    // A new date starts a new day in the list
    if (days.length === 0 || days[days.length - 1].date !== s.slot_date) {
      days.push({ date: s.slot_date, free: 0 });
    }

    if (s.is_booked === 0 && slotStart(s.slot_date, s.start_hour) > now) {
      days[days.length - 1].free++;
    }
  }

  res.json(days);
});

app.get('/api/rooms/:id/slots', function (req, res) {
  const date = req.query.date || todayText();

  const slots = db
    .prepare('SELECT * FROM slots WHERE room_id = ? AND slot_date = ? ORDER BY start_hour')
    .all(req.params.id, date);

  const now = new Date();

  for (let i = 0; i < slots.length; i++) {
    slots[i].is_past = slotStart(slots[i].slot_date, slots[i].start_hour) <= now ? 1 : 0;
  }

  res.json(slots);
});

// ---------- Reviews ----------
app.get('/api/workspaces/:id/reviews', function (req, res) {
  const reviews = db.prepare(`
    SELECT reviews.id, reviews.rating, reviews.comment, reviews.comment_ar, reviews.created_at, users.full_name
    FROM reviews
    JOIN users ON reviews.user_id = users.id
    WHERE reviews.workspace_id = ?
    ORDER BY reviews.id DESC
  `).all(req.params.id);

  res.json(reviews);
});

app.post('/api/workspaces/:id/reviews', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const rating = Number(req.body.rating);
  const comment = (req.body.comment || '').trim().slice(0, 500);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Please choose a rating from 1 to 5' });
    return;
  }

  // Only a visit that really happened can be reviewed: a confirmed booking whose time has ENDED
  const booking = db.prepare(`
    SELECT bookings.id FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    WHERE bookings.user_id = ? AND rooms.workspace_id = ? AND bookings.status = 'confirmed'
      AND bookings.id NOT IN (SELECT booking_id FROM reviews)
    ORDER BY bookings.id
  `).all(req.user.id, req.params.id).find(function (b) {
    return isBookingPast(b.id);
  });

  if (!booking) {
    res.status(403).json({ error: 'You can review a place after your visit (a confirmed booking that has ended)' });
    return;
  }

  db.prepare('INSERT INTO reviews (booking_id, user_id, workspace_id, rating, comment) VALUES (?, ?, ?, ?, ?)')
    .run(booking.id, req.user.id, req.params.id, rating, comment);

  updateRating(req.params.id);

  res.json({ ok: true });
});

// Any logged-in user (or manager) can report a review to the admin
app.post('/api/reviews/:id/report', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const reason = (req.body.reason || '').trim().slice(0, 300);

  if (reason.length < 3) {
    res.status(400).json({ error: 'Please write the reason for the report' });
    return;
  }

  const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(req.params.id);

  if (!review) {
    res.status(404).json({ error: 'Review not found' });
    return;
  }

  if (review.user_id === req.user.id) {
    res.status(400).json({ error: 'You cannot report your own review' });
    return;
  }

  const already = db
    .prepare("SELECT id FROM reports WHERE review_id = ? AND reporter_id = ? AND status = 'open'")
    .get(review.id, req.user.id);

  if (already) {
    res.status(409).json({ error: 'You already reported this review' });
    return;
  }

  db.prepare('INSERT INTO reports (review_id, reporter_id, reason) VALUES (?, ?, ?)')
    .run(review.id, req.user.id, reason);

  res.json({ ok: true });
});

// ---------- Favorites ----------
app.get('/api/my/favorites', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const favorites = db.prepare(`
    SELECT workspaces.*, MIN(rooms.price_per_hour) AS min_price
    FROM favorites
    JOIN workspaces ON favorites.workspace_id = workspaces.id
    LEFT JOIN rooms ON rooms.workspace_id = workspaces.id
    WHERE favorites.user_id = ? AND workspaces.is_approved = 1
    GROUP BY workspaces.id
    ORDER BY favorites.id DESC
  `).all(req.user.id);

  res.json(favorites);
});

// { favorite: true } adds the workspace, { favorite: false } removes it
app.post('/api/favorites/:id', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const workspace = db.prepare('SELECT id FROM workspaces WHERE id = ? AND is_approved = 1').get(req.params.id);
  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  if (req.body.favorite) {
    // OR IGNORE: adding the same favorite twice does nothing (UNIQUE rule)
    db.prepare('INSERT OR IGNORE INTO favorites (user_id, workspace_id) VALUES (?, ?)')
      .run(req.user.id, workspace.id);
  } else {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND workspace_id = ?')
      .run(req.user.id, workspace.id);
  }

  res.json({ ok: true });
});

// ---------- Add-ons (extras like coffee or a projector) ----------
app.get('/api/workspaces/:id/addons', function (req, res) {
  const addons = db.prepare('SELECT * FROM addons WHERE workspace_id = ? ORDER BY price').all(req.params.id);
  res.json(addons);
});

function getBookingAddons(bookingId) {
  return db.prepare(`
    SELECT addons.name, addons.name_ar, booking_addons.price
    FROM booking_addons
    JOIN addons ON booking_addons.addon_id = addons.id
    WHERE booking_addons.booking_id = ?
  `).all(bookingId);
}

// ---------- Events (workshops and sessions held in a workspace) ----------
// The upcoming events, with how many people registered and if I registered
const EVENT_CATEGORIES = Object.keys(arabicData.eventCategoriesAr);

function getEvents(whereSql, params, userId) {
  return db.prepare(`
    SELECT events.*, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar, workspaces.area,
           (SELECT COUNT(*) FROM event_registrations WHERE event_registrations.event_id = events.id) AS registered_count,
           (SELECT COUNT(*) FROM event_registrations
            WHERE event_registrations.event_id = events.id AND event_registrations.user_id = ?) AS registered,
           (SELECT COUNT(*) FROM event_interests WHERE event_interests.event_id = events.id) AS interested_count,
           (SELECT COUNT(*) FROM event_interests
            WHERE event_interests.event_id = events.id AND event_interests.user_id = ?) AS interested
    FROM events
    JOIN workspaces ON events.workspace_id = workspaces.id
    WHERE workspaces.is_approved = 1 AND events.event_date >= ? ${whereSql}
    ORDER BY events.event_date, events.start_hour
  `).all(userId, userId, todayText(), ...params);
}

// The list of categories (with Arabic names) for the pages
app.get('/api/event-categories', function (req, res) {
  res.json(arabicData.eventCategoriesAr);
});

// "Interested" in one event: { interested: true } or { interested: false }
app.post('/api/events/:id/interest', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const event = db.prepare('SELECT id FROM events WHERE id = ?').get(req.params.id);
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  if (req.body.interested) {
    db.prepare('INSERT OR IGNORE INTO event_interests (event_id, user_id) VALUES (?, ?)').run(event.id, req.user.id);
  } else {
    db.prepare('DELETE FROM event_interests WHERE event_id = ? AND user_id = ?').run(event.id, req.user.id);
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM event_interests WHERE event_id = ?').get(event.id).n;
  res.json({ ok: true, interested_count: count });
});

// The categories I follow (I get a notification when a new event of that category is added)
app.get('/api/my/category-follows', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const rows = db.prepare('SELECT category FROM category_follows WHERE user_id = ?').all(req.user.id);
  res.json(rows.map(function (r) {
    return r.category;
  }));
});

// { category: "Crochet", follow: true } or follow: false
app.post('/api/category-follows', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const category = req.body.category;
  if (!EVENT_CATEGORIES.includes(category)) {
    res.status(400).json({ error: 'Please choose a valid category' });
    return;
  }

  if (req.body.follow) {
    db.prepare('INSERT OR IGNORE INTO category_follows (user_id, category) VALUES (?, ?)').run(req.user.id, category);
  } else {
    db.prepare('DELETE FROM category_follows WHERE user_id = ? AND category = ?').run(req.user.id, category);
  }

  res.json({ ok: true });
});

app.get('/api/events', function (req, res) {
  const userId = req.user ? req.user.id : 0;
  res.json(getEvents('', [], userId));
});

app.get('/api/workspaces/:id/events', function (req, res) {
  const userId = req.user ? req.user.id : 0;
  res.json(getEvents('AND events.workspace_id = ?', [req.params.id], userId));
});

// ---------- Numbers for the home page (the counters that count up) ----------
app.get('/api/stats', function (req, res) {
  res.json({
    workspaces: db.prepare('SELECT COUNT(*) AS n FROM workspaces WHERE is_approved = 1').get().n,
    areas: db.prepare('SELECT COUNT(DISTINCT area) AS n FROM workspaces WHERE is_approved = 1').get().n,
    rooms: db.prepare('SELECT COUNT(*) AS n FROM rooms JOIN workspaces ON rooms.workspace_id = workspaces.id WHERE workspaces.is_approved = 1').get().n,
    bookings: db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status IN ('pending', 'confirmed')").get().n,
    reviews: db.prepare('SELECT COUNT(*) AS n FROM reviews').get().n
  });
});

// ---------- "How was it?" reminder after a visit ----------
// When a confirmed booking has ended (in the last 7 days) and the customer has not reviewed it,
// they get ONE notification that takes them straight to the review form.
// userId (optional): check only this user's bookings (used when they open their notifications)
function sendReviewReminders(userId) {
  const candidates = db.prepare(`
    SELECT bookings.id, bookings.user_id, workspaces.id AS workspace_id, workspaces.name, workspaces.name_ar
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.status = 'confirmed' AND bookings.review_reminded = 0
      AND NOT EXISTS (SELECT 1 FROM reviews WHERE reviews.booking_id = bookings.id)
      AND (? IS NULL OR bookings.user_id = ?)
  `).all(userId || null, userId || null);

  const weekAgo = new Date(Date.now() - 7 * 24 * 3600000);
  let sent = 0;
  for (let i = 0; i < candidates.length; i++) {
    const b = candidates[i];
    if (!isBookingPast(b.id)) continue;
    const last = db.prepare(`
      SELECT slots.slot_date, slots.start_hour FROM booking_slots JOIN slots ON booking_slots.slot_id = slots.id
      WHERE booking_slots.booking_id = ? ORDER BY slots.slot_date DESC, slots.start_hour DESC LIMIT 1
    `).get(b.id);
    // Old visits get no reminder (only mark them, so they are not checked again)
    if (slotStart(last.slot_date, last.start_hour + 1) >= weekAgo) {
      notify(b.user_id,
        'How was your time at ' + b.name + '? Rate it and help other students choose.',
        'إيه رأيك في ' + (b.name_ar || b.name) + '؟ قيّمه وساعد الطلبة التانيين يختاروا.',
        'workspace.html?id=' + b.workspace_id + '#review-form');
      sent++;
    }
    db.prepare('UPDATE bookings SET review_reminded = 1 WHERE id = ?').run(b.id);
  }
  return sent;
}

sendReviewReminders();
setInterval(function () { sendReviewReminders(); }, 10 * 60 * 1000).unref();   // every 10 minutes

// ---------- Recommendations ("Recommended for you") ----------
// Like a social app that learns what you like: the server looks at the workspaces you saved (the heart),
// the events you are interested in or registered for, the categories you follow, your bookings,
// and what you searched for. Each signal adds points; the places with the most points are shown,
// together with the reason ("Because you searched for Maadi").

// Lowercase, the same Arabic letter forms (like the search on the home page), and no "ال" at the start of words
function normalizeText(text) {
  return String(text || '').toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .split(/[^a-z0-9؀-ۿ]+/)
    .map(function (w) { return w.startsWith('ال') && w.length > 3 ? w.slice(2) : w; })
    .filter(function (w) { return w.length >= 3; });
}

function closeWords(a, b) {
  if (a === b || b.includes(a) || a.includes(b)) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
  // Edit distance of at most 1 (one letter added, missing, or wrong)
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function matchesSearch(queryWords, textWords) {
  return queryWords.some(function (q) {
    return textWords.some(function (t) { return closeWords(q, t); });
  });
}

// Saves what a logged-in user searched for on the home page (the last 50 searches are kept)
app.post('/api/my/searches', function (req, res) {
  if (!req.user) {
    res.json({ ok: false });      // guests: nothing is saved
    return;
  }
  const query = String(req.body.query || '').trim().slice(0, 80);
  if (query.length < 2) {
    res.status(400).json({ error: 'The search is too short' });
    return;
  }
  db.prepare('INSERT INTO search_log (user_id, query) VALUES (?, ?)').run(req.user.id, query);
  db.prepare(`
    DELETE FROM search_log WHERE user_id = ? AND id NOT IN
      (SELECT id FROM search_log WHERE user_id = ? ORDER BY id DESC LIMIT 50)
  `).run(req.user.id, req.user.id);
  res.json({ ok: true });
});

app.get('/api/recommendations', function (req, res) {
  const userId = req.user ? req.user.id : 0;

  const workspaces = db.prepare(`
    SELECT workspaces.id, workspaces.name, workspaces.name_ar, workspaces.area, workspaces.image,
           workspaces.rating, MIN(rooms.price_per_hour) AS min_price, GROUP_CONCAT(DISTINCT rooms.type) AS types
    FROM workspaces LEFT JOIN rooms ON rooms.workspace_id = workspaces.id
    WHERE workspaces.is_approved = 1
    GROUP BY workspaces.id
  `).all();
  const events = getEvents('', [], userId);
  const byId = {};
  for (let i = 0; i < workspaces.length; i++) {
    const w = workspaces[i];
    w.typeList = w.types ? w.types.split(',') : [];
    w.words = normalizeText(w.name + ' ' + (w.name_ar || '') + ' ' + w.area + ' ' + (arabicData.areasAr[w.area] || '') + ' ' +
      w.typeList.join(' ') + ' ' + w.typeList.map(function (t) { return arabicData.roomTypesAr[t] || ''; }).join(' '));
    w.reasons = [];
    w.score = 0;
    byId[w.id] = w;
  }

  // What we know about this user
  const favIds = userId ? db.prepare('SELECT workspace_id AS id FROM favorites WHERE user_id = ?').all(userId).map(function (r) { return r.id; }) : [];
  const bookedAreas = userId ? db.prepare(`
    SELECT DISTINCT workspaces.area FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.user_id = ? AND bookings.status IN ('pending', 'confirmed')
  `).all(userId).map(function (r) { return r.area; }) : [];
  const searches = userId ? db.prepare(`
    SELECT query FROM search_log WHERE user_id = ? GROUP BY lower(query) ORDER BY MAX(id) DESC LIMIT 20
  `).all(userId).map(function (r) { return r.query; }) : [];
  const follows = userId ? db.prepare('SELECT category FROM category_follows WHERE user_id = ?').all(userId).map(function (r) { return r.category; }) : [];
  const likedCategories = userId ? db.prepare(`
    SELECT DISTINCT events.category FROM events
    WHERE events.id IN (SELECT event_id FROM event_interests WHERE user_id = ?
                        UNION SELECT event_id FROM event_registrations WHERE user_id = ?)
  `).all(userId, userId).map(function (r) { return r.category; }) : [];

  function add(w, points, en, ar) {
    w.score += points;
    w.reasons.push({ points: points, en: en, ar: ar });
  }

  // Workspaces
  for (let i = 0; i < workspaces.length; i++) {
    const w = workspaces[i];
    if (favIds.includes(w.id)) continue;          // already saved: not a new suggestion
    for (let f = 0; f < favIds.length; f++) {
      const liked = byId[favIds[f]];
      if (!liked) continue;
      if (liked.area === w.area) {
        add(w, 3, 'In ' + w.area + ', like ' + liked.name + ' which you saved',
          'في ' + (arabicData.areasAr[w.area] || w.area) + ' مثل ' + (liked.name_ar || liked.name) + ' اللي حفظته');
      }
      const shared = w.typeList.filter(function (t) { return liked.typeList.includes(t); });
      if (shared.length > 0) {
        add(w, shared.length, 'Has a ' + shared[0] + ', like ' + liked.name,
          'فيه ' + (arabicData.roomTypesAr[shared[0]] || shared[0]) + ' مثل ' + (liked.name_ar || liked.name));
      }
    }
    if (bookedAreas.includes(w.area)) {
      add(w, 2, 'Near places you booked before', 'قريب من أماكن حجزتها قبل كده');
    }
    for (let s = 0; s < searches.length; s++) {
      if (matchesSearch(normalizeText(searches[s]), w.words)) {
        add(w, 2, 'Because you searched for “' + searches[s] + '”', 'لأنك بحثت عن “' + searches[s] + '”');
      }
    }
    if (events.some(function (e) { return e.workspace_id === w.id && (follows.includes(e.category) || likedCategories.includes(e.category)); })) {
      add(w, 1, 'Hosts events you like', 'بيعمل فعاليات من النوع اللي بتحبه');
    }
  }

  const personal = workspaces.some(function (w) { return w.score > 0; });
  const topRated = function (a, b) { return (b.rating || 0) - (a.rating || 0); };
  let picks = workspaces.filter(function (w) { return w.score > 0; })
    .sort(function (a, b) { return b.score - a.score || topRated(a, b); });
  // Not enough personal suggestions (or a guest): add the best-rated places
  const extra = workspaces.filter(function (w) { return w.score === 0 && !favIds.includes(w.id); }).sort(topRated);
  for (let i = 0; i < extra.length && picks.length < 4; i++) {
    extra[i].reasons = [{ points: 0, en: 'Top rated by other users', ar: 'من الأعلى تقييمًا' }];
    picks.push(extra[i]);
  }
  picks = picks.slice(0, 4).map(function (w) {
    const best = w.reasons.slice().sort(function (a, b) { return b.points - a.points; })[0];
    return { id: w.id, name: w.name, name_ar: w.name_ar, area: w.area, image: w.image, rating: w.rating,
      min_price: w.min_price, reason: best.en, reason_ar: best.ar };
  });

  // Events (not the ones I already marked or registered for)
  const eventPicks = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.interested || e.registered) continue;
    let score = 0, reason = null, reasonAr = null;
    const catAr = arabicData.eventCategoriesAr[e.category] || e.category;
    if (follows.includes(e.category)) { score += 3; reason = 'You follow ' + e.category; reasonAr = 'أنت متابع ' + catAr; }
    if (likedCategories.includes(e.category)) {
      score += 2;
      if (!reason) { reason = 'Like events you were interested in'; reasonAr = 'شبه فعاليات كنت مهتم بيها'; }
    }
    if (favIds.includes(e.workspace_id)) {
      score += 2;
      if (!reason) { reason = 'At ' + e.workspace + ', which you saved'; reasonAr = 'في ' + (e.workspace_ar || e.workspace) + ' اللي حفظته'; }
    }
    const eventWords = normalizeText(e.title + ' ' + (e.title_ar || '') + ' ' + e.category + ' ' + catAr);
    if (searches.some(function (s) { return matchesSearch(normalizeText(s), eventWords); })) {
      score += 1;
      if (!reason) { reason = 'Matches what you searched for'; reasonAr = 'مناسب للي بحثت عنه'; }
    }
    eventPicks.push(Object.assign({}, e, { score: score, reason: reason, reason_ar: reasonAr }));
  }
  eventPicks.sort(function (a, b) { return b.score - a.score || b.interested_count - a.interested_count; });
  const topEvents = eventPicks.slice(0, 3).map(function (e) {
    if (!e.reason) { e.reason = 'Popular event'; e.reason_ar = 'فعالية عليها إقبال'; }
    return e;
  });

  res.json({ personal: personal || topEvents.some(function (e) { return e.score > 0; }), workspaces: picks, events: topEvents });
});

app.post('/api/events/:id/register', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }
  if (req.user.role !== 'user') {
    res.status(403).json({ error: 'Only customers can register for events' });
    return;
  }

  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  if (slotStart(event.event_date, event.start_hour) <= new Date()) {
    res.status(400).json({ error: 'This event has already started' });
    return;
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM event_registrations WHERE event_id = ?').get(event.id).n;
  if (count >= event.capacity) {
    res.status(409).json({ error: 'This event is full' });
    return;
  }

  const result = db.prepare('INSERT OR IGNORE INTO event_registrations (event_id, user_id) VALUES (?, ?)')
    .run(event.id, req.user.id);

  if (result.changes === 0) {
    res.status(409).json({ error: 'You are already registered for this event' });
    return;
  }

  res.json({ ok: true });
});

app.post('/api/events/:id/unregister', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  db.prepare('DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);

  res.json({ ok: true });
});

// ---------- Notifications ----------
app.get('/api/my/notifications', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  // A visit that just ended gets its "How was it?" reminder right away
  sendReviewReminders(req.user.id);

  const list = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);

  const unread = db
    .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).n;

  res.json({ unread: unread, notifications: list });
});

app.post('/api/my/notifications/read', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ---------- Login, signup, logout ----------
app.post('/api/login', function (req, res) {
  const email = req.body.email;
  const password = req.body.password;

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ error: 'Wrong email or password' });
    return;
  }

  if (user.is_blocked === 1) {
    res.status(403).json({ error: 'This account is blocked' });
    return;
  }

  // The browser tab keeps this token and sends it with every request
  const token = createToken(user.id);
  res.json({ id: user.id, name: user.full_name, role: user.role, token: token });
});

app.post('/api/signup', function (req, res) {
  const fullName = (req.body.fullName || '').trim();
  const email = (req.body.email || '').trim().toLowerCase();
  const phone = (req.body.phone || '').trim();
  const password = req.body.password || '';
  // "owner" = someone who has a workspace and wants to list it (a manager account)
  const role = req.body.accountType === 'owner' ? 'manager' : 'user';

  if (!fullName || !email || !password) {
    res.status(400).json({ error: 'Please fill in your name, email, and password' });
    return;
  }

  if (!email.includes('@') || !email.includes('.')) {
    res.status(400).json({ error: 'Please enter a valid email' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);

  if (existing) {
    res.status(409).json({ error: 'This email is already registered' });
    return;
  }

  const hash = bcrypt.hashSync(password, 10);

  const result = db
    .prepare('INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)')
    .run(fullName, email, phone, hash, role);

  const userId = Number(result.lastInsertRowid);
  const token = createToken(userId);

  if (role === 'manager') {
    notify(userId,
      'Welcome to SpotGo! Add your workspace, its rooms, prices, and photos. It will be visible to customers after the admin approves it.',
      'أهلًا بك في SpotGo! أضف مكانك وغرفه وأسعاره وصوره. سيظهر للعملاء بعد موافقة الأدمن.',
      'manager-workspaces.html');
  }

  res.json({ id: userId, name: fullName, role: role, token: token });
});

app.get('/api/me', function (req, res) {
  if (req.user) {
    // must_prepay: the booking page then shows only the online payment methods
    const row = db.prepare('SELECT must_prepay FROM users WHERE id = ?').get(req.user.id);
    res.json(Object.assign({}, req.user, { must_prepay: row ? row.must_prepay : 0 }));
  } else {
    res.json(null);
  }
});

// Logging out deletes this tab's token (other tabs stay logged in)
app.post('/api/logout', function (req, res) {
  const token = req.get('X-Auth-Token');
  if (token) {
    db.prepare('DELETE FROM auth_tokens WHERE token = ?').run(token);
  }
  res.json({ ok: true });
});

// ---------- Bookings (user) ----------
app.get('/api/my/bookings', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const bookings = db.prepare(`
    SELECT bookings.id, bookings.room_id, bookings.total_price, bookings.status, bookings.payment_proof,
           bookings.refund_percent, bookings.refund_amount, bookings.refund_status, bookings.payment_method,
           bookings.created_at, rooms.type AS room, rooms.workspace_id,
           workspaces.name AS workspace, workspaces.name_ar AS workspace_ar, workspaces.image AS image,
           (SELECT COUNT(*) FROM reviews WHERE reviews.booking_id = bookings.id) AS reviewed
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.user_id = ?
    ORDER BY bookings.id DESC
  `).all(req.user.id);

  for (let i = 0; i < bookings.length; i++) {
    const b = bookings[i];
    b.times = getBookingTimes(b.id);
    b.is_past = isBookingPast(b.id);
    b.addons = getBookingAddons(b.id);

    // For bookings that can still be cancelled: what the customer would get back NOW,
    // and until when (refundInfo returns an error if it already started or is cancelled)
    const info = refundInfo(b);
    b.refund_now = info.error ? null : info;
  }

  res.json(bookings);
});

app.get('/api/bookings/:id', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const booking = db.prepare(`
    SELECT bookings.id, bookings.total_price, bookings.status, bookings.payment_proof,
           bookings.created_at, rooms.workspace_id,
           rooms.type AS room, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar,
           workspaces.address, workspaces.address_ar, workspaces.image,
           workspaces.phone AS workspace_phone, workspaces.cancel_hours_before AS cancel_hours,
           bookings.payment_method, workspaces.instapay_address, workspaces.vodafone_number, workspaces.bank_account
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.id = ? AND bookings.user_id = ?
  `).get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  booking.addons = getBookingAddons(booking.id);
  booking.times = getBookingTimes(booking.id);
  booking.online = isOnlineMethod(booking.payment_method);
  res.json(booking);
});

app.post('/api/bookings', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const roomId = req.body.roomId;
  const slotIds = req.body.slotIds;

  if (!roomId || !Array.isArray(slotIds) || slotIds.length === 0) {
    res.status(400).json({ error: 'Please choose a room and at least one time slot' });
    return;
  }

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);

  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  // Payment method: must be one the workspace accepts. A customer who has to pay in advance
  // (because of many cancellations) can only choose an online method.
  const workspace = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(room.workspace_id);
  const accepted = methodsOf(workspace);
  const mustPrepay = db.prepare('SELECT must_prepay FROM users WHERE id = ?').get(req.user.id).must_prepay === 1;
  const allowed = accepted.filter(function (m) { return !mustPrepay || PAYMENT_METHODS[m].online; });
  let paymentMethod = req.body.paymentMethod;
  if (paymentMethod === undefined) {
    // Older pages did not send a method: use an online one if possible
    paymentMethod = allowed.find(function (m) { return PAYMENT_METHODS[m].online; }) || allowed[0];
  }
  if (mustPrepay && PAYMENT_METHODS[paymentMethod] && !PAYMENT_METHODS[paymentMethod].online) {
    res.status(403).json({ error: 'Because of many cancellations, you need to pay online in advance (InstaPay, Vodafone Cash, or bank transfer).' });
    return;
  }
  if (!paymentMethod || !allowed.includes(paymentMethod)) {
    res.status(400).json({ error: 'Please choose a payment method that this workspace accepts' });
    return;
  }

  const now = new Date();

  for (let i = 0; i < slotIds.length; i++) {
    const slot = db
      .prepare('SELECT * FROM slots WHERE id = ? AND room_id = ?')
      .get(slotIds[i], roomId);

    if (!slot || slot.is_booked === 1) {
      res.status(409).json({ error: 'One of the time slots is no longer available' });
      return;
    }

    if (slotStart(slot.slot_date, slot.start_hour) <= now) {
      res.status(400).json({ error: 'One of the time slots has already passed' });
      return;
    }
  }

  // Add-ons are optional. Each one must belong to the same workspace as the room,
  // and its price is read from the database (never from the browser).
  const addonIds = Array.isArray(req.body.addonIds) ? req.body.addonIds : [];
  const addons = [];

  for (let i = 0; i < addonIds.length; i++) {
    const addon = db
      .prepare('SELECT * FROM addons WHERE id = ? AND workspace_id = ?')
      .get(addonIds[i], room.workspace_id);

    if (!addon) {
      res.status(400).json({ error: 'One of the add-ons is not available' });
      return;
    }
    if (!addons.some(function (a) { return a.id === addon.id; })) {
      addons.push(addon);
    }
  }

  let addonsTotal = 0;
  for (let i = 0; i < addons.length; i++) {
    addonsTotal += addons[i].price;
  }

  const totalPrice = slotIds.length * room.price_per_hour + addonsTotal;

  const createBooking = db.transaction(function () {
    const result = db
      .prepare('INSERT INTO bookings (user_id, room_id, total_price, payment_method) VALUES (?, ?, ?, ?)')
      .run(req.user.id, roomId, totalPrice, paymentMethod);

    const bookingId = result.lastInsertRowid;

    for (let i = 0; i < slotIds.length; i++) {
      db.prepare('INSERT INTO booking_slots (booking_id, slot_id) VALUES (?, ?)')
        .run(bookingId, slotIds[i]);

      db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ?')
        .run(slotIds[i]);
    }

    for (let i = 0; i < addons.length; i++) {
      db.prepare('INSERT INTO booking_addons (booking_id, addon_id, price) VALUES (?, ?, ?)')
        .run(bookingId, addons[i].id, addons[i].price);
    }

    return bookingId;
  });

  const bookingId = createBooking();

  // Paying at the workspace means no payment proof will come, so the manager is told now
  if (!PAYMENT_METHODS[paymentMethod].online) {
    const how = paymentMethod === 'cash' ? 'cash' : 'card';
    const howAr = paymentMethod === 'cash' ? 'كاش' : 'بالكارت';
    notify(workspace.manager_id,
      'New booking #' + bookingId + ' at ' + workspace.name + ' (' + room.type + ') on ' + getBookingTimes(bookingId).join(', ') +
        '. The customer will pay ' + how + ' at the workspace. Please confirm or reject it.',
      'حجز جديد رقم ' + bookingId + ' في ' + (workspace.name_ar || workspace.name) + ' (' +
        (arabicData.roomTypesAr[room.type] || room.type) + ') يوم ' + getBookingTimes(bookingId).join(', ') +
        '. العميل هيدفع ' + howAr + ' في المكان. من فضلك أكد الحجز أو ارفضه.',
      'manager.html');
  }

  res.json({ bookingId: Number(bookingId), total: totalPrice, status: 'pending', paymentMethod: paymentMethod });
});

app.post('/api/bookings/:id/proof', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const booking = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  upload.single('proof')(req, res, function (err) {
    if (err) {
      res.status(400).json({ error: 'File is too large (maximum 5 MB)' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Please upload a JPG or PNG image' });
      return;
    }

    const firstUpload = !booking.payment_proof;

    db.prepare('UPDATE bookings SET payment_proof = ? WHERE id = ?')
      .run(req.file.filename, booking.id);

    // Notifications: the customer (first upload only) and the manager
    const place = db.prepare(`
      SELECT workspaces.manager_id, workspaces.name, workspaces.name_ar, rooms.type
      FROM rooms JOIN workspaces ON rooms.workspace_id = workspaces.id
      WHERE rooms.id = ?
    `).get(booking.room_id);
    const times = getBookingTimes(booking.id).join(', ');
    const nameAr = place.name_ar || place.name;
    const roomAr = arabicData.roomTypesAr[place.type] || place.type;

    if (firstUpload) {
      notify(booking.user_id,
        'Thank you! We received your payment proof for booking #' + booking.id + ' at ' + place.name +
          ' (' + place.type + ') on ' + times + '. You will get a notification when the workspace confirms it.',
        'شكرًا لك! استلمنا إثبات الدفع للحجز رقم ' + booking.id + ' في ' + nameAr + ' (' + roomAr + ') يوم ' +
          times + '. هيوصلك إشعار أول ما المكان يأكد الحجز.',
        'thank-you.html?booking=' + booking.id);
    }

    notify(place.manager_id,
      'New payment proof for booking #' + booking.id + ' at ' + place.name + ' (' + place.type + ') on ' + times +
        '. Please check it and confirm or reject the booking.',
      'إثبات دفع جديد للحجز رقم ' + booking.id + ' في ' + nameAr + ' (' + roomAr + ') يوم ' + times +
        '. من فضلك راجعه وأكد الحجز أو ارفضه.',
      'manager.html');

    res.json({ ok: true });
  });
});

// ---------- Cancellation and refunds ----------
// Every workspace has a number of hours (cancel_hours_before), for example 6:
//   cancel 6 hours or more before the start  -> 100% refund
//   cancel between 6 and 3 hours (half)      -> 50% refund
//   cancel in the last 3 hours               -> allowed, but no refund (0%)
// Money is only returned if the customer already paid (confirmed, or a payment proof was uploaded).
function refundInfo(booking) {
  if (booking.status !== 'pending' && booking.status !== 'confirmed') {
    return { error: 'This booking cannot be cancelled' };
  }

  const first = db.prepare(`
    SELECT slots.slot_date, slots.start_hour
    FROM booking_slots
    JOIN slots ON booking_slots.slot_id = slots.id
    WHERE booking_slots.booking_id = ?
    ORDER BY slots.slot_date, slots.start_hour
    LIMIT 1
  `).get(booking.id);

  const policy = db.prepare(`
    SELECT workspaces.cancel_hours_before AS hours
    FROM rooms
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE rooms.id = ?
  `).get(booking.room_id);

  const hoursLeft = (slotStart(first.slot_date, first.start_hour) - new Date()) / 3600000;

  if (hoursLeft <= 0) {
    return { error: 'This booking has already started, so it cannot be cancelled' };
  }

  let percent = 0;
  if (hoursLeft >= policy.hours) {
    percent = 100;
  } else if (hoursLeft >= policy.hours / 2) {
    percent = 50;
  }

  // Cash or card at the workspace is paid on arrival, so before the visit nothing was paid yet
  const paid = isOnlineMethod(booking.payment_method) &&
    (booking.status === 'confirmed' || Boolean(booking.payment_proof));
  const amount = paid ? Math.round(booking.total_price * percent / 100) : 0;

  // The deadlines, so the page can say "full refund until Friday 6:00 PM"
  const start = slotStart(first.slot_date, first.start_hour);
  const fullUntil = new Date(start.getTime() - policy.hours * 3600000);
  const halfUntil = new Date(start.getTime() - policy.hours / 2 * 3600000);

  return {
    percent: percent,
    amount: amount,
    paid: paid,
    total: booking.total_price,
    hoursLeft: Math.round(hoursLeft * 10) / 10,
    policyHours: policy.hours,
    startTime: start.toISOString(),
    fullUntil: fullUntil.toISOString(),
    halfUntil: halfUntil.toISOString()
  };
}

// Shows the customer what they will get back BEFORE they cancel
app.get('/api/bookings/:id/cancel-preview', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const booking = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  const info = refundInfo(booking);
  if (info.error) {
    res.status(400).json({ error: info.error });
    return;
  }

  res.json(info);
});

// How many bookings this customer cancelled in the last 30 days
function cancelsIn30Days(userId) {
  return db.prepare(`
    SELECT COUNT(*) AS n FROM bookings
    WHERE user_id = ? AND status = 'cancelled' AND cancelled_at >= datetime('now', '-30 days')
  `).get(userId).n;
}

// After a cancellation: one before the limit, the customer gets a friendly reminder.
// At the limit (and after it), the workspace owner and every admin are told, so they can
// send a warning or require online payment in advance.
function checkCancellations(userId, place) {
  const count = cancelsIn30Days(userId);
  const customer = db.prepare('SELECT full_name, must_prepay FROM users WHERE id = ?').get(userId);

  if (count === CANCEL_LIMIT - 1) {
    notify(userId,
      'You cancelled ' + count + ' bookings in the last 30 days. If you cancel often, you may have to pay online in advance for future bookings.',
      'لقد ألغيت ' + count + ' حجوزات خلال آخر 30 يومًا. لو استمر الإلغاء كثيرًا قد يُطلب منك الدفع أونلاين مقدمًا في الحجوزات القادمة.',
      'my-bookings.html');
  }
  if (count < CANCEL_LIMIT) return;

  const prepay = customer.must_prepay === 1 ? ' (online payment in advance is already required)' : '';
  const prepayAr = customer.must_prepay === 1 ? ' (الدفع أونلاين مقدمًا مطلوب منه بالفعل)' : '';
  notify(place.manager_id,
    'Customer ' + customer.full_name + ' has cancelled ' + count + ' bookings in the last 30 days' + prepay +
      '. You can send them a warning or ask the admin to require online payment in advance.',
    'العميل ' + customer.full_name + ' ألغى ' + count + ' حجوزات خلال آخر 30 يومًا' + prepayAr +
      '. يمكنك إرسال تحذير له أو طلب الدفع المسبق من الأدمن.',
    'manager.html');

  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (let i = 0; i < admins.length; i++) {
    notify(admins[i].id,
      'Customer ' + customer.full_name + ' has cancelled ' + count + ' bookings in the last 30 days' + prepay + '.',
      'العميل ' + customer.full_name + ' ألغى ' + count + ' حجوزات خلال آخر 30 يومًا' + prepayAr + '.',
      'admin.html#panel');
  }
}

app.post('/api/bookings/:id/cancel', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const booking = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  const info = refundInfo(booking);

  if (info.error) {
    res.status(400).json({ error: info.error });
    return;
  }

  const cancel = db.transaction(function () {
    db.prepare(`
      UPDATE bookings
      SET status = 'cancelled', refund_percent = ?, refund_amount = ?, refund_status = ?,
          cancelled_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(info.percent, info.amount, info.amount > 0 ? 'due' : 'none', booking.id);

    db.prepare(`
      UPDATE slots SET is_booked = 0
      WHERE id IN (SELECT slot_id FROM booking_slots WHERE booking_id = ?)
    `).run(booking.id);
  });

  cancel();

  // Tell the manager (and remind them about the refund, if there is one)
  const place = db.prepare(`
    SELECT workspaces.manager_id, workspaces.name, workspaces.name_ar, rooms.type
    FROM rooms JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE rooms.id = ?
  `).get(booking.room_id);

  let refundEn = ' No refund is needed.';
  let refundAr = ' لا يوجد مبلغ مستحق.';
  if (info.amount > 0) {
    refundEn = ' Please refund EGP ' + info.amount + ' (' + info.percent + '%) to the customer.';
    refundAr = ' من فضلك رجّع ' + info.amount + ' جنيه (' + info.percent + '%) للعميل.';
  }

  notify(place.manager_id,
    'A customer cancelled booking #' + booking.id + ' at ' + place.name + ' (' + place.type + ').' + refundEn,
    'عميل ألغى الحجز رقم ' + booking.id + ' في ' + (place.name_ar || place.name) + ' (' +
      (arabicData.roomTypesAr[place.type] || place.type) + ').' + refundAr,
    'manager.html');

  checkCancellations(req.user.id, place);

  res.json({ ok: true, percent: info.percent, amount: info.amount });
});

app.get('/api/bookings/:id/proof-image', function (req, res) {
  if (!req.user) {
    res.status(401).json({ error: 'Please log in first' });
    return;
  }

  const booking = db.prepare(`
    SELECT bookings.user_id, bookings.payment_proof, workspaces.manager_id
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.id = ?
  `).get(req.params.id);

  if (!booking || !booking.payment_proof) {
    res.status(404).json({ error: 'No proof found' });
    return;
  }

  const me = req.user;
  const allowed =
    me.role === 'admin' ||
    me.id === booking.user_id ||
    me.id === booking.manager_id;

  if (!allowed) {
    res.status(403).json({ error: 'Not allowed' });
    return;
  }

  res.sendFile(path.join(__dirname, 'uploads', booking.payment_proof));
});

// ---------- Manager ----------
function requireManager(req, res, next) {
  if (!req.user || req.user.role !== 'manager') {
    res.status(403).json({ error: 'Managers only' });
    return;
  }
  next();
}

app.get('/api/manager/bookings', requireManager, function (req, res) {
  const bookings = db.prepare(`
    SELECT bookings.id, bookings.total_price, bookings.status, bookings.payment_proof,
           bookings.refund_percent, bookings.refund_amount, bookings.refund_status, bookings.payment_method,
           bookings.created_at, users.id AS customer_id, users.full_name, users.email, users.phone, users.must_prepay,
           rooms.type AS room, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar,
           (SELECT COUNT(*) FROM bookings AS c
            WHERE c.user_id = users.id AND c.status = 'cancelled' AND c.cancelled_at >= datetime('now', '-30 days')) AS cancels_30
    FROM bookings
    JOIN users ON bookings.user_id = users.id
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE workspaces.manager_id = ?
    ORDER BY bookings.id DESC
  `).all(req.user.id);

  for (let i = 0; i < bookings.length; i++) {
    bookings[i].times = getBookingTimes(bookings[i].id);
    bookings[i].addons = getBookingAddons(bookings[i].id);
  }

  res.json(bookings);
});

app.post('/api/manager/bookings/:id/status', requireManager, function (req, res) {
  const newStatus = req.body.status;

  if (newStatus !== 'confirmed' && newStatus !== 'rejected') {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }

  const booking = db.prepare(`
    SELECT bookings.id, bookings.user_id, bookings.status, rooms.type AS room,
           workspaces.name AS workspace, workspaces.name_ar AS workspace_ar
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  // Only a pending booking can be confirmed or rejected (so the customer is not notified twice)
  if (booking.status !== 'pending') {
    res.status(400).json({ error: 'This booking is no longer pending' });
    return;
  }

  db.prepare('UPDATE bookings SET status = ? WHERE id = ?')
    .run(newStatus, booking.id);

  if (newStatus === 'rejected') {
    db.prepare(`
      UPDATE slots SET is_booked = 0
      WHERE id IN (SELECT slot_id FROM booking_slots WHERE booking_id = ?)
    `).run(booking.id);
  }

  // Tell the customer what happened
  const times = getBookingTimes(booking.id).join(', ');
  const placeAr = (booking.workspace_ar || booking.workspace) + ' (' + (arabicData.roomTypesAr[booking.room] || booking.room) + ')';
  const place = booking.workspace + ' (' + booking.room + ')';

  if (newStatus === 'confirmed') {
    notify(booking.user_id,
      'Your booking at ' + place + ' on ' + times + ' was confirmed. See you there!',
      'تم تأكيد حجزك في ' + placeAr + ' يوم ' + times + '. في انتظارك!',
      'my-bookings.html');
  } else {
    notify(booking.user_id,
      'Sorry, your booking at ' + place + ' on ' + times + ' was rejected. The time slots are open again.',
      'للأسف تم رفض حجزك في ' + placeAr + ' يوم ' + times + '. الأوقات أصبحت متاحة مرة أخرى.',
      'my-bookings.html');
  }

  res.json({ ok: true });
});

// The manager sent the refund money to the customer (outside the website)
app.post('/api/manager/bookings/:id/refunded', requireManager, function (req, res) {
  const booking = db.prepare(`
    SELECT bookings.*, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);

  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }

  if (booking.refund_status !== 'due') {
    res.status(400).json({ error: 'There is no refund waiting for this booking' });
    return;
  }

  db.prepare("UPDATE bookings SET refund_status = 'refunded' WHERE id = ?").run(booking.id);

  notify(booking.user_id,
    'Your refund of EGP ' + booking.refund_amount + ' for the cancelled booking at ' + booking.workspace + ' was sent.',
    'تم إرسال المبلغ المسترد (' + booking.refund_amount + ' جنيه) لحجزك الملغي في ' + (booking.workspace_ar || booking.workspace) + '.',
    'my-bookings.html');

  res.json({ ok: true });
});

// ---------- Manager: workspaces, rooms, and availability ----------
const ROOM_TYPES = [
  'Co-working Desk', 'Meeting Room', 'Private Room',
  'Quiet Desk Area', 'Shared Space', 'Workshop Room'
];

// Returns the workspace only if it belongs to the logged-in manager
function getMyWorkspace(req, workspaceId) {
  return db
    .prepare('SELECT * FROM workspaces WHERE id = ? AND manager_id = ?')
    .get(workspaceId, req.user.id);
}

// Returns the room only if its workspace belongs to the logged-in manager
function getMyRoom(req, roomId) {
  return db.prepare(`
    SELECT rooms.*
    FROM rooms
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE rooms.id = ? AND workspaces.manager_id = ?
  `).get(roomId, req.user.id);
}

// Fields that a request may leave out: they keep the value they already have
// (a new workspace without payment fields accepts cash at the workspace)
function withOldValues(body, old) {
  const b = Object.assign({}, body);
  const map = { instagram: 'instagram', facebook: 'facebook', tiktok: 'tiktok', website: 'website',
    whatsapp: 'whatsapp', instapayAddress: 'instapay_address', vodafoneNumber: 'vodafone_number', bankAccount: 'bank_account' };
  for (const key in map) {
    if (b[key] === undefined && old) b[key] = old[map[key]] || '';
  }
  const sentMethods = Object.keys(PAYMENT_METHODS).some(function (m) { return b['pay_' + m] !== undefined || b.paymentForm; });
  if (!sentMethods) {
    const keep = old ? methodsOf(old) : ['cash'];
    for (let i = 0; i < keep.length; i++) b['pay_' + keep[i]] = 'on';
  }
  return b;
}

// Checks the workspace form. Returns { error } or { data }
function readWorkspaceForm(body) {
  const name = (body.name || '').trim().slice(0, 80);
  const area = (body.area || '').trim().slice(0, 50);
  const address = (body.address || '').trim().slice(0, 150);
  const phone = (body.phone || '').trim().slice(0, 20);
  const description = (body.description || '').trim().slice(0, 500);
  const nameAr = (body.nameAr || '').trim().slice(0, 80);
  const addressAr = (body.addressAr || '').trim().slice(0, 150);
  const descriptionAr = (body.descriptionAr || '').trim().slice(0, 500);
  const cancelHours = Number(body.cancelHours);

  let latitude = null;
  let longitude = null;
  if (body.latitude !== '' && body.latitude !== undefined && body.latitude !== null) {
    latitude = Number(body.latitude);
  }
  if (body.longitude !== '' && body.longitude !== undefined && body.longitude !== null) {
    longitude = Number(body.longitude);
  }

  if (!name || !area) {
    return { error: 'Please fill in the workspace name and area' };
  }
  if (!Number.isInteger(cancelHours) || cancelHours < 0 || cancelHours > 72) {
    return { error: 'Full refund hours must be a whole number from 0 to 72' };
  }
  if ((latitude !== null && (isNaN(latitude) || latitude < -90 || latitude > 90)) ||
      (longitude !== null && (isNaN(longitude) || longitude < -180 || longitude > 180))) {
    return { error: 'Please enter a valid latitude and longitude' };
  }

  // Social media links: empty, or a full https:// link (so a link can never run JavaScript)
  const links = {};
  const linkNames = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', website: 'Website' };
  for (const key in linkNames) {
    const value = (body[key] || '').trim().slice(0, 200);
    if (value && !/^https:\/\/[^\s"'<>]+$/i.test(value)) {
      return { error: 'The ' + linkNames[key] + ' link must start with https://' };
    }
    links[key] = value || null;
  }
  const whatsapp = (body.whatsapp || '').replace(/[\s-]/g, '').slice(0, 20);
  if (whatsapp && !/^\+?\d{8,15}$/.test(whatsapp)) {
    return { error: 'The WhatsApp number must have 8 to 15 digits' };
  }

  // Payment methods: the checkboxes pay_cash, pay_instapay, ... ("on" when checked)
  const methods = Object.keys(PAYMENT_METHODS).filter(function (m) {
    return body['pay_' + m] === 'on' || body['pay_' + m] === true;
  });
  if (methods.length === 0) {
    return { error: 'Please choose at least one payment method' };
  }
  const instapayAddress = (body.instapayAddress || '').trim().slice(0, 60);
  const vodafoneNumber = (body.vodafoneNumber || '').replace(/[\s-]/g, '').slice(0, 15);
  const bankAccount = (body.bankAccount || '').trim().slice(0, 120);
  if (methods.includes('instapay') && !instapayAddress) {
    return { error: 'Please write your InstaPay address (for example name@instapay)' };
  }
  if (methods.includes('vodafone_cash') && !/^01\d{9}$/.test(vodafoneNumber)) {
    return { error: 'Please write a valid Vodafone Cash number (11 digits starting with 01)' };
  }
  if (methods.includes('bank_transfer') && !bankAccount) {
    return { error: 'Please write the bank name and account number' };
  }

  return {
    data: {
      name, area, address, phone, description, cancelHours, latitude, longitude,
      // Empty Arabic fields are saved as NULL, so the English text is shown instead
      nameAr: nameAr || null, addressAr: addressAr || null, descriptionAr: descriptionAr || null,
      instagram: links.instagram, facebook: links.facebook, tiktok: links.tiktok, website: links.website,
      whatsapp: whatsapp || null, paymentMethods: methods.join(','),
      instapayAddress: instapayAddress || null, vodafoneNumber: vodafoneNumber || null, bankAccount: bankAccount || null
    }
  };
}

// Checks the room form. Returns { error } or { data }
function readRoomForm(body) {
  const type = body.type;
  const capacity = Number(body.capacity);
  const price = Number(body.price);

  if (!ROOM_TYPES.includes(type)) {
    return { error: 'Please choose a valid room type' };
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
    return { error: 'Capacity must be a whole number from 1 to 200' };
  }
  if (isNaN(price) || price < 1 || price > 10000) {
    return { error: 'Price per hour must be from 1 to 10000 EGP' };
  }

  return { data: { type, capacity, price } };
}

app.get('/api/manager/workspaces', requireManager, function (req, res) {
  const workspaces = db
    .prepare('SELECT * FROM workspaces WHERE manager_id = ? ORDER BY id')
    .all(req.user.id);

  for (let i = 0; i < workspaces.length; i++) {
    workspaces[i].rooms = db.prepare(`
      SELECT rooms.*,
             (SELECT COUNT(*) FROM bookings WHERE bookings.room_id = rooms.id) AS bookings,
             (SELECT MAX(slot_date) FROM slots WHERE slots.room_id = rooms.id) AS last_date
      FROM rooms
      WHERE workspace_id = ?
      ORDER BY id
    `).all(workspaces[i].id);

    workspaces[i].photos = db.prepare('SELECT id, path FROM workspace_photos WHERE workspace_id = ? ORDER BY id').all(workspaces[i].id);

    workspaces[i].addons = db.prepare(`
      SELECT addons.*,
             (SELECT COUNT(*) FROM booking_addons WHERE booking_addons.addon_id = addons.id) AS used
      FROM addons
      WHERE workspace_id = ?
      ORDER BY id
    `).all(workspaces[i].id);
  }

  res.json(workspaces);
});

// ---------- Customers who cancel often ----------
function warnCustomer(customerId, senderId, placeName, placeNameAr) {
  const fromEn = placeName ? 'The workspace "' + placeName + '"' : 'The SpotGo admin';
  const fromAr = placeName ? 'المكان "' + (placeNameAr || placeName) + '"' : 'إدارة SpotGo';
  notify(customerId,
    'Warning: ' + fromEn + ' noticed that you cancelled many bookings. Please book only when you are sure you will come; ' +
      'otherwise you may have to pay online in advance.',
    'تحذير: ' + fromAr + ' لاحظ أنك ألغيت حجوزات كثيرة. من فضلك احجز فقط لما تكون متأكد إنك هتيجي، ' +
      'وإلا قد يُطلب منك الدفع أونلاين مقدمًا.',
    'my-bookings.html');
  db.prepare('INSERT INTO user_warnings (user_id, sender_id) VALUES (?, ?)').run(customerId, senderId);
}

// The customer must have booked at one of this manager's workspaces
function myCustomerPlace(req, customerId) {
  return db.prepare(`
    SELECT workspaces.name, workspaces.name_ar
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE bookings.user_id = ? AND workspaces.manager_id = ?
    ORDER BY bookings.id DESC LIMIT 1
  `).get(customerId, req.user.id);
}

app.post('/api/manager/customers/:id/warn', requireManager, function (req, res) {
  const place = myCustomerPlace(req, req.params.id);
  if (!place) {
    res.status(404).json({ error: 'This customer has no bookings at your workspaces' });
    return;
  }
  warnCustomer(Number(req.params.id), req.user.id, place.name, place.name_ar);
  res.json({ ok: true });
});

// The manager cannot force payment alone; the request goes to the admins
app.post('/api/manager/customers/:id/request-prepay', requireManager, function (req, res) {
  const place = myCustomerPlace(req, req.params.id);
  if (!place) {
    res.status(404).json({ error: 'This customer has no bookings at your workspaces' });
    return;
  }
  const customer = db.prepare('SELECT full_name FROM users WHERE id = ?').get(req.params.id);
  const count = cancelsIn30Days(req.params.id);
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (let i = 0; i < admins.length; i++) {
    notify(admins[i].id,
      'The manager of "' + place.name + '" asks you to require online payment in advance from ' + customer.full_name +
        ' (' + count + ' cancellations in 30 days).',
      'مدير "' + (place.name_ar || place.name) + '" يطلب منك إلزام ' + customer.full_name +
        ' بالدفع أونلاين مقدمًا (' + count + ' إلغاءات خلال 30 يومًا).',
      'admin.html#panel');
  }
  res.json({ ok: true, notified: admins.length });
});

// ---------- Manager: add-ons ----------
app.post('/api/manager/workspaces/:id/addons', requireManager, function (req, res) {
  if (!getMyWorkspace(req, req.params.id)) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const name = (req.body.name || '').trim().slice(0, 60);
  const nameAr = (req.body.nameAr || '').trim().slice(0, 60);
  const price = Number(req.body.price);

  if (!name) {
    res.status(400).json({ error: 'Please write the add-on name' });
    return;
  }
  if (isNaN(price) || price < 0 || price > 10000) {
    res.status(400).json({ error: 'Add-on price must be from 0 to 10000 EGP' });
    return;
  }

  db.prepare('INSERT INTO addons (workspace_id, name, name_ar, price) VALUES (?, ?, ?, ?)')
    .run(req.params.id, name, nameAr || null, price);

  res.json({ ok: true });
});

app.post('/api/manager/addons/:id/delete', requireManager, function (req, res) {
  const addon = db.prepare(`
    SELECT addons.*
    FROM addons
    JOIN workspaces ON addons.workspace_id = workspaces.id
    WHERE addons.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);

  if (!addon) {
    res.status(404).json({ error: 'Add-on not found' });
    return;
  }

  const used = db.prepare('SELECT COUNT(*) AS n FROM booking_addons WHERE addon_id = ?').get(addon.id).n;
  if (used > 0) {
    res.status(409).json({ error: 'This add-on is part of old bookings, so it cannot be deleted.' });
    return;
  }

  db.prepare('DELETE FROM addons WHERE id = ?').run(addon.id);
  res.json({ ok: true });
});

// ---------- Manager: events ----------
app.get('/api/manager/events', requireManager, function (req, res) {
  const events = db.prepare(`
    SELECT events.*, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar,
           (SELECT COUNT(*) FROM event_registrations WHERE event_registrations.event_id = events.id) AS registered_count
    FROM events
    JOIN workspaces ON events.workspace_id = workspaces.id
    WHERE workspaces.manager_id = ?
    ORDER BY events.event_date DESC, events.start_hour
  `).all(req.user.id);

  // The names of the people who registered
  for (let i = 0; i < events.length; i++) {
    events[i].people = db.prepare(`
      SELECT users.full_name, users.email, users.phone
      FROM event_registrations
      JOIN users ON event_registrations.user_id = users.id
      WHERE event_registrations.event_id = ?
      ORDER BY event_registrations.id
    `).all(events[i].id);
  }

  res.json(events);
});

app.post('/api/manager/events', requireManager, function (req, res) {
  const workspaceId = req.body.workspaceId;
  if (!getMyWorkspace(req, workspaceId)) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const title = (req.body.title || '').trim().slice(0, 100);
  const titleAr = (req.body.titleAr || '').trim().slice(0, 100);
  const description = (req.body.description || '').trim().slice(0, 500);
  const descriptionAr = (req.body.descriptionAr || '').trim().slice(0, 500);
  const date = req.body.date || '';
  const startHour = Number(req.body.startHour);
  const duration = Number(req.body.duration);
  const price = Number(req.body.price);
  const capacity = Number(req.body.capacity);
  const category = req.body.category || 'Other';

  if (!title) {
    res.status(400).json({ error: 'Please write the event title' });
    return;
  }
  if (!EVENT_CATEGORIES.includes(category)) {
    res.status(400).json({ error: 'Please choose a valid category' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayText()) {
    res.status(400).json({ error: 'Please choose a date from today onwards' });
    return;
  }
  if (!Number.isInteger(startHour) || startHour < 8 || startHour > 22) {
    res.status(400).json({ error: 'Start hour must be from 8 to 22' });
    return;
  }
  if (!Number.isInteger(duration) || duration < 1 || duration > 8) {
    res.status(400).json({ error: 'Duration must be from 1 to 8 hours' });
    return;
  }
  if (isNaN(price) || price < 0 || price > 10000) {
    res.status(400).json({ error: 'Price must be from 0 to 10000 EGP' });
    return;
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    res.status(400).json({ error: 'Capacity must be a whole number from 1 to 500' });
    return;
  }

  db.prepare(`
    INSERT INTO events (workspace_id, title, title_ar, description, description_ar, event_date, start_hour,
                        duration_hours, price, capacity, category)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(workspaceId, title, titleAr || null, description, descriptionAr || null, date, startHour,
    duration, price, capacity, category);

  // Tell everyone who follows this category (only if the workspace is visible to customers)
  const workspace = getMyWorkspace(req, workspaceId);
  let notified = 0;

  if (workspace.is_approved === 1) {
    const followers = db
      .prepare('SELECT user_id FROM category_follows WHERE category = ? AND user_id != ?')
      .all(category, req.user.id);

    const when = date + ' · ' + startHour + ':00';
    const categoryAr = arabicData.eventCategoriesAr[category];

    for (let i = 0; i < followers.length; i++) {
      notify(followers[i].user_id,
        'New ' + category + ' event: "' + title + '" at ' + workspace.name + ' on ' + when + '.',
        'فعالية ' + categoryAr + ' جديدة: "' + (titleAr || title) + '" في ' + (workspace.name_ar || workspace.name) +
          ' يوم ' + when + '.',
        'events.html');
    }
    notified = followers.length;
  }

  res.json({ ok: true, notified: notified });
});

app.post('/api/manager/events/:id/delete', requireManager, function (req, res) {
  const event = db.prepare(`
    SELECT events.*
    FROM events
    JOIN workspaces ON events.workspace_id = workspaces.id
    WHERE events.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);

  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  // The people to tell: everyone who registered or was interested (each person once)
  const people = db.prepare(`
    SELECT user_id FROM event_registrations WHERE event_id = ?
    UNION
    SELECT user_id FROM event_interests WHERE event_id = ?
  `).all(event.id, event.id);

  const remove = db.transaction(function () {
    db.prepare('DELETE FROM event_registrations WHERE event_id = ?').run(event.id);
    db.prepare('DELETE FROM event_interests WHERE event_id = ?').run(event.id);
    db.prepare('DELETE FROM events WHERE id = ?').run(event.id);
  });

  remove();

  const when = event.event_date + ' · ' + event.start_hour + ':00';
  for (let i = 0; i < people.length; i++) {
    notify(people[i].user_id,
      'Sorry, the event "' + event.title + '" on ' + when + ' was cancelled.',
      'للأسف تم إلغاء فعالية "' + (event.title_ar || event.title) + '" يوم ' + when + '.',
      'events.html');
  }

  res.json({ ok: true, notified: people.length });
});

// A new workspace is hidden until the admin approves it
app.post('/api/manager/workspaces', requireManager, function (req, res) {
  const form = readWorkspaceForm(withOldValues(req.body, null));
  if (form.error) {
    res.status(400).json({ error: form.error });
    return;
  }

  const f = form.data;
  const result = db.prepare(`
    INSERT INTO workspaces (manager_id, name, area, address, phone, description, latitude, longitude,
                            price, rating, image, cancel_hours_before, is_approved,
                            name_ar, address_ar, description_ar,
                            instagram, facebook, tiktok, website, whatsapp,
                            payment_methods, instapay_address, vodafone_number, bank_account)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 'images/sunrise.jpg', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, f.name, f.area, f.address, f.phone, f.description,
    f.latitude, f.longitude, f.cancelHours, f.nameAr, f.addressAr, f.descriptionAr,
    f.instagram, f.facebook, f.tiktok, f.website, f.whatsapp,
    f.paymentMethods, f.instapayAddress, f.vodafoneNumber, f.bankAccount);

  // The admins see it in "Needs your action" and get a notification
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (let i = 0; i < admins.length; i++) {
    notify(admins[i].id,
      'New workspace "' + f.name + '" in ' + f.area + ' by ' + req.user.name + ' is waiting for your approval.',
      'مكان جديد "' + (f.nameAr || f.name) + '" في ' + (arabicData.areasAr[f.area] || f.area) + ' من ' + req.user.name + ' مستني موافقتك.',
      'admin.html#panel');
  }

  res.json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.post('/api/manager/workspaces/:id', requireManager, function (req, res) {
  const old = getMyWorkspace(req, req.params.id);
  if (!old) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const form = readWorkspaceForm(withOldValues(req.body, old));
  if (form.error) {
    res.status(400).json({ error: form.error });
    return;
  }

  const f = form.data;
  db.prepare(`
    UPDATE workspaces
    SET name = ?, area = ?, address = ?, phone = ?, description = ?,
        latitude = ?, longitude = ?, cancel_hours_before = ?,
        name_ar = ?, address_ar = ?, description_ar = ?,
        instagram = ?, facebook = ?, tiktok = ?, website = ?, whatsapp = ?,
        payment_methods = ?, instapay_address = ?, vodafone_number = ?, bank_account = ?
    WHERE id = ?
  `).run(f.name, f.area, f.address, f.phone, f.description,
    f.latitude, f.longitude, f.cancelHours, f.nameAr, f.addressAr, f.descriptionAr,
    f.instagram, f.facebook, f.tiktok, f.website, f.whatsapp,
    f.paymentMethods, f.instapayAddress, f.vodafoneNumber, f.bankAccount, req.params.id);

  res.json({ ok: true });
});

// Adding a room also opens its time slots for the next 14 days
app.post('/api/manager/workspaces/:id/rooms', requireManager, function (req, res) {
  if (!getMyWorkspace(req, req.params.id)) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const form = readRoomForm(req.body);
  if (form.error) {
    res.status(400).json({ error: form.error });
    return;
  }

  const addRoom = db.transaction(function () {
    const result = db
      .prepare('INSERT INTO rooms (workspace_id, type, capacity, price_per_hour) VALUES (?, ?, ?, ?)')
      .run(req.params.id, form.data.type, form.data.capacity, form.data.price);

    addSlotsForDays(result.lastInsertRowid, todayText(), 14);
  });

  addRoom();
  res.json({ ok: true });
});

app.post('/api/manager/rooms/:id', requireManager, function (req, res) {
  if (!getMyRoom(req, req.params.id)) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const form = readRoomForm(req.body);
  if (form.error) {
    res.status(400).json({ error: form.error });
    return;
  }

  // The new price is used for new bookings only; old bookings keep their saved total
  db.prepare('UPDATE rooms SET type = ?, capacity = ?, price_per_hour = ? WHERE id = ?')
    .run(form.data.type, form.data.capacity, form.data.price, req.params.id);

  res.json({ ok: true });
});

// The manager uploads a photo of one room (JPG or PNG, up to 3 MB)
app.post('/api/manager/rooms/:id/photo', requireManager, function (req, res) {
  const room = getMyRoom(req, req.params.id);
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  roomPhotoUpload.single('photo')(req, res, function (err) {
    if (err) {
      res.status(400).json({ error: 'The photo is too large (maximum 3 MB)' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please choose a JPG or PNG photo' });
      return;
    }

    const newPath = 'room-photos/' + req.file.filename;
    db.prepare('UPDATE rooms SET image = ? WHERE id = ?').run(newPath, room.id);

    // Delete the old uploaded photo (the sample photos in images/ are kept)
    deleteUploadedPhoto(room.image);
    res.json({ ok: true, image: newPath });
  });
});

// The main photo of a workspace (shown on the cards and at the top of its page)
app.post('/api/manager/workspaces/:id/photo', requireManager, function (req, res) {
  const workspace = getMyWorkspace(req, req.params.id);
  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }
  workspacePhotoUpload.single('photo')(req, res, function (err) {
    if (err) {
      res.status(400).json({ error: 'The photo is too large (maximum 3 MB)' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please choose a JPG or PNG photo' });
      return;
    }
    const newPath = 'room-photos/' + req.file.filename;
    db.prepare('UPDATE workspaces SET image = ? WHERE id = ?').run(newPath, workspace.id);
    deleteUploadedPhoto(workspace.image);
    res.json({ ok: true, image: newPath });
  });
});

// More photos of the place (the gallery on its page), up to GALLERY_LIMIT
app.post('/api/manager/workspaces/:id/gallery', requireManager, function (req, res) {
  const workspace = getMyWorkspace(req, req.params.id);
  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }
  const count = db.prepare('SELECT COUNT(*) AS n FROM workspace_photos WHERE workspace_id = ?').get(workspace.id).n;
  if (count >= GALLERY_LIMIT) {
    res.status(400).json({ error: 'You can add up to ' + GALLERY_LIMIT + ' photos. Delete one first.' });
    return;
  }
  galleryPhotoUpload.single('photo')(req, res, function (err) {
    if (err) {
      res.status(400).json({ error: 'The photo is too large (maximum 3 MB)' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please choose a JPG or PNG photo' });
      return;
    }
    const newPath = 'room-photos/' + req.file.filename;
    db.prepare('INSERT INTO workspace_photos (workspace_id, path) VALUES (?, ?)').run(workspace.id, newPath);
    res.json({ ok: true, path: newPath });
  });
});

app.post('/api/manager/gallery/:id/delete', requireManager, function (req, res) {
  const photo = db.prepare(`
    SELECT workspace_photos.* FROM workspace_photos
    JOIN workspaces ON workspace_photos.workspace_id = workspaces.id
    WHERE workspace_photos.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);
  if (!photo) {
    res.status(404).json({ error: 'Photo not found' });
    return;
  }
  db.prepare('DELETE FROM workspace_photos WHERE id = ?').run(photo.id);
  deleteUploadedPhoto(photo.path);
  res.json({ ok: true });
});

app.post('/api/manager/rooms/:id/delete', requireManager, function (req, res) {
  const room = getMyRoom(req, req.params.id);

  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE room_id = ?').get(room.id).n;

  if (count > 0) {
    res.status(409).json({ error: 'This room has bookings, so it cannot be deleted.' });
    return;
  }

  const remove = db.transaction(function () {
    db.prepare('DELETE FROM slots WHERE room_id = ?').run(room.id);
    db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  });

  remove();
  res.json({ ok: true });
});

// Opens 7 more days after the room's last open day
app.post('/api/manager/rooms/:id/add-days', requireManager, function (req, res) {
  const room = getMyRoom(req, req.params.id);

  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const last = db.prepare('SELECT MAX(slot_date) AS d FROM slots WHERE room_id = ?').get(room.id).d;

  let first = todayText();
  if (last && last >= first) {
    const next = new Date(last + 'T00:00:00');
    next.setDate(next.getDate() + 1);
    first = dateText(next);
  }

  addSlotsForDays(room.id, first, 7);
  res.json({ ok: true });
});

// The slots of one day, each with its state: free, booked, blocked, or passed
app.get('/api/manager/rooms/:id/slots', requireManager, function (req, res) {
  const room = getMyRoom(req, req.params.id);

  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const date = req.query.date || todayText();
  const slots = db
    .prepare('SELECT * FROM slots WHERE room_id = ? AND slot_date = ? ORDER BY start_hour')
    .all(room.id, date);

  const now = new Date();

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];

    if (slotStart(s.slot_date, s.start_hour) <= now) {
      s.state = 'passed';
    } else if (s.is_booked === 0) {
      s.state = 'free';
    } else if (slotHasActiveBooking(s.id)) {
      s.state = 'booked';
    } else {
      s.state = 'blocked';
    }
  }

  res.json(slots);
});

// A "blocked" slot is closed by the manager (is_booked = 1 but no booking uses it)
app.post('/api/manager/slots/:id/block', requireManager, function (req, res) {
  const slot = db.prepare(`
    SELECT slots.*
    FROM slots
    JOIN rooms ON slots.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE slots.id = ? AND workspaces.manager_id = ?
  `).get(req.params.id, req.user.id);

  if (!slot) {
    res.status(404).json({ error: 'Time slot not found' });
    return;
  }

  if (slotStart(slot.slot_date, slot.start_hour) <= new Date()) {
    res.status(400).json({ error: 'This time slot has already passed' });
    return;
  }

  if (slotHasActiveBooking(slot.id)) {
    res.status(409).json({ error: 'This time slot is booked by a customer' });
    return;
  }

  const blocked = req.body.blocked ? 1 : 0;
  db.prepare('UPDATE slots SET is_booked = ? WHERE id = ?').run(blocked, slot.id);
  res.json({ ok: true });
});

// ---------- Manager: earnings and reviews ----------
app.get('/api/manager/earnings', requireManager, function (req, res) {
  const managerId = req.user.id;

  const byWorkspace = db.prepare(`
    SELECT workspaces.id, workspaces.name, workspaces.name_ar,
           COALESCE(SUM(CASE WHEN bookings.status = 'confirmed' THEN bookings.total_price END), 0) AS income,
           COALESCE(SUM(CASE WHEN bookings.status = 'pending' THEN bookings.total_price END), 0) AS pending,
           COUNT(CASE WHEN bookings.status = 'confirmed' THEN 1 END) AS confirmed_count
    FROM workspaces
    LEFT JOIN rooms ON rooms.workspace_id = workspaces.id
    LEFT JOIN bookings ON bookings.room_id = rooms.id
    WHERE workspaces.manager_id = ?
    GROUP BY workspaces.id
    ORDER BY income DESC
  `).all(managerId);

  const byMonth = db.prepare(`
    SELECT strftime('%Y-%m', bookings.created_at) AS month,
           SUM(bookings.total_price) AS income,
           COUNT(*) AS confirmed_count
    FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    WHERE workspaces.manager_id = ? AND bookings.status = 'confirmed'
    GROUP BY month
    ORDER BY month DESC
  `).all(managerId);

  let income = 0;
  let pending = 0;
  let confirmedCount = 0;
  for (let i = 0; i < byWorkspace.length; i++) {
    income += byWorkspace[i].income;
    pending += byWorkspace[i].pending;
    confirmedCount += byWorkspace[i].confirmed_count;
  }

  res.json({ income, pending, confirmedCount, byWorkspace, byMonth });
});

app.get('/api/manager/reviews', requireManager, function (req, res) {
  const reviews = db.prepare(`
    SELECT reviews.id, reviews.rating, reviews.comment, reviews.comment_ar, reviews.created_at,
           users.full_name, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar,
           (SELECT COUNT(*) FROM reports
            WHERE reports.review_id = reviews.id AND reports.status = 'open') AS open_reports
    FROM reviews
    JOIN users ON reviews.user_id = users.id
    JOIN workspaces ON reviews.workspace_id = workspaces.id
    WHERE workspaces.manager_id = ?
    ORDER BY reviews.id DESC
  `).all(req.user.id);

  res.json(reviews);
});

// ---------- Admin ----------
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admins only' });
    return;
  }
  next();
}

app.get('/api/admin/stats', requireAdmin, function (req, res) {
  res.json({
    users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    workspaces: db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n,
    bookings: db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n,
    income: db.prepare("SELECT COALESCE(SUM(total_price), 0) AS n FROM bookings WHERE status = 'confirmed'").get().n,
    reports: db.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").get().n,
    views: db.prepare('SELECT COALESCE(SUM(views), 0) AS n FROM workspaces').get().n
  });
});

// Everything the dashboard needs for the "Needs your action" box and the charts
app.get('/api/admin/overview', requireAdmin, function (req, res) {
  const todo = {
    hiddenWorkspaces: db.prepare('SELECT COUNT(*) AS n FROM workspaces WHERE is_approved = 0').get().n,
    openReports: db.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").get().n,
    pendingBookings: db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'").get().n,
    refundsDue: db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE refund_status = 'due'").get().n,
    // Customers with many cancellations who do not have to pay in advance yet
    frequentCancellers: db.prepare(`
      SELECT COUNT(*) AS n FROM users
      WHERE role = 'user' AND must_prepay = 0 AND
        (SELECT COUNT(*) FROM bookings WHERE bookings.user_id = users.id AND bookings.status = 'cancelled'
           AND bookings.cancelled_at >= datetime('now', '-30 days')) >= ?
    `).get(CANCEL_LIMIT).n
  };

  // How many bookings are in each status (for the ring chart)
  const byStatus = db.prepare('SELECT status, COUNT(*) AS n FROM bookings GROUP BY status').all();

  // Bookings in each area (bar chart)
  const byArea = db.prepare(`
    SELECT workspaces.area, COUNT(bookings.id) AS n
    FROM workspaces
    LEFT JOIN rooms ON rooms.workspace_id = workspaces.id
    LEFT JOIN bookings ON bookings.room_id = rooms.id AND bookings.status IN ('pending', 'confirmed')
    GROUP BY workspaces.area
    ORDER BY n DESC, workspaces.area
  `).all();

  // The 5 most booked workspaces, with the money from confirmed bookings
  const topWorkspaces = db.prepare(`
    SELECT workspaces.name, workspaces.name_ar,
           COUNT(bookings.id) AS bookings,
           COALESCE(SUM(CASE WHEN bookings.status = 'confirmed' THEN bookings.total_price END), 0) AS income
    FROM workspaces
    JOIN rooms ON rooms.workspace_id = workspaces.id
    JOIN bookings ON bookings.room_id = rooms.id AND bookings.status IN ('pending', 'confirmed')
    GROUP BY workspaces.id
    ORDER BY bookings DESC, income DESC
    LIMIT 5
  `).all();

  // Booked hours on each day that has time slots (line chart)
  const perDay = db.prepare(`
    SELECT slots.slot_date AS date,
           COUNT(DISTINCT CASE WHEN bookings.status IN ('pending', 'confirmed') THEN slots.id END) AS hours
    FROM slots
    LEFT JOIN booking_slots ON booking_slots.slot_id = slots.id
    LEFT JOIN bookings ON bookings.id = booking_slots.booking_id
    GROUP BY slots.slot_date
    ORDER BY slots.slot_date
  `).all();

  res.json({ todo, byStatus, byArea, topWorkspaces, perDay });
});

// All bookings on the website (optional ?status=pending|confirmed|cancelled|rejected|refund)
app.get('/api/admin/bookings', requireAdmin, function (req, res) {
  let where = '';
  const params = [];
  const status = req.query.status;

  if (status === 'refund') {
    where = "WHERE bookings.refund_status = 'due'";
  } else if (['pending', 'confirmed', 'cancelled', 'rejected'].includes(status)) {
    where = 'WHERE bookings.status = ?';
    params.push(status);
  }

  const bookings = db.prepare(`
    SELECT bookings.id, bookings.total_price, bookings.status, bookings.refund_amount, bookings.refund_status,
           bookings.created_at, users.full_name AS customer, rooms.type AS room,
           workspaces.name AS workspace, workspaces.name_ar AS workspace_ar
    FROM bookings
    JOIN users ON bookings.user_id = users.id
    JOIN rooms ON bookings.room_id = rooms.id
    JOIN workspaces ON rooms.workspace_id = workspaces.id
    ${where}
    ORDER BY bookings.id DESC
    LIMIT 200
  `).all(...params);

  for (let i = 0; i < bookings.length; i++) {
    bookings[i].times = getBookingTimes(bookings[i].id);
  }

  res.json(bookings);
});

// The latest things that happened on the website: bookings, cancellations, reviews, reports
app.get('/api/admin/activity', requireAdmin, function (req, res) {
  const items = db.prepare(`
    SELECT * FROM (
      SELECT 'booking' AS kind, bookings.created_at AS at, users.full_name AS who,
             workspaces.name AS workspace, workspaces.name_ar AS workspace_ar, bookings.total_price AS amount
      FROM bookings
      JOIN users ON bookings.user_id = users.id
      JOIN rooms ON bookings.room_id = rooms.id
      JOIN workspaces ON rooms.workspace_id = workspaces.id

      UNION ALL
      SELECT 'cancel', bookings.cancelled_at, users.full_name, workspaces.name, workspaces.name_ar, bookings.refund_amount
      FROM bookings
      JOIN users ON bookings.user_id = users.id
      JOIN rooms ON bookings.room_id = rooms.id
      JOIN workspaces ON rooms.workspace_id = workspaces.id
      WHERE bookings.cancelled_at IS NOT NULL

      UNION ALL
      SELECT 'review', reviews.created_at, users.full_name, workspaces.name, workspaces.name_ar, reviews.rating
      FROM reviews
      JOIN users ON reviews.user_id = users.id
      JOIN workspaces ON reviews.workspace_id = workspaces.id

      UNION ALL
      SELECT 'report', reports.created_at, users.full_name, workspaces.name, workspaces.name_ar, NULL
      FROM reports
      JOIN users ON reports.reporter_id = users.id
      JOIN reviews ON reports.review_id = reviews.id
      JOIN workspaces ON reviews.workspace_id = workspaces.id
    )
    WHERE at IS NOT NULL
    ORDER BY at DESC
    LIMIT 12
  `).all();

  res.json(items);
});

// Send one notification to every user, only customers, or only managers
app.post('/api/admin/announce', requireAdmin, function (req, res) {
  const message = String(req.body.message || '').trim();
  const messageAr = String(req.body.message_ar || '').trim();
  const audience = req.body.audience;

  if (message.length < 3 && messageAr.length < 3) {
    res.status(400).json({ error: 'Please write the announcement' });
    return;
  }
  if (message.length > 300 || messageAr.length > 300) {
    res.status(400).json({ error: 'The announcement is too long (300 characters at most)' });
    return;
  }

  let roles = ['user', 'manager'];
  if (audience === 'user') roles = ['user'];
  if (audience === 'manager') roles = ['manager'];

  const users = db.prepare(
    'SELECT id FROM users WHERE is_blocked = 0 AND role IN (' + roles.map(function () { return '?'; }).join(',') + ')'
  ).all(...roles);

  // If only one language was written, it is shown in both
  const sendAll = db.transaction(function () {
    for (let i = 0; i < users.length; i++) {
      notify(users[i].id, '📢 ' + (message || messageAr), '📢 ' + (messageAr || message), null);
    }
  });
  sendAll();

  res.json({ ok: true, sent: users.length });
});

// ---------- Admin: reports on reviews ----------
app.get('/api/admin/reports', requireAdmin, function (req, res) {
  const reports = db.prepare(`
    SELECT reports.id, reports.reason, reports.created_at,
           reporter.full_name AS reporter, reporter.role AS reporter_role,
           reviews.id AS review_id, reviews.rating, reviews.comment, reviews.comment_ar,
           author.full_name AS author, workspaces.name AS workspace, workspaces.name_ar AS workspace_ar
    FROM reports
    JOIN users AS reporter ON reports.reporter_id = reporter.id
    JOIN reviews ON reports.review_id = reviews.id
    JOIN users AS author ON reviews.user_id = author.id
    JOIN workspaces ON reviews.workspace_id = workspaces.id
    WHERE reports.status = 'open'
    ORDER BY reports.id DESC
  `).all();

  res.json(reports);
});

// action "delete" removes the review, action "dismiss" keeps it
app.post('/api/admin/reports/:id/resolve', requireAdmin, function (req, res) {
  const action = req.body.action;

  if (action !== 'delete' && action !== 'dismiss') {
    res.status(400).json({ error: 'Invalid action' });
    return;
  }

  const report = db.prepare("SELECT * FROM reports WHERE id = ? AND status = 'open'").get(req.params.id);

  if (!report) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }

  if (action === 'dismiss') {
    db.prepare("UPDATE reports SET status = 'dismissed' WHERE id = ?").run(report.id);
    res.json({ ok: true });
    return;
  }

  const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(report.review_id);

  const removeReview = db.transaction(function () {
    db.prepare('DELETE FROM reports WHERE review_id = ?').run(review.id);
    db.prepare('DELETE FROM reviews WHERE id = ?').run(review.id);
    updateRating(review.workspace_id);
  });

  removeReview();
  res.json({ ok: true });
});

app.get('/api/admin/users', requireAdmin, function (req, res) {
  const users = db.prepare(`
    SELECT id, full_name, email, phone, role, is_blocked, must_prepay,
           (SELECT COUNT(*) FROM bookings
            WHERE bookings.user_id = users.id AND bookings.status = 'cancelled'
              AND bookings.cancelled_at >= datetime('now', '-30 days')) AS cancels_30,
           (SELECT COUNT(*) FROM user_warnings WHERE user_warnings.user_id = users.id) AS warnings
    FROM users ORDER BY id
  `).all();
  res.json(users);
});

app.post('/api/admin/users/:id/warn', requireAdmin, function (req, res) {
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(req.params.id);
  if (!user) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  warnCustomer(user.id, req.user.id, null, null);
  res.json({ ok: true });
});

// { required: true } = this customer can only pay online in advance (no cash or card at the workspace)
app.post('/api/admin/users/:id/prepay', requireAdmin, function (req, res) {
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(req.params.id);
  if (!user) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const required = req.body.required ? 1 : 0;
  db.prepare('UPDATE users SET must_prepay = ? WHERE id = ?').run(required, user.id);
  if (required) {
    notify(user.id,
      'Because of many cancellations, your next bookings must be paid online in advance (InstaPay, Vodafone Cash, or bank transfer).',
      'بسبب كثرة الإلغاء، يجب دفع حجوزاتك القادمة أونلاين مقدمًا (إنستاباي أو فودافون كاش أو تحويل بنكي).',
      'my-bookings.html');
  } else {
    notify(user.id,
      'Good news: you can pay at the workspace again (cash or card) for your next bookings.',
      'خبر جيد: يمكنك الدفع في المكان مرة أخرى (كاش أو كارت) في حجوزاتك القادمة.',
      'index.html');
  }
  res.json({ ok: true });
});

app.post('/api/admin/users/:id/block', requireAdmin, function (req, res) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (user.role === 'admin') {
    res.status(400).json({ error: 'Admin accounts cannot be blocked' });
    return;
  }

  const blocked = req.body.blocked ? 1 : 0;
  db.prepare('UPDATE users SET is_blocked = ? WHERE id = ?').run(blocked, user.id);

  // A blocked user is logged out from every tab at once
  if (blocked) {
    db.prepare('DELETE FROM auth_tokens WHERE user_id = ?').run(user.id);
  }
  res.json({ ok: true });
});

app.get('/api/admin/workspaces', requireAdmin, function (req, res) {
  const workspaces = db.prepare(`
    SELECT workspaces.id, workspaces.name, workspaces.name_ar, workspaces.area, workspaces.is_approved,
           workspaces.views, users.full_name AS manager,
           (SELECT COUNT(*) FROM bookings
            JOIN rooms ON bookings.room_id = rooms.id
            WHERE rooms.workspace_id = workspaces.id) AS bookings
    FROM workspaces
    JOIN users ON workspaces.manager_id = users.id
    ORDER BY workspaces.id
  `).all();

  res.json(workspaces);
});

app.post('/api/admin/workspaces/:id/approve', requireAdmin, function (req, res) {
  const approved = req.body.approved ? 1 : 0;

  const workspace = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(req.params.id);

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  db.prepare('UPDATE workspaces SET is_approved = ? WHERE id = ?').run(approved, workspace.id);
  // The first approval date: the place shows a "New" badge for 14 days
  if (approved === 1 && !workspace.approved_at) {
    db.prepare('UPDATE workspaces SET approved_at = CURRENT_TIMESTAMP WHERE id = ?').run(workspace.id);
  }

  // Tell the manager when a hidden workspace becomes visible
  if (approved === 1 && workspace.is_approved !== 1) {
    notify(workspace.manager_id,
      'Your workspace "' + workspace.name + '" was approved and is now visible to customers.',
      'تمت الموافقة على مكانك "' + (workspace.name_ar || workspace.name) + '" وأصبح ظاهرًا للعملاء.',
      'manager-workspaces.html');
  }

  res.json({ ok: true });
});

app.post('/api/admin/workspaces/:id/delete', requireAdmin, function (req, res) {
  const count = db.prepare(`
    SELECT COUNT(*) AS n FROM bookings
    JOIN rooms ON bookings.room_id = rooms.id
    WHERE rooms.workspace_id = ?
  `).get(req.params.id).n;

  if (count > 0) {
    res.status(409).json({ error: 'This workspace has bookings. Hide it instead of deleting it.' });
    return;
  }

  const remove = db.transaction(function (id) {
    db.prepare('DELETE FROM favorites WHERE workspace_id = ?').run(id);
    db.prepare('DELETE FROM event_registrations WHERE event_id IN (SELECT id FROM events WHERE workspace_id = ?)').run(id);
    db.prepare('DELETE FROM event_interests WHERE event_id IN (SELECT id FROM events WHERE workspace_id = ?)').run(id);
    db.prepare('DELETE FROM events WHERE workspace_id = ?').run(id);
    db.prepare('DELETE FROM addons WHERE workspace_id = ?').run(id);
    db.prepare('DELETE FROM reports WHERE review_id IN (SELECT id FROM reviews WHERE workspace_id = ?)').run(id);
    db.prepare('DELETE FROM reviews WHERE workspace_id = ?').run(id);
    db.prepare('DELETE FROM slots WHERE room_id IN (SELECT id FROM rooms WHERE workspace_id = ?)').run(id);
    db.prepare('DELETE FROM rooms WHERE workspace_id = ?').run(id);
    db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
  });

  remove(req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, function () {
  console.log('Server running at http://localhost:' + PORT);
});