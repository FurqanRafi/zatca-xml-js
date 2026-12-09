const VALID_SQL_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export const assertValidSchemaName = (schema: string): string => {
    const trimmed = schema.trim();
    if (!VALID_SQL_IDENTIFIER.test(trimmed)) {
        throw new Error(
            `Invalid PostgreSQL schema name '${schema}'. Only letters, digits, and underscores are allowed.`
        );
    }
    return trimmed;
};

export const buildSchemaMigrationStatements = (schemaName: string): string[] => {
    const schema = assertValidSchemaName(schemaName);

    return [
        `CREATE SCHEMA IF NOT EXISTS ${schema};`,
        `CREATE TABLE IF NOT EXISTS ${schema}.egs_units (
            egs_id TEXT PRIMARY KEY,
            uuid UUID NOT NULL UNIQUE,
            environment TEXT NOT NULL,
            solution_name TEXT NOT NULL,
            vat_number TEXT NOT NULL,
            custom_id TEXT NOT NULL,
            business_info JSONB NOT NULL,
            status TEXT NOT NULL,
            private_key TEXT,
            csr TEXT,
            compliance_certificate TEXT,
            compliance_secret TEXT,
            compliance_request_id TEXT,
            compliance_issued_at TIMESTAMPTZ,
            compliance_results JSONB NOT NULL DEFAULT '[]'::jsonb,
            compliance_checked_at TIMESTAMPTZ,
            production_certificate TEXT,
            production_secret TEXT,
            production_request_id TEXT,
            production_issued_at TIMESTAMPTZ,
            production_renewed_at TIMESTAMPTZ,
            current_icv INTEGER NOT NULL DEFAULT 0,
            last_invoice_hash TEXT NOT NULL,
            blocked_invoice_id TEXT,
            created_at TIMESTAMPTZ NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL
        );`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_egs_units_vat_custom_id
            ON ${schema}.egs_units (vat_number, LOWER(custom_id));`,
        `CREATE TABLE IF NOT EXISTS ${schema}.invoices (
            invoice_id TEXT PRIMARY KEY,
            egs_id TEXT NOT NULL REFERENCES ${schema}.egs_units(egs_id) ON DELETE RESTRICT,
            uuid UUID NOT NULL UNIQUE,
            invoice_number TEXT NOT NULL,
            invoice_type TEXT NOT NULL,
            document_type TEXT NOT NULL,
            icv INTEGER NOT NULL,
            previous_invoice_hash TEXT NOT NULL,
            invoice_hash TEXT NOT NULL,
            qr_code TEXT NOT NULL,
            signed_xml TEXT NOT NULL,
            cleared_xml TEXT,
            request_payload JSONB NOT NULL,
            zatca_status TEXT NOT NULL,
            warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
            errors JSONB NOT NULL DEFAULT '[]'::jsonb,
            zatca_response JSONB,
            attempt_count INTEGER NOT NULL DEFAULT 1,
            last_attempt_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL
        );`,
        `CREATE INDEX IF NOT EXISTS idx_invoices_egs_icv
            ON ${schema}.invoices (egs_id, icv);`,
        `CREATE INDEX IF NOT EXISTS idx_invoices_egs_status
            ON ${schema}.invoices (egs_id, zatca_status);`,
        `CREATE INDEX IF NOT EXISTS idx_invoices_egs_type
            ON ${schema}.invoices (egs_id, invoice_type);`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_active_icv
            ON ${schema}.invoices (egs_id, icv)
            WHERE zatca_status IN ('PENDING', 'REPORTED', 'CLEARED', 'UPSTREAM_ERROR', 'SUBMISSION_UNKNOWN');`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_active_number
            ON ${schema}.invoices (egs_id, LOWER(invoice_number))
            WHERE zatca_status <> 'REJECTED';`,
    ];
};
