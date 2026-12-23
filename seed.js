import 'dotenv/config';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { User, Report, GarbageBin, CollectionRoute, Complaint, CollectionHistory, Notification, STREETS } from './models.js';
await mongoose.connect(process.env.MONGO_URI);

const people = [
  ['City Admin', 'admin@waste.com', process.env.ADMIN_PASSWORD, 'admin'],
  ['Demo Citizen', 'user@waste.com', process.env.DEMO_PASSWORD, 'user'],
  ['Ravi Kumar', 'manager.ravi@waste.com', process.env.DEMO_PASSWORD, 'manager'],
  ['Anita Sharma', 'manager.anita@waste.com', process.env.DEMO_PASSWORD, 'manager'],
  ['Karthik Worker', 'worker.karthik@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Meena Worker', 'worker.meena@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Joseph Worker', 'worker.joseph@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Priya Worker', 'worker.priya@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Rahul Worker', 'worker.rahul@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Lakshmi Worker', 'worker.lakshmi@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Arun Worker', 'worker.arun@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Divya Worker', 'worker.divya@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Salim Worker', 'worker.salim@waste.com', process.env.DEMO_PASSWORD, 'worker'],
  ['Nisha Worker', 'worker.nisha@waste.com', process.env.DEMO_PASSWORD, 'worker']
];
const accounts = {};
for (const [name, email, pass, role] of people) {
  accounts[email] = await User.findOneAndUpdate(
    { email },
    { name, email, role, password: await bcrypt.hash(pass, 10) },
    { upsert: true, new: true }
  );
}

await Report.deleteMany({});
const demo = [
  ['Central Ward', STREETS[0], 'Near City Library', 'Uncollected food and garden waste outside the market.', 'Household', 'Biodegradable', 'Reported'],
  ['Beach Ward', STREETS[2], 'Public Restroom Junction', 'Discarded plastic bottles and carry bags beside the bus stop.', 'Plastic', 'Non-biodegradable', 'In Progress'],
  ['North Zone', STREETS[1], 'Anna Nagar Park Gate', 'Construction debris blocking the pedestrian footpath.', 'Construction', 'Non-biodegradable', 'Collected'],
  ['Old Town', STREETS[6], 'Temple Parking Entrance', 'Wet waste pile left after the weekly street market.', 'Household', 'Biodegradable', 'In Progress'],
  ['Commercial Zone', STREETS[4], 'Opposite Central Cinema', 'Mixed plastic and household waste overflowing near a drain.', 'Other', 'Non-biodegradable', 'Reported']
];
for (const [area, street, landmark, description, wasteType, wasteCategory, status] of demo) {
  await Report.create({
    area, street, landmark, description, wasteType, wasteCategory, status,
    reportedBy: accounts['user@waste.com']._id,
    assignedManager: status === 'Reported' ? null : accounts['manager.ravi@waste.com']._id,
    assignedWorker: status === 'Reported' ? null : accounts[status === 'Collected' ? 'worker.karthik@waste.com' : 'worker.meena@waste.com']._id
  });
}
await Promise.all([
  GarbageBin.deleteMany({}), CollectionRoute.deleteMany({}), Complaint.deleteMany({}),
  CollectionHistory.deleteMany({}), Notification.deleteMany({})
]);

await GarbageBin.insertMany([
  { binId: 'BIN-MG-001', location: 'MG Road near City Library', street: 'MG Road', fillLevel: 'Full', status: 'Needs Collection' },
  { binId: 'BIN-AN-002', location: 'Anna Nagar Main Road, Park Gate', street: 'Anna Nagar Main Road', fillLevel: 'Half Full', status: 'Active' },
  { binId: 'BIN-BR-003', location: 'Beach Road bus stop', street: 'Beach Road', fillLevel: 'Full', status: 'Needs Collection' },
  { binId: 'BIN-GS-004', location: 'Gandhi Street market entrance', street: 'Gandhi Street', fillLevel: 'Empty', status: 'Active' },
  { binId: 'BIN-MR-005', location: 'Mount Road opposite Central Cinema', street: 'Mount Road', fillLevel: 'Half Full', status: 'Active' },
  { binId: 'BIN-MK-006', location: 'Market Road junction', street: 'Market Road', fillLevel: 'Full', status: 'Needs Collection' }
]);

const northRoute = await CollectionRoute.create({ name: 'North Zone Morning', streets: ['MG Road', 'Anna Nagar Main Road'], assignedWorker: accounts['worker.karthik@waste.com']._id, status: 'In Progress' });
const beachRoute = await CollectionRoute.create({ name: 'Beach District', streets: ['Beach Road', 'Park Avenue'], assignedWorker: accounts['worker.meena@waste.com']._id, status: 'Pending' });
const marketRoute = await CollectionRoute.create({ name: 'Market Sweep', streets: ['Market Road', 'Gandhi Street'], assignedWorker: accounts['worker.priya@waste.com']._id, status: 'Completed' });

await Complaint.create({
  citizen: accounts['user@waste.com']._id,
  title: 'Garbage remains near library', description: 'Waste has not been collected for two days near the City Library entrance.',
  street: 'MG Road', landmark: 'City Library', status: 'Pending'
});
await Complaint.create({
  citizen: accounts['user@waste.com']._id,
  title: 'Overflowing bin at beach road', description: 'The public bin is overflowing and blocking the pedestrian path.',
  street: 'Beach Road', landmark: 'Bus stop', status: 'In Progress'
});

await CollectionHistory.insertMany([
  { route: northRoute._id, worker: accounts['worker.karthik@waste.com']._id, street: 'MG Road', status: 'Completed', collectedAt: new Date(), date: new Date() },
  { route: beachRoute._id, worker: accounts['worker.meena@waste.com']._id, street: 'Beach Road', status: 'Pending', date: new Date() },
  { route: marketRoute._id, worker: accounts['worker.priya@waste.com']._id, street: 'Market Road', status: 'Completed', collectedAt: new Date(Date.now() - 86400000), date: new Date(Date.now() - 86400000) },
  { route: northRoute._id, worker: accounts['worker.karthik@waste.com']._id, street: 'Anna Nagar Main Road', status: 'Completed', collectedAt: new Date(Date.now() - 2 * 86400000), date: new Date(Date.now() - 2 * 86400000) }
]);

await Notification.insertMany([
  { type: 'Full Bin', message: 'BIN-MG-001 is full at MG Road near City Library', link: '/bins' },
  { type: 'Full Bin', message: 'BIN-BR-003 is full at Beach Road bus stop', link: '/bins' },
  { type: 'Pending Collection', message: 'Beach District collection route is pending', link: '/routes' },
  { type: 'New Complaint', message: 'New complaint: Garbage remains near library', link: '/complaints' }
]);

console.log('Demo accounts, team, operations and waste reports are ready');
await mongoose.disconnect();
