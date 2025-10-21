import mongoose from "mongoose";

const ProductSchema = new mongoose.Schema(
  {
    images: [
      {
        url: { type: String, required: true }, // Cloudinary secure URL
        public_id: { type: String, required: true }, // Cloudinary public ID
      },
    ],
    title: { type: String, required: true },
    description: { type: String },
    category: { type: String },
    brand: { type: String },
    price: { type: Number, required: true },
    salePrice: { type: Number },
    totalStock: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Product =
  mongoose.models.Product || mongoose.model("Product", ProductSchema);
