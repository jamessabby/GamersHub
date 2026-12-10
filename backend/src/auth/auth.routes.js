const express = require("express");
const authController = require("./auth.controller");
const { requireAuth } = require("../middleware/auth.middleware");
const { loginLimiter, mfaVerifyLimiter, emailSendLimiter, registerLimiter } = require("../middleware/rate-limit.middleware");

const router = express.Router();

router.post("/register", registerLimiter, authController.register);
router.post("/login", loginLimiter, authController.login);
router.post("/mfa/setup", emailSendLimiter, authController.setupMfa);
router.post("/mfa/verify", mfaVerifyLimiter, authController.verifyMfa);
router.get("/google/start", authController.googleStart);
router.get("/google/callback", authController.googleCallback);
router.post("/forgot-password/request", emailSendLimiter, authController.requestPasswordReset);
router.post("/forgot-password/reset", mfaVerifyLimiter, authController.resetPassword);
router.get("/me", requireAuth, authController.me);
router.post("/logout", requireAuth, authController.logout);
router.get("/test", (_req, res) => {
  res.json({ message: "auth route works" });
});

module.exports = router;
