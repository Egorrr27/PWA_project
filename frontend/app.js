const ticketsContainer = document.getElementById('ticketsList');
const filterStatus = document.getElementById('filterStatus');
const filterPriority = document.getElementById('filterPriority');
const newTicketBtn = document.getElementById('newTicketBtn');
const modal = document.getElementById('modal');
const closeModal = document.querySelector('.close');
const cancelBtn = document.getElementById('cancelBtn');
const ticketForm = document.getElementById('ticketForm');
const modalTitle = document.getElementById('modalTitle');

let currentEditId = null;
let tickets = [];
let offlineQueue = [];

const STORAGE_KEYS = {
    TICKETS: 'offline_tickets',
    QUEUE: 'offline_queue'
};

function saveToLocalStorage() {
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
}

function saveQueue() {
    localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(offlineQueue));
}

function loadFromLocalStorage() {
    const stored = localStorage.getItem(STORAGE_KEYS.TICKETS);
    if (stored) tickets = JSON.parse(stored);
    const storedQueue = localStorage.getItem(STORAGE_KEYS.QUEUE);
    if (storedQueue) offlineQueue = JSON.parse(storedQueue);
}

function renderTickets() {
    const statusVal = filterStatus.value;
    const priorityVal = filterPriority.value;
    
    let filtered = tickets.filter(ticket => {
        if (statusVal !== 'all' && ticket.status !== statusVal) return false;
        if (priorityVal !== 'all' && ticket.priority !== priorityVal) return false;
        return true;
    });
    
    if (filtered.length === 0) {
        ticketsContainer.innerHTML = '<div class="empty">Нет заявок. Создайте новую!</div>';
        return;
    }
    
    ticketsContainer.innerHTML = filtered.map(ticket => `
        <div class="ticket-card" data-status="${ticket.status}">
            <div class="ticket-title">${escapeHtml(ticket.title)}</div>
            <div class="ticket-description">${escapeHtml(ticket.description)}</div>
            <div class="ticket-meta">
                <span class="status-badge ${ticket.status}">${getStatusText(ticket.status)}</span>
                <span class="priority-badge ${ticket.priority}">${getPriorityText(ticket.priority)}</span>
            </div>
            <div class="card-buttons">
                <button class="edit-btn" data-id="${ticket.id}">Редактировать</button>
                <button class="delete-btn" data-id="${ticket.id}">Удалить</button>
            </div>
        </div>
    `).join('');
    
    document.querySelectorAll('.edit-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = parseInt(btn.dataset.id);
            openEditModal(id);
        });
    });
    
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = parseInt(btn.dataset.id);
            if (confirm('Удалить заявку?')) {
                await deleteTicketById(id);
            }
        });
    });
}

function getPriorityText(p) {
    if (p === 'low') return 'Низкий';
    if (p === 'medium') return 'Средний';
    return 'Высокий';
}

function getStatusText(s) {
    if (s === 'new') return 'Новая';
    if (s === 'in_progress') return 'В работе';
    return 'Выполнено';
}

function escapeHtml(str) {
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

async function syncQueue() {
    if (!navigator.onLine || offlineQueue.length === 0) return;
    const queueCopy = [...offlineQueue];
    offlineQueue = [];
    saveQueue();
    
    for (let action of queueCopy) {
        try {
            const { method, url, body, tempId } = action;
            const options = { method, headers: { 'Content-Type': 'application/json' } };
            if (body) options.body = JSON.stringify(body);
            const res = await fetch(url, options);
            if (!res.ok) throw new Error();
            
            if (method === 'POST' && tempId) {
                const newTicket = await res.json();
                const index = tickets.findIndex(t => t.id === tempId);
                if (index !== -1) tickets[index] = { ...newTicket, id: newTicket.id };
                saveToLocalStorage();
                for (let a of offlineQueue) {
                    if (a.tempId === tempId) a.tempId = newTicket.id;
                    if (a.url && a.url.includes(tempId)) a.url = a.url.replace(tempId, newTicket.id);
                }
                saveQueue();
            }
        } catch (err) {
            offlineQueue.unshift(action);
            saveQueue();
            break;
        }
    }
    if (offlineQueue.length === 0) await fetchTicketsFromServer();
    renderTickets();
}

async function fetchTicketsFromServer() {
    if (!navigator.onLine) return;
    try {
        const res = await fetch('/api/tickets');
        if (res.ok) {
            tickets = await res.json();
            saveToLocalStorage();
            renderTickets();
        }
    } catch (err) {
        console.warn(err);
    }
}

async function addTicketToServer(ticket) {
    const newTicketObj = {
        ...ticket,
        id: Date.now(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    
    if (!navigator.onLine) {
        tickets.push(newTicketObj);
        saveToLocalStorage();
        offlineQueue.push({
            method: 'POST',
            url: '/api/tickets',
            body: { title: ticket.title, description: ticket.description, priority: ticket.priority, status: ticket.status },
            tempId: newTicketObj.id
        });
        saveQueue();
        renderTickets();
        return;
    }
    
    try {
        const res = await fetch('/api/tickets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ticket)
        });
        if (res.ok) {
            const serverTicket = await res.json();
            tickets.push(serverTicket);
            saveToLocalStorage();
            renderTickets();
        } else {
            throw new Error();
        }
    } catch (err) {
        tickets.push(newTicketObj);
        saveToLocalStorage();
        offlineQueue.push({
            method: 'POST',
            url: '/api/tickets',
            body: { title: ticket.title, description: ticket.description, priority: ticket.priority, status: ticket.status },
            tempId: newTicketObj.id
        });
        saveQueue();
        renderTickets();
    }
}

async function updateTicketOnServer(id, updatedData) {
    const index = tickets.findIndex(t => t.id === id);
    if (index === -1) return;
    const oldTicket = tickets[index];
    const updatedTicket = { ...oldTicket, ...updatedData, updatedAt: new Date().toISOString() };
    tickets[index] = updatedTicket;
    saveToLocalStorage();
    renderTickets();
    
    if (!navigator.onLine) {
        offlineQueue.push({
            method: 'PATCH',
            url: `/api/tickets/${id}`,
            body: updatedData
        });
        saveQueue();
        return;
    }
    
    try {
        const res = await fetch(`/api/tickets/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedData)
        });
        if (!res.ok) throw new Error();
        const serverUpdated = await res.json();
        tickets[index] = serverUpdated;
        saveToLocalStorage();
        renderTickets();
    } catch (err) {
        offlineQueue.push({
            method: 'PATCH',
            url: `/api/tickets/${id}`,
            body: updatedData
        });
        saveQueue();
    }
}

async function deleteTicketById(id) {
    tickets = tickets.filter(t => t.id !== id);
    saveToLocalStorage();
    renderTickets();
    
    if (!navigator.onLine) {
        offlineQueue.push({ method: 'DELETE', url: `/api/tickets/${id}` });
        saveQueue();
        return;
    }
    
    try {
        const res = await fetch(`/api/tickets/${id}`, { method: 'DELETE' });
        if (!res.ok && res.status !== 204) throw new Error();
        await syncQueue();
    } catch (err) {
        offlineQueue.push({ method: 'DELETE', url: `/api/tickets/${id}` });
        saveQueue();
    }
}

function openCreateModal() {
    currentEditId = null;
    modalTitle.innerText = 'Создать заявку';
    document.getElementById('title').value = '';
    document.getElementById('description').value = '';
    document.getElementById('priority').value = 'medium';
    document.getElementById('status').value = 'new';
    modal.classList.remove('hidden');
}

function openEditModal(id) {
    const ticket = tickets.find(t => t.id === id);
    if (!ticket) return;
    currentEditId = id;
    modalTitle.innerText = 'Редактировать заявку';
    document.getElementById('title').value = ticket.title;
    document.getElementById('description').value = ticket.description;
    document.getElementById('priority').value = ticket.priority;
    document.getElementById('status').value = ticket.status;
    modal.classList.remove('hidden');
}

function closeModalWindow() {
    modal.classList.add('hidden');
    currentEditId = null;
}

ticketForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('title').value.trim();
    const description = document.getElementById('description').value.trim();
    const priority = document.getElementById('priority').value;
    const status = document.getElementById('status').value;
    
    if (!title || !description) {
        alert('Заполните заголовок и описание');
        return;
    }
    const ticketData = { title, description, priority, status };
    
    if (currentEditId === null) {
        await addTicketToServer(ticketData);
    } else {
        await updateTicketOnServer(currentEditId, ticketData);
    }
    closeModalWindow();
});

newTicketBtn.addEventListener('click', openCreateModal);
closeModal.addEventListener('click', closeModalWindow);
cancelBtn.addEventListener('click', closeModalWindow);
window.addEventListener('click', (e) => {
    if (e.target === modal) closeModalWindow();
});

filterStatus.addEventListener('change', () => renderTickets());
filterPriority.addEventListener('change', () => renderTickets());

function updateNetworkStatus() {
    const onlineSpan = document.querySelector('#networkStatus .online');
    const offlineSpan = document.querySelector('#networkStatus .offline');
    if (navigator.onLine) {
        onlineSpan.classList.remove('hidden');
        offlineSpan.classList.add('hidden');
        syncQueue().then(fetchTicketsFromServer);
    } else {
        onlineSpan.classList.add('hidden');
        offlineSpan.classList.remove('hidden');
    }
}

window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

async function init() {
    loadFromLocalStorage();
    renderTickets();
    updateNetworkStatus();
    if (navigator.onLine) {
        await syncQueue();
        await fetchTicketsFromServer();
    }
}

init();