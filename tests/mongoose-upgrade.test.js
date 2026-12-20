import test from "node:test";
import assert from "node:assert/strict";
import passport from "passport";
import { itemDetails, userDetails } from "../models/db.js";
import addItem, { readItem, readSingleItem } from "../controllers/itemcontroller.js";
import readcartitems from "../controllers/cartcontroller.js";

process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.SERVER_URL = "http://localhost:4000";
const { allUsers, checkUser, addAdmin } = await import("../controllers/authgetcontroller.js");

function response() {
    return {
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

test("inventory and cart handlers use promise-based Mongoose operations", async t => {
    const items = [{ refId: "speaker" }];
    const find = t.mock.method(itemDetails, "find", async (...args) => {
        assert.equal(args.length, 1);
        return items;
    });
    t.mock.method(itemDetails, "findOne", async (...args) => {
        assert.deepEqual(args, [{ refId: "speaker" }]);
        return items[0];
    });
    t.mock.method(itemDetails, "create", async (...args) => {
        assert.equal(args.length, 1);
        return args[0];
    });

    let res = response();
    await addItem({ body: { ModelName: "Speaker" } }, res);
    assert.equal(res.statusCode, 200);
    res = response();
    await readItem({}, res);
    assert.deepEqual(res.body, items);
    res = response();
    await readSingleItem({ body: { id: "speaker" } }, res);
    assert.deepEqual(res.body, items[0]);
    res = response();
    await readcartitems({ body: { ids: ["speaker"] } }, res);
    assert.deepEqual(res.body, items);

    find.mock.mockImplementation(async () => { throw new Error("database unavailable"); });
    res = response();
    await readcartitems({ body: { ids: ["speaker"] } }, res);
    assert.equal(res.statusCode, 403);
});

test("user administration handles promise-based queries and errors", async t => {
    const user = { email: "user@example.test", isAdmin: false };
    const find = t.mock.method(userDetails, "find", async (...args) => {
        assert.deepEqual(args, [{}]);
        return [user];
    });
    t.mock.method(userDetails, "findOne", async (...args) => {
        assert.deepEqual(args, [{ email: user.email }]);
        return user;
    });
    t.mock.method(userDetails, "findOneAndUpdate", async (...args) => {
        assert.deepEqual(args, [{ email: user.email }, { isAdmin: true }]);
        return user;
    });

    let res = response();
    await allUsers({}, res);
    assert.deepEqual(res.body, [user]);
    res = response();
    await checkUser({ body: { emailId: user.email } }, res);
    assert.deepEqual(res.body, { status: true, user });
    res = response();
    await addAdmin({ body: { email: user.email, entrySelect: "isAdmin", entry: true } }, res);
    assert.equal(res.statusCode, 200);

    find.mock.mockImplementation(async () => { throw new Error("database unavailable"); });
    res = response();
    await allUsers({}, res);
    assert.equal(res.statusCode, 403);
});

test("Google login and session deserialization propagate database results and errors", async t => {
    const user = { email: "user@example.test" };
    const findOne = t.mock.method(userDetails, "findOne", async (...args) => {
        assert.deepEqual(args, [{ email: user.email }]);
        return user;
    });
    const create = t.mock.method(userDetails, "create", async data => data);
    const findById = t.mock.method(userDetails, "findById", async (...args) => {
        assert.deepEqual(args, ["user-id"]);
        return user;
    });
    const profile = { _json: { email: user.email } };
    const verify = () => new Promise(resolve => {
        passport._strategy("google")._verify("token", "refresh", profile,
            (error, result) => resolve({ error, result }));
    });
    const deserialize = () => new Promise(resolve => {
        passport.deserializeUser("user-id", (error, result) => resolve({ error, result }));
    });

    assert.equal((await verify()).result, user);
    findOne.mock.mockImplementation(async () => null);
    assert.equal((await verify()).result.email, user.email);
    assert.equal(create.mock.callCount(), 1);
    assert.equal((await deserialize()).result, user);

    const failure = new Error("database unavailable");
    findOne.mock.mockImplementation(async () => { throw failure; });
    assert.equal((await verify()).error, failure);
    findById.mock.mockImplementation(async () => { throw failure; });
    assert.equal((await deserialize()).error, failure);
});
