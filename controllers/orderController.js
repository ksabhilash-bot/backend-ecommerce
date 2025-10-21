// ============================================
// controllers/orderController.js
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { RazorpayPayment } from "../models/Razorpayment.js";
import Razorpay from "razorpay";
import crypto from "crypto";
import publishEmail from "../services/rabbitmq.js";
import dotenv from "dotenv";

dotenv.config();

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// STEP 1: Create Razorpay order (before payment)
export const createRazorpayOrder = async (req, res) => {
  try {
    const { products } = req.body;
    const userId = req.user._id;

    if (!products || products.length === 0) {
      return res.status(400).json({ message: "No products in cart" });
    }

    // Validate products and calculate total
    let totalAmount = 0;
    const orderProducts = [];

    for (const item of products) {
      const product = await Product.findById(item.product);

      if (!product) {
        return res
          .status(404)
          .json({ message: `Product ${item.product} not found` });
      }

      const quantity = item.quantity || 1;
      const price = product.price;

      orderProducts.push({
        product: product._id,
        quantity,
        price,
      });

      totalAmount += price * quantity;
    }

    // Create order in database with pending status
    const order = await Order.create({
      user: userId,
      products: orderProducts,
      totalAmount,
      paymentStatus: "pending",
      orderStatus: "processing",
    });

    // Create Razorpay order
    const razorpayOrder = await razorpay.orders.create({
      amount: totalAmount * 100, // amount in paise
      currency: "INR",
      receipt: `order_${order._id}`,
      notes: {
        orderId: order._id.toString(),
        userId: userId.toString(),
      },
    });

    // Store razorpay order details
    await RazorpayPayment.create({
      order: order._id,
      razorpayOrderId: razorpayOrder.id,
      amount: totalAmount * 100,
      status: "created",
    });

    res.status(201).json({
      success: true,
      orderId: order._id,
      razorpayOrderId: razorpayOrder.id,
      amount: totalAmount,
      currency: "INR",
      key: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.error("Create order error:", error);
    res.status(500).json({ message: error.message });
  }
};

// STEP 2: Verify payment (after payment on frontend)
export const verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId,
    } = req.body;

    // Verify signature
    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign) {
      // Payment is valid - Update payment record
      await RazorpayPayment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id },
        {
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          status: "paid",
        }
      );

      // Update order payment status
      const order = await Order.findByIdAndUpdate(
        orderId,
        { paymentStatus: "paid" },
        { new: true }
      )
        .populate("products.product")
        .populate("user");

      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }

      // Send order confirmation email via RabbitMQ
      await publishEmail({
        to: order.user.email,
        subject: "Order Confirmation - Your order has been placed! 🎉",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #4CAF50;">✅ Order Confirmed!</h2>
            <p>Hi ${order.user.name},</p>
            <p>Thank you for your order! Your payment has been received and your order is being processed.</p>
            
            <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0;">Order Details</h3>
              <p><strong>Order ID:</strong> ${order._id}</p>
              <p><strong>Order Date:</strong> ${new Date(
                order.createdAt
              ).toLocaleDateString()}</p>
              <p><strong>Total Amount:</strong> ₹${order.totalAmount}</p>
              <p><strong>Payment Status:</strong> <span style="color: #4CAF50;">PAID</span></p>
            </div>

            <h3>Products:</h3>
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background-color: #f5f5f5;">
                  <th style="padding: 10px; text-align: left; border: 1px solid #ddd;">Product</th>
                  <th style="padding: 10px; text-align: center; border: 1px solid #ddd;">Qty</th>
                  <th style="padding: 10px; text-align: right; border: 1px solid #ddd;">Price</th>
                </tr>
              </thead>
              <tbody>
                ${order.products
                  .map(
                    (item) => `
                  <tr>
                    <td style="padding: 10px; border: 1px solid #ddd;">${item.product.name}</td>
                    <td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${item.quantity}</td>
                    <td style="padding: 10px; text-align: right; border: 1px solid #ddd;">₹${item.price}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>

            <p style="margin-top: 30px;">We'll send you shipping updates as your order progresses.</p>
            <p style="color: #666; font-size: 14px;">If you have any questions, please contact our support team.</p>
            
            <hr style="margin: 30px 0; border: none; border-top: 1px solid #ddd;">
            <p style="color: #999; font-size: 12px; text-align: center;">Thank you for shopping with us!</p>
          </div>
        `,
      });

      res.status(200).json({
        success: true,
        message: "Payment verified successfully",
        order,
      });
    } else {
      // Payment verification failed
      await RazorpayPayment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id },
        { status: "failed" }
      );

      await Order.findByIdAndUpdate(orderId, { paymentStatus: "failed" });

      res.status(400).json({
        success: false,
        message: "Invalid payment signature",
      });
    }
  } catch (error) {
    console.error("Payment verification error:", error);
    res.status(500).json({ message: error.message });
  }
};

// Get user's orders
export const getUserOrders = async (req, res) => {
  try {
    const userId = req.user._id;

    const orders = await Order.find({ user: userId })
      .populate("products.product")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get single order
export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    const order = await Order.findById(id)
      .populate("products.product")
      .populate("user", "name email");

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Check authorization
    if (order.user._id.toString() !== userId.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to access this order" });
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Cancel order

export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    // Find the order and populate user
    const order = await Order.findById(id).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Check authorization
    if (order.user._id.toString() !== userId.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to cancel this order" });
    }

    // Check if order can be cancelled
    if (
      order.orderStatus === "delivered" ||
      order.orderStatus === "cancelled"
    ) {
      return res
        .status(400)
        .json({ message: `Cannot cancel ${order.orderStatus} order` });
    }

    if (order.orderStatus === "shipped") {
      return res
        .status(400)
        .json({ message: "Cannot cancel shipped order. Contact support." });
    }

    // Find the associated Razorpay payment
    const payment = await RazorpayPayment.findOne({
      order: order._id,
      status: "paid",
    });

    let refundDetails = null;
    if (payment && payment.isSuccessful()) {
      try {
        // Initiate refund through Razorpay
        const refund = await razorpay.payments.refund(
          payment.razorpayPaymentId,
          {
            amount: payment.amount * 100, // Razorpay expects amount in paise
            speed: "normal", // Can be "normal" or "optimum"
            notes: {
              reason: "Order cancelled by user",
              orderId: order._id.toString(),
            },
          }
        );

        // Update payment record with refund details
        payment.refundStatus = "processed";
        payment.status = "refunded";
        await payment.save();

        refundDetails = {
          refundId: refund.id,
          amount: refund.amount / 100, // Convert back to rupees
          status: refund.status,
          createdAt: new Date(refund.created_at * 1000).toLocaleString(),
        };
      } catch (refundError) {
        // Update payment record to reflect refund failure
        payment.refundStatus = "failed";
        await payment.save();
        console.error("Refund failed:", refundError);
        return res.status(500).json({ message: "Refund processing failed" });
      }
    }

    // Update order status to cancelled
    order.orderStatus = "cancelled";
    await order.save();

    // Send cancellation email with refund details
    const emailContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #f44336;">Order Cancelled</h2>
          <p>Hi ${order.user.name},</p>
          <p>Your order has been cancelled as requested.</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Order ID:</strong> ${order._id}</p>
            <p><strong>Amount:</strong> ₹${order.totalAmount}</p>
            <p><strong>Cancelled At:</strong> ${new Date().toLocaleString()}</p>
            ${
              refundDetails
                ? `
              <p><strong>Refund ID:</strong> ${refundDetails.refundId}</p>
              <p><strong>Refund Amount:</strong> ₹${refundDetails.amount}</p>
              <p><strong>Refund Status:</strong> ${refundDetails.status}</p>
              `
                : ""
            }
          </div>
          
          <p>${
            refundDetails
              ? "Your refund has been processed and will be credited within 5-7 business days."
              : "If you paid for this order, the refund will be processed within 5-7 business days."
          }</p>
          <p style="color: #666;">If you have any questions, please contact our support team.</p>
        </div>
      `;

    // Send cancellation email
    await publishEmail({
      to: order.user.email,
      subject: "Order Cancelled",
      html: emailContent,
    });

    res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
      order,
      refund: refundDetails,
    });
  } catch (error) {
    console.error("Cancel order error:", error);
    res.status(500).json({ message: error.message });
  }
};

// ========== ADMIN CONTROLLERS ==========

// Get all orders (admin)
export const getAllOrders = async (req, res) => {
  try {
    const { status, paymentStatus, page = 1, limit = 20 } = req.query;

    const query = {};
    if (status) query.orderStatus = status;
    if (paymentStatus) query.paymentStatus = paymentStatus;

    const orders = await Order.find(query)
      .populate("products.product")
      .populate("user", "name email")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const count = await Order.countDocuments(query);

    res.status(200).json({
      success: true,
      orders,
      totalPages: Math.ceil(count / limit),
      currentPage: Number(page),
      total: count,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update order status (admin)
export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { orderStatus } = req.body;

    const validStatuses = ["processing", "shipped", "delivered", "cancelled"];

    if (!validStatuses.includes(orderStatus)) {
      return res.status(400).json({ message: "Invalid order status" });
    }

    const order = await Order.findByIdAndUpdate(
      id,
      { orderStatus },
      { new: true }
    )
      .populate("products.product")
      .populate("user");

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Send status update email
    await publishEmail({
      to: order.user.email,
      subject: `Order Status Updated - ${orderStatus.toUpperCase()}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #2196F3;">📦 Order Status Update</h2>
          <p>Hi ${order.user.name},</p>
          <p>Your order status has been updated!</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Order ID:</strong> ${order._id}</p>
            <p><strong>New Status:</strong> <span style="color: #4CAF50; text-transform: uppercase; font-weight: bold;">${orderStatus}</span></p>
            <p><strong>Updated At:</strong> ${new Date().toLocaleString()}</p>
          </div>
          
          ${
            orderStatus === "delivered"
              ? '<p style="color: #4CAF50; font-weight: bold;">🎉 Your order has been delivered! We hope you enjoy your purchase.</p>'
              : "<p>We'll keep you updated as your order progresses.</p>"
          }
          
          <p style="color: #666;">Track your order anytime by logging into your account.</p>
        </div>
      `,
    });

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Delete order (admin)
export const deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;

    const order = await Order.findByIdAndDelete(id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Delete associated payment record
    await RazorpayPayment.findOneAndDelete({ order: id });

    res.status(200).json({
      success: true,
      message: "Order deleted successfully",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get order statistics (admin)
export const getOrderStats = async (req, res) => {
  try {
    const totalOrders = await Order.countDocuments();
    const pendingOrders = await Order.countDocuments({
      orderStatus: "processing",
    });
    const deliveredOrders = await Order.countDocuments({
      orderStatus: "delivered",
    });
    const cancelledOrders = await Order.countDocuments({
      orderStatus: "cancelled",
    });

    const totalRevenue = await Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } },
    ]);

    res.status(200).json({
      success: true,
      stats: {
        totalOrders,
        pendingOrders,
        deliveredOrders,
        cancelledOrders,
        totalRevenue: totalRevenue[0]?.total || 0,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
