import { apiFor } from './apiClient.js';

export const engagementService = {
  notifications: (audience, params) =>
    apiFor(audience).get('/notifications', { params }).then((r) => r.data),
  unreadCount: (audience) =>
    apiFor(audience).get('/notifications/unread-count').then((r) => r.data.data),
  markRead: (audience, id) =>
    apiFor(audience).post(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllRead: (audience) =>
    apiFor(audience).post('/notifications/read-all').then((r) => r.data.data),

  createTicket: (audience, payload) =>
    apiFor(audience).post('/support/tickets', payload).then((r) => r.data.data),
  createNoShowDispute: (payload) =>
    apiFor('customer').post('/support/tickets/no-show-dispute', payload).then((r) => r.data.data),
  myTickets: (audience, params) =>
    apiFor(audience).get('/support/tickets', { params }).then((r) => r.data),
  getTicket: (audience, id) =>
    apiFor(audience).get(`/support/tickets/${id}`).then((r) => r.data.data),
  replyTicket: (audience, id, message) =>
    apiFor(audience).post(`/support/tickets/${id}/messages`, { message }).then((r) => r.data.data),
  closeTicket: (audience, id) =>
    apiFor(audience).post(`/support/tickets/${id}/close`).then((r) => r.data.data),
};
