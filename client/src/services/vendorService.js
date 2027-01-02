import { vendorApi } from './apiClient.js';

export const vendorService = {
  // Profile & KYC
  getProfile: () => vendorApi.get('/vendor/profile').then((r) => r.data.data),
  updateProfile: (payload) => vendorApi.patch('/vendor/profile', payload).then((r) => r.data.data),
  uploadLogo: (file, onUploadProgress) => {
    const fd = new FormData();
    fd.append('image', file);
    return vendorApi
      .post('/vendor/profile/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
      })
      .then((r) => r.data.data);
  },
  kycStatus: () => vendorApi.get('/vendor/kyc/status').then((r) => r.data.data),
  saveKycDetails: (payload) => vendorApi.put('/vendor/kyc/details', payload).then((r) => r.data.data),
  requestBankChange: (payload, proof) => {
    const fd = new FormData();
    Object.entries(payload).forEach(([key, value]) => { if (value !== undefined && value !== '') fd.append(key, value); });
    fd.append('proof', proof);
    return vendorApi.post('/vendor/bank-change-requests', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data.data);
  },
  withdrawBankChange: (id) => vendorApi.delete(`/vendor/bank-change-requests/${id}`).then((r) => r.data.data),
  uploadKycDocument: (type, file, onUploadProgress) => {
    const fd = new FormData();
    fd.append('type', type);
    fd.append('document', file);
    return vendorApi
      .post('/vendor/kyc/documents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
      })
      .then((r) => r.data.data);
  },
  deleteKycDocument: (id) => vendorApi.delete(`/vendor/kyc/documents/${id}`).then((r) => r.data.data),
  submitKyc: () => vendorApi.post('/vendor/kyc/submit').then((r) => r.data.data),

  // Staff
  listStaff: (params) => vendorApi.get('/vendor/staff', { params }).then((r) => r.data),
  createStaff: (payload) => vendorApi.post('/vendor/staff', payload).then((r) => r.data.data),
  updateStaff: (id, payload) =>
    vendorApi.patch(`/vendor/staff/${id}`, payload).then((r) => r.data.data),
  removeStaff: (id) =>
    vendorApi.delete(`/vendor/staff/${id}`).then((r) => r.data.data),

  // Dashboard
  dashboard: (params, config = {}) => vendorApi.get('/vendor/dashboard', { params, ...config }).then((r) => r.data.data),
  analytics: (params, config = {}) => vendorApi.get('/vendor/analytics', { params, ...config }).then((r) => r.data.data),

  // Hotels
  listHotels: (params, config = {}) => vendorApi.get('/vendor/hotels', { params, ...config }).then((r) => r.data),
  getHotel: (id) => vendorApi.get(`/vendor/hotels/${id}`).then((r) => r.data.data),
  createHotel: (payload) => vendorApi.post('/vendor/hotels', payload).then((r) => r.data.data),
  updateHotel: (id, payload) => vendorApi.patch(`/vendor/hotels/${id}`, payload).then((r) => r.data.data),
  updateFacilitiesRules: (id, payload) =>
    vendorApi.patch(`/vendor/hotels/${id}/facilities-rules`, payload).then((r) => r.data.data),
  requestHotelChange: (id, changes) => vendorApi.post(`/vendor/hotels/${id}/change-requests`, { changes }).then((r) => r.data.data),
  withdrawHotelChange: (id, requestId) => vendorApi.delete(`/vendor/hotels/${id}/change-requests/${requestId}`).then((r) => r.data.data),
  setHotelActive: (id, active) =>
    vendorApi.patch(`/vendor/hotels/${id}/active`, { active }).then((r) => r.data.data),
  deleteHotel: (id) => vendorApi.delete(`/vendor/hotels/${id}`).then((r) => r.data.data),
  uploadHotelImages: (id, files, onUploadProgress) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('images', f));
    return vendorApi
      .post(`/vendor/hotels/${id}/images`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
      })
      .then((r) => r.data.data);
  },
  requestHotelImageChange: (id, files, onUploadProgress) => {
    const fd = new FormData();
    Array.from(files).forEach((file) => fd.append('images', file));
    return vendorApi.post(`/vendor/hotels/${id}/change-requests/images`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress,
    }).then((r) => r.data.data);
  },
  arrangeHotelImages: (id, payload) =>
    vendorApi.patch(`/vendor/hotels/${id}/images`, payload).then((r) => r.data.data),
  deleteHotelImage: (id, imageId) =>
    vendorApi.delete(`/vendor/hotels/${id}/images/${imageId}`).then((r) => r.data.data),
  submitHotel: (id) => vendorApi.post(`/vendor/hotels/${id}/submit`).then((r) => r.data.data),

  // Rooms & Inventory
  listRooms: (hotelId) => vendorApi.get(`/vendor/hotels/${hotelId}/rooms`).then((r) => r.data.data),
  createRoom: (hotelId, payload) =>
    vendorApi.post(`/vendor/hotels/${hotelId}/rooms`, payload).then((r) => r.data.data),
  getRoom: (id) => vendorApi.get(`/vendor/rooms/${id}`).then((r) => r.data.data),
  updateRoom: (id, payload) => vendorApi.patch(`/vendor/rooms/${id}`, payload).then((r) => r.data.data),
  deleteRoom: (id) => vendorApi.delete(`/vendor/rooms/${id}`).then((r) => r.data.data),
  uploadRoomImages: (id, files, onUploadProgress) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('images', f));
    return vendorApi
      .post(`/vendor/rooms/${id}/images`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
      })
      .then((r) => r.data.data);
  },
  deleteRoomImage: (id, imageId) =>
    vendorApi.delete(`/vendor/rooms/${id}/images/${imageId}`).then((r) => r.data.data),

  getCalendar: (roomId, from, to) =>
    vendorApi.get(`/vendor/rooms/${roomId}/calendar`, { params: { from, to } }).then((r) => r.data.data),
  bulkUpdateInventory: (roomId, payload) =>
    vendorApi.put(`/vendor/rooms/${roomId}/inventory`, payload).then((r) => r.data.data),
  blockInventory: (roomId, payload) =>
    vendorApi.post(`/vendor/rooms/${roomId}/inventory/block`, payload).then((r) => r.data.data),
  unblockInventory: (roomId, payload) =>
    vendorApi.post(`/vendor/rooms/${roomId}/inventory/unblock`, payload).then((r) => r.data.data),
  hotelInventorySummary: (hotelId, date) =>
    vendorApi.get(`/vendor/hotels/${hotelId}/inventory/summary`, { params: { date } }).then((r) => r.data.data),

  // Bookings
  listBookings: (params) => vendorApi.get('/vendor/bookings', { params }).then((r) => r.data),
  getBooking: (id) => vendorApi.get(`/vendor/bookings/${id}`).then((r) => r.data.data),
  acceptBooking: (id) => vendorApi.post(`/vendor/bookings/${id}/accept`).then((r) => r.data.data),
  rejectBooking: (id, reason) =>
    vendorApi.post(`/vendor/bookings/${id}/reject`, { reason }).then((r) => r.data.data),
  checkInBooking: (id) => vendorApi.post(`/vendor/bookings/${id}/check-in`).then((r) => r.data.data),
  checkOutBooking: (id) => vendorApi.post(`/vendor/bookings/${id}/check-out`).then((r) => r.data.data),
  noShowBooking: (id) => vendorApi.post(`/vendor/bookings/${id}/no-show`).then((r) => r.data.data),
  cancelBooking: (id, reason) =>
    vendorApi.post(`/vendor/bookings/${id}/cancel`, { reason }).then((r) => r.data.data),

  // Finance
  financeSummary: (params, config = {}) =>
    vendorApi.get('/vendor/finance/summary', { params, ...config }).then((r) => r.data.data),
  financeTransactions: (params, config = {}) =>
    vendorApi.get('/vendor/finance/transactions', { params, ...config }).then((r) => r.data),
  financeStatement: (params, config = {}) =>
    vendorApi.get('/vendor/finance/statement', { params, ...config }).then((r) => r.data.data),
  downloadStatementCsv: (params) =>
    vendorApi.get('/vendor/finance/statement', { params: { ...params, format: 'csv' }, responseType: 'blob' }),
  listPayouts: (params) => vendorApi.get('/vendor/finance/payouts', { params }).then((r) => r.data),
  requestPayout: (payload) => vendorApi.post('/vendor/finance/payouts', payload).then((r) => r.data.data),
  cancelPayout: (id) => vendorApi.post(`/vendor/finance/payouts/${id}/cancel`).then((r) => r.data.data),

  // Reviews
  listReviews: (params) => vendorApi.get('/vendor/reviews', { params }).then((r) => r.data),
  replyReview: (id, text) => vendorApi.post(`/vendor/reviews/${id}/reply`, { text }).then((r) => r.data.data),

  // Promotions
  listPromotions: (params) => vendorApi.get('/vendor/promotions', { params }).then((r) => r.data),
  createPromotion: (payload) => vendorApi.post('/vendor/promotions', payload).then((r) => r.data.data),
  updatePromotion: (id, payload) =>
    vendorApi.patch(`/vendor/promotions/${id}`, payload).then((r) => r.data.data),
  deletePromotion: (id) =>
    vendorApi.delete(`/vendor/promotions/${id}`).then((r) => r.data.data),
};
