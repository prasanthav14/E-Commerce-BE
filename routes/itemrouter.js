import express from "express";
const router = express.Router();

import addItem, {readItem, readSingleItem, uploadItemImage } from "../controllers/itemcontroller.js";
import { requireAdmin } from "../middleware/authorization.js";

const parseImage = express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "5mb" });
router.post("/image", requireAdmin, (req, res, next) => {
    parseImage(req, res, error => {
        if (error?.type === "entity.too.large") {
            return res.status(413).json({ status: false, message: "Image must be 5 MB or smaller" });
        }
        next(error);
    });
}, uploadItemImage);
router.post("/additem", requireAdmin, addItem);
router.get("/readitem",readItem);
router.post("/readsingleitem",readSingleItem);

export default router;