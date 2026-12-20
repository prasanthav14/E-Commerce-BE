import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.SERVER_URL = "http://localhost:4000";

const { default: authRouter } = await import("../routes/authrouter.js");
const { default: itemRouter } = await import("../routes/itemrouter.js");
const { default: payRouter } = await import("../routes/payrouter.js");
const { default: historyRouter } = await import("../routes/purchasehistoryrouter.js");
const models = await import("../models/db.js");

test("authorization and record ownership", async t => {
    const app = express();
    let clearedSessions = 0;
    let destroyedSessions = 0;
    app.use(express.json());
    app.use((req, res, next) => {
        const role = req.get("x-test-role");
        req.user = role ? { email: "user@example.test", isAdmin: role === "admin" } : undefined;
        req.isAuthenticated = () => Boolean(req.user);
        req.logOut = (options, callback) => callback(null);
        req.sessionStore = { clear: () => { clearedSessions++; } };
        req.session = { destroy: callback => { destroyedSessions++; callback(null); } };
        next();
    });
    app.use("/auth", authRouter);
    app.use("/item", itemRouter);
    app.use("/pay", payRouter);
    app.use("/purchasehistory", historyRouter);

    const server = await new Promise(resolve => {
        const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, method, role, body) => {
        const response = await fetch(base + path, {
            method,
            headers: { "content-type": "application/json", ...(role ? { "x-test-role": role } : {}) },
            ...(body ? { body: JSON.stringify(body) } : {})
        });
        return { status: response.status, body: await response.json() };
    };

    await t.test("protects admin, payment and history routes", async () => {
        const adminRoutes = [
            ["/auth/authorize", "GET"], ["/auth/allusers", "GET"],
            ["/auth/admin", "POST"], ["/auth/admin", "PATCH"], ["/item/additem", "POST"]
        ];
        for (const [path, method] of adminRoutes) {
            assert.equal((await request(path, method)).status, 401, path);
            assert.equal((await request(path, method, "user")).status, 403, path);
        }
        for (const path of ["/pay/orders", "/pay/paymentstatus", "/pay/booking", "/pay/bookingpaymentstatus",
            "/purchasehistory/gethistory", "/purchasehistory/getbookinghistory",
            "/purchasehistory/getsinglebookinghistory"]) {
            assert.equal((await request(path, "POST")).status, 401, path);
        }
        assert.equal((await request("/auth/authorize", "GET", "admin")).status, 200);
        assert.equal((await request("/auth/admin", "POST", "admin", { emailId: { $ne: null } })).status, 400);
        assert.equal((await request("/auth/admin", "PATCH", "admin", {
            email: "user@example.test", entrySelect: "email", entry: "other@example.test"
        })).status, 400);
        assert.equal((await request("/auth/admin", "PATCH", "admin", {
            email: "user@example.test", entrySelect: "isAdmin", entry: "invalid"
        })).status, 400);
    });

    await t.test("logout destroys only the current session", async () => {
        assert.equal((await request("/auth/logout", "POST", "user")).status, 200);
        assert.equal(destroyedSessions, 1);
        assert.equal(clearedSessions, 0);
    });

    await t.test("limits history to its owner and allows admin searches", async () => {
        const records = [
            { email: "user@example.test", order_id: "own", razorpayOrderId: "own", date: "2026-01-01" },
            { email: "other@example.test", order_id: "other", razorpayOrderId: "other", date: "2026-01-01" }
        ];
        const historyModels = [models.default, models.successPaymentItems,
            models.failedBookingPayments, models.successBookingPayments];
        const originals = historyModels.map(model => model.find);
        t.after(() => historyModels.forEach((model, index) => { model.find = originals[index]; }));
        historyModels.forEach(model => {
            model.find = async query => records.filter(record =>
                Object.entries(query).every(([key, value]) => record[key] === value));
        });

        for (const path of ["/purchasehistory/gethistory", "/purchasehistory/getbookinghistory"]) {
            assert.equal((await request(path, "POST", "user", { entrySelect: "email", entry: "other@example.test" })).status, 403);
            assert.equal((await request(path, "POST", "user", { entrySelect: "date", entry: "2026-01-01" })).status, 403);
            assert.equal((await request(path, "POST", "admin", { entrySelect: "email", entry: { $ne: null } })).status, 400);
            assert.equal((await request(path, "POST", "user", { entrySelect: "email", entry: "user@example.test" })).body.length, 2);
            assert.equal((await request(path, "POST", "admin", { entrySelect: "date", entry: "2026-01-01" })).body.length, 4);
        }
        const path = "/purchasehistory/getsinglebookinghistory";
        assert.equal((await request(path, "POST", "user", { orderid: "other" })).body.length, 0);
        assert.equal((await request(path, "POST", "user", { orderid: "own" })).body.length, 2);
        assert.equal((await request(path, "POST", "admin", { orderid: "other" })).body.length, 2);
        assert.equal((await request(path, "POST", "user", { orderid: { $ne: null } })).status, 400);
    });

    await t.test("rejects payment status without an order", async () => {
        for (const path of ["/pay/paymentstatus", "/pay/bookingpaymentstatus"]) {
            const result = await request(path, "POST", "user", { status: true, email: "other@example.test" });
            assert.equal(result.status, 400);
        }
    });
});
