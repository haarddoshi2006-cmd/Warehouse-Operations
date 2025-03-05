const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname))); // Serve static files

// MongoDB Atlas Connection URI
const MONGODB_URI = 'mongodb+srv://nk932:zFcsSr84BxdMCCb6@cluster0.weas0.mongodb.net/warehouse?retryWrites=true&w=majority';

// MongoDB Connection with better error handling
mongoose.connect(MONGODB_URI, {
    serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
    socketTimeoutMS: 45000, // Close sockets after 45s
})
.then(() => {
    console.log('Successfully connected to MongoDB Atlas');
    // Initialize settings after successful connection
    initializeFinancialSettings();
})
.catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
});

// Add connection error handler
mongoose.connection.on('error', err => {
    console.error('MongoDB connection error:', err);
});

// Add connection success handler
mongoose.connection.once('open', () => {
    console.log('MongoDB connection established successfully');
});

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
    productName: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitCost: { type: Number, required: true },
    sellingPrice: { type: Number, required: true },
    status: {
        type: String,
        required: true,
        enum: ['pending', 'processing', 'completed', 'cancelled']
    },
    customerName: { type: String, default: 'Anonymous' },
    items: [{
        name: String,
        price: Number,
        quantity: Number
    }],
    expenses: [{
        type: { type: String },
        amount: { type: Number },
        description: { type: String }
    }],
    profit: { type: Number },
    profitMargin: { type: Number },
    totalAmount: { type: Number },
    createdAt: { type: Date, default: Date.now },
    lastUpdated: { type: Date, default: Date.now }
});

// Calculate profit and total amount before saving
orderSchema.pre('save', function(next) {
    const totalCost = this.unitCost * this.quantity;
    const totalRevenue = this.sellingPrice * this.quantity;
    const totalExpenses = this.expenses.reduce((sum, exp) => sum + exp.amount, 0);
    const itemsTotal = this.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    
    this.profit = totalRevenue - totalCost - totalExpenses;
    this.profitMargin = (this.profit / totalRevenue) * 100;
    this.totalAmount = itemsTotal + totalRevenue;
    this.lastUpdated = new Date();
    
    next();
});

const Order = mongoose.model('Order', orderSchema);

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

        // Search by order number
        if (search) {
            query.orderNumber = { $regex: search, $options: 'i' };
        }

        // Build sort object
        let sort = {};
        if (sortBy) {
            sort[sortBy] = sortOrder === 'desc' ? -1 : 1;
        }

        const orders = await Order.find(query).sort(sort);

        // Get statistics
        const stats = {
            total: await Order.countDocuments(),
            pending: await Order.countDocuments({ status: 'pending' }),
            completed: await Order.countDocuments({ status: 'completed' }),
            processing: await Order.countDocuments({ status: 'processing' }),
            cancelled: await Order.countDocuments({ status: 'cancelled' })
        };

        res.json({ orders, stats });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching orders', error: error.message });
    }
});

// Add a new order
app.post('/orders', async (req, res) => {
    try {
        const { orderNumber, status, customerName, items, productName, quantity, unitCost, sellingPrice } = req.body;
        
        // Validate required fields
        if (!orderNumber) {
            return res.status(400).json({ message: 'Order number is required' });
        }

        // Check if order number already exists
        const existingOrder = await Order.findOne({ orderNumber });
        if (existingOrder) {
            return res.status(400).json({ message: 'Order number already exists' });
        }

        const newOrder = new Order({
            orderNumber,
            status: status || 'pending',
            customerName: customerName || 'Anonymous',
            items: items || [],
            productName: productName || 'Unknown Product',
            quantity: quantity || 0,
            unitCost: unitCost || 0,
            sellingPrice: sellingPrice || 0,
            createdAt: new Date(),
            lastUpdated: new Date()
        });

        await newOrder.save();
        console.log('New order added:', newOrder);
        res.status(201).json({ message: 'Order added successfully', order: newOrder });
    } catch (error) {
        res.status(400).json({ message: 'Error creating order', error: error.message });
    }
});

// Update an order
app.put('/orders/:id', async (req, res) => {
    try {
        const { status, customerName, items, productName, quantity, unitCost, sellingPrice } = req.body;
        const orderId = req.params.id;
        
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        // Update fields if provided
        if (status) order.status = status;
        if (customerName) order.customerName = customerName;
        if (items) order.items = items;
        if (productName) order.productName = productName;
        if (quantity) order.quantity = quantity;
        if (unitCost) order.unitCost = unitCost;
        if (sellingPrice) order.sellingPrice = sellingPrice;
        
        order.lastUpdated = new Date();
        await order.save();
        
        console.log('Order updated:', order);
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
            completed: await Order.countDocuments({ status: 'completed' }),
            processing: await Order.countDocuments({ status: 'processing' }),
            cancelled: await Order.countDocuments({ status: 'cancelled' }),
            totalAmount: await Order.aggregate([
                { $group: { _id: null, total: { $sum: '$totalAmount' } } }
            ]).then(result => result[0]?.total || 0),
            averageOrderValue: await Order.aggregate([
                { $group: { _id: null, avg: { $avg: '$totalAmount' } } }
            ]).then(result => result[0]?.avg || 0)
        };
        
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