const connectDB = require('../config/db');

let hasUserAuthCols = null;
let checkingUserAuthColsPromise = null;

/**
 * Ensure users table has auth_provider, google_id, and has_password columns.
 * Existing rows default to auth_provider='local' and has_password=1.
 */
async function checkUserAuthColumns(pool) {
  if (hasUserAuthCols !== null) return hasUserAuthCols;
  if (checkingUserAuthColsPromise) return checkingUserAuthColsPromise;

  checkingUserAuthColsPromise = (async () => {
    try {
      const db = pool || (await connectDB());
      const columns = [
        {
          name: 'auth_provider',
          ddl: "ALTER TABLE users ADD COLUMN auth_provider VARCHAR(32) NOT NULL DEFAULT 'local'",
        },
        {
          name: 'google_id',
          ddl: 'ALTER TABLE users ADD COLUMN google_id VARCHAR(255) NULL DEFAULT NULL',
        },
        {
          name: 'has_password',
          ddl: 'ALTER TABLE users ADD COLUMN has_password TINYINT(1) NOT NULL DEFAULT 1',
        },
      ];

      let addedAuthCol = false;
      for (const col of columns) {
        const [rows] = await db.query('SHOW COLUMNS FROM users LIKE ?', [col.name]);
        if (rows.length === 0) {
          await db.query(col.ddl);
          if (col.name === 'auth_provider' || col.name === 'has_password') {
            addedAuthCol = true;
          }
        }
      }

      // Backfill legacy pre-migration Google signups when auth columns are first added
      if (addedAuthCol) {
        await db.query(
          `UPDATE users
           SET auth_provider = 'google', has_password = 0
           WHERE auth_provider = 'local'
             AND google_id IS NULL
             AND image LIKE 'https://lh3.googleusercontent.com/%'`
        );
      }
      // Allow NULL password for social-only accounts so no dummy password needs to be stored
      const [pwCols] = await db.query("SHOW COLUMNS FROM users LIKE 'password'");
      if (pwCols[0] && String(pwCols[0].Null).toUpperCase() === 'NO') {
        await db.query('ALTER TABLE users MODIFY COLUMN password VARCHAR(255) NULL DEFAULT NULL');
      }

      hasUserAuthCols = true;
    } catch (err) {
      console.warn('Warning: could not migrate users auth columns:', err.message);
      hasUserAuthCols = false;
    } finally {
      checkingUserAuthColsPromise = null;
    }
    return hasUserAuthCols;
  })();

  return checkingUserAuthColsPromise;
}

exports.checkUserAuthColumns = checkUserAuthColumns;

/**
 * Strip sensitive credential columns and normalize auth metadata flags.
 */
exports.formatUserAuthFlags = (user, loginMethod = null) => {
  if (!user) return user;
  const { password, reset_token, reset_token_expires, google_id, ...rest } = user;
  const authProvider = user.auth_provider || 'local';
  const hasPassword =
    'password' in user && user.password === null
      ? false
      : user.has_password === undefined || user.has_password === null
        ? true
        : Boolean(Number(user.has_password));
  const isGoogleLinked = Boolean(google_id) || authProvider === 'google';
  const resolvedLoginMethod =
    loginMethod || (authProvider !== 'local' && !hasPassword ? authProvider : 'local');

  return {
    ...rest,
    auth_provider: authProvider,
    login_method: resolvedLoginMethod,
    has_password: hasPassword,
    is_google_linked: isGoogleLinked,
  };
};


exports.findByEmail = async (email) => {
const pool = await connectDB();
  const [rows] = await pool.query("SELECT * FROM users WHERE email = ?", [email]);
  return rows[0];
};

exports.createUser = async (userData) => {
const pool = await connectDB();
  const hasAuthCols = await checkUserAuthColumns(pool);
  const {
    name,
    last_name,
    email,
    password,
    contact_no,
    description,
    type,
    image,
    city,
    state,
    zipcode,
    lat,
    lng,
    auth_provider = 'local',
    google_id = null,
    has_password = 1,
  } = userData;

  if (hasAuthCols) {
    const [result] = await pool.query(
      `INSERT INTO users 
       (name, last_name, email, password, contact_no, description, type, image, city, state, zipcode, lat, lng, auth_provider, google_id, has_password) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name,
        last_name,
        email,
        password,
        contact_no,
        description,
        type,
        image,
        city,
        state,
        zipcode,
        lat,
        lng,
        auth_provider,
        google_id,
        has_password ? 1 : 0,
      ]
    );

    return result.insertId;
  }

  const [result] = await pool.query(
    `INSERT INTO users 
     (name, last_name, email, password, contact_no, description, type, image, city, state, zipcode, lat, lng) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, last_name, email, password, contact_no, description, type, image, city, state, zipcode, lat, lng]
  );

  return result.insertId;
};



exports.findById = async (id) => {
    const pool = await connectDB();
    const [rows] = await pool.query("SELECT * FROM users WHERE id = ?", [id]);
    return rows[0];
}

exports.updateUser = async (id, fields) => {
  const pool = await connectDB();
  const safeFields = { ...fields };
  const touchesAuthCol =
    'auth_provider' in safeFields || 'google_id' in safeFields || 'has_password' in safeFields;

  if (touchesAuthCol) {
    const hasAuthCols = await checkUserAuthColumns(pool);
    if (!hasAuthCols) {
      delete safeFields.auth_provider;
      delete safeFields.google_id;
      delete safeFields.has_password;
    }
  }

  const keys = Object.keys(safeFields);
  if (keys.length === 0) return;

  const fieldStr = keys.map(f => `${f} = ?`).join(", ");
  const values = Object.values(safeFields);

  await pool.query(`UPDATE users SET ${fieldStr} WHERE id = ?`, [...values, id]);
};


exports.getProfileById = async (id) => {
  const pool = await connectDB();
  const hasAuthCols = await checkUserAuthColumns(pool);
  const authSelect = hasAuthCols ? ', auth_provider, google_id, has_password' : '';
  const [rows] = await pool.query(
    `SELECT id, name, last_name, email, contact_no, description, type, image,address, city, state, country, zipcode, lat, lng, isApproved, status, created_at, updated_at${authSelect} 
     FROM users WHERE id = ?`,
    [id]
  );
  return rows[0];
};

exports.deleteUser = async (id) => {
  const pool = await connectDB();
  const [result] = await pool.query("DELETE FROM users WHERE id = ?", [id]);
  return result.affectedRows > 0;
};