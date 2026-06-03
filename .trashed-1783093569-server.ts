import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDb, getDb } from './server/db.js';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Initialize DB
  initDb();

  // API Routes
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  
  // Dashboard Metrics Route
  app.get('/api/dashboard', (req, res) => {
    try {
      const db = getDb();
      
      const salesResult = db.prepare('SELECT SUM(final_amount) as totalSales FROM orders WHERE is_active = 1').get() as any;
      const totalSales = salesResult?.totalSales || 0;
      
      // We calculate a placeholder profit margin of 20% on actual sales
      const profit = totalSales * 0.2; 
      
      const clientsRow = db.prepare('SELECT count(id) as count FROM clients WHERE is_active = 1').get() as any;
      const clientsCount = clientsRow?.count || 0;

      const ordersRow = db.prepare("SELECT count(id) as count FROM orders WHERE status = 'pending' AND is_active = 1").get() as any;
      const pendingOrders = ordersRow?.count || 0;

      const logsRow = db.prepare('SELECT count(id) as count FROM system_logs').get() as any;
      const systemVisits = logsRow?.count || 0;
      
      const conversionRate = clientsCount > 0 ? ((clientsCount / (systemVisits || 1)) * 100).toFixed(1) : 0;

      res.json({
        metrics: {
          totalSales,
          profit,
          clientsCount,
          pendingOrders,
          conversionRate,
          systemVisits
        },
        chartData: [
          { name: 'الشهر السابق 3', sales: 0, profit: 0 },
          { name: 'الشهر السابق 2', sales: 0, profit: 0 },
          { name: 'الشهر السابق 1', sales: 0, profit: 0 },
          { name: 'الشهر الحالي', sales: totalSales, profit }
        ]
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch metrics' });
    }
  });

  // Settings Routes
  app.get('/api/settings', (req, res) => {
    try {
      const db = getDb();
      const rows = db.prepare('SELECT key, value FROM settings').all() as any[];
      const settings = rows.reduce((acc, row) => ({ ...acc, [row.key]: row.value }), {});
      res.json(settings);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch settings' });
    }
  });

  app.post('/api/settings', (req, res) => {
    try {
      const db = getDb();
      const settings = req.body;
      const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
      
      const insertMany = db.transaction((settingsObj) => {
        for (const [key, value] of Object.entries(settingsObj)) {
          stmt.run(key, String(value));
        }
      });
      
      insertMany(settings);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update settings' });
    }
  });

  // Users Routes
  app.get('/api/users', (req, res) => {
    try {
      const db = getDb();
      const users = db.prepare(`
        SELECT users.id, users.name, users.email, users.is_active, roles.name as role_name 
        FROM users 
        LEFT JOIN roles ON users.role_id = roles.id 
        WHERE users.is_active = 1
      `).all();
      res.json(users);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch users' });
    }
  });

  app.post('/api/users', (req, res) => {
    try {
      const db = getDb();
      const { name, email, password, role_id } = req.body;
      const stmt = db.prepare('INSERT INTO users (name, email, password, role_id) VALUES (?, ?, ?, ?)');
      const info = stmt.run(name, email, password, role_id || null);
      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create user' });
    }
  });

  app.put('/api/users/:id', (req, res) => {
    try {
      const db = getDb();
      const { name, email, role_id } = req.body;
      const stmt = db.prepare('UPDATE users SET name = ?, email = ?, role_id = ? WHERE id = ?');
      stmt.run(name, email, role_id || null, req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update user' });
    }
  });

  app.delete('/api/users/:id', (req, res) => {
    try {
      const db = getDb();
      const stmt = db.prepare('UPDATE users SET is_active = 0 WHERE id = ?');
      stmt.run(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete user' });
    }
  });

  app.get('/api/roles', (req, res) => {
    try {
      const db = getDb();
      const roles = db.prepare('SELECT id, name FROM roles WHERE is_active = 1').all();
      res.json(roles);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch roles' });
    }
  });

  // Clients Routes
  app.get('/api/clients', (req, res) => {
    try {
      const db = getDb();
      const clients = db.prepare('SELECT * FROM clients WHERE is_active = 1 ORDER BY id DESC').all();
      res.json(clients);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch clients' });
    }
  });

  app.post('/api/clients', (req, res) => {
    try {
      const db = getDb();
      const { name, phone, email, address } = req.body;
      const stmt = db.prepare('INSERT INTO clients (name, phone, email, address) VALUES (?, ?, ?, ?)');
      const info = stmt.run(name, phone || null, email || null, address || null);
      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create client' });
    }
  });

  app.put('/api/clients/:id', (req, res) => {
    try {
      const db = getDb();
      const { name, phone, email, address } = req.body;
      const stmt = db.prepare('UPDATE clients SET name = ?, phone = ?, email = ?, address = ? WHERE id = ?');
      stmt.run(name, phone || null, email || null, address || null, req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update client' });
    }
  });

  app.delete('/api/clients/:id', (req, res) => {
    try {
      const db = getDb();
      const stmt = db.prepare('UPDATE clients SET is_active = 0 WHERE id = ?');
      stmt.run(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete client' });
    }
  });

  // Products Routes
  app.get('/api/products', (req, res) => {
    try {
      const db = getDb();
      const products = db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY id DESC').all();
      res.json(products);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch products' });
    }
  });

  app.post('/api/products', (req, res) => {
    try {
      const db = getDb();
      const { name, description, price, stock_quantity, status, image_url } = req.body;
      const stmt = db.prepare('INSERT INTO products (name, description, price, stock_quantity, status, image_url) VALUES (?, ?, ?, ?, ?, ?)');
      const info = stmt.run(name, description || null, price || 0, stock_quantity || 0, status || 'available', image_url || null);
      res.json({ id: info.lastInsertRowid, success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create product' });
    }
  });

  app.put('/api/products/:id', (req, res) => {
    try {
      const db = getDb();
      const { name, description, price, stock_quantity, status, image_url } = req.body;
      const stmt = db.prepare('UPDATE products SET name = ?, description = ?, price = ?, stock_quantity = ?, status = ?, image_url = ? WHERE id = ?');
      stmt.run(name, description || null, price || 0, stock_quantity || 0, status || 'available', image_url || null, req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update product' });
    }
  });

  app.delete('/api/products/:id', (req, res) => {
    try {
      const db = getDb();
      const stmt = db.prepare('UPDATE products SET is_active = 0 WHERE id = ?');
      stmt.run(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete product' });
    }
  });

  // Orders Routes
  app.get('/api/orders', (req, res) => {
    try {
      const db = getDb();
      const orders = db.prepare(`
        SELECT orders.*, clients.name as client_name 
        FROM orders 
        LEFT JOIN clients ON orders.client_id = clients.id
        WHERE orders.is_active = 1 
        ORDER BY orders.id DESC
      `).all();
      res.json(orders);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch orders' });
    }
  });

  app.post('/api/orders', (req, res) => {
    try {
      const db = getDb();
      const { client_id, total_amount, items } = req.body;
      
      let orderId;
      
      const createOrder = db.transaction((orderData, orderItems) => {
        // Update client debts/purchases roughly 
        db.prepare('UPDATE clients SET total_purchases = total_purchases + ? WHERE id = ?').run(orderData.total_amount, orderData.client_id);
        
        const stmt = db.prepare('INSERT INTO orders (client_id, total_amount, final_amount, status) VALUES (?, ?, ?, ?)');
        const info = stmt.run(orderData.client_id, orderData.total_amount, orderData.total_amount, 'completed');
        orderId = info.lastInsertRowid;
        
        const itemStmt = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, unit_price, total_price) VALUES (?, ?, ?, ?, ?)');
        const updateStockStmt = db.prepare('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?');
        
        for (const item of orderItems) {
          itemStmt.run(orderId, item.product_id, item.quantity, item.price, item.quantity * item.price);
          updateStockStmt.run(item.quantity, item.product_id, item.quantity);
        }
      });
      
      createOrder({ client_id, total_amount }, items);
      
      res.json({ id: orderId, success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create order' });
    }
  });

  // Settings Routes
  app.get('/api/settings', (req, res) => {
    try {
      const db = getDb();
      const settingsRows = db.prepare('SELECT key, value FROM settings').all();
      const settingsObj: Record<string, string> = {};
      settingsRows.forEach((row: any) => {
        settingsObj[row.key] = row.value;
      });
      res.json(settingsObj);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch settings' });
    }
  });

  app.post('/api/settings', (req, res) => {
    try {
      const db = getDb();
      const settings = req.body;
      const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      
      const updateSettings = db.transaction((settingsObj) => {
        for (const [key, value] of Object.entries(settingsObj)) {
          stmt.run(key, String(value));
        }
      });
      
      updateSettings(settings);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to save settings' });
    }
  });

  // Logs routes
  app.get('/api/logs', (req, res) => {
    try {
      const db = getDb();
      const logs = db.prepare(`
        SELECT system_logs.*, users.name as user_name 
        FROM system_logs 
        LEFT JOIN users ON users.id = system_logs.user_id 
        ORDER BY system_logs.id DESC 
        LIMIT 50
      `).all();
      res.json(logs);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch logs' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
