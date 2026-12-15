import express from "express";
const router = express.Router();

import addItem, {readItem, readSingleItem } from "../controllers/itemcontroller.js";
import { requireAdmin } from "../middleware/authorization.js";

router.post("/additem", requireAdmin, addItem);
router.get("/readitem",readItem);
router.post("/readsingleitem",readSingleItem);

export default router;