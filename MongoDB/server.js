const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname))); // Serve static files

// MongoDB Atlas Connection URI - Consider moving this to environment variables
const MONGODB_URI = 'mongodb+srv://nk932:zFcsSr84BxdMCCb6@cluster0.weas0.mongodb.net/warehouse?retryWrites=true&w=majority';

// MongoDB Connection Configuration
const connectDB = async () => {
    try {
        const conn = await mongoose.connect(MONGODB_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000,
            family: 4 // Use IPv4, skip trying IPv6
        });
        console.log('MongoDB Connected Successfully');
        // Initialize settings after successful connection
        await initializeFinancialSettings();
        return conn;
    } catch (error) {
        console.error('MongoDB connection error:', error);
        // Return a rejected promise instead of recursively calling
        return Promise.reject(error);
    }
};

// Handle MongoDB connection events
mongoose.connection.on('error', err => {
    console.error('MongoDB connection error:', err);
});

mongoose.connection.on('disconnected', () => {
    console.log('MongoDB disconnected. Attempting to reconnect...');
    // Add delay and max retries for reconnection attempts
    setTimeout(() => {
        if (mongoose.connection.readyState === 0) { // Only reconnect if not already connecting
            connectDB().catch(err => {
                console.error('Reconnection failed:', err);
            });
        }
    }, 5000);
});

mongoose.connection.on('connected', () => {
    console.log('MongoDB connected successfully');
});

// Handle application termination
process.on('SIGINT', async () => {
    try {
        await mongoose.connection.close();
        console.log('MongoDB connection closed through app termination');
        process.exit(0);
    } catch (err) {
        console.error('Error closing MongoDB connection:', err);
        process.exit(1);
    }
});

// Initial database connection with retry logic
let retryCount = 0;
const MAX_RETRIES = 5;

const initializeConnection = async () => {
    try {
        await connectDB();
    } catch (error) {
        retryCount++;
        if (retryCount < MAX_RETRIES) {
            console.log(`Connection attempt ${retryCount} failed. Retrying in 5 seconds...`);
            setTimeout(initializeConnection, 5000);
        } else {
            console.error('Failed to connect to MongoDB after maximum retries');
            process.exit(1);
        }
    }
};

// Start the initial connection
initializeConnection();

// Financial Settings Schema
const financialSettingsSchema = new mongoose.Schema({
    minimumProfitMargin: { type: Number, default: 20 },
    budgetThreshold: { type: Number, required: true },
    reorderPoint: { type: Number, default: 10 },
    maxInventoryLevel: { type: Number, default: 100 }
});

const FinancialSettings = mongoose.model('FinancialSettings', financialSettingsSchema);

// Order Schema
const orderSchema = new mongoose.Schema({
    orderNumber: { type: String, required: true, unique: true },
    customerName: { type: String, required: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitCost: { type: Number, required: true },
    sellingPrice: { type: Number, required: true },
    status: {
        type: String,
        required: true,
        enum: ['pending', 'processing', 'completed', 'cancelled'],
        default: 'pending'
    },
    statusHistory: [{
        status: {
            type: String,
            enum: ['pending', 'processing', 'completed', 'cancelled']
        },
        timestamp: {
            type: Date,
            default: Date.now
        },
        note: String
    }],
    totalAmount: { type: Number },
    profit: { type: Number },
    profitMargin: { type: Number },
    createdAt: { type: Date, default: Date.now },
    lastUpdated: { type: Date, default: Date.now }
});

// Calculate financial metrics before saving
orderSchema.pre('save', function(next) {
    // Calculate total amount and profit
    const totalCost = this.unitCost * this.quantity;
    const totalRevenue = this.sellingPrice * this.quantity;
    
    this.totalAmount = totalRevenue;
    this.profit = totalRevenue - totalCost;
    this.profitMargin = ((this.profit / totalRevenue) * 100).toFixed(2);
    
    // Add status to history if it's new or changed
    if (this.isNew || this.isModified('status')) {
        this.statusHistory.push({
            status: this.status,
            timestamp: new Date(),
            note: this.isNew ? 'Order created' : 'Status updated'
        });
    }
    
    this.lastUpdated = new Date();
    next();
});

const Order = mongoose.model('Order', orderSchema);

// Export models for use in other files
module.exports = {
    Order,
    FinancialSettings
};

// Import Financial Analysis
const FinancialAnalysis = require('./finance.js');

// Financial Analysis Routes
app.get('/api/finance/revenue', async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const revenue = await FinancialAnalysis.calculateRevenue(
            startDate ? new Date(startDate) : null,
            endDate ? new Date(endDate) : null
        );
        res.json(revenue);
    } catch (error) {
        res.status(500).json({ message: 'Error calculating revenue', error: error.message });
    }
});

app.get('/api/finance/profit-loss', async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const profitLoss = await FinancialAnalysis.calculateProfitLoss(
            startDate ? new Date(startDate) : null,
            endDate ? new Date(endDate) : null
        );
        res.json(profitLoss);
    } catch (error) {
        res.status(500).json({ message: 'Error calculating profit/loss', error: error.message });
    }
});

app.get('/api/finance/product-performance', async (req, res) => {
    try {
        const performance = await FinancialAnalysis.getProductPerformance();
        res.json(performance);
    } catch (error) {
        res.status(500).json({ message: 'Error getting product performance', error: error.message });
    }
});

app.get('/api/finance/daily-trends', async (req, res) => {
    try {
        const { days } = req.query;
        const trends = await FinancialAnalysis.getDailyTrends(parseInt(days) || 30);
        res.json(trends);
    } catch (error) {
        res.status(500).json({ message: 'Error getting daily trends', error: error.message });
    }
});

app.get('/api/finance/alerts', async (req, res) => {
    try {
        const settings = await FinancialSettings.findOne();
        const alerts = await FinancialAnalysis.getFinancialAlerts(settings);
        res.json(alerts);
    } catch (error) {
        res.status(500).json({ message: 'Error getting financial alerts', error: error.message });
    }
});

// Initialize settings
async function initializeFinancialSettings() {
    try {
        const settings = await FinancialSettings.findOne();
        if (!settings) {
            await FinancialSettings.create({
                minimumProfitMargin: 20,
                budgetThreshold: 1000,
                reorderPoint: 10,
                maxInventoryLevel: 100
            });
            console.log('Financial settings initialized');
        }
    } catch (error) {
        console.error('Error initializing settings:', error);
    }
}

// Serve Frontend
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/financialreports', (req, res) => {
    res.sendFile(path.join(__dirname, 'financialreports.html'));
});

// Get all orders with filtering and sorting
app.get('/orders', async (req, res) => {
    try {
        let query = {};
        const { status, search, sortBy, sortOrder } = req.query;

        // Filter by status
        if (status && status !== 'all') {
            query.status = status.toLowerCase();
        }

        // Search by order number or customer name
        if (search) {
            query.$or = [
                { orderNumber: { $regex: search, $options: 'i' } },
                { customerName: { $regex: search, $options: 'i' } }
            ];
        }

        // Build sort object
        let sort = {};
        if (sortBy) {
            sort[sortBy] = sortOrder === 'desc' ? -1 : 1;
        } else {
            sort = { createdAt: -1 }; // Default sort by creation date
        }

        const orders = await Order.find(query).sort(sort);

        // Get statistics
        const stats = {
            total: await Order.countDocuments(),
            pending: await Order.countDocuments({ status: 'pending' }),
            processing: await Order.countDocuments({ status: 'processing' }),
            completed: await Order.countDocuments({ status: 'completed' }),
            cancelled: await Order.countDocuments({ status: 'cancelled' })
        };

        res.json({ orders, stats });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching orders', error: error.message });
    }
});

// Get order by ID
app.get('/orders/:id', async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        res.json(order);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching order', error: error.message });
    }
});

// Add a new order
app.post('/orders', async (req, res) => {
    try {
        const {
            orderNumber,
            customerName,
            productName,
            quantity,
            unitCost,
            sellingPrice
        } = req.body;

        // Validate required fields
        if (!orderNumber || !customerName || !productName || !quantity || !unitCost || !sellingPrice) {
            return res.status(400).json({ message: 'All fields are required' });
        }

        // Check if order number already exists
        const existingOrder = await Order.findOne({ orderNumber });
        if (existingOrder) {
            return res.status(400).json({ message: 'Order number already exists' });
        }

        const newOrder = new Order({
            orderNumber,
            customerName,
            productName,
            quantity,
            unitCost,
            sellingPrice,
            status: 'pending'
        });

        await newOrder.save();
        res.status(201).json({ message: 'Order created successfully', order: newOrder });
    } catch (error) {
        res.status(400).json({ message: 'Error creating order', error: error.message });
    }
});

// Update an order
app.put('/orders/:id', async (req, res) => {
    try {
        const orderId = req.params.id;
        const updates = req.body;
        
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        // Update only allowed fields
        const allowedUpdates = [
            'status',
            'customerName',
            'productName',
            'quantity',
            'unitCost',
            'sellingPrice'
        ];

        allowedUpdates.forEach(field => {
            if (updates[field] !== undefined) {
                order[field] = updates[field];
            }
        });

        await order.save();
        res.json({ message: 'Order updated successfully', order });
    } catch (error) {
        res.status(400).json({ message: 'Error updating order', error: error.message });
    }
});

// Delete an order
app.delete('/orders/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndDelete(req.params.id);
        
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        res.json({ message: 'Order deleted successfully' });
    } catch (error) {
        res.status(400).json({ message: 'Error deleting order', error: error.message });
    }
});

// Get order statistics
app.get('/stats', async (req, res) => {
    try {
        const stats = {
            total: await Order.countDocuments(),
            pending: await Order.countDocuments({ status: 'pending' }),
            processing: await Order.countDocuments({ status: 'processing' }),
            completed: await Order.countDocuments({ status: 'completed' }),
            cancelled: await Order.countDocuments({ status: 'cancelled' }),
            totalRevenue: await Order.aggregate([
                { $group: { _id: null, total: { $sum: '$totalAmount' } } }
            ]),
            totalProfit: await Order.aggregate([
                { $group: { _id: null, total: { $sum: '$profit' } } }
            ])
        };

        // Format aggregation results
        stats.totalRevenue = stats.totalRevenue[0]?.total || 0;
        stats.totalProfit = stats.totalProfit[0]?.total || 0;

        res.json(stats);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching statistics', error: error.message });
    }
});

// API Routes
app.get('/finance/orders', async (req, res) => {
    try {
        const orders = await Order.find().sort({ createdAt: -1 });
        res.json(orders);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching orders', error: error.message });
    }
});

app.post('/finance/orders', async (req, res) => {
    try {
        const newOrder = new Order(req.body);
        await newOrder.save();
        const notifications = await generateNotifications(newOrder);
        res.status(201).json({ message: 'Order created successfully', order: newOrder, notifications });
    } catch (error) {
        res.status(400).json({ message: 'Error creating order', error: error.message });
    }
});

app.get('/finance/summary', async (req, res) => {
    try {
        const orders = await Order.find();
        const summary = {
            totalOrders: orders.length,
            totalRevenue: 0,
            totalCost: 0,
            totalProfit: 0,
            averageProfitMargin: 0,
            profitableOrders: 0,
            lossOrders: 0,
            ordersByStatus: {
                pending: 0,
                processing: 0,
                completed: 0,
                cancelled: 0
            }
        };

        orders.forEach(order => {
            summary.totalRevenue += order.sellingPrice * order.quantity;
            summary.totalCost += order.unitCost * order.quantity;
            summary.totalProfit += order.profit;
            if (order.profit > 0) summary.profitableOrders++;
            if (order.profit < 0) summary.lossOrders++;
            
            // Count orders by status
            summary.ordersByStatus[order.status]++;
        });

        summary.averageProfitMargin = orders.length > 0 ? 
            (summary.totalProfit / summary.totalRevenue) * 100 : 0;

        res.json(summary);
    } catch (error) {
        res.status(500).json({ message: 'Error generating summary', error: error.message });
    }
});

app.get('/finance/settings', async (req, res) => {
    try {
        const settings = await FinancialSettings.findOne();
        res.json(settings || {});
    } catch (error) {
        res.status(500).json({ message: 'Error fetching settings', error: error.message });
    }
});

app.put('/finance/settings', async (req, res) => {
    try {
        const settings = await FinancialSettings.findOneAndUpdate(
            {},
            req.body,
            { new: true, upsert: true }
        );
        res.json(settings);
    } catch (error) {
        res.status(400).json({ message: 'Error updating settings', error: error.message });
    }
});

app.get('/finance/notifications', async (req, res) => {
    try {
        const orders = await Order.find();
        const notifications = [];
        
        for (const order of orders) {
            const orderNotifications = await generateNotifications(order);
            notifications.push(...orderNotifications);
        }
        
        res.json(notifications);
    } catch (error) {
        res.status(500).json({ message: 'Error generating notifications', error: error.message });
    }
});

// Helper function to generate notifications
async function generateNotifications(order) {
    try {
        const settings = await FinancialSettings.findOne();
        const notifications = [];
        
        if (order.profitMargin < settings.minimumProfitMargin) {
            notifications.push({
                type: 'warning',
                message: `Order ${order.orderNumber} has low profit margin (${order.profitMargin.toFixed(2)}%)`,
                suggestion: 'Consider increasing selling price or reducing costs'
            });
        }
        
        if (order.profit < 0) {
            notifications.push({
                type: 'danger',
                message: `Order ${order.orderNumber} is in loss: $${Math.abs(order.profit).toFixed(2)}`,
                suggestion: 'Review pricing strategy and costs'
            });
        }
        
        if (order.profit > 0 && order.quantity <= settings.reorderPoint) {
            notifications.push({
                type: 'success',
                message: `Profitable product in Order ${order.orderNumber}`,
                suggestion: 'Consider reordering as stock is low and product is profitable'
            });
        }
        
        return notifications;
    } catch (error) {
        console.error('Error generating notifications:', error);
        return [];
    }
}

// Get a single order
app.get('/finance/orders/:id', async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        res.json(order);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching order', error: error.message });
    }
});

// Update an order
app.put('/finance/orders/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );
        
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        const notifications = await generateNotifications(order);
        res.json({ message: 'Order updated successfully', order, notifications });
    } catch (error) {
        res.status(400).json({ message: 'Error updating order', error: error.message });
    }
});

// Delete an order
app.delete('/finance/orders/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndDelete(req.params.id);
        
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        res.json({ message: 'Order deleted successfully' });
    } catch (error) {
        res.status(400).json({ message: 'Error deleting order', error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});