import { itemDetails } from "../models/db.js";

export class PricingError extends Error {}

const categories = {
    "PA System": "paSystem",
    "Illuminary": "illuminary",
    "Power System": "powerSystem"
};

const quantity = (value, max) => {
    if ((typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) ||
        !Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > max) {
        throw new PricingError("Invalid quantity");
    }
    return Number(value);
};

const validPrice = item => typeof item.price === "number" && Number.isFinite(item.price) && item.price > 0;

export async function priceRental(cart) {
    if (!Array.isArray(cart) || !cart.length || cart.length > 100) throw new PricingError("Invalid cart");
    const ids = cart.map(item => item && item.id);
    if (ids.some(id => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length) {
        throw new PricingError("Invalid cart items");
    }
    const inventory = await itemDetails.find({ refId: { $in: ids } });
    const normalized = cart.map(entry => {
        const matches = inventory.filter(item => item.refId === entry.id);
        if (matches.length !== 1 || !validPrice(matches[0])) throw new PricingError("Equipment unavailable");
        const categoryCount = Object.values(categories).filter(key => matches[0][key] === true).length;
        if (!categoryCount) throw new PricingError("Equipment unavailable");
        return { id: entry.id, qty: quantity(entry.qty, 10), price: matches[0].price * categoryCount };
    });
    return {
        total: normalized.reduce((sum, item) => sum + item.price * item.qty, 0),
        cart: normalized.map(({ id, qty }) => ({ id, qty }))
    };
}

export async function priceBooking(bookingData) {
    const items = bookingData && bookingData.bookingItems && bookingData.bookingItems.items;
    if (!bookingData || !bookingData.contactData || typeof bookingData.contactData !== "object" ||
        !Array.isArray(items) || !items.length || items.length > 100) throw new PricingError("Invalid booking");
    const inventory = await itemDetails.find({});
    const keys = new Set();
    const normalized = items.map(entry => {
        if (!entry || !Object.prototype.hasOwnProperty.call(categories, entry.category) ||
            typeof entry.subCategory !== "string" || !entry.subCategory.trim()) throw new PricingError("Invalid equipment");
        const key = JSON.stringify([entry.category, entry.subCategory]);
        if (keys.has(key)) throw new PricingError("Duplicate equipment");
        keys.add(key);
        const matches = inventory.filter(item =>
            item[categories[entry.category]] === true && item.subCategory === entry.subCategory);
        if (!matches.length || matches.some(item => !validPrice(item))) throw new PricingError("Equipment unavailable");
        return {
            category: entry.category,
            subCategory: entry.subCategory,
            qty: quantity(entry.qty, 250),
            price: matches.reduce((sum, item) => sum + item.price, 0) / matches.length
        };
    });
    const contactFields = ["fName", "lName", "place", "district", "phone", "email",
        "billingfName", "billinglName", "billingplace", "billingdistrict", "billingphone", "billingemail"];
    const bookingFields = ["eventDate", "eventTime", "eventName", "comments", "pawattage",
        "onstage", "openstage", "pasystem", "illumination", "powersystem"];
    const pick = (source, fields) => Object.fromEntries(fields.filter(key =>
        typeof source[key] === "string" || typeof source[key] === "boolean").map(key => [key, source[key]]));
    return {
        total: normalized.reduce((sum, item) => sum + item.price * item.qty, 0),
        bookingData: {
            contactData: pick(bookingData.contactData, contactFields),
            bookingItems: { ...pick(bookingData.bookingItems, bookingFields), items: normalized }
        }
    };
}
