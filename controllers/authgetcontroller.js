import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { userDetails } from '../models/db.js'

passport.use(new GoogleStrategy({
    clientID: `${process.env.GOOGLE_CLIENT_ID}`,
    clientSecret: `${process.env.GOOGLE_CLIENT_SECRET}`,
    callbackURL: `${process.env.SERVER_URL}/auth/google/callback`,
    scope: ['profile', 'email']
}, async function (accessToken, refreshToken, profile, cb) {

    // console.log(profile)
    const userObj = {
        // gId: profile._json.sub,
        fName: profile._json.given_name,
        lName: profile._json.family_name,
        imgUrl: profile._json.picture,
        email: profile._json.email,
        isAdmin: false
    }

    try {
        const user = await userDetails.findOne({ "email": userObj.email });
        if (user) {
            console.log("existing user: ")
            return cb(null, user);
        }
        const newuser = await userDetails.create(userObj);
        console.log("new user created")
        return cb(null, newuser);
    } catch (err) {
        console.error("error finding or creating user:", err);
        return cb(err);
    }
})
)

passport.serializeUser((user, cb) => {
    // console.log(user);
    process.nextTick(() => {
        cb(null, user._id);
    });
    console.log("---------------------serialised")
});

passport.deserializeUser(async (_id, cb) => {
    try {
        const user = await userDetails.findById(_id);
        console.log("---------------------deserialised")
        return cb(null, user);
    } catch (err) {
        console.error("error deserialising user:", err);
        return cb(err);
    }
});


const success = (req, res) => {
    // console.log("auth success")
    if (req.isAuthenticated()) {
        // if (req.user) {
        console.log("auth success")
        // console.log(req.user);
        // console.log({ ...req.user, sessionId: req.sessionID })

        res.status(200).json(req.user);
    }
    else {
        console.log("req.user not found")
        res.status(403).json({
            status: false,
            message: "req.user not found"
        })
    }
}

const authorize = (req, res) => {
    // console.log(req.isAuthenticated());
    if (req.isAuthenticated()) {
        if (req.user) {
            res.status(200).json(req.user)
        }
        else {
            console.log("req.user not found")
            res.status(403).json({
                status: false,
                message: "req.user not found"
            })
        }
    }
    else {
        console.log("unautherised")
        res.status(401).json({ status: false, message: "unautherised" })
    }
}

const allUsers = async (req, res) => {
    try {
        const user = await userDetails.find({});
        console.log("fetched all users")
        res.status(200).json(user);
    } catch (err) {
        console.log("error fetching all users")
        console.log(err);
        res.status(403).json({ "status": false, "message": err });
    }
}

const checkUser = async (req, res) => {
    if (typeof req.body.emailId !== "string" || !req.body.emailId.trim()) {
        return res.status(400).json({ status: false, message: "Email is required" });
    }
    try {
        const user = await userDetails.findOne({ "email": req.body.emailId });
        if (user) {
            console.log("fetched user")
            res.status(200).json({ "status": true, "user": user });
        } else {
            console.log("no user found")
            res.status(200).json({ "status": false, "user": null });
        }
    } catch (err) {
        console.log("error @ fetch user")
        console.log(err);
        res.status(403).json({ "status": false, "message": err });
    }
}

const addAdmin = async (req, res) => {
    // console.log(req.body)
    const entrySelect = req.body.entrySelect;
    const entry = req.body.entry;
    const email = req.body.email;

    if (typeof email !== "string" || !email.trim() ||
        !["fName", "lName", "imgUrl", "isAdmin"].includes(entrySelect) ||
        (entrySelect === "isAdmin"
            ? ![true, false, "true", "false"].includes(entry)
            : typeof entry !== "string")) {
        return res.status(400).json({ status: false, msg: "Invalid user update" });
    }

    // console.log(entrySelect);
    // console.log(entry);
    try {
        const user = await userDetails.findOneAndUpdate({ "email": email }, { [entrySelect]: entry });
        console.log("user updated")
        res.status(200).json({ "status": true, "user": user });
    } catch (err) {
        console.log("error updating user: ")
        console.log(err);
        res.status(403).json({ "status": false, "msg": "error updating user" });
    }
}

export default success;
export { authorize, allUsers, checkUser, addAdmin };
