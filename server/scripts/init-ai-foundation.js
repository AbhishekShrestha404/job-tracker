import 'dotenv/config';
import mongoose from 'mongoose';
import CareerProfile from '../src/models/CareerProfile.js';
import CoverLetter from '../src/models/CoverLetter.js';
import CoverLetterVersion from '../src/models/CoverLetterVersion.js';
import AIUsageLog from '../src/models/AIUsageLog.js';
import CreditBalance from '../src/models/CreditBalance.js';
import CreditTransaction from '../src/models/CreditTransaction.js';
import AIRequest from '../src/models/AIRequest.js';
import AIQuota from '../src/models/AIQuota.js';
import Resume from '../src/models/Resume.js';

if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is required');
    process.exit(1);
}

const models = [CareerProfile, Resume, CoverLetter, CoverLetterVersion, AIUsageLog, CreditBalance, CreditTransaction, AIRequest, AIQuota];
try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000, autoIndex: false });
    await CreditBalance.createCollection();
    const oldBalanceIndex = (await CreditBalance.collection.indexes()).find((index) => index.name === 'user_1' && index.unique && Object.keys(index.key).length === 1);
    if (oldBalanceIndex) {
        await CreditBalance.collection.createIndex({ user: 1, periodStart: 1 }, { unique: true });
        await CreditBalance.collection.dropIndex('user_1');
        console.log('CreditBalance: replaced single-user index with monthly-period index');
    }
    for (const model of models) {
        await model.createCollection();
        await model.createIndexes();
        console.log(`${model.modelName}: collection and indexes ready`);
    }
} catch (error) {
    console.error(`Database initialization failed: ${error.name}`);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
