import { itemDetails } from "../models/db.js";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const imageTypes = {
    "image/jpeg": { extension: "jpg", matches: data => data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
    "image/png": { extension: "png", matches: data => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
    "image/webp": { extension: "webp", matches: data => data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP" }
};

const uploadItemImage = async (req, res) => {
    const contentType = req.get("content-type")?.split(";")[0].trim().toLowerCase();
    const imageType = imageTypes[contentType];
    if (!imageType || !Buffer.isBuffer(req.body) || !imageType.matches(req.body)) {
        return res.status(400).json({ status: false, message: "A valid JPEG, PNG or WebP image is required" });
    }

    const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_BUCKET } = process.env;
    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_BUCKET) {
        console.error("Supabase storage is not configured");
        return res.status(503).json({ status: false, message: "Image storage is not configured" });
    }

    try {
        const storage = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
            auth: { persistSession: false, autoRefreshToken: false }
        }).storage.from(SUPABASE_BUCKET);
        const path = `items/${randomUUID()}.${imageType.extension}`;
        const { error } = await storage.upload(path, req.body, { contentType, upsert: false });
        if (error) throw error;
        const { data } = storage.getPublicUrl(path);
        return res.status(200).json({ status: true, imageUrl: data.publicUrl });
    } catch (error) {
        console.error("Image upload failed:", error.message);
        return res.status(500).json({ status: false, message: "Image upload failed" });
    }
};

const addItem = async (req, res) => {

    const itemObj = {
        refId: new Date().toUTCString(),
        modelName: req.body.ModelName,
        subCategory: req.body.SubCategory,
        brand: req.body.Brand,
        breif: req.body.Breif,
        power: req.body.Power,
        price: req.body.Price,
        imageUrl: req.body.ImageUrl,
        onStage: req.body.onStage,
        openStage: req.body.OpenStage,
        paSystem: req.body.PaSystem,
        illuminary: req.body.Illuminary,
        powerSystem: req.body.PowerSystem
    }

    try {
        await itemDetails.create(itemObj);
        console.log("new item added")
        res.status(200).json({ "status": true, "message": "Items uploaded success" })
    } catch (err) {
        console.log("error @ create new item: ");
        console.log(err)
        res.status(500).json({ "status": false, "message": "Items uploading failed" })
    }
}

const readItem = async (req, res) => {
    // express.request.body
    // const itemObj = req.body;
    // console.log(req.body)

    try {
        const items = await itemDetails.find({});
        console.log("items downloaded sussessfully")
        res.status(200).json(items)
    } catch (err) {
        console.log("error query @ readitem: ");
        console.log(err);
        res.status(403).json({ "status": false, "message": "Items download failed" })
    }
}

const readSingleItem = async (req, res) => {
    // express.request.body
    // const refId = req.body;
    // console.log(req.body.id);
    try {
        const item = await itemDetails.findOne({ "refId": req.body.id });
        console.log("single item downloaded sussessfully")
        res.status(200).json(item)
    } catch (err) {
        console.log("error query @ read single item: ");
        console.log(err);
        res.status(403).json({ "status": false, "message": "single item download failed" })
    }
}

export default addItem;
export { readItem, readSingleItem, uploadItemImage };