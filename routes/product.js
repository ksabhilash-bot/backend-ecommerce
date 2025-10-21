import express from "express";
import { adminRouteProtect, protect } from "../middleware/auth.js";
import {
  createProduct,
  deleteAllProducts,
  deleteProduct,
  getProducts,
  updateProduct,
} from "../controllers/productController.js";

const router = express.Router();

router.get("/", protect,getProducts);
router.post("/", adminRouteProtect, createProduct);
router.put("/:id", adminRouteProtect, updateProduct);

router.delete("/deleteAllProducts", adminRouteProtect, deleteAllProducts);
router.delete("/:id", adminRouteProtect, deleteProduct);

export default router;
