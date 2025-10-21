import express from "express";
import rateLimit from "express-rate-limit";
import {
  signup,
  verifyOTP,
  login,
  logout,
  forgotPassword,
  resetPassword,
  updateUserInfo,
} from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";

const router = express.Router();

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  message: "Too many requests from this IP, please try again later",
});

const otpLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 3, // 3 requests per minute
  message: "Too many OTP requests, please try again later",
});

router.post("/signup", authLimiter, signup);
router.post("/verify-otp", otpLimiter, verifyOTP);
router.post("/login", authLimiter, login);
router.post("/forgot-password", authLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);
router.post("/logout", protect, logout);
router.put("/update",protect,updateUserInfo)
router.delete("/delete",protect,logout) // Placeholder for delete account route
export default router;
