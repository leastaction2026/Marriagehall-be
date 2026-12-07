"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const db_1 = require("./lib/db");
const auth_1 = __importDefault(require("./routes/auth"));
const dashboard_1 = __importDefault(require("./routes/dashboard"));
const halls_1 = __importDefault(require("./routes/halls"));
const bookings_1 = __importDefault(require("./routes/bookings"));
const customers_1 = __importDefault(require("./routes/customers"));
const payments_1 = __importDefault(require("./routes/payments"));
const inventory_1 = __importDefault(require("./routes/inventory"));
const services_1 = __importDefault(require("./routes/services"));
const expenses_1 = __importDefault(require("./routes/expenses"));
const reports_1 = __importDefault(require("./routes/reports"));
const settings_1 = __importDefault(require("./routes/settings"));
const uploads_1 = __importDefault(require("./routes/uploads"));
const bookingService_1 = require("./services/bookingService");
const app = (0, express_1.default)();
const PORT = Number(process.env.PORT || 4000);
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
}));
app.use(express_1.default.json({ limit: '5mb' }));
app.get('/api/health', (_req, res) => {
    res.json({
        status: 'ok',
        service: 'Utsav Grand Marriage Hall CRM API (MERN)',
        timestamp: new Date().toISOString(),
    });
});
app.use('/api/auth', auth_1.default);
app.use('/api/dashboard', dashboard_1.default);
app.use('/api/halls', halls_1.default);
app.use('/api/bookings', bookings_1.default);
app.use('/api/customers', customers_1.default);
app.use('/api/payments', payments_1.default);
app.use('/api/inventory', inventory_1.default);
app.use('/api/services', services_1.default);
app.use('/api/expenses', expenses_1.default);
app.use('/api/reports', reports_1.default);
app.use('/api/settings', settings_1.default);
app.use('/api/uploads', uploads_1.default);
app.use((err, _req, res, _next) => {
    if (err instanceof bookingService_1.AppError) {
        res.status(err.statusCode).json({
            error: err.message,
            details: err.details,
        });
        return;
    }
    console.error('[API ERROR]', err);
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });
});
if (require.main === module) {
    (0, db_1.connectDB)()
        .then(() => {
        console.log('Connected to MongoDB');
        app.listen(PORT, () => {
            console.log(`Marriage Hall CRM API listening on http://localhost:${PORT}`);
        });
    })
        .catch((err) => {
        console.error('MongoDB connection failed:', err);
        process.exit(1);
    });
}
exports.default = app;
