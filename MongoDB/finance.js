const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Order } = require('./server.js');  // Import Order model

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

// Financial Analysis Class
class FinancialAnalysis {
    // Calculate total revenue for a given time period
    static async calculateRevenue(startDate, endDate) {
        try {
            const query = {
                createdAt: {
                    $gte: startDate || new Date(0),
                    $lte: endDate || new Date()
                }
            };

            const result = await Order.aggregate([
                { $match: query },
                {
                    $group: {
                        _id: null,
                        totalRevenue: { $sum: '$totalAmount' },
                        orderCount: { $sum: 1 },
                        averageOrderValue: { $avg: '$totalAmount' }
                    }
                }
            ]);

            return result[0] || {
                totalRevenue: 0,
                orderCount: 0,
                averageOrderValue: 0
            };
        } catch (error) {
            console.error('Error calculating revenue:', error);
            throw error;
        }
    }

    // Calculate profit/loss metrics
    static async calculateProfitLoss(startDate, endDate) {
        try {
            const query = {
                createdAt: {
                    $gte: startDate || new Date(0),
                    $lte: endDate || new Date()
                }
            };

            const result = await Order.aggregate([
                { $match: query },
                {
                    $group: {
                        _id: null,
                        totalProfit: { $sum: '$profit' },
                        totalCost: { $sum: { $multiply: ['$unitCost', '$quantity'] } },
                        totalRevenue: { $sum: '$totalAmount' },
                        profitableOrders: {
                            $sum: { $cond: [{ $gt: ['$profit', 0] }, 1, 0] }
                        },
                        lossOrders: {
                            $sum: { $cond: [{ $lt: ['$profit', 0] }, 1, 0] }
                        }
                    }
                },
                {
                    $project: {
                        totalProfit: 1,
                        totalCost: 1,
                        totalRevenue: 1,
                        profitableOrders: 1,
                        lossOrders: 1,
                        profitMargin: {
                            $multiply: [
                                { $divide: ['$totalProfit', '$totalRevenue'] },
                                100
                            ]
                        }
                    }
                }
            ]);

            return result[0] || {
                totalProfit: 0,
                totalCost: 0,
                totalRevenue: 0,
                profitableOrders: 0,
                lossOrders: 0,
                profitMargin: 0
            };
        } catch (error) {
            console.error('Error calculating profit/loss:', error);
            throw error;
        }
    }

    // Get product performance metrics
    static async getProductPerformance() {
        try {
            const result = await Order.aggregate([
                {
                    $group: {
                        _id: '$productName',
                        totalQuantity: { $sum: '$quantity' },
                        totalRevenue: { $sum: '$totalAmount' },
                        totalProfit: { $sum: '$profit' },
                        averageProfit: { $avg: '$profit' },
                        orderCount: { $sum: 1 }
                    }
                },
                {
                    $project: {
                        productName: '$_id',
                        totalQuantity: 1,
                        totalRevenue: 1,
                        totalProfit: 1,
                        averageProfit: 1,
                        orderCount: 1,
                        profitMargin: {
                            $multiply: [
                                { $divide: ['$totalProfit', '$totalRevenue'] },
                                100
                            ]
                        }
                    }
                },
                { $sort: { totalProfit: -1 } }
            ]);

            return result;
        } catch (error) {
            console.error('Error getting product performance:', error);
            throw error;
        }
    }

    // Get daily revenue and profit trends
    static async getDailyTrends(days = 30) {
        try {
            const startDate = new Date();
            startDate.setDate(startDate.getDate() - days);

            const result = await Order.aggregate([
                {
                    $match: {
                        createdAt: { $gte: startDate }
                    }
                },
                {
                    $group: {
                        _id: {
                            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
                        },
                        revenue: { $sum: '$totalAmount' },
                        profit: { $sum: '$profit' },
                        orderCount: { $sum: 1 }
                    }
                },
                {
                    $project: {
                        date: '$_id',
                        revenue: 1,
                        profit: 1,
                        orderCount: 1,
                        profitMargin: {
                            $multiply: [
                                { $divide: ['$profit', '$revenue'] },
                                100
                            ]
                        }
                    }
                },
                { $sort: { date: 1 } }
            ]);

            return result;
        } catch (error) {
            console.error('Error getting daily trends:', error);
            throw error;
        }
    }

    // Get financial alerts based on thresholds
    static async getFinancialAlerts(settings) {
        try {
            const alerts = [];
            const profitLoss = await this.calculateProfitLoss();
            const productPerformance = await this.getProductPerformance();

            // Check overall profit margin
            if (profitLoss.profitMargin < settings.minimumProfitMargin) {
                alerts.push({
                    type: 'warning',
                    message: `Overall profit margin (${profitLoss.profitMargin.toFixed(2)}%) is below minimum threshold (${settings.minimumProfitMargin}%)`,
                    severity: 'high'
                });
            }

            // Check for products with negative profit margins
            productPerformance.forEach(product => {
                if (product.profitMargin < 0) {
                    alerts.push({
                        type: 'danger',
                        message: `Product ${product.productName} has negative profit margin (${product.profitMargin.toFixed(2)}%)`,
                        severity: 'high'
                    });
                }
            });

            // Check for significant revenue decline
            const trends = await this.getDailyTrends(7); // Last 7 days
            if (trends.length >= 2) {
                const latestRevenue = trends[trends.length - 1].revenue;
                const previousRevenue = trends[trends.length - 2].revenue;
                const revenueDrop = ((previousRevenue - latestRevenue) / previousRevenue) * 100;

                if (revenueDrop > 20) { // Alert if revenue drops by more than 20%
                    alerts.push({
                        type: 'warning',
                        message: `Revenue has dropped by ${revenueDrop.toFixed(2)}% compared to previous day`,
                        severity: 'medium'
                    });
                }
            }

            return alerts;
        } catch (error) {
            console.error('Error generating financial alerts:', error);
            throw error;
        }
    }
}

module.exports = FinancialAnalysis;

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Finance server running on http://localhost:${PORT}`);
});
