import mongoose from 'mongoose';

let connectPromise: Promise<typeof mongoose> | null = null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  const uri = process.env.DATABASE_URL;
  if (!uri) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!connectPromise) {
    connectPromise = mongoose
      .connect(uri, {
        dbName: process.env.MONGO_DB_NAME || 'marriage_hall_crm',
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  await connectPromise;
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connectPromise = null;
  }
}
