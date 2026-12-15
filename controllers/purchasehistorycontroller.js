import failedPaymentItems, { successPaymentItems, failedBookingPayments, successBookingPayments } from "../models/db.js";

const readHistory = async (req, res, failedModel, successModel) => {
    const { entrySelect, entry } = req.body || {};
    if (!["email", "date"].includes(entrySelect) || typeof entry !== "string" ||
        !entry.trim() || (entrySelect === "date" && Number.isNaN(new Date(entry).getTime()))) {
        return res.status(400).json({ status: false, message: "Invalid history filter" });
    }
    if (req.user.isAdmin !== true &&
        (entrySelect !== "email" || typeof req.user.email !== "string" || entry !== req.user.email)) {
        return res.status(403).json({ status: false, message: "Access denied" });
    }

    try {
        const filter = entrySelect === "email" ? { email: entry } : {};
        const data = [...await failedModel.find(filter), ...await successModel.find(filter)];
        const filtered = entrySelect === "date"
            ? data.filter(item => new Date(item.date).toDateString() === new Date(entry).toDateString())
            : data;
        return res.status(200).json(filtered.sort((a, b) => new Date(b.date) - new Date(a.date)));
    } catch (error) {
        console.log("Error fetching payment history:", error);
        return res.status(500).json({ status: false, message: "Could not fetch payment history" });
    }
};

const getHistoryData = (req, res) =>
    readHistory(req, res, failedPaymentItems, successPaymentItems);

const getBookingHistoryData = (req, res) =>
    readHistory(req, res, failedBookingPayments, successBookingPayments);

const getSingleBookingHistory = async (req, res) => {
    if (!req.body || typeof req.body.orderid !== "string" || !req.body.orderid.trim()) {
        return res.status(400).json({ status: false, message: "Order ID is required" });
    }
    if (req.user.isAdmin !== true && (typeof req.user.email !== "string" || !req.user.email)) {
        return res.status(403).json({ status: false, message: "Access denied" });
    }

    try {
        const owner = req.user.isAdmin === true ? {} : { email: req.user.email };
        const data = [
            ...await failedBookingPayments.find({ order_id: req.body.orderid, ...owner }),
            ...await successBookingPayments.find({ razorpayOrderId: req.body.orderid, ...owner })
        ];
        return res.status(200).json(data);
    } catch (error) {
        console.log("Error fetching booking history:", error);
        return res.status(500).json({ status: false, message: "Could not fetch booking history" });
    }
};

export default getHistoryData;
export { getBookingHistoryData, getSingleBookingHistory };
