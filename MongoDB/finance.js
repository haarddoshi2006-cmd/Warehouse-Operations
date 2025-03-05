const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Route to test server
app.get('/', (req, res) => {
    res.send('Financial Backend is running');
});

// Calculate Profit
app.post('/calculate-profit', (req, res) => {
    const { units, price, cost } = req.body;
    if (!units || !price || !cost) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    const revenue = units * price;
    const totalCost = units * cost;
    const profit = revenue - totalCost;
    res.json({ revenue, totalCost, profit });
});

// Calculate Loss
app.post('/calculate-loss', (req, res) => {
    const { cost, sellingPrice, units } = req.body;
    if (!cost || !sellingPrice || !units) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    const totalCost = cost * units;
    const totalSellingPrice = sellingPrice * units;
    const loss = totalCost > totalSellingPrice ? totalCost - totalSellingPrice : 0;
    res.json({ totalCost, totalSellingPrice, loss });
});

// Calculate Simple Interest
app.post('/calculate-simple-interest', (req, res) => {
    const { principal, rate, time } = req.body;
    if (!principal || !rate || !time) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    const interest = (principal * rate * time) / 100;
    res.json({ interest });
});

// Calculate Compound Interest
app.post('/calculate-compound-interest', (req, res) => {
    const { principal, rate, time, frequency } = req.body;
    if (!principal || !rate || !time || !frequency) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    
    // Convert rate to decimal and calculate compound interest
    const r = rate / 100;
    const n = frequency; // number of times interest is compounded per year
    const amount = principal * Math.pow(1 + (r/n), n * time);
    const compoundInterest = amount - principal;
    
    res.json({ 
        amount: Number(amount.toFixed(2)), 
        compoundInterest: Number(compoundInterest.toFixed(2))
    });
});

// Start Server
app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
    console.log('Press Ctrl+C to stop the server');
});
