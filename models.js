import mongoose from 'mongoose';
const { Schema, model } = mongoose;
export const TYPES = ['Household', 'Plastic', 'Construction', 'Other'];
export const CATEGORIES = ['Biodegradable', 'Non-biodegradable'];
export const STATUSES = ['Reported', 'In Progress', 'Collected'];
export const STREETS = [
  'MG Road', 'Anna Nagar Main Road', 'Beach Road', 'Gandhi Street',
  'Mount Road', 'Market Road', 'Temple Street', 'Park Avenue'
];
const text = { type: String, required: true, trim: true };
export const User = model('User', new Schema({
  name: text,
  email: { ...text, unique: true, lowercase: true, match: [/^\S+@\S+\.\S+$/, 'Enter a valid email'] },
  password: { type: String, required: true },
  role: { type: String, enum: ['user', 'admin', 'manager', 'worker'], default: 'user' }
}));
export const Attendance = model('Attendance', new Schema({
  worker: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true },
  status: { type: String, enum: ['Present', 'Absent', 'Leave'], required: true }
}, { timestamps: true }));
Attendance.schema.index({ worker: 1, date: 1 }, { unique: true });

export const GarbageBin = model('GarbageBin', new Schema({
  binId: { type: String, required: true, unique: true, trim: true },
  location: text,
  street: { type: String, enum: STREETS, required: true },
  fillLevel: { type: String, enum: ['Empty', 'Half Full', 'Full'], default: 'Empty' },
  status: { type: String, enum: ['Active', 'Needs Collection', 'Maintenance'], default: 'Active' }
}, { timestamps: true }));

export const CollectionRoute = model('CollectionRoute', new Schema({
  name: text,
  streets: [{ type: String, enum: STREETS }],
  assignedWorker: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['Pending', 'In Progress', 'Completed'], default: 'Pending' },
  date: { type: Date, default: Date.now }
}, { timestamps: true }));

export const Complaint = model('Complaint', new Schema({
  citizen: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: text,
  description: { ...text, minlength: [10, 'Description needs at least 10 characters'] },
  street: { type: String, enum: STREETS, required: true },
  landmark: text,
  imageUrl: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'In Progress', 'Resolved'], default: 'Pending' }
}, { timestamps: true }));

export const CollectionHistory = model('CollectionHistory', new Schema({
  route: { type: Schema.Types.ObjectId, ref: 'CollectionRoute', default: null },
  worker: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  street: { type: String, enum: STREETS, required: true },
  status: { type: String, enum: ['Pending', 'Completed'], default: 'Pending' },
  collectedAt: { type: Date, default: null },
  date: { type: Date, default: Date.now }
}, { timestamps: true }));

export const Notification = model('Notification', new Schema({
  type: { type: String, enum: ['Full Bin', 'Pending Collection', 'New Complaint', 'System'], required: true },
  message: text,
  link: { type: String, default: '' },
  read: { type: Boolean, default: false }
}, { timestamps: true }));

export const Report = model('WasteReport', new Schema({
  area: text,
  street: { type: String, enum: STREETS, required: true },
  landmark: text,
  description: { ...text, minlength: [10, 'Description needs at least 10 characters'] },
  wasteType: { type: String, enum: TYPES, required: true },
  wasteCategory: { type: String, enum: CATEGORIES, required: true },
  status: { type: String, enum: STATUSES, default: 'Reported' },
  reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedManager: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  assignedWorker: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  date: { type: Date, default: Date.now }
}));
