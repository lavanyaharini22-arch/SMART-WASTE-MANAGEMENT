import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

const { JWT_SECRET = 'smart-waste-local-development-secret-2026', PORT = 5000, CLIENT_URL = 'http://localhost:5173' } = process.env;
const app = express();
app.use(cors({ origin: CLIENT_URL }), express.json());

const users = [];
const reports = [];
let sequence = 1;
const id = () => String(sequence++).padStart(24, '0');
const publicUser = user => ({ _id: user._id, name: user.name, email: user.email, role: user.role });
const session = user => ({
  token: jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '1d' }),
  user: publicUser(user)
});
const fail = (res, code, message) => res.status(code).json({ message });

async function addUser(name, email, password, role) {
  users.push({ _id: id(), name, email, password: await bcrypt.hash(password, 10), role });
}
await addUser('City Admin', 'admin@waste.com', 'Admin@123', 'admin');
await addUser('Demo Citizen', 'user@waste.com', 'User@123', 'user');
await addUser('Ravi Kumar', 'manager.ravi@waste.com', 'Manager@123', 'manager');
await addUser('Anita Sharma', 'manager.anita@waste.com', 'Manager@123', 'manager');
await addUser('Karthik Worker', 'worker.karthik@waste.com', 'Worker@123', 'worker');
await addUser('Meena Worker', 'worker.meena@waste.com', 'Worker@123', 'worker');
await addUser('Joseph Worker', 'worker.joseph@waste.com', 'Worker@123', 'worker');
await addUser('Priya Worker', 'worker.priya@waste.com', 'Worker@123', 'worker');
await addUser('Rahul Worker', 'worker.rahul@waste.com', 'Worker@123', 'worker');
await addUser('Lakshmi Worker', 'worker.lakshmi@waste.com', 'Worker@123', 'worker');
await addUser('Arun Worker', 'worker.arun@waste.com', 'Worker@123', 'worker');
await addUser('Divya Worker', 'worker.divya@waste.com', 'Worker@123', 'worker');
await addUser('Salim Worker', 'worker.salim@waste.com', 'Worker@123', 'worker');
await addUser('Nisha Worker', 'worker.nisha@waste.com', 'Worker@123', 'worker');

const demoCitizen = users.find(user => user.email === 'user@waste.com');
const ravi = users.find(user => user.email === 'manager.ravi@waste.com');
const karthik = users.find(user => user.email === 'worker.karthik@waste.com');
const meena = users.find(user => user.email === 'worker.meena@waste.com');
const demoReports = [
  ['Central Ward', 'MG Road', 'Near City Library', 'Uncollected food and garden waste outside the market.', 'Household', 'Biodegradable', 'Reported', null, null],
  ['Beach Ward', 'Beach Road', 'Public Restroom Junction', 'Discarded plastic bottles and carry bags beside the bus stop.', 'Plastic', 'Non-biodegradable', 'In Progress', ravi, meena],
  ['North Zone', 'Anna Nagar Main Road', 'Anna Nagar Park Gate', 'Construction debris blocking the pedestrian footpath.', 'Construction', 'Non-biodegradable', 'Collected', ravi, karthik],
  ['Old Town', 'Temple Street', 'Temple Parking Entrance', 'Wet waste pile left after the weekly street market.', 'Household', 'Biodegradable', 'In Progress', ravi, meena],
  ['Commercial Zone', 'Mount Road', 'Opposite Central Cinema', 'Mixed plastic and household waste overflowing near a drain.', 'Other', 'Non-biodegradable', 'Reported', null, null]
];
for (const [area, street, landmark, description, wasteType, wasteCategory, status, manager, worker] of demoReports) {
  reports.push({
    _id: id(), area, street, landmark, description, wasteType, wasteCategory, status,
    reportedBy: publicUser(demoCitizen), assignedManager: manager ? publicUser(manager) : null,
    assignedWorker: worker ? publicUser(worker) : null, date: new Date().toISOString()
  });
}

const auth = (req, res, next) => {
  try {
    const payload = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET);
    req.user = users.find(user => user._id === payload.id);
  } catch { req.user = null; }
  req.user ? next() : fail(res, 401, 'Please log in');
};
const only = role => (req, res, next) => req.user.role === role ? next() : fail(res, 403, 'Not allowed');

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || typeof password !== 'string' || password.length < 6)
    return fail(res, 400, 'Name, email and a password of 6+ characters are required');
  const normalized = String(email).trim().toLowerCase();
  if (users.some(user => user.email === normalized)) return fail(res, 409, 'Email already registered');
  const user = { _id: id(), name: String(name).trim(), email: normalized, password: await bcrypt.hash(password, 10), role: 'user' };
  users.push(user);
  res.status(201).json(session(user));
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = users.find(person => person.email === email);
  if (!user || !(await bcrypt.compare(String(req.body?.password || ''), user.password))) return fail(res, 401, 'Wrong email or password');
  res.json(session(user));
});

app.get('/api/team', auth, only('admin'), (req, res) => {
  res.json(users.filter(user => ['manager', 'worker'].includes(user.role)).map(publicUser));
});

const attendance = new Map();
app.get('/api/attendance', auth, only('admin'), (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  res.json(users.filter(user => user.role === 'worker').map(user => ({
    user: publicUser(user),
    date,
    status: attendance.get(`${date}:${user._id}`) || 'Not marked'
  })));
});
app.patch('/api/attendance/:userId', auth, only('admin'), (req, res) => {
  const date = req.body.date || new Date().toISOString().slice(0, 10);
  if (!['Present', 'Absent', 'Leave'].includes(req.body.status)) return fail(res, 400, 'Choose Present, Absent or Leave');
  const user = users.find(person => person._id === req.params.userId && person.role === 'worker');
  if (!user) return fail(res, 404, 'Worker not found');
  attendance.set(`${date}:${user._id}`, req.body.status);
  res.json({ user: publicUser(user), date, status: req.body.status });
});

app.get('/api/reports', auth, (req, res) => {
  const visible = req.user.role === 'admin' ? reports : reports.filter(report => report.reportedBy._id === req.user._id);
  res.json([...visible].sort((a, b) => b.date.localeCompare(a.date)));
});

app.post('/api/reports', auth, only('user'), (req, res) => {
  const data = req.body || {};
  if (!data.area || !data.street || !data.landmark || String(data.description || '').length < 10)
    return fail(res, 400, 'Enter area, street, landmark and a description of at least 10 characters');
  const report = { _id: id(), area: data.area, street: data.street, landmark: data.landmark,
    description: data.description, wasteType: data.wasteType || 'Other', wasteCategory: data.wasteCategory || 'Non-biodegradable',
    status: 'Reported', reportedBy: publicUser(req.user), assignedManager: null, assignedWorker: null, date: new Date().toISOString() };
  reports.unshift(report);
  res.status(201).json(report);
});

app.put('/api/reports/:id', auth, only('user'), (req, res) => {
  const report = reports.find(item => item._id === req.params.id && item.reportedBy._id === req.user._id);
  if (!report) return fail(res, 404, 'Report not found');
  if (report.status !== 'Reported') return fail(res, 403, 'This report can no longer be edited');
  Object.assign(report, req.body);
  res.json(report);
});

app.patch('/api/reports/:id/assign', auth, only('admin'), (req, res) => {
  const report = reports.find(item => item._id === req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  const manager = users.find(user => user._id === req.body.assignedManager && user.role === 'manager');
  const worker = users.find(user => user._id === req.body.assignedWorker && user.role === 'worker');
  if (req.body.assignedManager && !manager) return fail(res, 400, 'Invalid manager');
  if (req.body.assignedWorker && !worker) return fail(res, 400, 'Invalid worker');
  report.assignedManager = manager ? publicUser(manager) : null;
  report.assignedWorker = worker ? publicUser(worker) : null;
  if (manager && worker && report.status === 'Reported') report.status = 'In Progress';
  res.json(report);
});

app.patch('/api/reports/:id/collect', auth, only('admin'), (req, res) => {
  const report = reports.find(item => item._id === req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  report.status = 'Collected';
  res.json(report);
});

app.patch('/api/reports/:id/status', auth, only('admin'), (req, res) => {
  const report = reports.find(item => item._id === req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  const statuses = ['Reported', 'In Progress', 'Collected'];
  const next = statuses[statuses.indexOf(report.status) + 1];
  if (!next || req.body.status !== next) return fail(res, 400, 'Status moves Reported, In Progress, Collected');
  report.status = next;
  res.json(report);
});

app.delete('/api/reports/:id', auth, (req, res) => {
  const report = reports.find(item => item._id === req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  if (req.user.role !== 'admin' && (report.reportedBy._id !== req.user._id || report.status !== 'Reported'))
    return fail(res, 403, 'This report can no longer be deleted');
  reports.splice(reports.indexOf(report), 1);
  res.json({ message: 'Deleted' });
});

app.use('/api', (req, res) => fail(res, 404, 'Route not found'));
app.listen(PORT, () => console.log(`Local API running on port ${PORT}`));
