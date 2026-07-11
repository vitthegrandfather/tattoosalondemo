const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'bookings.json');
const TIMES = Array.from({ length: 24 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, '[]', 'utf8');

const readBookings = () => JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
const writeBookings = data => fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
const clean = value => typeof value === 'string' ? value.trim() : '';

function validFutureDate(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIMES.includes(time)) return false;
  const slot = new Date(`${date}T${time}:00`);
  return !Number.isNaN(slot.getTime()) && slot.getTime() > Date.now();
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/api/availability') {
    const location = clean(url.searchParams.get('location'));
    const date = clean(url.searchParams.get('date'));
    if (!location || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(res, 400, { error: 'Invalid date or studio location' });
    const taken = new Set(readBookings().filter(b => b.location === location && b.date === date && b.status !== 'cancelled').map(b => b.time));
    return json(res, 200, { available: TIMES.filter(time => !taken.has(time) && validFutureDate(date, time)) });
  }
  if (req.method === 'POST' && url.pathname === '/api/bookings') {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 20_000) req.destroy(); });
    req.on('end', () => {
      try {
        const input = JSON.parse(raw || '{}');
        const booking = { name: clean(input.name), phone: clean(input.phone), location: clean(input.location), service: clean(input.service), date: clean(input.date), time: clean(input.time), comment: clean(input.comment).slice(0, 500) };
        if (!booking.name || booking.name.length > 80 || !/^\+?[0-9 ()-]{9,20}$/.test(booking.phone) || !booking.location || !booking.service || !input.consent || !validFutureDate(booking.date, booking.time)) return json(res, 400, { error: 'Please check the required fields and consultation time' });
        const bookings = readBookings();
        if (bookings.some(b => b.location === booking.location && b.date === booking.date && b.time === booking.time && b.status !== 'cancelled')) return json(res, 409, { error: 'This time has just been booked. Please choose another slot.' });
        booking.id = `INK-${booking.date.replaceAll('-', '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        booking.status = 'confirmed'; booking.createdAt = new Date().toISOString();
        bookings.push(booking); writeBookings(bookings);
        return json(res, 201, { booking: { id: booking.id, date: booking.date, time: booking.time, status: booking.status } });
      } catch { return json(res, 400, { error: 'Invalid request' }); }
    });
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return fs.createReadStream(path.join(ROOT, 'index.html')).pipe(res);
  }
  json(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => console.log(`Tattoo studio template: http://localhost:${PORT}`));
