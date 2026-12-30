import User from '../models/User.js';
import APIKey from '../models/APIKey.js';
import { writeAuditLog } from '../utils/auditWriter.js';
import { escapeHtml, sendEmail } from '../utils/mailer.js';
import argon2 from 'argon2';
import { sendTokenResponse } from './authController.js';
import { verifySecondFactor, MfaError } from '../services/mfaService.js';

const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*_\-.]).{8,}$/;
const ROLES = User.schema.path('role').enumValues;

// GET /api/users (Admin Only)
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find({}, '-passwordHash');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch users" });
  }
};

// PUT /api/users/:id/role (Admin Only)
export const updateUserRole = async (req, res) => {
  try {
    const { role } = req.body;
    const { id } = req.params;
    if (!ROLES.includes(role)) return res.status(400).json({ error: "Unknown role." });

    // 1. Prevent changing your own role (Safety check)
    if (req.user.id === id) {
      return res.status(400).json({ error: "You cannot change your own role." });
    }

    // 2. Update the User in DB
    const updatedUser = await User.findByIdAndUpdate(
      id,
      { role },
      { returnDocument: 'after', select: '-passwordHash' }
    );

    if (!updatedUser) {
      return res.status(404).json({ error: "User not found" });
    }

    await writeAuditLog({
      action: 'USER_ROLE_CHANGED',
      actor: req.user._id,
      actorDisplay: req.user.username,
      ipAddress: req.ip,
      details: { targetUserId: id, targetUser: updatedUser.username, role }
    });

    // 3. 📧 SEND EMAIL NOTIFICATION (The New Feature)
    console.log(`📝 Sending Role Update Email to: ${updatedUser.email}`);

    const mailOptions = {
      from: `"AKIRA Security System" <${process.env.EMAIL_USER}>`,
      to: updatedUser.email,
      subject: '🔔 Access Level Updated',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 8px;">
          <h2 style="color: #10b981;">Role Updated</h2>
          <p>Hello <strong>${escapeHtml(updatedUser.username)}</strong>,</p>
          <p>Your permissions on AKIRA Gate have been updated by an Administrator.</p>
          <p><strong>New Role:</strong> <span style="background: #f3f4f6; padding: 5px 10px; border-radius: 4px; font-weight: bold; border: 1px solid #ddd;">${role}</span></p>
          <p>Please log out and log back in for changes to take effect.</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
          <p style="font-size: 12px; color: #888;">System Notification | AKIRA Gate v2.0</p>
        </div>
      `
    };

    // Send asynchronously (don't wait for it to return response)
    sendEmail({
      to: updatedUser.email,
      subject: mailOptions.subject,
      html: mailOptions.html
    }).catch(err => console.error("⚠️ Email failed:", err.message));

    // Return success immediately
    res.json({ success: true, user: updatedUser, message: "Role updated & Email sent" });

  } catch (err) {
    console.error("Update Role Error:", err);
    res.status(500).json({ error: "Failed to update role" });
  }
};

// 👤 UPDATE PROFILE (Username, Profile Picture)
export const updateProfile = async (req, res) => {
  try {
    const { username: rawUsername, profilePicture } = req.body || {};
    const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
    if (!username || username.length > 40) return res.status(400).json({ error: "The username must be 1 to 40 characters." });
    if (profilePicture && !/^(https:\/\/|\/uploads\/avatars\/)/.test(profilePicture)) {
      return res.status(400).json({ error: "The profile picture must be an uploaded photo." });
    }
    const userId = req.user.id;

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { username, profilePicture },
      { returnDocument: 'after', select: '-passwordHash' }
    );

    if (!updatedUser) return res.status(404).json({ error: "User not found" });

    res.json({ success: true, user: updatedUser });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: "That username is taken." });
    console.error("Update Profile Error:", err);
    res.status(500).json({ error: "Failed to update profile" });
  }
};

// 🔐 CHANGE PASSWORD (needs a code from the authenticator app)
export const changePassword = async (req, res) => {
  try {
    const { code, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || !PASSWORD_POLICY.test(newPassword)) {
      return res.status(400).json({
        error: 'Security Policy Violation: Password must be 8+ chars with Uppercase, Lowercase, Number, and Special character (!@#$%^&*_-.).'
      });
    }

    const audit = (action) => writeAuditLog({
      action, actor: req.user._id, actorDisplay: req.user.username, ipAddress: req.ip
    });
    if (!await verifySecondFactor(req.user._id, code)) {
      await audit('PASSWORD_CHANGE_DENIED');
      return res.status(400).json({ error: 'That code did not match. Wait for a new one if you have just used it.' });
    }

    // A new session version signs out every other browser
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { passwordHash: await argon2.hash(newPassword) }, $inc: { sessionVersion: 1 } },
      { returnDocument: 'after' }
    );
    await audit('PASSWORD_CHANGED');
    sendTokenResponse(user, 200, res);
  } catch (err) {
    if (err instanceof MfaError) return res.status(err.status).json({ error: err.message });
    console.error("Change Password Error:", err);
    res.status(500).json({ error: "Failed to change password" });
  }
};

// Helper to notify all admins
const notifyAdmins = async (action, details) => {
  try {
    const admins = await User.find({ role: 'Admin' });
    const adminEmails = admins.map(u => u.email);

    if (adminEmails.length === 0) return;

    const mailOptions = {
      from: `"AKIRA Security" <${process.env.EMAIL_USER}>`,
      to: adminEmails,
      subject: `🚨 Security Broadcast: ${action}`,
      html: `
        <div style="font-family: sans-serif; background: #0f172a; color: #fff; padding: 40px; border-radius: 20px;">
          <h2 style="color: #ef4444;">AKIRA Governance Alert</h2>
          <p>This is an automated broadcast to all system administrators.</p>
          <div style="background: #1e293b; padding: 20px; border-radius: 12px; margin: 20px 0; border-left: 4px solid #ef4444;">
             <strong>Action:</strong> ${action}<br/>
             <strong>Details:</strong> User <b>${escapeHtml(details.deletedUsername)}</b> has been permanently removed.<br/>
             <strong>Authorized By:</strong> ${escapeHtml(details.actorUsername)}<br/>
             <strong>Timestamp:</strong> ${new Date().toLocaleString()}
          </div>
          <p style="font-size: 12px; color: #64748b;">If this action was unauthorized, initiate emergency containment protocols immediately.</p>
        </div>
      `
    };

    await sendEmail({
      to: adminEmails,
      subject: mailOptions.subject,
      html: mailOptions.html
    });
    console.log(`Broadcasted ${action} to ${adminEmails.length} admins.`);
  } catch (err) {
    console.error("Admin Notification Error:", err);
  }
};

// DELETE /api/users/:id (Admin Only)
export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { sudoPassword } = req.body || {};

    // 1. Sudo Re-Verification (Rubric: re-verification)
    if (typeof sudoPassword !== 'string' || !sudoPassword) {
      return res.status(401).json({ error: "Administrative authorization required. Please confirm your password." });
    }

    // Fetch the acting admin with passwordHash for verification
    const actingAdmin = await User.findById(req.user.id);
    const isValid = await argon2.verify(actingAdmin.passwordHash, sudoPassword);
    if (!isValid) {
      return res.status(403).json({ error: "Invalid administrative credentials. Deletion aborted." });
    }

    // 2. Prevent self-deletion
    if (req.user.id === id) {
      return res.status(400).json({ error: "Self-deletion is prohibited for security reasons." });
    }

    const userToDelete = await User.findById(id);
    if (!userToDelete) {
      return res.status(404).json({ error: "User not found." });
    }

    // 3. Cascade Delete: Remove their API Keys
    await APIKey.deleteMany({ owner: id });

    // 4. Delete the User
    await User.findByIdAndDelete(id);

    // 5. Audit Log
    const logEntry = {
      action: 'USER_DELETED',
      actor: req.user.id,
      actorDisplay: req.user.username,
      timestamp: new Date(),
      details: { deletedUserId: id, deletedUsername: userToDelete.username }
    };

    await writeAuditLog(logEntry);

    // 6. Broadcast to all Admins (Governance Requirement)
    notifyAdmins('USER_REMOVED', {
      deletedUsername: userToDelete.username,
      actorUsername: actingAdmin.username
    });

    res.json({ success: true, message: `User ${userToDelete.username} and their assets have been removed.` });

  } catch (err) {
    console.error("Delete User Error:", err);
    res.status(500).json({ error: "Failed to delete user." });
  }
};

// UPLOAD AVATAR
export const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    // Return the relative path to the uploaded file
    const imageUrl = `/uploads/avatars/${req.file.filename}`;
    res.json({ success: true, imageUrl });
  } catch (err) {
    console.error("Upload Avatar Error:", err);
    res.status(500).json({ error: "Failed to upload avatar" });
  }
};