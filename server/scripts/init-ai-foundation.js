import 'dotenv/config';
import mongoose from 'mongoose';
import CareerProfile from '../src/models/CareerProfile.js';
import CoverLetter from '../src/models/CoverLetter.js';
import CoverLetterVersion from '../src/models/CoverLetterVersion.js';
import AIUsageLog from '../src/models/AIUsageLog.js';
import CreditBalance from '../src/models/CreditBalance.js';
import CreditTransaction from '../src/models/CreditTransaction.js';

if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is required');
    process.exit(1);
}

const models = [CareerProfile, CoverLetter, CoverLetterVersion, AIUsageLog, CreditBalance, CreditTransaction];
try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000, autoIndex: false });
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
