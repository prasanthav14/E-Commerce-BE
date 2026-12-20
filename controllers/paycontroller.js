import crypto from "node:crypto";
import Razorpay from "razorpay";
import { v4 as uuidv4 } from "uuid";
import failedPaymentItems, {
    successPaymentItems, successBookingPayments, failedBookingPayments, paymentOrders
} from "../models/db.js";
import { priceRental, priceBooking, PricingError } from "./paymentpricing.js";

function razorpay() {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        throw new Error("Razorpay credentials are not configured");
    }
    return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
}

async function createOrder(req, res, kind) {
    if (typeof req.user.email !== "string" || !req.user.email) {
        return res.status(403).json({ status: false, message: "User email required" });
    }
    const { paymentType, amount } = req.body || {};
    if (!["Full Payment", "Advance Payment"].includes(paymentType) ||
        typeof amount !== "number" || !Number.isFinite(amount)) {
        return res.status(400).json({ status: false, message: "Invalid payment selection" });
    }
    try {
        const priced = kind === "rental" ? await priceRental(req.body.cart) : await priceBooking(req.body.bookingData);
        const total = priced.total;
        const paise = Math.round(total * (paymentType === "Advance Payment" ? 25 : 100));
        if (!Number.isSafeInteger(paise) || paise < 10000 || paise > 1000000 ||
            (kind === "booking" && (total < 400 || total > 10000))) {
            return res.status(400).json({ status: false, message: "Payment amount is outside the permitted range" });
        }
        if (Math.round(amount * 100) !== paise) {
            return res.status(409).json({ status: false, message: "Equipment prices changed. Refresh and review your order." });
        }
        const order = await razorpay().orders.create({
            amount: paise, currency: "INR", receipt: uuidv4(),
            notes: { purpose: kind === "rental" ? "item rental" : "program booking" }
        });
        await paymentOrders.create({
            orderId: order.id, email: req.user.email, kind, amount: paise,
            paymentType, cart: priced.cart, bookingData: priced.bookingData
        });
        return res.status(200).json({ id: order.id, amount: paise, currency: "INR" });
    } catch (error) {
        if (error instanceof PricingError) {
            return res.status(400).json({ status: false, message: error.message });
        }
        console.error("Could not create payment order:", error.message || "Gateway or database error");
        return res.status(500).json({ status: false, message: "Could not create payment order" });
    }
}

async function saveStatus(req, res, kind) {
    if (typeof req.user.email !== "string" || !req.user.email) {
        return res.status(403).json({ status: false, message: "User email required" });
    }
    const body = req.body || {};
    const orderId = body.status === true ? body.razorpayOrderId : body.order_id;
    if (typeof body.status !== "boolean" || typeof orderId !== "string" || !orderId) {
        return res.status(400).json({ status: false, message: "Invalid payment status" });
    }
    try {
        const order = await paymentOrders.findOne({ orderId, email: req.user.email, kind });
        if (!order) return res.status(404).json({ status: false, message: "Payment order not found" });
        const base = {
            status: body.status, email: order.email, date: new Date().toUTCString(),
            amount: order.amount / 100, paymentType: order.paymentType,
            ...(kind === "rental" ? { cart: order.cart } : { bookingData: order.bookingData })
        };
        if (!body.status) {
            const Failed = kind === "rental" ? failedPaymentItems : failedBookingPayments;
            await Failed.create({
                ...base, order_id: orderId,
                description: typeof body.description === "string" ? body.description.slice(0, 500) : "",
                reason: typeof body.reason === "string" ? body.reason.slice(0, 500) : "",
                razorpayPaymentId: typeof body.razorpayPaymentId === "string" ? body.razorpayPaymentId : ""
            });
            return res.status(200).json({ status: true, message: "Failed payment recorded" });
        }
        if (typeof body.razorpayPaymentId !== "string" || !body.razorpayPaymentId ||
            typeof body.razorpaySignature !== "string" || !/^[a-f0-9]{64}$/i.test(body.razorpaySignature)) {
            return res.status(400).json({ status: false, message: "Invalid payment verification data" });
        }
        const client = razorpay();
        const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
            .update(`${order.orderId}|${body.razorpayPaymentId}`).digest();
        const signature = Buffer.from(body.razorpaySignature, "hex");
        if (!crypto.timingSafeEqual(expected, signature)) {
            return res.status(400).json({ status: false, message: "Payment signature verification failed" });
        }
        const payment = await client.payments.fetch(body.razorpayPaymentId);
        if (payment.id !== body.razorpayPaymentId || payment.order_id !== order.orderId ||
            payment.status !== "captured" || payment.amount !== order.amount || payment.currency !== "INR") {
            return res.status(400).json({ status: false, message: "Payment could not be verified" });
        }
        const Success = kind === "rental" ? successPaymentItems : successBookingPayments;
        const saved = await Success.findOneAndUpdate(
            { _id: order._id },
            { $setOnInsert: { ...base, razorpayOrderId: order.orderId,
                razorpayPaymentId: payment.id, razorpaySignature: body.razorpaySignature } },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );
        if (saved.razorpayPaymentId !== payment.id) {
            return res.status(409).json({ status: false, message: "Order already recorded with another payment" });
        }
        return res.status(200).json({ status: true, message: "Payment verified" });
    } catch (error) {
        console.error("Could not verify or record payment:", error.message || "Gateway or database error");
        return res.status(500).json({ status: false, message: "Could not verify or record payment" });
    }
}

const ordersRoute = (req, res) => createOrder(req, res, "rental");
const bookingRoute = (req, res) => createOrder(req, res, "booking");
const statusRoute = (req, res) => saveStatus(req, res, "rental");
const bookingstatusRoute = (req, res) => saveStatus(req, res, "booking");

export default ordersRoute;
export { statusRoute, bookingRoute, bookingstatusRoute };
