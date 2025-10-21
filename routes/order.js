// ============================================
// routes/orderRoutes.js
import express from "express";
import {
  createRazorpayOrder,
  verifyPayment,
  getUserOrders,
  getOrderById,
  cancelOrder,
  getAllOrders,
  updateOrderStatus,
  deleteOrder,
  getOrderStats,
} from "../controllers/orderController.js";
import { protect, adminRouteProtect } from "../middleware/auth.js";

const router = express.Router();

// ========== USER ROUTES ==========
router.post("/create-order", protect, createRazorpayOrder);
router.post("/verify-payment", protect, verifyPayment);
router.get("/my-orders", protect, getUserOrders);
router.get("/:id", protect, getOrderById);
router.put("/:id/cancel", protect, cancelOrder);

// ========== ADMIN ROUTES ==========
router.get("/", protect, adminRouteProtect, getAllOrders);
router.put("/:id/status", protect, adminRouteProtect, updateOrderStatus);
router.delete("/:id", protect, adminRouteProtect, deleteOrder);
router.get("/admin/stats", protect, adminRouteProtect, getOrderStats);

export default router;
