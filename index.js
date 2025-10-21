import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.js";
import { connectRabbitMQ } from "./services/rabbitmq.js";
import ProductRoutes from "./routes/product.js";
import ReviewRoutes from "./routes/review.js";
import orderRoutes from "./routes/order.js";

dotenv.config();
const app = express();

// Middleware
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/products", ProductRoutes);
app.use("/api/order",orderRoutes)
app.use("/api/reviews", ReviewRoutes);


const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // Connect to MongoDB

    await mongoose.connect(
      process.env.MONGO_URI || "mongodb://localhost:27017/auth-system"
    );

    console.log("✅ MongoDB connected");

    // Connect to RabbitMQ
    await connectRabbitMQ();
    console.log("✅ RabbitMQ connected");

    // Only start server if both connections succeed
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1); // Exit process if any connection fails
  }
}

startServer();
