import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, min: 1, max: 5, enum: [1, 2, 3, 4, 5] },
    comment: { type: String },
  },
  { timestamps: true }
);

export const Review =
  mongoose.models.Review || mongoose.model("Review", reviewSchema);
