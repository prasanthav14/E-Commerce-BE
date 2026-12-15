import { itemDetails } from "../models/db.js";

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
export { readItem, readSingleItem };