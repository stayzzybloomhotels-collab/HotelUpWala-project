import { adminApi } from "./apiClient.js";

const crud = (resource) => ({
  list: (params) =>
    adminApi.get(`/admin/${resource}`, { params }).then((r) => r.data),
  get: (id) =>
    adminApi.get(`/admin/${resource}/${id}`).then((r) => r.data.data),
  create: (payload) =>
    adminApi.post(`/admin/${resource}`, payload).then((r) => r.data.data),
  update: (id, payload) =>
    adminApi
      .patch(`/admin/${resource}/${id}`, payload)
      .then((r) => r.data.data),
  remove: (id) =>
    adminApi.delete(`/admin/${resource}/${id}`).then((r) => r.data.data),
  uploadImage: (id, file, onUploadProgress) => {
    const fd = new FormData();
    fd.append("image", file);
    return adminApi
      .post(`/admin/${resource}/${id}/image`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress,
      })
      .then((r) => r.data.data);
  },
  removeImage: (id) =>
    adminApi.delete(`/admin/${resource}/${id}/image`).then((r) => r.data.data),
});

export const adminService = {
  dashboard: (config = {}) => adminApi.get("/admin/dashboard", config).then((r) => r.data.data),

  // Vendors
  listVendors: (params, config = {}) =>
    adminApi.get("/admin/vendors", { params, ...config }).then((r) => r.data),
  getVendor: (id) =>
    adminApi.get(`/admin/vendors/${id}`).then((r) => r.data.data),
  getVendorKycDocument: (vendorId, docId) =>
    adminApi.get(`/admin/vendors/${vendorId}/kyc/documents/${docId}`, {
      responseType: "blob",
    }),
  getVendorBank: (vendorId) =>
    adminApi.get(`/admin/vendors/${vendorId}/bank`).then((r) => r.data.data),
  reviewVendorKyc: (vendorId, payload) =>
    adminApi
      .patch(`/admin/vendors/${vendorId}/kyc`, payload)
      .then((r) => r.data.data),
  approveVendor: (vendorId, verifyKyc = false) =>
    adminApi
      .post(`/admin/vendors/${vendorId}/approve`, { verifyKyc })
      .then((r) => r.data.data),
  rejectVendor: (vendorId, reason) =>
    adminApi
      .post(`/admin/vendors/${vendorId}/reject`, { reason })
      .then((r) => r.data.data),
  suspendVendor: (vendorId, reason) =>
    adminApi
      .post(`/admin/vendors/${vendorId}/suspend`, { reason })
      .then((r) => r.data.data),
  reactivateVendor: (vendorId) =>
    adminApi
      .post(`/admin/vendors/${vendorId}/reactivate`)
      .then((r) => r.data.data),
  setVendorCommission: (vendorId, payload) =>
    adminApi
      .patch(`/admin/vendors/${vendorId}/commission`, payload)
      .then((r) => r.data.data),
  decideVendorProfileChange: (vendorId, requestId, decision, reason) =>
    adminApi
      .post(`/admin/vendors/${vendorId}/profile-change-requests/${requestId}/${decision}`, reason ? { reason } : {})
      .then((r) => r.data.data),
  listVendorBankChangeRequests: () =>
    adminApi.get('/admin/vendors/bank-change-requests').then((r) => r.data.data),
  getVendorBankChangeProof: (vendorId, requestId) =>
    adminApi.get(`/admin/vendors/${vendorId}/bank-change-requests/${requestId}/proof`, { responseType: 'blob' }),
  decideVendorBankChange: (vendorId, requestId, decision, reason) =>
    adminApi.post(`/admin/vendors/${vendorId}/bank-change-requests/${requestId}/${decision}`, reason ? { reason } : {}).then((r) => r.data.data),

  // Hotels
  listHotels: (params, config = {}) =>
    adminApi.get("/admin/hotels", { params, ...config }).then((r) => r.data),
  getHotel: (id) =>
    adminApi.get(`/admin/hotels/${id}`).then((r) => r.data.data),
  updateHotel: (id, payload) =>
    adminApi.patch(`/admin/hotels/${id}`, payload).then((r) => r.data.data),
  uploadHotelImages: (id, files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return adminApi.post(`/admin/hotels/${id}/images`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data.data);
  },
  deleteHotelImage: (id, imageId) =>
    adminApi.delete(`/admin/hotels/${id}/images/${imageId}`).then((r) => r.data.data),
  arrangeHotelImages: (id, payload) =>
    adminApi.patch(`/admin/hotels/${id}/images`, payload).then((r) => r.data.data),
  listHotelChangeRequests: () =>
    adminApi.get('/admin/hotels/change-requests').then((r) => r.data.data),
  decideHotelChangeRequest: (hotelId, requestId, decision, reason) =>
    adminApi.post(`/admin/hotels/${hotelId}/change-requests/${requestId}/${decision}`, reason ? { reason } : {}).then((r) => r.data.data),
  approveHotel: (id) =>
    adminApi.post(`/admin/hotels/${id}/approve`).then((r) => r.data.data),
  rejectHotel: (id, reason) =>
    adminApi
      .post(`/admin/hotels/${id}/reject`, { reason })
      .then((r) => r.data.data),
  suspendHotel: (id, reason) =>
    adminApi
      .post(`/admin/hotels/${id}/suspend`, { reason })
      .then((r) => r.data.data),
  reactivateHotel: (id) =>
    adminApi.post(`/admin/hotels/${id}/reactivate`).then((r) => r.data.data),
  setHotelFeatured: (id, featured, order) =>
    adminApi
      .patch(`/admin/hotels/${id}/featured`, { featured, ...(order !== undefined ? { order } : {}) })
      .then((r) => r.data.data),
  setHotelPublicVisibility: (id, visible) =>
    adminApi
      .patch(`/admin/hotels/${id}/visibility`, { visible })
      .then((r) => r.data.data),
  clearHotelReviewFlag: (id) =>
    adminApi
      .post(`/admin/hotels/${id}/clear-review-flag`)
      .then((r) => r.data.data),

  // Customers
  listCustomers: (params) =>
    adminApi.get("/admin/customers", { params }).then((r) => r.data),
  getCustomer: (id) =>
    adminApi.get(`/admin/customers/${id}`).then((r) => r.data.data),
  blockCustomer: (id, reason) =>
    adminApi
      .post(`/admin/customers/${id}/block`, { reason })
      .then((r) => r.data.data),
  unblockCustomer: (id) =>
    adminApi.post(`/admin/customers/${id}/unblock`).then((r) => r.data.data),

  // Bookings
  listBookings: (params, config = {}) =>
    adminApi.get("/admin/bookings", { params, ...config }).then((r) => r.data),
  getBooking: (id) =>
    adminApi.get(`/admin/bookings/${id}`).then((r) => r.data.data),
  cancelBooking: (id, payload) =>
    adminApi
      .post(`/admin/bookings/${id}/cancel`, payload)
      .then((r) => r.data.data),
  decideCancellationRequest: (id, payload) =>
    adminApi
      .post(`/admin/bookings/${id}/cancellation-request`, payload)
      .then((r) => r.data.data),
  manualRefund: (id, payload) =>
    adminApi
      .post(`/admin/bookings/${id}/refund`, payload)
      .then((r) => r.data.data),

  // Payments & Refunds
  listPayments: (params, config = {}) =>
    adminApi.get("/admin/payments", { params, ...config }).then((r) => r.data),
  reconcilePayments: () =>
    adminApi.post("/admin/payments/reconcile").then((r) => r.data.data),
  listRefunds: (params) =>
    adminApi.get("/admin/refunds", { params }).then((r) => r.data),
  retryRefund: (id) =>
    adminApi.post(`/admin/refunds/${id}/retry`).then((r) => r.data.data),

  // Payouts & Ledger
  listPayouts: (params) =>
    adminApi.get("/admin/payouts", { params }).then((r) => r.data),
  getPayout: (id) =>
    adminApi.get(`/admin/payouts/${id}`).then((r) => r.data.data),
  approvePayout: (id, adminNote) =>
    adminApi
      .post(`/admin/payouts/${id}/approve`, adminNote ? { adminNote } : {})
      .then((r) => r.data.data),
  rejectPayout: (id, reason) =>
    adminApi
      .post(`/admin/payouts/${id}/reject`, { reason })
      .then((r) => r.data.data),
  markPayoutPaid: (id, payload) =>
    adminApi
      .post(`/admin/payouts/${id}/mark-paid`, payload)
      .then((r) => r.data.data),
  markPayoutFailed: (id, reason) =>
    adminApi
      .post(`/admin/payouts/${id}/mark-failed`, { reason })
      .then((r) => r.data.data),
  vendorLedger: (vendorId, params) =>
    adminApi
      .get(`/admin/vendors/${vendorId}/ledger`, { params })
      .then((r) => r.data),

  // Reports
  getReport: (type, params, config = {}) =>
    adminApi.get(`/admin/reports/${type}`, { params, ...config }).then((r) => r.data.data),
  downloadReportCsv: (type, params) =>
    adminApi.get(`/admin/reports/${type}`, {
      params: { ...params, format: "csv" },
      responseType: "blob",
    }),

  // Content CRUD
  categories: crud("categories"),
  amenities: crud("amenities"),
  cities: crud("cities"),
  banners: crud("banners"),
  faqs: crud("faqs"),
  cmsPages: crud("cms-pages"),
  coupons: crud("coupons"),

  // Reviews
  listReviews: (params) =>
    adminApi.get("/admin/reviews", { params }).then((r) => r.data),
  approveReview: (id, note) =>
    adminApi
      .post(`/admin/reviews/${id}/approve`, note ? { note } : {})
      .then((r) => r.data.data),
  rejectReview: (id, note) =>
    adminApi
      .post(`/admin/reviews/${id}/reject`, note ? { note } : {})
      .then((r) => r.data.data),

  // Inbox & Newsletter
  listContactMessages: (params) =>
    adminApi.get("/admin/contact-messages", { params }).then((r) => r.data),
  updateContactMessage: (id, payload) =>
    adminApi
      .patch(`/admin/contact-messages/${id}`, payload)
      .then((r) => r.data.data),
  listNewsletterSubscribers: (params) =>
    adminApi.get("/admin/newsletter", { params }).then((r) => r.data),
  removeNewsletterSubscriber: (id) =>
    adminApi.delete(`/admin/newsletter/${id}`).then((r) => r.data.data),
  listTickets: (params) =>
    adminApi.get("/admin/support/tickets", { params }).then((r) => r.data),
  getTicket: (id) =>
    adminApi.get(`/admin/support/tickets/${id}`).then((r) => r.data.data),
  replyTicket: (id, message) =>
    adminApi
      .post(`/admin/support/tickets/${id}/messages`, { message })
      .then((r) => r.data.data),
  updateTicket: (id, payload) =>
    adminApi
      .patch(`/admin/support/tickets/${id}`, payload)
      .then((r) => r.data.data),

  // Notifications, Settings, Audit, Admins
  broadcastNotification: (payload) =>
    adminApi
      .post("/admin/notifications/broadcast", payload)
      .then((r) => r.data.data),
  listAnnouncements: (params) =>
    adminApi
      .get("/admin/notifications/announcements", { params })
      .then((r) => r.data.data),
  getSettings: () => adminApi.get("/admin/settings").then((r) => r.data.data),
  updateSettings: (payload) =>
    adminApi.patch("/admin/settings", payload).then((r) => r.data.data),
  setDefaultCommission: (percent) =>
    adminApi
      .patch("/admin/finance/commission", { percent })
      .then((r) => r.data.data),
  listAuditLogs: (params, config = {}) =>
    adminApi.get("/admin/audit-logs", { params, ...config }).then((r) => r.data),
  listPermissions: () =>
    adminApi.get("/admin/permissions").then((r) => r.data.data),
  listAdmins: (params) =>
    adminApi.get("/admin/admins", { params }).then((r) => r.data),
  createAdmin: (payload) =>
    adminApi.post("/admin/admins", payload).then((r) => r.data.data),
  updateAdmin: (id, payload) =>
    adminApi.patch(`/admin/admins/${id}`, payload).then((r) => r.data.data),

  // OTA framework
  listOTAProviders: (params) =>
    adminApi.get("/admin/ota/providers", { params }).then((r) => r.data),
  createOTAProvider: (payload) =>
    adminApi.post("/admin/ota/providers", payload).then((r) => r.data.data),
  updateOTAProvider: (id, payload) =>
    adminApi.patch(`/admin/ota/providers/${id}`, payload).then((r) => r.data.data),
  listOTAConnections: (params) =>
    adminApi.get("/admin/ota/connections", { params }).then((r) => r.data),
  reviewOTAConnection: (id, payload) =>
    adminApi.patch(`/admin/ota/connections/${id}`, payload).then((r) => r.data.data),

    // Google Hotels
  googleOverview: () => adminApi.get("/admin/google-hotels/overview").then((r) => r.data.data),
  googleSaveSettings: (payload) => adminApi.patch("/admin/google-hotels/settings", payload).then((r) => r.data.data),
  googleProperties: (params) => adminApi.get("/admin/google-hotels/properties", { params }).then((r) => r.data),
  googleSaveMapping: (id, payload) => adminApi.put(`/admin/google-hotels/properties/${id}/mapping`, payload).then((r) => r.data.data),
  googleRemoveMapping: (id) => adminApi.delete(`/admin/google-hotels/properties/${id}/mapping`).then((r) => r.data.data),
  googleAri: (id) => adminApi.get(`/admin/google-hotels/properties/${id}/ari`).then((r) => r.data.data),
  googleDryRun: () => adminApi.post("/admin/google-hotels/dry-run").then((r) => r.data.data),
  googleLogs: (params) => adminApi.get("/admin/google-hotels/logs", { params }).then((r) => r.data),
  
  inventoryOverview: (params) =>
+    adminApi.get("/admin/inventory/overview", { params }).then((r) => r.data),

};
