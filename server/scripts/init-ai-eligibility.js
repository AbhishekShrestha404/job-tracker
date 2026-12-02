import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import PendingRegistration from '../src/models/PendingRegistration.js';
import { canonicalEmail } from '../src/services/emailEligibility.js';

if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000, autoIndex: false });
    const users = await User.find().select('_id email +canonicalEmail').lean();
    const owners = new Map();
    for (const user of users) {
        const key = canonicalEmail(user.email);
        if (owners.has(key)) throw new Error(`Canonical email collision between users ${owners.get(key)} and ${user._id}. Resolve manually; accounts and credits were not merged.`);
        owners.set(key, String(user._id));
    }
    const changes = users.filter((user) => user.canonicalEmail !== canonicalEmail(user.email));
    if (changes.length) await User.bulkWrite(changes.map((user) => ({ updateOne: {
        filter: { _id: user._id }, update: { $set: { canonicalEmail: canonicalEmail(user.email) } },
    } })));
    await User.collection.createIndex({ canonicalEmail: 1 }, { unique: true, sparse: true });
    await PendingRegistration.createCollection();
    await PendingRegistration.createIndexes();
    console.log(`Canonical email index ready; updated ${changes.length} users`);
} finally {
    await mongoose.disconnect();
}
