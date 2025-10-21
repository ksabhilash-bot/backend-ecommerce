import mongoose from "mongoose";

const razorpayPaymentSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true, 
    },
    razorpayOrderId: {
      type: String,
      required: true,
      unique: true, 
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      index: true, 
    },
    razorpaySignature: { type: String },
    amount: {
      type: Number,
      required: true,
      min: 0, 
    },
    currency: {
      type: String,
      default: "INR", 
      enum: ["INR", "USD", "EUR"],
    },
    status: {
      type: String,
      enum: ["created", "paid", "failed", "refunded"], // Added refunded for future
      default: "created",
    },
    refundStatus: {
      type: String,
      enum: ["none", "requested", "processed", "failed"],
      default: "none",
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Index for common queries
razorpayPaymentSchema.index({ status: 1, createdAt: -1 });
razorpayPaymentSchema.index({ createdAt: -1 });

// Virtual for formatted amount (in rupees)
razorpayPaymentSchema.virtual("amountInRupees").get(function () {
  return this.amount; // Since amount is already in rupees in your code
});

// Method to check if payment is successful
razorpayPaymentSchema.methods.isSuccessful = function () {
  return this.status === "paid" && this.razorpayPaymentId;
};

export const RazorpayPayment =
  mongoose.models.RazorpayPayment ||
  mongoose.model("RazorpayPayment", razorpayPaymentSchema);
