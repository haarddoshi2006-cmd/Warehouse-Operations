const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Calculate Profit or Loss
app.post('/calculate-profit', (req, res) => {
    const { units, price, cost } = req.body;
    const revenue = units * price;
    const totalCost = units * cost;
    const profit = revenue - totalCost;

    res.json({ revenue, totalCost, profit });
});

// Calculate Simple Interest
app.post('/calculate-simple-interest', (req, res) => {
    const { principal, rate, time } = req.body;
    const interest = (principal * rate * time) / 100;
    res.json({ interest });
});

// Calculate Compound Interest
app.post('/calculate-compound-interest', (req, res) => {
    const { principal, rate, time, frequency } = req.body;
    const amount = principal * Math.pow((1 + rate / (100 * frequency)), frequency * time);
    const interest = amount - principal;
    res.json({ interest, amount });
});

// Start Server
app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
