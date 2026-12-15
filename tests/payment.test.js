import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import Razorpay from "razorpay";
import { itemDetails, paymentOrders, successPaymentItems, successBookingPayments } from "../models/db.js";
import payRouter from "../routes/payrouter.js";

test("payment pricing and verification", async t => {
    process.env.RAZORPAY_KEY_ID = "test-key";
    process.env.RAZORPAY_KEY_SECRET = "test-secret";
    const orders = [];
    const saved = new Map();
    const inventory = [
        { refId: "speaker", subCategory: "Speaker", price: 1800, paSystem: true },
        { refId: "speaker2", subCategory: "Speaker", price: 2200, paSystem: true }
    ];
    let gatewayPayment;
    let nextOrder = 0;
    const original = {
        addResources: Razorpay.prototype.addResources,
        find: itemDetails.find, create: paymentOrders.create, findOne: paymentOrders.findOne,
        rentalSave: successPaymentItems.findOneAndUpdate,
        bookingSave: successBookingPayments.findOneAndUpdate
    };
    Razorpay.prototype.addResources = function () {
        this.orders = { create: async options => ({ id: `order_${++nextOrder}`, ...options }) };
        this.payments = { fetch: async () => gatewayPayment };
    };
    itemDetails.find = async query => query.refId
        ? inventory.filter(item => query.refId.$in.includes(item.refId)) : inventory;
    paymentOrders.create = async data => {
        const order = { ...data, _id: new mongoose.Types.ObjectId() };
        orders.push(order);
        return order;
    };
    paymentOrders.findOne = async query => orders.find(order =>
        Object.entries(query).every(([key, value]) => order[key] === value));
    const save = async (query, update) => {
        const id = String(query._id);
        if (!saved.has(id)) saved.set(id, update.$setOnInsert);
        return saved.get(id);
    };
    successPaymentItems.findOneAndUpdate = save;
    successBookingPayments.findOneAndUpdate = save;
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
        req.user = { email: req.get("x-email") || "owner@example.test" };
        req.isAuthenticated = () => true;
        next();
    });
    app.use("/pay", payRouter);
    const server = await new Promise(resolve => {
        const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        Razorpay.prototype.addResources = original.addResources;
        itemDetails.find = original.find;
        paymentOrders.create = original.create;
        paymentOrders.findOne = original.findOne;
        successPaymentItems.findOneAndUpdate = original.rentalSave;
        successBookingPayments.findOneAndUpdate = original.bookingSave;
        delete process.env.RAZORPAY_KEY_ID;
        delete process.env.RAZORPAY_KEY_SECRET;
    });
    const post = async (path, body, email) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/pay/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", ...(email ? { "x-email": email } : {}) },
            body: JSON.stringify(body)
        });
        return { status: response.status, body: await response.json() };
    };
    const signature = (orderId, paymentId) => crypto.createHmac("sha256", "test-secret")
        .update(`${orderId}|${paymentId}`).digest("hex");
    const rental = { cart: [{ id: "speaker", qty: 2 }], paymentType: "Advance Payment", amount: 900 };

    await t.test("prices cart from inventory and rejects tampering", async () => {
        assert.equal((await post("orders", { ...rental, amount: 1 })).status, 409);
        assert.equal((await post("orders", { ...rental, cart: [{ id: "speaker", qty: -1 }] })).status, 400);
        assert.equal((await post("orders", { ...rental, cart: [{ id: "missing", qty: 2 }] })).status, 400);
        const result = await post("orders", rental);
        assert.equal(result.status, 200);
        assert.equal(result.body.amount, 90000);
        assert.deepEqual(orders[0].cart, [{ id: "speaker", qty: 2 }]);
    });

    await t.test("checks owner, signature, captured status and gateway amount before saving", async () => {
        const orderId = orders[0].orderId;
        const data = { status: true, razorpayOrderId: orderId, razorpayPaymentId: "pay_1",
            razorpaySignature: signature(orderId, "pay_1"), email: "attacker", amount: 1, cart: [] };
        gatewayPayment = { id: "pay_1", order_id: orderId, status: "captured", amount: 90000, currency: "INR" };
        assert.equal((await post("paymentstatus", data, "other@example.test")).status, 404);
        assert.equal((await post("paymentstatus", { ...data, razorpaySignature: "0".repeat(64) })).status, 400);
        gatewayPayment.status = "authorized";
        assert.equal((await post("paymentstatus", data)).status, 400);
        gatewayPayment.status = "captured";
        gatewayPayment.amount = 1;
        assert.equal((await post("paymentstatus", data)).status, 400);
        gatewayPayment.amount = 90000;
        gatewayPayment.order_id = "order_other";
        assert.equal((await post("paymentstatus", data)).status, 400);
        gatewayPayment.order_id = orderId;
        assert.equal((await post("paymentstatus", data)).status, 200);
        assert.equal((await post("paymentstatus", data)).status, 200);
        assert.equal(saved.size, 1);
        const record = [...saved.values()][0];
        assert.equal(record.email, "owner@example.test");
        assert.equal(record.amount, 900);
        assert.deepEqual(record.cart, rental.cart);
    });

    await t.test("prices booking averages from inventory and verifies its payment", async () => {
        const bookingData = { contactData: { fName: "Demo" }, bookingItems: {
            eventName: "Event", items: [{ category: "PA System", subCategory: "Speaker", qty: "2", price: 1 }]
        } };
        const payload = { bookingData, paymentType: "Full Payment", amount: 4000 };
        assert.equal((await post("booking", { ...payload, amount: 2 })).status, 409);
        assert.equal((await post("booking", { ...payload, bookingData: {
            ...bookingData, bookingItems: { ...bookingData.bookingItems,
                items: [...bookingData.bookingItems.items, ...bookingData.bookingItems.items] }
        } })).status, 400);
        const result = await post("booking", payload);
        assert.equal(result.status, 200);
        const orderId = result.body.id;
        assert.equal(result.body.amount, 400000);
        assert.equal(orders[1].bookingData.bookingItems.items[0].price, 2000);
        gatewayPayment = { id: "pay_2", order_id: orderId, status: "captured", amount: 400000, currency: "INR" };
        assert.equal((await post("bookingpaymentstatus", {
            status: true, razorpayOrderId: orderId, razorpayPaymentId: "pay_2",
            razorpaySignature: signature(orderId, "pay_2"), bookingData: {}, amount: 1
        })).status, 200);
        assert.equal([...saved.values()][1].bookingData.bookingItems.items[0].price, 2000);
    });
});
