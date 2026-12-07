import mongoose from 'mongoose';

let connected = false;

export async function connectDB() {
  if (connected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  const uri = process.env.DATABASE_URL;
  if (!uri) {
    throw new Error('DATABASE_URL is not configured in backend/.env');
  }
  await mongoose.connect(uri, {
    dbName: process.env.MONGO_DB_NAME || 'marriage_hall_crm',
  });
  connected = true;
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connected = false;
  }
}
