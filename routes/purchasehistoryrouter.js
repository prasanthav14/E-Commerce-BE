import express from "express";
const router = express.Router();

import getHistoryData, {getBookingHistoryData, getSingleBookingHistory} from "../controllers/purchasehistorycontroller.js";
import { requireAuthentication } from "../middleware/authorization.js";

router.use(requireAuthentication);

router.post("/gethistory",getHistoryData);
router.post("/getbookinghistory",getBookingHistoryData);
router.post("/getsinglebookinghistory",getSingleBookingHistory);

export default router;