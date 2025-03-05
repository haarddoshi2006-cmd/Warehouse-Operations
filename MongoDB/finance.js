const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());

// MongoDB Connection
mongoose.connect('mongodb+srv://nk932:zFcsSr84BxdMCCb6@cluster0.weas0.mongodb.net/warehouse?retryWrites=true&w=majority')
    .then(() => console.log('Connected to MongoDB Atlas'))
    .catch(err => console.error('Could not connect to MongoDB:', err));

// Financial Settings Schema
const financialSettingsSchema = new mongoose.Schema({
    minimumProfitMargin: { type: Number, default: 20 }, // percentage
    budgetThreshold: { type: Number, required: true },
    reorderPoint: { type: Number, default: 10 }, // units
    maxInventoryLevel: { type: Number, default: 100 } // units
});

const FinancialSettings = mongoose.model('FinancialSettings', financialSettingsSchema);

// Order Schema with Financial Data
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
    expenses: [{
        type: { type: String },
        amount: { type: Number },
        description: { type: String }
    }],
    profit: { type: Number },
    profitMargin: { type: Number },
    createdAt: { type: Date, default: Date.now }
});

// Calculate profit and profit margin before saving
orderSchema.pre('save', function(next) {
    const totalCost = this.unitCost * this.quantity;
    const totalRevenue = this.sellingPrice * this.quantity;
    const totalExpenses = this.expenses.reduce((sum, exp) => sum + exp.amount, 0);
    
    this.profit = totalRevenue - totalCost - totalExpenses;
    this.profitMargin = (this.profit / totalRevenue) * 100;
    
    next();
});

const Order = mongoose.model('FinanceOrder', orderSchema);

// Create initial financial settings if not exists
async function initializeFinancialSettings() {
    const settings = await FinancialSettings.findOne();
    if (!settings) {
        await FinancialSettings.create({
            minimumProfitMargin: 20,
            budgetThreshold: 1000,
            reorderPoint: 10,
            maxInventoryLevel: 100
        });
    }
}
initializeFinancialSettings();

// Create new order with financial data
app.post('/finance/orders', async (req, res) => {
    try {
        const { orderNumber, productName, quantity, unitCost, sellingPrice, status, expenses } = req.body;
        const newOrder = new Order({
            orderNumber,
            productName,
            quantity,
            unitCost,
            sellingPrice,
            status,
            expenses: expenses || []
        });
        
        await newOrder.save();
        
        // Generate notifications
        const notifications = await generateNotifications(newOrder);
        
        res.status(201).json({
            message: 'Order created successfully',
            order: newOrder,
            notifications
        });
    } catch (error) {
        res.status(400).json({ message: 'Error creating order', error: error.message });
    }
});

// Get financial summary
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
            lossOrders: 0
        };

        orders.forEach(order => {
            summary.totalRevenue += order.sellingPrice * order.quantity;
            summary.totalCost += order.unitCost * order.quantity;
            summary.totalProfit += order.profit;
            if (order.profit > 0) summary.profitableOrders++;
            if (order.profit < 0) summary.lossOrders++;
        });

        summary.averageProfitMargin = orders.length > 0 ? 
            (summary.totalProfit / summary.totalRevenue) * 100 : 0;

        res.json(summary);
    } catch (error) {
        res.status(500).json({ message: 'Error generating summary', error: error.message });
    }
});

// Add expense to order
app.post('/finance/orders/:id/expenses', async (req, res) => {
    try {
        const { type, amount, description } = req.body;
        const order = await Order.findById(req.params.id);
        
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        order.expenses.push({ type, amount, description });
        await order.save();
        
        const notifications = await generateNotifications(order);
        
        res.json({
            message: 'Expense added successfully',
            order,
            notifications
        });
    } catch (error) {
        res.status(400).json({ message: 'Error adding expense', error: error.message });
    }
});

// Update financial settings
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

// Get financial notifications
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
    const settings = await FinancialSettings.findOne();
    const notifications = [];
    
    // Check profit margin
    if (order.profitMargin < settings.minimumProfitMargin) {
        notifications.push({
            type: 'warning',
            message: `Order ${order.orderNumber} has low profit margin (${order.profitMargin.toFixed(2)}%)`,
            suggestion: 'Consider increasing selling price or reducing costs'
        });
    }
    
    // Check if order is in loss
    if (order.profit < 0) {
        notifications.push({
            type: 'danger',
            message: `Order ${order.orderNumber} is in loss: $${Math.abs(order.profit).toFixed(2)}`,
            suggestion: 'Review pricing strategy and costs'
        });
    }
    
    // Suggest reordering if profitable
    if (order.profit > 0 && order.quantity <= settings.reorderPoint) {
        notifications.push({
            type: 'success',
            message: `Profitable product in Order ${order.orderNumber}`,
            suggestion: 'Consider reordering as stock is low and product is profitable'
        });
    }
    
    return notifications;
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Finance server running on http://localhost:${PORT}`);
});
