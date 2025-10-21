import { Product } from "../models/Product.js";
import mongoose from "mongoose";

export const createProduct = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      brand,
      price,
      salePrice,
      totalStock,
      images, // ← This comes from frontend as [{ url, public_id }, ...]
    } = req.body;

    if (!title || !price) {
      return res.status(400).json({
        success: false,
        message: "Title and price are required",
      });
    }

    // ✅ Validate price & salePrice
    if (typeof price !== "number" || price <= 0) {
      return res.status(400).json({
        success: false,
        message: "Price must be a positive number",
      });
    }

    if (
      salePrice !== undefined &&
      (typeof salePrice !== "number" || salePrice <= 0 || salePrice >= price)
    ) {
      return res.status(400).json({
        success: false,
        message: "Sale price must be a positive number less than regular price",
      });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one image is required",
      });
    }

    for (const img of images) {
      if (!img.url || !img.public_id) {
        return res.status(400).json({
          success: false,
          message: "Each image must include 'url' and 'public_id'",
        });
      }
      // Optional: validate URL format
      try {
        new URL(img.url);
      } catch {
        return res.status(400).json({
          success: false,
          message: `Invalid image URL: ${img.url}`,
        });
      }
    }

    // ✅ Create and save product
    const newProduct = new Product({
      title,
      description,
      category,
      brand,
      price,
      salePrice: salePrice || undefined,
      totalStock: totalStock || 0,
      images, // ← Directly save what frontend sent
    });

    const savedProduct = await newProduct.save();

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      product: savedProduct,
    });
  } catch (error) {
    console.error("Error creating product:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create product",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// GET /api/products?page=1
export const getProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const products = await Product.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(); // Improves performance

    const totalProducts = await Product.countDocuments();
    const totalPages = Math.ceil(totalProducts / limit);

    res.status(200).json({
      success: true,
      data: {
        products,
        pagination: {
          currentPage: page,
          totalPages,
          totalProducts,
          hasNext: page < totalPages,
          hasPrev: page > 1,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
};

// PUT /api/products/:id
// Update a product by ID
// ======================
export const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Validate ObjectId (optional but recommended)
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    // Prevent updating _id or createdAt
    delete updateData._id;
    delete updateData.createdAt;

    // Optional: Validate images if provided
    if (updateData.images) {
      if (!Array.isArray(updateData.images)) {
        return res.status(400).json({
          success: false,
          message: "Images must be an array",
        });
      }
      for (const img of updateData.images) {
        if (!img.url || !img.public_id) {
          return res.status(400).json({
            success: false,
            message: "Each image must have 'url' and 'public_id'",
          });
        }
      }
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      updateData,
      { new: true, runValidators: true } // Return updated doc + validate
    );

    if (!updatedProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      product: updatedProduct,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Validation error",
        errors: Object.values(error.errors).map((e) => e.message),
      });
    }
    res.status(500).json({
      success: false,
      message: "Failed to update product",
    });
  }
};

// DELETE /api/products/:id
// Delete a single product
// ======================
export const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const deletedProduct = await Product.findByIdAndDelete(id);

    if (!deletedProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Product deleted successfully",
      product: deletedProduct,
    });
  } catch (error) {
    console.error("Error deleting product:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete product",
    });
  }
};

// DELETE /api/products/deleteAllProducts
// Delete ALL products
// ======================
export const deleteAllProducts = async (req, res) => {
  try {
    // 🔒 Optional: Add admin check or confirmation token in production
    // if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });

    const result = await Product.deleteMany({});

    res.status(200).json({
      success: true,
      message: `All ${result.deletedCount} products deleted successfully`,
    });
  } catch (error) {
    console.error("Error deleting all products:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete all products",
      error,
    });
  }
};
