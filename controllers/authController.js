import jwt from "jsonwebtoken";
import User from "../models/User.js";
import TempUser from "../models/TempUser.js";
import OTP from "../models/OTP.js";
import publishEmail from "../services/rabbitmq.js";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
dotenv.config();

const JWT_SECRET =
  process.env.JWT_SECRET || "your-secret-key-change-in-production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// Generate OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function emailregex(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({
      success: false,
      message: "Invalid email format",
    });
  }
}

// Create and send JWT token
function signToken(userId) {
  return jwt.sign({ id: userId }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

function createSendToken(user, statusCode, res) {
  const token = signToken(user._id);

  const cookieOptions = {
    expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  };

  res.cookie("jwt", token, cookieOptions);

  user.password = undefined; // Remove password from output

  res.status(statusCode).json({
    success: true,
    token,
    user,
  });
}

// Send OTP email
async function sendOTPEmail(email, otp) {
  await publishEmail({
    to: email,
    subject: "Verify Your Email - OTP",
    html: `
      <h2>Email Verification</h2>
      <p>Your OTP for email verification is: <strong>${otp}</strong></p>
      <p>This OTP will expire in 5 minutes.</p>
      <p>If you didn't request this, please ignore this email.</p>
    `,
  });
}

//send password reset email
async function sendPasswordReset(email, otp) {
  await publishEmail({
    to: email,
    subject: "reset Your Password - OTP",
    html: `
      <h2>Password Reset</h2>
      <p>Your OTP for password reset is: <strong>${otp}</strong></p>
      <p>This OTP will expire in 5 minutes.</p>
      <p>If you didn't request this, please ignore this email.</p>
    `,
  });
}

// Signup
export const signup = async (req, res) => {
  try {
    const { email, password, name, address } = req.body;
    emailregex(email);

    // Validation
    if (!email || !password || !name) {
      return res.status(400).json({
        success: false,
        message: "Please provide email, password, and name",
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "User already exists",
      });
    }

    // Check if OTP already exists (not expired)
    const existingOTP = await OTP.findOne({ email });
    if (existingOTP) {
      return res.status(400).json({
        success: false,
        message:
          "OTP already sent. Please check your email or wait for it to expire (5 minutes).",
      });
    }

    // Create temp user (update if exists, create if not)
    await TempUser.findOneAndDelete({ email }); // Remove any existing temp user
    const tempUser = await TempUser.create({
      email,
      password,
      name,

      address,
    });

    // Generate and save OTP
    const otp = generateOTP();
    await OTP.create({ email, otp });

    // Send OTP email
    await sendOTPEmail(email, otp);

    res.status(200).json({
      success: true,
      message: "OTP sent to your email. Please verify within 5 minutes.",
    });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({
      success: false,
      message: "Error during signup",
      error: error.message,
    });
  }
};

// Verify OTP
export const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;
    emailregex(email);

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and OTP",
      });
    }

    // Find OTP
    const otpDoc = await OTP.findOne({ email, otp });
    if (!otpDoc) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP",
      });
    }

    // Find temp user
    const tempUser = await TempUser.findOne({ email });
    if (!tempUser) {
      return res.status(400).json({
        success: false,
        message: "Signup session expired. Please signup again.",
      });
    }

    // Create permanent user
    const user = await User.create({
      email: tempUser.email,
      password: tempUser.password,
      name: tempUser.name,
      isVerified: true,
      address: tempUser.address,
    });

    // Cleanup
    await OTP.findOneAndDelete({ email });
    await TempUser.findOneAndDelete({ email });

    // Send welcome email
    await publishEmail({
      to: email,
      subject: "Welcome to Our Platform",
      html: `
        <h2>Welcome, ${user.name}!</h2>
        <p>Your account has been successfully verified.</p>
        <p>Thank you for joining us!</p>
      `,
    });

    createSendToken(user, 201, res);
  } catch (error) {
    console.error("OTP verification error:", error);
    res.status(500).json({
      success: false,
      message: "Error verifying OTP",
      error: error.message,
    });
  }
};

// Resend OTP

// Login
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    emailregex(email);

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }
    console.log("Login attempt for email:", email, password);

    // Find user
    const user = await User.findOne({ email });
    console.log("User found:", user);
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (!user.isVerified) {
      return res.status(401).json({
        success: false,
        message: "Please verify your email first",
      });
    }

    createSendToken(user, 200, res);
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      success: false,
      message: "Error during login",
      error: error.message,
    });
  }
};

//
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    emailregex(email);

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please provide your email",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "No user found with that email",
      });
    }

    const existingOTP = await OTP.findOne({ email });
    if (existingOTP) {
      return res.status(400).json({
        success: false,
        message:
          "OTP already sent. Please check your email or wait for it to expire (5 minutes).",
      });
    }
    //send otp to email
    const otp = generateOTP();
    await OTP.create({ email, otp });
    await sendPasswordReset(email, otp);

    return res.status(200).json({
      success: true,
      message: "OTP sent to your email. Please verify within 5 minutes.",
    });
  } catch (error) {
    console.log("forgot password error:", error);
    return res.status(500).json({
      success: false,
      message: "Error during forgot password",
      error: error.message,
    });
  }
};

//reset password

export const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    emailregex(email);

    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Please provide email, OTP, and new password",
      });
    }

    const otpDoc = await OTP.findOne({ email, otp });
    if (!otpDoc) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "No user found with that email",
      });
    }
    const hashedPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedPassword;
    await user.save();
    await otpDoc.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Password reset successful",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500).json({
      success: false,
      message: "Error during password reset",
      error: error.message,
    });
  }
};

// Logout
export const logout = (req, res) => {
  res.cookie("jwt", "loggedout", {
    expires: new Date(0),
    httpOnly: true,
  });

  res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};
