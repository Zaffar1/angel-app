const connectDB = require('../../config/db');

/**
 * Get all tables and row counts in the active database
 */
async function getAllTables() {
    const pool = await connectDB();
    const [dbResult] = await pool.query('SELECT DATABASE() AS dbName');
    const dbName = dbResult[0]?.dbName;

    if (!dbName) {
        throw new Error('No active database selected in MySQL connection');
    }

    const [tables] = await pool.query(
        `SELECT 
       table_name AS tableName, 
       table_type AS tableType, 
       table_rows AS estimatedRows 
     FROM information_schema.tables 
     WHERE table_schema = ? 
     ORDER BY table_name ASC`,
        [dbName]
    );

    return {
        database: dbName,
        count: tables.length,
        tables
    };
}

/**
 * Drop all database tables and views safely
 * - Disables foreign key checks (SET FOREIGN_KEY_CHECKS = 0)
 * - Drops all views and base tables
 * - Restores foreign key checks in a finally block
 */
async function dropAllTables() {
    const pool = await connectDB();
    const connection = await pool.getConnection();

    try {
        const [dbResult] = await connection.query('SELECT DATABASE() AS dbName');
        const dbName = dbResult[0]?.dbName;

        if (!dbName) {
            throw new Error('No active database selected in MySQL connection');
        }

        // 1. Fetch all base tables
        const [tables] = await connection.query(
            `SELECT table_name AS tableName 
       FROM information_schema.tables 
       WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
            [dbName]
        );

        // 2. Fetch all views
        const [views] = await connection.query(
            `SELECT table_name AS viewName 
       FROM information_schema.views 
       WHERE table_schema = ?`,
            [dbName]
        );

        const tableNames = tables.map(t => t.tableName);
        const viewNames = views.map(v => v.viewName);

        if (tableNames.length === 0 && viewNames.length === 0) {
            return {
                database: dbName,
                droppedTablesCount: 0,
                droppedViewsCount: 0,
                droppedTables: [],
                droppedViews: [],
                message: `Database '${dbName}' is already empty. No tables or views found.`
            };
        }

        // 3. Disable foreign key checks for this dedicated connection
        await connection.query('SET FOREIGN_KEY_CHECKS = 0');

        // 4. Drop views first
        for (const view of viewNames) {
            await connection.query(`DROP VIEW IF EXISTS \`${view}\``);
        }

        // 5. Drop each table
        for (const table of tableNames) {
            await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
        }

        return {
            database: dbName,
            droppedTablesCount: tableNames.length,
            droppedViewsCount: viewNames.length,
            droppedTables: tableNames,
            droppedViews: viewNames,
            timestamp: new Date().toISOString(),
            message: `Successfully dropped ${tableNames.length} table(s) and ${viewNames.length} view(s) from database '${dbName}'.`
        };

    } finally {
        try {
            // Re-enable foreign key checks
            await connection.query('SET FOREIGN_KEY_CHECKS = 1');
        } catch (err) {
            console.error('Error restoring FOREIGN_KEY_CHECKS:', err);
        }
        connection.release();
    }
}

function normalizeTableList(input) {
    if (!input) return [];
    if (Array.isArray(input)) {
        return input.map((v) => String(v || '').trim()).filter(Boolean);
    }
    return String(input)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
}

async function resolveTargetTables(connection, dbName, requestedTables = []) {
    const [tables] = await connection.query(
        `SELECT table_name AS tableName
         FROM information_schema.tables
         WHERE table_schema = ? AND table_type = 'BASE TABLE'
         ORDER BY table_name ASC`,
        [dbName]
    );
    const allTables = tables.map((t) => t.tableName);
    const requested = normalizeTableList(requestedTables);
    if (requested.length === 0) {
        return allTables;
    }

    const allSet = new Set(allTables);
    const invalid = requested.filter((t) => !allSet.has(t));
    if (invalid.length > 0) {
        throw new Error(`Unknown table(s): ${invalid.join(', ')}`);
    }
    return requested;
}

/**
 * Delete all rows from database tables while keeping table schemas intact.
 */
async function clearTablesData({ tables, excludeTables } = {}) {
    const pool = await connectDB();
    const connection = await pool.getConnection();

    try {
        const [dbResult] = await connection.query('SELECT DATABASE() AS dbName');
        const dbName = dbResult[0]?.dbName;
        if (!dbName) {
            throw new Error('No active database selected in MySQL connection');
        }

        const candidateTables = await resolveTargetTables(connection, dbName, tables);
        const excludeSet = new Set(normalizeTableList(excludeTables));
        const tablesToClear = candidateTables.filter((t) => !excludeSet.has(t));
        const skippedTables = candidateTables.filter((t) => excludeSet.has(t));

        if (tablesToClear.length === 0) {
            return {
                database: dbName,
                clearedTablesCount: 0,
                clearedTables: [],
                skippedTables,
                message: 'No matching tables to clear.'
            };
        }

        await connection.query('SET FOREIGN_KEY_CHECKS = 0');
        for (const table of tablesToClear) {
            await connection.query(`TRUNCATE TABLE ${connection.escapeId(table)}`);
        }

        return {
            database: dbName,
            clearedTablesCount: tablesToClear.length,
            clearedTables: tablesToClear,
            skippedTables,
            timestamp: new Date().toISOString(),
            message: `Successfully cleared data from ${tablesToClear.length} table(s) while keeping table structures intact.`
        };
    } finally {
        try {
            await connection.query('SET FOREIGN_KEY_CHECKS = 1');
        } catch (err) {
            console.error('Error restoring FOREIGN_KEY_CHECKS:', err);
        }
        connection.release();
    }
}

/**
 * Retrieve database table metadata and rows as JSON.
 */
async function retrieveDatabase({ tables, limit } = {}) {
    const pool = await connectDB();
    const connection = await pool.getConnection();

    try {
        const [dbResult] = await connection.query('SELECT DATABASE() AS dbName');
        const dbName = dbResult[0]?.dbName;
        if (!dbName) {
            throw new Error('No active database selected in MySQL connection');
        }

        const targetTables = await resolveTargetTables(connection, dbName, tables);
        const parsedLimit = limit !== undefined && limit !== null && limit !== '' ? parseInt(limit, 10) : null;
        const hasValidLimit = Number.isInteger(parsedLimit) && parsedLimit > 0;

        const dataByTable = {};
        let totalRows = 0;

        for (const table of targetTables) {
            const escapedTable = connection.escapeId(table);
            const [columns] = await connection.query(`SHOW COLUMNS FROM ${escapedTable}`);
            const sql = hasValidLimit
                ? `SELECT * FROM ${escapedTable} LIMIT ?`
                : `SELECT * FROM ${escapedTable}`;
            const [rows] = hasValidLimit
                ? await connection.query(sql, [parsedLimit])
                : await connection.query(sql);

            totalRows += rows.length;
            dataByTable[table] = {
                rowCount: rows.length,
                columns: columns.map((c) => ({
                    field: c.Field,
                    type: c.Type,
                    nullable: c.Null,
                    key: c.Key,
                    defaultValue: c.Default,
                    extra: c.Extra,
                })),
                rows,
            };
        }

        return {
            database: dbName,
            exportedAt: new Date().toISOString(),
            tableCount: targetTables.length,
            totalRows,
            tables: dataByTable,
        };
    } finally {
        connection.release();
    }
}

/**
 * Generate a downloadable database backup as SQL dump (default) or JSON.
 */
async function downloadDatabase({ format = 'sql', tables } = {}) {
    const normalizedFormat = String(format || 'sql').trim().toLowerCase();
    const timestampSlug = new Date().toISOString().replace(/[:.]/g, '-');

    if (normalizedFormat === 'json') {
        const snapshot = await retrieveDatabase({ tables });
        return {
            filename: `${snapshot.database}-backup-${timestampSlug}.json`,
            contentType: 'application/json; charset=utf-8',
            content: JSON.stringify(snapshot, null, 2),
        };
    }

    if (normalizedFormat !== 'sql') {
        throw new Error("Unsupported download format. Use 'sql' or 'json'.");
    }

    const pool = await connectDB();
    const connection = await pool.getConnection();

    try {
        const [dbResult] = await connection.query('SELECT DATABASE() AS dbName');
        const dbName = dbResult[0]?.dbName;
        if (!dbName) {
            throw new Error('No active database selected in MySQL connection');
        }

        const targetTables = await resolveTargetTables(connection, dbName, tables);
        const [views] = await connection.query(
            `SELECT table_name AS viewName
             FROM information_schema.views
             WHERE table_schema = ?
             ORDER BY table_name ASC`,
            [dbName]
        );

        const lines = [
            `-- Angelz MySQL Database Backup`,
            `-- Database: ${dbName}`,
            `-- Generated At: ${new Date().toISOString()}`,
            ``,
            `SET FOREIGN_KEY_CHECKS = 0;`,
            `SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';`,
            ``,
        ];

        for (const table of targetTables) {
            const escapedTable = connection.escapeId(table);
            const [createRows] = await connection.query(`SHOW CREATE TABLE ${escapedTable}`);
            const createSql = createRows[0]?.['Create Table'];

            lines.push(`-- --------------------------------------------------------`);
            lines.push(`-- Table structure for ${escapedTable}`);
            lines.push(`-- --------------------------------------------------------`);
            lines.push(`DROP TABLE IF EXISTS ${escapedTable};`);
            if (createSql) {
                lines.push(`${createSql};`);
            }
            lines.push('');

            const [rows] = await connection.query(`SELECT * FROM ${escapedTable}`);
            if (rows.length > 0) {
                const colNames = Object.keys(rows[0]).map((col) => connection.escapeId(col)).join(', ');
                lines.push(`-- Dumping data for ${escapedTable} (${rows.length} row(s))`);

                const chunkSize = 100;
                for (let i = 0; i < rows.length; i += chunkSize) {
                    const chunk = rows.slice(i, i + chunkSize);
                    const valueGroups = chunk.map((row) => {
                        const vals = Object.values(row).map((val) => {
                            if (val === null || val === undefined) return 'NULL';
                            if (typeof val === 'object' && !(val instanceof Date) && !Buffer.isBuffer(val)) {
                                return connection.escape(JSON.stringify(val));
                            }
                            return connection.escape(val);
                        });
                        return `(${vals.join(', ')})`;
                    });
                    lines.push(`INSERT INTO ${escapedTable} (${colNames}) VALUES\n${valueGroups.join(',\n')};`);
                }
                lines.push('');
            }
        }

        if (!tables && views.length > 0) {
            for (const { viewName } of views) {
                const escapedView = connection.escapeId(viewName);
                const [createViewRows] = await connection.query(`SHOW CREATE VIEW ${escapedView}`);
                const createViewSql = createViewRows[0]?.['Create View'];
                lines.push(`DROP VIEW IF EXISTS ${escapedView};`);
                if (createViewSql) {
                    lines.push(`${createViewSql};`);
                }
                lines.push('');
            }
        }

        lines.push(`SET FOREIGN_KEY_CHECKS = 1;`);
        lines.push('');

        return {
            filename: `${dbName}-backup-${timestampSlug}.sql`,
            contentType: 'application/sql; charset=utf-8',
            content: lines.join('\n'),
        };
    } finally {
        connection.release();
    }
}

module.exports = {
    getAllTables,
    dropAllTables,
    clearTablesData,
    retrieveDatabase,
    downloadDatabase,
};
