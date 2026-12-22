import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User, Report, Attendance, GarbageBin, CollectionRoute, Complaint, CollectionHistory, Notification, STATUSES } from './models.js';

const { MONGO_URI, JWT_SECRET, CLIENT_URL = 'http://localhost:5173', PORT = 5000 } = process.env;
if (!MONGO_URI || !JWT_SECRET) throw new Error('Set MONGO_URI and JWT_SECRET in server/.env');

const app = express();
app.use(cors({ origin: CLIENT_URL }), express.json({ limit: '5mb' }));
const fail = (res, code, message) => res.status(code).json({ message });
const session = u => ({
  token: jwt.sign({ id: u._id }, JWT_SECRET, { expiresIn: '1d' }),
  user: { name: u.name, email: u.email, role: u.role }
});

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || typeof password !== 'string' || password.length < 6)
    return fail(res, 400, 'Name, email and a password of 6+ characters are required');
  if (await User.exists({ email: String(email).trim().toLowerCase() })) return fail(res, 409, 'Email already registered');
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.status(201).json(session(user));
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(String(password || ''), user.password))) return fail(res, 401, 'Wrong email or password');
  res.json(session(user));
});

const auth = async (req, res, next) => {
  try {
    const { id } = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET);
    req.user = await User.findById(id);
  } catch { req.user = null; }
  req.user ? next() : fail(res, 401, 'Please log in');
};
const only = role => (req, res, next) => req.user.role === role ? next() : fail(res, 403, 'Not allowed');
const fields = ({ area, street, landmark, description, wasteType, wasteCategory } = {}) => ({ area, street, landmark, description, wasteType, wasteCategory });

app.get('/api/reports', auth, async (req, res) => {
  const query = req.user.role === 'admin' ? {} : { reportedBy: req.user._id };
  res.json(await Report.find(query).sort({ date: -1 })
    .populate('reportedBy', 'name email')
    .populate('assignedManager', 'name email')
    .populate('assignedWorker', 'name email'));
});

app.get('/api/team', auth, only('admin'), async (req, res) => {
  res.json(await User.find({ role: { $in: ['manager', 'worker'] } }).select('name email role').sort({ role: 1, name: 1 }));
});

app.get('/api/attendance', auth, only('admin'), async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const workers = await User.find({ role: 'worker' }).select('name email role').sort({ name: 1 });
  const records = await Attendance.find({ date }).lean();
  const statusByWorker = new Map(records.map(record => [String(record.worker), record.status]));
  res.json(workers.map(worker => ({
    user: worker,
    date,
    status: statusByWorker.get(String(worker._id)) || 'Not marked'
  })));
});
app.patch('/api/attendance/:userId', auth, only('admin'), async (req, res) => {
  const date = req.body.date || new Date().toISOString().slice(0, 10);
  if (!['Present', 'Absent', 'Leave'].includes(req.body.status)) return fail(res, 400, 'Choose Present, Absent or Leave');
  const worker = await User.findOne({ _id: req.params.userId, role: 'worker' }).select('name email role');
  if (!worker) return fail(res, 404, 'Worker not found');
  await Attendance.findOneAndUpdate(
    { worker: worker._id, date },
    { worker: worker._id, date, status: req.body.status },
    { upsert: true, new: true }
  );
  res.json({ user: worker, date, status: req.body.status });
});

app.patch('/api/reports/:id/assign', auth, only('admin'), async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  const manager = req.body.assignedManager ? await User.findOne({ _id: req.body.assignedManager, role: 'manager' }) : null;
  const worker = req.body.assignedWorker ? await User.findOne({ _id: req.body.assignedWorker, role: 'worker' }) : null;
  if (req.body.assignedManager && !manager) return fail(res, 400, 'Invalid manager');
  if (req.body.assignedWorker && !worker) return fail(res, 400, 'Invalid worker');
  report.assignedManager = manager?._id || null;
  report.assignedWorker = worker?._id || null;
  if (manager && worker) report.status = 'In Progress';
  await report.save();
  res.json(await report.populate(['assignedManager', 'assignedWorker']));
});

app.post('/api/reports', auth, only('user'), async (req, res) => {
  res.status(201).json(await Report.create({ ...fields(req.body), reportedBy: req.user._id }));
});

// Owner may edit only while the status is still Reported
app.put('/api/reports/:id', auth, only('user'), async (req, res) => {
  const report = await Report.findOne({ _id: req.params.id, reportedBy: req.user._id });
  if (!report) return fail(res, 404, 'Report not found');
  if (report.status !== 'Reported') return fail(res, 403, 'This report can no longer be edited');
  report.set(fields(req.body));
  res.json(await report.save());
});

app.patch('/api/reports/:id/collect', auth, only('admin'), async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  report.status = 'Collected';
  res.json(await report.save());
});

app.patch('/api/reports/:id/status', auth, only('admin'), async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  const next = STATUSES[STATUSES.indexOf(report.status) + 1];
  if (!next || req.body?.status !== next) return fail(res, 400, 'Status moves Reported, In Progress, Collected');
  report.status = next;
  res.json(await report.save());
});

app.delete('/api/reports/:id', auth, async (req, res) => {
  const report = await Report.findById(req.params.id);
  const admin = req.user.role === 'admin';
  if (!report || (!admin && !report.reportedBy.equals(req.user._id))) return fail(res, 404, 'Report not found');
  if (!admin && report.status !== 'Reported') return fail(res, 403, 'This report can no longer be deleted');
  await report.deleteOne();
  res.json({ message: 'Deleted' });
});

// Garbage bin monitoring
app.get('/api/bins', auth, async (req, res) => {
  res.json(await GarbageBin.find().sort({ status: 1, binId: 1 }));
});
app.post('/api/bins', auth, only('admin'), async (req, res) => {
  const data = { ...req.body, status: req.body.fillLevel === 'Full' ? 'Needs Collection' : req.body.status || 'Active' };
  const bin = await GarbageBin.create(data);
  if (bin.fillLevel === 'Full') await Notification.create({ type: 'Full Bin', message: `Bin ${bin.binId} is full at ${bin.location}`, link: '/bins' });
  res.status(201).json(bin);
});
app.patch('/api/bins/:id', auth, only('admin'), async (req, res) => {
  const updates = { ...req.body };
  if (req.body.fillLevel === 'Full') updates.status = 'Needs Collection';
  if (req.body.fillLevel && req.body.fillLevel !== 'Full') updates.status = 'Active';
  const bin = await GarbageBin.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  if (!bin) return fail(res, 404, 'Bin not found');
  if (bin.fillLevel === 'Full') await Notification.create({ type: 'Full Bin', message: `Bin ${bin.binId} is full at ${bin.location}`, link: '/bins' });
  res.json(bin);
});
app.delete('/api/bins/:id', auth, only('admin'), async (req, res) => {
  const bin = await GarbageBin.findByIdAndDelete(req.params.id);
  if (!bin) return fail(res, 404, 'Bin not found');
  res.json({ message: 'Bin deleted' });
});

// Collection routes
app.get('/api/routes', auth, async (req, res) => {
  const query = req.user.role === 'worker' ? { assignedWorker: req.user._id } : {};
  res.json(await CollectionRoute.find(query).populate('assignedWorker', 'name email').sort({ date: -1 }));
});
app.post('/api/routes', auth, only('admin'), async (req, res) => {
  if (!req.body.name || !req.body.streets?.length) return fail(res, 400, 'Route name and streets are required');
  const route = await CollectionRoute.create(req.body);
  res.status(201).json(await route.populate('assignedWorker', 'name email'));
});
app.patch('/api/routes/:id', auth, async (req, res) => {
  if (!['admin', 'worker'].includes(req.user.role)) return fail(res, 403, 'Not allowed');
  const route = await CollectionRoute.findById(req.params.id);
  if (!route) return fail(res, 404, 'Route not found');
  if (req.user.role === 'worker' && String(route.assignedWorker) !== String(req.user._id)) return fail(res, 403, 'This route is not assigned to you');
  if (req.user.role === 'worker') {
    route.status = req.body.status === 'Completed' ? 'Completed' : req.body.status === 'In Progress' ? 'In Progress' : route.status;
  } else {
    route.set(req.body);
  }
  await route.save();
  res.json(await route.populate('assignedWorker', 'name email'));
});
app.delete('/api/routes/:id', auth, only('admin'), async (req, res) => {
  const route = await CollectionRoute.findByIdAndDelete(req.params.id);
  if (!route) return fail(res, 404, 'Route not found');
  res.json({ message: 'Route deleted' });
});

// Citizen complaints
app.get('/api/complaints', auth, async (req, res) => {
  const query = req.user.role === 'admin' ? {} : { citizen: req.user._id };
  res.json(await Complaint.find(query).populate('citizen', 'name email').sort({ createdAt: -1 }));
});
app.post('/api/complaints', auth, only('user'), async (req, res) => {
  if (!req.body.title || !req.body.description || !req.body.street) return fail(res, 400, 'Title, description and street are required');
  const complaint = await Complaint.create({ ...req.body, citizen: req.user._id });
  await Notification.create({ type: 'New Complaint', message: `New complaint: ${complaint.title}`, link: '/complaints' });
  res.status(201).json(await complaint.populate('citizen', 'name email'));
});
app.patch('/api/complaints/:id', auth, only('admin'), async (req, res) => {
  const complaint = await Complaint.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true }).populate('citizen', 'name email');
  if (!complaint) return fail(res, 404, 'Complaint not found');
  res.json(complaint);
});
app.delete('/api/complaints/:id', auth, async (req, res) => {
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return fail(res, 404, 'Complaint not found');
  if (req.user.role !== 'admin' && String(complaint.citizen) !== String(req.user._id)) return fail(res, 403, 'Not allowed');
  await complaint.deleteOne();
  res.json({ message: 'Complaint deleted' });
});

// Collection history and collector performance
app.get('/api/history', auth, async (req, res) => {
  const query = {};
  if (req.query.street) query.street = req.query.street;
  if (req.query.worker) query.worker = req.query.worker;
  if (req.query.from || req.query.to) {
    query.date = {};
    if (req.query.from) query.date.$gte = new Date(req.query.from);
    if (req.query.to) query.date.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
  }
  if (req.user.role === 'worker') query.worker = req.user._id;
  res.json(await CollectionHistory.find(query).populate('worker', 'name email').populate('route', 'name').sort({ date: -1 }));
});
app.post('/api/history', auth, async (req, res) => {
  if (!['admin', 'worker'].includes(req.user.role)) return fail(res, 403, 'Not allowed');
  if (!req.body.street) return fail(res, 400, 'Street is required');
  const history = await CollectionHistory.create({
    ...req.body,
    worker: req.user.role === 'worker' ? req.user._id : req.body.worker,
    collectedAt: req.body.status === 'Completed' ? new Date() : null
  });
  res.status(201).json(await history.populate(['worker', 'route']));
});
app.patch('/api/history/:id', auth, async (req, res) => {
  if (!['admin', 'worker'].includes(req.user.role)) return fail(res, 403, 'Not allowed');
  const history = await CollectionHistory.findById(req.params.id);
  if (!history) return fail(res, 404, 'History record not found');
  if (req.user.role === 'worker' && String(history.worker) !== String(req.user._id)) return fail(res, 403, 'Not allowed');
  if (req.body.status === 'Completed') req.body.collectedAt = new Date();
  history.set(req.body);
  res.json(await (await history.save()).populate(['worker', 'route']));
});
app.get('/api/performance', auth, async (req, res) => {
  const workers = await User.find({ role: 'worker' }).select('name email').sort({ name: 1 });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const records = await CollectionHistory.find({}).populate('worker', 'name email').populate('route', 'name');
  const performance = workers.map(worker => {
    const mine = records.filter(record => String(record.worker?._id) === String(worker._id));
    const completed = mine.filter(record => record.status === 'Completed').length;
    const pending = mine.filter(record => record.status === 'Pending').length;
    const todayCompleted = mine.filter(record => record.status === 'Completed' && record.collectedAt >= today).length;
    return { worker, completed, pending, todayCompleted, dailyPercent: mine.length ? Math.round(todayCompleted / mine.length * 100) : 0 };
  });
  res.json(performance);
});

// Notifications and dashboard analytics
app.get('/api/notifications', auth, only('admin'), async (req, res) => {
  res.json(await Notification.find().sort({ createdAt: -1 }).limit(30));
});
app.patch('/api/notifications/:id/read', auth, only('admin'), async (req, res) => {
  const notification = await Notification.findByIdAndUpdate(req.params.id, { read: true }, { new: true });
  if (!notification) return fail(res, 404, 'Notification not found');
  res.json(notification);
});
app.get('/api/analytics', auth, only('admin'), async (req, res) => {
  const now = new Date();
  const weekStart = new Date(now); weekStart.setDate(now.getDate() - 6); weekStart.setHours(0, 0, 0, 0);
  const [bins, routes, complaints, history, fullBins] = await Promise.all([
    GarbageBin.countDocuments(), CollectionRoute.countDocuments(), Complaint.countDocuments(),
    CollectionHistory.find().select('status date collectedAt'), GarbageBin.countDocuments({ fillLevel: 'Full' })
  ]);
  const completedCollections = history.filter(record => record.status === 'Completed').length;
  const pendingCollections = history.filter(record => record.status === 'Pending').length;
  const daily = {};
  history.filter(record => record.status === 'Completed' && record.collectedAt).forEach(record => {
    const key = record.collectedAt.toISOString().slice(0, 10);
    if (record.collectedAt >= weekStart) daily[key] = (daily[key] || 0) + 1;
  });
  res.json({
    totalBins: bins, fullBins, activeRoutes: routes,
    completedCollections, pendingCollections, totalComplaints: complaints,
    collectionStatus: { completed: completedCollections, pending: pendingCollections },
    weeklyCollections: Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }))
  });
});

app.use('/api', (req, res) => fail(res, 404, 'Route not found'));
app.use((err, req, res, next) => {
  if (err.name === 'ValidationError') return fail(res, 400, Object.values(err.errors)[0].message);
  if (err.name === 'CastError') return fail(res, 400, 'Invalid id or value');
  if (err.code === 11000) return fail(res, 409, 'Email already registered');
  console.error(err);
  fail(res, err.status || 500, 'Something went wrong on the server');
});

mongoose.connection.on('connected', () => console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`));
mongoose.connection.on('error', error => console.error('MongoDB connection error:', error.message));
mongoose.connection.on('disconnected', () => console.log('MongoDB disconnected'));

try {
  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  app.listen(PORT, () => console.log(`API running on port ${PORT}`));
} catch (error) {
  console.error(`Cannot connect to MongoDB at ${MONGO_URI}: ${error.message}`);
  process.exit(1);
}
