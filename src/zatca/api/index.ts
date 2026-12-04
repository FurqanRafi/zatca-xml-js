import axios, { AxiosError } from "axios";
import { cleanUpCertificateString } from "../signing";

export const ZATCA_SANDBOX_BASEURL =
    process.env.ZATCA_SANDBOX_URL || "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal";

const settings = {
    API_VERSION: "V2",
    SANDBOX_BASEURL: ZATCA_SANDBOX_BASEURL,
};

export class ZATCAApiError extends Error {
    public statusCode?: number;
    public zatcaResponse?: any;

    constructor(message: string, statusCode?: number, zatcaResponse?: any) {
        super(message);
        this.name = "ZATCAApiError";
        this.statusCode = statusCode;
        this.zatcaResponse = zatcaResponse;
    }
}

export interface ComplianceAPIInterface {
    /**
     * Requests a new compliance certificate and secret.
     */
    issueCertificate: (
        csr: string,
        otp: string
    ) => Promise<{ issued_certificate: string; api_secret: string; request_id: string }>;

    /**
     * Checks compliance of a signed ZATCA XML.
     */
    checkInvoiceCompliance: (
        signed_xml_string: string,
        invoice_hash: string,
        invoice_uuid: string
    ) => Promise<any>;
}

export interface ProductionAPIInterface {
    /**
     * Requests a new production certificate and secret.
     */
    issueCertificate: (
        compliance_request_id: string
    ) => Promise<{ issued_certificate: string; api_secret: string; request_id: string }>;

    /**
     * Renews an existing production certificate using a new CSR and OTP.
     */
    renewCertificate: (
        csr: string,
        otp: string
    ) => Promise<{ issued_certificate: string; api_secret: string; request_id: string }>;

    /**
     * Reports a signed Simplified (B2C) ZATCA XML invoice.
     */
    reportInvoice: (
        signed_xml_string: string,
        invoice_hash: string,
        invoice_uuid: string
    ) => Promise<any>;

    /**
     * Clears a signed Standard (B2B) ZATCA XML invoice.
     */
    clearInvoice: (
        signed_xml_string: string,
        invoice_hash: string,
        invoice_uuid: string
    ) => Promise<any>;
}

const isSuccessStatus = (status: number): boolean => status === 200 || status === 202;

const wrapAxiosError = (fallbackMessage: string, err: unknown): never => {
    if (axios.isAxiosError(err)) {
        const axiosErr = err as AxiosError<any>;
        const status = axiosErr.response?.status;
        const data = axiosErr.response?.data;
        const detail = data ? JSON.stringify(data) : axiosErr.message;
        throw new ZATCAApiError(`${fallbackMessage} (HTTP ${status ?? "NETWORK"}): ${detail}`, status, data);
    }
    if (err instanceof Error) throw err;
    throw new Error(fallbackMessage);
};

class API {
    private baseUrl: string;

    constructor(baseUrl: string = settings.SANDBOX_BASEURL) {
        this.baseUrl = baseUrl.replace(/\/+$/, "");
    }

    private getAuthHeaders = (certificate?: string, secret?: string): Record<string, string> => {
        if (certificate && secret) {
            const certificate_stripped = cleanUpCertificateString(certificate);
            const basic = Buffer.from(
                `${Buffer.from(certificate_stripped).toString("base64")}:${secret}`
            ).toString("base64");
            return {
                Authorization: `Basic ${basic}`,
            };
        }
        return {};
    };

    compliance(certificate?: string, secret?: string): ComplianceAPIInterface {
        const auth_headers = this.getAuthHeaders(certificate, secret);

        const issueCertificate = async (
            csr: string,
            otp: string
        ): Promise<{ issued_certificate: string; api_secret: string; request_id: string }> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
                OTP: otp,
            };

            try {
                const response = await axios.post(
                    `${this.baseUrl}/compliance`,
                    { csr: Buffer.from(csr).toString("base64") },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error issuing a compliance certificate.", response.status, response.data);
                }

                let issued_certificate = Buffer.from(response.data.binarySecurityToken, "base64").toString("utf8");
                issued_certificate = `-----BEGIN CERTIFICATE-----\n${issued_certificate}\n-----END CERTIFICATE-----`;
                const api_secret = response.data.secret;

                return { issued_certificate, api_secret, request_id: String(response.data.requestID) };
            } catch (err) {
                return wrapAxiosError("Error issuing a compliance certificate", err);
            }
        };

        const checkInvoiceCompliance = async (
            signed_xml_string: string,
            invoice_hash: string,
            invoice_uuid: string
        ): Promise<any> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
            };

            try {
                const response = await axios.post(
                    `${this.baseUrl}/compliance/invoices`,
                    {
                        invoiceHash: invoice_hash,
                        uuid: invoice_uuid,
                        invoice: Buffer.from(signed_xml_string).toString("base64"),
                    },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error in compliance check.", response.status, response.data);
                }
                return { ...response.data, httpStatus: response.status };
            } catch (err) {
                return wrapAxiosError("Error in compliance check", err);
            }
        };

        return {
            issueCertificate,
            checkInvoiceCompliance,
        };
    }

    production(certificate?: string, secret?: string): ProductionAPIInterface {
        const auth_headers = this.getAuthHeaders(certificate, secret);

        const issueCertificate = async (
            compliance_request_id: string
        ): Promise<{ issued_certificate: string; api_secret: string; request_id: string }> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
            };

            try {
                const response = await axios.post(
                    `${this.baseUrl}/production/csids`,
                    { compliance_request_id: compliance_request_id },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error issuing a production certificate.", response.status, response.data);
                }

                let issued_certificate = Buffer.from(response.data.binarySecurityToken, "base64").toString("utf8");
                issued_certificate = `-----BEGIN CERTIFICATE-----\n${issued_certificate}\n-----END CERTIFICATE-----`;
                const api_secret = response.data.secret;

                return { issued_certificate, api_secret, request_id: String(response.data.requestID) };
            } catch (err) {
                return wrapAxiosError("Error issuing a production certificate", err);
            }
        };

        const renewCertificate = async (
            csr: string,
            otp: string
        ): Promise<{ issued_certificate: string; api_secret: string; request_id: string }> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
                OTP: otp,
            };

            try {
                const response = await axios.patch(
                    `${this.baseUrl}/production/csids`,
                    { csr: Buffer.from(csr).toString("base64") },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error renewing production certificate.", response.status, response.data);
                }

                let issued_certificate = Buffer.from(response.data.binarySecurityToken, "base64").toString("utf8");
                issued_certificate = `-----BEGIN CERTIFICATE-----\n${issued_certificate}\n-----END CERTIFICATE-----`;
                const api_secret = response.data.secret;

                return { issued_certificate, api_secret, request_id: String(response.data.requestID) };
            } catch (err) {
                return wrapAxiosError("Error renewing production certificate", err);
            }
        };

        const reportInvoice = async (
            signed_xml_string: string,
            invoice_hash: string,
            invoice_uuid: string
        ): Promise<any> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
                "Clearance-Status": "0",
            };

            try {
                const response = await axios.post(
                    `${this.baseUrl}/invoices/reporting/single`,
                    {
                        invoiceHash: invoice_hash,
                        uuid: invoice_uuid,
                        invoice: Buffer.from(signed_xml_string).toString("base64"),
                    },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error in reporting invoice.", response.status, response.data);
                }
                return { ...response.data, httpStatus: response.status };
            } catch (err) {
                return wrapAxiosError("Error in reporting invoice", err);
            }
        };

        const clearInvoice = async (
            signed_xml_string: string,
            invoice_hash: string,
            invoice_uuid: string
        ): Promise<any> => {
            const headers = {
                "Accept-Version": settings.API_VERSION,
                "Accept-Language": "en",
                "Content-Type": "application/json",
                "Clearance-Status": "1",
            };

            try {
                const response = await axios.post(
                    `${this.baseUrl}/invoices/clearance/single`,
                    {
                        invoiceHash: invoice_hash,
                        uuid: invoice_uuid,
                        invoice: Buffer.from(signed_xml_string).toString("base64"),
                    },
                    { headers: { ...auth_headers, ...headers }, timeout: 30000 }
                );

                if (!isSuccessStatus(response.status)) {
                    throw new ZATCAApiError("Error in clearing invoice.", response.status, response.data);
                }
                return { ...response.data, httpStatus: response.status };
            } catch (err) {
                return wrapAxiosError("Error in clearing invoice", err);
            }
        };

        return {
            issueCertificate,
            renewCertificate,
            reportInvoice,
            clearInvoice,
        };
    }
}

export default API;
