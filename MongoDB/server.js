const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());

//Empty Array for storage
let orders = [];

// Serve Frontend HTML
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

//Get all orders
app.get('/orders', (req, res) => {
  res.json(orders); 
});

//Add a new order
app.post('/orders', (req, res) => {
  const { orderNumber, status } = req.body;
  const newOrder = { id: orders.length + 1, orderNumber, status }; // Assigning an ID manually
  orders.push(newOrder); 
  res.json({ message: 'Order added successfully', order: newOrder });
});

//Update an order status on the array
app.put('/orders/:id', (req, res) => {
  const { status } = req.body;
  const orderId = parseInt(req.params.id); 
  const order = orders.find(o => o.id === orderId); 
  
  if (order) {
    order.status = status; 
    res.json({ message: 'Order updated successfully', order });
  } else {
    res.status(404).json({ message: 'Order not found' });
  }
});

// Start the server
app.listen(3000,'localhost', () => {
	console.log('Server running on http://localhost:3000')
});