"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectDB = connectDB;
exports.disconnectDB = disconnectDB;
const mongoose_1 = __importDefault(require("mongoose"));
let connected = false;
async function connectDB() {
    if (connected && mongoose_1.default.connection.readyState === 1) {
        return mongoose_1.default.connection;
    }
    const uri = process.env.DATABASE_URL;
    if (!uri) {
        throw new Error('DATABASE_URL is not configured in backend/.env');
    }
    await mongoose_1.default.connect(uri, {
        dbName: process.env.MONGO_DB_NAME || 'marriage_hall_crm',
    });
    connected = true;
    return mongoose_1.default.connection;
}
async function disconnectDB() {
    if (mongoose_1.default.connection.readyState !== 0) {
        await mongoose_1.default.disconnect();
        connected = false;
    }
}
