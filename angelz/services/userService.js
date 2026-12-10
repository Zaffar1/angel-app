const bcrypt = require('bcryptjs');
const axios = require('axios');
const userModel = require('../models/userModel');
const expertiseModel = require('../models/userExpertiseModel');
const preferencesModel = require('../models/userPreferencesModel');
const timingsModel = require('../models/userTimingsModel');
const organizationModel = require('../models/Organization');
const Leaderboard = require("../models/volunteerModel");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const sendEmail = require("../utils/email");
const { resetPasswordTemplate } = require("../utils/emailTemplates/resetPasswordTemplate");
const { deleteMediaFile } = require("../utils/mediaStorage");

exports.registerUser = async (data) => {
  const existing = await userModel.findByEmail(data.email);
  if (existing) {
    throw new Error("User already exists");
  }

  const hashedPassword = await bcrypt.hash(data.password, 10);

  const userId = await userModel.createUser({
    ...data,
    password: hashedPassword,
    auth_provider: 'local',
    google_id: null,
    has_password: 1,
  });

  const newUser = await userModel.findById(userId);

  const token = jwt.sign(
    { id: newUser.id, email: newUser.email, type: newUser.type, login_method: 'local' },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );

  return { user: userModel.formatUserAuthFlags(newUser, 'local'), token };
};

exports.loginUser = async (email, password, portal = null) => {
  const user = await userModel.findByEmail(email);
  if (!user) throw new Error("Email not found");

  if (portal === 'webapp' && user.type === 'admin') {
    throw new Error("Invalid user");
  }
  if (portal === 'admin' && user.type !== 'admin') {
    throw new Error("Invalid user");
  }

  const hasPassword =
    Boolean(user.password) &&
    (user.has_password === undefined || user.has_password === null
      ? true
      : Boolean(Number(user.has_password)));

  if (!hasPassword) {
    throw new Error(
      "This account uses Google Sign-In and does not have a password yet. Sign in with Google, or use Forgot Password to set one."
    );
  }

  const validPass = await bcrypt.compare(password, user.password);
  if (!validPass) throw new Error("Invalid password");

  const token = jwt.sign(
    { id: user.id, type: user.type, isApproved: user.isApproved, login_method: 'local' },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );

  const userSafe = userModel.formatUserAuthFlags(user, 'local');

  if (user.type === "organization") {
    const orgDetails = await organizationModel.findByUserId(user.id);
    if (orgDetails) {
      Object.assign(userSafe, orgDetails);
    }
  }


  return { token, user: userSafe, userType: user.type };
};

async function verifyGoogleProfile({ access_token, credential, pendingToken }) {
  const configuredClientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  ).trim();

  if (pendingToken) {
    let decoded;
    try {
      decoded = jwt.verify(pendingToken, process.env.JWT_SECRET);
    } catch {
      throw new Error('Google signup session expired. Please try again.');
    }
    if (decoded?.purpose !== 'google_signup' || !decoded?.email) {
      throw new Error('Invalid Google signup token.');
    }
    return {
      sub: decoded.sub,
      email: decoded.email,
      name: decoded.name || 'User',
      last_name: decoded.last_name || null,
      image: decoded.image || null,
    };
  }

  if (credential) {
    const { data: tokenInfo } = await axios.get(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { timeout: 10000 }
    );
    if (configuredClientId && tokenInfo.aud !== configuredClientId) {
      throw new Error('Google token audience mismatch');
    }
    const isVerified = tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';
    if (!tokenInfo.email || !isVerified) {
      throw new Error('Google account email is not verified');
    }
    return {
      sub: tokenInfo.sub,
      email: String(tokenInfo.email).trim().toLowerCase(),
      name: tokenInfo.given_name || tokenInfo.name || 'User',
      last_name: tokenInfo.family_name || null,
      image: tokenInfo.picture ? String(tokenInfo.picture).slice(0, 255) : null,
    };
  }

  if (access_token) {
    if (configuredClientId) {
      const { data: tokenInfo } = await axios.get(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(access_token)}`,
        { timeout: 10000 }
      );
      if (tokenInfo.aud && tokenInfo.aud !== configuredClientId) {
        throw new Error('Google token audience mismatch');
      }
    }

    const { data: profile } = await axios.get(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      {
        headers: { Authorization: `Bearer ${access_token}` },
        timeout: 10000,
      }
    );

    const isVerified = profile.email_verified === true || profile.email_verified === 'true';
    if (!profile.email || !isVerified) {
      throw new Error('Google account email is not verified');
    }

    return {
      sub: profile.sub,
      email: String(profile.email).trim().toLowerCase(),
      name: profile.given_name || profile.name || 'User',
      last_name: profile.family_name || null,
      image: profile.picture ? String(profile.picture).slice(0, 255) : null,
    };
  }

  throw new Error('Google authentication credential is required');
}

exports.googleLogin = async ({ access_token, credential, pendingToken, type }) => {
  const googleProfile = await verifyGoogleProfile({ access_token, credential, pendingToken });

  let user = await userModel.findByEmail(googleProfile.email);
  let isNewUser = false;

  if (!user) {
    const allowedSignupTypes = ['volunteer_group', 'organization'];
    const normalizedType = allowedSignupTypes.includes(type) ? type : null;

    if (!normalizedType) {
      const signupToken = jwt.sign(
        {
          purpose: 'google_signup',
          sub: googleProfile.sub,
          email: googleProfile.email,
          name: googleProfile.name,
          last_name: googleProfile.last_name,
          image: googleProfile.image,
        },
        process.env.JWT_SECRET,
        { expiresIn: '10m' }
      );

      return {
        needsType: true,
        pendingToken: signupToken,
        googleProfile: {
          email: googleProfile.email,
          name: googleProfile.name,
          last_name: googleProfile.last_name,
          image: googleProfile.image,
        },
      };
    }

    const userId = await userModel.createUser({
      name: String(googleProfile.name || 'User').slice(0, 100),
      last_name: googleProfile.last_name ? String(googleProfile.last_name).slice(0, 100) : null,
      email: googleProfile.email,
      password: null,
      type: normalizedType,
      image: googleProfile.image || null,
      auth_provider: 'google',
      google_id: googleProfile.sub ? String(googleProfile.sub).slice(0, 255) : null,
      has_password: 0,
    });

    user = await userModel.findById(userId);
    isNewUser = true;
  } else {
    if (user.type === 'admin') {
      throw new Error('Invalid user');
    }

    const looksLikeLegacyGoogleSignup =
      user.auth_provider === 'local' &&
      !user.google_id &&
      typeof user.image === 'string' &&
      user.image.startsWith('https://lh3.googleusercontent.com/');

    const updates = {};
    if (googleProfile.sub && !user.google_id) {
      updates.google_id = String(googleProfile.sub).slice(0, 255);
      user.google_id = updates.google_id;
    }
    if (looksLikeLegacyGoogleSignup) {
      updates.auth_provider = 'google';
      updates.has_password = 0;
      user.auth_provider = 'google';
      user.has_password = 0;
    }
    if (Object.keys(updates).length > 0) {
      await userModel.updateUser(user.id, updates);
    }
  }

  const token = jwt.sign(
    { id: user.id, type: user.type, isApproved: user.isApproved, login_method: 'google' },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );

  const userSafe = userModel.formatUserAuthFlags(user, 'google');

  if (user.type === 'organization') {
    const orgDetails = await organizationModel.findByUserId(user.id);
    if (orgDetails) {
      Object.assign(userSafe, orgDetails);
    }
  }

  return {
    token,
    user: userSafe,
    userType: user.type,
    isNewUser,
    message: isNewUser ? 'Registration successful' : 'Login successful',
  };
};

exports.editProfile = async (userId, data) => {
  const existingUser = await userModel.findById(userId);
  if (!existingUser) throw new Error("User not found");

  let updatedFields = { ...data };

  // Hash password if provided
  if (updatedFields.password) {
    const salt = await bcrypt.genSalt(10);
    updatedFields.password = await bcrypt.hash(updatedFields.password, salt);
    updatedFields.has_password = 1;
  }

  // Extract special fields
  // const { expertise, preferences, available_timing, company_name, description, email: orgEmail, company_type, contact, address, city, state, zipcode, country, ...userFields } = updatedFields;
//   const { expertise, preferences, available_timing, company_name, company_type,services, ...userFields } = updatedFields;
    const { expertise, preferences, available_timing, company_name, company_type, services, organization_website, ...userFields } = updatedFields;
  
  // Update base user table
  if (Object.keys(userFields).length > 0) {
    await userModel.updateUser(userId, userFields);
    if (userFields.image && existingUser.image && userFields.image !== existingUser.image) {
      await deleteMediaFile(existingUser.image);
    }
  }

  if (existingUser.type === "volunteer") {
    // Update expertise
    if (expertise) {
      await expertiseModel.replaceExpertise(userId, expertise);
    }

    // Update preferences
    if (preferences) {
      await preferencesModel.replacePreferences(userId, preferences);
    }

    // Update timings
    if (available_timing) {
      await timingsModel.replaceTimings(userId, available_timing);
    }
  }


  // Prepare organization payload
  const orgPayload = {
    company_name,
    // description,
    // email: orgEmail,
    company_type,
    services,
    organization_website
    // contact,
    // address,
    // city,
    // state,
    // zipcode,
    // country
  };

  // Only update organization if user is of type "organization" and has org fields
  if (existingUser.type === "organization" && company_name) {
    await organizationModel.upsertOrganization(userId, orgPayload);
  }

  return { message: "Profile updated successfully" };
};


// exports.editProfile = async (userId, data) => {
//   const existingUser = await userModel.findById(userId);
//   if (!existingUser) throw new Error("User not found");

//   let updatedFields = { ...data };

//   // Hash password if provided
//   if (updatedFields.password) {
//     const salt = await bcrypt.genSalt(10);
//     updatedFields.password = await bcrypt.hash(updatedFields.password, salt);
//   }

//   // Extract special fields
//   const { expertise, preferences, available_timing, company_name, description, email: orgEmail, type, contact, address, city, state, zipcode, country, ...userFields } = updatedFields;

//   // Update base user table
//   if (Object.keys(userFields).length > 0) {
//     await userModel.updateUser(userId, userFields);
//   }

//   // Update expertise
//   if (expertise) {
//     await expertiseModel.replaceExpertise(userId, expertise);
//   }

//   // Update preferences
//   if (preferences) {
//     await preferencesModel.replacePreferences(userId, preferences);
//   }

//   // Update timings
//   if (available_timing) {
//     await timingsModel.replaceTimings(userId, available_timing);
//   }

//   // Prepare organization payload
//   const orgPayload = {
//     company_name,
//     description,
//     email: orgEmail,
//     type,
//     contact,
//     address,
//     city,
//     state,
//     zipcode,
//     country
//   };

//   // Only update organization if user is of type "organization" and has org fields
//   if (existingUser.type === "organization" && company_name) {
//     await organizationModel.upsertOrganization(userId, orgPayload);
//   }

//   return { message: "Profile updated successfully" };
// };



// exports.getUserProfile = async (userId) => {
//   const user = await userModel.getProfileById(userId);
//   if (!user) throw new Error("User not found");
//   return user;
// };


exports.getUserProfile = async (userId, loginMethod = null) => {
  const user = await userModel.getProfileById(userId);
  if (!user) throw new Error("User not found");

  const userSafe = userModel.formatUserAuthFlags(user, loginMethod);

  if (user.type === "organization") {
    const orgDetails = await organizationModel.findByUserId(user.id);
    if (orgDetails) {
      const orgVols = await organizationModel.orgVols(orgDetails.org_id);
      Object.assign(userSafe, orgDetails);
        userSafe.organization = {
        ...orgDetails,
        volunteers: orgVols
      };
    }
  }

  if (user.type === "volunteer") {
    const volDetails = await Leaderboard.volDetails(user.id);
    if (volDetails) {
      Object.assign(userSafe, volDetails);
    }
  }

  return userSafe;
};


exports.deleteUser = async (userId) => {
  const existingUser = await userModel.findById(userId);
  const deleted = await userModel.deleteUser(userId);
  if (!deleted) throw new Error("User not found");
  if (existingUser?.image) {
    await deleteMediaFile(existingUser.image);
  }
  return { message: "User deleted successfully" };
};


exports.forgotPassword = async (email) => {
  const user = await userModel.findByEmail(email);
  if (!user) {
    throw new Error("No user found with that email address");
  }

  // Generate random token
  const resetToken = crypto.randomBytes(32).toString("hex");
  const resetExpires = new Date(Date.now() + 3600000); // 1 hour

  // Save to database
  await userModel.updateUser(user.id, {
    reset_token: resetToken,
    reset_token_expires: resetExpires,
  });

  // Send email
  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}&email=${email}`;

  const { message, html } = resetPasswordTemplate(resetUrl);

  try {

    await sendEmail({
      email: user.email,
      subject: "Reset Your Angelz Password",
      message,
      html
    });

  } catch (err) {

    console.log("EMAIL ERROR:", err);

    await userModel.updateUser(user.id, {
      reset_token: null,
      reset_token_expires: null,
    });

    throw new Error("There was an error sending the email. Try again later.");
  }

  return { message: "Reset link sent to your email!" };
};

exports.resetPassword = async (data) => {
  const { email, token, password } = data;

  const user = await userModel.findByEmail(email);
  if (!user) {
    throw new Error("Invalid reset link or user not found");
  }

  // Check token and expiration
  if (user.reset_token !== token || new Date(user.reset_token_expires) < new Date()) {
    throw new Error("Reset token is invalid or has expired");
  }

  // Hash new password
  const hashedPassword = await bcrypt.hash(password, 10);

  // Update user
  await userModel.updateUser(user.id, {
    password: hashedPassword,
    has_password: 1,
    reset_token: null,
    reset_token_expires: null,
  });

  return { message: "Password reset successful!" };
};


exports.changePassword = async (userId, data) => {
  const { currentPassword, password } = data;

  const user = await userModel.findById(userId);
  if (!user) {
    throw new Error("User not found");
  }

  const hasPassword =
    Boolean(user.password) &&
    (user.has_password === undefined || user.has_password === null
      ? true
      : Boolean(Number(user.has_password)));

  if (hasPassword) {
    if (!currentPassword) {
      throw new Error("Current password is required");
    }
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new Error("Incorrect current password");
    }
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  await userModel.updateUser(userId, {
    password: hashedPassword,
    has_password: 1,
  });

  return {
    message: hasPassword ? "Password changed successfully!" : "Password set successfully!",
    has_password: true,
  };
};