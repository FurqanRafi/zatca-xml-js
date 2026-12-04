import { spawn } from "child_process";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import os from "os";
import path from "path";

import defaultCSRConfig from "../templates/csr_template";
import API from "../api";
import { ZATCASimplifiedTaxInvoice } from "../ZATCASimplifiedTaxInvoice";

export interface EGSUnitLocation {
    city: string;
    city_subdivision: string;
    street: string;
    plot_identification: string;
    building: string;
    postal_zone: string;
}

export interface EGSUnitInfo {
    uuid: string;
    custom_id: string;
    model: string;
    CRN_number: string;
    VAT_name: string;
    VAT_number: string;
    branch_name: string;
    branch_industry: string;
    invoice_type?: string;
    location: EGSUnitLocation;

    private_key?: string;
    csr?: string;
    compliance_certificate?: string;
    compliance_api_secret?: string;
    compliance_request_id?: string;
    production_certificate?: string;
    production_api_secret?: string;
    production_request_id?: string;
}

const resolveOpenSSLBinary = (): string => {
    if (process.env.OPENSSL_BIN && process.env.OPENSSL_BIN.trim() !== "") {
        return process.env.OPENSSL_BIN.trim();
    }
    if (process.platform === "win32") {
        const candidates = [
            "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
            "C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe",
        ];
        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) {
                return candidate;
            }
        }
    }
    return "openssl";
};

const resolveTempDir = (): string => {
    const dir = process.env.TEMP_FOLDER && process.env.TEMP_FOLDER.trim() !== ""
        ? process.env.TEMP_FOLDER.trim()
        : os.tmpdir();
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
};

const extractInvoiceUUID = (signedXml: string): string | undefined => {
    const match = signedXml.match(/<cbc:UUID>([^<]+)<\/cbc:UUID>/);
    return match?.[1]?.trim();
};

const OpenSSL = (cmd: string[]): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
        try {
            const bin = resolveOpenSSLBinary();
            const command = spawn(bin, cmd);
            let stdout = "";
            let stderr = "";
            command.stdout.on("data", (data) => {
                stdout += data.toString();
            });
            command.stderr.on("data", (data) => {
                stderr += data.toString();
            });
            command.on("close", (code: number | null) => {
                if (code !== 0 && !stdout.includes("-----BEGIN")) {
                    return reject(
                        new Error(`OpenSSL exited with code ${code}: ${stderr.trim() || "Unknown OpenSSL error"}`)
                    );
                }
                return resolve(stdout);
            });
            command.on("error", (error: any) => {
                return reject(
                    new Error(
                        `Failed to run OpenSSL binary ("${bin}"): ${error.message}. Set OPENSSL_BIN in environment if needed.`
                    )
                );
            });
        } catch (error: any) {
            reject(error);
        }
    });
};

// Generate a secp256k1 key pair
const generateSecp256k1KeyPair = async (): Promise<string> => {
    const result = await OpenSSL(["ecparam", "-name", "secp256k1", "-genkey", "-noout"]);
    if (result.includes("-----BEGIN EC PRIVATE KEY-----")) {
        return `-----BEGIN EC PRIVATE KEY-----${result.split("-----BEGIN EC PRIVATE KEY-----")[1]}`.trim();
    }
    if (result.includes("-----BEGIN PRIVATE KEY-----")) {
        return `-----BEGIN PRIVATE KEY-----${result.split("-----BEGIN PRIVATE KEY-----")[1]}`.trim();
    }
    throw new Error("Error: no private key found in OpenSSL output.");
};

// Generate a signed ecdsaWithSHA256 CSR
const generateCSR = async (egs_info: EGSUnitInfo, production: boolean, solution_name: string): Promise<string> => {
    if (!egs_info.private_key) throw new Error("EGS has no private key");

    const tempDir = resolveTempDir();
    const private_key_file = path.join(tempDir, `zatca_key_${uuidv4()}.pem`);
    const csr_config_file = path.join(tempDir, `zatca_csr_${uuidv4()}.cnf`);

    fs.writeFileSync(private_key_file, egs_info.private_key, { mode: 0o600 });
    fs.writeFileSync(
        csr_config_file,
        defaultCSRConfig({
            egs_model: egs_info.model,
            egs_serial_number: egs_info.uuid,
            solution_name: solution_name,
            vat_number: egs_info.VAT_number,
            invoice_type: egs_info.invoice_type ?? "1100",
            branch_location: `${egs_info.location.building} ${egs_info.location.street}, ${egs_info.location.city}`,
            branch_industry: egs_info.branch_industry,
            branch_name: egs_info.branch_name,
            taxpayer_name: egs_info.VAT_name,
            taxpayer_provided_id: egs_info.custom_id,
            production: production,
        }),
        { mode: 0o600 }
    );

    const cleanUp = () => {
        fs.unlink(private_key_file, () => {});
        fs.unlink(csr_config_file, () => {});
    };

    try {
        const result = await OpenSSL(["req", "-new", "-sha256", "-key", private_key_file, "-config", csr_config_file]);
        if (!result.includes("-----BEGIN CERTIFICATE REQUEST-----")) {
            throw new Error("Error: no CSR found in OpenSSL output.");
        }

        const csr = `-----BEGIN CERTIFICATE REQUEST-----${result.split("-----BEGIN CERTIFICATE REQUEST-----")[1]}`.trim();
        cleanUp();
        return csr;
    } catch (error) {
        cleanUp();
        throw error;
    }
};

export class EGS {
    private egs_info: EGSUnitInfo;
    private api: API;

    constructor(egs_info: EGSUnitInfo, baseUrl?: string) {
        this.egs_info = egs_info;
        this.api = new API(baseUrl);
    }

    get(): EGSUnitInfo {
        return this.egs_info;
    }

    set(egs_info: Partial<EGSUnitInfo>): void {
        this.egs_info = { ...this.egs_info, ...egs_info };
    }

    async generateNewKeysAndCSR(production: boolean, solution_name: string): Promise<void> {
        const new_private_key = await generateSecp256k1KeyPair();
        this.egs_info.private_key = new_private_key;

        const new_csr = await generateCSR(this.egs_info, production, solution_name);
        this.egs_info.csr = new_csr;
    }

    async issueComplianceCertificate(OTP: string): Promise<string> {
        if (!this.egs_info.csr) throw new Error("EGS needs to generate a CSR first.");

        const issued_data = await this.api.compliance().issueCertificate(this.egs_info.csr, OTP);
        this.egs_info.compliance_certificate = issued_data.issued_certificate;
        this.egs_info.compliance_api_secret = issued_data.api_secret;
        this.egs_info.compliance_request_id = issued_data.request_id;

        return issued_data.request_id;
    }

    async issueProductionCertificate(compliance_request_id: string): Promise<string> {
        if (!this.egs_info.compliance_certificate || !this.egs_info.compliance_api_secret) {
            throw new Error("EGS is missing compliance certificate/api secret to request a production certificate.");
        }

        const issued_data = await this.api
            .production(this.egs_info.compliance_certificate, this.egs_info.compliance_api_secret)
            .issueCertificate(compliance_request_id);
        this.egs_info.production_certificate = issued_data.issued_certificate;
        this.egs_info.production_api_secret = issued_data.api_secret;
        this.egs_info.production_request_id = issued_data.request_id;

        return issued_data.request_id;
    }

    async renewProductionCertificate(OTP: string, csr?: string): Promise<string> {
        if (!this.egs_info.production_certificate || !this.egs_info.production_api_secret) {
            throw new Error("EGS is missing production certificate/api secret to renew certificate.");
        }
        const csrToSubmit = csr ?? this.egs_info.csr;
        if (!csrToSubmit) {
            throw new Error("EGS needs a CSR to renew production certificate.");
        }

        const issued_data = await this.api
            .production(this.egs_info.production_certificate, this.egs_info.production_api_secret)
            .renewCertificate(csrToSubmit, OTP);
        this.egs_info.production_certificate = issued_data.issued_certificate;
        this.egs_info.production_api_secret = issued_data.api_secret;
        this.egs_info.production_request_id = issued_data.request_id;

        return issued_data.request_id;
    }

    async checkInvoiceCompliance(
        signed_invoice_string: string,
        invoice_hash: string,
        invoice_uuid?: string
    ): Promise<any> {
        if (!this.egs_info.compliance_certificate || !this.egs_info.compliance_api_secret) {
            throw new Error("EGS is missing a compliance certificate/api secret to check invoice compliance.");
        }
        const resolvedUuid = invoice_uuid ?? extractInvoiceUUID(signed_invoice_string) ?? this.egs_info.uuid;

        return await this.api
            .compliance(this.egs_info.compliance_certificate, this.egs_info.compliance_api_secret)
            .checkInvoiceCompliance(signed_invoice_string, invoice_hash, resolvedUuid);
    }

    async reportInvoice(
        signed_invoice_string: string,
        invoice_hash: string,
        invoice_uuid?: string
    ): Promise<any> {
        if (!this.egs_info.production_certificate || !this.egs_info.production_api_secret) {
            throw new Error("EGS is missing a production certificate/api secret to report the invoice.");
        }
        const resolvedUuid = invoice_uuid ?? extractInvoiceUUID(signed_invoice_string) ?? this.egs_info.uuid;

        return await this.api
            .production(this.egs_info.production_certificate, this.egs_info.production_api_secret)
            .reportInvoice(signed_invoice_string, invoice_hash, resolvedUuid);
    }

    async clearInvoice(
        signed_invoice_string: string,
        invoice_hash: string,
        invoice_uuid?: string
    ): Promise<any> {
        if (!this.egs_info.production_certificate || !this.egs_info.production_api_secret) {
            throw new Error("EGS is missing a production certificate/api secret to clear the invoice.");
        }
        const resolvedUuid = invoice_uuid ?? extractInvoiceUUID(signed_invoice_string) ?? this.egs_info.uuid;

        return await this.api
            .production(this.egs_info.production_certificate, this.egs_info.production_api_secret)
            .clearInvoice(signed_invoice_string, invoice_hash, resolvedUuid);
    }

    signInvoice(
        invoice: ZATCASimplifiedTaxInvoice,
        production?: boolean
    ): { signed_invoice_string: string; invoice_hash: string; qr: string } {
        const certificate = production ? this.egs_info.production_certificate : this.egs_info.compliance_certificate;
        if (!certificate || !this.egs_info.private_key) {
            throw new Error("EGS is missing a certificate/private key to sign the invoice.");
        }

        return invoice.sign(certificate, this.egs_info.private_key);
    }
}
