const { Order, FinancialSettings } = require('./server.js');  // Import both models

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
