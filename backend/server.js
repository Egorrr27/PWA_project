const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data', 'tickets.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

if (!fs.existsSync(path.join(__dirname, 'data'))) {
    fs.mkdirSync(path.join(__dirname, 'data'));
}
if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2));
}

const readTickets = () => {
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data);
};

const writeTickets = (tickets) => {
    fs.writeFileSync(DATA_FILE, JSON.stringify(tickets, null, 2));
};

app.get('/api/tickets', (req, res) => {
    try {
        const tickets = readTickets();
        res.json(tickets);
    } catch (err) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

app.post('/api/tickets', (req, res) => {
    const { title, description, priority, status } = req.body;
    if (!title || typeof title !== 'string' || title.trim() === '') {
        return res.status(400).json({ error: 'Поле title обязательно' });
    }
    if (!description || typeof description !== 'string') {
        return res.status(400).json({ error: 'Поле description обязательно' });
    }
    const validPriorities = ['low', 'medium', 'high'];
    const validStatuses = ['new', 'in_progress', 'done'];
    if (!validPriorities.includes(priority)) {
        return res.status(400).json({ error: 'priority должен быть low/medium/high' });
    }
    if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: 'status должен быть new/in_progress/done' });
    }

    const tickets = readTickets();
    const newTicket = {
        id: Date.now(),
        title: title.trim(),
        description: description.trim(),
        priority,
        status,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    tickets.push(newTicket);
    writeTickets(tickets);
    res.status(201).json(newTicket);
});

app.patch('/api/tickets/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const { title, description, priority, status } = req.body;
    const tickets = readTickets();
    const index = tickets.findIndex(t => t.id === id);
    if (index === -1) {
        return res.status(404).json({ error: 'Заявка не найдена' });
    }

    if (title !== undefined) tickets[index].title = title.trim();
    if (description !== undefined) tickets[index].description = description.trim();
    if (priority !== undefined) {
        if (!['low', 'medium', 'high'].includes(priority)) {
            return res.status(400).json({ error: 'Неверный priority' });
        }
        tickets[index].priority = priority;
    }
    if (status !== undefined) {
        if (!['new', 'in_progress', 'done'].includes(status)) {
            return res.status(400).json({ error: 'Неверный status' });
        }
        tickets[index].status = status;
    }
    tickets[index].updatedAt = new Date().toISOString();
    writeTickets(tickets);
    res.json(tickets[index]);
});

app.delete('/api/tickets/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const tickets = readTickets();
    const newTickets = tickets.filter(t => t.id !== id);
    if (newTickets.length === tickets.length) {
        return res.status(404).json({ error: 'Заявка не найдена' });
    }
    writeTickets(newTickets);
    res.status(204).send();
});

app.listen(PORT, () => {
    console.log(`Сервер запущен на http://localhost:${PORT}`);
});