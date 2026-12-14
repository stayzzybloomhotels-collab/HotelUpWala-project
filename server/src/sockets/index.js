import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import logger from '../config/logger.js';
import { User, Vendor } from '../models/index.js';

let io = null;
export const getIO = () => io;

/** Rooms: user:<userId> (every authenticated user), vendor:<vendorId>, role:admin. Sockets must present a valid access token. */
export function initSockets(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.clientOrigins, credentials: true } });
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('AUTH_REQUIRED'));
      const p = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'hotelupwala' });
      const user = await User.findById(p.sub).select('role status tokenVersion').lean();
      if (!user || user.status !== 'active' || user.tokenVersion !== p.tv) return next(new Error('AUTH_INVALID'));
      socket.data.user = { id: String(user._id), role: user.role };
      if (['vendor', 'vendor_staff'].includes(user.role)) {
        const vendor = user.role === 'vendor_staff'
          ? await Vendor.findById(user.vendorId).select('_id').lean()
          : await Vendor.findOne({ userId: user._id }).select('_id').lean();
        socket.data.vendorId = String(vendor?._id || '');
      }
      next();
    } catch { next(new Error('AUTH_INVALID')); }
  });
  io.on('connection', (socket) => {
    const { id, role } = socket.data.user;
    socket.join(`user:${id}`);
    if (role === 'admin') socket.join('role:admin');
    if (socket.data.vendorId) socket.join(`vendor:${socket.data.vendorId}`);
    socket.emit('ready', { userId: id, role });
  });
  logger.info('Socket.IO ready');
  return io;
}
export const emitToUser = (userId, event, payload) => io?.to(`user:${userId}`).emit(event, payload);
export const emitToAdmins = (event, payload) => io?.to('role:admin').emit(event, payload);
export const emitToVendor = (vendorId, event, payload) => io?.to(`vendor:${vendorId}`).emit(event, payload);
