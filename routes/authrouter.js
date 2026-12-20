import express from "express";
const router = express.Router();
import passport from 'passport';

import success, { authorize, allUsers, addAdmin, checkUser } from "../controllers/authgetcontroller.js"
import { requireAdmin } from "../middleware/authorization.js";

router.get("/success", success);
router.get("/authorize", requireAdmin, authorize);

router.get("/allusers", requireAdmin, allUsers);
router.post("/admin", requireAdmin, checkUser);
router.patch("/admin", requireAdmin, addAdmin);

router.get("/google", passport.authenticate('google'));

router.get("/google/callback", passport.authenticate('google', {
    failureRedirect: `${process.env.CLIENT_URL}/login`,
    successRedirect: `${process.env.CLIENT_URL}`
}));

router.post("/logout", (req, res, next) => {
    req.logOut({ keepSessionInfo: false }, err => {
        if (err) { return next(err); }
        else {
            console.log("loggedout");
            req.session.destroy(function (err) {
                if (err) { return next(err); }
                else
                    res.status(200).json("loggedout");
            })
        }
        // console.log(req.isAuthenticated());
    })
});


export default router;
