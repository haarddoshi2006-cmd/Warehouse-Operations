const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());

// Connect to MongoDB
mongoose.connect('mongodb://127.0.0.1:27017/ordersDB', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const db = mongoose.connection;
db.once('open', () => console.log('Connected to MongoDB'));

// Order Schema
const orderSchema = new mongoose.Schema({
  orderNumber: String,
  status: String, // "Pending" or "Completed"
});

const Order = mongoose.model('Order', orderSchema);

// Serve Frontend HTML
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// API to Get All Orders
app.get('/orders', async (req, res) => {
  const orders = await Order.find();
  res.json(orders);
});

// API to Add New Order
app.post('/orders', async (req, res) => {
  const { orderNumber, status } = req.body;
  const newOrder = new Order({ orderNumber, status });
  await newOrder.save();
  res.json({ message: 'Order added successfully' });
});

// API to Update Order Status
app.put('/orders/:id', async (req, res) => {
  const { status } = req.body;
  await Order.findByIdAndUpdate(req.params.id, { status });
  res.json({ message: 'Order updated successfully' });
});

// Start Server
app.listen(3000, () => console.log('Server running on http://localhost:3000'));

