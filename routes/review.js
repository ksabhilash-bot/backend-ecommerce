import express from "express";
import { protect } from "../middleware/auth.js";
import {
  createReview,
  deleteReview,
  getReviewsByProduct,
} from "../controllers/reviewController.js";

const router = express.Router();

router.post("/", protect, createReview);
router.delete("/:id", protect, deleteReview);
router.get("/:id", protect, getReviewsByProduct);

export default router;
