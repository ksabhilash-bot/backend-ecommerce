import { Product } from "../models/Product.js";
import { Review } from "../models/Rating.js";
import mongoose from "mongoose";

export const createReview = async (req, res) => {
  try {
    const { productId, rating, comment } = req.body;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    // Validate product exists
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    // Check if user already reviewed this product
    const existingReview = await Review.findOne({
      product: productId,
      user: req.user._id,
    });
    if (existingReview) {
      return res.status(400).json({
        success: false,
        message: "You have already reviewed this product",
      });
    }

    // Create review
    const review = new Review({
      product: productId,
      user: req.user._id,
      rating,
      comment,
    });

    await review.save();

    // Optionally, update product's average rating
    const stats = await Review.aggregate([
      { $match: { product: product._id } },
      { $group: { _id: "$product", avgRating: { $avg: "$rating" } } },
    ]);
    if (stats.length > 0) {
      await Product.findByIdAndUpdate(product._id, {
        avgRating: stats[0].avgRating,
      });
    }

    res.status(201).json({
      success: true,
      data: review,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

//delete
export const deleteReview = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found",
      });
    }

    await review.deleteOne();

    // Optionally, update product's average rating
    const stats = await Review.aggregate([
      { $match: { product: review.product } },
      { $group: { _id: "$product", avgRating: { $avg: "$rating" } } },
    ]);
    await Product.findByIdAndUpdate(review.product, {
      avgRating: stats.length > 0 ? stats[0].avgRating : 0,
    });

    res.json({
      success: true,
      message: "Review deleted",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// GET /api/reviews/product/:productId - Fetch reviews for a product (open to all)
export const getReviewsByProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const reviews = await Review.find({ product: req.params.id })
      .populate("user", "username email") // Populate user details (exclude password)
      .sort({ createdAt: -1 }); // Newest first

    res.json({
      success: true,
      data: reviews,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};
