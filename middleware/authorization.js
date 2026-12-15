export function requireAuthentication(req, res, next) {
    if (!req.isAuthenticated() || !req.user) {
        return res.status(401).json({ status: false, message: "Authentication required" });
    }
    next();
}

export function requireAdmin(req, res, next) {
    if (!req.isAuthenticated() || !req.user) {
        return res.status(401).json({ status: false, message: "Authentication required" });
    }
    if (req.user.isAdmin !== true) {
        return res.status(403).json({ status: false, message: "Admin access required" });
    }
    next();
}
